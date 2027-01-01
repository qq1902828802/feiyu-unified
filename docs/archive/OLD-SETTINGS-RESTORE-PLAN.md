# 旧 SurfCore / 桌宠设置恢复最终方案（详细字段清单）

判定规则：当前新插件代码**实际读取并执行**的功能 = 已写入 → 照搬旧字段；只存在于旧页面、没有新后端 = 未写入 → 从设置页删除。旧标签/提示/选项尽量原样保留。

## 汇总

- 旧 QQ_FIELDS：20 组 208 项；保留 9 项（另有 allow 白名单/ownerQQ/allowAllWhenEmpty 等旧顶部字段已在现有 schema）
- 旧 BILI_FIELDS：14 组 98 项；保留 21 项（另有 night.windows 自定义编辑器 1 项）
- 旧 QQ_BILI_SHARE_FIELDS：9 项；旧 biliBridge 定时分享/动态同步未写入 → 全部删除
- 旧桌宠插件（dshpet-dshwe）设置：vendor Host 已加载，全部照搬进桌宠标签
- 旧 SurfCore 其他标签：语音/记忆/目的/对齐/扩展/旧 PetTab 多数未写入 → 删除；保留项见下文

## QQ / SnowLuma 保留并照搬

| 旧路径 | 旧标签 | 新位置 |
| --- | --- | --- |
| agentPreset | 一代 preset | QQ → 高级设置 → 会话与工作区 → qq.agentPreset |
| workspaceTitle | 工作区名称 | QQ → 高级设置 → 会话与工作区 → qq.workspaceTitle |
| sessionCwd | 会话工作目录 | QQ → 高级设置 → 会话与工作区 → qq.workspacePath |
| snowluma.wsUrl | OneBot WebSocket | SnowLuma → 常用设置 → qq.wsUrl |
| snowluma.httpUrl | OneBot HTTP | SnowLuma → 常用设置 → qq.httpUrl |
| snowluma.accessToken | OneBot accessToken | SnowLuma → 常用设置 → qq.accessToken |
| snowluma.allowLaunch | 允许插件打开 SnowLuma | SnowLuma → 常用设置 → qq.autoStartSnowLuma |
| snowluma.launcherPath | SnowLuma 安装目录 | SnowLuma → 常用设置 → qq.snowlumaLauncher |
| snowluma.homeDir | SnowLuma home（app 目录） | SnowLuma → 常用设置 → qq.snowlumaHome |

另外旧 QQ 顶部字段：`ownerQQ` → qq.ownerQQ；`allow.private` → qq.allowPrivate；`allow.groups` → qq.allowGroups；`allowAllWhenEmpty` → qq.allowAllWhenEmpty。`deny.*` 黑名单未写入 → 删除。

## B站 保留并照搬

| 旧路径 | 旧标签 | 新位置 |
| --- | --- | --- |
| night.windows | 作息窗口 | B站 → 高级设置 → 作息与分享 → biliConfig.night.windows |
| self.mid | 她自己 mid | B站 → 高级设置 → 身份（只读） |
| self.name | 她自己昵称 | B站 → 高级设置 → 身份（只读） |
| night.minGapMin | 两次苏醒最小间隔（分钟） | B站 → 高级设置 → 作息与分享 → biliConfig.night.minGapMin |
| share.enabled | 开启分享 | B站 → 高级设置 → 作息与分享 → biliConfig.share.enabled |
| quota.shareDaily | 每天上限 | B站 → 高级设置 → 作息与分享 → biliConfig.quota.shareDaily |
| share.minScore | 最低评分 | B站 → 高级设置 → 作息与分享 → biliConfig.share.minScore |
| share.silentAfterDays | 沉默几天后降额 | B站 → 高级设置 → 作息与分享 → biliConfig.share.silentAfterDays |
| interact.enabled | 沉默逛 B 站（只看不说） | B站 → 高级设置 → 互动与额度 → biliConfig.interact.enabled |
| interact.maxCommentAgeDays | 只回复多少天内的评论 | B站 → 高级设置 → 互动与额度 → biliConfig.interact.maxCommentAgeDays |
| limits.daily | 普通评论 / 天 | B站 → 高级设置 → 互动与额度 → biliConfig.limits.daily |
| limits.replyDaily | 回找我的人 / 天 | B站 → 高级设置 → 互动与额度 → biliConfig.limits.replyDaily |
| limits.taDaily | 主动搭话 / 天 | B站 → 高级设置 → 互动与额度 → biliConfig.limits.taDaily |
| limits.mineDaily | 动态回复 / 类 / 天 | B站 → 高级设置 → 互动与额度 → biliConfig.limits.mineDaily |
| limits.minePerPerson | 动态回复 / 人 / 类 / 天 | B站 → 高级设置 → 互动与额度 → biliConfig.limits.minePerPerson |
| limits.globalMin | 任意两条发言间隔（分钟） | B站 → 高级设置 → 互动与额度 → biliConfig.limits.globalMin |
| limits.perUpMin | 同一 UP 冷却（分钟） | B站 → 高级设置 → 互动与额度 → biliConfig.limits.perUpMin |
| limits.perVideoMin | 同一视频冷却（分钟） | B站 → 高级设置 → 互动与额度 → biliConfig.limits.perVideoMin |
| limits.perThreadMin | 同一条评论冷却（分钟） | B站 → 高级设置 → 互动与额度 → biliConfig.limits.perThreadMin |
| shots.dir | 缓存目录 | B站 → 高级设置 → 视频缓存 → biliConfig.shots.dir |
| shots.retentionDays | 保留天数 | B站 → 高级设置 → 视频缓存 → biliConfig.shots.retentionDays |
| shots.maxMB | 总大小上限（MB） | B站 → 高级设置 → 视频缓存 → biliConfig.shots.maxMB |

## QQ 删除组（未写入）

