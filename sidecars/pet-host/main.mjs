#!/usr/bin/env node
/**
 * AI Dorm Sidecar Main Entrypoint (Node.js 24, zero external dependencies)
 * - Runs a local loopback Bridge HTTP + SSE server for AiDormOverlay.exe and hooks/aidorm-hook.mjs.
 * - Mounts the Antigravity Aux Pane console on ANTIGRAVITY_SIDECAR_WEB_PORT (via official `sidecar_sdk`
 *   when provided by the host, with automatic standalone/loopback HTTP fallback).
 * - Guarantees zero orphaned processes on SIGTERM / SIGINT / parent exit.
 */

import { randomBytes } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { CHARACTERS, CHARACTER_IDS, POSES, POSE_LABELS, VISIT_SCRIPTS } from './characters-catalog.mjs';
import { OverlayManager } from './overlay-manager.mjs';
import { SocialEngine } from './social-engine.mjs';
import { StateStore } from './state-store.mjs';
import { TranscriptUsageTracker } from './transcript-usage.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = resolve(HERE, '..', '..');
const WEB_DIR = join(HERE, 'web');
const ASSETS_DIR = join(PLUGIN_ROOT, 'assets');
const DATA_DIR = resolve(
  process.env.AI_DORM_DATA_DIR ||
    process.env.ANTIGRAVITY_EXECUTABLE_DATA_DIR ||
    join(homedir(), '.gemini', 'antigravity', 'ai-dorm')
);
const SHARED_DISCOVERY_DIRS = process.env.AI_DORM_DATA_DIR
  ? [DATA_DIR]
  : [
      ...new Set([
        DATA_DIR,
        join(homedir(), '.gemini', 'antigravity', 'ai-dorm'),
        join(PLUGIN_ROOT, '.runtime'),
      ]),
    ];

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};

const bridgeToken = randomBytes(18).toString('hex');
const store = new StateStore({ dataDir: DATA_DIR });
const usageTracker = new TranscriptUsageTracker();
const social = new SocialEngine(store);
const sseClients = new Set();

let bridgePort = 0;
let lastFallbackEventTs = 0;
let runtimeFilesWritten = [];

function buildSnapshot() {
  const usage = store.session.transcriptPath
    ? usageTracker.update(store.session.transcriptPath, store.session.conversationId)
    : usageTracker.getSnapshot();
  return store.getSnapshot({
    usage,
    visit: social.getActiveVisit(),
    overlay: overlayManager.getStatus(),
  });
}

function broadcastRaw(eventType, dataObj) {
  if (sseClients.size === 0) return;
  const payload = `event: ${eventType}\ndata: ${JSON.stringify(dataObj)}\n\n`;
  for (const res of sseClients) {
    try {
      res.write(payload);
    } catch {
      sseClients.delete(res);
    }
  }
}

function broadcastState(eventType = 'state') {
  if (sseClients.size === 0) return;
  broadcastRaw(eventType, buildSnapshot());
}

const overlayManager = new OverlayManager({
  pluginRoot: PLUGIN_ROOT,
  dataDir: DATA_DIR,
  onStatusChange: () => broadcastState(),
  onVisibilityChange: (visible) => broadcastRaw('overlay_visibility', { visible }),
});

let requestGracefulReload = null;

function buildCatalogPayload({ inlineImages = false } = {}) {
  const characters = CHARACTER_IDS.map((id) => {
    const c = CHARACTERS[id];
    const item = {
      id: c.id,
      name: c.name,
      enName: c.enName,
      title: c.title,
      accent: c.accent,
      accentSoft: c.accentSoft,
      particleTheme: c.particleTheme,
      signatureLabel: c.signatureLabel,
      timeSlot: c.timeSlot,
      bio: c.bio,
      avatarUrl: `/assets/characters/${id}/avatar.webp`,
      portraitUrl: `/assets/characters/${id}/portrait.webp`,
    };
    if (inlineImages) {
      for (const [key, rel] of [
        ['avatarDataUrl', join(ASSETS_DIR, 'characters', id, 'avatar.webp')],
        ['portraitDataUrl', join(ASSETS_DIR, 'characters', id, 'portrait.webp')],
      ]) {
        try {
          if (existsSync(rel)) {
            item[key] = `data:image/webp;base64,${readFileSync(rel).toString('base64')}`;
          }
        } catch {}
      }
    }
    return item;
  });

  return {
    characters,
    poses: POSES.map((id) => ({ id, label: POSE_LABELS[id] || id })),
    visitScripts: VISIT_SCRIPTS.map((s) => ({
      id: s.id,
      title: s.title,
      host: s.host,
      visitor: s.visitor,
      turnCount: s.turns.length,
    })),
  };
}

