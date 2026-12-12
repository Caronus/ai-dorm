/**
 * AI Dorm Floating Pet Renderer
 * - Instant first paint via inline bootstrap state & preloaded sprites
 * - Offscreen double-buffered Canvas sprite drawing (zero flicker)
 * - Warm hide/show pause support (0% CPU when overlay is hidden)
 * - Unified compact speaker header (real character avatar + name + smart × close)
 * - Visit-only "换XX值班" button + click dialogue text to advance visit line
 */

import { alphaBounds, computeOverlayHitShapes } from '/web/alpha-shape.js';

const params = new URLSearchParams(location.search);
const token = params.get('token') || '';
const webviewBridge = window.chrome && window.chrome.webview ? window.chrome.webview : null;

const ACCENTS = {
  claude: {
    name: '克小姐',
    accent: '#E07B32',
    accentSoft: 'rgba(224, 123, 50, 0.16)',
    bg: 'rgba(255, 251, 242, 0.96)',
    border: 'rgba(226, 190, 146, 0.88)',
    text: '#4B3629',
    sub: '#8A6E5B',
    shadow: 'rgba(118, 80, 44, 0.14)',
    particle: 'steam',
  },
  gemini: {
    name: '极其猫',
    accent: '#7D5CE6',
    accentSoft: 'rgba(125, 92, 230, 0.15)',
    bg: 'rgba(250, 246, 255, 0.96)',
    border: 'rgba(204, 190, 246, 0.90)',
    text: '#332654',
    sub: '#6F5F99',
    shadow: 'rgba(84, 62, 150, 0.14)',
    particle: 'star',
  },
  gpt: {
    name: '防御龙',
    accent: '#6F82B8',
    accentSoft: 'rgba(111, 130, 184, 0.16)',
    bg: 'rgba(248, 249, 254, 0.96)',
    border: 'rgba(198, 206, 232, 0.92)',
    text: '#2E3650',
    sub: '#6A7596',
    shadow: 'rgba(66, 78, 120, 0.13)',
    particle: 'rune',
  },
  deepseek: {
    name: '大肥鱼',
    accent: '#326FD4',
    accentSoft: 'rgba(50, 111, 212, 0.15)',
    bg: 'rgba(244, 249, 255, 0.96)',
    border: 'rgba(182, 212, 247, 0.90)',
    text: '#1F3659',
    sub: '#54739E',
    shadow: 'rgba(42, 86, 154, 0.14)',
    particle: 'bubble',
  },
};

const actor = document.getElementById('actor');
const spriteCanvas = document.getElementById('sprite');
const spriteCtx = spriteCanvas.getContext('2d', { willReadFrequently: true });
const particleCanvas = document.getElementById('particles');
const pCtx = particleCanvas.getContext('2d');

const bufferCanvas = document.createElement('canvas');
const bufferCtx = bufferCanvas.getContext('2d', { willReadFrequently: true });

const bubbleEl = document.getElementById('bubble');
const bubbleAvatarEl = document.getElementById('bubble-avatar');
const bubbleSpeakerEl = document.getElementById('bubble-speaker');
const btnBubbleDismiss = document.getElementById('btn-bubble-dismiss');
const bubbleContextEl = document.getElementById('bubble-context');
const bubbleBadgeEl = document.getElementById('bubble-badge');
const bubbleDetailEl = document.getElementById('bubble-detail');
const bubbleMetaEl = document.getElementById('bubble-meta');
const bubbleTextEl = document.getElementById('bubble-text');
const visitActionsEl = document.getElementById('visit-actions');
const btnVisitShift = document.getElementById('btn-visit-shift');

const hudEl = document.getElementById('hud');
const hudSessionBtn = document.getElementById('hud-session-btn');
const hudDotEl = document.getElementById('hud-dot');
const hudStatusEl = document.getElementById('hud-status');
const hudSessBadgeEl = document.getElementById('hud-sess-badge');
const hudTokensEl = document.getElementById('hud-tokens');
const hudGhostEl = document.getElementById('hud-ghost');
const sessionPopoverEl = document.getElementById('session-popover');
const sessionPopoverCountEl = document.getElementById('session-popover-count');
const sessionPopoverListEl = document.getElementById('session-popover-list');
const fallbackMenuEl = document.getElementById('fallback-menu');

let state = null;
let detailedTokens = false;
let currentMask = null;
let currentBodyBounds = null;
let lastShapeSentAt = 0;
let nativeMenuOpen = false;
let lastVisitorId = '';
let overlayVisible = true;
let rafId = 0;

// Blink state machine
let blinkActive = false;
let nextBlinkAt = performance.now() + 2600;
let blinkEndsAt = 0;
let doubleBlinkPending = false;

// Jelly spring, drag sway & 60fps stage choreography (flee sprint, host dash-in, fed hop, startle, pop-in)
let jellyVal = 0;
let jellyVel = 0;
let dragTilt = 0;
let dragTargetTilt = 0;
let isDragging = false;
let pointerDown = null;
let lastTapAt = 0;
let stageAnim = null; // { kind: 'flee'|'return'|'fed'|'startle'|'enter', startedAt, dir, lastTrailAt }
let lastFleeDir = 1;

// Image cache
const imageCache = new Map();
let activeImage = null;
let activeImageKey = '';
let blinkImage = null;
let loadSeq = 0;

// 8-theme particle system
const particles = [];
let lastParticleSpawn = 0;
let lastFrameTime = performance.now();

function apiFetch(url, init = {}) {
  const headers = new Headers(init.headers || {});
  if (token) headers.set('x-aidorm-token', token);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(url, { ...init, headers });
}

async function apiPostApply(url, payload) {
  try {
    const res = await apiFetch(url, {
      method: 'POST',
      body: JSON.stringify(payload || {}),
    });
    if (!res.ok) return null;
    const out = await res.json();
    if (out && out.snapshot) {
      applyState(out.snapshot);
    } else if (out && out.activeCharacter) {
      applyState(out);
    }
    return out;
  } catch {
    return null;
  }
}

function postNative(payload) {
  if (!webviewBridge) return;
  try {
    webviewBridge.postMessage(payload);
  } catch {}
}

async function loadImage(url) {
  if (imageCache.has(url)) return imageCache.get(url);
  const promise = new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = url;
  });
  imageCache.set(url, promise);
  if (imageCache.size > 48) {
    const oldest = imageCache.keys().next().value;
    if (oldest) imageCache.delete(oldest);
  }
  try {
    return await promise;
  } catch (err) {
    imageCache.delete(url);
    throw err;
  }
}

