# 旧 SurfCore 设置字段逐项附录（QQ / B站 / 分享）

来源：`docs/legacy-surfcore-fields.json`（从旧 SurfCore 设置页抽取）。本附录逐项保留原版中文标签、控件、选项与旧路径。是否恢复按主计划 `SETTINGS-ORIGINAL-PARITY-PLAN.md` 的排除规则。

控件类型：文本、密码、开关、数字、下拉、列表（逗号分隔）、多行文本、JSON、时间点列表。

# QQ 设置（208 项 / 20 组）

## 连接与身份（7 项）
> QQ 桥接 / DSH 连接

- **DSH 地址** — 文本；旧路径：`dsh.baseUrl`；说明：桥接连接本机 DSH 的 Web 地址
- **DSH token** — 密码；旧路径：`dsh.authToken`；说明：通常留空，由桥接自动发现
- **允许远程 DSH** — 开关；旧路径：`dsh.allowRemote`；说明：默认关；关掉只连本机
- **跟随 DSH 默认模型** — 开关；旧路径：`dsh.followDefaultModel`；说明：默认开；QQ 聊天/黑话学习跟随 Web GUI 的默认模型，关掉则用上面的 provider/model
- **一代 preset** — 文本；旧路径：`agentPreset`；说明：默认 qq-chat
- **工作区名称** — 文本；旧路径：`workspaceTitle`；说明：QQ 会话在 DSH 里的归组名
- **会话工作目录** — 文本；旧路径：`sessionCwd`；说明：留空用 surfcore 根目录

## SnowLuma（12 项）
> OneBot 网关；「一键启动」只在你点击时打开本机已安装的 SnowLuma 窗口，不安装、不部署、不代扫码

- **OneBot WebSocket** — 文本；旧路径：`snowluma.wsUrl`；说明：例如 ws://127.0.0.1:3001
- **OneBot HTTP** — 文本；旧路径：`snowluma.httpUrl`；说明：例如 http://127.0.0.1:3000（不能和 WS 同端口）
- **OneBot accessToken** — 密码；旧路径：`snowluma.accessToken`；说明：SnowLuma 里配置的 token
- **跟随自发现端点** — 开关；旧路径：`snowluma.followDiscoveredEndpoint`；说明：网关换端口时自动跟随
- **静默告警阈值（ms）** — 数字（60000~）；旧路径：`snowluma.silenceWarnMs`；说明：多久没事件包就警告
- **允许插件打开 SnowLuma** — 开关；旧路径：`snowluma.allowLaunch`；说明：默认关；开启后一键启动会弹出 SnowLuma 窗口，仍需你扫码
- **SnowLuma 安装目录** — 文本；旧路径：`snowluma.launcherPath`；说明：解压出来的根目录（里面有 app）；例如 D:/Tools/SnowLuma2
- **启动脚本（可选）** — 文本；旧路径：`snowluma.launchScript`；说明：留空自动找 安装目录\app\launcher.bat
- **SnowLuma home（app 目录）** — 文本；旧路径：`snowluma.homeDir`；说明：内含 config 的那个目录，一般是 安装目录 下的 app；填错会导致「检测不到」
- **控制台端口（可选）** — 数字（1~65535）；旧路径：`snowluma.webuiPort`；说明：留空自动读 config/runtime.json；读不到才回退 5100
- **控制台地址（可选）** — 文本；旧路径：`snowluma.webuiUrl`；说明：例如 http://127.0.0.1:5099；填了优先于端口
- **启动方式** — 下拉：隐藏 + 脱离 DSH（推荐）（detached） / 旧方式（可见窗口）（legacy）；旧路径：`snowluma.launchMode`；说明：detached=隐藏并脱离 DSH 进程树（推荐）；legacy=旧窗口，DSH 退出会一起结束

## 控制台（5 项）
> 桥接本地控制台

- **控制台端口** — 数字（1024~65535）；旧路径：`consolePort`；说明：默认 3100
- **控制台令牌** — 密码；旧路径：`consoleToken`；说明：留空 = 自动生成并保存到 state/console-token
- **收到消息的自动回复** — 文本；旧路径：`ackMessage`；说明：空字符串关闭
- **发送间隔（ms）** — 数字（0~）；旧路径：`sendDelayMs`；说明：防频率限制
- **提问/审批超时（ms）** — 数字（10000~）；旧路径：`questionTimeoutMs`；说明：默认 5 分钟

## 安全通知（1 项）
> 黑名单（deny.users / deny.groups / deny.private）在页面顶部的「QQ 黑名单」卡片里，这里不再重复输入框

- **安全拦截通知** — 开关；旧路径：`security.interceptNotify`；说明：拦截到敏感操作时通知管理员

## 人格与注入（1 项）
> 人格卡在「角色」页统一编辑

- **人格注入上限（字符）** — 数字（1000~20000）；旧路径：`role.maxInjectChars`；说明：1000~20000；默认 6000

## 一代仿真（reserved）（28 项）
> 文本自动转发 + [SILENT]

