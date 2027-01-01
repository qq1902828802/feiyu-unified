# SurfCore 一体化插件 · 整理计划（2026-12-27）

> 原则：**整理不是重写**。行为保持不变（纯搬移 / 清理），每一步都能回退，动结构前先有测试兜底。

## 0. 盘点（本次实测）

- `lib/`：**68 个 .js，21,242 行**
- 最大文件（行数 / 字节）：

| 文件 | 行数 | 大小 |
|---|---:|---:|
| lib/advanced/memory-card.js | 2531 | 118KB |
| lib/advanced/purpose-engine.js | 2486 | 120KB |
| lib/modules/qq.js | 2215 | 109KB |
| lib/advanced/voice-packs.js | 1312 | 61KB |
| lib/api.js | 970 | 57KB |
| lib/advanced/vector-memory.js | 630 | 28KB |
| lib/modules/bili-tools.js | 620 | 31KB |
| lib/modules/memory.js | 543 | 31KB |
| lib/advanced/conversation-closure.js | 527 | 27KB |
| lib/advanced/voice-pack-import.js | 497 | 21KB |
| lib/advanced/voice-core.js | 470 | 22KB |
| lib/advanced/token-budget.js | 465 | 18KB |
| lib/modules/bili.js | 426 | 21KB |
| lib/advanced/memory-select.js | 305 | 13KB |
| lib/modules/voice.js | 304 | 14KB |
| lib/modules/diary.js | 303 | 13KB |
| lib/advanced/fish-guard.js | 287 | 14KB |
| lib/modules/pet.js | 276 | 12KB |

- 测试：20 个 `tests/test-*.mjs`；**package.json 的 `test` 只跑了 13 个**（model-sync 3 个、bili-interact、session-rollover-archive、memory-revamp、memory-review 都没进）
- 遗留：6 个 `*.bak-*`（lib 里 5 个 + vendor 1 个）、`scripts/_tmp_latest_qq_events.mjs`、`restart.log`、docs 29 个（大量一次性计划文档）、`src/identity-guard.js` 孤立 1 个文件
- 设置：`lib/settings-schema.js` 349 个字段（95KB，tab 压成单行 JSON），已有 `scripts/build-settings-schema.mjs` 但来源要核对
- 版本控制：**没有 .git**

## 1. 先做基线（P0，~30 分钟）

1. `git init` + 首次提交（没有 git 就用 zip 快照 `surfcore-unified-backup-YYYYMMDD`）——后面每一步都好回退
2. `tests/run-all.mjs`：跑全部 20 个测试，输出汇总；package.json `test` 改成跑它
3. 记录基线：`[module:*] init` 启动耗时日志、`memory-card.json` 等数据文件 checksum、QQ/B站 prompt 的文本快照
4. 验收标准：每步之后 20 个测试全过 + prompt 快照 diff 为空

## 2. P1 清理死代码（低风险，~1 小时）

| 项 | 动作 | 验证 |
|---|---|---|
| `*.bak-*`（6 个） | 删（已有外部备份） | 测试 |
| `scripts/_tmp_latest_qq_events.mjs`、`restart.log` | 删 | — |
| `memory-card-prompt-bili.md` / `-pet.md` / `-qq-groups.json` | 先 grep 确认无消费者 → 停掉生成 | grep 无引用 |
| `sharing` 残留（设置已删） | 删代码/默认值 | 测试 |
| `memory.mode` 等已废字段残留 | 清干净 | test-settings-schema |
| docs 一次性计划（~20 个） | 移到 `docs/archive/`，只留 README/ARCHITECTURE/当前计划 | — |
| `src/identity-guard.js` | 确认是否被引用，否则删/归位 | grep |
| vendor 4 目录（bili-tools / doubao-painter / dshpet-dshwe / snowluma-sdk） | 核对和 profile 已装插件是否重复；留单一来源 | 测试 |

## 3. P2 拆大文件（机械搬移，~1–2 天）

### memory-card.js（2531）→
- `memory-card-store.js`：normalizeRecord / normalizeCard / load / save / render
- `memory-card-decay.js`：clarity / 衰减 / compact
- `memory-card-ingest.js`：inbox / bili 摄入、sourceId
- `memory-card-links.js`：buildMemoryLinks / applyWeightDecay
- `memory-card.js`：只剩编排（maintainMemoryCard / saveMemoryCardOutputs）
- 已有独立：memory-select.js / memory-highlights.js / memory-review.js

### qq.js（2215）→
- `qq-tools.js`：registerNativeTools（最大块，先搬它）
- `qq-delivery.js`：drainInbox / flushOutbox / pending / 发送
- `qq-context.js`：prompt 组装 / session
- `qq.js`：模块接线（init / status / core.qq）

### 其它
- `api.js`（970）→ `lib/api/` 按域拆（memory / settings / qq / bili / diagnostics）
- `purpose-engine.js`（2486）→ state / prompt / tick（放后面，不着急）
- `voice-packs.js`（1312）→ 可选

搬移规则：只搬函数不改逻辑；每搬一个文件跑一次测试。

## 4. P3 收口（~1 天）

- **设置**：349 字段 → 去重/去掉已无消费者的，目标 <250；`settings-schema.js` 改为由默认配置生成（用 scripts/build-settings-schema.mjs 或重写生成器），不再手写
- **接口**：`core.<module>` 暴露什么写进 `docs/ARCHITECTURE.md`（模块地图 + 数据文件一览）
- **数据文件**：memory-card / highlights / index / people 加 `version` + 读入校验（坏文件不崩）
- **命名约定**：lib/modules = 模块接线；lib/advanced = 纯函数/引擎；lib/adapters = 外部适配
- **状态**：模块内闭包 state 统一成一个小 state 对象（可选）

## 5. P4 测试 & 文档（~0.5–1 天）

- `tests/run-all.mjs` + package.json `test` 覆盖 20 个测试
- 新增：`buildQQPrompt` 各段快照测试（golden）、API 路由 fake-core 测试、数据文件坏输入测试
- README / ARCHITECTURE 更新；PROGRESS.md 裁剪为「最近阶段」+ 归档
- 之后每次整理提交：只改结构不改行为

## 6. P5 性能（和整理并行，另开）

- **延迟 / 分批注册 tools**（名字不变）→ 先解决窗口等 2–3 分钟
- 之后再考虑**选择性合并**：B站 30→3、QQ 低频组（read / sticker / memory / control）；高频 `qq_send_message` / `qq_paint` / `qq_send_voice` 保留原名

## 7. 不做

- 不推倒重写（踩坑记录都在这堆代码里：豆包工具调用、tool-restrict、prompt 注入顺序…）
- 不把 84 个工具全合成 1 个 action 大工具
- 不在整理提交里顺手改行为（要改就单独提交）

## 8. 建议顺序

P0 基线 → P1 清理（先赚回可读性）→ P2 拆 memory-card + qq → P3 设置收口 → P4 测试文档 → P5 性能
（每阶段独立可停；P1 做完就能感觉到清爽）
