import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { CHECKED_AT, PLANS, calculateEntryCost, resolveModelPrice } from './pricing.mjs';

const FIVE_HOURS_MS = 5 * 60 * 60 * 1000;

async function collectJsonlFiles(dir) {
  const out = [];
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch (e) {
    if (e.code === 'ENOENT') return out;
    throw e;
  }
  for (const e of entries) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...await collectJsonlFiles(p));
    else if (e.isFile() && e.name.endsWith('.jsonl')) out.push(p);
  }
  return out;
}

function num(v) {
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0;
}

export function extractTokens(usage) {
  if (!usage || typeof usage !== 'object') return null;
  const input = num(usage.input_tokens);
  const output = num(usage.output_tokens);
  const cacheRead = num(usage.cache_read_input_tokens);
  const cc = usage.cache_creation && typeof usage.cache_creation === 'object' ? usage.cache_creation : null;
  let cacheWrite5m = cc ? num(cc.ephemeral_5m_input_tokens) : 0;
  let cacheWrite1h = cc ? num(cc.ephemeral_1h_input_tokens) : 0;
  const totalCreate = num(usage.cache_creation_input_tokens);
  if (cacheWrite5m === 0 && cacheWrite1h === 0 && totalCreate > 0) {
    cacheWrite5m = totalCreate;
  }
  if (input + output + cacheRead + cacheWrite5m + cacheWrite1h === 0) return null;
  return { input, cacheWrite5m, cacheWrite1h, cacheRead, output };
}

export function parseJsonlLines(text, cutoffMs) {
  const dedup = new Map();
  let anonIdx = 0;
  for (const rawLine of text.split('\n')) {
    const line = rawLine.trim();
    if (!line) continue;
    let obj;
    try { obj = JSON.parse(line); } catch { continue; }
    if (!obj || typeof obj !== 'object') continue;
    const msg = obj.message && typeof obj.message === 'object' ? obj.message : obj;
    const model = msg.model || obj.model;
    if (!model || model === '<synthetic>') continue;
    const tokens = extractTokens(msg.usage || obj.usage);
    if (!tokens) continue;
    const tsMs = Date.parse(obj.timestamp || '');
    if (!Number.isFinite(tsMs)) continue;
    if (cutoffMs && tsMs < cutoffMs) continue;
    const key = (msg.id || obj.requestId)
      ? `${msg.id || ''}:${obj.requestId || ''}`
      : `anon:${anonIdx++}`;
    const prev = dedup.get(key);
    const total = tokens.input + tokens.cacheWrite5m + tokens.cacheWrite1h + tokens.cacheRead + tokens.output;
    const prevTotal = prev ? prev.total : -1;
    if (total >= prevTotal) {
      dedup.set(key, { tsMs, model, tokens, total });
    }
  }
  return [...dedup.values()];
}

export function clusterFiveHourWindows(records) {
  if (!records.length) return [];
  const sorted = [...records].sort((a, b) => a.tsMs - b.tsMs);
  const windows = [];
  let cur = null;
  for (const r of sorted) {
    if (!cur || r.tsMs - cur.startMs >= FIVE_HOURS_MS) {
      cur = { startMs: r.tsMs, endMs: r.tsMs, calls: 0, apiCost: 0, totalTokens: 0 };
      windows.push(cur);
    }
    cur.endMs = r.tsMs;
    cur.calls += 1;
    cur.apiCost += r.apiCost;
    cur.totalTokens += r.total;
  }
  return windows;
}

export async function analyzeDirectory(dir, { days = 30, nowMs = Date.now() } = {}) {
  const cutoffMs = days > 0 ? nowMs - days * 24 * 60 * 60 * 1000 : 0;
  const files = await collectJsonlFiles(dir);
  const allEntries = [];
  for (const file of files) {
    const content = await readFile(file, 'utf8').catch(() => '');
    if (!content) continue;
    for (const r of parseJsonlLines(content, cutoffMs)) {
      const price = resolveModelPrice(r.model);
      allEntries.push({ ...r, family: price ? price.family : `未知模型 (${r.model})`, priceKnown: Boolean(price), apiCost: calculateEntryCost(r.tokens, price) });
    }
  }

  const totals = { input: 0, cacheWrite5m: 0, cacheWrite1h: 0, cacheRead: 0, output: 0, calls: allEntries.length, apiCost: 0 };
  const byModel = new Map();
  const unknownModels = new Set();

  for (const e of allEntries) {
    totals.input += e.tokens.input;
    totals.cacheWrite5m += e.tokens.cacheWrite5m;
    totals.cacheWrite1h += e.tokens.cacheWrite1h;
    totals.cacheRead += e.tokens.cacheRead;
    totals.output += e.tokens.output;
    totals.apiCost += e.apiCost;
    if (!e.priceKnown) unknownModels.add(e.model);
    let m = byModel.get(e.family);
    if (!m) {
      m = { family: e.family, calls: 0, input: 0, cacheWrite5m: 0, cacheWrite1h: 0, cacheRead: 0, output: 0, apiCost: 0 };
      byModel.set(e.family, m);
    }
    m.calls += 1;
    m.input += e.tokens.input;
    m.cacheWrite5m += e.tokens.cacheWrite5m;
    m.cacheWrite1h += e.tokens.cacheWrite1h;
    m.cacheRead += e.tokens.cacheRead;
    m.output += e.tokens.output;
    m.apiCost += e.apiCost;
  }

  const windows = clusterFiveHourWindows(allEntries);
  const topWindows = [...windows].sort((a, b) => b.apiCost - a.apiCost).slice(0, 3);
  const burstWindows = windows.filter(w => w.apiCost >= 5).length;

  return {
    checkedAt: CHECKED_AT,
    dir,
    days,
    filesScanned: files.length,
    totals,
    models: [...byModel.values()].sort((a, b) => b.apiCost - a.apiCost),
    unknownModels: [...unknownModels],
    windowCount: windows.length,
    burstWindowsOver5Usd: burstWindows,
    topWindows,
    plans: PLANS.map(p => ({ ...p, diffVsApi: totals.apiCost - p.monthlyUsd })),
  };
}
