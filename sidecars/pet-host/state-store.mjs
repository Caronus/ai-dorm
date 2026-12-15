/**
 * AI Dorm State Store
 * - Aggregates Antigravity lifecycle hooks + live transcript.jsonl activity into responsive pet poses & speech.
 * - Preserves short tool poses (toolHoldMs) so fast reads/edits stay visible instead of instantly flickering away.
 * - Prevents repetitive speech via per-(character, pose) recent-line history & gentle speech cadence.
 * - Handles idle-to-sleep transition, rapid pat combo easter eggs, sticky question/review notices, and settings persistence.
 */

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { CHARACTER_IDS, POSES, getCharacter, pickPoseLine } from './characters-catalog.mjs';

export const DEFAULT_SETTINGS = Object.freeze({
  activeCharacter: 'claude',
  overlayEnabled: true,
  scale: 1.0,
  opacity: 1.0,
  clickThrough: false,
  alwaysOnTop: true,
  showHud: true,
  showBubbles: true,
  sleepAfterSec: 300,
  rotationMode: 'manual', // 'manual' | 'interval' | 'turns' | 'time_of_day'
  rotationIntervalMin: 30,
  rotationTurns: 5,
  autoVisitEnabled: true,
  position: null, // { x, y }
});

const ROTATION_MODES = new Set(['manual', 'interval', 'turns', 'time_of_day']);

function clamp(v, min, max, fallback) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function sanitizeSettings(patch = {}, current = DEFAULT_SETTINGS) {
  const base = { ...DEFAULT_SETTINGS, ...current };
  if (!patch || typeof patch !== 'object') return base;
  const next = { ...base };

  if (typeof patch.activeCharacter === 'string' && CHARACTER_IDS.includes(patch.activeCharacter)) {
    next.activeCharacter = patch.activeCharacter;
  }
  if (typeof patch.overlayEnabled === 'boolean') next.overlayEnabled = patch.overlayEnabled;
  if (patch.scale !== undefined) next.scale = Math.round(clamp(patch.scale, 0.6, 1.6, base.scale) * 100) / 100;
  if (patch.opacity !== undefined) next.opacity = Math.round(clamp(patch.opacity, 0.35, 1.0, base.opacity) * 100) / 100;
  if (typeof patch.clickThrough === 'boolean') next.clickThrough = patch.clickThrough;
  if (typeof patch.alwaysOnTop === 'boolean') next.alwaysOnTop = patch.alwaysOnTop;
  if (typeof patch.showHud === 'boolean') next.showHud = patch.showHud;
  if (typeof patch.showBubbles === 'boolean') next.showBubbles = patch.showBubbles;
  if (patch.sleepAfterSec !== undefined) {
    const raw = Number(patch.sleepAfterSec);
    next.sleepAfterSec = raw === 0 ? 0 : Math.round(clamp(raw, 30, 3600, base.sleepAfterSec));
  }
  if (typeof patch.rotationMode === 'string' && ROTATION_MODES.has(patch.rotationMode)) {
    next.rotationMode = patch.rotationMode;
  }
  if (patch.rotationIntervalMin !== undefined) {
    next.rotationIntervalMin = Math.round(clamp(patch.rotationIntervalMin, 5, 240, base.rotationIntervalMin));
  }
  if (patch.rotationTurns !== undefined) {
    next.rotationTurns = Math.round(clamp(patch.rotationTurns, 1, 50, base.rotationTurns));
  }
  if (typeof patch.autoVisitEnabled === 'boolean') next.autoVisitEnabled = patch.autoVisitEnabled;
  if (patch.position === null) {
    next.position = null;
  } else if (
    patch.position &&
    typeof patch.position === 'object' &&
    Number.isFinite(patch.position.x) &&
    Number.isFinite(patch.position.y)
  ) {
    next.position = {
      x: Math.round(patch.position.x),
      y: Math.round(patch.position.y),
    };
  }
  return next;
}

export function mapToolToPose(toolName) {
  const name = String(toolName || '').trim().toLowerCase();
  if (!name) return 'thinking';
  if (name === 'ask_question') return 'asking';
  if (
    name.includes('read_file') ||
    name.includes('read_slices') ||
    name.includes('batch_search') ||
    name.includes('search_') ||
    name.includes('list_resources') ||
    name.includes('read_resource') ||
    name.includes('context7') ||
    name.includes('deja') ||
    name.includes('find_symbol') ||
    name.includes('get_symbols') ||
    name.includes('grep') ||
    name.includes('view_')
  ) {
    return 'reading';
  }
  if (
    name.includes('write_file') ||
    name.includes('edit_file') ||
    name.includes('apply_edits') ||
    name.includes('replace_') ||
    name.includes('insert_') ||
    name.includes('rename_symbol')
  ) {
    return 'writing';
  }
  if (
    name.includes('run_command') ||
    name.includes('run_checks') ||
    name.includes('run_workflow') ||
    name.includes('ctx_execute') ||
    name.includes('command')
  ) {
    return 'running';
  }
  if (name.includes('subagent') || name.includes('browser') || name.includes('swarm')) {
    return 'thinking';
  }
  return 'thinking';
}

function poseVerb(pose) {
  if (pose === 'reading') return '阅读';
  if (pose === 'writing') return '编辑';
  if (pose === 'running') return '执行';
  if (pose === 'asking') return '提问';
  return '思考';
}

const WORKING_PHASES = new Set(['thinking', 'reading', 'writing', 'running', 'asking']);
const MAX_TRACKED_SESSIONS = 12;
const RECENT_SESSION_WINDOW_MS = 30 * 60 * 1000;

