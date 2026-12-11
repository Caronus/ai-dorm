/**
 * Incremental O(delta) Token Usage & Live Activity Parser for Antigravity official `transcript.jsonl`.
 * - Reads only newly appended bytes from the last newline boundary and deduplicates `PLANNER_RESPONSE` by `step_index`.
 * - Detects pending `ask_question` / `RequestFeedback` prompts in real time.
 * - Extracts live session activity (`user_input`, `tool_call`, `tool_error`, `reply_done`) from newly appended steps
 *   so the pet reflects Antigravity's exact live state even before `PostToolUse` fires.
 */

import { existsSync, openSync, closeSync, readSync, statSync } from 'node:fs';

export function formatTokenCount(value) {
  const count = Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0;
  if (count < 1000) return String(count);
  const units = [
    { factor: 1e9, suffix: 'B' },
    { factor: 1e6, suffix: 'M' },
    { factor: 1e3, suffix: 'K' },
  ];
  let idx = units.findIndex((u) => count >= u.factor);
  if (idx < 0) idx = units.length - 1;
  let unit = units[idx];
  let scaled = count / unit.factor;
  const decimals = scaled < 10 ? 2 : scaled < 100 ? 1 : 0;
  let text = scaled.toFixed(decimals);
  if (Number(text) >= 1000 && idx > 0) {
    unit = units[idx - 1];
    scaled = count / unit.factor;
    text = scaled.toFixed(2);
  }
  return `${Number(text)}${unit.suffix}`;
}

export function formatTokenDetail(usage) {
  if (!usage || !usage.total) return '0 / 0 / 0';
  const parts = [
    formatTokenCount(usage.input),
    formatTokenCount(usage.output),
    formatTokenCount(usage.cacheRead),
  ];
  if (usage.cacheWrite > 0) {
    parts.push(formatTokenCount(usage.cacheWrite));
  }
  return parts.join(' / ');
}

function toSafeInt(n) {
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
}