let lastOfficialTitleSyncAt = 0;

async function syncOfficialTitlesFromLs() {
  const lsAddr = process.env.ANTIGRAVITY_LS_ADDRESS || '';
  const csrf = process.env.ANTIGRAVITY_CSRF_TOKEN || '';
  if (!lsAddr || !csrf) return;
  const tracked = Array.from(store.sessions.values()).filter((s) => s.id && s.id !== '__default__');
  if (tracked.length === 0) return;
  let anyChanged = false;
  for (const sess of tracked) {
    if (!sess.id) continue;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 350);
    try {
      const res = await fetch(`http://${lsAddr}/product.v1.ConversationService/GetConversation`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Connect-Protocol-Version': '1',
          'x-antigravity-csrf-token': csrf,
        },
        body: JSON.stringify({ conversationId: sess.id }),
        signal: controller.signal,
      });
      if (!res.ok) continue;
      const data = await res.json();
      const clean = (v) => String(v || '').replace(/\s+/g, ' ').trim();
      const title = clean(data?.annotations?.title) || clean(data?.state?.summary) || '';
      const rawParent = typeof data?.metadata?.parentConversationId === 'string' ? data.metadata.parentConversationId : '';
      const rawRoot = typeof data?.metadata?.rootConversationId === 'string' ? data.metadata.rootConversationId : '';
      const parentId = rawParent || (rawRoot && rawRoot !== sess.id ? rawRoot : '');
      if (parentId) {
        if (store.registerSubagents(parentId, [sess.id])) anyChanged = true;
        continue;
      }
      if (title && store.syncSessionMeta(sess.id, { title })) {
        anyChanged = true;
      }
    } catch {
      // fail-open
    } finally {
      clearTimeout(timer);
    }
  }
  if (anyChanged) broadcastState();
}

function handleHookPayload(event) {
  if (!event || typeof event !== 'object') return { ok: false, error: 'Invalid hook event' };
  const result = store.ingestHookEvent(event);
  if (result.ignoredSubagent) {
    if (result.changed) broadcastState();
    return { ok: true, ignoredSubagent: true, pose: store.getActivePose(), completedTurn: false };
  }
  if (event.transcriptPath) {
    const sid = event.conversationId || store.focusedSessionId || '__default__';
    const usageSnap = usageTracker.update(event.transcriptPath, sid);
    store.syncSessionMeta(sid, {
      title: usageSnap.title,
      usage: usageSnap,
      childConversationIds: usageSnap.childConversationIds,
      transcriptPath: event.transcriptPath,
      modelName: usageSnap.model,
    });
    store.syncTranscriptPrompt(usageSnap.pendingPrompt, sid);
  }
  if (result.hadError) {
    social.onToolError();
  }
  if (result.completedTurn) {
    social.onTurnCompleted({ turnToolCount: result.turnToolCount });
  }
  broadcastState();
  return { ok: true, pose: store.getActivePose(), completedTurn: result.completedTurn };
}

function handleSessionFocus(body) {
  const sessionId = String(body?.sessionId || body?.id || '').trim();
  if (!sessionId) return { ok: false, error: 'Missing sessionId' };
  const ok = store.focusSession(sessionId);
  if (ok) broadcastState();
  return { ok, snapshot: buildSnapshot() };
}

function handleSettingsPatch(patch) {
  const prevOverlay = store.settings.overlayEnabled;
  const saved = store.updateSettings(patch);
  if (saved.overlayEnabled !== prevOverlay || patch?.scale !== undefined || patch?.alwaysOnTop !== undefined) {
    overlayManager.configure({ port: bridgePort, token: bridgeToken, settings: saved });
  }
  broadcastState();
  return buildSnapshot();
}