- 连接与身份（4/7 项删除）
- SnowLuma（6/12 项删除）
- 控制台（5/5 项删除）
- 安全通知（1/1 项删除）
- 人格与注入（1/1 项删除）
- 一代仿真（reserved）（28/28 项删除）
- 二代仿真（reserved2）（5/5 项删除）
- 鱼群判定关键词（QQ）（7/7 项删除）
- 鱼群保护（QQ）（15/15 项删除）
- Token 防爆破（9/9 项删除）
- 二代 · 唤醒与潜水（29/29 项删除）
- 二代 · 回合形态与成本（4/4 项删除）
- 二代 · 对话收尾判断（6/6 项删除）
- 二代 · 上线补历史消息（5/5 项删除）
- 二代 · 发送与节奏（14/14 项删除）
- 二代 · 等待与上下文（21/21 项删除）
- 二代 · 主动与反馈（10/10 项删除）
- 群聊（chat 模式）（11/11 项删除）
- 黑话学习（8/8 项删除）
- 联网搜索（10/10 项删除）

## B站 删除组（未写入）

- 作息（3/4 项删除）
- 口味（文本）（3/3 项删除）
- 分享（2/6 项删除）
- 四类动态（22/22 项删除）
- 鱼群判定关键词（B站）（6/6 项删除）
- 鱼群保护（B站）（22/22 项删除）
- B站 会话权限（1/1 项删除）
- 倾听（别人找她）（10/10 项删除）
- 日记与推送（7/7 项删除）
- 工具链（1/1 项删除）

## 详细逐项状态

### QQ_FIELDS 208 项


#### 连接与身份

| 状态 | 旧路径 | 旧标签 | 类型 | 新位置 |
| --- | --- | --- | --- | --- |
| 删除 | dsh.baseUrl | DSH 地址 | text | — |
| 删除 | dsh.authToken | DSH token | password | — |
| 删除 | dsh.allowRemote | 允许远程 DSH | switch | — |
| 删除 | dsh.followDefaultModel | 跟随 DSH 默认模型 | switch | — |
| 保留 | agentPreset | 一代 preset | text | QQ → 高级设置 → 会话与工作区 → qq.agentPreset |
| 保留 | workspaceTitle | 工作区名称 | text | QQ → 高级设置 → 会话与工作区 → qq.workspaceTitle |
| 保留 | sessionCwd | 会话工作目录 | text | QQ → 高级设置 → 会话与工作区 → qq.workspacePath |

#### SnowLuma

| 状态 | 旧路径 | 旧标签 | 类型 | 新位置 |
| --- | --- | --- | --- | --- |
| 保留 | snowluma.wsUrl | OneBot WebSocket | text | SnowLuma → 常用设置 → qq.wsUrl |
| 保留 | snowluma.httpUrl | OneBot HTTP | text | SnowLuma → 常用设置 → qq.httpUrl |
| 保留 | snowluma.accessToken | OneBot accessToken | password | SnowLuma → 常用设置 → qq.accessToken |
| 删除 | snowluma.followDiscoveredEndpoint | 跟随自发现端点 | switch | — |
| 删除 | snowluma.silenceWarnMs | 静默告警阈值（ms） | number | — |
| 保留 | snowluma.allowLaunch | 允许插件打开 SnowLuma | switch | SnowLuma → 常用设置 → qq.autoStartSnowLuma |
| 保留 | snowluma.launcherPath | SnowLuma 安装目录 | text | SnowLuma → 常用设置 → qq.snowlumaLauncher |
| 删除 | snowluma.launchScript | 启动脚本（可选） | text | — |
| 保留 | snowluma.homeDir | SnowLuma home（app 目录） | text | SnowLuma → 常用设置 → qq.snowlumaHome |
| 删除 | snowluma.webuiPort | 控制台端口（可选） | number | — |
| 删除 | snowluma.webuiUrl | 控制台地址（可选） | text | — |
| 删除 | snowluma.launchMode | 启动方式 | select | — |

#### 控制台

| 状态 | 旧路径 | 旧标签 | 类型 | 新位置 |
| --- | --- | --- | --- | --- |
| 删除 | consolePort | 控制台端口 | number | — |
| 删除 | consoleToken | 控制台令牌 | password | — |
| 删除 | ackMessage | 收到消息的自动回复 | text | — |
| 删除 | sendDelayMs | 发送间隔（ms） | number | — |
| 删除 | questionTimeoutMs | 提问/审批超时（ms） | number | — |

#### 安全通知

| 状态 | 旧路径 | 旧标签 | 类型 | 新位置 |
| --- | --- | --- | --- | --- |
| 删除 | security.interceptNotify | 安全拦截通知 | switch | — |

#### 人格与注入

| 状态 | 旧路径 | 旧标签 | 类型 | 新位置 |
| --- | --- | --- | --- | --- |
| 删除 | role.maxInjectChars | 人格注入上限（字符） | number | — |

#### 一代仿真（reserved）

