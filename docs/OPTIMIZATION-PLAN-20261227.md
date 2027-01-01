# SurfCore 一体化插件 · 深度优化方案（2026-12-27）

> 依据：对 `C:\Users\User\surfcore-unified` 的实测（文件/导入图/计时日志/设置字段），不是拍脑袋。
> 原则：**先止血（启动）→ 再瘦身（工具面）→ 再整理（结构）**；每步可回退、每步有验收。

---

## 1. 实测现状（2026-12-27 02:36 启动日志 + 静态分析）

### 1.1 体量

- 71 个 JS（lib 68 + index/client/qq-tool-restrict），**lib 21,242 行 / 1.29 MB**
- 最大文件：memory-card 2531 · purpose-engine 2486 · qq 2215 · voice-packs 1312 · api 970 · vector-memory 630 · bili-tools 620 · memory 543 · conversation-closure 527 · voice-pack-import 497 · voice-core 470 · token-budget 465 · bili 426 · memory-select 305 · voice 304 · diary 303 · model-prices 291 · fish-guard 287 · pet 276
- 20 个测试；**`package.json` 的 `test` 只跑了 13 个**（漏 model-sync×3、bili-interact、session-rollover-archive、memory-revamp、memory-review）
- 无 `.git`；6 个 `*.bak-*`、`scripts/_tmp_latest_qq_events.mjs`、`restart.log`、docs 29 篇（大量一次性计划）
- 设置：`SETTINGS_FIELDS` **349** 条，`advanced` 226 / `biliConfig` 78 / `qq` 15 / `modules` 8 / `budget` 8 / `voice` 6 / diary 3 / knowledge 2 / 其它 4
- 会话目录 748 个（purpose 338 / qq-agents 120 / bili-agents 82 …）

### 1.2 导入图（实测）

- fan-in 最高只有 5（dsh adapter、paths、snowluma、config、prompt-blocks…）→ 模块之间耦合其实不高，**是「大文件内部」复杂，不是「互相纠缠」**
- 从未被 import 的文件（死代码候选）：
  - `lib/advanced/conversation-closure.js` 527 行（0 引用）
  - `lib/advanced/voice-core.js` 470 行（0 引用）
  - `lib/modules/factory.js` 17 行（0 引用）
  - `lib/advanced/token-budget.js` 465 行（只有 importer/migration/settings 提到）
  - `lib/importer.js` 180、`lib/migration.js` 192（只被 scripts/tests 用）
- lib 里 **173 处同步 fs/child 调用**（readFileSync / existsSync / writeFileSync / execFileSync…）

### 1.3 启动耗时（实测，18:36:20 启动）

| 段 | 耗时 |
|---|---:|
| qq init | **35,314 ms**（其中 `snow.start` 2,808ms → 其余 ~32.5s） |
| bili init | **26,103 ms**（`load` 2ms → **`tools` 26,097ms** → share/dynamics ~5ms） |
| painter | 2,993 ms |
| knowledge | 1,734 ms |
| memory | 1,366 ms |
| voice | 507 ms |
| pet | 158 ms |
| diary | 2 ms |
| **core.start 合计** | **~53s** |

18:16 / 18:22 两次：qq 35.5s→25.5s、bili 5.3s→22.6s（波动大，但都是这两个）

### 1.4 根因

| # | 根因 | 证据 |
|---|---|---|
| R1 | `core.start()` **串行 await** 8 个模块 init（`for (const entry of registered) await initializeModule(entry)`） | core.js:179 |
| R2 | **`ctx.tools.register` 每个 ~0.6–0.9s**，QQ 41 个 + bili 30 个 + 其它 ≈ 84 个 → ~59s | 18:36 日志：bili `tools` 26.1s；qq 扣掉 snow 2.8s 仍 32.5s |
| R3 | init 里同步 I/O / 大 JSON：memory-card.json 2.4MB、memory 每次 normalize 1390 条；173 处 sync fs | 代码 + 文件大小 |
| R4 | 大文件单职责混杂：memory-card 2531 行里 store/decay/ingest/links/渲染全在一起；qq 2215 行里 41 个工具定义 + 消息投递 + prompt 拼装 | 文件行数 |
| R5 | 死代码/遗留：见 1.2；死设置（`sharing` 代码还在）；3 个只写不读的 prompt 文件（bili/pet/qq-groups） | 分析 + 上轮记忆整改记录 |
| R6 | 测试覆盖不全（13/20），无快照基线 → 不敢动 | package.json |
| R7 | 无版本控制 → 回滚靠手工备份 | 无 .git |