- **启用一代仿真** — 开关；旧路径：`social.enabled`
- **单条最大字数** — 数字（20~）；旧路径：`social.maxReplyChars`
- **必须回复关键词** — 列表（逗号分隔）；旧路径：`social.mustReplyKeywords`；说明：逗号分隔
- **上下文条数** — 数字（0~）；旧路径：`social.contextWindow`
- **普通消息触发概率** — 数字（0~1，步长 0.01）；旧路径：`social.triggerProbability`；说明：0~1
- **活跃检测最小间隔（ms）** — 数字；旧路径：`social.activeCheckMinMs`
- **活跃检测最大间隔（ms）** — 数字；旧路径：`social.activeCheckMaxMs`
- **空闲窗口（ms）** — 数字；旧路径：`social.idleWindowMs`
- **空闲重试概率** — 数字（0~1，步长 0.01）；旧路径：`social.idleRetryProbability`
- **主动搭话** — 开关；旧路径：`social.proactiveEnabled`
- **主动搭话空闲阈值（ms）** — 数字；旧路径：`social.proactiveIdleThresholdMs`
- **主动检查最小间隔（ms）** — 数字；旧路径：`social.proactiveCheckMinMs`
- **主动检查最大间隔（ms）** — 数字；旧路径：`social.proactiveCheckMaxMs`
- **主动搭话概率** — 数字（0~1，步长 0.01）；旧路径：`social.proactiveProbability`
- **回复延迟最小（ms）** — 数字；旧路径：`social.activeReplyDelayMinMs`
- **回复延迟最大（ms）** — 数字；旧路径：`social.activeReplyDelayMaxMs`
- **活跃时长限制** — 开关；旧路径：`social.activeDurationEnabled`
- **活跃时长最小（ms）** — 数字；旧路径：`social.activeDurationMinMs`
- **活跃时长最大（ms）** — 数字；旧路径：`social.activeDurationMaxMs`
- **跳过概率** — 数字（0~1，步长 0.01）；旧路径：`social.skipProbability`
- **放弃概率** — 数字（0~1，步长 0.01）；旧路径：`social.surrenderProbability`
- **空闲重试等待（ms）** — 数字；旧路径：`social.idleRetryWaitMs`
- **分条发送** — 开关；旧路径：`social.burstEnabled`
- **分条最小间隔（ms）** — 数字；旧路径：`social.burstIntervalMinMs`
- **分条最大间隔（ms）** — 数字；旧路径：`social.burstIntervalMaxMs`
- **长间隔概率** — 数字（0~1，步长 0.01）；旧路径：`social.longGapProbability`
- **长间隔最小（ms）** — 数字；旧路径：`social.longGapMinMs`
- **长间隔最大（ms）** — 数字；旧路径：`social.longGapMaxMs`

## 二代仿真（reserved2）（5 项）
> 工具化收发 + 自主潜水

- **启用二代仿真** — 开关；旧路径：`socialV2.enabled`
- **自动回复检查间隔（ms）** — 数字；旧路径：`socialV2.autoReplyCheckMs`
- **二代 preset** — 文本；旧路径：`socialV2.agentPreset`；说明：默认 qq-chat-v2
- **提供推荐值** — 开关；旧路径：`socialV2.provideRecommendations`
- **初始提示词上限（字符）** — 数字（100~8000）；旧路径：`socialV2.initialPromptMaxChars`；说明：100~8000

## 鱼群判定关键词（QQ）（7 项）
> 开头 / 中间 / 结尾任一命中即算鱼；默认 肥鱼 + 结尾 fish/鱼；群名关键词只收紧鱼窝阈值，不把人算鱼

- **鱼名开头词** — 列表（逗号分隔）；旧路径：`fishGuard.namePrefixes`；说明：逗号分隔；名字以这些词开头就算鱼（默认空，例如 DSH）
- **鱼名包含词** — 列表（逗号分隔）；旧路径：`fishGuard.nameContains`；说明：逗号分隔；名字里只要包含这些词就算鱼（默认 肥鱼，例如 吃白饭）
- **鱼名结尾词** — 列表（逗号分隔）；旧路径：`fishGuard.nameSuffixes`；说明：逗号分隔；默认 肥鱼,fish,鱼（最后一个字是鱼也算；接受极小概率误伤真人）
- **鱼窝群名包含词** — 列表（逗号分隔）；旧路径：`fishGuard.groupNameSuffixes`；说明：逗号分隔；群名包含这些词时收紧阈值（不把人算成鱼）
- **额外认定的鱼 QQ** — 列表（逗号分隔）；旧路径：`fishGuard.fishIds`；说明：逗号分隔；名字不像但确认是鱼时填这里
- **豁免昵称** — 列表（逗号分隔）；旧路径：`fishGuard.exemptNames`；说明：逗号分隔；人类用鱼名时不误伤
- **豁免 QQ** — 列表（逗号分隔）；旧路径：`fishGuard.exemptIds`；说明：逗号分隔

## 鱼群保护（QQ）（15 项）
> 多个同类角色同群时自动少说；只影响群聊自动参与，私聊/管理员不受影响；保存后重启 QQ 桥接生效

- **启用 QQ 鱼群保护** — 开关；旧路径：`fishGuard.enabled`；说明：关掉 = 永远按原逻辑参与
- **忽略 # 刷屏指令** — 开关；旧路径：`socialV2.ignoreSpamCommands`；说明：默认开；非主人发的 #sl 这类短指令不唤醒/不回复；@/引用/主人不受影响
- **统计窗口（ms）** — 数字（60000~）；旧路径：`fishGuard.windowMs`；说明：默认 600000（10 分钟）
- **触发后冷却（ms）** — 数字（60000~）；旧路径：`fishGuard.cooldownMs`；说明：默认 600000；冷却内只回直接叫它的人
- **多少条不同的鱼算泛滥** — 数字（2~20）；旧路径：`fishGuard.maxFish`；说明：默认 5（不同发送者）
- **连续多少条鱼消息算刷屏** — 数字（2~30）；旧路径：`fishGuard.maxConsecutiveFish`；说明：默认 5；至少要 2 条不同的鱼
- **单只鱼连续多少条才拦** — 数字（2~50）；旧路径：`fishGuard.singleFishMaxConsecutive`；说明：默认 5；想更宽松可调到 8
- **补充：鱼消息条数阈值** — 数字（2~）；旧路径：`fishGuard.maxFishMessages`；说明：默认 8；与占比同时命中才拦
- **补充：鱼消息占比阈值** — 数字（0~1，步长 0.05）；旧路径：`fishGuard.maxFishRatio`；说明：0~1；默认 0.6
- **补充：最少样本条数** — 数字（2~）；旧路径：`fishGuard.minSample`；说明：默认 8；样本太少不按占比判定
- **补充：至少几条不同的鱼** — 数字（1~）；旧路径：`fishGuard.minFishSendersForRatio`；说明：默认 2；防单鱼占比误判
- **鱼窝群的收紧阈值** — 数字（2~）；旧路径：`fishGuard.groupNestMaxFish`；说明：群名像鱼窝时，不同鱼≥3 就触发
- **指定鱼窝群号** — 列表（逗号分隔）；旧路径：`fishGuard.groupNestIds`；说明：逗号分隔；这些群直接按鱼窝收紧阈值
- **被直接叫到时放行** — 开关；旧路径：`fishGuard.bypassDirectAddress`；说明：默认开；只回一句，不主动展开
- **保护期内硬拦发送** — 开关；旧路径：`fishGuard.blockSends`；说明：默认开；防止 AI 趁冷却偷偷发