| 状态 | 旧路径 | 旧标签 | 类型 | 新位置 |
| --- | --- | --- | --- | --- |
| 删除 | social.enabled | 启用一代仿真 | switch | — |
| 删除 | social.maxReplyChars | 单条最大字数 | number | — |
| 删除 | social.mustReplyKeywords | 必须回复关键词 | list | — |
| 删除 | social.contextWindow | 上下文条数 | number | — |
| 删除 | social.triggerProbability | 普通消息触发概率 | number | — |
| 删除 | social.activeCheckMinMs | 活跃检测最小间隔（ms） | number | — |
| 删除 | social.activeCheckMaxMs | 活跃检测最大间隔（ms） | number | — |
| 删除 | social.idleWindowMs | 空闲窗口（ms） | number | — |
| 删除 | social.idleRetryProbability | 空闲重试概率 | number | — |
| 删除 | social.proactiveEnabled | 主动搭话 | switch | — |
| 删除 | social.proactiveIdleThresholdMs | 主动搭话空闲阈值（ms） | number | — |
| 删除 | social.proactiveCheckMinMs | 主动检查最小间隔（ms） | number | — |
| 删除 | social.proactiveCheckMaxMs | 主动检查最大间隔（ms） | number | — |
| 删除 | social.proactiveProbability | 主动搭话概率 | number | — |
| 删除 | social.activeReplyDelayMinMs | 回复延迟最小（ms） | number | — |
| 删除 | social.activeReplyDelayMaxMs | 回复延迟最大（ms） | number | — |
| 删除 | social.activeDurationEnabled | 活跃时长限制 | switch | — |
| 删除 | social.activeDurationMinMs | 活跃时长最小（ms） | number | — |
| 删除 | social.activeDurationMaxMs | 活跃时长最大（ms） | number | — |
| 删除 | social.skipProbability | 跳过概率 | number | — |
| 删除 | social.surrenderProbability | 放弃概率 | number | — |
| 删除 | social.idleRetryWaitMs | 空闲重试等待（ms） | number | — |
| 删除 | social.burstEnabled | 分条发送 | switch | — |
| 删除 | social.burstIntervalMinMs | 分条最小间隔（ms） | number | — |
| 删除 | social.burstIntervalMaxMs | 分条最大间隔（ms） | number | — |
| 删除 | social.longGapProbability | 长间隔概率 | number | — |
| 删除 | social.longGapMinMs | 长间隔最小（ms） | number | — |
| 删除 | social.longGapMaxMs | 长间隔最大（ms） | number | — |

#### 二代仿真（reserved2）

| 状态 | 旧路径 | 旧标签 | 类型 | 新位置 |
| --- | --- | --- | --- | --- |
| 删除 | socialV2.enabled | 启用二代仿真 | switch | — |
| 删除 | socialV2.autoReplyCheckMs | 自动回复检查间隔（ms） | number | — |
| 删除 | socialV2.agentPreset | 二代 preset | text | — |
| 删除 | socialV2.provideRecommendations | 提供推荐值 | switch | — |
| 删除 | socialV2.initialPromptMaxChars | 初始提示词上限（字符） | number | — |

#### 鱼群判定关键词（QQ）

| 状态 | 旧路径 | 旧标签 | 类型 | 新位置 |
| --- | --- | --- | --- | --- |
| 删除 | fishGuard.namePrefixes | 鱼名开头词 | list | — |
| 删除 | fishGuard.nameContains | 鱼名包含词 | list | — |
| 删除 | fishGuard.nameSuffixes | 鱼名结尾词 | list | — |
| 删除 | fishGuard.groupNameSuffixes | 鱼窝群名包含词 | list | — |
| 删除 | fishGuard.fishIds | 额外认定的鱼 QQ | list | — |
| 删除 | fishGuard.exemptNames | 豁免昵称 | list | — |
| 删除 | fishGuard.exemptIds | 豁免 QQ | list | — |

#### 鱼群保护（QQ）

| 状态 | 旧路径 | 旧标签 | 类型 | 新位置 |
| --- | --- | --- | --- | --- |
| 删除 | fishGuard.enabled | 启用 QQ 鱼群保护 | switch | — |
| 删除 | socialV2.ignoreSpamCommands | 忽略 # 刷屏指令 | switch | — |
| 删除 | fishGuard.windowMs | 统计窗口（ms） | number | — |
| 删除 | fishGuard.cooldownMs | 触发后冷却（ms） | number | — |
| 删除 | fishGuard.maxFish | 多少条不同的鱼算泛滥 | number | — |
| 删除 | fishGuard.maxConsecutiveFish | 连续多少条鱼消息算刷屏 | number | — |
| 删除 | fishGuard.singleFishMaxConsecutive | 单只鱼连续多少条才拦 | number | — |
| 删除 | fishGuard.maxFishMessages | 补充：鱼消息条数阈值 | number | — |
| 删除 | fishGuard.maxFishRatio | 补充：鱼消息占比阈值 | number | — |
| 删除 | fishGuard.minSample | 补充：最少样本条数 | number | — |
| 删除 | fishGuard.minFishSendersForRatio | 补充：至少几条不同的鱼 | number | — |
| 删除 | fishGuard.groupNestMaxFish | 鱼窝群的收紧阈值 | number | — |
| 删除 | fishGuard.groupNestIds | 指定鱼窝群号 | list | — |
| 删除 | fishGuard.bypassDirectAddress | 被直接叫到时放行 | switch | — |
| 删除 | fishGuard.blockSends | 保护期内硬拦发送 | switch | — |

#### Token 防爆破

| 状态 | 旧路径 | 旧标签 | 类型 | 新位置 |
| --- | --- | --- | --- | --- |
| 删除 | socialV2.tokenGuard.enabled | 启用 Token 防爆破 | switch | — |
| 删除 | socialV2.tokenGuard.maxWakesPerDay | 单会话每天最多醒 | number | — |
| 删除 | socialV2.tokenGuard.perGroupEnabled | 每会话额度（按群/按私聊） | switch | — |
| 删除 | socialV2.tokenGuard.perGroupDailyCostCNY | 每会话每日上限（元） | number | — |
| 删除 | socialV2.tokenGuard.privateMaxWakesPerDay | 私聊每天最多醒 | number | — |
| 删除 | socialV2.tokenGuard.replyCheckFree | 回复后回访不占次数 | switch | — |
| 删除 | socialV2.tokenGuard.minWakeGapMs | 两次苏醒最小间隔（ms） | number | — |
| 删除 | socialV2.tokenGuard.directBypassGap | 被 @/叫到时越过间隔 | switch | — |
| 删除 | socialV2.tokenGuard.maxOutboundPerTurn | 每次醒来最多发 | number | — |

#### 二代 · 唤醒与潜水