---

## 2. 成熟软件怎么做（借鉴）

| 做法 | 来源/例子 | 我们对应 |
|---|---|---|
| **懒激活**：扩展声明 activationEvents，用到才激活 | VS Code（[activation events](https://code.visualstudio.com/api/references/activation-events)） | 工具按 preset / 首次使用注册，而不是 init 时全注册 |
| **插件不跑主线程**：extension host 独立进程 | VS Code extension host | 注册/初始化挪到后台或子进程 |
| **窗口先出**：shell 秒开，内容后填 | Chrome、VS Code、Discord | 不让 core.start 等 59s 的 tools.register |
| **工具设计要少而清楚**：按评测决定该有哪些工具、命名空间、token 效率 | Anthropic《[Writing effective tools for agents](https://www.anthropic.com/research/writing-tools-for-agents)》 | 用真实调用数据决定合并/删除哪些工具 |
| **工具按需发现**：Tool Search Tool | Anthropic Tool Search Tool | 长尾工具不要常驻 prompt |
| **toolset 分组** | GitHub MCP server toolsets | QQ/B站工具按会话暴露（已有 qq-tool-restrict 的雏形） |
| **批量提交 + 去抖**：注册表一次 commit，别每次全量重算 | 通用（浏览器扩展注册、命令面板） | 查 tools.register 每次触发什么；能批量就批量 |
| **缓存/预热** | JetBrains 索引缓存、VS Code manifest 缓存 | 工具定义/记忆卡快照缓存 |
| **启动性能预算 + 埋点** | Electron 性能指南 | 已有 `[module:x] init Nms`，继续量 |

---

## 3. 分阶段优化方案

### P0 · 安全网（~0.5 天）

1. `git init` + 初始 commit（或 zip 快照 `surfcore-unified-backup-20261227`）
2. `tests/run-all.mjs`：跑全部 20 个测试并汇总；`package.json` 的 `test` 改成它
3. 基线记录：
   - 当前启动耗时（已有 `[module:*] init Nms`）
   - `memory-card.json` / settings 字段数 / `SETTINGS_FIELDS.length=349` 的 checksum
   - `buildQQPrompt` 的文本快照（golden 文件）
4. 验收：20/20 通过；快照 diff 为空

### P1 · 启动止血（最高优先，~0.5–1 天）★

**目标：托盘→窗口 ≤ 10s；工具在后台补齐**

1. **延迟注册（先做，最小改动）**
   - qq.js：`const toolDisposers = registerNativeTools(core)` 从 init 拿掉，`core.start()` 之后再做
   - bili.js：`registerBiliTools(core)` 同理
   - 用 `core/started` 事件或 setTimeout(0) 触发；分批（每 tick 注册几个，`setImmediate`/`setTimeout(0)` 让出事件循环）
   - 未注册完之前：`drainInbox/flushOutbox` 加守卫（或加 `toolsReady` 标志），避免会话没工具就跑
   - 验收：core.start < 5s；窗口早出；工具在 ~60s 内全部可用；消息不丢
2. **确认 tools.register 为什么慢**（只查一次，不要陷进去）
   - 给单个 register 打点（前后 `Date.now()`）
   - 看是否与 748 个 session / agent 数相关（若是 → 每次注册全量重算）
   - 若 DSH 有批量接口就用批量；没有就走「少注册 + 延迟」
3. 备选：按 preset 懒注册（QQ 会话只注册 QQ 工具，B站只注册 B站）

### P2 · 工具面瘦身（~1–2 天）

1. **先拿数据**：从 session 记录统计每个工具的调用次数/失败率 → 按「高频保留、低频合并」决策（不要凭空猜）
2. 选择性合并（**不是全量 action 化**）：
   - B站 30 → 3–4 个：`bili_read`（info/subtitles/watch_video/debrief/search/watch_history/comment_digest/likes/feed/gamefeed/prefs/score/quota/session/deps/selftest/cache）、`bili_act`（comment/dynamic/share_dynamic/daily/fav/dm/danmaku/attack/diary/night）、保留 wait 类
   - QQ 低频组：`qq_read`（get_* 11 个）、`qq_sticker`（6 个）、`qq_memory`（4 个）、`qq_control`（social_state/set_wake_config/wait_for_messages/mark_read/close_conversation/report_feedback/get_prompt/get_self_image）
   - **保留原名**：`qq_send_message`、`qq_paint`、`qq_send_voice`、`doubao_ask`、`memory_search`/`memory_get`
3. 联动改动：`qq-tool-restrict.js` ALLOWED、profile `allowedPluginTools`、prompt 里提到的工具名、test-core 断言、cordis.patch.yml 的 bili 预设
4. 验收：工具行为测试全过；QQ 会话实测能调；工具数从 84 → ~20

### P3 · 启动架构（~0.5 天）

- `core.start()` 的串行 await → 可并行的模块并行（先量依赖：memory 依赖 qq? diary?）——**只在 P1 之后做**
- init 里重活（sync 读 2.4MB memory-card、normalize 1390 条）挪出 init 或改懒加载
- 模块 init 预算告警（>5s 打日志）

### P4 · 代码结构整理（~1–2 天，P1 之后）

- `memory-card.js` 2531 → `memory-card-store.js`（normalize/load/save/render）、`memory-card-decay.js`、`memory-card-ingest.js`、`memory-card-links.js`；`memory-card.js` 只留编排
- `qq.js` 2215 → `qq-tools.js`（registerNativeTools，最大块）、`qq-delivery.js`（drainInbox/flushOutbox/pending）、`qq-context.js`（prompt/session）、`qq.js` 只做接线
- `api.js` 970 → `lib/api/` 按域拆（memory / settings / qq / bili / diagnostics）
- `purpose-engine.js` 2486 → state / prompt / tick（最后做，不急）
- 删死代码：conversation-closure 527、voice-core 470、factory 17、token-budget（先确认 legacy 用途）
- docs 一次性计划 → `docs/archive/`；删 .bak / tmp / restart.log

### P5 · 设置与数据卫生（~0.5 天）

- 349 字段：全部有被提到（无死字段），但 226 在 advanced 里太挤 → 按模块分分组；`settings-schema.js` 由默认值生成（已有 `scripts/build-settings-schema.mjs`）
- 数据文件（memory-card / highlights / index / people）加 `version` + 读入校验
- 补测试：`buildQQPrompt` 快照、API fake-core 路由、坏数据文件

---

## 4. 优先级与预期

| 阶段 | 解决什么 | 预期收益 | 风险 |
|---|---|---|---|
| P0 | 没安全网 | 后面敢改 | 无 |
| **P1** | **窗口 2–3 分钟** | **core.start 53s → <5s** | 低（可回退） |
| P2 | 工具 84 个、prompt 太肥 | 注册量 −70%，每轮 token 少 | 中（prompt/测试要同步改） |
| P3 | 启动串行 | 再省几秒 | 中 |
| P4 | 大文件/死代码 | 可维护性 | 低（机械搬移） |
| P5 | 设置/数据 | 可维护性 | 低 |

## 5. 不做 / 红线

- 不推倒重写（踩坑都在代码里：豆包工具调用、tool-restrict、prompt 注入顺序…）
- 不把 84 个工具全合成 1 个 action 大工具（Anthropic 指南也反对过度合并）
- 不在「整理」的 commit 里改行为（要改单独 commit）
- 每阶段独立可停；每步之后 20 测试全过 + prompt 快照 diff 为空

## 6. 立即下一步（建议）

1. P0 安全网（git init、run-all、基线）
2. P1-1 延迟注册（qq + bili 的 tools.register 挪出 init，`core/started` 后分批注册）
3. 重启看窗口时间 → 成了就继续 P2 工具瘦身

---

## 7. 运行时流畅性（Runtime responsiveness）——和启动一样重要

> 启动快只是第一印象；跑起来之后「卡一下」更影响体感。以下是实测到的运行时开销点。

### 7.1 已经量过的

- API 响应（当前）：`/api/overview` 34ms（20KB）、`/api/memory` 10ms、`/api/vector-memory` 4ms、`/api/settings/schema` 4ms（78KB）→ 目前不算慢，先不动
- `selectLayers` 13ms / 次（1390 条记录）
- `maintainMemoryCard` **0.4–1.3s / 次，每 10 分钟同步跑**（buildMemoryLinks 250ms + JSON.stringify 2.4MB + 渲染 250KB markdown + 写盘 54ms）
- state.db 只有 7 个索引（messages/outbox 有 state 索引，kv 等主键索引）

### 7.2 运行时风险点

| # | 风险 | 证据 | 措施 |
|---|---|---|---|
| R8 | **每 10 分钟 0.4–1.3s 主线程阻塞**（memory:card / vector 维护），期间 QQ 消息、UI、定时器全部卡住 | 18:16/18:22/18:36 日志的 initial maintain 464/530/1283ms | 拆小步 + `setImmediate` 让出；links 增量/缓存；写盘只写变化的文件；重活挪 worker_threads 或空闲时跑 |
| R9 | **消息热路径**：每条 QQ 消息 drainInbox → buildQQPrompt（读 memory prompt 文件、拼 sections）→ LLM | 每消息走一次 buildQQPrompt；readFileSync 多处 | 量 p50/p95；prompt 块按 mtime/版本缓存；每消息不重读大文件 |
| R10 | **高频定时器**：qq 1.5s drain/flush（SQLite 查询）、voice 30s probe（fetch）、bili 3×60s、diary 30s、qq purpose/proactive 60s | 定时器清单实测 | 空转退避（没待办就降频）；tick 合并；给 tick 计时，>50ms 报警 |
| R11 | SQLite 查询 | 7 个索引；listDueInbox/listDueOutbox 等查询 | 量查询耗时；缺索引补索引（如 next_at/state 组合） |
| R12 | **内存/GC**：memory-card.json 2.4MB（1390 条含 links）、vector 349 条、748 个 session | 文件大小 | 不重复持有大对象；缓存用 mtime 失效；控制 links/数组上限 |
| R13 | UI 轮询：overview 34ms/20KB、schema 78KB | 实测 | 有轮询就加缓存/ETag；暂不优先 |
| R14 | **每轮 prompt 太大**（84 个工具 + 记忆）→ 首 token 慢 | 工具面 84 | 跟 P2 一起做（瘦身） |

### 7.3 要加的运行时观测（先有数再优化）

1. **事件循环 lag 监控**：每 5s 用 `setTimeout(0)` 量一次延迟，>100ms 记日志（`[perf] loop lag Nms`）
2. **长任务埋点**：maintainCard / buildMemoryLinks / saveMemoryCardOutputs / buildQQPrompt / drainInbox / flushOutbox 各自耗时，记最近 N 次 p50/p95
3. **定时器 tick 计时**：每个 background.every 回调包一层计时
4. 统计：每次 QQ 消息从入站到 prompt 构建完成耗时；每轮 token 数

### 7.4 验收指标（运行时）

- 事件循环 lag p99 < 100ms（正常聊天时）
- 单次同步阻塞 < 100ms（maintainCard 分片后）
- 每消息 prompt 构建 p95 < 50ms
- 任一 timer tick < 50ms
- 内存（node RSS）稳定，无持续上涨

### 7.5 建议顺序（和前面合并）

P0 安全网 → **P1 启动止血（延迟注册）** → **P1.5 运行时观测 + maintainCard 拆小** → P2 工具瘦身 → P3 启动架构 → P4 结构整理 → P5 设置卫生

> 运行时优化和 P1 可以并行：P1 让窗口快出来，P1.5 让跑起来不卡。