function computeMaskFromCurrentSprite() {
  if (!activeImage) return;
  const w = Math.max(1, Math.round(actor.clientWidth));
  const h = Math.max(1, Math.round(actor.clientHeight));
  if (bufferCanvas.width !== w || bufferCanvas.height !== h) {
    bufferCanvas.width = w;
    bufferCanvas.height = h;
  }
  bufferCtx.clearRect(0, 0, w, h);
  const fit = Math.min((w * 0.94) / activeImage.naturalWidth, (h * 0.94) / activeImage.naturalHeight);
  const dw = activeImage.naturalWidth * fit;
  const dh = activeImage.naturalHeight * fit;
  bufferCtx.drawImage(activeImage, w / 2 - dw / 2, h * 0.96 - dh, dw, dh);
  const mask = bufferCtx.getImageData(0, 0, w, h);
  const bounds = alphaBounds(mask.data, w, h);
  if (bounds) {
    currentMask = mask;
    currentBodyBounds = bounds;
    reportShape(true);
  }
}

async function syncSpriteForState() {
  if (!state) return;
  const charId = state.activeCharacter || 'claude';
  const pose = state.visit
    ? (state.visit.speakerRole === 'host' ? state.visit.pose || 'happy' : 'idle')
    : (state.pose || 'idle');
  const key = `${charId}:${pose}`;
  if (key === activeImageKey && activeImage) return;

  const seq = ++loadSeq;
  const primaryUrl = `/assets/characters/${charId}/${pose}.webp`;
  const blinkUrl = `/assets/characters/${charId}/idle_blink.webp`;

  try {
    const [img, bImg] = await Promise.all([
      loadImage(primaryUrl),
      loadImage(blinkUrl).catch(() => null),
    ]);
    if (seq !== loadSeq) return;
    activeImage = img;
    blinkImage = bImg;
    activeImageKey = key;
    if (stageAnim && stageAnim.kind === 'await_return' && stageAnim.expectedKey === key) {
      stageAnim = { kind: 'return', startedAt: performance.now(), dir: stageAnim.dir || lastFleeDir, lastTrailAt: 0 };
      jellyVel = 4.8;
    }
    if (pose === 'happy') spawnBurst('confetti', 14);
    else if (pose === 'pat') spawnBurst('heart', 8);
    else if (pose === 'thinking') spawnBurst('spark', 5);
    else if (pose === 'signature') {
      spawnBurst(ACCENTS[charId]?.particle || 'star', 10);
      if (charId !== 'deepseek') {
        loadImage(`/assets/characters/${charId}/signature_flee.webp`).catch(() => {});
        loadImage(`/assets/characters/${charId}/oops.webp`).catch(() => {});
      }
    }
    computeMaskFromCurrentSprite();
  } catch {
    if (seq !== loadSeq) return;
    if (pose !== 'idle') {
      const fallbackPose = pose === 'signature_flee' ? 'signature' : 'idle';
      try {
        activeImage = await loadImage(`/assets/characters/${charId}/${fallbackPose}.webp`);
        activeImageKey = `${charId}:${fallbackPose}`;
        computeMaskFromCurrentSprite();
      } catch {}
    }
  }
}

function spawnParticle(kind, xNorm = 0.5, yNorm = 0.45) {
  const w = particleCanvas.width || 240;
  const h = particleCanvas.height || 240;
  const colors = {
    star: ['#B8A8FF', '#FFD166', '#9CE6FF', '#FFACE4'],
    bubble: ['#8FD3FF', '#C4EBFF', '#64A8FF'],
    heart: ['#FF7A9C', '#FF9FB8', '#FFB36B'],
    spark: ['#FFD166', '#FFF0A8', '#FFAD5A'],
    zzz: ['#B5C4EE', '#D8E1FA'],
    steam: ['#FFF2E2', '#FFE1C2'],
    rune: ['#CFD6F5', '#A9B6E8', '#E9ECFF'],
    confetti: ['#FF7A9C', '#FFD166', '#72E0A8', '#7FB6FF', '#B896FF'],
  };
  const palette = colors[kind] || colors.star;
  const color = palette[Math.floor(Math.random() * palette.length)];

  particles.push({
    kind,
    x: w * xNorm + (Math.random() - 0.5) * w * 0.48,
    y: h * yNorm + (Math.random() - 0.5) * h * 0.25,
    vx: (Math.random() - 0.5) * (kind === 'confetti' ? 68 : 20),
    vy: kind === 'confetti' ? -(45 + Math.random() * 55) : -(18 + Math.random() * 28),
    gravity: kind === 'confetti' ? 110 : -4,
    size: kind === 'zzz' ? 11 + Math.random() * 6 : 6 + Math.random() * 7,
    rot: Math.random() * Math.PI * 2,
    vrot: (Math.random() - 0.5) * 3.5,
    life: 0,
    maxLife: kind === 'zzz' ? 2.4 : kind === 'steam' ? 1.9 : 1.35 + Math.random() * 0.7,
    color,
  });
  if (particles.length > 48) particles.shift();
}

function spawnBurst(kind, count = 8) {
  for (let i = 0; i < count; i++) {
    spawnParticle(kind, 0.5, 0.42);
  }
}

