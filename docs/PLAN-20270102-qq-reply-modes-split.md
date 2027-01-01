# QQ 回复模式双轨改造计划：自由回复 / 保守回复（2027-01-02 · 定稿）

> 状态：**计划定稿，代码未动**。等确认后开工。

## 一、目标

1. 两套回复模式：
   - **自由回复模式（free）** = 现在的 always：群里每条消息都看，模型自己判断回不回；**不用 5% 概率**。
   - **保守回复模式（conservative）** = 由 original 改造：搭话由**规则**决定，不由模型判断。
2. **按群设置**不同回复模式（设置页卡片，自动列白名单群）。
3. **彻底隔离**：两套模式的设置参数各自独立；代码拆成两套独立实现，共用处拆分复制。

## 二、模式与最终参数

### 自由回复模式（free）

- 每条非直呼群消息 → 判断轮（瘦身 prompt，模型只回 reply / skip）
- 直呼（@ / 叫名字 / 拍一拍 / 引用回复 / 关键词）→ 直接完整 prompt（必回）
- 判断轮限流：10 分钟最多 10 次；reply 后 30 秒冷却
- 每日费用上限 45 元；每次醒来最多发 0（不限）
- 收尾冷却 20 分钟；本地过滤关；鱼群保护关；忽略 # 刷屏指令开；历史补醒开
- 私聊：每条直接醒（两个模式一样）

### 保守回复模式（conservative）

**唤醒规则（只有这些）**
- @ 我
- 叫名字
- 拍一拍
- 引用回复我
- **主人说话**（`qq.ownerQQ`，可开关 `ownerWake`）
- **15% 概率随机**
- 历史漏消息补醒

**不要**：关键词、提问（?/吗/呢）、模型手动 triggers、模型手动 active
→ `qq_set_wake_config` 删除；【活跃期】/【潜水·唤醒建议】提示词删除
（「主人说话就叫醒」是**固定规则**，不是模型设的 triggers：发消息的 QQ 号 == `qq.ownerQQ` 就按直呼处理 → 绕过每日次数 / 最小间隔 / 收尾冷却。）

**限额 / 冷却**
- 单会话每天最多醒 **200**
- 私聊每天最多醒 240
- 两次苏醒最小间隔 **5000 ms**
- 每分钟 5 / 每小时 30
- 鱼群保护 **开**（沿用现有 fishGuard 参数）
- 每日费用上限 45 元；directBypassDay / directBypassGap 开；perGroup 关
- 每次醒来最多发 0（不限）；无动作上限 3；收尾冷却 20 分钟
- 本地过滤 关；忽略 # 刷屏指令 开；historyWake 开

## 三、按群模式

- 全局默认：`advanced.socialV2.conversation.mode` → `free` | `conservative`
- 按群覆盖：`advanced.socialV2.conversation.perGroup` → `{"123456789":"conservative"}`（内部存储，不用手填）
  - 只对 `group:<群号>` 生效；`private:*` 跟全局默认
  - `replyModeFor(core, key)`：群有合法覆盖就用覆盖，否则用全局；非法值忽略回退
- 卡片「按群回复模式」：
  - 顶部：默认回复模式下拉（自由回复模式 / 保守回复模式）→ `conversation.mode`
  - 下面：**自动读 `qq.allowGroups` 白名单**，有多少个群就显示多少条，**每个群单独一条**
  - 每条：`群 123456789　[回复模式 ▼]` → `conversation.perGroup`
  - 行末下拉选项：跟随默认 / 自由回复模式 / 保守回复模式
  - 白名单为空 → 提示「先在 QQ 白名单里加群」；非数字 / 重复群号过滤去重
  - 改完点页面「保存配置」生效（不重载）

## 四、设置隔离

### 4.1 自由回复模式字段（`advanced.socialV2.free.*`）

