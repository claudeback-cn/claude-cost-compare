# claude-cost-compare

<p>
  <a href="https://claudeback.cn/tools/subscription-vs-api?utm_source=github&utm_campaign=cost-badge"><img src="https://img.shields.io/badge/在线网页版计算器-claudeback.cn-1f6feb" alt="在线网页版计算器"></a>
  <a href="https://claudeback.cn/?utm_source=github&utm_campaign=cost-badge#compare"><img src="https://img.shields.io/badge/人民币开通-Pro_%2F_Max_%2F_Ultra-d97757" alt="人民币开通 Pro / Max / Ultra"></a>
  <img src="https://img.shields.io/badge/Node.js-≥18_零依赖-2ea44f" alt="Node.js >= 18 零依赖">
</p>

**纯本地只读的 Claude Code 用量与订阅/API 成本对照 CLI（零依赖，不上传任何数据）。**

你在 Claude Code 里用 `/cost` 或 `ccusage` 只能看到按 API 算出来的数字，还是很难判断到底该用 **Pro（$20/月）**、**Max（$100/月）**、**Ultra（$200/月）**，还是直接切 **按量 API**。

这个小脚本直接扫描本机 `~/.claude/projects/**/*.jsonl`，把每条记录按 Anthropic 官方最新的 **5 项计费口径（普通输入 / 5 分钟缓存写 1.25× / 1 小时缓存写 2× / 缓存读取 0.05×～0.1× / 输出）** 拆开算清，再按 **5 小时滚动窗口** 列出你的最高负荷时段，方便和官方订阅月费直接对照。

> [!TIP]
> - 🧮 **免跑脚本在线算账（支持自填汇率 / 税费 / 用量积分）**：[claudeback.cn/tools/subscription-vs-api](https://claudeback.cn/tools/subscription-vs-api?utm_source=github&utm_campaign=cost-compare-top)
> - 💳 **算完发现订阅更省，但没有海外信用卡？** 可在 [claudeback.cn](https://claudeback.cn/?utm_source=github&utm_campaign=cost-compare-top#compare) 用人民币开通独立官方 Pro / Max / Ultra 账号（对话直连 Anthropic，不经中转，详见 [隐私边界说明](https://claudeback.cn/about?utm_source=github&utm_campaign=cost-compare-top)）

## 快速运行（Node.js ≥ 18，零依赖）

```bash
git clone https://github.com/claudeback-cn/claude-cost-compare.git
cd claude-cost-compare
node bin/cli.mjs
```

常用参数：

```bash
node bin/cli.mjs --days 7          # 只统计最近 7 天
node bin/cli.mjs --days 30 --json  # 输出 JSON 供脚本或表格处理
node bin/cli.mjs --dir /你的/.claude/projects
```

## 它和你装的其他统计工具有什么不同

1. **同时区分 5 分钟（1.25×）与 1 小时（2×）缓存写入**：新版 Claude Code 默认经常触发 1 小时 TTL 缓存写入，按单一倍率算会差一截；本工具直接读日志里的 `cache_creation.ephemeral_5m_input_tokens` 与 `ephemeral_1h_input_tokens`。
2. **自动按 `message.id + requestId` 去重**：流式输出会在同一请求写多行日志，去重后只取最终用量，避免重复累加。
3. **5 小时窗口爆发检测**：把历史请求按 Anthropic 的 5 小时窗口聚类，一眼看出你是不是少数几天集中爆发（更容易撞订阅限额），还是每天均匀使用。
4. **直接给出与 Pro / Max / Ultra 的月费对照**：同时明确提示——订阅限额是动态浮动的，不等于固定 token 承诺。

## 交互式算账与官方档位表

- 如果你想手动调整汇率、税费或额外购买的用量积分，使用免登录交互版：[订阅与 API 月费用计算器](https://claudeback.cn/tools/subscription-vs-api?utm_source=github&utm_campaign=cost-compare)
- 完整 6 档位官方价格与 Fable / API 额度规则：[Claude 订阅档位对照表](https://claudeback.cn/claude/plans?utm_source=github&utm_campaign=cost-compare) ｜ [档位对比 GitHub 仓库](https://github.com/claudeback-cn/claude-subscription-plans-zh)

> 官方单价核对于 2026-12-21（来源：[platform.claude.com/docs/en/about-claude/pricing](https://platform.claude.com/docs/en/about-claude/pricing)、[claude.com/pricing](https://claude.com/pricing)）。本项目以 MIT 协议开源，与 Anthropic 无隶属关系。