function handleCharacterSwitch(body) {
  const id = body?.characterId || body?.id;
  if (!CHARACTER_IDS.includes(id)) {
    return { ok: false, error: 'Unknown characterId' };
  }
  social.switchCharacter(id, { reason: 'manual', announce: true });
  broadcastState();
  return { ok: true, snapshot: buildSnapshot() };
}

function handleInteract(body) {
  const action = body?.action || 'pat';
  if (action === 'pat') {
    if (store.easterEgg) {
      // Only 'active' stage accepts a poke to bust/feed; during busted/host_return/fed never interrupt or re-trigger!
      if (store.easterEgg.stage === 'active') {
        store.interactEasterEgg();
      }
    } else {
      store.triggerOverride('pat', { durationMs: 3600, reason: 'pat' });
    }
  } else if (action === 'signature') {
    // Guard against re-entering while an easter egg animation is already playing
    if (store.easterEgg) {
      if (store.easterEgg.stage === 'active') {
        store.interactEasterEgg();
      }
    } else {
      social.dismissVisit();
      store.startEasterEgg({ reason: 'manual' });
    }
  } else if (action === 'easter_action') {
    store.interactEasterEgg();
  } else if (action === 'summon_deepseek') {
    store.clearEasterEgg();
    social.switchCharacter('deepseek', { reason: 'visit-handoff', announce: false });
    store.setBubble('呜呜认错认错！大肥鱼乖乖来值班赔罪，绝不偷穿衣柜啦！', {
      speakerId: 'deepseek',
      durationMs: 6500,
      kind: 'handoff',
    });
  } else if (action === 'preview') {
    store.clearEasterEgg();
    const pose = POSES.includes(body?.pose) ? body.pose : 'idle';
    store.triggerOverride(pose, {
      durationMs: Math.min(12000, Math.max(1500, Number(body?.durationMs) || 5000)),
      reason: 'preview',
    });
  } else if (action === 'dismiss_bubble') {
    store.dismissBubble();
  } else if (action === 'wake') {
    store.clearEasterEgg();
    store.override = null;
    if (store.phase === 'sleeping') {
      store.phase = 'idle';
      store.statusLabel = '待机中';
    }
    store.lastActivityAt = Date.now();
  }
  broadcastState();
  return { ok: true, snapshot: buildSnapshot() };
}

function handleVisitAction(body, explicitAction = '') {
  const action = explicitAction || body?.action || 'start';
  if (action === 'start') {
    social.triggerVisit({ visitorId: body?.visitorId || null, trigger: 'manual' });
  } else if (action === 'next') {
    social.advanceVisit();
  } else if (action === 'dismiss') {
    social.dismissVisit();
  } else if (action === 'accept_shift') {
    social.acceptVisitorShift(body?.visitorId || '');
  }
  broadcastState();
  return { ok: true, snapshot: buildSnapshot() };
}

function handleOverlayAction(body) {
  const action = body?.action || '';
  if (action === 'show') {
    const saved = store.updateSettings({ overlayEnabled: true });
    overlayManager.configure({ port: bridgePort, token: bridgeToken, settings: saved });
  } else if (action === 'hide') {
    const saved = store.updateSettings({ overlayEnabled: false });
    overlayManager.configure({ port: bridgePort, token: bridgeToken, settings: saved });
  } else if (action === 'restart') {
    const saved = store.updateSettings({ overlayEnabled: true });
    overlayManager.configure({ port: bridgePort, token: bridgeToken, settings: saved });
    overlayManager.restart();
  } else if (action === 'reset_position') {
    store.updateSettings({ position: null });
    broadcastState('reset_position');
  }
  broadcastState();
  return { ok: true, snapshot: buildSnapshot() };
}

function safeResolveStatic(baseDir, relPath) {
  const decoded = decodeURIComponent(relPath.split('?')[0]);
  const clean = normalize(decoded).replace(/^([/\\])+/, '');
  const full = resolve(baseDir, clean);
  if (!full.startsWith(resolve(baseDir))) return null;
  if (!existsSync(full)) return null;
  try {
    if (!statSync(full).isFile()) return null;
  } catch {
    return null;
  }
  return full;
}