- 直呼：`atMention` / `nameMention` / `poke` / `replyToSelf`（switch）、`keywords`（list，沿用现 18 个词）
- 判断轮：`judgeWindowMs` 600000 / `judgeMaxPerWindow` 10 / `replyCooldownMs` 30000
- 限额：`dailyCostCNY` 45 / `maxOutboundPerTurn` 0 / `closureCooldownMs` 1200000
- 收尾：`closureEnabled` / `closurePromptInWake` / `closureRequireNoOpenQuestion` / `closureMaxSummaryChars` / `closureMaxNextOpeningChars`
- 本地过滤 6 项（默认关）：`localFilterEnabled` / `localFilterDryRun` / `localFilterJunk` / `localFilterRecentReplyMs` / `localFilterRateWindowMs` / `localFilterRateMax`
- 鱼群保护 21 项（默认关）：`fishGuard.*`
- `ignoreSpamCommands` / `historyWake`

### 4.2 保守回复模式字段（`advanced.socialV2.conservative.*`）

- 直呼：`atMention` / `nameMention` / `poke` / `replyToSelf`（switch）
- `ownerWake`（switch，默认开）：主人（`qq.ownerQQ`）说话就叫醒
- `probability` 0.15
- 限额：`maxWakesPerDay` 200 / `privateMaxWakesPerDay` 240 / `minWakeGapMs` 5000 / `directBypassGap` / `directBypassDay`
- 限频：`maxWakePerMinute` 5 / `maxWakePerHour` 30
- 费用：`maxDailyCostCNY` 45 / `perGroupEnabled` / `perGroupDailyCostCNY`
- `maxOutboundPerTurn` 0 / `noActionLimit` 3 / `closureCooldownMs` 1200000
- 收尾 5 项、本地过滤 6 项、鱼群保护 21 项（**enabled = 开**）
- `ignoreSpamCommands` / `historyWake`

### 4.3 全局共享（不拆）

`qq.*`、`send.*`、`context.*`、`inject.*`、rollover、media、feedback、`cost.peakOffload`、`engine.mode`、模型 / 记忆 / 语音 / 表情 / 唱歌、`history.enabled/limit/maxAgeMinutes/includePrivate`、`wake.backlogMaxSessions`、`advanced.socialV2.enabled` 等（与「回不回」无关）。

### 4.4 迁移

- `normalizeConfig` 幂等迁移：旧 `wake.*` / `tokenGuard.*` / `closure.*` / `fishGuard.*` / `history.wake` / `ignoreSpamCommands` → 复制到 `free.*` 与 `conservative.*` 两侧作为初始值
- `conversation.mode`：`always` → `free`；`original` → `conservative`
- 旧字段留在 config 里不报错，但 schema 不再显示；代码只读新字段
- 缺新字段时用旧值 / 默认值兜底
- 字段数：360 → 约 395

## 五、状态隔离

- `qq:adv:<key>` → 拆成 `qq:free:<key>` 和 `qq:conservative:<key>`
  - free：`judgeTimes`、`replyCooldownUntil`、`lastWakeAt`、`lastReplyAt`、`closure`、`lastReason`
  - conservative：`wakeTimes`、`budgetTimes`、`lastWakeAt`、`lastReplyAt`、`closure`、`lastReason`、`noActionCount`
- 切模式互不影响；同一群切模式后各读各的状态
- 迁移：旧 `qq:adv:<key>` 启动时整份复制到两边（各自只读自己用的字段），不丢 closure

## 六、设置页 UI（QQ 页三张卡片）

1. **卡片「按群回复模式」**（`qqReplyModeCard`）— 见第三节
2. **卡片「自由回复模式」**（`qqFreeModeCard`）— 4.1 的字段，**可编辑控件**（switch / number / list / textarea）
3. **卡片「保守回复模式」**（`qqConservativeModeCard`）— 4.2 的字段，**可编辑控件**

- 复用 schema 的 field 定义 + 现有 `fieldRow()` 渲染；放在 QQ 页（简易 / 高级模式都显示）
- 改完点页面底部「保存配置」→ 写 `advanced.socialV2.free.*` / `advanced.socialV2.conservative.*`
- 旧「对话模式」schema 组（只有 mode 一个字段）和旧 `wake.*` / `tokenGuard.*` / `closure.*` / `fishGuard.*` 等字段：迁完隐藏

