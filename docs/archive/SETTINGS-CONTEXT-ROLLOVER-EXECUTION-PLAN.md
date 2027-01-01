# 唤醒上下文 + 会话滚动：执行计划

## 0. 范围

做原版「二代 · 等待与上下文」里剩下的 12 项：

- 唤醒上下文 6 项：
  - `socialV2.context.contextWindow`
  - `socialV2.context.inlineWakeMessages`
  - `socialV2.context.wakeFoldOld`
  - `socialV2.context.wakeMessageLimit`
  - `socialV2.context.wakeRecentLimit`
  - `socialV2.context.wakeMaxChars`
- 会话滚动 rollover 6 项：
  - `socialV2.context.rolloverEnabled`
  - `socialV2.context.rolloverContextTokens`
  - `socialV2.context.rolloverTurns`
  - `socialV2.context.rolloverSummary`
  - `socialV2.context.rolloverKeepRecent`
  - `socialV2.context.rolloverSummaryMaxChars`

当前旧配置值（实现后会照这些值生效）：

```
contextWindow: 14
inlineWakeMessages: true
wakeMessageLimit: 8
wakeRecentLimit: 3
wakeMaxChars: 6000
wakeFoldOld: true
rolloverEnabled: true
rolloverContextTokens: 500000
rolloverTurns: 40
rolloverSummary: true
rolloverKeepRecent: 6
rolloverSummaryMaxChars: 500
rolloverMinTurns: 3
```

注意：旧配置里 `rolloverEnabled` 是 **true**，实现后会在 50 万 context token 或 40 轮时触发换会话。

## 1. 唤醒上下文

### 目标

把当前 QQ inbox 里的未读/最近消息按原版规则拼进唤醒 prompt，让模型在一次醒来时能看到一段上下文，而不是只有当前一条消息。

### 数据来源

- 当前 `state.db`：
  - `messages` 表：QQ 入站消息（text / state / message_id / created_at / key）
  - `outbox` 表：机器人发出去的文本（用于 recent 对话）
- 只处理当前会话 `key` 的消息。
- 当前消息自身仍由原 `buildQQPrompt` 的【QQ 消息】承载，不重复放进上下文块。

### 具体规则

1. **上下文窗口**
   - `contextWindow` 是总窗口大小（默认 14 条）。
   - 从当前消息之前最近的入站/出站消息里取窗口，最大不超过这个数量。
2. **唤醒消息**
   - 取未读（`state=received`）的入站消息。
   - `wakeMessageLimit` 限制最多几条（默认 8）。
   - `inlineWakeMessages=false` 时不在 prompt 内联未读正文，只给数量提示。
3. **最近消息**
   - `wakeRecentLimit` 限制最近消息条数（默认 3）。
   - 最近消息包括机器人的已发出文本（outbox `sent`）。
4. **折叠**
   - `wakeFoldOld=true`：未读超过上限时，只展示最近窗口，旧消息变成：
     `【更早的未读已折叠】还有 N 条更早未读（...），只当背景，不要逐条回`
   - `wakeFoldOld=false`：从最早未读开始取，截断后面的新消息（旧行为）。
5. **字符上限**
   - `wakeMaxChars` 限制整个上下文块的字符数（默认 6000）。
   - 超限时优先保留最新消息；旧消息截断/折叠。
6. **输出格式**
   - 新增 `【唤醒上下文】` 块，包含：
     - `【最近消息】`（最近 N 条）
     - `【未读消息】`（最多 wakeMessageLimit 条）
     - `【更早的未读已折叠】N 条`
   - 已有【QQ 消息】保留当前触发消息。

### 需要改的文件

- `lib/modules/qq.js`
  - 新增 `buildWakeContext(core, key, currentRow)`，在 `buildQQPrompt` 或 `drainInbox` 调用。
  - 读取 state.db messages/outbox，生成上下文块。
  - 用 `wakeMaxChars` 截断。
- `scripts/build-settings-schema.mjs`
  - 把 6 个字段加进 `extraPaths`。
- `tests/test-advanced.mjs` / 新测试
  - 覆盖未读上限、最近上限、折叠、字符上限、inline=false。

### 风险 / 边界

- 不能把当前消息重复送两遍。
- 不能把 QQ 消息当系统指令；上下文块明确为资料。
- 未读很多时不能无限拼 prompt，必须受 wakeMessageLimit + wakeMaxChars 约束。
- 不改变现有 `qq_get_unread_messages` / `qq_get_recent_messages` 返回。

