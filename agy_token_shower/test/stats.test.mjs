import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { collectTokenStats, computeStreaks } from '../src/stats.mjs';

test('computeStreaks calculates longest and active streaks accurately', () => {
  const now = new Date(2026, 11, 4, 16, 0, 0);
  const res = computeStreaks(
    ['2026-10-10', '2026-10-11', '2026-10-12', '2026-12-03', '2026-12-04'],
    now,
  );
  assert.equal(res.longestStreakDays, 3);
  assert.equal(res.currentStreakDays, 2);

  const stale = computeStreaks(['2026-11-01', '2026-11-02'], now);
  assert.equal(stale.longestStreakDays, 2);
  assert.equal(stale.currentStreakDays, 0);
});

test('collectTokenStats deduplicates steps, handles local dates, and computes active task duration', () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-token-test-'));
  try {
    const conv1Logs = path.join(tmpRoot, 'conv-1', '.system_generated', 'logs');
    const conv2Logs = path.join(tmpRoot, 'conv-2', '.system_generated', 'logs');
    fs.mkdirSync(conv1Logs, { recursive: true });
    fs.mkdirSync(conv2Logs, { recursive: true });

    // conv-1: 2026-12-03T16:10:00Z is 2026-12-04T00:10:00+08:00 (or local date)
    const ts1 = new Date(2026, 11, 3, 10, 0, 0).toISOString();
    const ts2 = new Date(2026, 11, 3, 10, 10, 0).toISOString(); // +10 min (counted)
    const ts3 = new Date(2026, 11, 3, 14, 0, 0).toISOString(); // +230 min (idle gap ignored)
    const ts4 = new Date(2026, 11, 4, 9, 0, 0).toISOString();

    fs.writeFileSync(
      path.join(conv1Logs, 'transcript.jsonl'),
      [
        JSON.stringify({ step_index: 0, type: 'USER_INPUT', created_at: ts1 }),
        JSON.stringify({
          step_index: 1,
          type: 'PLANNER_RESPONSE',
          status: 'DONE',
          created_at: ts2,
          model: 'gemini-4-hydrogen-xhigh',
          input_tokens: 1000,
          cache_read_tokens: 2000,
          output_tokens: 500,
        }),
        // Duplicate step_index with same type should not double-count
        JSON.stringify({
          step_index: 1,
          type: 'PLANNER_RESPONSE',
          status: 'DONE',
          created_at: ts2,
          model: 'gemini-4-hydrogen-xhigh',
          input_tokens: 1000,
          cache_read_tokens: 2000,
          output_tokens: 500,
        }),
        JSON.stringify({
          step_index: 2,
          type: 'CHECKPOINT',
          status: 'DONE',
          created_at: ts3,
          model: null,
          input_tokens: 100,
          cache_read_tokens: 900,
          output_tokens: 50,
        }),
      ].join('\n'),
    );

    fs.writeFileSync(
      path.join(conv2Logs, 'transcript.jsonl'),
      [
        JSON.stringify({
          step_index: 1,
          type: 'PLANNER_RESPONSE',
          status: 'DONE',
          created_at: ts4,
          model: 'gemini-4-neon-xhigh',
          input_tokens: 5000,
          cache_read_tokens: 0,
          output_tokens: 1000,
        }),
      ].join('\n'),
    );

    const stats = collectTokenStats({
      brainDirs: [tmpRoot],
      now: new Date(2026, 11, 4, 16, 0, 0),
    });

    assert.equal(stats.conversationCount, 2);
    assert.equal(stats.totalInput, 6100);
    assert.equal(stats.totalCache, 2900);
    assert.equal(stats.totalOutput, 1550);
    assert.equal(stats.totalTokens, 10550);
    assert.equal(stats.totalCalls, 3);
    assert.equal(stats.peakDayTokens, 6000);
    assert.equal(stats.peakDayDate, '2026-12-04');
    assert.equal(stats.longestTaskMs, 10 * 60 * 1000);
    assert.equal(stats.longestStreakDays, 2);
    assert.equal(stats.currentStreakDays, 2);
    assert.equal(stats.today.total, 6000);
    assert.equal(stats.models.length, 3);

    // Cache hit rate = 2900 / (6100 + 2900)
    assert.ok(Math.abs(stats.cacheHitRate - 2900 / 9000) < 1e-9);
    assert.equal(stats.today.cacheHitRate, 0);

    const checkpointModel = stats.models.find(
      (m) => m.label === '上下文压缩 (Checkpoint)',
    );
    assert.ok(checkpointModel, 'CHECKPOINT with null model should be labeled separately');
    assert.equal(checkpointModel.total, 1050);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});