| 状态 | 旧路径 | 旧标签 | 类型 | 新位置 |
| --- | --- | --- | --- | --- |
| 删除 | socialV2.wake.defaultMode | 默认状态 | select | — |
| 删除 | socialV2.wake.preSleepWaitEnabled | 沉睡前必须观察 | switch | — |
| 删除 | socialV2.wake.preSleepWaitMs | 沉睡前观察时长（ms） | number | — |
| 删除 | socialV2.wake.recommendedDefaultInfinite | 推荐无限期潜水 | switch | — |
| 删除 | socialV2.wake.sleepMinMs | 潜水最短（ms） | number | — |
| 删除 | socialV2.wake.sleepMaxMs | 潜水最长（ms；0=无限） | number | — |
| 删除 | socialV2.wake.recommendedSleepMinMs | 推荐最短（ms） | number | — |
| 删除 | socialV2.wake.recommendedSleepMaxMs | 推荐最长（ms） | number | — |
| 删除 | socialV2.wake.recommendedProbability | 推荐普通消息概率 | number | — |
| 删除 | socialV2.wake.recommendedKeywords | 推荐唤醒关键词 | list | — |
| 删除 | socialV2.wake.recommendedAtMention | 推荐 @ 唤醒 | switch | — |
| 删除 | socialV2.wake.recommendedNameMention | 推荐名字唤醒 | switch | — |
| 删除 | socialV2.wake.recommendedQuestion | 推荐提问唤醒 | switch | — |
| 删除 | socialV2.wake.recommendedPoke | 推荐拍一拍唤醒 | switch | — |
| 删除 | socialV2.wake.batchWindowMs | 群聊合并窗口（ms） | number | — |
| 删除 | socialV2.wake.batchWindowPrivateMs | 私聊合并窗口（ms） | number | — |
| 删除 | socialV2.wake.batchWindowDirectMs | @/叫名字/拍一拍窗口（ms） | number | — |
| 删除 | socialV2.wake.localFilterEnabled | 本地唤醒判断（免费漏斗） | switch | — |
| 删除 | socialV2.wake.localFilterDryRun | 只统计不拦（dry-run） | switch | — |
| 删除 | socialV2.wake.localFilterJunk | 拦垃圾消息 | switch | — |
| 删除 | socialV2.wake.localFilterRecentReplyMs | 刚回过就不插话（ms） | number | — |
| 删除 | socialV2.wake.localFilterRateWindowMs | 唤醒频率窗口（ms） | number | — |
| 删除 | socialV2.wake.localFilterRateMax | 窗口内最多唤醒几次 | number | — |
| 删除 | socialV2.wake.maxWakePerMinute | 每分钟最多唤醒 | number | — |
| 删除 | socialV2.wake.maxWakePerHour | 每小时最多唤醒 | number | — |
| 删除 | socialV2.wake.noActionLimit | 无动作上限 | number | — |
| 删除 | socialV2.wake.backlogMaxSessions | 启动补唤醒最多会话数 | number | — |
| 删除 | socialV2.wake.maxWakeConfigReminders | 唤醒配置提醒上限 | number | — |
| 删除 | socialV2.wake.recommendedHint | 推荐提示词 | textarea | — |

#### 二代 · 回合形态与成本

| 状态 | 旧路径 | 旧标签 | 类型 | 新位置 |
| --- | --- | --- | --- | --- |
| 删除 | socialV2.engine.mode | 回合形态 | select | — |
| 删除 | socialV2.inject.mode | 提示词注入方式 | select | — |
| 删除 | socialV2.cost.peakOffload | 峰时顺延后台任务 | switch | — |
| 删除 | socialV2.wait.mode | 等待方式 | select | — |

#### 二代 · 对话收尾判断

| 状态 | 旧路径 | 旧标签 | 类型 | 新位置 |
| --- | --- | --- | --- | --- |
| 删除 | socialV2.closure.enabled | 启用对话收尾判断 | switch | — |
| 删除 | socialV2.closure.cooldownMs | 收尾后软冷却（ms） | number | — |
| 删除 | socialV2.closure.requireNoOpenQuestion | 对方还在问时拒绝收尾 | switch | — |
| 删除 | socialV2.closure.promptInWake | 每次唤醒注入判断参数 | switch | — |
| 删除 | socialV2.closure.maxSummaryChars | 收尾摘要上限（字） | number | — |
| 删除 | socialV2.closure.maxNextOpeningChars | 下次接法上限（字） | number | — |

#### 二代 · 上线补历史消息

| 状态 | 旧路径 | 旧标签 | 类型 | 新位置 |
| --- | --- | --- | --- | --- |
| 删除 | socialV2.history.enabled | 每次上线补看历史消息 | switch | — |
| 删除 | socialV2.history.limit | 每个会话最多补几条 | number | — |
| 删除 | socialV2.history.maxAgeMinutes | 只补最近多少分钟 | number | — |
| 删除 | socialV2.history.wake | 发现漏消息时主动醒一次 | switch | — |
| 删除 | socialV2.history.includePrivate | 也补私聊 | switch | — |

#### 二代 · 发送与节奏

| 状态 | 旧路径 | 旧标签 | 类型 | 新位置 |
| --- | --- | --- | --- | --- |
| 删除 | socialV2.send.burstEnabled | 分条发送 | switch | — |
| 删除 | socialV2.send.burstMaxMessages | 单轮最多条数 | number | — |
| 删除 | socialV2.send.burstIntervalMinMs | 分条最小间隔（ms） | number | — |
| 删除 | socialV2.send.burstIntervalMaxMs | 分条最大间隔（ms） | number | — |
| 删除 | socialV2.send.longGapProbability | 长间隔概率 | number | — |
| 删除 | socialV2.send.longGapMinMs | 长间隔最小（ms） | number | — |
| 删除 | socialV2.send.longGapMaxMs | 长间隔最大（ms） | number | — |
| 删除 | socialV2.send.maxSendPerMinute | 每分钟最多发送 | number | — |
| 删除 | socialV2.send.maxSendPerHour | 每小时最多发送 | number | — |
| 删除 | socialV2.send.maxMessageChars | 单条最大字符 | number | — |
| 删除 | socialV2.send.maxGapMs | 最大间隔（ms） | number | — |
| 删除 | socialV2.send.gapBaseMs | 基础间隔（ms） | number | — |
| 删除 | socialV2.send.gapPerCharMs | 每字追加间隔（ms） | number | — |
| 删除 | socialV2.send.recommendedHint | 节奏提示词 | textarea | — |