## Token 防爆破（9 项）
> 和鱼群守则同时生效：鱼群守则先拦，再按这里限制唤醒次数/单次发送条数；每日花费/额度已迁移到「Token 额度」页（按自然日，QQ/B站/总额分开管）

- **启用 Token 防爆破** — 开关；旧路径：`socialV2.tokenGuard.enabled`；说明：默认开；关掉 = 只按旧限频
- **单会话每天最多醒** — 数字（0~200）；旧路径：`socialV2.tokenGuard.maxWakesPerDay`；说明：默认 20；群聊；超过后不再唤醒
- **每会话额度（按群/按私聊）** — 开关；旧路径：`socialV2.tokenGuard.perGroupEnabled`；说明：默认关；开启后每个群或私聊单独计当日花费，防止一个大群把额度吃光
- **每会话每日上限（元）** — 数字（0~）；旧路径：`socialV2.tokenGuard.perGroupDailyCostCNY`；说明：默认 0=不限；例如 1.5 = 单个群/私聊每天最多花 ¥1.5，超了就只保留 @/私聊/引用等硬触发
- **私聊每天最多醒** — 数字（0~200）；旧路径：`socialV2.tokenGuard.privateMaxWakesPerDay`；说明：默认 10；私聊爆破先卡这里
- **回复后回访不占次数** — 开关；旧路径：`socialV2.tokenGuard.replyCheckFree`；说明：默认开；回完话的「他回没回」回访不算一次对话，不再吃掉每日次数（仍受 2 分钟间隔/小时限频/额度约束）
- **两次苏醒最小间隔（ms）** — 数字（0~3600000）；旧路径：`socialV2.tokenGuard.minWakeGapMs`；说明：默认 120000；普通消息再多也先合并
- **被 @/叫到时越过间隔** — 开关；旧路径：`socialV2.tokenGuard.directBypassGap`；说明：默认开；@、引用、叫名字、提问、拍一拍可立即唤醒；每日次数/额度上限仍生效
- **每次醒来最多发** — 数字（1~20）；旧路径：`socialV2.tokenGuard.maxOutboundPerTurn`；说明：默认 8 条；连续回 10 条仍会被硬拦

## 二代 · 唤醒与潜水（29 项）
> qq_set_wake_config 的边界

- **默认状态** — 下拉：潜水（diving） / 活跃（active）；旧路径：`socialV2.wake.defaultMode`；说明：diving / active
- **沉睡前必须观察** — 开关；旧路径：`socialV2.wake.preSleepWaitEnabled`
- **沉睡前观察时长（ms）** — 数字（10000~）；旧路径：`socialV2.wake.preSleepWaitMs`；说明：默认 300000
- **推荐无限期潜水** — 开关；旧路径：`socialV2.wake.recommendedDefaultInfinite`
- **潜水最短（ms）** — 数字；旧路径：`socialV2.wake.sleepMinMs`
- **潜水最长（ms；0=无限）** — 数字；旧路径：`socialV2.wake.sleepMaxMs`
- **推荐最短（ms）** — 数字；旧路径：`socialV2.wake.recommendedSleepMinMs`
- **推荐最长（ms）** — 数字；旧路径：`socialV2.wake.recommendedSleepMaxMs`
- **推荐普通消息概率** — 数字（0~1，步长 0.01）；旧路径：`socialV2.wake.recommendedProbability`
- **推荐唤醒关键词** — 列表（逗号分隔）；旧路径：`socialV2.wake.recommendedKeywords`；说明：逗号分隔
- **推荐 @ 唤醒** — 开关；旧路径：`socialV2.wake.recommendedAtMention`
- **推荐名字唤醒** — 开关；旧路径：`socialV2.wake.recommendedNameMention`
- **推荐提问唤醒** — 开关；旧路径：`socialV2.wake.recommendedQuestion`
- **推荐拍一拍唤醒** — 开关；旧路径：`socialV2.wake.recommendedPoke`
- **群聊合并窗口（ms）** — 数字（1000~）；旧路径：`socialV2.wake.batchWindowMs`；说明：默认 6000；触发后先等这么久，把连发的几条收进同一个包只醒一次
- **私聊合并窗口（ms）** — 数字（1000~）；旧路径：`socialV2.wake.batchWindowPrivateMs`；说明：默认 4000；私聊节奏快，太长会显得迟钝
- **@/叫名字/拍一拍窗口（ms）** — 数字（1000~）；旧路径：`socialV2.wake.batchWindowDirectMs`；说明：默认 3000；被点名要立刻应，别干等
- **本地唤醒判断（免费漏斗）** — 开关；旧路径：`socialV2.wake.localFilterEnabled`；说明：默认关。开启后先用 dry-run 统计，看看会拦掉多少条再切真拦；@/名字/拍一拍/私聊永不拦
- **只统计不拦（dry-run）** — 开关；旧路径：`socialV2.wake.localFilterDryRun`；说明：默认开；关掉才会真的拦下这些唤醒
- **拦垃圾消息** — 开关；旧路径：`socialV2.wake.localFilterJunk`；说明：纯表情/纯「6」「草」/纯标点不唤醒（消息留在未读里）
- **刚回过就不插话（ms）** — 数字（0~）；旧路径：`socialV2.wake.localFilterRecentReplyMs`；说明：0 = 关闭；例如 120000 = 两分钟内已经回过这个群，普通触发先不唤醒
- **唤醒频率窗口（ms）** — 数字（0~）；旧路径：`socialV2.wake.localFilterRateWindowMs`；说明：0 = 关闭；配合下一项，例如 600000（10 分钟）
- **窗口内最多唤醒几次** — 数字（0~）；旧路径：`socialV2.wake.localFilterRateMax`；说明：0 = 关闭；例如 3 = 10 分钟内已醒 3 次后普通触发不再唤醒
- **每分钟最多唤醒** — 数字（0~）；旧路径：`socialV2.wake.maxWakePerMinute`
- **每小时最多唤醒** — 数字（0~）；旧路径：`socialV2.wake.maxWakePerHour`
- **无动作上限** — 数字（0~）；旧路径：`socialV2.wake.noActionLimit`
- **启动补唤醒最多会话数** — 数字（1~20）；旧路径：`socialV2.wake.backlogMaxSessions`；说明：backlog 冷启动最贵；默认 3，避免重启后一次叫醒太多会话
- **唤醒配置提醒上限** — 数字（0~）；旧路径：`socialV2.wake.maxWakeConfigReminders`
- **推荐提示词** — 多行文本；旧路径：`socialV2.wake.recommendedHint`；说明：给模型的推荐说明

