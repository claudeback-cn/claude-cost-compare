// Official Anthropic API rates (USD per 1M tokens) and subscription plans, verified 2026-12-21.
// Sources:
//   - https://platform.claude.com/docs/en/about-claude/pricing
//   - https://claude.com/pricing
export const CHECKED_AT = '2026-12-21';

export const MODEL_PRICES = [
  {
    match: /fable/i,
    family: 'Fable 5.2',
    input: 8,
    cacheWrite5m: 10,
    cacheWrite1h: 16,
    cacheRead: 0.20,
    output: 40,
  },
  {
    match: /opus-?5/i,
    family: 'Opus 5.5',
    input: 4,
    cacheWrite5m: 5,
    cacheWrite1h: 8,
    cacheRead: 0.20,
    output: 20,
  },
  {
    match: /sonnet-?5/i,
    family: 'Sonnet 5.5',
    input: 2,
    cacheWrite5m: 2.5,
    cacheWrite1h: 4,
    cacheRead: 0.10,
    output: 10,
  },
  {
    match: /haiku-?5/i,
    family: 'Haiku 5.5 (<=100k)',
    input: 0.10,
    cacheWrite5m: 0.125,
    cacheWrite1h: 0.20,
    cacheRead: 0.01,
    output: 0.50,
  },
  {
    match: /opus-?4/i,
    family: 'Opus 4.x (legacy fallback)',
    input: 15,
    cacheWrite5m: 18.75,
    cacheWrite1h: 30,
    cacheRead: 1.50,
    output: 75,
  },
  {
    match: /sonnet-?4/i,
    family: 'Sonnet 4.x (legacy fallback)',
    input: 3,
    cacheWrite5m: 3.75,
    cacheWrite1h: 6,
    cacheRead: 0.30,
    output: 15,
  },
  {
    match: /haiku-?4/i,
    family: 'Haiku 4.5 (legacy fallback)',
    input: 1,
    cacheWrite5m: 1.25,
    cacheWrite1h: 2,
    cacheRead: 0.10,
    output: 5,
  },
];

export const PLANS = [
  { id: 'pro', name: 'Pro (月付)', monthlyUsd: 20, note: '5 小时窗口 + 周限额基准（年付 $200/年，月均约 $16.67）' },
  { id: 'max', name: 'Max (原 5x)', monthlyUsd: 100, note: '5 小时和每周均为 Pro 的 5 倍；含 $100 API 额度（不可抵 Claude Code）' },
  { id: 'ultra', name: 'Ultra (原 Max 20x)', monthlyUsd: 200, note: '每周为 Pro 的 10 倍，已验证账号无 5 小时窗口限制；含 $200 API 额度' },
];

export function resolveModelPrice(modelId) {
  if (!modelId || modelId === '<synthetic>') return null;
  for (const p of MODEL_PRICES) {
    if (p.match.test(modelId)) return p;
  }
  return null;
}

export function calculateEntryCost(tokens, price) {
  if (!price) return 0;
  const m = 1_000_000;
  return (
    (tokens.input * price.input) / m +
    (tokens.cacheWrite5m * price.cacheWrite5m) / m +
    (tokens.cacheWrite1h * price.cacheWrite1h) / m +
    (tokens.cacheRead * price.cacheRead) / m +
    (tokens.output * price.output) / m
  );
}