function drawParticles(dt) {
  const w = Math.max(1, Math.round(actor.clientWidth));
  const h = Math.max(1, Math.round(actor.clientHeight));
  if (particleCanvas.width !== w || particleCanvas.height !== h) {
    particleCanvas.width = w;
    particleCanvas.height = h;
  }
  pCtx.clearRect(0, 0, w, h);

  const now = performance.now();
  const pose = state?.pose || 'idle';
  const charId = state?.activeCharacter || 'claude';
  const interval =
    pose === 'sleeping' ? 1100 :
    pose === 'signature' ? 420 :
    pose === 'thinking' ? 750 :
    pose === 'happy' ? 520 :
    pose === 'pat' ? 380 :
    2600;

  if (now - lastParticleSpawn >= interval) {
    lastParticleSpawn = now;
    if (pose === 'sleeping') spawnParticle('bubble', 0.66, 0.24);
    else if (pose === 'pat') spawnParticle('heart', 0.5, 0.22);
    else if (pose === 'thinking') spawnParticle(charId === 'gpt' ? 'rune' : 'star', 0.68, 0.26);
    else if (pose === 'happy') spawnParticle('confetti', 0.5, 0.34);
    else if (pose === 'signature') spawnParticle(ACCENTS[charId]?.particle || 'star', 0.52, 0.42);
    else if (charId === 'gemini') spawnParticle('star', 0.5, 0.35);
    else if (charId === 'deepseek') spawnParticle('bubble', 0.52, 0.45);
    else if (charId === 'gpt') spawnParticle('rune', 0.52, 0.36);
  }

  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.life += dt;
    if (p.life >= p.maxLife) {
      particles.splice(i, 1);
      continue;
    }
    p.vy += p.gravity * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.rot += p.vrot * dt;

    const progress = p.life / p.maxLife;
    const alpha = progress < 0.2 ? progress / 0.2 : Math.max(0, 1 - (progress - 0.2) / 0.8);

    pCtx.save();
    pCtx.globalAlpha = alpha * 0.92;
    pCtx.translate(p.x, p.y);
    pCtx.rotate(p.kind === 'zzz' || p.kind === 'steam' ? 0 : p.rot);
    pCtx.fillStyle = p.color;
    pCtx.strokeStyle = p.color;

    if (p.kind === 'star') {
      const r = p.size;
      pCtx.beginPath();
      for (let k = 0; k < 8; k++) {
        const a = (k * Math.PI) / 4;
        const rr = k % 2 === 0 ? r : r * 0.34;
        if (k === 0) pCtx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
        else pCtx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      pCtx.closePath();
      pCtx.fill();
    } else if (p.kind === 'bubble') {
      pCtx.lineWidth = 1.6;
      pCtx.beginPath();
      pCtx.arc(0, 0, p.size * 0.72, 0, Math.PI * 2);
      pCtx.stroke();
      pCtx.fillStyle = 'rgba(255,255,255,0.65)';
      pCtx.beginPath();
      pCtx.arc(-p.size * 0.22, -p.size * 0.22, p.size * 0.18, 0, Math.PI * 2);
      pCtx.fill();
    } else if (p.kind === 'heart') {
      const s = p.size * 0.6;
      pCtx.beginPath();
      pCtx.moveTo(0, s * 0.8);
      pCtx.bezierCurveTo(-s * 1.3, 0, -s * 1.1, -s * 1.1, 0, -s * 0.35);
      pCtx.bezierCurveTo(s * 1.1, -s * 1.1, s * 1.3, 0, 0, s * 0.8);
      pCtx.fill();
    } else if (p.kind === 'spark') {
      const r = p.size * 0.7;
      pCtx.beginPath();
      pCtx.arc(0, 0, r * 0.45, 0, Math.PI * 2);
      pCtx.fill();
      pCtx.lineWidth = 1.5;
      pCtx.beginPath();
      pCtx.moveTo(-r, 0); pCtx.lineTo(r, 0);
      pCtx.moveTo(0, -r); pCtx.lineTo(0, r);
      pCtx.stroke();
    } else if (p.kind === 'zzz') {
      pCtx.font = `700 ${Math.round(p.size)}px "Segoe UI", sans-serif`;
      pCtx.fillText('Z', 0, 0);
    } else if (p.kind === 'steam') {
      pCtx.lineWidth = 2;
      pCtx.beginPath();
      pCtx.moveTo(0, p.size * 0.6);
      pCtx.quadraticCurveTo(p.size * 0.45, 0, -p.size * 0.2, -p.size * 0.7);
      pCtx.stroke();
    } else if (p.kind === 'rune') {
      const r = p.size * 0.68;
      pCtx.lineWidth = 1.5;
      pCtx.beginPath();
      pCtx.moveTo(0, -r); pCtx.lineTo(r * 0.75, 0); pCtx.lineTo(0, r); pCtx.lineTo(-r * 0.75, 0);
      pCtx.closePath();
      pCtx.stroke();
    } else if (p.kind === 'confetti') {
      pCtx.fillRect(-p.size * 0.45, -p.size * 0.22, p.size * 0.9, p.size * 0.44);
    }
    pCtx.restore();
  }
}

function rectOf(el, pad = 6, requireVisibleClass = false) {
  if (!el || el.hidden) return null;
  if (requireVisibleClass && !el.classList.contains('visible')) return null;
  const style = getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden') return null;
  const r = el.getBoundingClientRect();
  if (r.width <= 0 || r.height <= 0) return null;
  return {
    x: Math.max(0, Math.floor(r.left - pad)),
    y: Math.max(0, Math.floor(r.top - pad)),
    width: Math.ceil(r.width + pad * 2),
    height: Math.ceil(r.height + pad * 2),
  };
}

function positionFloatingElements() {
  const actorRect = actor.getBoundingClientRect();
  if (currentBodyBounds && !hudEl.classList.contains('hidden')) {
    const feetY = actorRect.top + currentBodyBounds.y + currentBodyBounds.height;
    const clampedTop = Math.round(Math.max(4, Math.min(feetY + 3, window.innerHeight - hudEl.offsetHeight - 4)));
    hudEl.style.top = `${clampedTop}px`;
    hudEl.style.bottom = 'auto';
  }
  if (bubbleEl.classList.contains('visible')) {
    const headY = currentBodyBounds ? actorRect.top + currentBodyBounds.y : actorRect.top + 14;
    const bh = bubbleEl.offsetHeight || 40;
    const desiredTop = Math.round(Math.max(4, Math.min(headY - bh - 10, actorRect.top + 8)));
    bubbleEl.style.top = `${desiredTop}px`;
  }
}

function reportShape(force = false) {
  const now = performance.now();
  if (!force && now - lastShapeSentAt < 120) return;
  if (!currentMask) return;
  lastShapeSentAt = now;

  positionFloatingElements();
  const actorRect = actor.getBoundingClientRect();
  const bubbleRect = rectOf(bubbleEl, 0, true);
  const hudRect = hudEl.classList.contains('hidden') ? null : rectOf(hudEl, 0, false);

  const shapes = computeOverlayHitShapes({
    data: currentMask.data,
    width: currentMask.width,
    height: currentMask.height,
    actorOffset: { x: actorRect.left, y: actorRect.top },
    bodyBounds: currentBodyBounds,
    bubbleRect,
    hudRect,
  });

  if (sessionPopoverEl && !sessionPopoverEl.hidden) {
    const popRect = rectOf(sessionPopoverEl, 0, false);
    if (popRect) {
      shapes.rects.push(popRect);
      shapes.recovery.push(popRect);
    }
  }

  postNative({
    type: 'shape',
    viewportW: window.innerWidth,
    viewportH: window.innerHeight,
    rects: shapes.rects,
    recovery: shapes.recovery,
    bodyBounds: shapes.bodyBounds,
  });
}