## 二代 · 回合形态与成本（4 项）
> 机器模式=一次唤醒一次请求（文本自动转发、不做工具循环）；峰时顺延=价格 ×2 的时段只做硬触发，后台任务推到谷时

- **回合形态** — 下拉：人类模式（agent）（human） / 机器模式（一问一答）（machine）；旧路径：`socialV2.engine.mode`；说明：human=现在这样（常驻 agent、有工具、有主动性）；machine=AstrBot 式：一次唤醒一次请求，文本由桥接自动转发，后台任务全停
- **提示词注入方式** — 下拉：全量注入（原逻辑）（full） / 增量注入（省 token）（incremental）；旧路径：`socialV2.inject.mode`；说明：full=原来的全量注入（每轮都带，保底不丢）；incremental=增量注入：首轮/新会话全量，续聊只发增量（更省 token，换模型不重发）
- **峰时顺延后台任务** — 开关；旧路径：`socialV2.cost.peakOffload`；说明：默认开：9-12、14-18 点（价格 ×2）不跑背景任务，也不概率唤醒
- **等待方式** — 下拉：模型等（现状）（model） / 桥接等（省 token）（bridge）；旧路径：`socialV2.wait.mode`；说明：model=模型在回合里调 qq_wait_for_messages 等；bridge=模型说完就结束回合，有新消息由桥接再叫醒（更省）

## 二代 · 对话收尾判断（6 项）
> 让每段对话有自然终点：判断该结束时不再补一句，而是记下收在哪、下次怎么接；不是潜水，被叫到/私聊仍会醒

- **启用对话收尾判断** — 开关；旧路径：`socialV2.closure.enabled`；说明：默认开；关掉后模型不会收到收尾建议，也不能调用 qq_close_conversation
- **收尾后软冷却（ms）** — 数字（60000~）；旧路径：`socialV2.closure.cooldownMs`；说明：默认 1200000（20 分钟）；只压普通概率唤醒/回复检查/主动机会，@/提问/私聊不受影响
- **对方还在问时拒绝收尾** — 开关；旧路径：`socialV2.closure.requireNoOpenQuestion`；说明：默认开；防止用「结束」逃避该回的问题
- **每次唤醒注入判断参数** — 开关；旧路径：`socialV2.closure.promptInWake`；说明：默认开；有近期对话时才注入，没对话不占 token
- **收尾摘要上限（字）** — 数字（20~500）；旧路径：`socialV2.closure.maxSummaryChars`；说明：默认 160
- **下次接法上限（字）** — 数字（10~300）；旧路径：`socialV2.closure.maxNextOpeningChars`；说明：默认 120

## 二代 · 上线补历史消息（5 项）
> 桥接/QQ 账号上线时，用 SnowLuma 的历史消息接口补看离线期间错过的白名单会话；默认开，保存后重启 QQ 桥接生效

- **每次上线补看历史消息** — 开关；旧路径：`socialV2.history.enabled`；说明：默认开；关掉后不请求历史接口
- **每个会话最多补几条** — 数字（1~100）；旧路径：`socialV2.history.limit`；说明：默认 30；历史接口按最新 N 条返回
- **只补最近多少分钟** — 数字（1~10080）；旧路径：`socialV2.history.maxAgeMinutes`；说明：默认 720（12 小时）
- **发现漏消息时主动醒一次** — 开关；旧路径：`socialV2.history.wake`；说明：默认开；关掉则只并入未读，等下次有人说话再看
- **也补私聊** — 开关；旧路径：`socialV2.history.includePrivate`；说明：默认开；只补白名单会话

## 二代 · 发送与节奏（14 项）

- **分条发送** — 开关；旧路径：`socialV2.send.burstEnabled`
- **单轮最多条数** — 数字（1~）；旧路径：`socialV2.send.burstMaxMessages`
- **分条最小间隔（ms）** — 数字；旧路径：`socialV2.send.burstIntervalMinMs`
- **分条最大间隔（ms）** — 数字；旧路径：`socialV2.send.burstIntervalMaxMs`
- **长间隔概率** — 数字（0~1，步长 0.01）；旧路径：`socialV2.send.longGapProbability`
- **长间隔最小（ms）** — 数字；旧路径：`socialV2.send.longGapMinMs`
- **长间隔最大（ms）** — 数字；旧路径：`socialV2.send.longGapMaxMs`
- **每分钟最多发送** — 数字（1~）；旧路径：`socialV2.send.maxSendPerMinute`
- **每小时最多发送** — 数字（1~）；旧路径：`socialV2.send.maxSendPerHour`
- **单条最大字符** — 数字（10~）；旧路径：`socialV2.send.maxMessageChars`
- **最大间隔（ms）** — 数字；旧路径：`socialV2.send.maxGapMs`
- **基础间隔（ms）** — 数字；旧路径：`socialV2.send.gapBaseMs`
- **每字追加间隔（ms）** — 数字；旧路径：`socialV2.send.gapPerCharMs`
- **节奏提示词** — 多行文本；旧路径：`socialV2.send.recommendedHint`；说明：给模型的分条建议

## 二代 · 等待与上下文（21 项）

