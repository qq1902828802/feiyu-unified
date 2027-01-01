# QQ 对话模式：模型自决（model）+ 可切换模式（2026-12-31）

> **已作废**：合并进单模式方案 `docs/PLAN-20261231-qq-conversation-redesign.md`（本文件保留作参考）。

> 状态：**已合并**到 `docs/PLAN-20261231-qq-conversation-modes.md`（本文件保留作 model 模式的详细参考）。
> 目标：新增「模型自决」对话模式（把"听多久、回不回、要不要结束"交给模型），并做成**可切换**，原来的 classic 模式保留为默认。

## 一、模式开关

配置：`advanced.socialV2.conversation.mode`（设置页：QQ → 对话模式）

| 值 | 含义 | 状态 |
|---|---|---|
| `classic` | **现在这套**：逐条消息闸门 + `qq_wait_for_messages` / `qq_set_wake_config` + 直呼唤醒切 active（10 分钟兜底）+ wait 满足自动切回 diving | 默认；**不动** |
| `window` | 活跃窗口：直呼唤醒 → 5 分钟窗口（不续期）→ 批量检测（8–30 秒）+ mustReply → 模型判断（`qq_mark_read`） | 按 `PLAN-20261231-qq-active-window.md` 实现 |
| `model` | **模型自决**：直呼必达；模型用 `qq_listen(durationMs)` 自己决定听多久；监听期内批量投递、模型判断回不回 | 本文 |

- 默认值 `classic`（保持现状，随时切回）；切换读 config，即时生效。
- 工具可见性按模式走（`qq-tool-restrict` / 工具 execute 内校验）：
  - `classic`：`qq_wait_for_messages`、`qq_set_wake_config` 可用；
  - `window`：`qq_wait_for_messages`、`qq_set_wake_config` 不暴露；
  - `model`：`qq_wait_for_messages`、`qq_set_wake_config` 不暴露；新增 `qq_listen`。

## 二、共享底座（三种模式共用，不动）

- 消息入 inbox、直呼必达（@ / 叫名字 / 拍一拍 / 关键词 / 引用回复它）；
- tokenGuard（每日次数 240、每日费用 45 元、36 秒最小间隔、出站条数）、收尾冷却、rollover；
- `qq_mark_read`、`qq_close_conversation`、`qq_send_message` / `qq_reply_and_finish` / `qq_send_voice` / `qq_sticker` / `qq_paint` / `qq_control(qq_sing…)` 等已有回复工具；
- 工具白名单（`qq-tool-restrict.js`）按模式过滤。

## 三、classic（保留现状）

完全不动：逐条闸门（@/名字/拍/关键词/提问/15% 概率）→ 唤醒 → 模型回复；直呼唤醒 → active（activeUntil 10 分钟兜底）；`qq_wait_for_messages` 满足（≥5 分钟无新消息）自动切回 diving；`qq_set_wake_config` 可用。`wait.*` / `wake.preSleepWait*` 等配置字段保留。

## 四、model（模型自决，新）

### 工具

| 工具 | 说明 |
|---|---|
| `qq_control` method `qq_listen` | 新增：`{ durationMs }`。`durationMs>0` → `listenUntil = now + durationMs`（单次上限 30 分钟，0 = 停止监听）。放进 qq_control 的 method（不新增顶层工具） |
| `qq_mark_read` | 已有：这批不接话（**保持**当前监听状态） |
| `qq_close_conversation` | 已有：结束对话（清 `listenUntil`，写冷却） |
| `qq_send_message` / `qq_reply_and_finish` / `qq_send_voice` / `qq_sticker` / `qq_control(qq_sing…)` | 已有：怎么回 |

### 状态（advState，存 state.db）

- `listenUntil`：监听截止时间（模型设的；0 = 不在监听）
- `lastListenCheckAt`：上次批量投递时间（批量游标）
- `lastAiReplyAt`：上次发言时间
- `wakeTimes`：预算（照旧）

### 流程

1. **不在监听（`now >= listenUntil`）**
   - 直呼类（@/名字/拍/关键词/引用）→ 立即投递，提示「有人叫你，请回复；想继续听群里的后续可以调 `qq_control(method=qq_listen, durationMs=…)`」；
   - 非直呼：按默认（提问 / 15% 概率唤醒，照旧；其余不醒）。
