# QQ 回复模式双轨改造计划：自由回复 / 保守回复（2027-01-02）

> 状态：**计划，代码未动**。本轮只做代码调查与方案设计，等用户拍板保守模式的规则后再动手。

## 一、用户要求

1. 两套回复模式：
   - **自由回复模式**（= 现在的 always）：群里每条新消息都看，模型自己判断回不回；**不用 5% 概率搭话**。
   - **保守回复模式**（= 由 original 改造）：搭话不由模型判断，由**规则**决定（具体规则由用户从现有设置项里勾选）。
2. **按群设置**不同回复模式，可在设置页调整。
3. **彻底隔离**：两套模式的设置参数各自独立；代码拆成两套独立实现，共用处拆分复制成两份。

## 二、现状盘点（代码）

### 2.1 模式切换与调用点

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

### 2.2 状态（state.db kv）

- 统一 `qq:adv:<key>`（`advState` / `saveAdvState`，qq-gate.js:51-72）。字段混用：
  - always 用：`judgeTimes`、`replyCooldownUntil`、`lastReplyAt`
  - original 用：`wakeTimes`、`budgetTimes`、`mode`、`sleepUntil`、`activeUntil`、`triggers`、`noActionCount`、`closure`、`lastWakeAt`、`lastReason`
- 同一个 `qq:adv:<key>` 两种模式共用 → 切模式状态互串（上一轮已确认：切模式不会清这些）。

### 2.3 设置（两个模式共用一套）

- `advanced.socialV2.wake.*`（22 项）：
  - 触发：recommendedAtMention / recommendedNameMention / recommendedPoke / recommendedQuestion / recommendedProbability（0.05）/ recommendedKeywords（18 个）/ recommendedHint
  - 状态：defaultMode、recommendedDefaultInfinite、sleepMinMs、sleepMaxMs、recommendedSleepMinMs、recommendedSleepMaxMs
  - 限频：maxWakePerMinute、maxWakePerHour、noActionLimit
  - 本地过滤：localFilterEnabled / DryRun / Junk / RecentReplyMs / RateWindowMs / RateMax
  - 其他：backlogMaxSessions
- `advanced.socialV2.tokenGuard.*`（12 项）：enabled、maxWakesPerDay 800、privateMaxWakesPerDay 240、minWakeGapMs 0、directBypassGap、directBypassDay、maxOutboundPerTurn 0、maxDailyCostCNY 45、perGroupEnabled、perGroupDailyCostCNY、maxWakePerMinute 10、maxWakePerHour 300
- `advanced.socialV2.closure.*`（6 项）
- `advanced.fishGuard.*`（21 项）
- `advanced.socialV2.history.wake`、`ignoreSpamCommands`
- always 也在读：wake 的直呼开关 + 关键词、wake.localFilter*、wake.noActionLimit、closure.cooldownMs、fishGuard、history.wake、tokenGuard.maxDailyCostCNY、tokenGuard.maxOutboundPerTurn。

### 2.4 设置页 / 测试

- 设置页由 `lib/settings-schema.js` 的 `SETTINGS_TABS` 驱动；client.js `fieldControl` 支持 switch/select/number/text/textarea/list/json。
- QQ 页有「手动换会话」卡片 `qqSessionsCard`（client.js:1318），可挂每群下拉。
- 相关测试：test-qq-conversation-modes.mjs、test-qq-gate-behavior.mjs、test-advanced.mjs、test-settings-schema.mjs（断言 `SETTINGS_FIELDS.length === 360`）、test-qq-improvements.mjs、test-qq-reload.mjs 等；`tests/run-all.mjs` 自动跑所有 `test-*.mjs`（当前 60 个）。

## 三、目标设计

### 3.1 模式 id / 文案

| id | 名称 | 对应 |
|---|---|---|
| `free` | 自由回复模式 | 现在的 always |
| `conservative` | 保守回复模式 | 由 original 改造 |

