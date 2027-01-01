# 设置页最后缺口检查与补写计划

## 当前状态

- 标签：17 个（原版 14 + 日记 / 梗百科 / 绘图）
- 字段：272 个
- 旧字段中剩余非排除字段：27 个
- 全部 10 个测试通过；QQ connected=true；check-all 9/9

## 剩余 27 个字段分级

### A. 核心必须补：12 个

#### A1. 等待与上下文 · 唤醒上下文（6 个）

- `socialV2.context.contextWindow`：上下文窗口
- `socialV2.context.inlineWakeMessages`：唤醒时内联消息
- `socialV2.context.wakeFoldOld`：唤醒只带最近一窗（更早的未读折叠）
- `socialV2.context.wakeMessageLimit`：唤醒消息上限
- `socialV2.context.wakeRecentLimit`：唤醒最近消息上限
- `socialV2.context.wakeMaxChars`：唤醒上下文最大字符

为什么需要：

- 群聊积压时，现在只把当前一条消息送进 prompt，模型看不到最近对话上下文。
- 这 6 个就是旧版“唤醒快照 / 上下文折叠”的配置。

实施：

1. 在 QQ prompt 构建前，从 state.db 的 inbox 取最近/未读消息。
2. 按 `wakeMessageLimit` / `wakeRecentLimit` / `wakeMaxChars` 选择并截断。
3. `wakeFoldOld=true` 时保留最近窗口，旧未读折叠成“更早 N 条未读已折叠”提示。
4. `inlineWakeMessages=false` 时只给折叠计数，不内联正文。
5. `contextWindow` 作为窗口总上限。
6. 保留当前当前消息 + 记忆 + 提示词结构，不破坏现有工具。

#### A2. 等待与上下文 · 会话滚动 rollover（6 个）

- `socialV2.context.rolloverEnabled`（默认关）
- `socialV2.context.rolloverContextTokens`
- `socialV2.context.rolloverTurns`
- `socialV2.context.rolloverSummary`
- `socialV2.context.rolloverKeepRecent`
- `socialV2.context.rolloverSummaryMaxChars`

为什么需要：

- 旧版用会话滚动控制长会话 token 成本：上下文超阈值就换新 DSH 会话，并留下交接块。
- 已复制旧 `lib/advanced/session-rollover.js`，有 `normalizeRolloverConfig` / `shouldRollSession` / `buildHandoffBlock`。

实施：

1. 跟踪当前会话的 `contextTokens`（从 session/event usage 取）与 turn 数。
2. 每轮 turn/end 调用 `shouldRollSession`。
3. 触发后：创建新 session，更新 `state.db conversations.session_id`，保持同一 QQ key。
4. `rolloverSummary=true` 时用旧 `buildHandoffBlock` 生成交接块，放到新会话第一轮 prompt。
5. 默认 `rolloverEnabled=false`，避免意外换会话。
6. 旧 session 保留不删，只从当前映射切换。
7. 防抖：同一会话只滚一次，避免循环创建。

### B. 看情况再补：2 个

- `socialV2.wake.backlogMaxSessions`
  - 启动补唤醒最多会话数。
  - 需要多会话积压唤醒队列；当前新 QQ 没有这个队列。可改为限制 history catchup 启动时最多唤醒几个会话。
- `socialV2.wake.maxWakeConfigReminders`
  - 模型没设置下一次唤醒条件时提醒几次。
  - 当前新 QQ 不要求每轮设置唤醒配置，先不补；除非恢复旧交互模式。

### C. 暂不补 / 低优先：13 个

1. `socialV2.autoReplyCheckMs`：旧自动回复检查间隔，当前没有对应流程。
2. `socialV2.engine.mode`：人类模式 / 机器模式；机器模式是另一套架构，不建议现在引入。
3. `socialV2.inject.mode`：全量 / 增量提示词注入；当前每轮全量，增量要重构 prompt 缓存。
4. `socialV2.cost.peakOffload`：峰时顺延后台任务；当前没有对应后台任务队列。
5. `socialV2.wait.mode`：模型等 / bridge 等；当前是模型工具等待。
6. `share.via`：B站分享方式；当前 B站分享固定走动态/QQ 文本，没接其他方式。
7. `diary.enabled`：B站写日记开关（旧版已锁定开）。
8. `diary.push`：B站日记摘要推送。
9. `notify.type`：推送方式。
10. `notify.url`：Webhook 地址。
11. `notify.template`：模板。
12. `notify.cmd`：自定义命令。
13. `notify.args`：命令参数。

说明：7 个 B站日记/推送字段是**功能级欠账**，不只是设置项；如果还要完整 B站日记+推送，需要单独补后端，建议另开一轮。

## 执行顺序

### 第 1 步：唤醒上下文（A1，6 个字段）

- 修改 `buildQQPrompt` / QQ inbox 读取
- 添加 6 个 schema 字段
- 测试：
  - 多条未读时按 wakeMessageLimit 截断
  - wakeFoldOld 时输出折叠提示
  - wakeMaxChars 限制上下文
  - inlineWakeMessages=false 不内联正文

### 第 2 步：rollover（A2，6 个字段）

- 使用 `session-rollover.js` 纯逻辑
- 跟踪 contextTokens/turn 数
- 创建新 session、更新 conversations 映射、注入交接块
- 测试：
  - enabled=false 永不滚
  - token 超阈值触发
  - turns 超阈值触发
  - 触发后 conversation session_id 更换、handoff 注入
  - 防重复滚动

### 第 3 步：可选 B 组

- backlogMaxSessions：在 history catchup / 启动补唤醒里限制最多 N 个会话
- maxWakeConfigReminders：若恢复旧“每轮必须设置 wake config”再补

### 第 4 步：可选 B站日记/推送

- B站 diary.enabled / diary.push
- notify.type/url/template/cmd/args
- 需要先实现 B站日记自动生成和推送后端

## 验收标准

- 先完成 A1 + A2，共 12 个字段 → 284 字段
- 每个字段都有实际读取路径，不是空开关
- 默认关闭 rollover，不改变当前对话行为
- 现有 17 标签、272 字段行为不回归
- 10 个测试 + 新增上下文/rollover 测试全部通过
- 热重载后 QQ connected=true、check-all 9/9

## 建议结论

- 真正应该先补的是 **12 个**（wake 上下文 6 + rollover 6）。
- `backlogMaxSessions` / `maxWakeConfigReminders` 属于旧交互配套，可以后置。
- 其余 13 个要么是旧架构模式，要么是 B站日记推送这类独立功能欠账，不建议混进当前设置对齐轮次。