function renderFrame(now) {
  rafId = 0;
  if (!overlayVisible) return;

  const dt = Math.min(0.05, Math.max(0.001, (now - lastFrameTime) / 1000));
  lastFrameTime = now;

  const isIdle = (state?.pose || 'idle') === 'idle' && !state?.visit;
  if (isIdle && blinkImage) {
    if (!blinkActive && now >= nextBlinkAt) {
      blinkActive = true;
      blinkEndsAt = now + 135;
      doubleBlinkPending = !doubleBlinkPending && Math.random() < 0.24;
    } else if (blinkActive && now >= blinkEndsAt) {
      blinkActive = false;
      nextBlinkAt = doubleBlinkPending ? now + 165 : now + 2600 + Math.random() * 3800;
    }
  } else {
    blinkActive = false;
  }

  const k = 150;
  const damping = 13;
  jellyVel += (-k * jellyVal - damping * jellyVel) * dt;
  jellyVal += jellyVel * dt;
  if (Math.abs(jellyVal) < 0.0005 && Math.abs(jellyVel) < 0.001) {
    jellyVal = 0;
    jellyVel = 0;
  }

  dragTilt += (dragTargetTilt - dragTilt) * Math.min(1, dt * 14);
  if (!isDragging) dragTargetTilt *= Math.pow(0.08, dt);

  const imgToDraw = blinkActive && blinkImage ? blinkImage : activeImage;
  const w = Math.max(1, Math.round(actor.clientWidth));
  const h = Math.max(1, Math.round(actor.clientHeight));

  if (imgToDraw) {
    if (bufferCanvas.width !== w || bufferCanvas.height !== h) {
      bufferCanvas.width = w;
      bufferCanvas.height = h;
    }
    bufferCtx.clearRect(0, 0, w, h);

    const pose = state?.pose || 'idle';
    const charId = state?.activeCharacter || 'claude';
    const sec = now / 1000;
    const breathSpeed = pose === 'sleeping' ? 1.4 : pose === 'running' ? 7.2 : pose === 'happy' ? 5.2 : 2.35;
    const breathAmp = pose === 'sleeping' ? 0.025 : pose === 'happy' ? 0.032 : 0.016;
    const breath = Math.sin(sec * breathSpeed) * breathAmp;

    const scaleY = 1 + breath - jellyVal * 0.14;
    const scaleX = 1 - breath * 0.65 + jellyVal * 0.12;
    const floatY =
      (charId === 'gemini' && pose === 'signature')
        ? Math.sin(sec * 2.8) * 7 - 6
        : pose === 'happy'
          ? -Math.abs(Math.sin(sec * 5.2)) * 6
          : pose === 'running'
            ? -Math.abs(Math.sin(sec * 14)) * 1.8
            : 0;
    const ambientRot =
      pose === 'thinking'
        ? Math.sin(sec * 1.6) * 2.8
        : pose === 'happy'
          ? Math.sin(sec * 5.2) * 3.2
          : pose === 'sleeping'
            ? Math.sin(sec * 1.1) * 1.8
            : 0;

    // Evaluate 60fps procedural stage choreography (flee, return, fed, startle, enter)
    let animX = 0;
    let animY = 0;
    let animRot = 0;
    let animScaleX = 1;
    let animScaleY = 1;
    let animFlipX = 1;
    let animAlpha = 1;

    if (stageAnim) {
      const t = (now - stageAnim.startedAt) / 1000;
      const dir = stageAnim.dir || 1;
      if (stageAnim.kind === 'flee') {
        animFlipX = dir < 0 ? -1 : 1;
        if (t < 0.09) {
          // Beat 1a: brief startled crouch / anticipation squash
          const u = t / 0.09;
          const ease = u * (2 - u);
          animY = ease * 3.5;
          animScaleY = 1 - ease * 0.1;
          animScaleX = 1 + ease * 0.08;
          animRot = -dir * ease * 5;
        } else if (t < 0.32) {
          // Beat 1b: smooth parabolic startled hop -> lean forward into sprint
          const u = (t - 0.09) / 0.23;
          const arc = 4 * u * (1 - u); // 0 -> 1 -> 0 smooth gravity parabola
          animY = -arc * 18 + (1 - u) * 3.5 * (1 - arc);
          animScaleY = 1 + arc * 0.09 - (1 - u) * 0.06;
          animScaleX = 1 - arc * 0.06 + (1 - u) * 0.05;
          animRot = dir * (-5 + u * 13); // smoothly rotates from -5 deg to +8 deg
        } else if (t < 1.38) {
          // Beat 2: continuous stride-by-stride chibi sprint off-screen (4.2 steps/sec)
          const runT = t - 0.32;
          const p = runT / 1.06;
          const easeX = 0.16 * p + 0.84 * p * p;
          const stepPhase = (runT * 4.2) % 1;
          const stepArc = 4 * stepPhase * (1 - stepPhase); // smooth parabolic hop per footstep
          const landingSquash = stepPhase < 0.18 ? (1 - stepPhase / 0.18) : 0;

          animX = dir * easeX * (w * 0.94);
          animY = -stepArc * (7.5 + p * 2.5) + landingSquash * 2.2;
          animScaleY = 1 + stepArc * 0.045 - landingSquash * 0.06;
          animScaleX = 1 - stepArc * 0.035 + landingSquash * 0.05;
          animRot = dir * (8 + p * 6 + Math.sin(runT * 4.2 * Math.PI * 2) * 2.2);
          animAlpha = p > 0.72 ? Math.max(0, 1 - (p - 0.72) / 0.28) : 1;

          if (p < 0.84 && now - stageAnim.lastTrailAt >= 85) {
            stageAnim.lastTrailAt = now;
            const trailX = Math.max(0.08, Math.min(0.92, 0.5 + (animX - dir * 26) / Math.max(1, w)));
            spawnParticle('bubble', trailX, 0.78);
            spawnParticle('steam', trailX, 0.87);
          }
        } else if (state?.bubble?.stage === 'busted' || t < 3.6) {
          // Beat 3: keep stage empty until host_return actually arrives (no premature pop-back!)
          animAlpha = 0;
        } else {
          stageAnim = null;
        }
      } else if (stageAnim.kind === 'await_return') {
        // Hold off-screen (alpha 0) until the real host's oops.webp finishes swapping in
        animAlpha = 0;
        if (t > 1.5) {
          stageAnim = { kind: 'return', startedAt: now, dir: stageAnim.dir || lastFleeDir, lastTrailAt: 0 };
        }
      } else if (stageAnim.kind === 'return') {
        const dur = 0.58;
        if (t < dur) {
          const p = t / dur;
          // Fast dash-in from opposite side, then smooth skid-brake stop at center
          const easeOut = 1 - Math.pow(1 - p, 3);
          const settle = p > 0.7 ? Math.sin(((p - 0.7) / 0.3) * Math.PI) * 5 : 0;
          animX = -dir * (1 - easeOut) * (w * 0.72) + dir * settle;
          if (p < 0.72) {
            const stepPhase = (t * 4.6) % 1;
            const stepArc = 4 * stepPhase * (1 - stepPhase);
            animY = -stepArc * 7 * (1 - p * 0.7);
            animRot = dir * (1 - p) * 9;
          } else {
            // Skid-brake crouch & upright settle
            const bp = (p - 0.72) / 0.28;
            const brakeSquash = Math.sin(bp * Math.PI);
            animY = brakeSquash * 3;
            animScaleY = 1 - brakeSquash * 0.07;
            animScaleX = 1 + brakeSquash * 0.06;
            animRot = -dir * brakeSquash * 4;
          }
          animAlpha = Math.min(1, p / 0.18);
          if (p > 0.58 && !stageAnim.skidPuffed) {
            stageAnim.skidPuffed = true;
            spawnParticle('steam', 0.5 - dir * 0.12, 0.88);
            spawnParticle('steam', 0.5 - dir * 0.06, 0.90);
          }
        } else {
          stageAnim = null;
        }
      } else if (stageAnim.kind === 'fed') {
        const dur = 1.05;
        if (t < dur) {
          const decay = 1 - t / dur;
          animY = -Math.abs(Math.sin(t * Math.PI * 3.6)) * 18 * decay;
          animRot = Math.sin(t * Math.PI * 4) * 7 * decay;
        } else {
          stageAnim = null;
        }
      } else if (stageAnim.kind === 'startle') {
        const dur = 0.42;
        if (t < dur) {
          const p = t / dur;
          animY = -Math.sin(p * Math.PI) * 14;
          animX = Math.sin(t * 50) * 3.5 * (1 - p);
        } else {
          stageAnim = null;
        }
      } else if (stageAnim.kind === 'enter') {
        const dur = 0.46;
        if (t < dur) {
          const p = t / dur;
          const spring = 1 - Math.exp(-8 * p) * Math.cos(p * Math.PI * 1.5);
          animY = (1 - spring) * 20;
          animScaleY = 0.88 + 0.12 * spring;
          animScaleX = 1.12 - 0.12 * spring;
          animAlpha = Math.min(1, p / 0.25);
        } else {
          stageAnim = null;
        }
      }
    }

    const fit = Math.min((w * 0.94) / imgToDraw.naturalWidth, (h * 0.94) / imgToDraw.naturalHeight);
    const dw = imgToDraw.naturalWidth * fit;
    const dh = imgToDraw.naturalHeight * fit;
    const anchorX = w / 2;
    const anchorY = h * 0.96;

    bufferCtx.save();
    bufferCtx.globalAlpha = animAlpha;
    bufferCtx.translate(anchorX + animX, anchorY + floatY + animY);
    bufferCtx.rotate(((dragTilt + ambientRot + animRot) * Math.PI) / 180);
    bufferCtx.scale(scaleX * animScaleX * animFlipX, scaleY * animScaleY);
    bufferCtx.drawImage(imgToDraw, -dw / 2, -dh, dw, dh);
    bufferCtx.restore();

    if (spriteCanvas.width !== w || spriteCanvas.height !== h) {
      spriteCanvas.width = w;
      spriteCanvas.height = h;
    }
    spriteCtx.globalCompositeOperation = 'copy';
    spriteCtx.drawImage(bufferCanvas, 0, 0);
    spriteCtx.globalCompositeOperation = 'source-over';

    if ((!currentMask || now - lastShapeSentAt >= 260) && animAlpha > 0.5 && Math.abs(animX) < 12) {
      const mask = bufferCtx.getImageData(0, 0, w, h);
      const bounds = alphaBounds(mask.data, w, h);
      if (bounds) {
        currentMask = mask;
        currentBodyBounds = bounds;
        reportShape(false);
      }
    }
  }

  drawParticles(dt);
  rafId = requestAnimationFrame(renderFrame);
}

