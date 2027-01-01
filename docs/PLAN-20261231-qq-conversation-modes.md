# QQ 对话模式总计划：classic / window / model（2026-12-31 合并版）

> **已作废**：用户确认不做多模式切换，改为单模式方案——见 `docs/PLAN-20261231-qq-conversation-redesign.md`（本文件保留作参考）。

> 状态：**计划，代码未动**。本文件合并并取代前两份：
> - `PLAN-20261231-qq-active-window.md`（window 模式 = 参考旧 surfcore 的活跃窗口）
> - `PLAN-20261231-qq-model-decided-mode.md`（model 模式 = 模型自决）
>
> 核心思路：**一套「注意力/监听」引擎 + 三个可切换模式**；安全底线用代码，其余选择尽量交给模型；
> 同时参考成熟做法（分层漏斗、把「该不该回」和「什么时候回」拆开、silent token、per-group activation 等，见文末参考）。

## 一、模式开关

配置：`advanced.socialV2.conversation.mode`（设置页：QQ → 对话模式）

| 值 | 谁决定"听多久/回不回" | 说明 |
|---|---|---|
| `classic` | 现状 | **默认，完全不动**：逐条闸门 + `qq_wait_for_messages` / `qq_set_wake_config` + 直呼切 active（10 分钟兜底）+ wait 满足自动切回 diving |
| `window` | 代码开窗（直呼 → 5 分钟），模型判断回不回 | 旧 surfcore 活跃窗口：窗口不续期、批量检测 + mustReply；`qq_listen` 不可用 |
| `model` | **模型自己**（`qq_listen(durationMs)`） | 直呼必达；模型决定监听多久（上限 30 分钟）；监听期批量投递、模型判断回不回 |

- 默认 `classic`（保持现状，随时切回）；切换读 config，即时生效。
- 可选：`advanced.socialV2.conversation.perKey`（`{ "group:100000002": "model" }`）按群覆盖全局模式（参考 OpenClaw 的 per-group `/activation`）。
- 工具可见性按模式（`qq-tool-restrict` 或工具 execute 内校验）：
  - `classic`：`qq_wait_for_messages`、`qq_set_wake_config` 可用；
  - `window`：两者不暴露，`qq_listen` 不暴露；
  - `model`：两者不暴露，`qq_listen` 可用（`qq_control` 的 method）。

## 二、共享底座（三模式共用，不动）

- 消息入 inbox；直呼必达：@ / 叫名字 / 拍一拍 / 关键词（`wake.recommendedKeywords`）/ 引用回复它 / 私聊；
- tokenGuard：每日 240 次、每日 45 元、36 秒最小间隔（直呼绕过）、每轮出站条数；收尾冷却；rollover；
- 回复工具：`qq_send_message`、`qq_reply_and_finish`、`qq_send_voice`、`qq_sticker`、`qq_paint`、`qq_control(qq_sing…)` 等；
- `qq_mark_read`（这批不回）、`qq_close_conversation`（结束对话，写冷却）。

## 三、共享「注意力/监听」引擎（window 与 model 共用）

### 状态（advState，存 state.db）

- `listenUntil`：监听截止时间（0 = 不在监听）
- `lastListenBatchAt`：上次批量投递时间（批量游标）
- `lastAiReplyAt`：上次发言时间
- `wakeTimes`：预算（照旧）

### 闸门（evaluateWakeGate）

1. **直呼类**（@/名字/拍/关键词/引用/私聊）→ 立即唤醒、立即投递（must reply 提示）；**永远必达**（对应 Teams 默认只投 @；我们不漏直呼）。
2. 非直呼：
   - `now < listenUntil`（监听期）→ **不立即唤醒**，消息留在 inbox 等批量（`reason: 'listening'`，retryable，nextAt = 下一批时间）；
   - 否则走默认规则：提问（`recommendedQuestion`）、15% 概率（`recommendedProbability`）→ 唤醒（**不开窗**）；其余不醒。