#### 二代 · 等待与上下文

| 状态 | 旧路径 | 旧标签 | 类型 | 新位置 |
| --- | --- | --- | --- | --- |
| 删除 | socialV2.wait.defaultMs | 默认等待（ms） | number | — |
| 删除 | socialV2.wait.minMs | 最短等待（ms） | number | — |
| 删除 | socialV2.wait.maxMs | 最长等待（ms） | number | — |
| 删除 | socialV2.wait.defaultQuietMs | 默认静默（ms） | number | — |
| 删除 | socialV2.wait.minQuietAfterNewMs | 新消息后最短静默（ms） | number | — |
| 删除 | socialV2.wait.maxBatchMessages | 单次最多返回消息 | number | — |
| 删除 | socialV2.wait.maxBatchChars | 单次最多正文字符 | number | — |
| 删除 | socialV2.context.recentLimit | 最近消息上限 | number | — |
| 删除 | socialV2.context.unreadLimit | 未读上限 | number | — |
| 删除 | socialV2.context.contextWindow | 上下文窗口 | number | — |
| 删除 | socialV2.context.inlineWakeMessages | 唤醒时内联消息 | switch | — |
| 删除 | socialV2.context.wakeFoldOld | 唤醒只带最近一窗（更早的未读折叠） | switch | — |
| 删除 | socialV2.context.wakeMessageLimit | 唤醒消息上限 | number | — |
| 删除 | socialV2.context.wakeRecentLimit | 唤醒最近消息上限 | number | — |
| 删除 | socialV2.context.wakeMaxChars | 唤醒上下文最大字符 | number | — |
| 删除 | socialV2.context.rolloverEnabled | 会话太长自动换新会话 | switch | — |
| 删除 | socialV2.context.rolloverContextTokens | 换会话阈值（当前上下文 token） | number | — |
| 删除 | socialV2.context.rolloverTurns | 换会话阈值（唤醒次数） | number | — |
| 删除 | socialV2.context.rolloverSummary | 换会话时留交接 | switch | — |
| 删除 | socialV2.context.rolloverKeepRecent | 交接里带最近几句 | number | — |
| 删除 | socialV2.context.rolloverSummaryMaxChars | 交接块字数上限 | number | — |

#### 二代 · 主动与反馈

| 状态 | 旧路径 | 旧标签 | 类型 | 新位置 |
| --- | --- | --- | --- | --- |
| 删除 | socialV2.proactive.enabled | 主动搭话 | switch | — |
| 删除 | socialV2.proactive.checkIntervalMinMs | 检查最小间隔（ms） | number | — |
| 删除 | socialV2.proactive.checkIntervalMaxMs | 检查最大间隔（ms） | number | — |
| 删除 | socialV2.proactive.idleThresholdMs | 空闲阈值（ms） | number | — |
| 删除 | socialV2.proactive.probability | 主动概率 | number | — |
| 删除 | socialV2.feedback.maxLength | 反馈最大字符 | number | — |
| 删除 | socialV2.feedback.notifyOwnerOnError | 出错通知管理员 | switch | — |
| 删除 | socialV2.media.maxBytes | 图片单条最大字节 | number | — |
| 删除 | socialV2.media.maxPixels | 单张最大像素 | number | — |
| 删除 | socialV2.media.maxCount | 单条最多图片 | number | — |

#### 群聊（chat 模式）

| 状态 | 旧路径 | 旧标签 | 类型 | 新位置 |
| --- | --- | --- | --- | --- |
| 删除 | chat.contextMessages | 群聊上下文条数 | number | — |
| 删除 | chat.groupContextMessages | 按群覆盖上下文 | json | — |
| 删除 | chat.addressFilter.enabled | 别人之间说话时过滤（chat 模式） | switch | — |
| 删除 | chat.addressFilter.silenceWhenAddressedToOther | 别人互相说话时沉默概率（chat 模式） | number | — |
| 删除 | chat.presence.enabled | 群聊生物钟（chat 模式） | switch | — |
| 删除 | chat.presence.onlineShare | 每小时在线/看群占比（chat 模式） | number | — |
| 删除 | chat.presence.offlineMinMs | 最短离线（ms，chat 模式） | number | — |
| 删除 | chat.presence.wakeWindowMs | 被叫醒后在线窗口（ms，chat 模式） | number | — |
| 删除 | chat.proactive.enabled | 群聊主动搭话 | switch | — |
| 删除 | chat.proactive.minIntervalMs | 最小间隔（ms） | number | — |
| 删除 | chat.proactive.minMessages | 最少消息数 | number | — |

#### 黑话学习

| 状态 | 旧路径 | 旧标签 | 类型 | 新位置 |
| --- | --- | --- | --- | --- |
| 删除 | slang.enabled | 启用黑话学习 | switch | — |
| 删除 | slang.extractMinMessages | 触发提取的最少消息 | number | — |
| 删除 | slang.extractCooldownMs | 提取冷却（ms） | number | — |
| 删除 | slang.inferenceThresholds | 推断阈值 | list | — |
| 删除 | slang.injectMax | 每条注入上限 | number | — |
| 删除 | slang.learnerPreset | 学习用 preset | text | — |
| 删除 | slang.workspaceTitle | 学习工作区名称 | text | — |
| 删除 | slang.autoResearch | 自动联网研究 | switch | — |

#### 联网搜索

