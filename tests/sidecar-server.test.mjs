import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SIDECAR_MAIN = join(ROOT, 'sidecars', 'pet-host', 'main.mjs');
const HOOK_SCRIPT = join(ROOT, 'hooks', 'aidorm-hook.mjs');

async function waitForHealth(port, timeoutMs = 4000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/healthz`);
      if (res.ok) return await res.json();
    } catch {}
    await new Promise((r) => setTimeout(r, 80));
  }
  throw new Error('Sidecar did not become healthy in time');
}

function runHook(stdinObj, env) {
  return new Promise((resolveRun, rejectRun) => {
    const child = spawn(process.execPath, [HOOK_SCRIPT], { env, stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (c) => { stdout += c; });
    child.on('error', rejectRun);
    child.on('close', (code) => resolveRun({ code, stdout }));
    child.stdin.end(JSON.stringify(stdinObj));
  });
}

describe('Sidecar HTTP/SSE/Hook end-to-end integration', () => {
  it('serves console/pet pages, handles switching/visits/hooks, and reads transcript tokens live', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'aidorm-e2e-'));
    const transcriptFile = join(dir, 'transcript.jsonl');
    writeFileSync(
      transcriptFile,
      JSON.stringify({
        step_index: 1,
        type: 'PLANNER_RESPONSE',
        status: 'DONE',
        model: 'gemini-4-neon-xhigh',
        input_tokens: 3000,
        output_tokens: 1200,
        cache_read_tokens: 5800,
      }) + '\n',
      'utf8'
    );

    const port = 19400 + Math.floor(Math.random() * 500);
    const env = {
      ...process.env,
      AI_DORM_DATA_DIR: dir,
      AI_DORM_BRIDGE_PORT: String(port),
      AI_DORM_NO_OVERLAY: '1',
    };
    const child = spawn(process.execPath, [SIDECAR_MAIN], { env, stdio: ['ignore', 'pipe', 'pipe'] });

    try {
      const health = await waitForHealth(port);
      assert.equal(health.ok, true);

      // 1. HTML pages & sprite WebP assets return 200
      const [panelRes, petRes, spriteRes] = await Promise.all([
        fetch(`http://127.0.0.1:${port}/`),
        fetch(`http://127.0.0.1:${port}/pet`),
        fetch(`http://127.0.0.1:${port}/assets/characters/claude/idle.webp`),
      ]);
      assert.equal(panelRes.status, 200);
      assert.equal(petRes.status, 200);
      assert.equal(spriteRes.status, 200);
      assert.equal(spriteRes.headers.get('content-type'), 'image/webp');

      // 2. Catalog includes all 4 characters and 12 poses
      const catalog = await (await fetch(`http://127.0.0.1:${port}/api/catalog`)).json();
      assert.equal(catalog.characters.length, 4);
      assert.equal(catalog.poses.length, 12);
      assert.ok(catalog.visitScripts.length >= 12);

      // 3. Manual character switch + roommate visit
      const sw = await (
        await fetch(`http://127.0.0.1:${port}/api/character`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ characterId: 'gpt' }),
        })
      ).json();
      assert.equal(sw.ok, true);
      assert.equal(sw.snapshot.activeCharacter, 'gpt');

      const vs = await (
        await fetch(`http://127.0.0.1:${port}/api/visit`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'start', visitorId: 'deepseek' }),
        })
      ).json();
      assert.equal(vs.snapshot.visit.hostId, 'gpt');
      assert.equal(vs.snapshot.visit.visitorId, 'deepseek');
      assert.equal(vs.snapshot.visit.stepIndex, 0);

      // Explicit /api/visit/next advances dialogue step
      const vsNext = await (
        await fetch(`http://127.0.0.1:${port}/api/visit/next`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'next' }),
        })
      ).json();
      assert.equal(vsNext.snapshot.visit.stepIndex, 1);

      // Explicit /api/visit/accept-shift hands duty to visitor
      const vsShift = await (
        await fetch(`http://127.0.0.1:${port}/api/visit/accept-shift`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'accept_shift', visitorId: 'deepseek' }),
        })
      ).json();
      assert.equal(vsShift.snapshot.activeCharacter, 'deepseek');
      assert.equal(vsShift.snapshot.visit, null);

      // 4. Real hook process feeds PostToolUse + transcriptPath into Sidecar
      const hookOut = await runHook(
        {
          hookEventName: 'PostToolUse',
          conversationId: 'conv-e2e',
          transcriptPath: transcriptFile,
          toolCall: { name: 'apply_edits' },
          cwd: 'C:\\Antigravity\\ai-dorm',
        },
        env
      );
      assert.equal(hookOut.code, 0);
      assert.equal(hookOut.stdout.trim(), '{}');

      const snap = await (await fetch(`http://127.0.0.1:${port}/api/state`)).json();
      assert.equal(snap.pose, 'writing');
      assert.equal(snap.session.project, 'ai-dorm');
      assert.equal(snap.usage.total, 10000);
      assert.equal(snap.usage.summaryText, '10K tokens');
      assert.equal(snap.usage.detailText, '3K / 1.2K / 5.8K');
    } finally {
      child.kill('SIGTERM');
      await new Promise((r) => child.once('exit', r));
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