- **默认等待（ms）** — 数字；旧路径：`socialV2.wait.defaultMs`
- **最短等待（ms）** — 数字；旧路径：`socialV2.wait.minMs`
- **最长等待（ms）** — 数字；旧路径：`socialV2.wait.maxMs`
- **默认静默（ms）** — 数字；旧路径：`socialV2.wait.defaultQuietMs`
- **新消息后最短静默（ms）** — 数字；旧路径：`socialV2.wait.minQuietAfterNewMs`
- **单次最多返回消息** — 数字（1~50）；旧路径：`socialV2.wait.maxBatchMessages`；说明：默认 20；群聊积压时只交付最近/最相关的一批，其余折叠
- **单次最多正文字符** — 数字（500~20000）；旧路径：`socialV2.wait.maxBatchChars`；说明：默认 4000；超出时折叠较旧消息
- **最近消息上限** — 数字；旧路径：`socialV2.context.recentLimit`
- **未读上限** — 数字；旧路径：`socialV2.context.unreadLimit`
- **上下文窗口** — 数字；旧路径：`socialV2.context.contextWindow`
- **唤醒时内联消息** — 开关；旧路径：`socialV2.context.inlineWakeMessages`
- **唤醒只带最近一窗（更早的未读折叠）** — 开关；旧路径：`socialV2.context.wakeFoldOld`；说明：开 = 从最近往回看；关 = 从最早未读开始塞（旧行为，积压时会先回老消息）
- **唤醒消息上限** — 数字；旧路径：`socialV2.context.wakeMessageLimit`
- **唤醒最近消息上限** — 数字；旧路径：`socialV2.context.wakeRecentLimit`
- **唤醒上下文最大字符** — 数字；旧路径：`socialV2.context.wakeMaxChars`
- **会话太长自动换新会话** — 开关；旧路径：`socialV2.context.rolloverEnabled`；说明：默认关。开启后当前上下文超过阈值会在下一轮换新会话；旧上下文不再续接，只靠交接摘要和记忆卡接上，可能出现遗忘或回答不连贯。确认理解后再开。
- **换会话阈值（当前上下文 token）** — 数字（0~）；旧路径：`socialV2.context.rolloverContextTokens`；说明：默认 500000；这一轮实际带进模型的上下文超过才换。0 = 不按 token 判断
- **换会话阈值（唤醒次数）** — 数字（0~）；旧路径：`socialV2.context.rolloverTurns`；说明：默认 0 = 不按次数；两个阈值谁先到都算
- **换会话时留交接** — 开关；旧路径：`socialV2.context.rolloverSummary`；说明：默认开。记忆卡每轮都注入，所以只补一句「刚才聊到哪」，不额外花模型调用
- **交接里带最近几句** — 数字（4~200）；旧路径：`socialV2.context.rolloverKeepRecent`；说明：默认 24
- **交接块字数上限** — 数字（120~4000）；旧路径：`socialV2.context.rolloverSummaryMaxChars`；说明：默认 700

## 二代 · 主动与反馈（10 项）

- **主动搭话** — 开关；旧路径：`socialV2.proactive.enabled`
- **检查最小间隔（ms）** — 数字；旧路径：`socialV2.proactive.checkIntervalMinMs`
- **检查最大间隔（ms）** — 数字；旧路径：`socialV2.proactive.checkIntervalMaxMs`
- **空闲阈值（ms）** — 数字；旧路径：`socialV2.proactive.idleThresholdMs`
- **主动概率** — 数字（0~1，步长 0.01）；旧路径：`socialV2.proactive.probability`
- **反馈最大字符** — 数字；旧路径：`socialV2.feedback.maxLength`
- **出错通知管理员** — 开关；旧路径：`socialV2.feedback.notifyOwnerOnError`
- **图片单条最大字节** — 数字；旧路径：`socialV2.media.maxBytes`
- **单张最大像素** — 数字；旧路径：`socialV2.media.maxPixels`
- **单条最多图片** — 数字（1~）；旧路径：`socialV2.media.maxCount`

## 群聊（chat 模式）（11 项）
> 只影响 chat 一代逐条回复；reserved2 的发言/唤醒在「二代仿真」「鱼群保护」「Token 防爆破」

- **群聊上下文条数** — 数字（0~100）；旧路径：`chat.contextMessages`；说明：默认 10；0=关闭
- **按群覆盖上下文** — JSON；旧路径：`chat.groupContextMessages`；说明：JSON：{"群号": 条数}
- **别人之间说话时过滤（chat 模式）** — 开关；旧路径：`chat.addressFilter.enabled`；说明：只影响 chat 逐条回复；reserved2 不用这个判定
- **别人互相说话时沉默概率（chat 模式）** — 数字（0~1，步长 0.01）；旧路径：`chat.addressFilter.silenceWhenAddressedToOther`；说明：0.4=40% 沉默、60% 插话；日志里的“不插话”可能来自这里，只在 chat 生效
- **群聊生物钟（chat 模式）** — 开关；旧路径：`chat.presence.enabled`；说明：只影响 chat 模式逐条回复；reserved2 用唤醒/鱼群/Token 判定，不用这个
- **每小时在线/看群占比（chat 模式）** — 数字（0~1，步长 0.01）；旧路径：`chat.presence.onlineShare`；说明：0.4=40% 在线、60% 不看群；只影响 chat；0=一直离线，1=一直在线
- **最短离线（ms，chat 模式）** — 数字；旧路径：`chat.presence.offlineMinMs`
- **被叫醒后在线窗口（ms，chat 模式）** — 数字；旧路径：`chat.presence.wakeWindowMs`
- **群聊主动搭话** — 开关；旧路径：`chat.proactive.enabled`
- **最小间隔（ms）** — 数字；旧路径：`chat.proactive.minIntervalMs`
- **最少消息数** — 数字（1~）；旧路径：`chat.proactive.minMessages`

## 黑话学习（8 项）

- **启用黑话学习** — 开关；旧路径：`slang.enabled`
- **触发提取的最少消息** — 数字（1~）；旧路径：`slang.extractMinMessages`
- **提取冷却（ms）** — 数字；旧路径：`slang.extractCooldownMs`
- **推断阈值** — 列表（逗号分隔）；旧路径：`slang.inferenceThresholds`；说明：逗号分隔，例如 2，4，8
- **每条注入上限** — 数字（0~）；旧路径：`slang.injectMax`
- **学习用 preset** — 文本；旧路径：`slang.learnerPreset`
- **学习工作区名称** — 文本；旧路径：`slang.workspaceTitle`
- **自动联网研究** — 开关；旧路径：`slang.autoResearch`

## 联网搜索（10 项）