- 旧值兼容：`always` → `free`；`original` → `conservative`（normalizeConfig 里归一）。
- UI 选项改为「自由回复模式（free）」「保守回复模式（conservative）」。

### 3.2 按群模式（设置页卡片，用户 2027-01-02 追加）

- 全局默认：`advanced.socialV2.conversation.mode`（free | conservative）。
- 按群覆盖：`advanced.socialV2.conversation.perGroup` — JSON 对象 `{"<群号>": "free" | "conservative"}`（内部存储，**不用手填**）。
  - 只对 `group:<群号>` 生效；`private:*` 用全局默认（两模式私聊都每条直接醒，行为一致）。
  - 解析：`replyModeFor(core, key)` — 群有合法覆盖就用，否则用全局；非法值忽略回退。
- **设置页新增卡片「按群回复模式」**（client.js 自定义卡片，QQ 页顶部）：
  - **自动检查 `qq.allowGroups` 白名单**：有多少个群就显示多少条，**每个群单独一条**（不是用下拉框去选群）。
  - 每条的格式：`群 <群号>` + 行末一个「回复模式」下拉框（跟随默认 / 自由回复模式 / 保守回复模式）。
  - 卡片顶部 = 「默认回复模式」下拉（= `conversation.mode`，全局默认）。
  - 下拉读写 draft 里的 `conversation.perGroup`；保存走页面统一「保存配置」按钮。
  - 白名单为空 → 提示「先在白名单里加群」；非数字 / 重复的群号过滤去重。
  - 改完保存即生效（不重载），对下一条消息生效。
- 之前说的「QQ 会话卡里每群下拉」取消，改成这张独立卡片。

### 3.3 设置隔离（两套命名空间）

**原则**：凡是影响「这条消息要不要醒 / 要不要回」的字段 → 每个模式各一套；与「回不回」无关的（连接、白名单、发送节奏、上下文、模型、记忆…）→ 留全局共享。

**`advanced.socialV2.free.*`**（自由回复模式）
- 直呼规则（不走判断轮、必须回）：`direct.atMention` / `direct.nameMention` / `direct.poke` / `direct.replyToSelf` / `direct.keywords`（list） / `direct.question`
- 判断轮：`judge.windowMs`（600000，现写死）、`judge.maxPerWindow`（10，现写死）、`judge.replyCooldownMs`（30000，现写死）
- `dailyCostCNY`（45）
- `closure.*`（收尾冷却等，若保留）
- `localFilter.*`、`fishGuard.*`、`ignoreSpamCommands`、`maxOutboundPerTurn` 等（若保留）

**`advanced.socialV2.conservative.*`**（保守回复模式）
- 原 `wake.*` 全部（触发开关 / 关键词 / 概率 / 提问 / sleep / active / hint / noActionLimit / 限频 / localFilter…）
- 原 `tokenGuard.*` 全部
- `closure.*`、`fishGuard.*`、`ignoreSpamCommands`、`history.wake`

**全局共享（不拆）**：qq.*、send.*、context.*、inject.*、rollover、media、feedback、cost.peakOffload、engine.mode、模型 / 记忆 / 语音 / 表情 / 唱歌等。

**迁移**：
- `normalizeConfig` 做幂等迁移：旧 `wake.*` / `tokenGuard.*` / `closure.*` 等字段 → 复制进 free.* 与 conservative.* 两侧作为初始值；然后旧字段从 schema 删除（代码只读新字段）。
- `conversation.mode`：always→free，original→conservative。
- 缺新字段时用旧值 / 默认值兜底。
- 旧字段留 config 里不报错（normalizeConfig 不清），只是 schema 不再显示。
- 字段数：约新增 60~80 个 → 设置页两组，放高级区，并标「仅保守回复模式生效 / 仅自由回复模式生效」。

### 3.4 状态隔离