## 七、代码拆分落点

| 文件 | 内容 |
|---|---|
| `lib/advanced/reply-modes/free.js` | 自由回复模式：直呼判定、judge gate、judgeRate、replyCooldown、dailyCost、buildJudgePrompt / parseJudgeVerdict、状态读写（`qq:free:<key>`）、提示词段 |
| `lib/advanced/reply-modes/conservative.js` | 保守回复模式：直呼判定、15% 概率、tokenGuard 预算、wake 限频、localFilter、fishGuard、状态读写（`qq:conservative:<key>`）、提示词段 |
| `lib/advanced/reply-modes/index.js` | 路由：`replyModeFor(core,key)`（perGroup → 全局 mode）、`evaluateWakeGate` 转发、按模式取 state |
| `lib/advanced/qq-gate.js` | 原混合实现拆除（全部改 import 或保留兼容导出） |
| `lib/modules/qq.js` | judge 相关归 free；noActionLimit 归 conservative；advState 按 key 的 mode 取 |
| `lib/prompt-blocks.js` | convMode 分支 → 调 `free.buildPromptSections()` / `conservative.buildPromptSections()`（各一份完整文案） |
| `lib/modules/qq-tools.js` | `qq_set_wake_config` 删除；`qq_social_state` 按模式返回 |
| `lib/settings-schema.js` | 两组新字段 + 对话模式组（含 perGroup）+ 删旧字段 |
| `lib/config.js` | 迁移 + 默认值 + mode 旧值映射 + perGroup 归一 |
| `lib/api-helpers.js` | perGroup JSON 校验（群号纯数字，值 free/conservative） |
| `client.js` | 三张自定义卡片：按群回复模式（白名单群逐条 + 下拉）、自由回复模式、保守回复模式 |
| tests | 新增 free / conservative / routing 测试；改 test-qq-conversation-modes、test-advanced、test-settings-schema（字段数 360 → 新值）等 |

共用的小工具（isQuestion 正则、概率哈希、wake-policy 硬直呼集合、时间工具）按用户要求**复制两份**，不再跨模式 import。

## 八、测试计划

- 路由：默认、perGroup 覆盖、非法值回退、私聊
- 隔离：改 free 的参数不影响 conservative，反之亦然；两套 state key 互不读写
- free：普通群消息 → 判断轮；直呼 → 完整 prompt；10 分钟 10 次限流；reply 30s 冷却；每日 45 元；**无 5% 概率**
- conservative：@ / 名字 / 拍 / 引用 / **主人说话** / 15% 概率 / 历史补醒；关键词、提问、triggers、active 不再唤醒；200 次、5s 间隔、5/30 限频、鱼群保护生效
- 迁移：旧 config → 新命名空间（幂等），旧 mode 值映射
- settings：字段唯一、applySettingsPatch 能改新字段、perGroup 非法被拒
- 全量 `tests/run-all.mjs`、eval、smoke，重载后实测

## 九、实施顺序

1. 设置 schema + config 迁移 + perGroup 校验
2. 拆 gate / state 成两个模式模块 + 路由
3. 接 qq.js / prompt-blocks / qq-tools
4. client.js 三张卡片（白名单群逐条下拉 + 两个模式参数卡）
5. 测试：改旧 + 新增 → `run-all` + eval + smoke
6. 写 config（新字段）→ 重载 QQ → 线上验证
7. PROGRESS + commit

## 十、风险 / 注意

- 改动面大（qq-gate 345 行 + qq.js 多处 + prompt-blocks + qq-tools + schema + tests）
- 字段数增加（约 360 → 395），设置页变长（三张卡片都放 QQ 页）
- 迁移幂等；旧字段保留但不再显示
- 两套 keywords / 直呼开关分别维护（「隔离」的代价）
- 按群覆盖非法值回退默认
- 保守模式不再有 `qq_set_wake_config`、triggers、active、sleepUntil

---

## 附：现状代码盘点（2027-01-02 调查）

### 模式切换与调用点