function writeRuntimeDiscovery(port) {
  const payload = JSON.stringify(
    {
      port,
      token: bridgeToken,
      pid: process.pid,
      startedAt: Date.now(),
      updatedAt: Date.now(),
    },
    null,
    2
  );
  runtimeFilesWritten = [];
  for (const dir of SHARED_DISCOVERY_DIRS) {
    try {
      mkdirSync(dir, { recursive: true });
      const dst = join(dir, 'runtime.json');
      const tmp = `${dst}.${process.pid}.tmp`;
      writeFileSync(tmp, payload + '\n', 'utf8');
      renameSync(tmp, dst);
      runtimeFilesWritten.push(dst);
    } catch {}
  }
}

function cleanupRuntimeDiscovery() {
  for (const file of runtimeFilesWritten) {
    try {
      const current = JSON.parse(readFileSync(file, 'utf8'));
      if (current?.pid === process.pid) rmSync(file, { force: true });
    } catch {}
  }
}

function pollFallbackHookFiles() {
  for (const dir of SHARED_DISCOVERY_DIRS) {
    const file = join(dir, 'last-hook-event.json');
    if (!existsSync(file)) continue;
    try {
      const ev = JSON.parse(readFileSync(file, 'utf8'));
      const ts = Number(ev?.timestamp || 0);
      if (ts > lastFallbackEventTs && Date.now() - ts < 30000) {
        lastFallbackEventTs = ts;
        handleHookPayload(ev);
      }
    } catch {}
  }
}

async function readJsonBody(req, maxBytes = 64 * 1024) {
  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > maxBytes) throw new Error('Payload too large');
  }
  if (!raw.trim()) return {};
  return JSON.parse(raw);
}

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(data));
}