- `qq:adv:<key>` → 拆成 `qq:free:<key>`、`qq:conservative:<key>`（或 `qq:adv:free:<key>` / `qq:adv:cons:<key>`）。
  - free：judgeTimes、replyCooldownUntil、lastWakeAt、lastReplyAt、closure
  - conservative：wakeTimes、budgetTimes、mode、sleepUntil、activeUntil、triggers、noActionCount、closure、lastWakeAt、lastReason
- 切模式互不影响；同一群从 free 切 conservative 后状态从各自命名空间读（旧状态不串）。
- 迁移：老 `qq:adv:<key>` 字段按类别分给两边（或只给 conservative，free 空起步 — 需定）。

### 3.5 代码拆分（彻底分开）

- 拆掉 `lib/advanced/qq-gate.js` 的混合实现：
  - `lib/advanced/reply-modes/free.js` — 自由回复模式：直呼判定、judge gate、judgeRate（读 free.judge.*）、replyCooldown、dailyCost、`buildJudgePrompt`、`parseJudgeVerdict`、状态读写（qq:free:）、模式提示词段落。
  - `lib/advanced/reply-modes/conservative.js` — 保守回复模式：directInfo、isQuestion、isDirectedAtAi、evaluateWakeGate 原 original 分支、tokenGuard 预算、wake rate、localFilter、triggers、sleep / active、状态读写（qq:conservative:）、模式提示词段落。
  - `lib/advanced/reply-modes/index.js` — 路由：`replyModeFor(core,key)` / `getModeImpl(mode)` / `evaluateWakeGate` 转发 / `advStateFor(core,key)` / `buildModePromptSections(core,key)`。
- 共用的小工具按用户要求**复制两份**（如 isQuestion 正则、概率哈希、wake-policy 硬直呼集合、时间工具），不再跨模式 import。
- `lib/modules/qq.js`：judge 相关（isJudgeWake 分支、continueJudgeReply、entry.judge 处理、recordJudgeRound）归 free；noActionLimit 归 conservative；`advState` 调用按 `replyModeFor(core,key)` 取对应状态。
- `lib/prompt-blocks.js`：`buildQQPrompt` 里的 convMode 分支删掉，改为调用 `free.buildPromptSections()` / `conservative.buildPromptSections()`（各自完整一份文案）。
- `lib/modules/qq-tools.js`：`qq_set_wake_config` 只 conservative；`qq_social_state` 按模式返回对应字段。
- `lib/settings-schema.js` / `lib/api-helpers.js` / `lib/config.js`：新字段、迁移、perGroup 校验。
- `client.js`：三张自定义卡片（按群回复模式卡片 + 自由 / 保守参数卡片）。
- 测试：新增 free / conservative / routing 测试；改现有模式测试与字段数断言。

### 3.6 测试计划

- 路由：默认、perGroup 覆盖、非法值回退、私聊。
- 隔离：改 free 的参数不影响 conservative，反之亦然；两套 state key 互不读写。
- free：每条普通群消息→判断轮；直呼→完整 prompt；10 分钟 10 次限流；reply 30s 冷却；每日花费上限；**不出现 5% 概率**（概率字段只在 conservative）。
- conservative：直呼 / 提问 / 5% / 关键词 / triggers / 手动 active；无自动 active；tokenGuard 等。
- 迁移：旧 config→新命名空间（幂等），旧 mode 值映射。
- settings：字段唯一、applySettingsPatch 能改新字段、perGroup 非法被拒。
- 全量 `tests/run-all.mjs`、eval、smoke，重载后实测。

### 3.7 风险 / 注意

- 改动面大（qq-gate 345 行 + qq.js 多处 + prompt-blocks + qq-tools + schema + tests）。
- 字段数增加、设置页变长（放高级区）。
- 迁移幂等；旧字段保留但不再显示。
- 两套 keywords 要分别维护（这是「隔离」的代价）。
- 切模式后的状态隔离策略要先定（是否把旧 qq:adv 状态给 conservative）。
- 「按群覆盖」需要校验输入（JSON 解析失败不要覆盖）。

## 四、待用户拍板（保守回复模式的规则，来自现有设置项）