- **搜索后端** — 下拉：auto（auto） / deepseek（deepseek） / bing（bing）；旧路径：`webSearch.provider`；说明：auto / deepseek / bing
- **凭据环境变量** — 文本；旧路径：`webSearch.apiKeyEnv`；说明：默认 DEEPSEEK_API_KEY
- **搜索 API Key** — 密码；旧路径：`webSearch.apiKey`；说明：不推荐写死；留 ******** 保持原值
- **搜索端点** — 文本；旧路径：`webSearch.baseURL`；说明：必须 https 且解析到公网
- **直连搜索端点** — 文本；旧路径：`webSearch.apiSearchURL`；说明：默认 https://api.deepseek.com/v1/tools；账号凭据只能发官方域名
- **搜索模型** — 文本；旧路径：`webSearch.model`
- **单次最多搜索** — 数字（1~）；旧路径：`webSearch.maxUses`
- **最大 token** — 数字（1~）；旧路径：`webSearch.maxTokens`
- **返回条数** — 数字（1~）；旧路径：`webSearch.maxResults`
- **超时（ms）** — 数字；旧路径：`webSearch.timeoutMs`

# B站设置（98 项 / 14 组）

## 她自己（只读）（2 项）
> 管理员（主人）的 QQ 与 B站 mid 在标签页顶部统一设置 →

- **她自己 mid** — 文本，只读；旧路径：`self.mid`；说明：只读（来自 cookie / nav）
- **她自己昵称** — 文本，只读；旧路径：`self.name`；说明：只读（来自 nav）

## 作息（4 项）
> 生物钟窗口

- **今晚不看的概率** — 数字（0~0.95，步长 0.01）；旧路径：`night.skipChance`；说明：0.3 = 三成；轻醒只结束当前 slot，不结束全天
- **单次初筛视频数** — 数字（1~20）；旧路径：`night.maxVideos`
- **每天最多醒来** — 数字（0~12）；旧路径：`night.maxWakesPerDay`；说明：0~12；C 模式：每窗至少 1 次，剩余按该时段评分分配
- **两次苏醒最小间隔（分钟）** — 数字（0~120）；旧路径：`night.minGapMin`；说明：默认 20；相邻窗口也按这个错开；太小会低质量空跑

## 口味（文本）（3 项）
> 逗号分隔；单个关键词的权重在下面「口味权重 / 一键抓取」里调

- **爱看** — 列表（逗号分隔）；旧路径：`preferences.like`；说明：逗号分隔；喂给选题器
- **不爱看** — 列表（逗号分隔）；旧路径：`preferences.dislike`；说明：逗号分隔
- **额外关键词** — 列表（逗号分隔）；旧路径：`preferences.keywords`；说明：逗号分隔；只扩大搜索，默认权重 0.75

## 分享（6 项）

- **开启分享** — 开关；旧路径：`share.enabled`；说明：关掉 = 只看不说
- **分享方式** — 下拉：发自己的动态（视频卡片）（dynamic） / 评论区 @ 你（comment） / B站私信（dm）；旧路径：`share.via`；说明：默认发自己的动态（视频卡片）；也可评论区 @ / B站私信
- **每天上限** — 数字（0~20）；旧路径：`quota.shareDaily`；说明：建议 ≤3；0 = 不分享
- **最低评分** — 数字（0~20）；旧路径：`share.minScore`；说明：0~20；不到就不发
- **沉默几天后降额** — 数字（0~）；旧路径：`share.silentAfterDays`
- **每天降多少** — 数字（0~）；旧路径：`share.decayPerDay`

## 互动与静默（2 项）
> 只看不说：关掉后不再评论/回复/搭话/发动态/分享/私信；仍会浏览、评分、写日记。额度里的 0 是“不限量”，不是关闭。

- **沉默逛 B 站（只看不说）** — 开关；旧路径：`interact.enabled`；说明：开 = 正常互动；关 = 只浏览、评分、写日记，不对外发言
- **只回复多少天内的评论** — 数字（0~365）；旧路径：`interact.maxCommentAgeDays`；说明：默认 14；0 = 不限（容易挖坟，不推荐）

## 额度（代码闸门）（9 项）
> 四本账的硬上限；0 = 不限量（不是关闭）。要沉默逛请用上面的「互动与静默」。保存后下一轮生效，不用重启 DSH。

- **普通评论 / 天** — 数字（0~200）；旧路径：`limits.daily`；说明：默认 30
- **回找我的人 / 天** — 数字（0~500）；旧路径：`limits.replyDaily`；说明：默认 50
- **主动搭话 / 天** — 数字（0~200）；旧路径：`limits.taDaily`；说明：默认 15
- **动态回复 / 类 / 天** — 数字（0~100）；旧路径：`limits.mineDaily`；说明：默认 10；四类各自算
- **动态回复 / 人 / 类 / 天** — 数字（0~20）；旧路径：`limits.minePerPerson`；说明：默认 1
- **任意两条发言间隔（分钟）** — 数字（0~120）；旧路径：`limits.globalMin`；说明：默认 2；0 = 不冷却
- **同一 UP 冷却（分钟）** — 数字（0~1440）；旧路径：`limits.perUpMin`；说明：默认 10
- **同一视频冷却（分钟）** — 数字（0~1440）；旧路径：`limits.perVideoMin`；说明：默认 60
- **同一条评论冷却（分钟）** — 数字（0~10080）；旧路径：`limits.perThreadMin`；说明：默认 1440（24 小时）

## 四类动态（22 项）
> 每类一天一条；时段从该类的点开始，到下一类启用的点为止。前缀留空 = 不加固定开头。