function cleanSnippet(text, max = 72) {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

function parseJsonMaybe(val) {
  if (typeof val !== 'string') return val;
  const t = val.trim();
  if (!t) return null;
  try {
    return JSON.parse(t);
  } catch {
    return null;
  }
}

function baseName(p) {
  const clean = String(p || '').replace(/^"|"$/g, '').replace(/[\\/]+$/, '');
  const idx = Math.max(clean.lastIndexOf('/'), clean.lastIndexOf('\\'));
  return idx >= 0 ? clean.slice(idx + 1) : clean;
}

const META_TOOLS = new Set(['update_focus', 'update_steps']);

function summarizeCallTarget(toolName, args) {
  if (!args || typeof args !== 'object') return '';
  const pathVal = parseJsonMaybe(args.Path) || args.Path;
  if (typeof pathVal === 'string' && pathVal) return cleanSnippet(baseName(pathVal), 36);
  const summaryVal = parseJsonMaybe(args.toolSummary) || args.toolSummary;
  if (typeof summaryVal === 'string' && summaryVal) return cleanSnippet(summaryVal, 40);
  const cmdVal = parseJsonMaybe(args.CommandLine) || args.CommandLine;
  if (typeof cmdVal === 'string' && cmdVal) return cleanSnippet(cmdVal, 38);
  const qVal = parseJsonMaybe(args.query) || args.query;
  if (typeof qVal === 'string' && qVal) return cleanSnippet(qVal, 38);
  const roleVal = parseJsonMaybe(args.Role) || args.Role;
  if (typeof roleVal === 'string' && roleVal) return cleanSnippet(roleVal, 34);
  if (String(toolName || '').toLowerCase().includes('apply_edits')) {
    const edits = parseJsonMaybe(args.edits);
    if (Array.isArray(edits) && edits[0]?.path) return cleanSnippet(baseName(edits[0].path), 36);
  }
  return '';
}

function extractPendingPromptFromCalls(toolCalls, stepIndex) {
  if (!Array.isArray(toolCalls) || toolCalls.length === 0) return null;
  for (const tc of toolCalls) {
    if (!tc || typeof tc !== 'object') continue;
    const name = String(tc.name || '').toLowerCase();
    const args = tc.args && typeof tc.args === 'object' ? tc.args : {};

    if (name === 'ask_question') {
      const qs = parseJsonMaybe(args.questions);
      if (Array.isArray(qs) && qs.length > 0) {
        const first = qs[0] || {};
        const optCount = Array.isArray(first.options) ? first.options.length : 0;
        return {
          kind: 'question',
          stepIndex,
          title: qs.length > 1 ? `待回复（${qs.length} 题）` : '待你回复',
          detail: cleanSnippet(first.question || '请在 Antigravity 中选择确认项', 72),
          meta: optCount > 0 ? `${optCount} 个选项` : '',
        };
      }
      return {
        kind: 'question',
        stepIndex,
        title: '待你回复',
        detail: 'Antigravity 正在等待你的选择与确认',
        meta: '',
      };
    }

    if (name === 'write_file' || name === 'edit_file') {
      const meta = parseJsonMaybe(args.ArtifactMetadata);
      if (meta && typeof meta === 'object' && meta.RequestFeedback === true) {
        const file = baseName(parseJsonMaybe(args.Path) || args.Path || '方案文档');
        return {
          kind: 'review',
          stepIndex,
          title: `待审阅 · ${cleanSnippet(file, 22)}`,
          detail: cleanSnippet(meta.Summary || '已生成待审阅文档，请查看并确认是否继续', 72),
          meta: '点击「继续」或批注反馈',
        };
      }
    }
  }
  return null;
}

function extractLiveActivityFromPlanner(rec, stepIndex) {
  const calls = Array.isArray(rec.tool_calls) ? rec.tool_calls : [];
  if (calls.length > 0) {
    const primary =
      calls.find((tc) => tc && tc.name && !META_TOOLS.has(String(tc.name).toLowerCase())) ||
      calls[0];
    if (primary && primary.name) {
      const name = String(primary.name);
      return {
        kind: 'tool_call',
        stepIndex,
        toolName: name,
        target: summarizeCallTarget(name, primary.args),
      };
    }
  }
  const hasText = typeof rec.text === 'string' && rec.text.trim().length > 0;
  if (hasText && String(rec.status || '').toUpperCase() !== 'RUNNING') {
    return {
      kind: 'reply_done',
      stepIndex,
      toolName: '',
      target: '',
    };
  }
  return null;
}

function extractUserTitle(rec) {
  if (!rec || typeof rec !== 'object') return '';
  const candidates = [
    rec.text,
    rec.content,
    rec.user_input,
    rec.prompt,
    rec.message,
    Array.isArray(rec.items) ? rec.items.map((x) => x?.text || x?.content || '').join(' ') : '',
  ];
  for (const raw of candidates) {
    if (typeof raw !== 'string') continue;
    const stripped = raw
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (stripped) {
      return cleanSnippet(stripped, 18);
    }
  }
  return '';
}

function extractChildConversationIds(rec) {
  const found = [];
  if (!rec || typeof rec !== 'object') return found;
  const tool = String(rec.tool || rec.tool_name || rec.name || '').toLowerCase();
  const isSubagentStep = tool.includes('invoke_subagent') || String(rec.type || '').toUpperCase().includes('SUBAGENT');
  if (!isSubagentStep && !rec.output && !rec.result) return found;
  const blob = typeof rec.output === 'string'
    ? rec.output
    : typeof rec.result === 'string'
      ? rec.result
      : isSubagentStep
        ? JSON.stringify(rec.output || rec.result || '')
        : '';
  if (!blob || !blob.includes('conversationId')) return found;
  const re = /"conversationId"\s*:\s*"([0-9a-fA-F-]{16,})"/g;
  let m;
  while ((m = re.exec(blob)) !== null) {
    if (m[1]) found.push(m[1]);
  }
  return found;
}

export class TranscriptUsageTracker {
  constructor({ maxSessions = 16 } = {}) {
    this.maxSessions = maxSessions;
    this.sessions = new Map();
    this.latestPath = '';
  }

  _ensureSession(transcriptPath, conversationId = '') {
    let entry = this.sessions.get(transcriptPath);
    if (!entry) {
      entry = {
        transcriptPath,
        conversationId,
        offset: 0,
        bootstrapped: false,
        steps: new Map(),
        model: '',
        title: '',
        childConversationIds: new Set(),
        updatedAt: 0,
        pendingPrompt: null,
        latestActivity: null,
        lastStepIndex: -1,
      };
      this.sessions.set(transcriptPath, entry);
      if (this.sessions.size > this.maxSessions) {
        const oldestKey = this.sessions.keys().next().value;
        if (oldestKey && oldestKey !== transcriptPath) {
          this.sessions.delete(oldestKey);
        }
      }
    } else if (conversationId && !entry.conversationId) {
      entry.conversationId = conversationId;
    }
    return entry;
  }

  _ingestLine(entry, line, { isLiveAppend = false } = {}) {
    const trimmed = line.trim();
    if (!trimmed || trimmed[0] !== '{') return;
    let rec;
    try {
      rec = JSON.parse(trimmed);
    } catch {
      return;
    }

    const stepIdx = Number.isFinite(rec.step_index)
      ? rec.step_index
      : Number.isFinite(rec.stepIndex)
        ? rec.stepIndex
        : entry.lastStepIndex + 1;

    if (rec.type && rec.type !== 'PLANNER_RESPONSE') {
      if (entry.pendingPrompt && stepIdx > entry.pendingPrompt.stepIndex) {
        entry.pendingPrompt = null;
      }
      entry.lastStepIndex = Math.max(entry.lastStepIndex, stepIdx);

      if (rec.type === 'USER_INPUT' && !entry.title) {
        const title = extractUserTitle(rec);
        if (title) entry.title = title;
      }
      const childIds = extractChildConversationIds(rec);
      for (const cid of childIds) {
        if (cid !== entry.conversationId) {
          entry.childConversationIds.add(cid);
        }
      }

      if (isLiveAppend) {
        if (rec.type === 'USER_INPUT') {
          entry.latestActivity = {
            kind: 'user_input',
            stepIndex: stepIdx,
            toolName: '',
            target: '',
            fresh: true,
          };
        } else if (String(rec.status || '').toUpperCase() === 'ERROR') {
          entry.latestActivity = {
            kind: 'tool_error',
            stepIndex: stepIdx,
            toolName: String(rec.tool || ''),
            target: cleanSnippet(rec.error || rec.output || '执行遇到异常', 64),
            fresh: true,
          };
        }
      }
      return;
    }

    if (rec.type === 'PLANNER_RESPONSE') {
      entry.lastStepIndex = Math.max(entry.lastStepIndex, stepIdx);
      const nextPrompt = extractPendingPromptFromCalls(rec.tool_calls, stepIdx);
      if (nextPrompt) {
        entry.pendingPrompt = nextPrompt;
      } else if (entry.pendingPrompt && stepIdx > entry.pendingPrompt.stepIndex) {
        entry.pendingPrompt = null;
      }
      if (isLiveAppend) {
        const act = extractLiveActivityFromPlanner(rec, stepIdx);
        if (act) {
          entry.latestActivity = { ...act, fresh: true };
        }
      }
    }

    const input = toSafeInt(rec.input_tokens ?? rec.inputTokens);
    const output = toSafeInt(rec.output_tokens ?? rec.outputTokens);
    const cacheRead = toSafeInt(rec.cache_read_tokens ?? rec.cacheReadTokens);
    const cacheWrite = toSafeInt(
      rec.cache_write_tokens ?? rec.cache_creation_tokens ?? rec.cacheWriteTokens
    );

    if (input === 0 && output === 0 && cacheRead === 0 && cacheWrite === 0) return;

    const key = Number.isFinite(rec.step_index)
      ? `step:${rec.step_index}`
      : Number.isFinite(rec.stepIndex)
        ? `step:${rec.stepIndex}`
        : `anon:${entry.steps.size}`;

    entry.steps.set(key, { input, output, cacheRead, cacheWrite });
    if (typeof rec.model === 'string' && rec.model) {
      entry.model = rec.model;
    }
    entry.updatedAt = Date.now();
  }

  update(transcriptPath, conversationId = '') {
    if (!transcriptPath || typeof transcriptPath !== 'string') {
      return this.getSnapshot();
    }
    this.latestPath = transcriptPath;
    const entry = this._ensureSession(transcriptPath, conversationId);

    if (!existsSync(transcriptPath)) {
      return this._summarize(entry);
    }

    let size = 0;
    try {
      size = statSync(transcriptPath).size;
    } catch {
      return this._summarize(entry);
    }

    if (size < entry.offset) {
      entry.offset = 0;
      entry.bootstrapped = false;
      entry.steps.clear();
      entry.title = '';
      entry.childConversationIds.clear();
      entry.pendingPrompt = null;
      entry.latestActivity = null;
      entry.lastStepIndex = -1;
    }

    if (size > entry.offset) {
      const wasBootstrapped = entry.bootstrapped;
      const deltaLen = size - entry.offset;
      const toRead = Math.min(deltaLen, 8 * 1024 * 1024);
      const buf = Buffer.allocUnsafe(toRead);
      let fd;
      let bytesRead = 0;
      try {
        fd = openSync(transcriptPath, 'r');
        bytesRead = readSync(fd, buf, 0, toRead, entry.offset);
      } catch {
        return this._summarize(entry);
      } finally {
        if (fd !== undefined) {
          try { closeSync(fd); } catch {}
        }
      }

      if (bytesRead > 0) {
        const slice = buf.subarray(0, bytesRead);
        const lastNewline = slice.lastIndexOf(0x0a);
        let consumed = bytesRead;
        let text = '';

        if (lastNewline >= 0) {
          consumed = lastNewline + 1;
          text = slice.subarray(0, consumed).toString('utf8');
        } else {
          const maybe = slice.toString('utf8');
          if (maybe.trim().endsWith('}')) {
            try {
              JSON.parse(maybe.trim());
              text = maybe;
              consumed = bytesRead;
            } catch {
              consumed = 0;
            }
          } else {
            consumed = 0;
          }
        }

        if (consumed > 0) {
          entry.offset += consumed;
          const lines = text.split(/\r?\n/);
          for (const line of lines) {
            if (line) this._ingestLine(entry, line, { isLiveAppend: wasBootstrapped });
          }
          entry.bootstrapped = true;
        }
      }
    } else if (!entry.bootstrapped) {
      entry.bootstrapped = true;
    }

    return this._summarize(entry);
  }

  _summarize(entry) {
    let input = 0;
    let output = 0;
    let cacheRead = 0;
    let cacheWrite = 0;
    for (const st of entry.steps.values()) {
      input += st.input;
      output += st.output;
      cacheRead += st.cacheRead;
      cacheWrite += st.cacheWrite;
    }
    const total = input + output + cacheRead + cacheWrite;
    return {
      conversationId: entry.conversationId,
      transcriptPath: entry.transcriptPath,
      title: entry.title,
      childConversationIds: Array.from(entry.childConversationIds),
      input,
      output,
      cacheRead,
      cacheWrite,
      total,
      turns: entry.steps.size,
      model: entry.model,
      updatedAt: entry.updatedAt,
      pendingPrompt: entry.pendingPrompt ? { ...entry.pendingPrompt } : null,
      latestActivity: entry.latestActivity ? { ...entry.latestActivity } : null,
      summaryText: total > 0 ? `${formatTokenCount(total)} tokens` : '— tokens',
      detailText: total > 0 ? formatTokenDetail({ total, input, output, cacheRead, cacheWrite }) : '等待同步用量',
    };
  }

  getSnapshot(transcriptPath = this.latestPath) {
    if (transcriptPath && this.sessions.has(transcriptPath)) {
      return this._summarize(this.sessions.get(transcriptPath));
    }
    return {
      conversationId: '',
      transcriptPath: '',
      title: '',
      childConversationIds: [],
      input: 0,
      output: 0,
      cacheRead: 0,
      cacheWrite: 0,
      total: 0,
      turns: 0,
      model: '',
      updatedAt: 0,
      pendingPrompt: null,
      latestActivity: null,
      summaryText: '— tokens',
      detailText: '等待同步用量',
    };
  }
}
