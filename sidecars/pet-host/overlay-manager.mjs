/**
 * AI Dorm Overlay Process Manager
 * Spawns, monitors, and cleanly tears down AiDormOverlay.exe with parent-PID binding
 * so closing Antigravity or disabling the plugin leaves zero orphaned windows.
 */

import { existsSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { join } from 'node:path';

export class OverlayManager {
  constructor({ pluginRoot, dataDir, onStatusChange = () => {}, onVisibilityChange = () => {} }) {
    this.pluginRoot = pluginRoot;
    this.dataDir = dataDir;
    this.onStatusChange = onStatusChange;
    this.onVisibilityChange = onVisibilityChange;
    this.exePath = join(pluginRoot, 'overlay', 'bin', 'AiDormOverlay.exe');
    this.child = null;
    this.disposed = false;
    this.desiredEnabled = false;
    this.endpoint = null; // { port, token }
    this.settingsSnapshot = null;
    this.restarts = 0;
    this.startedAt = 0;
    this.restartTimer = null;
    this.lastExitCode = null;
    this.lastError = '';
  }

  isAvailable() {
    return process.platform === 'win32' && existsSync(this.exePath);
  }

  isAlive() {
    return Boolean(this.child && !this.child.killed && this.child.exitCode === null);
  }

  getStatus() {
    const alive = this.isAlive();
    return {
      available: this.isAvailable(),
      running: alive && this.desiredEnabled,
      warm: alive,
      pid: this.child?.pid || null,
      exePath: this.exePath,
      lastExitCode: this.lastExitCode,
      lastError: this.lastError,
    };
  }

  configure({ port, token, settings }) {
    this.endpoint = { port, token };
    this.settingsSnapshot = settings;
    const nextEnabled = Boolean(settings?.overlayEnabled);
    this.desiredEnabled = nextEnabled;
    if (nextEnabled) {
      if (this.isAlive()) {
        // Warm instant show (<30ms, zero WebView2 cold boot!)
        this.onVisibilityChange(true);
        this.onStatusChange(this.getStatus());
      } else {
        this.start();
      }
    } else if (this.isAlive()) {
      // Warm hide: keeps WebView2 paused at ~0% CPU for instant re-open
      this.onVisibilityChange(false);
      this.onStatusChange(this.getStatus());
    }
  }

  start() {
    if (this.disposed || !this.desiredEnabled || !this.endpoint) return false;
    if (!this.isAvailable()) {
      this.lastError = 'AiDormOverlay.exe not built yet (run overlay/build-overlay.ps1)';
      this.onStatusChange(this.getStatus());
      return false;
    }
    if (this.child && this.child.exitCode === null && !this.child.killed) {
      return true;
    }
    if (this.restartTimer) {
      clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }

    const { port, token } = this.endpoint;
    const s = this.settingsSnapshot || {};
    const petUrl = `http://127.0.0.1:${port}/pet?token=${encodeURIComponent(token)}`;
    const args = [
      '--url', petUrl,
      '--api', `http://127.0.0.1:${port}`,
      '--token', token,
      '--parent-pid', String(process.pid),
      '--data-dir', this.dataDir,
      '--scale', String(s.scale ?? 1.0),
      '--click-through', s.clickThrough ? '1' : '0',
      '--topmost', s.alwaysOnTop === false ? '0' : '1',
    ];
    if (s.position && Number.isFinite(s.position.x) && Number.isFinite(s.position.y)) {
      args.push('--x', String(Math.round(s.position.x)), '--y', String(Math.round(s.position.y)));
    }

    try {
      const child = spawn(this.exePath, args, {
        cwd: join(this.pluginRoot, 'overlay', 'bin'),
        stdio: 'ignore',
        windowsHide: false,
      });
      this.child = child;
      this.startedAt = Date.now();
      this.lastError = '';
      this.onStatusChange(this.getStatus());

      child.on('error', (err) => {
        this.lastError = err?.message || String(err);
        if (this.child === child) this.child = null;
        this.onStatusChange(this.getStatus());
      });

      child.on('exit', (code) => {
        const ranFor = Date.now() - this.startedAt;
        this.lastExitCode = code;
        if (this.child === child) this.child = null;
        this.onStatusChange(this.getStatus());

        if (ranFor > 30000) this.restarts = 0;
        // Exit code 0 means user explicitly closed/hid from overlay menu; only auto-restart on unexpected crash
        if (!this.disposed && this.desiredEnabled && code !== 0 && this.restarts < 5) {
          this.restarts += 1;
          const delay = Math.min(15000, 1200 * this.restarts);
          this.restartTimer = setTimeout(() => {
            this.restartTimer = null;
            this.start();
          }, delay);
          this.restartTimer.unref?.();
        }
      });
      return true;
    } catch (err) {
      this.lastError = err?.message || String(err);
      this.child = null;
      this.onStatusChange(this.getStatus());
      return false;
    }
  }

  restart() {
    this.stop();
    this.restarts = 0;
    if (this.desiredEnabled) {
      setTimeout(() => this.start(), 250).unref?.();
    }
  }

  stop() {
    if (this.restartTimer) {
      clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }
    const child = this.child;
    this.child = null;
    if (child && child.exitCode === null) {
      try {
        child.kill('SIGTERM');
      } catch {
        try { child.kill(); } catch {}
      }
    }
    this.onStatusChange(this.getStatus());
  }

  dispose() {
    this.disposed = true;
    this.desiredEnabled = false;
    this.stop();
  }
}