| 状态 | 旧路径 | 旧标签 | 类型 | 新位置 |
| --- | --- | --- | --- | --- |
| 删除 | webSearch.provider | 搜索后端 | select | — |
| 删除 | webSearch.apiKeyEnv | 凭据环境变量 | text | — |
| 删除 | webSearch.apiKey | 搜索 API Key | password | — |
| 删除 | webSearch.baseURL | 搜索端点 | text | — |
| 删除 | webSearch.apiSearchURL | 直连搜索端点 | text | — |
| 删除 | webSearch.model | 搜索模型 | text | — |
| 删除 | webSearch.maxUses | 单次最多搜索 | number | — |
| 删除 | webSearch.maxTokens | 最大 token | number | — |
| 删除 | webSearch.maxResults | 返回条数 | number | — |
| 删除 | webSearch.timeoutMs | 超时（ms） | number | — |

### BILI_FIELDS 98 项


#### 她自己（只读）

| 状态 | 旧路径 | 旧标签 | 类型 | 新位置 |
| --- | --- | --- | --- | --- |
| 保留 | self.mid | 她自己 mid | text | B站 → 高级设置 → 身份（只读） |
| 保留 | self.name | 她自己昵称 | text | B站 → 高级设置 → 身份（只读） |

#### 作息

| 状态 | 旧路径 | 旧标签 | 类型 | 新位置 |
| --- | --- | --- | --- | --- |
| 删除 | night.skipChance | 今晚不看的概率 | number | — |
| 删除 | night.maxVideos | 单次初筛视频数 | number | — |
| 删除 | night.maxWakesPerDay | 每天最多醒来 | number | — |
| 保留 | night.minGapMin | 两次苏醒最小间隔（分钟） | number | B站 → 高级设置 → 作息与分享 → biliConfig.night.minGapMin |

#### 口味（文本）

| 状态 | 旧路径 | 旧标签 | 类型 | 新位置 |
| --- | --- | --- | --- | --- |
| 删除 | preferences.like | 爱看 | list | — |
| 删除 | preferences.dislike | 不爱看 | list | — |
| 删除 | preferences.keywords | 额外关键词 | list | — |

#### 分享

| 状态 | 旧路径 | 旧标签 | 类型 | 新位置 |
| --- | --- | --- | --- | --- |
| 保留 | share.enabled | 开启分享 | switch | B站 → 高级设置 → 作息与分享 → biliConfig.share.enabled |
| 删除 | share.via | 分享方式 | select | — |
| 保留 | quota.shareDaily | 每天上限 | number | B站 → 高级设置 → 作息与分享 → biliConfig.quota.shareDaily |
| 保留 | share.minScore | 最低评分 | number | B站 → 高级设置 → 作息与分享 → biliConfig.share.minScore |
| 保留 | share.silentAfterDays | 沉默几天后降额 | number | B站 → 高级设置 → 作息与分享 → biliConfig.share.silentAfterDays |
| 删除 | share.decayPerDay | 每天降多少 | number | — |

#### 互动与静默

| 状态 | 旧路径 | 旧标签 | 类型 | 新位置 |
| --- | --- | --- | --- | --- |
| 保留 | interact.enabled | 沉默逛 B 站（只看不说） | switch | B站 → 高级设置 → 互动与额度 → biliConfig.interact.enabled |
| 保留 | interact.maxCommentAgeDays | 只回复多少天内的评论 | number | B站 → 高级设置 → 互动与额度 → biliConfig.interact.maxCommentAgeDays |

#### 额度（代码闸门）

| 状态 | 旧路径 | 旧标签 | 类型 | 新位置 |
| --- | --- | --- | --- | --- |
| 保留 | limits.daily | 普通评论 / 天 | number | B站 → 高级设置 → 互动与额度 → biliConfig.limits.daily |
| 保留 | limits.replyDaily | 回找我的人 / 天 | number | B站 → 高级设置 → 互动与额度 → biliConfig.limits.replyDaily |
| 保留 | limits.taDaily | 主动搭话 / 天 | number | B站 → 高级设置 → 互动与额度 → biliConfig.limits.taDaily |
| 保留 | limits.mineDaily | 动态回复 / 类 / 天 | number | B站 → 高级设置 → 互动与额度 → biliConfig.limits.mineDaily |
| 保留 | limits.minePerPerson | 动态回复 / 人 / 类 / 天 | number | B站 → 高级设置 → 互动与额度 → biliConfig.limits.minePerPerson |
| 保留 | limits.globalMin | 任意两条发言间隔（分钟） | number | B站 → 高级设置 → 互动与额度 → biliConfig.limits.globalMin |
| 保留 | limits.perUpMin | 同一 UP 冷却（分钟） | number | B站 → 高级设置 → 互动与额度 → biliConfig.limits.perUpMin |
| 保留 | limits.perVideoMin | 同一视频冷却（分钟） | number | B站 → 高级设置 → 互动与额度 → biliConfig.limits.perVideoMin |
| 保留 | limits.perThreadMin | 同一条评论冷却（分钟） | number | B站 → 高级设置 → 互动与额度 → biliConfig.limits.perThreadMin |

#### 四类动态