function setOverlayVisible(nextVisible) {
  overlayVisible = Boolean(nextVisible);
  if (overlayVisible) {
    lastFrameTime = performance.now();
    if (!rafId) rafId = requestAnimationFrame(renderFrame);
    reportShape(true);
  } else if (rafId) {
    cancelAnimationFrame(rafId);
    rafId = 0;
  }
}

function renderBubbleAndHud() {
  if (!state) return;
  const charId = state.activeCharacter || 'claude';
  const theme = ACCENTS[charId] || ACCENTS.claude;
  const rootStyle = document.documentElement.style;
  rootStyle.setProperty('--accent', theme.accent);
  rootStyle.setProperty('--accent-soft', theme.accentSoft);
  rootStyle.setProperty('--bubble-bg', theme.bg);
  rootStyle.setProperty('--bubble-border', theme.border);
  rootStyle.setProperty('--bubble-text', theme.text);
  rootStyle.setProperty('--bubble-muted', theme.sub);
  rootStyle.setProperty('--hud-bg', theme.bg);
  rootStyle.setProperty('--hud-border', theme.border);
  rootStyle.setProperty('--hud-text', theme.text);
  rootStyle.setProperty('--hud-sub', theme.sub);
  rootStyle.setProperty('--hud-shadow', theme.shadow);

  const s = state.settings || {};
  actor.style.opacity = String(s.opacity ?? 1);

  hudEl.classList.toggle('hidden', s.showHud === false);
  const busyPoses = new Set(['thinking', 'reading', 'writing', 'running']);
  hudDotEl.classList.toggle('busy', busyPoses.has(state.pose));
  const sessionsList = Array.isArray(state.sessions) ? state.sessions : [];
  const workingCount = sessionsList.filter((item) => item.isWorking).length;
  const hasMultiSessions = sessionsList.length >= 2;
  hudStatusEl.textContent = state.statusLabel || '待机中';
  hudSessionBtn.classList.toggle('clickable', hasMultiSessions);
  if (hasMultiSessions) {
    hudSessBadgeEl.hidden = false;
    hudSessBadgeEl.textContent = workingCount >= 2 ? `${workingCount} ▾` : '▾';
    hudSessBadgeEl.classList.toggle('active-multi', workingCount >= 2);
  } else {
    hudSessBadgeEl.hidden = true;
    closeSessionPopover();
  }
  hudGhostEl.hidden = !s.clickThrough;

  const focusHint = hasMultiSessions && state.session?.title
    ? `当前跟随：${state.session.title}（点击状态栏切换会话）\n`
    : '';
  const u = state.usage;
  if (u && u.total > 0) {
    hudTokensEl.textContent = detailedTokens ? `${u.detailText}` : u.summaryText;
    hudEl.title = `${focusHint}本会话累计 ${u.total.toLocaleString()} tokens（输入 ${u.input.toLocaleString()} / 输出 ${u.output.toLocaleString()} / 缓存 ${u.cacheRead.toLocaleString()}）\n点击 Token 切换明细，右键打开桌宠菜单`;
  } else {
    hudTokensEl.textContent = '— tokens';
    hudEl.title = `${focusHint}等待 Antigravity 会话同步 Token 用量；右键打开桌宠菜单`;
  }

  if (!sessionPopoverEl.hidden) {
    renderSessionPopover(sessionsList);
  }

  const showBubbles = s.showBubbles !== false;
  if (showBubbles && state.visit) {
    const v = state.visit;
    lastVisitorId = v.visitorId || lastVisitorId;
    const speakerId = v.speakerId || v.visitorId || charId;
    const speakerTheme = ACCENTS[speakerId] || theme;

    bubbleAvatarEl.src = `/assets/characters/${speakerId}/avatar.webp`;
    bubbleSpeakerEl.textContent = v.speakerName || speakerTheme.name;
    bubbleSpeakerEl.style.color = v.speakerRole === 'visitor' ? (v.visitorAccent || speakerTheme.accent) : theme.accent;

    bubbleContextEl.hidden = true;
    visitActionsEl.hidden = false;
    btnVisitShift.textContent = `换${v.visitorName}值班`;
    btnVisitShift.dataset.actionId = 'visit_shift';

    bubbleTextEl.classList.remove('subdued');
    bubbleTextEl.classList.add('clickable');
    bubbleTextEl.title = '点击看下一句';
    bubbleTextEl.textContent = v.text;
    bubbleEl.classList.add('visible');
  } else if (showBubbles && state.bubble && (state.bubble.text || state.bubble.detail)) {
    const b = state.bubble;
    const speakerId = (b.speakerId && ACCENTS[b.speakerId]) ? b.speakerId : charId;
    const speakerTheme = ACCENTS[speakerId] || theme;

    bubbleAvatarEl.src = `/assets/characters/${speakerId}/avatar.webp`;
    bubbleSpeakerEl.textContent = b.speakerName || speakerTheme.name;
    bubbleSpeakerEl.style.color = speakerTheme.accent;

    // Show single contextual action button ONLY when bubble explicitly provides one (e.g. "拆穿她！", "加个鸡腿", "抓大肥鱼来值班")
    if (b.actionLabel && b.actionId) {
      visitActionsEl.hidden = false;
      btnVisitShift.textContent = b.actionLabel;
      btnVisitShift.dataset.actionId = b.actionId;
    } else {
      visitActionsEl.hidden = true;
      btnVisitShift.dataset.actionId = '';
    }

    const importantKinds = new Set(['question', 'review', 'error']);
    const showContextHeader = Boolean(b.detail) || (Boolean(b.title) && importantKinds.has(b.kind));
    bubbleContextEl.hidden = !showContextHeader;
    bubbleContextEl.className = `bubble-context kind-${b.kind || 'speech'}`;
    if (showContextHeader) {
      const prefix =
        b.kind === 'question' ? '❓ ' :
        b.kind === 'review' ? '📋 ' :
        b.kind === 'error' ? '⚠️ ' : '';
      bubbleBadgeEl.textContent = `${prefix}${b.title || ''}`.trim();
      bubbleDetailEl.hidden = !b.detail;
      bubbleDetailEl.textContent = b.detail || '';
      bubbleMetaEl.hidden = !b.meta;
      bubbleMetaEl.textContent = b.meta || '';
    }

    bubbleTextEl.classList.remove('clickable');
    bubbleTextEl.removeAttribute('title');
    bubbleTextEl.classList.toggle('subdued', Boolean(b.detail));
    bubbleTextEl.textContent = b.text || '';
    bubbleEl.classList.add('visible');
  } else {
    bubbleContextEl.hidden = true;
    visitActionsEl.hidden = true;
    bubbleTextEl.classList.remove('clickable');
    bubbleEl.classList.remove('visible');
  }

  requestAnimationFrame(() => reportShape(true));
}