### A. 哪些消息算「叫它」（唤醒触发，可多选）

| 规则 | 对应设置项 | 当前值 |
|---|---|---|
| @ 我 | wake.recommendedAtMention | 开 |
| 叫名字 | wake.recommendedNameMention | 开 |
| 拍一拍 | wake.recommendedPoke | 开 |
| 引用回复我 | （写死，无设置） | 开 |
| 命中唤醒关键词 | wake.recommendedKeywords | 开，18 个词 |
| 普通提问 ? / 吗 / 呢 | wake.recommendedQuestion | 开 |
| 随机概率 | wake.recommendedProbability | 0.05（5%） |
| 模型手动 triggers（等某人 / 等某词） | qq_set_wake_config | 有 |
| 模型手动 active（10 分钟） | qq_set_wake_config mode=active | 有 |
| 历史漏消息补醒 | history.wake | 开 |

### B. 限额 / 冷却（保守回复模式，沿用现值还是改？）

- tokenGuard.enabled 开
- 单会话每天最多醒 800
- 私聊每天最多醒 240
- 两次苏醒最小间隔 0 ms
- 直接点名绕过每日上限 开；绕过最小间隔 开
- 每分钟最多唤醒 5；每小时最多 100
- 每日费用上限 45 元；每群每日上限 关（0）
- 每次醒来最多发 0（不限）
- 无动作上限 3
- 收尾后冷却 20 分钟
- 本地唤醒判断 关（dry-run 开、拦垃圾 开、刚回过 0、频率窗口 0）
- 鱼群保护 关
- 忽略 # 刷屏指令 开

### C. 自由回复模式的参数

- 判断轮 10 分钟 10 次（现写死，要不要做成可调？）
- reply 后 30 秒冷却（现写死）
- 每日花费上限 45 元
- 直呼规则（@ / 名字 / 拍 / 引用 / 关键词）现在读 wake.*，拆开后用自己一套（是否照现在）
- 要不要也带收尾冷却、本地过滤、鱼群保护（现在 always 也受这些影响）

### D. 按群设置的形式（用户 2027-01-02 追加后改为卡片）

- ~~JSON 映射字段~~ → 改成「按群回复模式」卡片：自动列白名单群 + 每群下拉（见 3.2 / 八）
- ~~QQ 会话卡里每群一个下拉~~（取消）

## 五、用户已拍板（2027-01-02）

- **保守回复模式的唤醒规则（只保留这 6 条）**：
  1. @ 我
  2. 叫名字
  3. 拍一拍
  4. 引用回复我
  5. 5% 概率随机
  6. 历史漏消息补醒
  - **不要**：命中唤醒关键词、普通提问（?/吗/呢）、模型手动 triggers、模型手动 active。
  - 连带：conservative 不再读 recommendedKeywords / recommendedQuestion；不用 triggers / active / sleepUntil 状态；`qq_set_wake_config` 在 conservative 里没有意义（去掉）；【活跃期】【潜水 / 唤醒建议】提示词去掉。
- **自由回复模式参数**：独立一套、可调（判断轮窗口/次数、reply 冷却、每日费用、直呼/关键词）。
- **按群设置**：设置页「按群回复模式」卡片，自动列白名单群 + 每群下拉（用户 2027-01-02 追加）；不用手填 JSON。
- **保守模式的限额**：用户选择「我要改」→ 待用户给出要改的项和值（见下节）。

## 六、待确认（保守模式的限额）

当前值（用户说要改，等具体数字）：