function formatClockHHMM(ts) {
  try {
    const d = new Date(ts);
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${hh}:${mm}`;
  } catch {
    return '';
  }
}

export class StateStore {
  constructor({
    dataDir = '',
    now = () => Date.now(),
    toolHoldMs = 3500,
    happyHoldMs = 6800,
    oopsHoldMs = 4500,
    speechCooldownMs = 5500,
  } = {}) {
    this.dataDir = dataDir;
    this.now = now;
    this.toolHoldMs = toolHoldMs;
    this.happyHoldMs = happyHoldMs;
    this.oopsHoldMs = oopsHoldMs;
    this.speechCooldownMs = speechCooldownMs;
    this.settingsPath = dataDir ? join(dataDir, 'settings.json') : '';
    this.sessionsPath = dataDir ? join(dataDir, 'sessions.json') : '';
    this.settings = this._loadSettings();

    const ts = this.now();
    this.lineSeq = 0;
    this.recentLines = new Map(); // `${charId}:${pose}` -> last 2 strings
    this.lastRoutineSpeechAt = 0;
    this.phase = 'idle';
    this.statusLabel = '待机中';
    this.lastActivityAt = ts;
    this.lastEventAt = 0;
    this.lastCompletedStopAt = 0;
    this.toolHold = null; // { pose, until, label }
    this.phaseRevertAt = 0;
    this.override = null; // { pose, until, text, reason }
    this.easterEgg = null; // { charId, kind, stage: 'active'|'busted'|'host_return'|'fed', stageEndsAt }
    this.bubble = null; // { text, title, detail, meta, sticky, speakerId, speakerName, actionLabel, actionId, stage, expiresAt, kind }
    this.activePromptStep = null;
    this.lastTranscriptActivityKey = '';
    this.turnToolCount = 0;
    this.patHistory = [];

    // Multi-session registry & focus state
    this.sessions = new Map(); // sessionId -> SessionRecord
    this.knownSubagents = new Map(); // childId -> parentId
    this.focusedSessionId = '';
    this._lastSessionsSaveAt = 0;

    this.session = {
      conversationId: '',
      transcriptPath: '',
      project: '',
      modelName: '',
      title: '',
      lastTool: '',
      completedTurns: 0,
      toolCount: 0,
    };

    this._loadSessions();
  }

  _createSessionRecord(id, ts = this.now()) {
    return {
      id,
      title: '',
      project: '',
      modelName: '',
      transcriptPath: '',
      lastTool: '',
      completedTurns: 0,
      toolCount: 0,
      turnToolCount: 0,
      phase: 'idle',
      statusLabel: '待机中',
      toolHold: null,
      phaseRevertAt: 0,
      activePromptStep: null,
      pendingPrompt: null,
      lastTranscriptActivityKey: '',
      lastCompletedStopAt: 0,
      startedAt: ts,
      lastUserInputAt: ts,
      lastEventAt: ts,
      isSubagent: this.knownSubagents.has(id),
      parentId: this.knownSubagents.get(id) || '',
      usage: null,
    };
  }

  _ensureSession(sessionId, ts = this.now()) {
    const id = sessionId || this.focusedSessionId || '__default__';
    let rec = this.sessions.get(id);
    if (!rec) {
      rec = this._createSessionRecord(id, ts);
      this.sessions.set(id, rec);
      this._pruneSessions();
    }
    if (this.knownSubagents.has(id)) {
      rec.isSubagent = true;
      rec.parentId = this.knownSubagents.get(id) || rec.parentId;
    }
    return rec;
  }

  _pruneSessions() {
    if (this.sessions.size <= MAX_TRACKED_SESSIONS) return;
    const removable = Array.from(this.sessions.values())
      .filter((s) => s.id !== this.focusedSessionId && !WORKING_PHASES.has(s.phase))
      .sort((a, b) => a.lastEventAt - b.lastEventAt);
    while (this.sessions.size > MAX_TRACKED_SESSIONS && removable.length > 0) {
      const oldest = removable.shift();
      if (oldest) this.sessions.delete(oldest.id);
    }
  }

  _loadSessions() {
    if (!this.sessionsPath || !existsSync(this.sessionsPath)) return;
    try {
      const parsed = JSON.parse(readFileSync(this.sessionsPath, 'utf8'));
      const list = Array.isArray(parsed?.sessions) ? parsed.sessions : [];
      const ts = this.now();
      for (const item of list.slice(0, MAX_TRACKED_SESSIONS)) {
        if (!item || typeof item.id !== 'string' || !item.id) continue;
        const rec = this._createSessionRecord(item.id, Number(item.startedAt) || ts);
        rec.title = typeof item.title === 'string' ? item.title : '';
        rec.project = typeof item.project === 'string' ? item.project : '';
        rec.modelName = typeof item.modelName === 'string' ? item.modelName : '';
        rec.transcriptPath = typeof item.transcriptPath === 'string' ? item.transcriptPath : '';
        rec.completedTurns = Number(item.completedTurns) || 0;
        rec.toolCount = Number(item.toolCount) || 0;
        rec.lastUserInputAt = Number(item.lastUserInputAt) || rec.startedAt;
        rec.lastEventAt = Number(item.lastEventAt) || rec.lastUserInputAt;
        rec.isSubagent = Boolean(item.isSubagent);
        rec.parentId = typeof item.parentId === 'string' ? item.parentId : '';
        if (rec.isSubagent) {
          this.knownSubagents.set(rec.id, rec.parentId || '__subagent__');
          continue;
        }
        this.sessions.set(rec.id, rec);
      }
      if (typeof parsed?.focusedSessionId === 'string' && this.sessions.has(parsed.focusedSessionId)) {
        const focused = this.sessions.get(parsed.focusedSessionId);
        if (focused && !focused.isSubagent) {
          this.focusedSessionId = focused.id;
          this._syncFocusedView();
        }
      }
    } catch {
      // ignore corrupted sessions.json
    }
  }

  _saveSessions(force = false) {
    if (!this.sessionsPath) return;
    const ts = this.now();
    if (!force && ts - this._lastSessionsSaveAt < 1500) return;
    this._lastSessionsSaveAt = ts;
    try {
      mkdirSync(this.dataDir, { recursive: true });
      const payload = {
        focusedSessionId: this.focusedSessionId,
        sessions: Array.from(this.sessions.values())
          .filter((s) => s.id !== '__default__')
          .sort((a, b) => b.lastEventAt - a.lastEventAt)
          .slice(0, MAX_TRACKED_SESSIONS)
          .map((s) => ({
            id: s.id,
            title: s.title,
            project: s.project,
            modelName: s.modelName,
            transcriptPath: s.transcriptPath,
            completedTurns: s.completedTurns,
            toolCount: s.toolCount,
            startedAt: s.startedAt,
            lastUserInputAt: s.lastUserInputAt,
            lastEventAt: s.lastEventAt,
            isSubagent: s.isSubagent,
            parentId: s.parentId,
          })),
      };
      const tmp = `${this.sessionsPath}.${process.pid}.${Date.now()}.tmp`;
      writeFileSync(tmp, JSON.stringify(payload, null, 2) + '\n', 'utf8');
      renameSync(tmp, this.sessionsPath);
    } catch {
      // ignore persistence errors
    }
  }

  _sessionDisplayTitle(rec) {
    if (!rec) return '当前会话';
    if (rec.title) {
      const clean = String(rec.title).replace(/\s+/g, ' ').trim();
      return clean.length > 22 ? `${clean.slice(0, 21)}…` : clean;
    }
    const hhmm = formatClockHHMM(rec.startedAt);
    if (rec.project) return hhmm ? `${rec.project} (${hhmm})` : rec.project;
    if (rec.id && rec.id !== '__default__') return `会话 ${rec.id.slice(0, 6)}`;
    return '当前会话';
  }

  _syncFocusedView() {
    const rec = this.focusedSessionId ? this.sessions.get(this.focusedSessionId) : null;
    if (!rec) return;
    if (!(this.phase === 'sleeping' && rec.phase === 'idle')) {
      this.phase = rec.phase;
      this.statusLabel = rec.statusLabel;
    }
    this.toolHold = rec.toolHold;
    this.phaseRevertAt = rec.phaseRevertAt;
    this.activePromptStep = rec.activePromptStep;
    this.lastTranscriptActivityKey = rec.lastTranscriptActivityKey;
    this.turnToolCount = rec.turnToolCount;
    this.session = {
      conversationId: rec.id === '__default__' ? '' : rec.id,
      transcriptPath: rec.transcriptPath,
      project: rec.project,
      modelName: rec.modelName,
      title: this._sessionDisplayTitle(rec),
      lastTool: rec.lastTool,
      completedTurns: rec.completedTurns,
      toolCount: rec.toolCount,
    };
  }

  _handoffFromIdleFocused(ts = this.now()) {
    const candidates = Array.from(this.sessions.values())
      .filter((s) => !s.isSubagent && s.id !== this.focusedSessionId && WORKING_PHASES.has(s.phase))
      .sort((a, b) => {
        // Asking sessions first, then next-newest started / user-input session
        const aAsk = a.phase === 'asking' ? 1 : 0;
        const bAsk = b.phase === 'asking' ? 1 : 0;
        if (aAsk !== bAsk) return bAsk - aAsk;
        if (b.lastUserInputAt !== a.lastUserInputAt) return b.lastUserInputAt - a.lastUserInputAt;
        return b.lastEventAt - a.lastEventAt;
      });
    if (candidates.length === 0) return false;
    const next = candidates[0];
    this.focusedSessionId = next.id;
    this._syncFocusedView();
    if (next.phase === 'asking' && next.pendingPrompt && this.settings.showBubbles) {
      const line = this._pickFreshLine(this.settings.activeCharacter, 'asking');
      this.setBubble(line, {
        kind: next.pendingPrompt.kind === 'review' ? 'review' : 'question',
        title: next.pendingPrompt.title,
        detail: next.pendingPrompt.detail,
        meta: next.pendingPrompt.meta,
        sticky: true,
      });
    }
    this._saveSessions(true);
    return true;
  }

  _arbitrateFocus(rec, { isNewUserTurn = false, isAsking = false } = {}) {
    if (!rec || rec.isSubagent) return false;
    const prevFocused = this.focusedSessionId;
    if (!prevFocused || !this.sessions.has(prevFocused)) {
      this.focusedSessionId = rec.id;
      return prevFocused !== rec.id;
    }
    if (isAsking && prevFocused !== rec.id) {
      this.focusedSessionId = rec.id;
      return true;
    }
    if (isNewUserTurn && prevFocused !== rec.id) {
      this.focusedSessionId = rec.id;
      return true;
    }
    return false;
  }

  registerSubagents(parentId, childIds = []) {
    if (!Array.isArray(childIds) || childIds.length === 0) return false;
    const effectiveParent = parentId || '__subagent__';
    let changed = false;
    for (const cid of childIds) {
      if (!cid || cid === effectiveParent) continue;
      if (!this.knownSubagents.has(cid)) {
        this.knownSubagents.set(cid, effectiveParent);
        changed = true;
      }
      if (this.sessions.has(cid)) {
        this.sessions.delete(cid);
        changed = true;
      }
      if (this.focusedSessionId === cid) {
        if (parentId && this.sessions.has(parentId) && !this.knownSubagents.has(parentId)) {
          this.focusedSessionId = parentId;
        } else {
          const fallback = Array.from(this.sessions.values())
            .filter((s) => !s.isSubagent && !this.knownSubagents.has(s.id) && s.id !== '__default__')
            .sort((a, b) => {
              const aWork = WORKING_PHASES.has(a.phase) ? 1 : 0;
              const bWork = WORKING_PHASES.has(b.phase) ? 1 : 0;
              if (aWork !== bWork) return bWork - aWork;
              return b.lastEventAt - a.lastEventAt;
            })[0];
          this.focusedSessionId = fallback ? fallback.id : '';
        }
        if (this.focusedSessionId) {
          this._syncFocusedView();
        } else {
          this.phase = 'idle';
          this.statusLabel = '待机中';
          this.session.conversationId = '';
          this.session.transcriptPath = '';
          this.session.title = '';
        }
        changed = true;
      }
    }
    if (changed) this._saveSessions(true);
    return changed;
  }

  syncSessionMeta(sessionId, { title = '', usage = null, childConversationIds = [], transcriptPath = '', modelName = '' } = {}) {
    if (!sessionId || this.knownSubagents.has(sessionId)) return false;
    const rec = this._ensureSession(sessionId);
    let changed = false;
    if (title && title !== rec.title) {
      rec.title = title;
      changed = true;
    }
    if (transcriptPath && !rec.transcriptPath) {
      rec.transcriptPath = transcriptPath;
      changed = true;
    }
    if (modelName && modelName !== rec.modelName) {
      rec.modelName = modelName;
      changed = true;
    }
    if (usage) {
      const prevTotal = rec.usage?.total || 0;
      rec.usage = usage;
      if (usage.total !== prevTotal) changed = true;
    }
    if (childConversationIds && childConversationIds.length > 0) {
      if (this.registerSubagents(sessionId, childConversationIds)) changed = true;
    }
    if (changed && rec.id === this.focusedSessionId) {
      this._syncFocusedView();
    }
    if (changed) this._saveSessions();
    return changed;
  }

  focusSession(sessionId) {
    if (!sessionId || !this.sessions.has(sessionId)) return false;
    const rec = this.sessions.get(sessionId);
    if (!rec || rec.isSubagent) return false;
    const ts = this.now();
    this.focusedSessionId = rec.id;
    this.lastActivityAt = ts;
    if (this.phase === 'sleeping') {
      this.phase = rec.phase;
    }
    if (this.bubble && this.bubble.sticky && rec.phase !== 'asking') {
      this.bubble = null;
    }
    this._syncFocusedView();
    if (rec.phase === 'asking' && rec.pendingPrompt && this.settings.showBubbles) {
      const line = this._pickFreshLine(this.settings.activeCharacter, 'asking');
      this.setBubble(line, {
        kind: rec.pendingPrompt.kind === 'review' ? 'review' : 'question',
        title: rec.pendingPrompt.title,
        detail: rec.pendingPrompt.detail,
        meta: rec.pendingPrompt.meta,
        sticky: true,
      });
    }
    this._saveSessions(true);
    return true;
  }

  getTrackedSessions() {
    const ts = this.now();
    return Array.from(this.sessions.values())
      .filter((s) => !s.isSubagent && s.transcriptPath && (WORKING_PHASES.has(s.phase) || ts - s.lastEventAt <= RECENT_SESSION_WINDOW_MS))
      .sort((a, b) => b.lastEventAt - a.lastEventAt)
      .slice(0, 8);
  }

  getVisibleSessions() {
    const ts = this.now();
    return Array.from(this.sessions.values())
      .filter((s) => !s.isSubagent && s.id !== '__default__' && (s.id === this.focusedSessionId || WORKING_PHASES.has(s.phase) || ts - s.lastEventAt <= RECENT_SESSION_WINDOW_MS))
      .sort((a, b) => {
        if (b.lastUserInputAt !== a.lastUserInputAt) return b.lastUserInputAt - a.lastUserInputAt;
        return b.lastEventAt - a.lastEventAt;
      })
      .slice(0, 6)
      .map((s) => ({
        id: s.id,
        title: this._sessionDisplayTitle(s),
        project: s.project,
        phase: s.phase,
        statusLabel: s.statusLabel,
        isFocused: s.id === this.focusedSessionId,
        isWorking: WORKING_PHASES.has(s.phase),
        isAsking: s.phase === 'asking',
        totalTokens: s.usage?.total || 0,
        summaryText: s.usage?.summaryText || '— tokens',
        lastUserInputAt: s.lastUserInputAt,
        lastEventAt: s.lastEventAt,
      }));
  }

  _pickFreshLine(charId, pose) {
    const key = `${charId}:${pose}`;
    const recent = this.recentLines.get(key) || [];
    const line = pickPoseLine(charId, pose, this.lineSeq++, recent);
    const nextRecent = [...recent.slice(-2), line];
    this.recentLines.set(key, nextRecent);
    return line;
  }

  _loadSettings() {
    if (!this.settingsPath || !existsSync(this.settingsPath)) {
      return { ...DEFAULT_SETTINGS };
    }
    try {
      const parsed = JSON.parse(readFileSync(this.settingsPath, 'utf8'));
      return sanitizeSettings(parsed);
    } catch {
      return { ...DEFAULT_SETTINGS };
    }
  }

  _saveSettings() {
    if (!this.settingsPath) return;
    try {
      mkdirSync(this.dataDir, { recursive: true });
      const tmp = `${this.settingsPath}.${process.pid}.${Date.now()}.tmp`;
      writeFileSync(tmp, JSON.stringify(this.settings, null, 2) + '\n', 'utf8');
      renameSync(tmp, this.settingsPath);
    } catch {
      // ignore persistence errors in read-only test envs
    }
  }

  updateSettings(patch) {
    const prevChar = this.settings.activeCharacter;
    this.settings = sanitizeSettings(patch, this.settings);
    this._saveSettings();
    if (this.settings.activeCharacter !== prevChar) {
      this.lastActivityAt = this.now();
      this.patHistory = [];
      this.easterEgg = null;
      this.override = null;
      if (this.phase === 'sleeping') {
        this.phase = 'idle';
        this.statusLabel = '待机中';
      }
      this._syncFocusedView();
      const focusedRec = this.focusedSessionId ? this.sessions.get(this.focusedSessionId) : null;
      if (focusedRec && focusedRec.phase === 'asking' && focusedRec.pendingPrompt && this.settings.showBubbles) {
        const line = this._pickFreshLine(this.settings.activeCharacter, 'asking');
        this.setBubble(line, {
          speakerId: this.settings.activeCharacter,
          kind: focusedRec.pendingPrompt.kind === 'review' ? 'review' : 'question',
          title: focusedRec.pendingPrompt.title,
          detail: focusedRec.pendingPrompt.detail,
          meta: focusedRec.pendingPrompt.meta,
          sticky: true,
        });
      }
    }
    return this.settings;
  }

  setBubble(
    text,
    {
      speakerId = this.settings.activeCharacter,
      speakerName = '',
      actionLabel = '',
      actionId = '',
      stage = '',
      durationMs = 6200,
      kind = 'speech',
      title = '',
      detail = '',
      meta = '',
      sticky = false,
    } = {}
  ) {
    if (!text && !detail) return;
    this.bubble = {
      text: text || '',
      title: title || '',
      detail: detail || '',
      meta: meta || '',
      sticky: Boolean(sticky),
      speakerId,
      speakerName: speakerName || '',
      actionLabel: actionLabel || '',
      actionId: actionId || '',
      stage: stage || '',
      kind,
      expiresAt: sticky ? Number.MAX_SAFE_INTEGER : this.now() + durationMs,
    };
  }

  dismissBubble() {
    const had = Boolean(this.bubble || this.easterEgg);
    this.bubble = null;
    if (this.easterEgg) {
      this.easterEgg = null;
      if (this.override && String(this.override.reason || '').includes('easter')) {
        this.override = null;
      }
    }
    if (this.phase === 'asking') {
      this.phase = 'idle';
      this.statusLabel = '待机中';
    }
    return had;
  }

  _hasActiveInteraction(ts = this.now()) {
    if (this.easterEgg) return true;
    return Boolean(this.override && ts < this.override.until);
  }

  clearEasterEgg() {
    if (!this.easterEgg) return false;
    this.easterEgg = null;
    if (this.override && String(this.override.reason || '').includes('easter')) {
      this.override = null;
    }
    if (this.bubble && this.bubble.kind === 'easter-egg') {
      this.bubble = null;
    }
    return true;
  }

  startEasterEgg({ reason = 'manual', customText = '' } = {}) {
    const ts = this.now();
    const charId = this.settings.activeCharacter;
    const ch = getCharacter(charId);
    const flow = ch.easterEggFlow || { kind: 'foodie', actionLabel: '投喂一口', fedLines: [] };
    const durationMs = 9500;

    this.lastActivityAt = ts;
    if (this.phase === 'sleeping') {
      this.phase = 'idle';
      this.statusLabel = '待机中';
    }

    const line = customText || this._pickFreshLine(charId, 'signature');
    this.easterEgg = {
      charId,
      kind: flow.kind,
      stage: 'active',
      stageEndsAt: ts + durationMs,
    };
    this.override = {
      pose: 'signature',
      until: ts + durationMs,
      text: line,
      reason: `easter-${reason}`,
    };
    this.setBubble(line, {
      speakerId: charId,
      speakerName: flow.kind === 'disguise' ? flow.disguiseName : ch.name,
      actionLabel: flow.actionLabel || '',
      actionId: 'easter_action',
      stage: 'active',
      durationMs,
      kind: 'easter-egg',
    });
    return this.easterEgg;
  }

  interactEasterEgg() {
    if (!this.easterEgg || this.easterEgg.stage !== 'active') return false;
    const ts = this.now();
    const charId = this.easterEgg.charId;
    const ch = getCharacter(charId);
    const flow = ch.easterEggFlow;
    if (!flow) {
      this.clearEasterEgg();
      return false;
    }

    this.lastActivityAt = ts;
    if (flow.kind === 'disguise') {
      const bustedList = flow.bustedLines || [];
      const line = bustedList.length > 0
        ? bustedList[this.lineSeq++ % bustedList.length]
        : '哇呀被拆穿啦！大肥鱼先溜——扑通！';
      const bustedMs = 2000;
      this.easterEgg = {
        charId,
        kind: 'disguise',
        stage: 'busted',
        stageEndsAt: ts + bustedMs,
      };
      this.override = {
        pose: 'signature_flee',
        until: ts + bustedMs,
        text: line,
        reason: 'easter-busted',
      };
      this.setBubble(line, {
        speakerId: 'deepseek',
        speakerName: '大肥鱼（暴露！）',
        stage: 'busted',
        durationMs: bustedMs + 400,
        kind: 'easter-egg',
      });
      return true;
    }

    // Foodie easter egg (DeepSeek) -> joyful fed reaction
    const fedList = flow.fedLines || [];
    const line = fedList.length > 0
      ? fedList[this.lineSeq++ % fedList.length]
      : '哇塞加餐啦！大肥鱼干劲直接拉满！';
    const fedMs = 4800;
    this.easterEgg = {
      charId,
      kind: 'foodie',
      stage: 'fed',
      stageEndsAt: ts + fedMs,
    };
    this.override = {
      pose: 'happy',
      until: ts + fedMs,
      text: line,
      reason: 'easter-fed',
    };
    this.setBubble(line, {
      speakerId: 'deepseek',
      speakerName: '大肥鱼',
      stage: 'fed',
      durationMs: fedMs,
      kind: 'easter-egg',
    });
    return true;
  }

  recordPatCombo() {
    const ts = this.now();
    this.patHistory = this.patHistory.filter((t) => ts - t <= 5000);
    this.patHistory.push(ts);
    if (this.patHistory.length >= 3) {
      this.patHistory = [];
      return true;
    }
    return false;
  }

  syncTranscriptPrompt(pendingPrompt, sessionId = '') {
    if (sessionId && this.knownSubagents.has(sessionId)) return false;
    const ts = this.now();
    const rec = this._ensureSession(sessionId, ts);
    if (pendingPrompt && pendingPrompt.stepIndex !== rec.activePromptStep) {
      rec.activePromptStep = pendingPrompt.stepIndex;
      rec.pendingPrompt = { ...pendingPrompt };
      rec.lastEventAt = ts;
      rec.toolHold = null;
      rec.phaseRevertAt = 0;
      rec.phase = 'asking';
      rec.statusLabel = pendingPrompt.kind === 'review' ? '待你审阅' : '等你回复';

      const switched = this._arbitrateFocus(rec, { isAsking: true });
      const isFocused = rec.id === this.focusedSessionId;
      if (isFocused) {
        this.lastActivityAt = ts;
        this.override = null;
        this.easterEgg = null;
        this._syncFocusedView();
        if (this.settings.showBubbles) {
          const line = this._pickFreshLine(this.settings.activeCharacter, 'asking');
          this.setBubble(line, {
            kind: pendingPrompt.kind === 'review' ? 'review' : 'question',
            title: pendingPrompt.title,
            detail: pendingPrompt.detail,
            meta: pendingPrompt.meta,
            sticky: true,
          });
        }
      }
      if (switched) this._saveSessions(true);
      return true;
    }
    if (!pendingPrompt && rec.activePromptStep !== null) {
      rec.activePromptStep = null;
      rec.pendingPrompt = null;
      if (rec.phase === 'asking') {
        rec.phase = 'idle';
        rec.statusLabel = '待机中';
      }
      if (rec.id === this.focusedSessionId) {
        if (this.bubble && this.bubble.sticky) {
          this.bubble = null;
        }
        this._syncFocusedView();
      }
      return true;
    }
    return false;
  }

  /**
   * Mirrors real-time appended `transcript.jsonl` steps so the pet transitions immediately
   * when Antigravity starts reading/writing/running a tool, without waiting for PostToolUse.
   */
  syncTranscriptActivity(activity, sessionId = '') {
    if (!activity || !activity.fresh) return { changed: false, errorEvent: false };
    if (sessionId && this.knownSubagents.has(sessionId)) return { changed: false, errorEvent: false };
    const ts = this.now();
    const rec = this._ensureSession(sessionId, ts);
    const key = `${activity.kind}:${activity.stepIndex}:${activity.toolName || ''}`;
    if (key === rec.lastTranscriptActivityKey) return { changed: false, errorEvent: false };
    rec.lastTranscriptActivityKey = key;
    rec.lastEventAt = ts;

    let nextPose = rec.phase;
    let nextLabel = rec.statusLabel;
    let speakKind = 'speech';
    let speakTitle = '';
    let speakDetail = '';
    let shouldSpeak = false;
    let errorEvent = false;
    let isNewUserTurn = false;

    if (activity.kind === 'user_input') {
      rec.toolHold = null;
      rec.phaseRevertAt = ts + 18000;
      rec.turnToolCount = 0;
      rec.lastUserInputAt = ts;
      isNewUserTurn = true;
      nextPose = 'thinking';
      nextLabel = '思考规划中';
      shouldSpeak = true;
    } else if (activity.kind === 'tool_call') {
      const mapped = mapToolToPose(activity.toolName);
      if (mapped === 'asking') {
        // Handled cleanly with full structured detail by syncTranscriptPrompt
        return { changed: false, errorEvent: false };
      }
      const verb = poseVerb(mapped);
      nextPose = mapped;
      nextLabel = activity.target ? `${verb} · ${activity.target}` : `${verb}中`;
      rec.toolHold = { pose: mapped, until: ts + this.toolHoldMs, label: nextLabel };
      rec.phaseRevertAt = ts + Math.max(this.toolHoldMs + 4000, 8000);
      if (mapped !== rec.phase || ts - this.lastRoutineSpeechAt >= this.speechCooldownMs) {
        shouldSpeak = true;
      }
    } else if (activity.kind === 'tool_error') {
      nextPose = 'oops';
      nextLabel = activity.toolName ? `${activity.toolName} 异常` : '执行报错';
      rec.toolHold = { pose: 'oops', until: ts + this.oopsHoldMs, label: nextLabel };
      rec.phaseRevertAt = ts + this.oopsHoldMs;
      speakKind = 'error';
      speakTitle = activity.toolName ? `异常 · ${activity.toolName}` : '执行异常';
      speakDetail = activity.target || '';
      shouldSpeak = true;
      errorEvent = true;
    } else if (activity.kind === 'reply_done') {
      if (['thinking', 'reading', 'writing', 'running'].includes(rec.phase)) {
        nextPose = 'happy';
        nextLabel = '本轮已完成';
        rec.toolHold = null;
        rec.phaseRevertAt = ts + this.happyHoldMs;
        shouldSpeak = true;
      } else {
        return { changed: false, errorEvent: false };
      }
    } else {
      return { changed: false, errorEvent: false };
    }

    const changed = nextPose !== rec.phase || nextLabel !== rec.statusLabel;
    rec.phase = nextPose;
    rec.statusLabel = nextLabel;

    const isAsking = nextPose === 'asking';
    const switched = this._arbitrateFocus(rec, { isNewUserTurn, isAsking });
    const isFocused = rec.id === this.focusedSessionId;

    if (isFocused) {
      this.lastActivityAt = ts;
      if (isNewUserTurn && this.bubble && this.bubble.sticky) {
        this.bubble = null;
      }
      this._syncFocusedView();

      if (isAsking && this.override && this.override.reason !== 'preview') {
        this.override = null;
        this.easterEgg = null;
      }

      const canSpeak = isAsking || !this._hasActiveInteraction(ts);
      if (shouldSpeak && canSpeak && this.settings.showBubbles && !(this.bubble && this.bubble.sticky)) {
        const line = this._pickFreshLine(this.settings.activeCharacter, nextPose);
        if (speakKind === 'speech') this.lastRoutineSpeechAt = ts;
        this.setBubble(line, {
          speakerId: this.settings.activeCharacter,
          durationMs: speakKind === 'error' ? 7500 : 5600,
          kind: speakKind,
          title: speakTitle,
          detail: speakDetail,
        });
      }
    }

    if (switched || isNewUserTurn) this._saveSessions();
    return { changed: changed || switched, errorEvent: isFocused && errorEvent };
  }

  triggerOverride(pose, { durationMs = 4500, text = '', reason = 'manual' } = {}) {
    const safePose = POSES.includes(pose) ? pose : 'pat';
    const ts = this.now();
    this.lastActivityAt = ts;
    if (this.phase === 'sleeping') {
      this.phase = 'idle';
      this.statusLabel = '待机中';
    }
    const line = text || this._pickFreshLine(this.settings.activeCharacter, safePose);
    this.override = {
      pose: safePose,
      until: ts + durationMs,
      text: line,
      reason,
    };
    this.setBubble(line, { durationMs: Math.max(durationMs, 4800), kind: reason });
    return this.override;
  }

  ingestHookEvent(event) {
    if (!event || typeof event !== 'object') return { changed: false, completedTurn: false, hadError: false, turnToolCount: 0, ignoredSubagent: false };
    const cid = typeof event.conversationId === 'string' ? event.conversationId : '';
    const rawParent = typeof event.parentConversationId === 'string' ? event.parentConversationId : '';
    const rawRoot = typeof event.rootConversationId === 'string' ? event.rootConversationId : '';
    const parentId = (rawParent && rawParent !== cid)
      ? rawParent
      : (rawRoot && rawRoot !== cid ? rawRoot : '');
    if (cid && (parentId || this.knownSubagents.has(cid))) {
      const changed = this.registerSubagents(parentId || this.knownSubagents.get(cid) || '__subagent__', [cid]);
      return { changed, completedTurn: false, hadError: false, turnToolCount: 0, ignoredSubagent: true };
    }

    const ts = this.now();
    this.lastEventAt = ts;

    const rec = this._ensureSession(cid, ts);
    rec.lastEventAt = ts;
    if (event.transcriptPath) rec.transcriptPath = event.transcriptPath;
    if (event.modelName) rec.modelName = event.modelName;
    if (typeof event.conversationTitle === 'string' && event.conversationTitle.trim()) {
      rec.title = event.conversationTitle.trim();
    }
    if (event.cwd) {
      const cleaned = event.cwd.replace(/[\\/]+$/, '');
      rec.project = basename(cleaned) || cleaned;
    }

    const name = event.hookEventName;
    let completedTurn = false;
    let hadError = false;
    let completedTurnTools = 0;
    let nextPose = rec.phase;
    let nextLabel = rec.statusLabel;
    let shouldSpeak = false;
    let isNewUserTurn = false;
    let becameIdle = false;
    let bubbleMeta = { kind: 'speech', title: '', detail: '', meta: '', sticky: false };

    if (name === 'SessionStart') {
      rec.toolHold = null;
      rec.phaseRevertAt = 0;
      rec.activePromptStep = null;
      rec.pendingPrompt = null;
      rec.turnToolCount = 0;
      rec.lastUserInputAt = ts;
      isNewUserTurn = true;
      nextPose = 'idle';
      nextLabel = '会话就绪';
      shouldSpeak = true;
    } else if (name === 'PreInvocation') {
      rec.phaseRevertAt = ts + 20000;
      if (event.invocationNum === 0) {
        rec.lastUserInputAt = ts;
        isNewUserTurn = true;
      }
      if (rec.toolHold && ts < rec.toolHold.until) {
        nextPose = rec.toolHold.pose;
        nextLabel = rec.toolHold.label;
      } else {
        rec.toolHold = null;
        nextPose = 'thinking';
        nextLabel = '思考规划中';
        if (rec.phase !== 'thinking' && (event.invocationNum === 0 || event.invocationNum === null || ts - this.lastRoutineSpeechAt >= this.speechCooldownMs)) {
          shouldSpeak = true;
        }
      }
    } else if (name === 'PostToolUse') {
      rec.toolCount += 1;
      rec.turnToolCount += 1;
      const toolName = event.toolCall?.name || '';
      const target = event.toolCall?.summary?.target || '';
      rec.lastTool = toolName;
      if (event.error) {
        hadError = true;
        nextPose = 'oops';
        nextLabel = toolName ? `${toolName} 异常` : '执行报错';
        rec.toolHold = { pose: 'oops', until: ts + this.oopsHoldMs, label: nextLabel };
        rec.phaseRevertAt = ts + this.oopsHoldMs;
        shouldSpeak = true;
        bubbleMeta = {
          kind: 'error',
          title: toolName ? `异常 · ${toolName}` : '执行异常',
          detail: String(event.error).replace(/\s+/g, ' ').trim().slice(0, 68),
        };
      } else {
        const mapped = mapToolToPose(toolName);
        const verb = poseVerb(mapped);
        nextPose = mapped;
        nextLabel = target ? `${verb} · ${target}` : toolName ? `${verb} · ${toolName}` : '工具执行';
        rec.toolHold = { pose: mapped, until: ts + this.toolHoldMs, label: nextLabel };
        rec.phaseRevertAt = mapped === 'asking' ? 0 : ts + Math.max(this.toolHoldMs + 2000, 5500);
        if (mapped === 'asking') {
          shouldSpeak = true;
          bubbleMeta = {
            kind: 'question',
            title: '待你回复',
            detail: target,
          };
        } else if (rec.phase !== mapped || ts - this.lastRoutineSpeechAt >= this.speechCooldownMs) {
          shouldSpeak = true;
        }
      }
    } else if (name === 'Stop') {
      rec.toolHold = null;
      const reason = String(event.terminationReason || '').toUpperCase();
      if (event.error || reason === 'ERROR') {
        hadError = true;
        nextPose = 'oops';
        nextLabel = '异常中止';
        rec.phaseRevertAt = ts + this.oopsHoldMs;
        shouldSpeak = true;
        bubbleMeta = {
          kind: 'error',
          title: '本轮异常中止',
          detail: event.error ? String(event.error).replace(/\s+/g, ' ').trim().slice(0, 68) : '请查看会话详情',
        };
      } else if (reason === 'USER_CANCELED') {
        nextPose = 'idle';
        nextLabel = '已暂停';
        rec.phaseRevertAt = 0;
        rec.turnToolCount = 0;
        becameIdle = true;
      } else if (event.fullyIdle === false) {
        // Sub-step stop while session is still active; keep current pose smoothly
        nextPose = 'thinking';
        nextLabel = '继续处理中';
        rec.phaseRevertAt = ts + 8000;
      } else {
        nextPose = 'happy';
        nextLabel = '本轮已完成';
        rec.phaseRevertAt = ts + this.happyHoldMs;
        const isDuplicateRapidStop = rec.lastCompletedStopAt > 0 && ts - rec.lastCompletedStopAt < 1200;
        if (!isDuplicateRapidStop) {
          rec.lastCompletedStopAt = ts;
          rec.completedTurns += 1;
          completedTurn = true;
          completedTurnTools = rec.turnToolCount;
          rec.turnToolCount = 0;
          shouldSpeak = true;
        }
      }
    }

    const changed = nextPose !== rec.phase || nextLabel !== rec.statusLabel;
    rec.phase = nextPose;
    rec.statusLabel = nextLabel;

    const isAsking = nextPose === 'asking';
    let switched = this._arbitrateFocus(rec, { isNewUserTurn, isAsking });
    let isFocused = rec.id === this.focusedSessionId;

    if (isFocused && becameIdle) {
      if (this._handoffFromIdleFocused(ts)) {
        switched = true;
        isFocused = rec.id === this.focusedSessionId;
      }
    }

    if (isFocused) {
      this.lastActivityAt = ts;
      if (name === 'PreInvocation' && this.bubble && this.bubble.sticky) {
        this.bubble = null;
      }
      this._syncFocusedView();

      if (isAsking && this.override && this.override.reason !== 'preview') {
        this.override = null;
        this.easterEgg = null;
      }

      const canSpeak = isAsking || !this._hasActiveInteraction(ts);
      if (shouldSpeak && canSpeak && this.settings.showBubbles && !(this.bubble && this.bubble.sticky)) {
        const line = this._pickFreshLine(this.settings.activeCharacter, nextPose);
        if (bubbleMeta.kind === 'speech') this.lastRoutineSpeechAt = ts;
        this.setBubble(line, {
          speakerId: this.settings.activeCharacter,
          durationMs: nextPose === 'asking' ? 12000 : bubbleMeta.kind === 'error' ? 7800 : 5800,
          kind: bubbleMeta.kind,
          title: bubbleMeta.title,
          detail: bubbleMeta.detail,
          meta: bubbleMeta.meta,
          sticky: bubbleMeta.sticky,
        });
      }
    }

    if (switched || isNewUserTurn || completedTurn) this._saveSessions();
    return {
      changed: changed || switched,
      completedTurn: isFocused && completedTurn,
      hadError: isFocused && hadError,
      turnToolCount: completedTurnTools,
      pose: this.phase,
    };
  }

  tick() {
    const ts = this.now();
    let changed = false;

    if (this.easterEgg && ts >= this.easterEgg.stageEndsAt) {
      if (this.easterEgg.kind === 'disguise' && this.easterEgg.stage === 'busted') {
        // Stage 3: Real host returns and checks her wardrobe!
        const charId = this.easterEgg.charId;
        const ch = getCharacter(charId);
        const flow = ch.easterEggFlow || {};
        const returnList = flow.hostReturnLines || [];
        const line = returnList.length > 0
          ? returnList[this.lineSeq++ % returnList.length]
          : '奇怪，衣柜怎么被翻动过……';
        const returnMs = 6500;
        this.easterEgg = {
          charId,
          kind: 'disguise',
          stage: 'host_return',
          stageEndsAt: ts + returnMs,
        };
        this.override = {
          pose: 'oops',
          until: ts + returnMs,
          text: line,
          reason: 'easter-host-return',
        };
        this.setBubble(line, {
          speakerId: charId,
          speakerName: ch.name,
          actionLabel: flow.summonLabel || '抓大肥鱼来值班',
          actionId: 'summon_deepseek',
          stage: 'host_return',
          durationMs: returnMs,
          kind: 'easter-egg',
        });
        changed = true;
      } else {
        this.easterEgg = null;
        if (this.override && String(this.override.reason || '').includes('easter')) {
          this.override = null;
        }
        changed = true;
      }
    }

    if (this.override && ts >= this.override.until) {
      this.override = null;
      changed = true;
    }

    // Tick every tracked session's timers independently
    let focusedBecameIdle = false;
    for (const rec of this.sessions.values()) {
      const wasActive = rec.phase !== 'idle' && rec.phase !== 'asking';
      if (rec.toolHold && ts >= rec.toolHold.until) {
        rec.toolHold = null;
        if (rec.phaseRevertAt && ts >= rec.phaseRevertAt) {
          rec.phase = 'idle';
          rec.statusLabel = '待机中';
          rec.phaseRevertAt = 0;
          changed = true;
        }
      }
      if (rec.phaseRevertAt && ts >= rec.phaseRevertAt) {
        rec.phaseRevertAt = 0;
        if (rec.phase !== 'idle' && rec.phase !== 'asking') {
          rec.phase = 'idle';
          rec.statusLabel = '待机中';
          changed = true;
        }
      }
      if (rec.id === this.focusedSessionId && wasActive && rec.phase === 'idle') {
        focusedBecameIdle = true;
      }
    }

    if (focusedBecameIdle) {
      if (this._handoffFromIdleFocused(ts)) {
        changed = true;
      } else {
        this._syncFocusedView();
      }
    } else if (this.focusedSessionId) {
      this._syncFocusedView();
    } else {
      if (this.toolHold && ts >= this.toolHold.until) {
        this.toolHold = null;
        if (this.phaseRevertAt && ts >= this.phaseRevertAt) {
          this.phase = 'idle';
          this.statusLabel = '待机中';
          this.phaseRevertAt = 0;
          changed = true;
        }
      }
      if (this.phaseRevertAt && ts >= this.phaseRevertAt) {
        this.phaseRevertAt = 0;
        if (this.phase !== 'idle' && this.phase !== 'asking') {
          this.phase = 'idle';
          this.statusLabel = '待机中';
          changed = true;
        }
      }
    }

    if (this.bubble && !this.bubble.sticky && ts >= this.bubble.expiresAt) {
      this.bubble = null;
      changed = true;
    }

    // Idle sleep state machine (only when no main session is actively working)
    const anyWorking = Array.from(this.sessions.values()).some(
      (s) => !s.isSubagent && WORKING_PHASES.has(s.phase)
    );
    if (
      this.settings.sleepAfterSec > 0 &&
      this.phase === 'idle' &&
      !anyWorking &&
      !this.override &&
      ts - this.lastActivityAt >= this.settings.sleepAfterSec * 1000
    ) {
      this.phase = 'sleeping';
      this.statusLabel = '打瞌睡中';
      if (this.settings.showBubbles) {
        this.setBubble(this._pickFreshLine(this.settings.activeCharacter, 'sleeping'), {
          durationMs: 7000,
        });
      }
      changed = true;
    }

    return changed;
  }

  getActivePose() {
    if (this.override) return this.override.pose;
    return this.phase;
  }

  getSnapshot({ usage = null, visit = null, overlay = null } = {}) {
    const ts = this.now();
    const visibleSessions = this.getVisibleSessions();
    return {
      activeCharacter: this.settings.activeCharacter,
      pose: this.getActivePose(),
      basePhase: this.phase,
      statusLabel: this.override ? `${this.statusLabel}` : this.statusLabel,
      bubble: this.bubble && (this.bubble.sticky || ts < this.bubble.expiresAt) ? this.bubble : null,
      session: { ...this.session },
      focusedSessionId: this.focusedSessionId === '__default__' ? '' : this.focusedSessionId,
      sessions: visibleSessions,
      usage,
      visit,
      overlay,
      settings: { ...this.settings },
      updatedAt: ts,
    };
  }
}
