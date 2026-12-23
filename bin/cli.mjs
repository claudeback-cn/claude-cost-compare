#!/usr/bin/env node
import { homedir } from 'node:os';
import { join } from 'node:path';
import { analyzeDirectory } from '../src/analyzer.mjs';

function parseArgs(argv) {
  const opts = { dir: join(homedir(), '.claude', 'projects'), days: 30, json: false, help: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') opts.help = true;
    else if (a === '--json') opts.json = true;
    else if (a === '--days' && argv[i + 1]) opts.days = Math.max(1, Number(argv[++i]) || 30);
    else if (a === '--dir' && argv[i + 1]) opts.dir = argv[++i];
  }
  return opts;
}

const fmtNum = (n) => new Intl.NumberFormat('en-US').format(Math.round(n));
const fmtUsd = (n) => '$' + n.toFixed(2);
const fmtDate = (ms) => new Date(ms).toISOString().slice(0, 16).replace('T', ' ') + 'Z';

const opts = parseArgs(process.argv.slice(2));
if (opts.help) {
  console.log(`claude-cost-compare - 纯本地只读 Claude Code 用量与订阅/API 成本对照工具

用法:
  claude-cost-compare [--days 30] [--dir ~/.claude/projects] [--json]

说明:
  仅读取本机 Claude Code 会话日志，不联网、不上传任何内容。
  按普通输入 / 5分钟缓存写 / 1小时缓存写 / 缓存读 / 输出五项计算 API 理论月费，
  并按 5 小时滚动窗口聚类统计高峰时段，对照 Pro / Max / Ultra 月费。`);
  process.exit(0);
}

const report = await analyzeDirectory(opts.dir, { days: opts.days });
if (opts.json) {
  console.log(JSON.stringify(report, null, 2));
  process.exit(0);
}

console.log(`\nClaude Code 本地用量与订阅/API 对照报告（最近 ${report.days} 天，价格核对于 ${report.checkedAt}）`);
console.log(`扫描目录：${report.dir}（共 ${report.filesScanned} 个日志文件，${report.totals.calls} 次有效请求）\n`);

if (report.totals.calls === 0) {
  console.log('未在指定目录和时间窗内找到有 token 记录的 Claude Code 会话日志。');
  process.exit(0);
}

console.log('1. 五项 Token 与理论 API 成本拆分（美元）：');
console.log(`   - 普通未缓存输入 : ${fmtNum(report.totals.input)}`);
console.log(`   - 5 分钟缓存写入 : ${fmtNum(report.totals.cacheWrite5m)} (1.25× 普通输入价)`);
console.log(`   - 1 小时缓存写入 : ${fmtNum(report.totals.cacheWrite1h)} (2× 普通输入价)`);
console.log(`   - 缓存读取命中   : ${fmtNum(report.totals.cacheRead)} (约 0.05×～0.1× 普通输入价)`);
console.log(`   - 模型输出       : ${fmtNum(report.totals.output)}`);
console.log(`   => 理论 API 合计 : ${fmtUsd(report.totals.apiCost)}\n`);

console.log('2. 按模型分布：');
for (const m of report.models) {
  console.log(`   - ${m.family.padEnd(20)} 请求 ${String(m.calls).padStart(4)} 次 | 理论 API ${fmtUsd(m.apiCost)}`);
}
if (report.unknownModels.length) {
  console.log(`   提示：以下模型未匹配内置单价，按 $0 跳过：${report.unknownModels.join(', ')}`);
}

console.log(`\n3. 5 小时滚动窗口高峰（共 ${report.windowCount} 个活跃窗口，单窗口等效 API ≥$5 有 ${report.burstWindowsOver5Usd} 次）：`);
for (const w of report.topWindows) {
  console.log(`   - ${fmtDate(w.startMs)} 起 | ${w.calls} 次请求 | 等效 API ${fmtUsd(w.apiCost)}`);
}

console.log('\n4. 与官方订阅月费对比（注意：官方订阅限额动态浮动，不等于固定 token 承诺）：');
for (const p of report.plans) {
  const diff = p.diffVsApi;
  const tag = diff >= 0 ? `API 账面高出 ${fmtUsd(diff)}` : `API 账面更省 ${fmtUsd(-diff)}`;
  console.log(`   - ${p.name.padEnd(18)} ${fmtUsd(p.monthlyUsd).padStart(7)}/月 | ${tag} | ${p.note}`);
}

console.log('\n进一步交互式核对（自填汇率/税费/额外用量积分）：');
console.log('  计算器：https://claudeback.cn/tools/subscription-vs-api?utm_source=cli&utm_campaign=cost-compare');
console.log('  档位表：https://claudeback.cn/claude/plans?utm_source=cli&utm_campaign=cost-compare');
console.log('  人民币开通 Pro/Max/Ultra（免海外卡、独立官号直连）：https://claudeback.cn/?utm_source=cli&utm_campaign=cost-compare#compare\n');