function sendFile(res, filePath, cacheControl = 'no-store') {
  const ext = extname(filePath).toLowerCase();
  const mime = MIME_TYPES[ext] || 'application/octet-stream';
  const buf = readFileSync(filePath);
  res.writeHead(200, {
    'Content-Type': mime,
    'Cache-Control': cacheControl,
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(buf);
}

function createCoreHttpHandler({ requiredToken = '', allowSameOriginNoToken = true } = {}) {
  return async (req, res) => {
    const host = req.headers.host || '';
    if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host)) {
      res.writeHead(403);
      res.end();
      return;
    }
    const url = new URL(req.url || '/', `http://${host}`);
    const path = url.pathname;

    const isAuthorized = () => {
      if (!requiredToken) return true;
      const provided =
        req.headers['x-aidorm-token'] ||
        req.headers['x-sidecar-token'] ||
        req.headers['x-antigravity-sidecar-token'] ||
        (String(req.headers.authorization || '').startsWith('Bearer ')
          ? String(req.headers.authorization).slice(7)
          : '') ||
        url.searchParams.get('token') ||
        '';
      if (provided === requiredToken) return true;
      if (allowSameOriginNoToken && req.headers.origin === `http://${host}`) return true;
      if (allowSameOriginNoToken && req.method === 'GET' && !path.startsWith('/api/')) return true;
      return false;
    };

    if (path === '/healthz') {
      sendJson(res, 200, { ok: true, pid: process.pid, bridgePort });
      return;
    }

    if (path === '/preload.js') {
      res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(
        `(function(){const p=new URLSearchParams(location.search);const tk=p.get('token')||'';window.sidecar=window.sidecar||{fetch(u,init={}){const h=new Headers(init.headers||{});if(tk){h.set('x-aidorm-token',tk);h.set('x-sidecar-token',tk);}return fetch(u,{...init,headers:h});}};})();\n`
      );
      return;
    }

    // HTML entrypages
    if (path === '/' || path === '/panel' || path === '/panel.html') {
      sendFile(res, join(WEB_DIR, 'panel.html'));
      return;
    }
    if (path === '/pet' || path === '/pet.html') {
      const snap = buildSnapshot();
      const charId = snap.activeCharacter || 'claude';
      const pose = snap.pose || 'idle';
      const safeJson = JSON.stringify(snap).replace(/</g, '\\u003c');
      const preloads = [
        `<link rel="preload" as="image" href="/assets/characters/${charId}/${pose}.webp">`,
        `<link rel="preload" as="image" href="/assets/characters/${charId}/avatar.webp">`,
      ].join('\n  ');
      const bootstrap = `<script>window.__AI_DORM_INITIAL_STATE__=${safeJson};</script>`;
      const html = readFileSync(join(WEB_DIR, 'pet.html'), 'utf8')
        .replace('<!--AI_DORM_PRELOAD-->', preloads)
        .replace('<!--AI_DORM_BOOTSTRAP-->', bootstrap);
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      });
      res.end(html);
      return;
    }

    // Static web & assets
    if (path.startsWith('/web/')) {
      const target = safeResolveStatic(WEB_DIR, path.slice('/web/'.length));
      if (!target) { res.writeHead(404); res.end(); return; }
      sendFile(res, target, 'no-store');
      return;
    }
    if (path.startsWith('/assets/')) {
      const target = safeResolveStatic(ASSETS_DIR, path.slice('/assets/'.length));
      if (!target) { res.writeHead(404); res.end(); return; }
      sendFile(res, target, 'public, max-age=300');
      return;
    }
    if (['/pet.css', '/pet.js', '/alpha-shape.js', '/panel.css', '/panel.js'].includes(path)) {
      const target = safeResolveStatic(WEB_DIR, path.slice(1));
      if (!target) { res.writeHead(404); res.end(); return; }
      sendFile(res, target, 'no-store');
      return;
    }

    // SSE live event stream
    if (path === '/api/events' && req.method === 'GET') {
      if (!isAuthorized()) { sendJson(res, 403, { error: 'Forbidden' }); return; }
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
      });
      res.write(`event: state\ndata: ${JSON.stringify(buildSnapshot())}\n\n`);
      sseClients.add(res);
      req.on('close', () => sseClients.delete(res));
      return;
    }

    if (!isAuthorized()) {
      sendJson(res, 403, { error: 'Forbidden' });
      return;
    }

    if (path === '/api/state' && req.method === 'GET') {
      sendJson(res, 200, buildSnapshot());
      return;
    }

    if (path === '/api/catalog' && req.method === 'GET') {
      const inlineImages = url.searchParams.get('inline') === '1';
      sendJson(res, 200, buildCatalogPayload({ inlineImages }));
      return;
    }

    if (req.method === 'POST') {
      let body;
      try {
        body = await readJsonBody(req);
      } catch (err) {
        sendJson(res, 400, { error: err?.message || 'Invalid JSON' });
        return;
      }

      if (path === '/api/hook') {
        sendJson(res, 200, handleHookPayload(body));
        return;
      }
      if (path === '/api/settings') {
        sendJson(res, 200, handleSettingsPatch(body));
        return;
      }
      if (path === '/api/character') {
        const result = handleCharacterSwitch(body);
        sendJson(res, result.ok ? 200 : 400, result);
        return;
      }
      if (path === '/api/interact') {
        sendJson(res, 200, handleInteract(body));
        return;
      }
      if (path === '/api/visit') {
        sendJson(res, 200, handleVisitAction(body));
        return;
      }
      if (path === '/api/visit/next') {
        sendJson(res, 200, handleVisitAction(body, 'next'));
        return;
      }
      if (path === '/api/visit/accept-shift') {
        sendJson(res, 200, handleVisitAction(body, 'accept_shift'));
        return;
      }
      if (path === '/api/visit/dismiss') {
        sendJson(res, 200, handleVisitAction(body, 'dismiss'));
        return;
      }
      if (path === '/api/session/focus') {
        sendJson(res, 200, handleSessionFocus(body));
        return;
      }
      if (path === '/api/overlay') {
        sendJson(res, 200, handleOverlayAction(body));
        return;
      }
      if (path === '/api/reload') {
        sendJson(res, 200, { ok: true, reloading: true });
        if (typeof requestGracefulReload === 'function') {
          setTimeout(() => requestGracefulReload(), 80).unref?.();
        }
        return;
      }
    }

    res.writeHead(404);
    res.end();
  };
}

async function tryLoadOfficialSidecarSdk() {
  try {
    return await import('sidecar_sdk');
  } catch (err) {
    if (err?.code !== 'ERR_MODULE_NOT_FOUND') return null;
    try {
      const resolved = createRequire(import.meta.url).resolve('sidecar_sdk');
      return await import(pathToFileURL(resolved).href);
    } catch {
      return null;
    }
  }
}