| 项 | 当前 |
|---|---|
| tokenGuard.enabled | 开 |
| maxWakesPerDay（单会话每天最多醒） | 800 |
| privateMaxWakesPerDay（私聊每天最多醒） | 240 |
| minWakeGapMs（两次苏醒最小间隔） | 0 |
| directBypassGap（直呼绕过最小间隔） | 开 |
| directBypassDay（直呼绕过每日上限） | 开 |
| maxWakePerMinute / maxWakePerHour | 5 / 100 |
| maxDailyCostCNY（每日费用上限） | 45 元 |
| perGroupEnabled / perGroupDailyCostCNY | 关 / 0 |
| maxOutboundPerTurn（每次醒来最多发） | 0（不限） |
| noActionLimit（无动作上限） | 3 |
| closure.cooldownMs（收尾后冷却） | 1200000（20 分钟） |
| localFilterEnabled（本地唤醒判断） | 关（dry-run 开、拦垃圾 开、刚回过 0、频率窗口 0） |
| fishGuard.enabled（鱼群保护） | 关 |
| ignoreSpamCommands（忽略 # 刷屏指令） | 开 |

等用户逐项说要改什么（改哪几项、改成多少）。

## 七、最终参数（用户 2027-01-02 03:26 确认）

### 保守回复模式（conservative）

**唤醒规则（仅这些）**
- @ 我、叫名字、拍一拍、引用回复我
- **15% 概率随机**（0.05 → 0.15）
- 历史漏消息补醒

**限额 / 冷却**
- 单会话每天最多醒 **200**（原 800）
- 私聊每天最多醒 240
- 两次苏醒最小间隔 **5000 ms**（原 0）
- 每分钟 / 每小时最多唤醒 **5 / 30**（原 5 / 100）
- 鱼群保护 **开**（原关，用现有 fishGuard 参数）
- 其余按现值：每日费用上限 45 元；directBypassDay/Gap 开；perGroup 关；maxOutboundPerTurn 0；noActionLimit 3；收尾冷却 20 分钟；本地过滤 关；忽略 # 刷屏指令 开；historyWake 开
- **不要**：关键词、提问、手动 triggers、手动 active → `qq_set_wake_config` 删除，【活跃期】/【潜水 / 唤醒建议】提示词删除

### 自由回复模式（free）

- 每条非直呼群消息 → 判断轮（模型 reply/skip）
- 直呼（@ / 名字 / 拍 / 引用 / 关键词）→ 完整 prompt
- 判断轮 10 分钟 10 次；reply 后 30 秒冷却；每日 45 元
- 独立可调一套；**没有 5% 概率字段**

## 八、设置页结构（拟，三张卡片）

QQ 页从上到下三张卡片（client.js 自定义卡片，样式用现有 `scu-card`）：

1. **卡片「按群回复模式」**（`qqReplyModeCard`）
   - 顶部：默认回复模式下拉（自由回复模式 / 保守回复模式）→ `conversation.mode`
   - 白名单群列表：自动读 `qq.allowGroups`，**每个群单独一条**（有多少群就多少条，没有「选群」的下拉）：
     `群 985692982    [回复模式 ▼]` → `conversation.perGroup`
   - 行末的下拉选项：跟随默认 / 自由回复模式 / 保守回复模式
   - 白名单为空：提示「先在 QQ 白名单里加群」
2. **卡片「自由回复模式」**（`qqFreeModeCard`，`advanced.socialV2.free.*`）
   - 直呼：@ 我 / 叫名字 / 拍一拍 / 引用回复我（switch）、直呼关键词（list，沿用现 18 个词）
   - 判断轮窗口（ms）600000 / 窗口内最多判断轮 10 / reply 后冷却（ms）30000
   - 每日费用上限（元）45 / 每次醒来最多发 0 / 收尾冷却（ms）1200000
   - 本地过滤 6 项（默认关）
   - 鱼群保护 21 项（默认关）
   - 忽略 # 刷屏指令 / 历史漏消息补醒
3. **卡片「保守回复模式」**（`qqConservativeModeCard`，`advanced.socialV2.conservative.*`）
   - 直呼：@ 我 / 叫名字 / 拍一拍 / 引用回复我（switch）
   - 随机搭话概率 0.15
   - 单会话每天最多醒 200 / 私聊每天最多醒 240 / 两次苏醒最小间隔 5000
   - 直接点名绕过每日上限 / 绕过最小间隔（switch）
   - 每分钟 5 / 每小时 30
   - 每日费用上限 45 / 每群每日上限开关 + 金额
   - 每次醒来最多发 0 / 无动作上限 3 / 收尾冷却 1200000
   - 本地过滤 6 项（关）
   - 鱼群保护 21 项（开）
   - 忽略 # 刷屏指令 / 历史漏消息补醒

