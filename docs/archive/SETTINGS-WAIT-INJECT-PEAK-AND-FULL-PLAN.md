# 1–3 项执行计划 + 设置页补全计划

## 当前状态

- 设置页：17 标签 / 284 字段
- 1–3 项（3 个字段）：
  - `socialV2.wait.mode`（旧值：bridge）
  - `socialV2.inject.mode`（旧值：incremental）
  - `socialV2.cost.peakOffload`（旧值：true）
- 剩余非排除旧字段：15 个；做完 1–3 后剩 12 个
- 目标：补全后 17 标签 / 299 字段

## 第一阶段：1–3 项

### 1. socialV2.wait.mode

原版语义（旧文档确认）：

- `model`：模型在回合里调 `qq_wait_for_messages`
- `bridge`：唤醒提示最前面加硬说明：不要调 wait，说完直接结束回合，新消息由桥接再叫醒

新插件实施：

1. 加入 `socialV2.wait.mode` 字段（原分组「二代 · 回合形态与成本」，select：model / bridge）。
2. `buildQQPrompt` 读取 `socialV2.wait.mode`：
   - `bridge`：prompt 最前面加硬说明「不要调用 qq_wait_for_messages；说完直接结束回合，新消息由现有 drainInbox 唤醒」。
   - `model`：保持当前 wait 工具流程。
3. 不删除 wait 工具；旧版也只是 prompt 硬说明，不做强制禁用。
4. 当前旧 config 是 `bridge`，实现后会直接生效。
5. 测试：bridge prompt 含硬说明，model 不含；wait 工具仍可用。

### 2. socialV2.inject.mode

原版语义（旧 bridge 确认）：

- `full`：每轮全量注入（人设 / 记忆 / 纪律等全带）
- `incremental`：首轮 / 新会话全量；同一会话续聊只发增量，人设/记忆/纪律靠 DSH 会话历史保留

新插件实施：

1. 加入 `socialV2.inject.mode` 字段（原分组，select：full / incremental）。
2. 在 `conv.data` 记录 `injectSessionId`（或 `injectFullSentFor`）：
   - 会话新建 / rollover 换新 session 后：第一轮强制全量
   - 同一 session 已发过全量后：incremental 才走短 prompt
3. `buildQQPrompt` 增加 `incremental` 选项：
   - 静态段（角色人设、长期记忆、身份对齐、向量记忆、梗百科参考）首轮已发过则省略
   - 动态段保留：唤醒上下文、当前 QQ 消息、轻量记忆、唤醒/发送提示、收尾提示、handoff
   - 可加一行「【增量注入】本会话已注入过；本轮只发增量」
4. 成功 dsh.prompt 后记录 `conv.data.injectSessionId = conv.sessionId`。
5. 若静态段有变化（memory/persona 变了）→ 发全量一次并更新记录（避免记忆永远不更新）。
6. 测试：
   - full 模式每轮全量
   - incremental 第一轮全量，第二轮变短
   - rollover 新 session 第一轮重新全量
   - 静态段变化触发重新全量

### 3. socialV2.cost.peakOffload

原版语义（旧文档确认）：

- 9–12、14–18 点（价格 ×2）不跑后台任务，也不概率唤醒
- 用户主动说话不受影响

新插件实施：

1. 加入 `socialV2.cost.peakOffload` 字段（原分组，switch）。
2. 新增 `peakOffloadActive(config, now)`：本地时间判断 9–12 / 14–18；`peakOffload` 关闭则永远 false。
3. 给后台任务加闸：
   - `purposeTick`
   - `proactiveTick` / `scheduleProactive`
   - B站后台调度 / 动态同步（如果有对应 timer）
   - 不影响用户消息进入 drainInbox / 正常回复 / 用户手动工具
4. 当前旧 config 是 `true`，实现后峰时后台任务会暂停。
5. 测试：峰时窗口内 true，窗口外 false；关闭时永远 false；峰时后台 tick 不发消息、用户主动消息照常处理。

## 第二阶段：补全设置页剩余 12 个字段

### B1. 小项（先做）

1. `socialV2.wake.backlogMaxSessions`
   - 限制启动补历史 / 补唤醒最多几个会话。
   - 新插件对应：history catchup 启动补历史时，最多处理 N 个会话的积压。
   - 字段数 +1。

2. `share.via`
   - 分享方式：dynamic / comment / dm。
   - 新插件对应：B站视频分享流程根据 via 走动态 / 评论区 @ / 私信。
   - 字段数 +1。

### B2. B站日记与推送（大块）

7 个字段：

- `diary.enabled`
- `diary.push`
- `notify.type`
- `notify.url`
- `notify.template`
- `notify.cmd`
- `notify.args`

需要先补后端：

1. 自动写 B站日记流程（当前只有手动 bili_diary 工具）
2. 日记摘要推送
3. notify 通道：
   - none
   - desktop
   - qq 私聊管理员
   - webhook
   - command（cmd + args JSON）
4. 字段加回设置页 + 实际读取
5. 测试：关闭不推、各通道参数校验、命令参数作为最后参数

### B3. 旧架构遗留（后置 / 看是否真需要）

3 个字段：

- `socialV2.autoReplyCheckMs`
- `socialV2.engine.mode`
- `socialV2.wake.maxWakeConfigReminders`
说明：

- `autoReplyCheckMs`：旧自动回复检查定时器；需要先恢复旧自动回复检查机制。
- `engine.mode`：machine 模式是另一套“一次唤醒一次请求”的架构，改动大，建议最后做。
- `maxWakeConfigReminders`：依赖旧每轮必须设置 wake config 的交互；新插件不是这个流程，优先级最低。

## 执行顺序 / 阶段验收

### 阶段 1

- 完成 wait.mode / inject.mode / cost.peakOffload
- 字段 284 → 287
- 全套测试 + 热重载 QQ connected=true + check-all 9/9

### 阶段 2

- 完成 backlogMaxSessions + share.via
- 字段 287 → 289

### 阶段 3

- 完成日记/推送 7 项
- 字段 289 → 296

### 阶段 4

- 完成 autoReplyCheckMs / engine.mode / maxWakeConfigReminders（按实际需要决定）
- 字段 296 → 299（若全做）

## 风险

- 旧 config `wait.mode=bridge` 和 `inject.mode=incremental` 实现后会自动生效，需先验证 prompt 行为。
- incremental 如果处理不好，容易丢人设/记忆；必须有“首轮/新 session 强制全量 + 静态段变化重新全量”保护。
- peakOffload 只停后台任务，不能误拦用户主动消息。
- engine.mode= machine 是架构级改动，不建议和 1–3 混做。