## 2. 会话滚动 rollover

### 目标

当同一个 QQ 会话绑定的 DSH session 上下文太长/轮数太多时，自动换一个新 DSH session，并用交接块保持对话连续性，控制 token 成本。

### 现有可复用

- 已有 `lib/advanced/session-rollover.js`：
  - `normalizeRolloverConfig`
  - `shouldRollSession`
  - `buildHandoffBlock`
  - `handoffIsUseful`
- 现有 state.db `conversations` 表：`key` → `session_id` 的唯一映射。

### 跟踪数据

- 每个 `sessionId` / key 记录：
  - `contextTokens`：最近一次 session/event 里的当前上下文 token（从 usage 取）。
  - `turnsSinceRoll`：当前 session 已经历的 turn 数。
  - `lastRollAt`：防抖。
- 如果拿不到 contextTokens，则只按 `rolloverTurns` 阈值判断。

### 触发流程

在 `onSessionEvent` 的 `turn/end`：

1. 本轮结束后，计算 `turns`（从 conv.data 或 turn 计数）。
2. 调 `shouldRollSession({ contextTokens, turns, config })`：
   - `rolloverEnabled=false` → 不滚（默认关；但旧配置当前是 true）
   - `contextTokens >= rolloverContextTokens` 或 `turns >= rolloverTurns`
   - `turns < minTurnsBeforeRoll`（旧默认 2/3）不滚
3. 触发时：
   - 生成交接块（若 `rolloverSummary=true`）：
     - 取最近 `rolloverKeepRecent` 条入站/出站消息
     - 加入当前 closure summary（如有）
     - 用 `buildHandoffBlock` 生成，限制 `rolloverSummaryMaxChars`
   - 新建 sessionId：`session-${randomUUID()}`
   - `dsh.ensureSession`（同工作区、同 preset）
   - `state.setConversation(key, { ...conv, sessionId: newId, lastTurn: null, data: { ...conv.data, turnsSinceRoll:0, pendingHandoff: block, lastRollAt: now } })`
   - 旧 session 保留，不删。
   - 不触发无限循环；同轮只滚一次。
4. 下一轮新 session 的第一条 prompt 前：
   - 若 `conv.data.pendingHandoff` 有内容，把交接块加在 prompt 开头；
   - 成功投递后清空 pendingHandoff。
5. 失败保护：
   - ensureSession 失败 → 保留旧 session，记录 error，不影响正常回复。
   - 当前 turn 已结束才滚，不在 pending turn 中途换。

### 需要改的文件

- `lib/modules/qq.js`
  - `onSessionEvent` 中记录 contextTokens / turns。
  - turn/end 后调用 rollover 检查。
  - 新 session 创建、conversation 映射更新、pendingHandoff 注入。
  - cleanup 时无需删旧 session。
- `lib/advanced/session-rollover.js`
  - 已存在，直接使用。
- `scripts/build-settings-schema.mjs`
  - 添加 6 个 rollover 字段。
- 测试
  - disabled 不滚
  - token 阈值触发
  - turns 阈值触发
  - 新建 session 后 conversation.session_id 更新
  - handoff 注入一次后清空
  - ensureSession 失败不破坏旧会话

### 风险 / 边界

- 旧配置 `rolloverEnabled=true`，实现后会真的启用，需要先在测试配置验证再热重载。
- 新 session 初始历史为空，只有 handoff + 记忆卡；可能出现细节遗忘。
- 不要和 pending 状态冲突：必须 turn/end 后做。
- 不要每次都滚：更新 lastRollAt / reset turns / 判断 minTurns。

## 3. 实施顺序

1. 写 `buildWakeContext` 纯函数 + 单元测试（不接 prompt）。
2. 接入 `buildQQPrompt`，加 6 个 schema 字段，跑测试、热重载、实机发多条消息验证。
3. 加 contextTokens/turns 跟踪，写 rollover helper 纯函数测试。
4. 接入 turn/end rollover，加 6 个 schema 字段。
5. 先在临时测试 core 验证 rollover；再热重载，监控首次真实触发。

## 4. 验收

- 字段 272 → 284
- 6 个 wake 上下文配置真实影响 prompt（非空开关）
- rollover 能真实更换 conversations.session_id，旧 session 保留，handoff 只注入一次
- rolloverEnabled=false 完全不改变现有行为
- 现有 10 个测试 + 新增 wake/rollover 测试全部通过
- 热重载后 QQ connected=true，check-all 9/9