| 状态 | 旧路径 | 旧标签 | 类型 | 新位置 |
| --- | --- | --- | --- | --- |
| 删除 | dynamics.enabled | 四类动态总开关 | switch | — |
| 删除 | dynamics.gapMin | 任意两条动态间隔（分钟） | number | — |
| 删除 | dynamics.kinds.best.enabled | 一类 · 最高分视频 · 开关 | switch | — |
| 删除 | dynamics.kinds.best.slot | 一类 · 最高分视频 · 时段（点） | number | — |
| 删除 | dynamics.kinds.best.minLen | 一类 · 最高分视频 · 最短字数 | number | — |
| 删除 | dynamics.kinds.best.maxLen | 一类 · 最高分视频 · 最长字数 | number | — |
| 删除 | dynamics.kinds.best.prefix | 一类 · 最高分视频 · 固定开头 | text | — |
| 删除 | dynamics.kinds.game.enabled | 二类 · 游戏 AI 二创 · 开关 | switch | — |
| 删除 | dynamics.kinds.game.slot | 二类 · 游戏 AI 二创 · 时段（点） | number | — |
| 删除 | dynamics.kinds.game.minLen | 二类 · 游戏 AI 二创 · 最短字数 | number | — |
| 删除 | dynamics.kinds.game.maxLen | 二类 · 游戏 AI 二创 · 最长字数 | number | — |
| 删除 | dynamics.kinds.game.prefix | 二类 · 游戏 AI 二创 · 固定开头 | text | — |
| 删除 | dynamics.kinds.anime.enabled | 三类 · 动漫 · 开关 | switch | — |
| 删除 | dynamics.kinds.anime.slot | 三类 · 动漫 · 时段（点） | number | — |
| 删除 | dynamics.kinds.anime.minLen | 三类 · 动漫 · 最短字数 | number | — |
| 删除 | dynamics.kinds.anime.maxLen | 三类 · 动漫 · 最长字数 | number | — |
| 删除 | dynamics.kinds.anime.prefix | 三类 · 动漫 · 固定开头 | text | — |
| 删除 | dynamics.kinds.gaming.enabled | 四类 · 游戏区 · 开关 | switch | — |
| 删除 | dynamics.kinds.gaming.slot | 四类 · 游戏区 · 时段（点） | number | — |
| 删除 | dynamics.kinds.gaming.minLen | 四类 · 游戏区 · 最短字数 | number | — |
| 删除 | dynamics.kinds.gaming.maxLen | 四类 · 游戏区 · 最长字数 | number | — |
| 删除 | dynamics.kinds.gaming.prefix | 四类 · 游戏区 · 固定开头 | text | — |

#### 鱼群判定关键词（B站）

| 状态 | 旧路径 | 旧标签 | 类型 | 新位置 |
| --- | --- | --- | --- | --- |
| 删除 | fishGuard.namePrefixes | 鱼名开头词 | list | — |
| 删除 | fishGuard.nameContains | 鱼名包含词 | list | — |
| 删除 | fishGuard.nameSuffixes | 鱼名结尾词 | list | — |
| 删除 | fishGuard.extraFishMids | 额外认定的鱼 mid | list | — |
| 删除 | fishGuard.exemptNames | 豁免昵称 | list | — |
| 删除 | fishGuard.exemptMids | 豁免 mid | list | — |

#### 鱼群保护（B站）

| 状态 | 旧路径 | 旧标签 | 类型 | 新位置 |
| --- | --- | --- | --- | --- |
| 删除 | fishGuard.enabled | 启用 B站鱼群保护 | switch | — |
| 删除 | fishGuard.sampleSize | 取样顶层评论数 | number | — |
| 删除 | fishGuard.maxFishTopLevel | 多少条鱼的楼层算泛滥 | number | — |
| 删除 | fishGuard.maxFishMids | 多少个鱼账号算泛滥 | number | — |
| 删除 | fishGuard.maxFishRatio | 鱼楼层占比阈值 | number | — |
| 删除 | fishGuard.minSample | 占比判定最少样本 | number | — |
| 删除 | fishGuard.includeHotSample | 同时取热度序样本 | switch | — |
| 删除 | fishGuard.gatherEnabled | 聚拢：改成回鱼 | switch | — |
| 删除 | fishGuard.forceGather | 每次醒来强制聚拢 | switch | — |
| 删除 | fishGuard.gatherMaxReplies | 只回回复少的鱼楼 | number | — |
| 删除 | fishGuard.gatherMaxFishReplies | 鱼楼里鱼回复太多就跳过 | number | — |
| 删除 | fishGuard.gatherMaxAgeHours | 只回多新的鱼楼（小时） | number | — |
| 删除 | fishGuard.gatherCooldownHours | 同一鱼楼冷却（小时） | number | — |
| 删除 | fishGuard.likeEnabled | 点赞机制 | switch | — |
| 删除 | fishGuard.maxLikesPerDay | 每天最多点赞 | number | — |
| 删除 | fishGuard.maxLikesPerRun | 每次最多点赞 | number | — |
| 删除 | fishGuard.likeFishReplies | 也赞楼里的鱼回复 | switch | — |
| 删除 | fishGuard.likeAfterCommentMs | 发完评论等多久再点赞 | number | — |
| 删除 | fishGuard.likeGapMinMs | 两次点赞最小间隔（ms） | number | — |
| 删除 | fishGuard.likeGapMaxMs | 两次点赞最大间隔（ms） | number | — |
| 删除 | fishGuard.failedLikeCooldownHours | 点赞失败后冷却（小时） | number | — |
| 删除 | fishGuard.failCooldownMinutes | 风控失败冷却（分钟） | number | — |

#### B站 会话权限

| 状态 | 旧路径 | 旧标签 | 类型 | 新位置 |
| --- | --- | --- | --- | --- |
| 删除 | agent.sandbox | 会话权限 | select | — |

#### 倾听（别人找她）

| 状态 | 旧路径 | 旧标签 | 类型 | 新位置 |
| --- | --- | --- | --- | --- |
| 删除 | listen.comment | 评论区监听 | switch | — |
| 删除 | listen.commentIntervalSec | 检查间隔（秒） | number | — |
| 删除 | listen.scope | 监听范围 | select | — |
| 删除 | listen.oncePerPerson | 同一个人最多回一条 | switch | — |
| 删除 | listen.allDay | 全天监听 | switch | — |
| 删除 | listen.dm | 私信监听 | switch | — |
| 删除 | listen.dmScope | 私信监听范围 | select | — |
| 删除 | listen.live | 直播间监听 | switch | — |
| 删除 | listen.liveRoom | 直播间房间号 | text | — |
| 删除 | listen.liveScope | 直播间只回 | select | — |

#### 日记与推送

| 状态 | 旧路径 | 旧标签 | 类型 | 新位置 |
| --- | --- | --- | --- | --- |
| 删除 | diary.push | 推送日记摘要 | switch | — |
| 删除 | diary.enabled | 写日记（锁定开） | switch | — |
| 删除 | notify.type | 推送方式 | select | — |
| 删除 | notify.url | Webhook 地址 | text | — |
| 删除 | notify.template | 模板 | select | — |
| 删除 | notify.cmd | 自定义命令 | text | — |
| 删除 | notify.args | 命令参数 | json | — |

