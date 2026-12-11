/**
 * AI Dorm Antigravity Aux Pane Console Controller
 * Works seamlessly inside Antigravity SidecarApp (window.sidecar.fetch)
 * and standalone HTTP preview (EventSource + direct fetch).
 */
(function () {
  const host = window.sidecar;
  const apiFetch = (url, init = {}) => {
    const fn = host && typeof host.fetch === 'function' ? host.fetch.bind(host) : fetch;
    return fn(url, init);
  };

  async function apiGet(path) {
    const res = await apiFetch(path, { cache: 'no-store' });
    if (!res.ok) throw new Error(`GET ${path} -> ${res.status}`);
    return res.json();
  }

  async function apiPost(path, body) {
    const res = await apiFetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body || {}),
    });
    if (!res.ok) throw new Error(`POST ${path} -> ${res.status}`);
    return res.json();
  }

  function compactNum(n) {
    const v = Number(n) || 0;
    if (v < 1000) return String(v);
    if (v >= 1e9) return `${Number((v / 1e9).toFixed(2))}B`;
    if (v >= 1e6) return `${Number((v / 1e6).toFixed(2))}M`;
    return `${Number((v / 1e3).toFixed(v < 10000 ? 2 : 1))}K`;
  }

  const $ = (id) => document.getElementById(id);

  let catalog = null;
  let state = null;
  let lastVisitorId = '';
  let rosterRendered = false;
  let posesRendered = false;

  function renderRoster() {
    if (!catalog) return;
    const grid = $('roster-grid');
    if (!rosterRendered) {
      rosterRendered = true;
      grid.innerHTML = '';
      for (const ch of catalog.characters) {
        const card = document.createElement('div');
        card.className = 'char-card';
        card.dataset.charId = ch.id;
        card.style.setProperty('--char-accent', ch.accent);

        const imgSrc = ch.portraitDataUrl || ch.portraitUrl;
        card.innerHTML = `
          <div class="char-media">
            <img src="${imgSrc}" alt="${ch.name}" loading="lazy">
            <span class="char-tag" hidden>值班中</span>
          </div>
          <div class="char-name-row">
            <span class="char-name">${ch.name}</span>
            <span class="char-en">${ch.enName}</span>
          </div>
          <div class="char-title">${ch.title}</div>
          <div class="char-actions">
            <button type="button" class="btn btn-duty">上岗值班</button>
            <button type="button" class="btn btn-visit">串门</button>
          </div>
        `;

        card.querySelector('.btn-duty').addEventListener('click', async () => {
          const out = await apiPost('/api/character', { characterId: ch.id });
          if (out?.snapshot) applyState(out.snapshot);
        });
        card.querySelector('.btn-visit').addEventListener('click', async () => {
          const out = await apiPost('/api/visit', { action: 'start', visitorId: ch.id });
          if (out?.snapshot) applyState(out.snapshot);
        });
        grid.appendChild(card);
      }
    }

    const activeId = state?.activeCharacter || 'claude';
    for (const card of grid.querySelectorAll('.char-card')) {
      const id = card.dataset.charId;
      const isActive = id === activeId;
      card.classList.toggle('active', isActive);
      card.querySelector('.char-tag').hidden = !isActive;
      const dutyBtn = card.querySelector('.btn-duty');
      dutyBtn.textContent = isActive ? '当前值班' : '上岗值班';
      dutyBtn.classList.toggle('accent', isActive);
      const visitBtn = card.querySelector('.btn-visit');
      visitBtn.hidden = isActive;
    }
  }

  function renderPoses() {
    if (!catalog) return;
    const grid = $('pose-grid');
    if (!posesRendered) {
      posesRendered = true;
      grid.innerHTML = '';
      for (const p of catalog.poses) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'pose-btn';
        btn.dataset.pose = p.id;
        btn.textContent = p.label;
        btn.addEventListener('click', async () => {
          const out = await apiPost('/api/interact', { action: 'preview', pose: p.id, durationMs: 5500 });
          if (out?.snapshot) applyState(out.snapshot);
        });
        grid.appendChild(btn);
      }
    }
    const activePose = state?.pose || 'idle';
    for (const btn of grid.querySelectorAll('.pose-btn')) {
      btn.classList.toggle('active', btn.dataset.pose === activePose);
    }
  }

  function renderRotationDetail(settings) {
    const container = $('rotation-detail');
    const mode = settings.rotationMode || 'manual';
    for (const btn of $('rotation-modes').querySelectorAll('button')) {
      btn.classList.toggle('active', btn.dataset.mode === mode);
    }

    if (mode === 'manual') {
      container.innerHTML = '<span>当前为纯手动模式，仅由你决定谁值班。</span>';
    } else if (mode === 'interval') {
      container.innerHTML = `
        <span>每隔指定分钟自动轮换下一位室友</span>
        <label><input id="inp-rot-min" type="number" min="5" max="240" value="${settings.rotationIntervalMin || 30}"> 分钟</label>
      `;
      $('inp-rot-min').addEventListener('change', async (e) => {
        applyState(await apiPost('/api/settings', { rotationIntervalMin: Number(e.target.value) || 30 }));
      });
    } else if (mode === 'turns') {
      container.innerHTML = `
        <span>每完成指定对话轮次自动交接班</span>
        <label><input id="inp-rot-turns" type="number" min="1" max="50" value="${settings.rotationTurns || 5}"> 轮</label>
      `;
      $('inp-rot-turns').addEventListener('change', async (e) => {
        applyState(await apiPost('/api/settings', { rotationTurns: Number(e.target.value) || 5 }));
      });
    } else if (mode === 'time_of_day') {
      container.innerHTML = '<span>早 06–11 克小姐 · 午 11–17 大肥鱼 · 晚 17–22 防御龙 · 深夜 极其猫</span>';
    }
  }

  function applyState(next) {
    if (!next) return;
    state = next;
    const activeCh = catalog?.characters?.find((c) => c.id === next.activeCharacter);
    const accent = activeCh?.accent || '#E8923A';
    document.documentElement.style.setProperty('--accent', accent);

    $('active-summary').textContent = `${activeCh ? activeCh.name : next.activeCharacter} 值班中 · ${next.statusLabel || '待机中'}`;
    $('pose-badge').textContent = next.statusLabel || next.pose || '待机中';

    const s = next.settings || {};
    const ovBtn = $('btn-toggle-overlay');
    ovBtn.textContent = s.overlayEnabled ? '悬浮窗：开' : '悬浮窗：关';
    ovBtn.classList.toggle('primary', Boolean(s.overlayEnabled));

    // Overlay status hint
    const ov = next.overlay;
    if (ov) {
      $('overlay-status').textContent = ov.running
        ? `运行中 (PID ${ov.pid})`
        : ov.warm
          ? '已隐藏（秒开待机）'
          : ov.available
            ? '已隐藏'
            : '未编译 EXE';
    }

    // Visit banner
    const vb = $('visit-banner');
    if (next.visit) {
      lastVisitorId = next.visit.visitorId || lastVisitorId;
      const speakerCh = catalog?.characters?.find((c) => c.id === (next.visit.speakerId || next.visit.visitorId));
      vb.hidden = false;
      $('panel-visit-avatar').src = speakerCh?.avatarDataUrl || `/assets/characters/${next.visit.speakerId || next.visit.visitorId}/avatar.webp`;
      $('panel-visit-title').textContent = `${next.visit.visitorName}来串门`;
      $('panel-visit-text').textContent = `${next.visit.speakerName}：${next.visit.text}`;
      $('panel-visit-shift').textContent = `换${next.visit.visitorName}值班`;
    } else {
      vb.hidden = true;
    }

    // Session & Token metrics
    const sess = next.session || {};
    const u = next.usage || {};
    const parts = [];
    if (sess.title && sess.title !== '当前会话') parts.push(`会话：${sess.title}`);
    if (sess.project) parts.push(`工作区：${sess.project}`);
    if (u.model || sess.modelName) parts.push(`模型：${u.model || sess.modelName}`);
    if (sess.completedTurns > 0) parts.push(`已完成 ${sess.completedTurns} 轮`);
    $('session-meta').textContent = parts.length > 0 ? parts.join(' · ') : '已就绪，开始对话后将自动同步状态与 Token';

    $('tok-total').textContent = u.total > 0 ? compactNum(u.total) : '—';
    $('tok-input').textContent = compactNum(u.input || 0);
    $('tok-output').textContent = compactNum(u.output || 0);
    $('tok-cache').textContent = compactNum((u.cacheRead || 0) + (u.cacheWrite || 0));

    renderSessionList(next.sessions || []);

    // Settings controls
    const scalePct = Math.round((s.scale ?? 1.0) * 100);
    $('rng-scale').value = String(scalePct);
    $('val-scale').textContent = `${scalePct}%`;

    const opPct = Math.round((s.opacity ?? 1.0) * 100);
    $('rng-opacity').value = String(opPct);
    $('val-opacity').textContent = `${opPct}%`;

    $('chk-click-through').checked = Boolean(s.clickThrough);
    $('chk-topmost').checked = s.alwaysOnTop !== false;
    $('chk-hud').checked = s.showHud !== false;
    $('chk-bubbles').checked = s.showBubbles !== false;
    $('chk-auto-visit').checked = s.autoVisitEnabled !== false;
    $('sel-sleep').value = String(s.sleepAfterSec ?? 300);

    renderRotationDetail(s);
    renderRoster();
    renderPoses();
  }

  function renderSessionList(sessions) {
    const wrap = $('session-list-wrap');
    const list = $('session-list');
    if (!wrap || !list) return;
    if (!Array.isArray(sessions) || sessions.length < 2) {
      wrap.hidden = true;
      list.innerHTML = '';
      return;
    }
    wrap.hidden = false;
    list.innerHTML = '';
    for (const s of sessions) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `session-item${s.isFocused ? ' focused' : ''}`;
      const dotClass = s.isAsking ? 'asking' : s.isWorking ? 'working' : '';
      const shortStatus = String(s.statusLabel || '待机中').split('·')[0].trim();
      btn.innerHTML = `
        <span class="session-item-left">
          <span class="session-dot ${dotClass}"></span>
          <span class="session-title"></span>
        </span>
        <span class="session-item-right">
          <span>${shortStatus}</span>
          ${s.isFocused ? '<span class="session-badge">跟随中</span>' : ''}
        </span>
      `;
      btn.querySelector('.session-title').textContent = s.title || s.project || s.id.slice(0, 6);
      btn.title = `${s.title || s.id}\n状态：${s.statusLabel || '待机中'} · ${s.summaryText || '— tokens'}`;
      btn.addEventListener('click', async () => {
        if (s.isFocused) return;
        const out = await apiPost('/api/session/focus', { sessionId: s.id });
        if (out?.snapshot) applyState(out.snapshot);
      });
      list.appendChild(btn);
    }
  }

  function bindControls() {
    $('btn-toggle-overlay').addEventListener('click', async () => {
      const action = state?.settings?.overlayEnabled ? 'hide' : 'show';
      const out = await apiPost('/api/overlay', { action });
      if (out?.snapshot) applyState(out.snapshot);
    });

    $('btn-random-visit').addEventListener('click', async () => {
      const out = await apiPost('/api/visit', { action: 'start' });
      if (out?.snapshot) applyState(out.snapshot);
    });
    $('btn-pat-now').addEventListener('click', async () => {
      const out = await apiPost('/api/interact', { action: 'pat' });
      if (out?.snapshot) applyState(out.snapshot);
    });
    $('btn-signature-now').addEventListener('click', async () => {
      const out = await apiPost('/api/interact', { action: 'signature' });
      if (out?.snapshot) applyState(out.snapshot);
    });

    $('panel-visit-shift').addEventListener('click', async () => {
      const visitorId = state?.visit?.visitorId || lastVisitorId;
      const out = await apiPost('/api/visit', { action: 'accept_shift', visitorId });
      if (out?.snapshot) applyState(out.snapshot);
    });
    $('panel-visit-close').addEventListener('click', async () => {
      const out = await apiPost('/api/visit', { action: 'dismiss' });
      if (out?.snapshot) applyState(out.snapshot);
    });

    for (const btn of $('rotation-modes').querySelectorAll('button')) {
      btn.addEventListener('click', async () => {
        applyState(await apiPost('/api/settings', { rotationMode: btn.dataset.mode }));
      });
    }

    $('rng-scale').addEventListener('input', (e) => {
      $('val-scale').textContent = `${e.target.value}%`;
    });
    $('rng-scale').addEventListener('change', async (e) => {
      applyState(await apiPost('/api/settings', { scale: Number(e.target.value) / 100 }));
    });

    $('rng-opacity').addEventListener('input', (e) => {
      $('val-opacity').textContent = `${e.target.value}%`;
    });
    $('rng-opacity').addEventListener('change', async (e) => {
      applyState(await apiPost('/api/settings', { opacity: Number(e.target.value) / 100 }));
    });

    $('chk-click-through').addEventListener('change', async (e) => {
      applyState(await apiPost('/api/settings', { clickThrough: e.target.checked }));
    });
    $('chk-topmost').addEventListener('change', async (e) => {
      applyState(await apiPost('/api/settings', { alwaysOnTop: e.target.checked }));
    });
    $('chk-hud').addEventListener('change', async (e) => {
      applyState(await apiPost('/api/settings', { showHud: e.target.checked }));
    });
    $('chk-bubbles').addEventListener('change', async (e) => {
      applyState(await apiPost('/api/settings', { showBubbles: e.target.checked }));
    });
    $('chk-auto-visit').addEventListener('change', async (e) => {
      applyState(await apiPost('/api/settings', { autoVisitEnabled: e.target.checked }));
    });
    $('sel-sleep').addEventListener('change', async (e) => {
      applyState(await apiPost('/api/settings', { sleepAfterSec: Number(e.target.value) }));
    });

    $('btn-reset-pos').addEventListener('click', async () => {
      const out = await apiPost('/api/overlay', { action: 'reset_position' });
      if (out?.snapshot) applyState(out.snapshot);
    });
    $('btn-restart-overlay').addEventListener('click', async () => {
      const out = await apiPost('/api/overlay', { action: 'restart' });
      if (out?.snapshot) applyState(out.snapshot);
    });
  }

  async function init() {
    bindControls();
    try {
      const [cat, snap] = await Promise.all([
        apiGet('/api/catalog?inline=1'),
        apiGet('/api/state'),
      ]);
      catalog = cat;
      applyState(snap);
    } catch (err) {
      $('active-summary').textContent = `连接失败：${err.message}`;
    }

    // Use SSE in standalone mode; poll cleanly inside Antigravity SidecarApp
    if (!host && typeof EventSource === 'function') {
      try {
        const es = new EventSource('/api/events');
        es.addEventListener('state', (e) => {
          try { applyState(JSON.parse(e.data)); } catch {}
        });
        return;
      } catch {}
    }

    setInterval(async () => {
      if (document.hidden) return;
      try {
        applyState(await apiGet('/api/state'));
      } catch {}
    }, 2000);
  }

  void init();
})();
