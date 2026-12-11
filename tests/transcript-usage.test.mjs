import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  TranscriptUsageTracker,
  formatTokenCount,
  formatTokenDetail,
} from '../sidecars/pet-host/transcript-usage.mjs';

describe('TranscriptUsageTracker & token formatting', () => {
  it('formats token counts cleanly with K/M/B units', () => {
    assert.equal(formatTokenCount(0), '0');
    assert.equal(formatTokenCount(850), '850');
    assert.equal(formatTokenCount(4200), '4.2K');
    assert.equal(formatTokenCount(12400), '12.4K');
    assert.equal(formatTokenCount(1250000), '1.25M');
    assert.equal(formatTokenCount(999999), '1M');
    assert.equal(
      formatTokenDetail({ total: 12400, input: 4200, output: 1100, cacheRead: 7100, cacheWrite: 0 }),
      '4.2K / 1.1K / 7.1K'
    );
  });

  it('incrementally parses transcript.jsonl with partial-line safety and step deduplication', () => {
    const dir = mkdtempSync(join(tmpdir(), 'aidorm-tr-'));
    const file = join(dir, 'transcript.jsonl');
    try {
      const tracker = new TranscriptUsageTracker();

      // Step 1: initial complete line + non-planner line + incomplete trailing line
      const line1 = JSON.stringify({
        step_index: 2,
        type: 'PLANNER_RESPONSE',
        status: 'DONE',
        model: 'gemini-4-neon-xhigh',
        input_tokens: 4200,
        output_tokens: 1100,
        cache_read_tokens: 7100,
      });
      const noise = JSON.stringify({ step_index: 1, type: 'USER_INPUT', text: 'hello' });
      const partial = '{"step_index":5,"type":"PLANNER_RESPONSE","input_tokens":1000';

      writeFileSync(file, `${noise}\n${line1}\n${partial}`, 'utf8');

      const s1 = tracker.update(file, 'conv-1');
      assert.equal(s1.input, 4200);
      assert.equal(s1.output, 1100);
      assert.equal(s1.cacheRead, 7100);
      assert.equal(s1.total, 12400);
      assert.equal(s1.turns, 1);
      assert.equal(s1.summaryText, '12.4K tokens');
      assert.equal(s1.detailText, '4.2K / 1.1K / 7.1K');
      assert.equal(s1.model, 'gemini-4-neon-xhigh');

      // Step 2: finish the partial line + append duplicate step_index update
      appendFileSync(
        file,
        ',"output_tokens":500,"cache_read_tokens":2000}\n' +
          JSON.stringify({
            step_index: 2,
            type: 'PLANNER_RESPONSE',
            input_tokens: 4200,
            output_tokens: 1100,
            cache_read_tokens: 7100,
          }) +
          '\n',
        'utf8'
      );

      const s2 = tracker.update(file, 'conv-1');
      // step 2 deduplicated, step 5 added cleanly
      assert.equal(s2.input, 5200);
      assert.equal(s2.output, 1600);
      assert.equal(s2.cacheRead, 9100);
      assert.equal(s2.total, 15900);
      assert.equal(s2.turns, 2);

      // Step 3: file truncated & recreated resets counters cleanly
      writeFileSync(
        file,
        JSON.stringify({
          step_index: 1,
          type: 'PLANNER_RESPONSE',
          input_tokens: 300,
          output_tokens: 200,
          cache_read_tokens: 0,
        }) + '\n',
        'utf8'
      );
      const s3 = tracker.update(file, 'conv-1');
      assert.equal(s3.total, 500);
      assert.equal(s3.turns, 1);

      // Step 4: detects pending ask_question from PLANNER_RESPONSE and clears on subsequent step
      appendFileSync(
        file,
        JSON.stringify({
          step_index: 2,
          type: 'PLANNER_RESPONSE',
          status: 'DONE',
          input_tokens: 400,
          output_tokens: 100,
          cache_read_tokens: 0,
          tool_calls: [
            {
              name: 'ask_question',
              args: {
                questions: JSON.stringify([
                  { question: '请选择角色专属彩蛋方案：', options: ['方案 A1', '方案 A2', '方案 B'] },
                ]),
              },
            },
          ],
        }) + '\n',
        'utf8'
      );
      const s4 = tracker.update(file, 'conv-1');
      assert.ok(s4.pendingPrompt);
      assert.equal(s4.pendingPrompt.kind, 'question');
      assert.equal(s4.pendingPrompt.detail, '请选择角色专属彩蛋方案：');
      assert.equal(s4.pendingPrompt.meta, '3 个选项');

      appendFileSync(
        file,
        JSON.stringify({ step_index: 3, type: 'USER_INPUT', text: '方案 A1' }) + '\n',
        'utf8'
      );
      const s5 = tracker.update(file, 'conv-1');
      assert.equal(s5.pendingPrompt, null);
      assert.equal(s5.latestActivity?.kind, 'user_input');
      assert.equal(s5.latestActivity?.fresh, true);

      appendFileSync(
        file,
        JSON.stringify({
          step_index: 4,
          type: 'PLANNER_RESPONSE',
          tool_calls: [{ name: 'edit_file', args: { Path: 'C:\\Antigravity\\ai-dorm\\sidecars\\pet-host\\web\\pet.js' } }],
        }) + '\n',
        'utf8'
      );
      const s6 = tracker.update(file, 'conv-1');
      assert.equal(s6.latestActivity?.kind, 'tool_call');
      assert.equal(s6.latestActivity?.toolName, 'edit_file');
      assert.equal(s6.latestActivity?.target, 'pet.js');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