async function startAuxPaneHost() {
  const hostWebPort = Number(process.env.ANTIGRAVITY_SIDECAR_WEB_PORT || 0);
  if (!hostWebPort) return null;

  const sdk = await tryLoadOfficialSidecarSdk();
  if (sdk && typeof sdk.SidecarApp === 'function' && typeof sdk.Response === 'function') {
    const { SidecarApp, Response } = sdk;
    const app = new SidecarApp();

    const readText = (rel) => readFileSync(join(WEB_DIR, rel), 'utf8');
    const htmlResp = (rel) =>
      new Response(readText(rel), {
        contentType: 'text/html; charset=utf-8',
        headers: { 'Cache-Control': 'no-store' },
      });

    app.api('/', () => htmlResp('panel.html'), 'GET');
    app.api('/panel.css', () => new Response(readText('panel.css'), { contentType: 'text/css; charset=utf-8', headers: { 'Cache-Control': 'no-store' } }), 'GET');
    app.api('/panel.js', () => new Response(readText('panel.js'), { contentType: 'text/javascript; charset=utf-8', headers: { 'Cache-Control': 'no-store' } }), 'GET');

    // Also expose character images via official Response AND data-url catalog fallback
    for (const charId of CHARACTER_IDS) {
      for (const file of ['avatar.webp', 'portrait.webp', ...POSES.map((p) => `${p}.webp`)]) {
        const route = `/assets/characters/${charId}/${file}`;
        const abs = join(ASSETS_DIR, 'characters', charId, file);
        app.api(
          route,
          () => new Response(readFileSync(abs), { contentType: 'image/webp', headers: { 'Cache-Control': 'public, max-age=300' } }),
          'GET'
        );
      }
    }

    app.api('/api/state', () => buildSnapshot(), 'GET');
    app.api('/api/catalog', () => buildCatalogPayload({ inlineImages: true }), 'GET');
    app.api('/api/settings', (data) => handleSettingsPatch(data), 'POST');
    app.api('/api/character', (data) => handleCharacterSwitch(data), 'POST');
    app.api('/api/interact', (data) => handleInteract(data), 'POST');
    app.api('/api/visit', (data) => handleVisitAction(data), 'POST');
    app.api('/api/visit/next', (data) => handleVisitAction(data, 'next'), 'POST');
    app.api('/api/visit/accept-shift', (data) => handleVisitAction(data, 'accept_shift'), 'POST');
    app.api('/api/visit/dismiss', (data) => handleVisitAction(data, 'dismiss'), 'POST');
    app.api('/api/session/focus', (data) => handleSessionFocus(data), 'POST');
    app.api('/api/overlay', (data) => handleOverlayAction(data), 'POST');

    app.run();
    return { mode: 'sidecar_sdk', close: () => {} };
  }

  // Fallback pure-Node HTTP server bound strictly to 127.0.0.1:ANTIGRAVITY_SIDECAR_WEB_PORT
  const uiToken = process.env.ANTIGRAVITY_SIDECAR_UI_TOKEN || '';
  const server = createServer(
    createCoreHttpHandler({ requiredToken: uiToken, allowSameOriginNoToken: true })
  );
  await new Promise((resolveListen, rejectListen) => {
    server.once('error', rejectListen);
    server.listen(hostWebPort, '127.0.0.1', resolveListen);
  });
  return { mode: 'http-fallback', close: () => server.close() };
}

