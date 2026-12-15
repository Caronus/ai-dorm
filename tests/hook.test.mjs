import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractHookEvent, extractOfficialConversationMeta } from '../hooks/aidorm-hook.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const HOOK_SCRIPT = join(ROOT, 'hooks', 'aidorm-hook.mjs');

function runHookAsync(stdinText, env) {
  return new Promise((resolveRun, rejectRun) => {
    const child = spawn(process.execPath, [HOOK_SCRIPT], { env, stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (c) => { stdout += c; });
    child.on('error', rejectRun);
    child.on('close', (code) => resolveRun({ code, stdout }));
    child.stdin.end(stdinText);
  });
}

describe('Antigravity hooks.json & aidorm-hook.mjs protocol compliance', () => {
  it('declares only safe non-blocking lifecycle hooks and NEVER mounts PreToolUse', () => {
    const cfg = JSON.parse(readFileSync(join(ROOT, 'hooks.json'), 'utf8'));
    const entry = cfg['ai-dorm-companion'];
    assert.ok(entry);
    assert.equal(entry.PreToolUse, undefined, 'PreToolUse MUST NOT be mounted');
    assert.ok(Array.isArray(entry.SessionStart));
    assert.ok(Array.isArray(entry.PreInvocation));
    assert.ok(Array.isArray(entry.PostToolUse));
    assert.equal(entry.PostToolUse[0].matcher, '*');
    assert.ok(Array.isArray(entry.Stop));
  });

  it('extracts camelCase protojson hook fields cleanly', () => {
    const ev = extractHookEvent({
      hookEventName: 'PostToolUse',
      conversationId: 'conv-123',
      transcriptPath: 'C:\\tmp\\transcript.jsonl',
      toolCall: { id: 'tc_1', name: 'write_file' },
      cwd: 'C:\\Antigravity\\ai-dorm',
      modelName: 'gemini-4-neon',
    });
    assert.equal(ev.hookEventName, 'PostToolUse');
    assert.equal(ev.conversationId, 'conv-123');
    assert.equal(ev.toolCall.name, 'write_file');
  });

  it('posts hook payload to live local Sidecar and strictly outputs {} on stdout', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'aidorm-hook-live-'));
    let received = null;
    const server = createServer(async (req, res) => {
      if (req.url === '/api/hook' && req.method === 'POST') {
        let body = '';
        for await (const chunk of req) body += chunk;
        received = {
          token: req.headers['x-aidorm-token'],
          payload: JSON.parse(body),
        };
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end('{"ok":true}');
        return;
      }
      res.writeHead(404);
      res.end();
    });

    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const port = server.address().port;

    try {
      writeFileSync(
        join(dir, 'runtime.json'),
        JSON.stringify({ port, token: 'secret-tok', pid: process.pid, updatedAt: Date.now() }),
        'utf8'
      );
      const { code, stdout } = await runHookAsync(
        JSON.stringify({
          hookEventName: 'Stop',
          conversationId: 'conv-abc',
          terminationReason: 'NO_TOOL_CALL',
          fullyIdle: true,
        }),
        { ...process.env, AI_DORM_DATA_DIR: dir }
      );

      assert.equal(code, 0);
      assert.equal(stdout.trim(), '{}');
      assert.ok(received);
      assert.equal(received.token, 'secret-tok');
      assert.equal(received.payload.hookEventName, 'Stop');
      assert.equal(received.payload.conversationId, 'conv-abc');
    } finally {
      server.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('fails open with {} on malformed input or unreachable Sidecar (writes fallback file)', () => {
    const dir = mkdtempSync(join(tmpdir(), 'aidorm-hook-fall-'));
    try {
      // Point runtime.json at a closed port to force fallback
      writeFileSync(
        join(dir, 'runtime.json'),
        JSON.stringify({ port: 1, token: 'x', pid: 999999, updatedAt: Date.now() }),
        'utf8'
      );
      const out1 = execFileSync(process.execPath, [HOOK_SCRIPT], {
        input: JSON.stringify({ hookEventName: 'SessionStart', conversationId: 'conv-fb' }),
        env: { ...process.env, AI_DORM_DATA_DIR: dir },
        encoding: 'utf8',
      });
      assert.equal(out1.trim(), '{}');
      const fallbackPath = join(dir, 'last-hook-event.json');
      assert.equal(existsSync(fallbackPath), true);
      assert.equal(JSON.parse(readFileSync(fallbackPath, 'utf8')).conversationId, 'conv-fb');

      // Malformed JSON must still exit 0 and print {}
      const out2 = execFileSync(process.execPath, [HOOK_SCRIPT], {
        input: '{not valid json',
        env: { ...process.env, AI_DORM_DATA_DIR: dir },
        encoding: 'utf8',
      });
      assert.equal(out2.trim(), '{}');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('detects both direct invoke_subagent and workflow/swarm subagents via parentConversationId or rootConversationId', () => {
    const mainMeta = extractOfficialConversationMeta(
      {
        id: 'main-1',
        metadata: { rootConversationId: 'main-1' },
        annotations: { title: 'Main Title' },
        state: { summary: 'Fallback Summary' },
      },
      'main-1'
    );
    assert.equal(mainMeta.title, 'Main Title');
    assert.equal(mainMeta.parentConversationId, '');

    const directSub = extractOfficialConversationMeta(
      {
        id: 'sub-direct',
        metadata: { parentConversationId: 'main-1', rootConversationId: 'main-1' },
      },
      'sub-direct'
    );
    assert.equal(directSub.parentConversationId, 'main-1');

    // Workflow / swarm workers have NO parentConversationId, only rootConversationId !== id
    const workflowSub = extractOfficialConversationMeta(
      {
        id: 'sub-wf-worker',
        metadata: { rootConversationId: 'main-1' },
        state: { summary: 'Worker prompt' },
      },
      'sub-wf-worker'
    );
    assert.equal(workflowSub.parentConversationId, 'main-1');
  });
});