function applyState(next) {
  if (!next) return;
  const prevChar = state?.activeCharacter;
  const prevPose = state?.pose;
  const prevStage = state?.bubble?.stage;
  state = next;
  const now = performance.now();
  if (prevChar && prevChar !== next.activeCharacter) {
    jellyVel = 4.2;
    stageAnim = { kind: 'enter', startedAt: now, dir: 1, lastTrailAt: 0 };
    spawnBurst(ACCENTS[next.activeCharacter]?.particle || 'star', 10);
  }
  const nextStage = next.bubble?.stage;
  if (nextStage && nextStage !== prevStage) {
    if (nextStage === 'busted') {
      lastFleeDir = Math.random() < 0.5 ? -1 : 1;
      stageAnim = { kind: 'flee', startedAt: now, dir: lastFleeDir, lastTrailAt: 0 };
      jellyVel = 7.2;
      spawnBurst('bubble', 10);
    } else if (nextStage === 'host_return') {
      const expectedKey = `${next.activeCharacter || 'claude'}:${next.pose || 'oops'}`;
      if (activeImageKey === expectedKey && activeImage) {
        stageAnim = { kind: 'return', startedAt: now, dir: lastFleeDir, lastTrailAt: 0 };
        jellyVel = 4.8;
      } else {
        stageAnim = { kind: 'await_return', startedAt: now, dir: lastFleeDir, expectedKey, lastTrailAt: 0 };
      }
    } else if (nextStage === 'fed') {
      stageAnim = { kind: 'fed', startedAt: now, dir: 1, lastTrailAt: 0 };
      jellyVel = 6.5;
      spawnBurst('heart', 10);
      spawnBurst('confetti', 12);
    }
  } else if (next.pose === 'oops' && prevPose !== 'oops' && (!stageAnim || stageAnim.kind !== 'return')) {
    stageAnim = { kind: 'startle', startedAt: now, dir: 1, lastTrailAt: 0 };
  }
  renderBubbleAndHud();
  void syncSpriteForState();
  postNative({
    type: 'sync_settings',
    scale: next.settings?.scale ?? 1.0,
    clickThrough: Boolean(next.settings?.clickThrough),
    alwaysOnTop: next.settings?.alwaysOnTop !== false,
    activeCharacter: next.activeCharacter || 'claude',
    sessions: (next.sessions || []).map((item) => ({
      id: item.id,
      label: `${item.title || item.id.slice(0, 6)}（${String(item.statusLabel || '待机中').split('·')[0].trim()}）`,
      focused: Boolean(item.isFocused),
    })),
  });
}