3. 到期（`now >= listenUntil`）自动回默认（不续期，除非模型再 `qq_listen` 或 window 模式下一次直呼）。

### 批量投递（tick 每 3–5 秒）

- 监听期会话有 pending（state=received）消息，且 `now - lastListenBatchAt >= listenBatchMs`（默认 6000，可配 3000–30000）→ 攒一批：
  - **mustReply 检查（代码，零 token）**：批内任一消息是 @/名字/关键词/引用回复它/直接针对它的提问（旧 `isDirectedAtAi` 正则：你…吗 / 你是…还是 / 回我 / 人呢…）→ 投「【新消息】… 请回复消息」（不给沉默出口）；
  - 否则 → 投「【新消息】… 请根据情况决定是否回复；不想接话就调用 `qq_mark_read` 结束本轮，否则正常回复」（**模型判断**；不做代码侧随机沉默——用户拍板）；
  - 投递后 `lastListenBatchAt = now`，这批消息标 done。
- 监听期内直呼消息仍**立即**投递（不攒批）。
- `qq_mark_read`：本轮不回，**保持**监听；`qq_close_conversation`：清 `listenUntil`（回默认）+ 收尾冷却。
- 批量投递计入 tokenGuard（次数/费用）。

### 两种开窗方式（区别只在"谁设 listenUntil"）

- **window 模式**：直呼类唤醒成功 → `listenUntil = now + listenWindowMs`（默认 300000，**不续期**：已在窗口内不重置）；窗口内走上面批量引擎；模型不能用 `qq_listen`。
- **model 模式**：直呼类唤醒只投递，不开窗；模型自己调 `qq_control(method=qq_listen, durationMs)`：
  - `durationMs > 0` → `listenUntil = now + min(durationMs, maxListenMinutes*60000)`（默认上限 30 分钟；可续可改）；
  - `durationMs = 0` → 停止监听（`listenUntil = 0`）。
  - 直呼唤醒的提示里加一句："你可以直接回复；想继续听群里的后续就调 `qq_control(method=qq_listen, durationMs=…)`；不想听就 `qq_listen(durationMs=0)`。"

## 四、提示词

- **classic**：完全不动（保留现有【安静收尾】/【潜水 / 唤醒建议】/【活跃期】文案）。
- **window / model**：
  - 去掉 wait 相关文案（"继续调用 qq_wait_for_messages 等待…"、wait 版【潜水 / 唤醒建议】）；
  - 【安静收尾】："不想接话/不感兴趣就调用 `qq_mark_read` 结束本轮；结束这段对话用 `qq_close_conversation`；不要在 final 写「（潜水）」之类内心戏，也不要用零宽空格/空白占位——final 的纯文本会被兜底当作 QQ 消息发出。"
  - 监听期批量投递：`buildQQPrompt(..., { listening: true })` 注入【监听窗口】段（"现在处于监听期，不一定所有消息都要接；不感兴趣/不相关/没话接时调用 qq_mark_read 结束本轮即可，别刷屏。"）+ 【新消息】批次文本；
  - window 模式【活跃期】说明：被直呼后本群进入 5 分钟监听期（不续期），回完话等批量/`qq_mark_read` 即可；
  - model 模式【监听】说明：`qq_listen` 用法与上限；不调用就只按默认规则被叫醒。

## 五、成熟经验与取舍（参考）

