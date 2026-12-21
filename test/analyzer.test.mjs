import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseJsonlLines, clusterFiveHourWindows, analyzeDirectory } from '../src/analyzer.mjs';
import { calculateEntryCost, resolveModelPrice } from '../src/pricing.mjs';

test('按 1h 与 5m 缓存倍率准确计费并去重同请求多条日志', () => {
  const lines = [
    JSON.stringify({ timestamp: '2026-12-20T01:00:00Z', requestId: 'r1', message: { id: 'm1', model: 'claude-sonnet-5-5', usage: { input_tokens: 1000000, output_tokens: 100000, cache_read_input_tokens: 0, cache_creation: { ephemeral_5m_input_tokens: 0, ephemeral_1h_input_tokens: 500000 } } } }),
    JSON.stringify({ timestamp: '2026-12-20T01:00:02Z', requestId: 'r1', message: { id: 'm1', model: 'claude-sonnet-5-5', usage: { input_tokens: 1000000, output_tokens: 500000, cache_read_input_tokens: 10000000, cache_creation: { ephemeral_5m_input_tokens: 0, ephemeral_1h_input_tokens: 1000000 } } } }),
    JSON.stringify({ timestamp: '2026-12-20T01:01:00Z', requestId: null, message: { id: 'm2', model: '<synthetic>', usage: { input_tokens: 999 } } }),
  ].join('\n');
  const parsed = parseJsonlLines(lines, 0);
  assert.equal(parsed.length, 1);
  const price = resolveModelPrice(parsed[0].model);
  // input 1M*$2 ($2) + 1h write 1M*$4 ($4) + cacheRead 10M*$0.1 ($1) + output 0.5M*$10 ($5) = $12
  const cost = calculateEntryCost(parsed[0].tokens, price);
  assert.equal(cost, 12);
});

test('5 小时滚动窗口聚类正确区分不同会话段', () => {
  const recs = [
    { tsMs: Date.parse('2026-12-20T00:00:00Z'), apiCost: 3, total: 100 },
    { tsMs: Date.parse('2026-12-20T04:59:00Z'), apiCost: 4, total: 200 },
    { tsMs: Date.parse('2026-12-20T05:00:01Z'), apiCost: 2, total: 50 },
  ];
  const wins = clusterFiveHourWindows(recs);
  assert.equal(wins.length, 2);
  assert.equal(wins[0].apiCost, 7);
  assert.equal(wins[1].apiCost, 2);
});

test('扫描目录聚合真实文件并安全跳过坏行', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ccc-test-'));
  try {
    await writeFile(join(dir, 'sess.jsonl'), [
      'not-json-line',
      JSON.stringify({ timestamp: '2026-12-20T10:00:00Z', requestId: 'r2', message: { id: 'm2', model: 'claude-opus-5-5', usage: { input_tokens: 1000000, output_tokens: 1000000, cache_read_input_tokens: 0, cache_creation_input_tokens: 1000000 } } }),
    ].join('\n'));
    const rep = await analyzeDirectory(dir, { days: 30, nowMs: Date.parse('2026-12-21T00:00:00Z') });
    assert.equal(rep.totals.calls, 1);
    // Opus 5.5 fallback 5m write: input $4 + 5m write $5 + output $20 = $29
    assert.equal(rep.totals.apiCost, 29);
    assert.equal(rep.plans.find(p => p.id === 'pro').diffVsApi, 9);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