// Capture-phase dismiss: clicking character/bubble/HUD while native right-click menu is open closes menu cleanly!
document.addEventListener(
  'pointerdown',
  (e) => {
    if (nativeMenuOpen) {
      e.preventDefault();
      e.stopPropagation();
      postNative({ type: 'dismiss_menu' });
      return;
    }
    if (!fallbackMenuEl.hidden && !fallbackMenuEl.contains(e.target)) {
      fallbackMenuEl.hidden = true;
    }
    if (!sessionPopoverEl.hidden && !sessionPopoverEl.contains(e.target) && !hudSessionBtn.contains(e.target)) {
      closeSessionPopover();
    }
  },
  true
);

// Interactions: click (<5px) = pat (double-click = signature easter egg), drag (>5px) = spring drag
function hitSprite(event) {
  if (!currentMask) return false;
  const r = actor.getBoundingClientRect();
  if (r.width <= 0 || r.height <= 0) return false;
  const x = Math.floor(((event.clientX - r.left) / r.width) * currentMask.width);
  const y = Math.floor(((event.clientY - r.top) / r.height) * currentMask.height);
  if (x < 0 || y < 0 || x >= currentMask.width || y >= currentMask.height) return false;
  return currentMask.data[(y * currentMask.width + x) * 4 + 3] >= 110;
}

actor.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || state?.settings?.clickThrough || !hitSprite(e)) return;
  e.preventDefault();
  fallbackMenuEl.hidden = true;
  pointerDown = { id: e.pointerId, x: e.screenX, y: e.screenY, dragging: false };
  actor.setPointerCapture(e.pointerId);
});

actor.addEventListener('pointermove', (e) => {
  if (!isDragging) {
    actor.classList.toggle('over-body', !state?.settings?.clickThrough && hitSprite(e));
  }
  if (!pointerDown || e.pointerId !== pointerDown.id || pointerDown.dragging) return;
  if (Math.hypot(e.screenX - pointerDown.x, e.screenY - pointerDown.y) <= 5) return;
  pointerDown.dragging = true;
  isDragging = true;
  actor.classList.add('dragging');
  postNative({ type: 'drag_start', x: pointerDown.x, y: pointerDown.y });
});

actor.addEventListener('pointerleave', () => {
  actor.classList.remove('over-body');
});

function releasePointer(cancelled) {
  if (!pointerDown) return;
  const down = pointerDown;
  pointerDown = null;
  if (down.dragging) {
    isDragging = false;
    actor.classList.remove('dragging');
    postNative({ type: 'drag_end', cancelled });
  } else if (!cancelled) {
    // Do not spam pats or re-trigger while a flee / return / fed easter egg choreography is mid-flight
    const eggStage = state?.bubble?.stage;
    if (eggStage === 'busted' || eggStage === 'host_return' || eggStage === 'fed') {
      jellyVel = 3.2;
    } else {
      jellyVel = 5.4;
      spawnBurst('heart', 8);
      void apiPostApply('/api/interact', { action: 'pat' });
    }
  }
  try {
    if (actor.hasPointerCapture(down.id)) actor.releasePointerCapture(down.id);
  } catch {}
}

actor.addEventListener('pointerup', () => releasePointer(false));
actor.addEventListener('pointercancel', () => releasePointer(true));
window.addEventListener('blur', () => releasePointer(true));

// Prevent pointerdown on bubble controls from bubbling
for (const el of [btnBubbleDismiss, btnVisitShift, bubbleTextEl, hudTokensEl]) {
  el.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
  });
}

function closeSessionPopover() {
  if (!sessionPopoverEl || sessionPopoverEl.hidden) return;
  sessionPopoverEl.hidden = true;
  hudSessionBtn.classList.remove('open');
  requestAnimationFrame(() => reportShape(true));
}

function renderSessionPopover(sessions) {
  const list = Array.isArray(sessions) ? sessions : [];
  const workingCount = list.filter((s) => s.isWorking).length;
  sessionPopoverCountEl.textContent = workingCount > 0 ? `${workingCount} 运行中` : `${list.length} 近期`;
  sessionPopoverListEl.innerHTML = '';
  for (const s of list) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `session-popover-item${s.isFocused ? ' focused' : ''}`;
    const dotClass = s.isAsking ? 'asking' : s.isWorking ? 'working' : '';
    const shortStatus = String(s.statusLabel || '待机中').split('·')[0].trim();
    btn.innerHTML = `
      <span class="session-popover-left">
        <span class="session-popover-dot ${dotClass}"></span>
        <span class="session-popover-title"></span>
      </span>
      <span class="session-popover-right">
        <span>${shortStatus}</span>
        ${s.isFocused ? '<span class="session-popover-check">✓</span>' : ''}
      </span>
    `;
    btn.querySelector('.session-popover-title').textContent = s.title || s.project || s.id.slice(0, 6);
    btn.title = `${s.title || s.id}\n${s.statusLabel || '待机中'} · ${s.summaryText || '— tokens'}`;
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      closeSessionPopover();
      if (!s.isFocused) {
        void apiPostApply('/api/session/focus', { sessionId: s.id });
      }
    });
    sessionPopoverListEl.appendChild(btn);
  }
}

hudSessionBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  const list = Array.isArray(state?.sessions) ? state.sessions : [];
  if (list.length < 2) return;
  if (sessionPopoverEl.hidden) {
    renderSessionPopover(list);
    sessionPopoverEl.hidden = false;
    hudSessionBtn.classList.add('open');
    requestAnimationFrame(() => reportShape(true));
  } else {
    closeSessionPopover();
  }
});

hudTokensEl.addEventListener('click', (e) => {
  e.stopPropagation();
  detailedTokens = !detailedTokens;
  renderBubbleAndHud();
});

// Unified smart × close button: closes active visit OR dismisses normal bubble!
btnBubbleDismiss.addEventListener('click', (e) => {
  e.preventDefault();
  e.stopPropagation();
  if (state?.visit) {
    void apiPostApply('/api/visit', { action: 'dismiss' });
  } else {
    void apiPostApply('/api/interact', { action: 'dismiss_bubble' });
  }
});

// Click dialogue text during a visit to smoothly advance to the next line
bubbleTextEl.addEventListener('click', (e) => {
  if (!state?.visit) return;
  e.preventDefault();
  e.stopPropagation();
  void apiPostApply('/api/visit', { action: 'next' });
});

// Contextual action button: visit shift handoff OR interactive easter egg action (拆穿她！/加个鸡腿/抓大肥鱼来值班)
btnVisitShift.addEventListener('click', (e) => {
  e.preventDefault();
  e.stopPropagation();
  const actionId = btnVisitShift.dataset.actionId || '';
  if (actionId === 'easter_action' || actionId === 'summon_deepseek') {
    void apiPostApply('/api/interact', { action: actionId });
    return;
  }
  const visitorId = state?.visit?.visitorId || lastVisitorId;
  void apiPostApply('/api/visit', { action: 'accept_shift', visitorId });
});

if (typeof ResizeObserver === 'function') {
  const ro = new ResizeObserver(() => reportShape(true));
  ro.observe(bubbleEl);
}
bubbleEl.addEventListener('transitionend', () => reportShape(true));

// Right-click menu (native WPF menu in overlay, HTML fallback in browser)
document.addEventListener('contextmenu', (e) => {
  const onUi = hudEl.contains(e.target) || bubbleEl.contains(e.target) || sessionPopoverEl.contains(e.target);
  if (!onUi && !hitSprite(e)) {
    return;
  }
  e.preventDefault();
  releasePointer(true);
  if (webviewBridge) {
    postNative({ type: 'menu' });
    return;
  }
  openFallbackMenu(e.clientX, e.clientY);
});

document.addEventListener('click', () => {
  fallbackMenuEl.hidden = true;
});

function openFallbackMenu(x, y) {
  fallbackMenuEl.innerHTML = '';
  const items = [
    ['切换 · 克小姐 (Claude)', () => apiPostApply('/api/character', { characterId: 'claude' })],
    ['切换 · 极其猫 (Gemini)', () => apiPostApply('/api/character', { characterId: 'gemini' })],
    ['切换 · 防御龙 (ChatGPT)', () => apiPostApply('/api/character', { characterId: 'gpt' })],
    ['切换 · 大肥鱼 (DeepSeek)', () => apiPostApply('/api/character', { characterId: 'deepseek' })],
    ['召唤室友串门', () => apiPostApply('/api/visit', { action: 'start' })],
    ['触发专属彩蛋', () => apiPostApply('/api/interact', { action: 'signature' })],
  ];
  const sessions = Array.isArray(state?.sessions) ? state.sessions : [];
  if (sessions.length >= 2) {
    for (const s of sessions) {
      const prefix = s.isFocused ? '✓ 跟随：' : '跟随：';
      items.push([`${prefix}${s.title || s.id.slice(0, 6)}`, () => apiPostApply('/api/session/focus', { sessionId: s.id })]);
    }
  }
  for (const [label, fn] of items) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = label;
    btn.onclick = () => {
      fallbackMenuEl.hidden = true;
      void fn();
    };
    fallbackMenuEl.appendChild(btn);
  }
  fallbackMenuEl.style.left = `${Math.min(x, window.innerWidth - 175)}px`;
  fallbackMenuEl.style.top = `${Math.min(y, window.innerHeight - 210)}px`;
  fallbackMenuEl.hidden = false;
}

if (webviewBridge) {
  webviewBridge.addEventListener('message', (event) => {
    const msg = event.data;
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'drag_motion') {
      isDragging = Boolean(msg.active);
      const vx = Number(msg.vx || 0);
      dragTargetTilt = Math.max(-15, Math.min(15, vx * 0.016));
      if (!isDragging && Math.abs(vx) > 200) {
        jellyVel = Math.min(6, Math.abs(vx) * 0.005);
      }
    } else if (msg.type === 'menu_state') {
      nativeMenuOpen = Boolean(msg.open);
    } else if (msg.type === 'visibility') {
      setOverlayVisible(msg.visible !== false);
    }
  });
}

window.addEventListener('resize', () => {
  computeMaskFromCurrentSprite();
  reportShape(true);
});

async function connect() {
  if (window.__AI_DORM_INITIAL_STATE__) {
    applyState(window.__AI_DORM_INITIAL_STATE__);
  } else {
    try {
      const res = await apiFetch('/api/state', { cache: 'no-store' });
      if (res.ok) applyState(await res.json());
    } catch {}
  }

  const sseUrl = token ? `/api/events?token=${encodeURIComponent(token)}` : '/api/events';
  const es = new EventSource(sseUrl);
  es.addEventListener('state', (e) => {
    try { applyState(JSON.parse(e.data)); } catch {}
  });
  es.addEventListener('reset_position', () => {
    postNative({ type: 'reset_position' });
  });
  es.addEventListener('overlay_visibility', (e) => {
    try {
      const payload = JSON.parse(e.data);
      const vis = Boolean(payload?.visible);
      setOverlayVisible(vis);
      postNative({ type: 'set_visible', visible: vis });
    } catch {}
  });
}

void connect();
rafId = requestAnimationFrame(renderFrame);