2. **监听期（`now < listenUntil`）**
   - 非直呼群消息**不逐条唤醒**，进 inbox 等批量；
   - 每 3–5 秒 tick 检查：有 pending 消息且距上次投递 ≥ `listenBatchMs`（默认 6000，可配 3000–30000）→ 攒一批 → 投一条 prompt：
     > 【监听期群消息】没人点名你：…（@/名字 的消息会标出）
     > 判断是不是在对你说话：是就正常回；不是就 `qq_mark_read`。想继续听就再 `qq_listen(durationMs=…)`；不想听就 `qq_listen(durationMs=0)`。
   - 投递后 `lastListenCheckAt = now`；这批消息标 done。
   - 监听期内的直呼消息仍然**立即**投递（不攒批）。
3. **到期**：`listenUntil` 过了自动回默认（不续期，除非模型再调 `qq_listen`）。
4. **`qq_close_conversation`**：清 `listenUntil`，写收尾冷却（照旧）。

### 提示词（model 模式）

- 去掉 wait 相关文案（【安静收尾】的"继续调用 qq_wait_for_messages 等待…"、wait 的【潜水 / 唤醒建议】）；
- 直呼唤醒时追加："你可以直接回复；想继续听群里的后续就调 `qq_control(method=qq_listen, durationMs=…)`（最多 30 分钟）；不想继续听就 `qq_listen(durationMs=0)`。"
- 监听期批量投递用上面的【监听期群消息】提示。

### 成本与上限

- tokenGuard 照旧（240 次/天、45 元/天、36 秒最小间隔、出站条数；直呼绕过）；
- `qq_listen` 单次上限 30 分钟；`listenBatchMs` 默认 6 秒（可调 3–30 秒）；监听期批量投递也计入唤醒次数/费用；
- 可选上限 `maxListenBatchesPerHour`（默认 60）防刷；
- 预算撞上限时按现有 tokenGuard 行为（retryable 排队）。

## 五、改动落点

| 文件 | 改动 |
|---|---|
| `lib/advanced/qq-gate.js` | gate 按 `conversation.mode` 分支（classic 原样 / window 按那份计划 / model：直呼必达 + `listenUntil` 判定） |
| `lib/modules/qq.js` | model 模式的监听 tick + 批量投递（window 模式共用批量函数）；`qq_listen` 状态写入；`qq_social_state` 返回 `mode` / `listenUntil` |
| `lib/modules/qq-tools.js` | 新增 `qq_control` method `qq_listen`；`qq_wait_for_messages` / `qq_set_wake_config` 按模式校验（非 classic 模式报"当前对话模式不支持"）；`qq_mark_read`/`qq_close_conversation` 清/保持监听状态 |
| `lib/prompt-blocks.js` | model 模式提示词（直呼追加 listen 提示；监听期批量提示；去掉 wait 文案）；classic 不变 |
| `lib/settings-schema.js` + `config.json` | 新增 `advanced.socialV2.conversation.mode`（classic/window/model，默认 classic）、`listenBatchMs`、`maxListenMinutes`、`maxListenBatchesPerHour`；设置页加项 |
| `qq-tool-restrict.js` | ALLOWED 按模式过滤（或工具内校验）；顺手删过时条目 `qq_sing` / `qq_sing_status`（已并入 qq_control） |
| 测试 | 三模式 gate 单测；model 模式：`qq_listen` 设置/停止/到期、监听期批量投递、直呼必达、`qq_mark_read` 不清监听、`qq_close_conversation` 清监听、预算计数；工具可见性按模式；eval 契约 |

## 六、分期

1. **底座**：`conversation.mode` 配置 + 设置页 + 工具按模式暴露/校验（classic 行为不变，测试保证）。
2. **model 模式**：`qq_listen` + 监听状态 + 批量投递 + 提示词 + 测试。
3. **window 模式**：按 `PLAN-20261231-qq-active-window.md` 实现（可后做）。
4. eval / 实群观察调参（批量窗口、上限）。

## 七、待拍板

1. 默认模式：`classic`（保持现状）——建议默认 classic；
2. `qq_listen` 放 `qq_control` 的 method 还是独立工具；
3. 监听期批量窗口默认 6 秒、单次 listen 上限 30 分钟、`maxListenBatchesPerHour` 60——是否按这个默认；
4. model 模式下非直呼且不在监听期时，提问 / 15% 概率唤醒是否保留（建议保留，和 classic 一致）。

## 八、备注

- `PLAN-20261231-qq-active-window.md` 里的"删掉 wait/set_wake_config"只适用于 window/model 模式；classic 模式保留这两个工具，因此代码里不物理删除，只按模式隐藏/拒绝调用。
- 模式切换即时生效：读 `core.config.advanced.socialV2.conversation.mode`，不用重启插件。
