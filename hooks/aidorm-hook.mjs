#!/usr/bin/env node
/**
 * AI Dorm Antigravity Lifecycle Hook
 * - Subscribes ONLY to SessionStart, PreInvocation, PostToolUse (*), and Stop.
 * - Never blocks or alters agent execution: stdout is strictly `{}` and all failures fail-open.
 * - Sends compact lifecycle payload to the local AI Dorm Sidecar over 127.0.0.1 HTTP,
 *   with an atomic JSON fallback file if the Sidecar is momentarily restarting.
 */

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = process.env.PLUGIN_ROOT ? resolve(process.env.PLUGIN_ROOT) : resolve(HERE, '..');

export function resolveRuntimeDirs() {
  if (process.env.AI_DORM_DATA_DIR) {
    return [resolve(process.env.AI_DORM_DATA_DIR)];
  }
  const dirs = [];
  if (process.env.ANTIGRAVITY_EXECUTABLE_DATA_DIR) {
    dirs.push(resolve(process.env.ANTIGRAVITY_EXECUTABLE_DATA_DIR));
  }
  if (process.env.PLUGIN_DATA) dirs.push(resolve(process.env.PLUGIN_DATA));
  const home = homedir();
  // Standard Antigravity sidecar data locations (windows / posix)
  dirs.push(join(home, '.gemini', 'antigravity', 'sidecar_data', 'ai-dorm', 'pet-host', 'data'));
  dirs.push(join(home, '.gemini', 'antigravity', 'sidecar_data', 'ai-dorm_pet-host', 'data'));
  dirs.push(join(home, '.gemini', 'antigravity', 'sidecar_data', 'ai-dorm-pet-host', 'data'));
  dirs.push(join(home, '.gemini', 'antigravity', 'ai-dorm'));
  dirs.push(join(PLUGIN_ROOT, '.runtime'));
  return [...new Set(dirs)];
}

export function findRuntimeEndpoint(dirs = resolveRuntimeDirs()) {
  let freshest = null;
  for (const dir of dirs) {
    const file = join(dir, 'runtime.json');
    if (!existsSync(file)) continue;
    try {
      const data = JSON.parse(readFileSync(file, 'utf8'));
      if (typeof data?.port === 'number' && data.port > 0 && data.port < 65536) {
        const ts = Number(data.updatedAt || data.startedAt || 0);
        if (!freshest || ts >= freshest.ts) {
          freshest = { dir, file, ts, port: data.port, token: String(data.token || ''), pid: data.pid };
        }
      }
    } catch {
      // ignore malformed runtime files
    }
  }
  return freshest;
}

function summarizeToolArgs(toolName, args) {
  if (!args || typeof args !== 'object') return null;
  const name = String(toolName || '').toLowerCase();
  const trim = (s, max = 64) => {
    const clean = String(s || '').replace(/\s+/g, ' ').trim();
    return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
  };
  const baseOf = (p) => {
    const clean = String(p || '').replace(/[\\/]+$/, '');
    const idx = Math.max(clean.lastIndexOf('/'), clean.lastIndexOf('\\'));
    return idx >= 0 ? clean.slice(idx + 1) : clean;
  };

  if (typeof args.Path === 'string' && args.Path) {
    const file = baseOf(args.Path);
    const reqFeedback = Boolean(args.ArtifactMetadata && args.ArtifactMetadata.RequestFeedback);
    return { target: trim(file, 48), requestFeedback: reqFeedback };
  }
  if (typeof args.toolSummary === 'string' && args.toolSummary) {
    return { target: trim(args.toolSummary, 52) };
  }
  if (typeof args.CommandLine === 'string' && args.CommandLine) {
    return { target: trim(args.CommandLine, 44) };
  }
  if (typeof args.query === 'string' && args.query) {
    return { target: trim(args.query, 48) };
  }
  if (typeof args.Role === 'string' && args.Role) {
    return { target: trim(args.Role, 44) };
  }
  if (name === 'ask_question' && Array.isArray(args.questions) && args.questions.length > 0) {
    const first = args.questions[0];
    return {
      target: trim(first?.question || '等待确认问题', 64),
      questionCount: args.questions.length,
    };
  }
  return null;
}