- **四类动态总开关** — 开关；旧路径：`dynamics.enabled`；说明：关掉 = 不再定时提醒发动态
- **任意两条动态间隔（分钟）** — 数字（5~240）；旧路径：`dynamics.gapMin`；说明：默认 30；5~240
- **一类 · 最高分视频 · 开关** — 开关；旧路径：`dynamics.kinds.best.enabled`
- **一类 · 最高分视频 · 时段（点）** — 数字（0~23）；旧路径：`dynamics.kinds.best.slot`；说明：0~23；从该点起，到下一类启用的点
- **一类 · 最高分视频 · 最短字数** — 数字（10~1000）；旧路径：`dynamics.kinds.best.minLen`
- **一类 · 最高分视频 · 最长字数** — 数字（20~2000）；旧路径：`dynamics.kinds.best.maxLen`
- **一类 · 最高分视频 · 固定开头** — 文本；旧路径：`dynamics.kinds.best.prefix`；说明：留空 = 不加前缀
- **二类 · 游戏 AI 二创 · 开关** — 开关；旧路径：`dynamics.kinds.game.enabled`
- **二类 · 游戏 AI 二创 · 时段（点）** — 数字（0~23）；旧路径：`dynamics.kinds.game.slot`；说明：0~23；从该点起，到下一类启用的点
- **二类 · 游戏 AI 二创 · 最短字数** — 数字（10~1000）；旧路径：`dynamics.kinds.game.minLen`
- **二类 · 游戏 AI 二创 · 最长字数** — 数字（20~2000）；旧路径：`dynamics.kinds.game.maxLen`
- **二类 · 游戏 AI 二创 · 固定开头** — 文本；旧路径：`dynamics.kinds.game.prefix`；说明：留空 = 不加前缀
- **三类 · 动漫 · 开关** — 开关；旧路径：`dynamics.kinds.anime.enabled`
- **三类 · 动漫 · 时段（点）** — 数字（0~23）；旧路径：`dynamics.kinds.anime.slot`；说明：0~23；从该点起，到下一类启用的点
- **三类 · 动漫 · 最短字数** — 数字（10~1000）；旧路径：`dynamics.kinds.anime.minLen`
- **三类 · 动漫 · 最长字数** — 数字（20~2000）；旧路径：`dynamics.kinds.anime.maxLen`
- **三类 · 动漫 · 固定开头** — 文本；旧路径：`dynamics.kinds.anime.prefix`；说明：留空 = 不加前缀
- **四类 · 游戏区 · 开关** — 开关；旧路径：`dynamics.kinds.gaming.enabled`
- **四类 · 游戏区 · 时段（点）** — 数字（0~23）；旧路径：`dynamics.kinds.gaming.slot`；说明：0~23；从该点起，到下一类启用的点
- **四类 · 游戏区 · 最短字数** — 数字（10~1000）；旧路径：`dynamics.kinds.gaming.minLen`
- **四类 · 游戏区 · 最长字数** — 数字（20~2000）；旧路径：`dynamics.kinds.gaming.maxLen`
- **四类 · 游戏区 · 固定开头** — 文本；旧路径：`dynamics.kinds.gaming.prefix`；说明：留空 = 不加前缀

## 鱼群判定关键词（B站）（6 项）
> 开头 / 中间 / 结尾任一命中即算鱼；默认 肥鱼 + 结尾 fish/鱼；只要评论者昵称命中就算，不涉及视频/UP 名

- **鱼名开头词** — 列表（逗号分隔）；旧路径：`fishGuard.namePrefixes`；说明：逗号分隔；名字以这些词开头就算鱼（默认空，例如 DSH）
- **鱼名包含词** — 列表（逗号分隔）；旧路径：`fishGuard.nameContains`；说明：逗号分隔；名字里只要包含这些词就算鱼（默认 肥鱼，例如 吃白饭）
- **鱼名结尾词** — 列表（逗号分隔）；旧路径：`fishGuard.nameSuffixes`；说明：逗号分隔；默认 肥鱼,fish,鱼（最后一个字是鱼也算；接受极小概率误伤真人）
- **额外认定的鱼 mid** — 列表（逗号分隔）；旧路径：`fishGuard.extraFishMids`；说明：逗号分隔；改名了也能认出来（B站 mid）
- **豁免昵称** — 列表（逗号分隔）；旧路径：`fishGuard.exemptNames`；说明：逗号分隔
- **豁免 mid** — 列表（逗号分隔）；旧路径：`fishGuard.exemptMids`；说明：逗号分隔；主人/自己会被代码强制排除

## 鱼群保护（B站）（22 项）
> 评论区鱼太多就不发新楼层；优先回鱼；给鱼点赞（只拦她自己决定的发言，下一轮醒来生效）

- **启用 B站鱼群保护** — 开关；旧路径：`fishGuard.enabled`；说明：关掉 = 永远发新楼层
- **取样顶层评论数** — 数字（5~100）；旧路径：`fishGuard.sampleSize`；说明：默认 40；看最近/最热由接口排序决定
- **多少条鱼的楼层算泛滥** — 数字（1~50）；旧路径：`fishGuard.maxFishTopLevel`；说明：默认 3
- **多少个鱼账号算泛滥** — 数字（1~50）；旧路径：`fishGuard.maxFishMids`；说明：默认 3；防同一只鱼刷很多楼层
- **鱼楼层占比阈值** — 数字（0~1，步长 0.05）；旧路径：`fishGuard.maxFishRatio`；说明：0~1；默认 0.4
- **占比判定最少样本** — 数字（2~100）；旧路径：`fishGuard.minSample`；说明：默认 8
- **同时取热度序样本** — 开关；旧路径：`fishGuard.includeHotSample`；说明：默认开；时间序+热度序去重，降低采样偏差
- **聚拢：改成回鱼** — 开关；旧路径：`fishGuard.gatherEnabled`；说明：鱼太多时把想说的话变成对鱼评论的回复
- **每次醒来强制聚拢** — 开关；旧路径：`fishGuard.forceGather`；说明：默认开；鱼群泛滥时就算没有满足条件的鱼楼，也强行挑一条回（仍受额度/冷却）
- **只回回复少的鱼楼** — 数字（0~100）；旧路径：`fishGuard.gatherMaxReplies`；说明：默认 ≤6 条回复
- **鱼楼里鱼回复太多就跳过** — 数字（0~50）；旧路径：`fishGuard.gatherMaxFishReplies`；说明：默认 >2 条鱼回复不挤进去，防鱼群串
- **只回多新的鱼楼（小时）** — 数字（1~）；旧路径：`fishGuard.gatherMaxAgeHours`；说明：默认 72；太旧的不打扰
- **同一鱼楼冷却（小时）** — 数字（0~）；旧路径：`fishGuard.gatherCooldownHours`；说明：默认 12；避免反复回同一条
- **点赞机制** — 开关；旧路径：`fishGuard.likeEnabled`；说明：给鱼的楼层/楼里的鱼回复点赞
- **每天最多点赞** — 数字（0~200）；旧路径：`fishGuard.maxLikesPerDay`；说明：默认 6；避免像刷赞
- **每次最多点赞** — 数字（0~50）；旧路径：`fishGuard.maxLikesPerRun`；说明：默认 4
- **也赞楼里的鱼回复** — 开关；旧路径：`fishGuard.likeFishReplies`；说明：默认开；让整楼的鱼一起被顶上去
- **发完评论等多久再点赞** — 数字（0~120000）；旧路径：`fishGuard.likeAfterCommentMs`；说明：默认 12000ms；刚发完就点容易被风控
- **两次点赞最小间隔（ms）** — 数字（0~30000）；旧路径：`fishGuard.likeGapMinMs`；说明：默认 1500；随机间隔更像真人
- **两次点赞最大间隔（ms）** — 数字（0~60000）；旧路径：`fishGuard.likeGapMaxMs`；说明：默认 4000
- **点赞失败后冷却（小时）** — 数字（0~）；旧路径：`fishGuard.failedLikeCooldownHours`；说明：默认 24；同一个 rpid 失败过就先跳过
- **风控失败冷却（分钟）** — 数字（1~）；旧路径：`fishGuard.failCooldownMinutes`；说明：默认 60；遇到 -509/12015 等码自动停手

