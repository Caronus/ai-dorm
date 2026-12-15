import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { StateStore, mapToolToPose, sanitizeSettings } from '../sidecars/pet-host/state-store.mjs';

describe('StateStore & tool mapping', () => {
  it('maps Antigravity tools to expected pet poses', () => {
    assert.equal(mapToolToPose('read_file'), 'reading');
    assert.equal(mapToolToPose('read_slices'), 'reading');
    assert.equal(mapToolToPose('batch_search'), 'reading');
    assert.equal(mapToolToPose('write_file'), 'writing');
    assert.equal(mapToolToPose('edit_file'), 'writing');
    assert.equal(mapToolToPose('apply_edits'), 'writing');
    assert.equal(mapToolToPose('run_command'), 'running');
    assert.equal(mapToolToPose('run_checks'), 'running');
    assert.equal(mapToolToPose('ask_question'), 'asking');
    assert.equal(mapToolToPose('invoke_subagent'), 'thinking');
  });

  it('preserves short tool poses across an immediate PreInvocation', () => {
    let clock = 10000;
    const store = new StateStore({ now: () => clock, toolHoldMs: 2200 });

    store.ingestHookEvent({
      hookEventName: 'PostToolUse',
      toolCall: { name: 'edit_file' },
      cwd: 'C:\\Antigravity\\ai-dorm',
    });
    assert.equal(store.getActivePose(), 'writing');
    assert.equal(store.session.project, 'ai-dorm');

    // PreInvocation arrives 300ms later -> short tool pose MUST stay visible
    clock += 300;
    store.ingestHookEvent({ hookEventName: 'PreInvocation', invocationNum: 1 });
    assert.equal(store.getActivePose(), 'writing');

    // Once toolHoldMs expires, a subsequent PreInvocation transitions to thinking
    clock += 2500;
    store.ingestHookEvent({ hookEventName: 'PreInvocation', invocationNum: 2 });
    assert.equal(store.getActivePose(), 'thinking');
  });

  it('handles tool errors (oops) and normal turn completion (happy)', () => {
    let clock = 20000;
    const store = new StateStore({ now: () => clock, oopsHoldMs: 3000, happyHoldMs: 5000 });

    store.ingestHookEvent({
      hookEventName: 'PostToolUse',
      toolCall: { name: 'run_command' },
      error: 'exit code 1',
    });
    assert.equal(store.getActivePose(), 'oops');

    clock += 500;
    const stopRes = store.ingestHookEvent({
      hookEventName: 'Stop',
      terminationReason: 'NO_TOOL_CALL',
      fullyIdle: true,
    });
    assert.equal(stopRes.completedTurn, true);
    assert.equal(store.getActivePose(), 'happy');
    assert.equal(store.session.completedTurns, 1);

    clock += 5500;
    store.tick();
    assert.equal(store.getActivePose(), 'idle');
  });

  it('transitions to sleeping after idle timeout and wakes on pat or hook', () => {
    let clock = 50000;
    const store = new StateStore({ now: () => clock });
    store.updateSettings({ sleepAfterSec: 120 });

    clock += 119 * 1000;
    store.tick();
    assert.equal(store.getActivePose(), 'idle');

    clock += 2000;
    store.tick();
    assert.equal(store.getActivePose(), 'sleeping');

    store.triggerOverride('pat', { durationMs: 3000 });
    assert.equal(store.getActivePose(), 'pat');
    assert.equal(store.phase, 'idle');
  });

  it('sanitizes and atomically persists settings', () => {
    const dir = mkdtempSync(join(tmpdir(), 'aidorm-store-'));
    try {
      const store1 = new StateStore({ dataDir: dir });
      store1.updateSettings({
        activeCharacter: 'gemini',
        scale: 2.8, // clamped to 1.6
        opacity: 0.1, // clamped to 0.35
        clickThrough: true,
        rotationMode: 'turns',
        rotationTurns: 3,
      });

      const store2 = new StateStore({ dataDir: dir });
      assert.equal(store2.settings.activeCharacter, 'gemini');
      assert.equal(store2.settings.scale, 1.6);
      assert.equal(store2.settings.opacity, 0.35);
      assert.equal(store2.settings.clickThrough, true);
      assert.equal(store2.settings.rotationMode, 'turns');
      assert.equal(store2.settings.rotationTurns, 3);

      const bad = sanitizeSettings({ activeCharacter: 'unknown', rotationMode: 'invalid' });
      assert.equal(bad.activeCharacter, 'claude');
      assert.equal(bad.rotationMode, 'manual');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('pins structured question/review bubbles until cleared or manually dismissed', () => {
    let clock = 80000;
    const store = new StateStore({ now: () => clock });

    const changed = store.syncTranscriptPrompt({
      kind: 'question',
      stepIndex: 42,
      title: '需要你回答（共 2 题）',
      detail: '确认 Phase 1 美术验收节奏：',
      meta: '2 个选项待确认',
    });
    assert.equal(changed, true);
    assert.equal(store.getActivePose(), 'asking');
    assert.equal(store.bubble.sticky, true);
    assert.equal(store.bubble.detail, '确认 Phase 1 美术验收节奏：');

    // Sticky question bubble survives normal timer ticks
    clock += 60000;
    store.tick();
    assert.ok(store.bubble);
    assert.equal(store.bubble.sticky, true);

    // Cleared automatically once transcript moves past the question
    assert.equal(store.syncTranscriptPrompt(null), true);
    assert.equal(store.bubble, null);
    assert.equal(store.getActivePose(), 'idle');
  });

  it('reacts to live transcript activity and triggers signature easter egg on 3-pat combo', () => {
    let clock = 90000;
    const store = new StateStore({ now: () => clock });

    const act1 = store.syncTranscriptActivity({
      kind: 'tool_call',
      stepIndex: 10,
      toolName: 'write_file',
      target: 'pet.js',
      fresh: true,
    });
    assert.equal(act1.changed, true);
    assert.equal(store.getActivePose(), 'writing');
    assert.equal(store.statusLabel, '编辑 · pet.js');

    // Rapid 3-pat combo triggers surprise
    assert.equal(store.recordPatCombo(), false);
    clock += 400;
    assert.equal(store.recordPatCombo(), false);
    clock += 400;
    assert.equal(store.recordPatCombo(), true);
  });

  it('plays 3-beat disguise busted flow and 2-beat foodie fed flow cleanly', () => {
    let clock = 120000;
    const store = new StateStore({ now: () => clock });
    store.updateSettings({ activeCharacter: 'gpt' });

    // Disguise Stage 1: active ("防御龙？" + "拆穿她！")
    store.startEasterEgg({ reason: 'manual' });
    assert.equal(store.getActivePose(), 'signature');
    assert.equal(store.bubble.speakerName, '防御龙？');
    assert.equal(store.bubble.actionLabel, '拆穿她！');
    assert.equal(store.bubble.actionId, 'easter_action');

    // Disguise Stage 2: busted -> DeepSeek panics and flees with signature_flee pose
    assert.equal(store.interactEasterEgg(), true);
    assert.equal(store.getActivePose(), 'signature_flee');
    assert.equal(store.bubble.speakerId, 'deepseek');
    assert.equal(store.bubble.stage, 'busted');

    // Disguise Stage 3: after 2.5s, real GPT returns in oops pose with summon_deepseek button
    clock += 2500;
    assert.equal(store.tick(), true);
    assert.equal(store.getActivePose(), 'oops');
    assert.equal(store.bubble.speakerId, 'gpt');
    assert.equal(store.bubble.stage, 'host_return');
    assert.equal(store.bubble.actionId, 'summon_deepseek');

    // Foodie Stage 1 -> Stage 2 (DeepSeek)
    store.updateSettings({ activeCharacter: 'deepseek' });
    store.startEasterEgg({ reason: 'manual' });
    assert.equal(store.bubble.actionLabel, '加个鸡腿');
    assert.equal(store.interactEasterEgg(), true);
    assert.equal(store.getActivePose(), 'happy');
    assert.equal(store.bubble.stage, 'fed');
  });

  it('keeps pat and easter egg animations uninterrupted during active work, resuming work pose afterward', () => {
    let clock = 200000;
    const store = new StateStore({ now: () => clock });
    store.updateSettings({ activeCharacter: 'claude' });

    // Start working (thinking), then user pats the pet
    store.ingestHookEvent({ hookEventName: 'PreInvocation' });
    assert.equal(store.getActivePose(), 'thinking');
    store.triggerOverride('pat', { durationMs: 3200, reason: 'pat' });
    assert.equal(store.getActivePose(), 'pat');

    // Mid-pat tool call updates background phase & HUD status without canceling pat
    clock += 800;
    store.ingestHookEvent({ hookEventName: 'PostToolUse', toolCall: { name: 'edit_file', summary: { target: 'app.ts' } } });
    assert.equal(store.getActivePose(), 'pat');
    assert.equal(store.phase, 'writing');
    assert.match(store.statusLabel, /编辑/);

    // Once pat finishes, pet seamlessly resumes the latest background work pose
    clock += 2600;
    assert.equal(store.tick(), true);
    assert.equal(store.getActivePose(), 'writing');

    // Same protection for disguise easter egg busted flee animation
    store.startEasterEgg({ reason: 'manual' });
    store.interactEasterEgg();
    assert.equal(store.getActivePose(), 'signature_flee');
    store.syncTranscriptActivity({ stepIndex: 10, fresh: true, kind: 'tool_call', toolName: 'run_command', target: 'npm test' });
    assert.equal(store.getActivePose(), 'signature_flee');
    assert.equal(store.phase, 'running');

    // P0 user prompt (asking) STILL interrupts immediately
    store.syncTranscriptPrompt({ stepIndex: 11, kind: 'question', title: '确认方案', detail: '是否继续？', meta: '' });
    assert.equal(store.getActivePose(), 'asking');
    assert.equal(store.easterEgg, null);
  });

  it('arbitrates multi-session focus: new user turn, manual pick stability, asking preemption, idle handoff, and subagent exclusion', () => {
    let clock = 300000;
    const store = new StateStore({ now: () => clock, toolHoldMs: 3500, happyHoldMs: 2000 });

    // Session A starts (new user turn)
    store.ingestHookEvent({ hookEventName: 'PreInvocation', conversationId: 'sess-a', invocationNum: 0, cwd: 'C:\\Work\\proj-a' });
    assert.equal(store.focusedSessionId, 'sess-a');
    assert.equal(store.getActivePose(), 'thinking');

    // Session B starts newer user turn -> focus switches to B
    clock += 1000;
    store.ingestHookEvent({ hookEventName: 'PreInvocation', conversationId: 'sess-b', invocationNum: 0, cwd: 'C:\\Work\\proj-b' });
    assert.equal(store.focusedSessionId, 'sess-b');

    // Session A does background tool call -> does NOT steal focus from B
    clock += 500;
    store.ingestHookEvent({ hookEventName: 'PostToolUse', conversationId: 'sess-a', toolCall: { name: 'edit_file', summary: { target: 'a.js' } } });
    assert.equal(store.focusedSessionId, 'sess-b');

    // Subagent spawned by B -> NEVER steals focus
    store.registerSubagents('sess-b', ['sub-1']);
    store.ingestHookEvent({ hookEventName: 'SessionStart', conversationId: 'sub-1' });
    assert.equal(store.focusedSessionId, 'sess-b');

    // User manually picks Session A -> stays on A even if B runs tools
    assert.equal(store.focusSession('sess-a'), true);
    assert.equal(store.focusedSessionId, 'sess-a');
    assert.equal(store.getActivePose(), 'writing');
    store.ingestHookEvent({ hookEventName: 'PostToolUse', conversationId: 'sess-b', toolCall: { name: 'run_command', summary: { target: 'npm test' } } });
    assert.equal(store.focusedSessionId, 'sess-a');

    // Session B enters asking (pending decision) -> switches to B and stays there even after prompt clears
    store.syncTranscriptPrompt({ stepIndex: 5, kind: 'question', title: '确认部署', detail: '是否发布？', meta: '' }, 'sess-b');
    assert.equal(store.focusedSessionId, 'sess-b');
    assert.equal(store.getActivePose(), 'asking');
    store.syncTranscriptPrompt(null, 'sess-b');
    assert.equal(store.focusedSessionId, 'sess-b');

    // Session B finishes (USER_CANCELED -> idle) while A is still working -> auto handoff to A!
    store.ingestHookEvent({ hookEventName: 'PostToolUse', conversationId: 'sess-a', toolCall: { name: 'read_file', summary: { target: 'README.md' } } });
    store.ingestHookEvent({ hookEventName: 'Stop', conversationId: 'sess-b', terminationReason: 'USER_CANCELED' });
    assert.equal(store.focusedSessionId, 'sess-a');
    assert.equal(store.getActivePose(), 'reading');
  });

  it('immediately clears stale override and keeps following the active session after character shift switch', () => {
    let clock = 400000;
    const store = new StateStore({ now: () => clock });
    store.updateSettings({ activeCharacter: 'claude' });

    // Session is actively writing, then user pats Claude (3.6s override) or triggers easter egg
    store.ingestHookEvent({ hookEventName: 'PostToolUse', conversationId: 'sess-live', toolCall: { name: 'edit_file', summary: { target: 'main.mjs' } } });
    store.startEasterEgg({ reason: 'manual' });
    assert.equal(store.getActivePose(), 'signature');

    // Switch shift to Gemini mid-override -> override must clear immediately and follow 'writing'
    store.updateSettings({ activeCharacter: 'gemini' });
    assert.equal(store.override, null);
    assert.equal(store.easterEgg, null);
    assert.equal(store.getActivePose(), 'writing');

    // Next tool event immediately updates Gemini without being blocked
    clock += 500;
    store.ingestHookEvent({ hookEventName: 'PostToolUse', conversationId: 'sess-live', toolCall: { name: 'run_command', summary: { target: 'npm test' } } });
    assert.equal(store.getActivePose(), 'running');

    // Switching character during sticky 'asking' preserves the sticky prompt under the new speaker
    store.syncTranscriptPrompt({ stepIndex: 8, kind: 'question', title: '确认方案', detail: '是否继续？', meta: '' }, 'sess-live');
    store.updateSettings({ activeCharacter: 'gpt' });
    assert.equal(store.getActivePose(), 'asking');
    assert.equal(store.bubble?.sticky, true);
    assert.equal(store.bubble?.speakerId, 'gpt');
  });

  it('uses official conversationTitle first and falls back to project name (never raw first prompt)', () => {
    let clock = new Date(2026, 11, 12, 13, 8, 0).getTime();
    const store = new StateStore({ now: () => clock });
    store.ingestHookEvent({ hookEventName: 'SessionStart', conversationId: 'sess-proj', cwd: 'C:\\Work\\ai-dorm' });
    assert.equal(store.session.title, 'ai-dorm (13:08)');

    store.ingestHookEvent({
      hookEventName: 'PreInvocation',
      conversationId: 'sess-proj',
      invocationNum: 0,
      conversationTitle: '自定义会话名',
    });
    assert.equal(store.session.title, '自定义会话名');
  });

  it('completely ignores workflow/swarm subagents and purges late-discovered subagents without evicting main sessions', () => {
    let clock = 500000;
    const store = new StateStore({ now: () => clock });

    store.ingestHookEvent({ hookEventName: 'SessionStart', conversationId: 'main-1', conversationTitle: 'ai-dorm' });
    assert.equal(store.focusedSessionId, 'main-1');

    // Workflow worker arrives with rootConversationId !== conversationId (no parentConversationId)
    const res1 = store.ingestHookEvent({
      hookEventName: 'SessionStart',
      conversationId: 'wf-worker-1',
      rootConversationId: 'main-qortex',
      conversationTitle: 'Qortex Worker',
    });
    assert.equal(res1.ignoredSubagent, true);
    assert.equal(store.sessions.has('wf-worker-1'), false);
    assert.equal(store.focusedSessionId, 'main-1');

    // Subsequent transcript meta/activity for known subagent is also ignored
    assert.equal(store.syncSessionMeta('wf-worker-1', { title: 'Should Ignore' }), false);
    assert.equal(store.sessions.has('wf-worker-1'), false);

    // Late-discovered subagent (previously added before GetConversation returned) is purged and focus falls back to main-1
    store.ingestHookEvent({ hookEventName: 'SessionStart', conversationId: 'late-sub' });
    assert.equal(store.focusedSessionId, 'late-sub');
    assert.equal(store.registerSubagents('untracked-root', ['late-sub']), true);
    assert.equal(store.sessions.has('late-sub'), false);
    assert.equal(store.focusedSessionId, 'main-1');
  });
});