旧的 `wake.*` / `tokenGuard.*` / `closure.*` / `fishGuard.*` / `history.wake` / `ignoreSpamCommands` 设置项：迁完隐藏（值复制到两边），避免「改了旧项却没生效」。

实现提示：两张模式参数卡片直接复用 schema 的 field 定义 + 现有 `fieldRow()` 渲染（保证和设置页其它项一致）；在 `schemaTabView` 里把这两个组从「高级设置」折叠区拿出来，固定渲染成卡片（简易/高级模式都显示）。旧的「对话模式」schema 组（只有 mode 一个字段）被卡片取代。

**卡片 2 / 3 里是真正可编辑的设置控件**（不是只读展示）：switch 开关、number 数字输入框、list 关键词输入、textarea 等，和设置页其它字段一样可改；改完点页面统一「保存配置」生效（写入 `advanced.socialV2.free.*` / `advanced.socialV2.conservative.*`）。

## 九、代码拆分落点（拟）

| 文件 | 内容 |
|---|---|
| `lib/advanced/reply-modes/free.js` | 自由回复模式：直呼判定、judge gate、judgeRate、replyCooldown、dailyCost、buildJudgePrompt/parseJudgeVerdict、状态读写（`qq:free:<key>`）、提示词段 |
| `lib/advanced/reply-modes/conservative.js` | 保守回复模式：直呼判定、15% 概率、tokenGuard 预算、wake 限频、localFilter、fishGuard、状态读写（`qq:conservative:<key>`）、提示词段 |
| `lib/advanced/reply-modes/index.js` | 路由：`replyModeFor(core,key)`（perGroup → 全局 mode）、`evaluateWakeGate` 转发、按模式取 state |
| `lib/advanced/qq-gate.js` | 原混合实现拆除（保留兼容导出给测试/旧 import，或全部改 import） |
| `lib/modules/qq.js` | judge 相关归 free；noActionLimit 归 conservative；advState 按 key 的 mode 取 |
| `lib/prompt-blocks.js` | convMode 分支 → 调 `free.buildPromptSections()` / `conservative.buildPromptSections()`（各一份完整文案） |
| `lib/modules/qq-tools.js` | `qq_set_wake_config` 删除；`qq_social_state` 按模式返回 |
| `lib/settings-schema.js` | 新两组 + 对话模式组（含 perGroup）+ 删旧字段 |
| `lib/config.js` | 迁移 + 默认值 + mode 旧值映射（always→free, original→conservative）+ perGroup 归一 |
| `lib/api-helpers.js` | perGroup JSON 校验（群号纯数字，值 free/conservative） |
| `client.js` | 三张自定义卡片：按群回复模式（白名单群 + 下拉）、自由回复模式、保守回复模式 |
| tests | 新增 free / conservative / routing 测试；改现有 test-qq-conversation-modes、test-advanced、test-settings-schema（字段数 360 → 新值）等 |

**状态隔离**：`qq:adv:<key>` → `qq:free:<key>` + `qq:conservative:<key>`；老 `qq:adv:` 状态启动时按字段分给两边（或整份复制两份，字段不用的忽略）。

## 十、实施顺序

1. 设置 schema + config 迁移 + perGroup 校验
2. 拆 gate / state 成两个模式模块 + 路由
3. 接 qq.js / prompt-blocks / qq-tools
4. client.js 三张卡片（白名单群下拉 + 两个模式参数卡）
5. 测试：改旧 + 新增 → `run-all` + eval + smoke
6. 写 config（新字段）→ 重载 QQ → 线上验证
7. PROGRESS + commit