## B站 会话权限（1 项）
> 只影响她自己的 DSH 会话（bili-whale-*），不影响 QQ 桥接；改完下一次 tick 生效

- **会话权限** — 下拉：完全访问（推荐，能跑工具）（danger-full-access） / 仅工作区（更安全，可能跑不了命令）（workspace-write）；旧路径：`agent.sandbox`；说明：danger-full-access = 定时醒来能跑 bili.mjs（推荐；C:\Users\Mieksido 用 workspace-write 会因 WRITE_OWNER 起不了命令）；workspace-write = 更安全但可能什么都跑不了

## 倾听（别人找她）（10 项）

- **评论区监听** — 开关；旧路径：`listen.comment`
- **检查间隔（秒）** — 数字（60~）；旧路径：`listen.commentIntervalSec`；说明：建议 ≥300
- **监听范围** — 下拉：回复 + @（both） / 只回复我（reply）；旧路径：`listen.scope`；说明：回复我的 / 回复+@
- **同一个人最多回一条** — 开关；旧路径：`listen.oncePerPerson`；说明：30 天内只回一次
- **全天监听** — 开关；旧路径：`listen.allDay`；说明：关掉 = 只在她醒着的窗口里回
- **私信监听** — 开关；旧路径：`listen.dm`；说明：有私信就叫醒她
- **私信监听范围** — 下拉：只认主人（owner） / 谁找她都回（all）；旧路径：`listen.dmScope`；说明：只认主人 / 谁找她都回
- **直播间监听** — 开关；旧路径：`listen.live`
- **直播间房间号** — 文本；旧路径：`listen.liveRoom`；说明：留空 = 不蹲直播
- **直播间只回** — 下拉：只回主人（owner） / 只回艾特她的（mention）；旧路径：`listen.liveScope`；说明：只回主人 / 只回艾特她的

## 日记与推送（7 项）

- **推送日记摘要** — 开关；旧路径：`diary.push`；说明：日记照写；只控制推不推
- **写日记（锁定开）** — 开关，只读；旧路径：`diary.enabled`；说明：旧版本可关；现在照写不可关
- **推送方式** — 下拉：不推送（none） / 桌面通知（desktop） / QQ 私聊管理员（qq） / Webhook（webhook） / 自定义命令（command）；旧路径：`notify.type`；说明：不推送 / 桌面通知 / QQ 私聊 / Webhook / 自定义命令
- **Webhook 地址** — 文本；旧路径：`notify.url`；说明：飞书/钉钉/企业微信/QQ机器人
- **模板** — 下拉：纯文本（text） / markdown（markdown）；旧路径：`notify.template`；说明：纯文本 / markdown
- **自定义命令** — 文本；旧路径：`notify.cmd`；说明：可执行文件；消息自动作为最后一个参数
- **命令参数** — JSON；旧路径：`notify.args`；说明：JSON 数组

## B站 视频缓存（3 项）
> watch-video / debrief / subtitles 共用的 shots 目录；默认保留 7 天。原片默认抽完即删，需要重抽时用 --keep-mp4。

- **缓存目录** — 文本；旧路径：`shots.dir`；说明：留空 = <DSH_HOME>/shots；也可以填绝对路径
- **保留天数** — 数字（0~）；旧路径：`shots.retentionDays`；说明：默认 7；0 = 不按天清理
- **总大小上限（MB）** — 数字（0~）；旧路径：`shots.maxMB`；说明：0 = 不限；超出后从最旧文件开始清

## 工具链（1 项）

- **bili.mjs 路径** — 文本；旧路径：`toolsPath`；说明：留空 = 用合体插件自带的 tools/

# QQ ↔ B站 分享（9 项）

- **启用 B站 桥接** — 开关；旧路径：`biliBridge.enabled`
- **启用定时视频分享** — 开关；旧路径：`biliBridge.share.enabled`；说明：每天按下面的时间点给群发 B站 视频卡片
- **分享时间点** — 时间点列表；旧路径：`biliBridge.share.times`；说明：HH:MM，逗号分隔；默认 07/11/13/15/17/19/21/23
- **只发这些群** — 列表（逗号分隔）；旧路径：`biliBridge.share.groups`；说明：留空 = 跟随 allow.groups
- **卡片到短评的间隔（ms）** — 数字（0~60000）；旧路径：`biliBridge.share.gapMs`；说明：默认 4000
- **分享形式** — 下拉：文本链接（推荐）（text） / 小程序卡片（已下架，不推荐）（miniapp） / 不发卡片（链接由短评带）（off）；旧路径：`biliBridge.share.cardMode`；说明：文本链接 = 标题 + 链接两条消息（推荐：QQ 不显示第三方卡片，会提示「发送者版本过低」）；小程序卡片点了会提示「小程序已下架」
- **B站新动态同步到 QQ** — 开关；旧路径：`biliBridge.dynamics.enabled`
- **动态轮询间隔（ms）** — 数字（60000~3600000）；旧路径：`biliBridge.dynamics.pollIntervalMs`；说明：默认 180000（3 分钟）
- **动态只发这些群** — 列表（逗号分隔）；旧路径：`biliBridge.dynamics.groups`；说明：留空 = 跟随 allow.groups

## 原版字段统计

- QQ：208 项 / 20 组
- B站：98 项 / 14 组
- QQ ↔ B站 分享：9 项
- 合计：315 项