| 成熟做法 | 我们怎么用 |
|---|---|
| **分层漏斗**（先硬规则 → 本地零 token 打分 → 灰区小模型 → 主模型；"该不该回"和"什么时候回"拆开）[CSDN] | 硬规则（直呼必达）+ 批量调度（什么时候投）在代码；**回不回/回什么**交模型；不做代码侧随机沉默（用户拍板）；若日后成本高，再加"本地打分/灰区判官"作为可选层（Phase 3） |
| **OpenClaw 群聊**：`mention`（默认）或 `always` 激活；`always` 每条都醒，但由模型决定，不回就回 `NO_REPLY`；per-group `/activation` [openclaw docs] | 我们的"监听期"≈`always`+静默令牌；`qq_mark_read`≈`NO_REPLY`；`conversation.perKey`≈ per-group `/activation` |
| **participation-gate**（`requireMention:false` 时先判断"这轮是不是真找它"再跑主 agent）[npm] | 我们暂不预判（窗口内直接交模型）；预算紧时再考虑加前置门 |
| **When Should AI Chime In?（PITCH）**：相关的话也要看时机，时机不对会打扰 [arXiv] | 批量窗口 + `listenBatchMs` 控制时机；不逐条即时打断 |
| **Knowing When to Speak**（每个 agent 自己决定要不要行动）[NeurIPS 2026] | model 模式：模型自己 `qq_listen` 决定听多久、自己决定回不回 |
| **Who Spoke Next Is Not Who Should Have**：零样本模型判断"该谁说话"很差，需要训练/规则 [Zenodo] | 直呼必达用硬规则；模型判断只用于"监听期普通消息"；用 eval 验证，不盲信 |
| **When and What to Speak**：willingness 分数 + 介入风格分类 [IEEE VRW 2026] | 以后可给"监听期普通消息"加一个低成本的"想不想接"评分（Phase 3 可选） |
| **AG2 GroupChat**：GroupChatManager 选下一个说话者（auto = LLM 选） | 对应"回不回由模型判断"，不写死 mustReply 正则（直呼除外） |
| **Microsoft Teams**：默认只投 @ 提及 | 我们比它多一层"监听期"，直呼仍然必达 |
| **stella Arbiter**：@ 必回；agent 自己发的消息不再触发 agent | 自己发的消息不唤醒（已有）；@ 必回（已有） |
| **Generative Agents**：感知→检索→决定 react | 已有向量记忆检索；"是否 react"交给模型判断 |
| **Letta sleep-time compute**（空闲时整理记忆） | 暂不引入（QQ 对话用不到） |

## 六、成本与上限

- tokenGuard 照旧（240 次/天、45 元/天、36 秒最小间隔、出站条数；直呼绕过）；
- 监听期批量投递也计入次数/费用；
- `listenBatchMs` 默认 6000（可调 3000–30000）；window `listenWindowMs` 默认 300000；model `maxListenMinutes` 默认 30；`maxListenBatchesPerHour` 默认 60（0=不限）；
- 撞上限时按现有 tokenGuard 行为（retryable 排队，不丢消息）。

## 七、配置 / 设置页新增

| 字段 | 默认 | 说明 |
|---|---|---|
| `advanced.socialV2.conversation.mode` | `classic` | classic / window / model |
| `advanced.socialV2.conversation.listenBatchMs` | 6000 | 监听期批量投递间隔（3000–30000） |
| `advanced.socialV2.conversation.listenWindowMs` | 300000 | window 模式窗口时长（0=关闭 window 模式） |
| `advanced.socialV2.conversation.maxListenMinutes` | 30 | model 模式单次 `qq_listen` 上限 |
| `advanced.socialV2.conversation.maxListenBatchesPerHour` | 60 | 监听期每小时最多批量投递次数（0=不限） |
| `advanced.socialV2.conversation.perKey` | `{}` | 按会话覆盖模式（如 `{"group:100000002":"model"}`；仅 config，设置页可选） |

`wait.*`、`wake.preSleepWait*`、`wake.defaultMode/sleepMinMs/...` 等字段：**保留**（classic 模式仍用），window/model 模式不使用。

## 八、改动落点

