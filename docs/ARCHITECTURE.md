# SurfCore 一体化插件 · 架构地图（2026-12-27）

> 给后续维护者的快速索引。整理后（P0–P4）的现状。

## 入口

| 文件 | 作用 |
|---|---|
| `index.js` | DSH 插件入口：注册模块、设置、API |
| `client.js` | Web 设置页前端（无 import，单文件）|
| `qq-tool-restrict.js` | QQ / B站 preset 的工具白名单（`ALLOWED` / config.allowed）|
| `cordis.patch.yml` | 预设（QQ / B站 / 日记 / 记忆复核 / 桌宠）|

## 核心

| 文件 | 作用 |
|---|---|
| `lib/core.js` | `createUnifiedCore`：bus、state、budget、模块注册/启动、`core.perf` |
| `lib/config.js` | 配置归一化（`normalizeConfig`）|
| `lib/state.js` | SQLite state.db（messages / outbox / conversations / kv / usage_daily）|
| `lib/api.js` | HTTP API 路由（`createApi` / `registerApi`）|
| `lib/api-helpers.js` | API 小工具（sendJson / readJsonBody / settings patch / transcribePetVoice…）|
| `lib/settings-schema.js` / `settings-registry.js` | 设置 schema（349 字段）|
| `lib/prompt-blocks.js` | 系统 prompt 分段（记忆/精选/向量/对齐…）|
| `lib/background-scheduler.js` | 后台任务调度（带 perf 计时）|
| `lib/advanced/perf-monitor.js` | 事件循环 lag + 具名耗时统计（`/api/perf`）|
| `lib/advanced/deferred-tools.js` | 工具延迟分批注册（core/started 后）|

## 模块（lib/modules/）

| 模块 | 文件 | 备注 |
|---|---|---|
| qq | `qq.js` + `qq-tools.js` | 消息收投递 / 会话 / 工具（14 个：10 高频原名 + qq_read / qq_memory / qq_sticker / qq_control）|
| memory | `memory.js` | 人物/人格/记忆卡；核心算法在 lib/advanced/memory-*.js |
| diary | `diary.js` | 每日日记（独立 DSH 会话）|
| knowledge | `knowledge.js` | 梗百科 |
| pet | `pet.js` | 桌宠 |
| voice | `voice.js` | 语音 |
| bili | `bili.js` + `bili-tools.js` | B站；工具 2 个：bili_read(17) / bili_act(13) |
| painter | `painter.js` | 画画 |

## 记忆系统拆分（lib/advanced/）

| 文件 | 内容 |
|---|---|
| `memory-card.js` | 卡片 store / normalize / render / saveMemoryCardOutputs / maintainMemoryCard 编排 |
| `memory-ingest.js` | textTokens / scoreMemory / makeRecord / addMemoryRecord / ingestInboxLines / ingestBiliEntries |
| `memory-decay.js` | targetClarity / applyDailyDecay / needsDailyDecay / compactMemoryCard |
| `memory-card-full.js` | 全量档案（JSONL 追加）|
| `memory-links.js` | buildMemoryLinks / applyWeightDecay |
| `memory-select.js` | selectLayers / renderLayers（分层预算、tier、选读）|
| `memory-highlights.js` | 精选块（refs 认知门灌）|
| `memory-review.js` | 每日 review：buildReviewPrompt / parseReviewOps / applyReviewOps |
| `vector-memory.js` / `vector-memory-runtime.js` | 向量记忆 |
| `memory-select` 等 | — |

## 数据文件（`%USERPROFILE%/.dsh/surfcore-unified/characters/<id>/memory/`）

- `memory-card.json`（~2.4MB，1390 条）/ `memory-card.md` / `memory-card-prompt-qq.md`
- `memory-card-full.jsonl` + `memory-card-full-stats.json`
- `memory-highlights.json`（精选块）
- `memory-index.json`（索引层）、`people.json`（人物画像）
- `vector-memory.jsonl` + 索引目录

## 测试

- `node tests/run-all.mjs` → 跑全部 `tests/test-*.mjs`（23 个）
- 关键：test-core / test-modules / test-advanced / test-memory-revamp / test-memory-review / test-memory-full-smoke / test-deferred-tools / test-perf-monitor

## 本次优化结果（2026-12-27）

- 启动：core.start ~53s → ~3s（延迟注册 + 工具合并 84 → 16）
- 运行时：perf 监控（lag/计时）；links 缓存（maintain 429 → 109ms）
- 结构：memory-card 2531 → 1450 行（拆 ingest/decay/full/links）；qq 2215 → 1421（拆 qq-tools）；api 974 → 681（拆 api-helpers）
- 清理：删 ~1000 行死代码、25 docs 归档；git 基线 + 23 测试