#### B站 视频缓存

| 状态 | 旧路径 | 旧标签 | 类型 | 新位置 |
| --- | --- | --- | --- | --- |
| 保留 | shots.dir | 缓存目录 | text | B站 → 高级设置 → 视频缓存 → biliConfig.shots.dir |
| 保留 | shots.retentionDays | 保留天数 | number | B站 → 高级设置 → 视频缓存 → biliConfig.shots.retentionDays |
| 保留 | shots.maxMB | 总大小上限（MB） | number | B站 → 高级设置 → 视频缓存 → biliConfig.shots.maxMB |

#### 工具链

| 状态 | 旧路径 | 旧标签 | 类型 | 新位置 |
| --- | --- | --- | --- | --- |
| 删除 | toolsPath | bili.mjs 路径 | text | — |

### QQ_BILI_SHARE_FIELDS 9 项（全部删除：biliBridge 定时分享/动态同步未写入）

| 旧路径 | 旧标签 |
| --- | --- |
| biliBridge.enabled | 启用 B站 桥接 |
| biliBridge.share.enabled | 启用定时视频分享 |
| biliBridge.share.times | 分享时间点 |
| biliBridge.share.groups | 只发这些群 |
| biliBridge.share.gapMs | 卡片到短评的间隔（ms） |
| biliBridge.share.cardMode | 分享形式 |
| biliBridge.dynamics.enabled | B站新动态同步到 QQ |
| biliBridge.dynamics.pollIntervalMs | 动态轮询间隔（ms） |
| biliBridge.dynamics.groups | 动态只发这些群 |

## 旧 SurfCore 其他标签

- VoiceTab：语音包安装/启动/停止、本地/云端语音包、音色试听、语音自检、触发规则、云端 TTS、语音包安装目录等旧功能未写入新语音模块 → 删除；只保留当前语音模型已有字段（voice.autoStart、voice.ttsUrl、voice.defaultVoice、voice.asr.*）。
- MemoryTab：记忆读取方式、分层注入、容量与遗忘、向量记忆、B站↔QQ 同步等未写入 → 删除；保留当前手动记忆与当前角色。
- CharactersTab：旧角色切换/编辑/导入未写入 → 删除；保留当前角色信息。
- PurposeTab：目的机制未写入 → 删除。
- AlignTab：对齐设置未写入 → 删除。
- ExtensionsTab：旧扩展配置 JSON 未写入 → 删除。
- TokenTab：只保留 budget.totalCny、budget.qqCny；biliCny/otherCny 已删除。
- PetTab（旧 SurfCore 的桥接桌宠设置：专注模式、启用桌宠对话、写进记忆、回复上限、上下文轮数、思考强度等）：旧桥接桌宠对话未写入 → 删除。
- WatchTab / DiagnosticsTab：不是设置项，只保留现有查看/诊断入口。

## 旧桌宠插件（dshpet-dshwe）设置（全部照搬进 桌宠 标签）

### 每只宠物（pets[]）
- id（只读）
- name 名字
- size 大小（宽度 px）
- whisperPrompt 人设（可选）
- display 显示位置（仅浏览器/仅桌面/两者都显示/都不显示）
- position.corner 位置（左上/右上/左下/右下）
- position.marginX 水平偏移
- position.marginY 垂直偏移
- balanceEnabled 余额功能
- whisperEnabled 碎碎念
- workStatusEnabled 工作状态联动
- fixedEnabled 宠物固定

### 全局开关
- notificationsEnabled 系统通知
- clickSoundEnabled 点击音效
- whisperImageEnabled 碎碎念配图
- chatImageEnabled 对话配图
- confineToScreen 锁定在当前屏幕
- trayEnabled 系统托盘
- voiceEnabled 语音播报
- voiceWhisperEnabled 碎碎念播报
- voiceTodoEnabled 待办播报
- voiceName 音色

### AI 模型与对话上下文
- whisperModel 碎碎念模型（provider + model）
- chatModel 对话模型（provider + model）
- chatMemoryRounds 对话历史条数
- chatImageLimit 对话配图张数上限

### 物理
- physics.gravity 重力
- physics.restitution 弹性
- physics.groundFriction 地面摩擦
- physics.ceilingBounce 顶部反弹
- physics.throwPower 总力度
- physics.petCollision 宠物互撞

### 外观与字体
- font.family 字体
- font.size 字号
- font.followPet 字号随宠物大小缩放

### 其他配置
- eventsRefreshSec.balance / whisper / sleepTalk 刷新间隔
- whisperPrompt 人设文本
- sleepRefuseTexts 睡眠拒绝台词
- sleepStartTexts 入睡台词
- sleepEndTexts 醒来台词
- workStatusTexts 工作状态文案
- memes 表情包映射
- animations 动画池
- animationWeights 动画权重
- 配置/存储路径（只读）：main-config.jsonc、memory.json、动画/表情包目录、日志文件


## 已确认的最终处理

- 判定标准：新插件代码实际读取/执行 = 已写入 → 照搬旧字段；没有新后端 = 未写入 → 删除。
- B站保留范围按上方 21 项 + night.windows 确认。
- 未写入而删除的旧设置只在文档 + “其他 → 未迁入旧设置”留摘要，不显示可编辑字段。
- **桌宠入口最终方案**：隐藏 vendor 桌宠 Client 自己注册的独立 settings.section（`dshpet-dshwe-config` / “桌宠配置”），把它的设置组件嵌入 `SurfCore 一体版 → 桌宠` 标签。
- 桌宠标签里只保留不重复的设置：vendor 桌宠设置全部照搬；旧 SurfCore PetTab 中与新桌宠设置重复的字段删除，不重复显示。
- 旧的独立“桌宠配置”入口不再出现在设置侧栏。