export function extractHookEvent(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const eventName = typeof raw.hookEventName === 'string' ? raw.hookEventName : '';
  if (!eventName) return null;
  const toolCall = raw.toolCall && typeof raw.toolCall === 'object'
    ? {
        id: typeof raw.toolCall.id === 'string' ? raw.toolCall.id : '',
        name: typeof raw.toolCall.name === 'string' ? raw.toolCall.name : '',
        summary: summarizeToolArgs(raw.toolCall.name, raw.toolCall.args),
      }
    : null;

  const conversationId = typeof raw.conversationId === 'string' ? raw.conversationId : '';
  const rawParent = typeof raw.parentConversationId === 'string' ? raw.parentConversationId : '';
  const rawRoot = typeof raw.rootConversationId === 'string' ? raw.rootConversationId : '';
  const parentConversationId = rawParent || (rawRoot && rawRoot !== conversationId ? rawRoot : '');

  return {
    hookEventName: eventName,
    conversationId,
    ...(parentConversationId ? { parentConversationId } : {}),
    transcriptPath: typeof raw.transcriptPath === 'string' ? raw.transcriptPath : '',
    cwd: typeof raw.cwd === 'string' ? raw.cwd : '',
    modelName: typeof raw.modelName === 'string' ? raw.modelName : '',
    invocationNum: Number.isFinite(raw.invocationNum) ? raw.invocationNum : null,
    toolCall,
    error: typeof raw.error === 'string' ? raw.error.slice(0, 240) : '',
    terminationReason: typeof raw.terminationReason === 'string' ? raw.terminationReason : '',
    fullyIdle: typeof raw.fullyIdle === 'boolean' ? raw.fullyIdle : null,
    timestamp: Date.now(),
  };
}

export function writeFallbackEvent(event, targetDir) {
  try {
    mkdirSync(targetDir, { recursive: true });
    const dst = join(targetDir, 'last-hook-event.json');
    const tmp = `${dst}.${process.pid}.${Date.now()}.tmp`;
    writeFileSync(tmp, JSON.stringify(event), 'utf8');
    renameSync(tmp, dst);
    return true;
  } catch {
    return false;
  }
}

export async function dispatchHookEvent(event, { dirs = resolveRuntimeDirs(), timeoutMs = 350 } = {}) {
  const endpoint = findRuntimeEndpoint(dirs);
  let delivered = false;

  if (endpoint) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const headers = { 'Content-Type': 'application/json' };
      if (endpoint.token) headers['x-aidorm-token'] = endpoint.token;
      const res = await fetch(`http://127.0.0.1:${endpoint.port}/api/hook`, {
        method: 'POST',
        headers,
        body: JSON.stringify(event),
        signal: controller.signal,
      });
      delivered = res.ok;
    } catch {
      delivered = false;
    } finally {
      clearTimeout(timer);
    }
  }

  if (!delivered) {
    const fallbackDir = endpoint?.dir || join(homedir(), '.gemini', 'antigravity', 'ai-dorm');
    writeFallbackEvent(event, fallbackDir);
  }
  return { delivered, endpoint: endpoint?.port || null };
}

async function readStdin(maxBytes = 256 * 1024, timeoutMs = 250) {
  return new Promise((resolveInput) => {
    let data = '';
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolveInput(data);
    };
    const timer = setTimeout(finish, timeoutMs);
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (chunk) => {
      if (data.length < maxBytes) {
        data += chunk.slice(0, maxBytes - data.length);
      }
    });
    process.stdin.on('end', finish);
    process.stdin.on('error', finish);
  });
}

export function extractOfficialConversationMeta(data, conversationId = '') {
  if (!data || typeof data !== 'object') return { title: '', parentConversationId: '' };
  const clean = (v) => String(v || '').replace(/\s+/g, ' ').trim();
  // Priority 1: user-renamed title; Priority 2: Antigravity auto-generated summary
  const title = clean(data?.annotations?.title) || clean(data?.state?.summary) || '';
  const rawParent = typeof data?.metadata?.parentConversationId === 'string'
    ? data.metadata.parentConversationId
    : '';
  const rawRoot = typeof data?.metadata?.rootConversationId === 'string'
    ? data.metadata.rootConversationId
    : '';
  // Direct invoke_subagent sets parentConversationId; run_workflow/swarm workers set rootConversationId !== id.
  const parentConversationId = rawParent || (rawRoot && rawRoot !== conversationId ? rawRoot : '');
  return { title, parentConversationId };
}

async function fetchOfficialConversationMeta(conversationId, { timeoutMs = 240 } = {}) {
  const lsAddr = process.env.ANTIGRAVITY_LS_ADDRESS || '';
  const csrf = process.env.ANTIGRAVITY_CSRF_TOKEN || '';
  if (!conversationId || !lsAddr || !csrf) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`http://${lsAddr}/product.v1.ConversationService/GetConversation`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Connect-Protocol-Version': '1',
        'x-antigravity-csrf-token': csrf,
      },
      body: JSON.stringify({ conversationId }),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data = await res.json();
    return extractOfficialConversationMeta(data, conversationId);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function main() {
  try {
    const rawText = await readStdin();
    if (rawText && rawText.trim()) {
      const parsed = JSON.parse(rawText);
      const event = extractHookEvent(parsed);
      if (event) {
        if (event.conversationId) {
          const meta = await fetchOfficialConversationMeta(event.conversationId);
          if (meta) {
            if (meta.title) event.conversationTitle = meta.title;
            if (meta.parentConversationId) event.parentConversationId = meta.parentConversationId;
          }
        }
        await dispatchHookEvent(event);
      }
    }
  } catch {
    // Always fail-open so agent workflow is never disrupted
  } finally {
    process.stdout.write('{}\n');
  }
}

const isDirectRun = process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));
if (isDirectRun) {
  void main();
}