| 位置 | 现状 |
|---|---|
| `lib/advanced/qq-gate.js:13` | `conversationMode(core)` 只读全局 `advanced.socialV2.conversation.mode`；`always`→always，其余→original。没有按群覆盖。 |
| `lib/advanced/qq-gate.js:227-334` | `evaluateWakeGate(core,key,row,payload)` 一个函数两个分支（`convMode === 'original'` / else）。 |
| `lib/prompt-blocks.js:32-43,96,101-105` | `buildQQPrompt` 按 `convMode` 分支出【安静收尾】【活跃期】【潜水/唤醒建议】【群聊消息】。 |
| `lib/modules/qq.js:853-895` | `isJudgeWake = gate.reason === 'judge'` → 走瘦身判断轮 prompt；否则完整 prompt。 |
| `lib/modules/qq.js:1056-1083` | turn/end 里 `entry.judge`：解析 reply/skip → `continueJudgeReply` 或标 skipped。 |
| `lib/modules/qq.js:743-797` | `continueJudgeReply`：judge 说 reply 后补完整增量 prompt，并写 30s `replyCooldownUntil`。 |
| `lib/modules/qq.js:269-280` | `buildJudgePrompt`（always 判断轮瘦身 prompt）。 |
| `lib/modules/qq-tools.js:539-597` | `qq_social_state` 按模式返回字段；`qq_set_wake_config` 只 original 可用。 |
| `lib/advanced/qq-gate.js:18-40` | 判断轮限流：`JUDGE_WINDOW_MS=10min`、`JUDGE_MAX_PER_WINDOW=10` 写死；`judgeRateInfo` / `recordJudgeRound`。 |
| `lib/modules/qq.js:788-790` | always reply 后 30 秒冷却写死。 |

### 状态（state.db kv）

- 统一 `qq:adv:<key>`（`advState` / `saveAdvState`，qq-gate.js:51-72），字段混用：
  - always 用：`judgeTimes`、`replyCooldownUntil`、`lastReplyAt`
  - original 用：`wakeTimes`、`budgetTimes`、`mode`、`sleepUntil`、`activeUntil`、`triggers`、`noActionCount`、`closure`、`lastWakeAt`、`lastReason`
- 两种模式共用同一个 key → 切模式状态互串。

### 设置（两个模式共用一套）

- `advanced.socialV2.wake.*`（22 项）：recommendedAtMention / recommendedNameMention / recommendedPoke / recommendedQuestion / recommendedProbability / recommendedKeywords / recommendedHint / defaultMode / sleep* / maxWakePerMinute / maxWakePerHour / noActionLimit / localFilter* / backlogMaxSessions
- `advanced.socialV2.tokenGuard.*`（12 项）：enabled / maxWakesPerDay 800 / privateMaxWakesPerDay 240 / minWakeGapMs 0 / directBypassGap / directBypassDay / maxOutboundPerTurn 0 / maxDailyCostCNY 45 / perGroupEnabled / perGroupDailyCostCNY / maxWakePerMinute 10 / maxWakePerHour 300
- `advanced.socialV2.closure.*`（6 项）、`advanced.fishGuard.*`（21 项）、`advanced.socialV2.history.wake`、`ignoreSpamCommands`
- always 也在读：wake 的直呼开关 + 关键词、wake.localFilter*、wake.noActionLimit、closure.cooldownMs、fishGuard、history.wake、tokenGuard.maxDailyCostCNY、tokenGuard.maxOutboundPerTurn

### 设置页 / 测试

- 设置页由 `lib/settings-schema.js` 的 `SETTINGS_TABS` 驱动；client.js `fieldControl` 支持 switch/select/number/text/textarea/list/json
- QQ 页已有自定义卡片 `qqSessionsCard`（client.js:1318）可参考
- 相关测试：test-qq-conversation-modes.mjs、test-qq-gate-behavior.mjs、test-advanced.mjs、test-settings-schema.mjs（断言 `SETTINGS_FIELDS.length === 360`）、test-qq-improvements.mjs、test-qq-reload.mjs 等；`tests/run-all.mjs` 自动跑所有 `test-*.mjs`（当前 60 个）