| 文件 | 改动 |
|---|---|
| `lib/advanced/qq-gate.js` | 按 `conversation.mode` 分支：classic 原样；window/model 用共享引擎（直呼必达、`listenUntil` 判定、批量排队） |
| `lib/modules/qq.js` | 监听 tick（3–5 秒）+ 批量投递（window/model 共用）；window 模式直呼后开窗；model 模式不自动开窗 |
| `lib/modules/qq-tools.js` | `qq_control` 新增 method `qq_listen`（仅 model）；`qq_wait_for_messages` / `qq_set_wake_config` 按模式校验（非 classic 报"当前对话模式不支持"）；`qq_social_state` 返回 `mode`/`listenUntil`/`lastListenBatchAt` |
| `lib/prompt-blocks.js` | window/model 的【安静收尾】、监听期【监听窗口】、直呼追加 listen 提示（classic 不动） |
| `lib/settings-schema.js` + `config.json` | 新增第七节字段 + 设置页项 |
| `qq-tool-restrict.js` | 工具可见性按模式（或工具内校验）；顺手删过时条目 `qq_sing` / `qq_sing_status`（已并入 qq_control） |
| 测试 | classic 行为回归；window：开窗/不续期/批量/mustReply/`qq_mark_read` 不清窗口/`qq_close_conversation` 清窗口/到期；model：`qq_listen` 设置/续/停止/上限/到期、直呼必达、监听期批量、预算；工具可见性按模式；eval 契约 |

## 九、分期

1. **底座**：`conversation.mode` + 设置页 + 工具按模式暴露/校验（classic 行为不变，测试保证）。
2. **共享引擎 + window 模式**：监听状态、批量 tick、mustReply、提示词、测试（旧 surfcore 活跃窗口落地）。
3. **model 模式**：`qq_listen` + 直呼提示 + 测试。
4. （可选 Phase 3）成本/时机增强：本地零 token 打分/灰区判官、ambient 摘要（每 N 分钟给最近几句让模型决定要不要接话）、willingness 评分——默认关闭，看实群效果再开。
5. eval / 实群观察调参。

## 十、待拍板（可后定，先按建议默认实现）

1. 默认模式 `classic`（保持现状）——建议默认 classic；
2. `qq_listen` 放 `qq_control` method（建议，不新增顶层工具）；
3. 默认值按第七节（批量 6 秒 / 窗口 5 分钟 / listen 上限 30 分钟 / 每小时 60 批）；
4. model 模式下不在监听期时，提问 / 15% 概率唤醒保留（建议保留，和 classic 一致）。

## 参考

- OpenClaw group messages（mention/always + NO_REPLY + per-group activation）：https://raw.githubusercontent.com/openclaw/docs/0a5f322c3a0a0658cbd09191ee5ba61faf0f8925/docs/channels/group-messages.md
- @velanir/openclaw-participation-gate：https://www.npmjs.com/package/@velanir/openclaw-participation-gate
- When Should AI Chime In? (PITCH)：https://export.arxiv.org/pdf/2610.25896
- Knowing When to Speak (NeurIPS 2026)：https://neurips.cc/virtual/2026/loc/paris/176295
- Who Spoke Next Is Not Who Should Have：https://zenodo.org/records/23396947
- When and What to Speak (IEEE VRW 2026)：https://store.computer.org/csdl/proceedings-article/vrw/2026/052900b116/2gdqcWXYflu
- 群聊机器人"该不该回/什么时候回"分层方案（CSDN）：https://blog.csdn.net/2403_87753769/article/details/170150303
- AG2/AG2 GroupChat：http://classic.docs.ag2.ai/latest/docs/user-guide/advanced-concepts/groupchat/groupchat/
- Generative Agents (Zenodo prereview)：https://zenodo.org/records/17993733
- Letta agent loop / sleep-time compute：https://www.letta.com/blog/letta-v1-agent/ ，https://www.letta.com/blog/sleep-time-compute/
- Microsoft Teams channel/group conversations（默认只投 @）：https://learn.microsoft.com/en-us/microsoftteams/platform/bots/how-to/conversations/channel-and-group-conversations
- stella channel Arbiter：https://pkg.go.dev/github.com/CherryHQ/stella@v0.45.0/internal/channel