async function start() {
  mkdirSync(DATA_DIR, { recursive: true });

  const isHostedSidecar = Boolean(process.env.ANTIGRAVITY_SIDECAR_WEB_PORT);
  const desiredBridgePort = Number(
    process.env.AI_DORM_BRIDGE_PORT || (isHostedSidecar ? 0 : process.env.AI_DORM_PORT || 18421)
  );

  const bridgeServer = createServer(
    createCoreHttpHandler({
      requiredToken: isHostedSidecar ? bridgeToken : '',
      allowSameOriginNoToken: true,
    })
  );

  await new Promise((resolveListen, rejectListen) => {
    bridgeServer.once('error', rejectListen);
    bridgeServer.listen(desiredBridgePort, '127.0.0.1', resolveListen);
  });

  const addr = bridgeServer.address();
  bridgePort = typeof addr === 'object' && addr ? addr.port : desiredBridgePort;
  writeRuntimeDiscovery(bridgePort);

  const auxHost = await startAuxPaneHost();

  // Start managed Windows transparent pet overlay (skip if AI_DORM_NO_OVERLAY=1 for headless tests)
  if (process.env.AI_DORM_NO_OVERLAY !== '1') {
    overlayManager.configure({ port: bridgePort, token: bridgeToken, settings: store.settings });
  }

  // Periodic state machine, multi-session live transcript watch, sleep check, rotation, autonomous visits/easter eggs, and fallback hook poll
  const tickTimer = setInterval(() => {
    pollFallbackHookFiles();
    let metaChanged = false;
    let promptChanged = false;
    let activityChanged = false;
    const tracked = store.getTrackedSessions();
    if (tracked.length > 0) {
      for (const sess of tracked) {
        const liveUsage = usageTracker.update(sess.transcriptPath, sess.id);
        if (store.syncSessionMeta(sess.id, {
          title: liveUsage.title,
          usage: liveUsage,
          childConversationIds: liveUsage.childConversationIds,
          modelName: liveUsage.model,
        })) {
          metaChanged = true;
        }
        if (store.syncTranscriptPrompt(liveUsage.pendingPrompt, sess.id)) {
          promptChanged = true;
        }
        const actRes = store.syncTranscriptActivity(liveUsage.latestActivity, sess.id);
        if (actRes.changed) activityChanged = true;
        if (actRes.errorEvent) social.onToolError();
      }
    } else if (store.session.transcriptPath) {
      const sid = store.session.conversationId || store.focusedSessionId || '__default__';
      const liveUsage = usageTracker.update(store.session.transcriptPath, sid);
      if (store.syncSessionMeta(sid, {
        title: liveUsage.title,
        usage: liveUsage,
        childConversationIds: liveUsage.childConversationIds,
        modelName: liveUsage.model,
      })) {
        metaChanged = true;
      }
      promptChanged = store.syncTranscriptPrompt(liveUsage.pendingPrompt, sid);
      const actRes = store.syncTranscriptActivity(liveUsage.latestActivity, sid);
      activityChanged = actRes.changed;
      if (actRes.errorEvent) social.onToolError();
    }
    const sChanged = store.tick();
    const vChanged = social.tick();
    if (metaChanged || promptChanged || activityChanged || sChanged || vChanged) {
      broadcastState();
    }
    const nowTs = Date.now();
    if (nowTs - lastOfficialTitleSyncAt >= 15000) {
      lastOfficialTitleSyncAt = nowTs;
      void syncOfficialTitlesFromLs();
    }
  }, 750);
  tickTimer.unref?.();

  // Periodic SSE keepalive ping
  const pingTimer = setInterval(() => {
    for (const res of sseClients) {
      try { res.write(': ping\n\n'); } catch { sseClients.delete(res); }
    }
  }, 15000);
  pingTimer.unref?.();

  if (!isHostedSidecar) {
    console.log(`AI Dorm standalone console: http://127.0.0.1:${bridgePort}/`);
    console.log(`AI Dorm pet view:           http://127.0.0.1:${bridgePort}/pet`);
  }

  let shuttingDown = false;
  const shutdown = () => {
    if (shuttingDown) return;
    shuttingDown = true;
    clearInterval(tickTimer);
    clearInterval(pingTimer);
    overlayManager.dispose();
    cleanupRuntimeDiscovery();
    for (const res of sseClients) {
      try { res.end(); } catch {}
    }
    sseClients.clear();
    try { auxHost?.close?.(); } catch {}
    try { bridgeServer.close(); } catch {}
    setTimeout(() => process.exit(0), 250).unref?.();
  };

  requestGracefulReload = shutdown;

  for (const sig of ['SIGTERM', 'SIGINT']) {
    process.once(sig, shutdown);
  }
  process.once('exit', () => {
    overlayManager.dispose();
    cleanupRuntimeDiscovery();
  });
}

start().catch((err) => {
  console.error('[ai-dorm] fatal startup error:', err);
  process.exit(1);
});
