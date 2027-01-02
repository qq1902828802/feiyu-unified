import { SING_SETTING_FIELDS } from './modules/qq-sing/settings.js';
/**
 * SurfCore 一体版设置 schema：按原版 SurfCore 标签/分组重排，字段中文标签优先取原版。
 */

export const SETTINGS_TABS = [
  {"id":"overview","label":"概览","description":"状态、一键检查/拉起、SnowLuma 与更新检查","basic":[{"id":"global-switches","title":"模块总开关","fields":[{"path":"modules.qq.enabled","label":"启用 QQ 模块","hint":"QQ 模块总开关；修改后需重新加载","type":"switch","restart":true,"tab":"overview","tabLabel":"概览","group":"global-switches","groupTitle":"模块总开关","section":"basic"},{"path":"modules.memory.enabled","label":"启用记忆与角色","hint":"关闭后不加载角色、人设和记忆卡；修改后需重新加载","type":"switch","restart":true,"tab":"overview","tabLabel":"概览","group":"global-switches","groupTitle":"模块总开关","section":"basic"},{"path":"modules.diary.enabled","label":"启用日记","hint":"日记模块总开关；修改后需重新加载","type":"switch","restart":true,"tab":"overview","tabLabel":"概览","group":"global-switches","groupTitle":"模块总开关","section":"basic"},{"path":"modules.knowledge.enabled","label":"启用梗百科","hint":"词库、预查和反馈工具总开关；修改后需重新加载","type":"switch","restart":true,"tab":"overview","tabLabel":"概览","group":"global-switches","groupTitle":"模块总开关","section":"basic"},{"path":"modules.pet.enabled","label":"启用桌宠","hint":"桌宠 Host/Client 和对话开关；修改后需重新加载","type":"switch","restart":true,"tab":"overview","tabLabel":"概览","group":"global-switches","groupTitle":"模块总开关","section":"basic"},{"path":"modules.voice.enabled","label":"启用语音模型","hint":"语音模块总开关；修改后需重新加载","type":"switch","restart":true,"tab":"overview","tabLabel":"概览","group":"global-switches","groupTitle":"模块总开关","section":"basic"},{"path":"modules.bili.enabled","label":"启用 B站","hint":"B站模块总开关；修改后需重新加载","type":"switch","restart":true,"tab":"overview","tabLabel":"概览","group":"global-switches","groupTitle":"模块总开关","section":"basic"},{"path":"modules.painter.enabled","label":"启用绘图","hint":"豆包画画/问答工具开关；修改后需重新加载","type":"switch","restart":true,"tab":"overview","tabLabel":"概览","group":"global-switches","groupTitle":"模块总开关","section":"basic"}]}],"advanced":[{"id":"snowluma","title":"SnowLuma","fields":[{"path":"qq.snowlumaHome","label":"SnowLuma 目录","hint":"SnowLuma 安装目录，里面有 node.exe 和 index.mjs","type":"text","legacyPath":"snowluma.homeDir","tab":"overview","tabLabel":"概览","group":"snowluma","groupTitle":"SnowLuma","section":"advanced"},{"path":"qq.snowlumaLauncher","label":"SnowLuma 启动程序","hint":"例如 C:\\Users\\User\\SnowLuma\\node.exe；留空使用目录下 node.exe","type":"text","legacyPath":"snowluma.launcherPath","tab":"overview","tabLabel":"概览","group":"snowluma","groupTitle":"SnowLuma","section":"advanced"},{"path":"qq.autoStartSnowLuma","label":"自动启动 SnowLuma","hint":"插件启动时若端口未监听，自动拉起 SnowLuma","type":"switch","legacyPath":"snowluma.allowLaunch","tab":"overview","tabLabel":"概览","group":"snowluma","groupTitle":"SnowLuma","section":"advanced"},{"path":"qq.wsUrl","label":"SnowLuma WebSocket","hint":"例如 ws://127.0.0.1:3001","type":"text","legacyPath":"snowluma.wsUrl","tab":"overview","tabLabel":"概览","group":"snowluma","groupTitle":"SnowLuma","section":"advanced"},{"path":"qq.httpUrl","label":"SnowLuma HTTP","hint":"例如 http://127.0.0.1:3000（不能和 WS 同端口）","type":"text","legacyPath":"snowluma.httpUrl","tab":"overview","tabLabel":"概览","group":"snowluma","groupTitle":"SnowLuma","section":"advanced"},{"path":"qq.accessToken","label":"OneBot accessToken","hint":"SnowLuma 里配置的 token；已设置时留空保持不变","type":"password","secret":true,"legacyPath":"snowluma.accessToken","tab":"overview","tabLabel":"概览","group":"snowluma","groupTitle":"SnowLuma","section":"advanced"}]}]},
  {"id":"model","label":"模型","description":"统一模型：一次同步到选中的会话","basic":[],"advanced":[]},
  {"id":"characters","label":"角色","description":"角色、人格卡和角色管理","basic":[],"advanced":[{"id":"persona-inject","title":"人格注入","fields":[{"path":"persona.mode","label":"人格注入方式","hint":"拆分用核心/语气/场景/日常；整卡用整份人格卡","type":"select","options":[["full","整卡（完整，费 token）"],["split","拆分（省 token，可能不完整）"]],"tab":"characters","tabLabel":"角色","group":"persona-inject","groupTitle":"人格注入","section":"advanced"},{"path":"role.maxInjectChars","label":"人格注入上限（字符）","hint":"1000~20000；默认 6000","type":"number","min":1000,"max":20000,"tab":"characters","tabLabel":"角色","group":"persona-inject","groupTitle":"人格注入","section":"advanced"}]}]},
  {"id":"purpose","label":"目的","description":"主动搭话的载体与节奏","basic":[{"id":"purpose-main","title":"目的机制","fields":[{"path":"advanced.purpose.enabled","label":"启用目的机制","hint":"修改后需重新加载 QQ 模块","type":"switch","restart":true,"tab":"purpose","tabLabel":"目的","group":"purpose-main","groupTitle":"目的机制","section":"basic"},{"path":"advanced.purpose.dailyMax","label":"每日最多主动次数","hint":"每天最多主动搭话几次，超过当天不再主动。","type":"number","min":0,"max":100,"tab":"purpose","tabLabel":"目的","group":"purpose-main","groupTitle":"目的机制","section":"basic"},{"path":"advanced.purpose.gapMinMs","label":"两次主动最小间隔（毫秒）","hint":"两次主动之间最短间隔（毫秒）。","type":"number","min":60000,"max":86400000,"tab":"purpose","tabLabel":"目的","group":"purpose-main","groupTitle":"目的机制","section":"basic"},{"path":"advanced.purpose.gapMaxMs","label":"两次主动最大间隔（毫秒）","hint":"两次主动之间最长间隔（毫秒）。","type":"number","min":60000,"max":86400000,"tab":"purpose","tabLabel":"目的","group":"purpose-main","groupTitle":"目的机制","section":"basic"},{"path":"advanced.purpose.quietStart","label":"安静开始（HH:MM）","hint":"安静时段开始（HH:MM），这段时间不主动打扰。","type":"text","tab":"purpose","tabLabel":"目的","group":"purpose-main","groupTitle":"目的机制","section":"basic"},{"path":"advanced.purpose.quietEnd","label":"安静结束（HH:MM）","hint":"安静时段结束（HH:MM）。","type":"text","tab":"purpose","tabLabel":"目的","group":"purpose-main","groupTitle":"目的机制","section":"basic"},{"path":"advanced.purpose.initialDelayMinMs","label":"初始延迟（毫秒）","hint":"启动后至少等多久才第一次主动（毫秒）。","type":"number","min":0,"max":86400000,"tab":"purpose","tabLabel":"目的","group":"purpose-main","groupTitle":"目的机制","section":"basic"},{"path":"advanced.purpose.ownerUin","label":"找哪个 QQ（留空 = ownerQQ）","hint":"必须同时在 allow.private，且与小肥鱼互为好友","type":"text","tab":"purpose","tabLabel":"目的","group":"purpose-main","groupTitle":"目的机制","section":"basic"},{"path":"advanced.purpose.materialWindowHours","label":"翻多久以内的 QQ 记忆（小时）","hint":"默认 72；B站 另有窗口","type":"number","min":1,"max":336,"tab":"purpose","tabLabel":"目的","group":"purpose-main","groupTitle":"目的机制","section":"basic"},{"path":"advanced.purpose.biliWindowDays","label":"B站 记忆窗口（天）","hint":"默认 7 天","type":"number","min":1,"max":60,"tab":"purpose","tabLabel":"目的","group":"purpose-main","groupTitle":"目的机制","section":"basic"},{"path":"advanced.purpose.maxMaterials","label":"最多带多少条素材","hint":"默认 36；太多会挤占提示词","type":"number","min":6,"max":80,"tab":"purpose","tabLabel":"目的","group":"purpose-main","groupTitle":"目的机制","section":"basic"},{"path":"advanced.purpose.minMaterials","label":"素材少于多少就不硬找话","hint":"有 pending / 人格卡 / 记忆卡时不受此限","type":"number","min":0,"max":20,"tab":"purpose","tabLabel":"目的","group":"purpose-main","groupTitle":"目的机制","section":"basic"},{"path":"advanced.purpose.maxCandidates","label":"提示词最多给几个方向","hint":"默认 6；会按需要/归属去重","type":"number","min":3,"max":10,"tab":"purpose","tabLabel":"目的","group":"purpose-main","groupTitle":"目的机制","section":"basic"},{"path":"advanced.purpose.maxAttempts","label":"最多重试几次","hint":"连续失败后回到正常间隔","type":"number","min":1,"max":10,"tab":"purpose","tabLabel":"目的","group":"purpose-main","groupTitle":"目的机制","section":"basic"},{"path":"advanced.purpose.promptMaxChars","label":"提示词硬上限（字符）","hint":"超出会截中间、保留头尾指令","type":"number","min":4000,"max":30000,"step":1000,"tab":"purpose","tabLabel":"目的","group":"purpose-main","groupTitle":"目的机制","section":"basic"},{"path":"advanced.purpose.carrier","label":"触发载体","hint":"目的机制从哪个载体发出去","type":"select","options":[["qq","QQ 私聊（默认）"],["pet","桌宠气泡 / 语音"]],"tab":"purpose","tabLabel":"目的","group":"purpose-main","groupTitle":"目的机制","section":"basic"},{"path":"advanced.purpose.idleThresholdMs","label":"你空闲多久才打扰（分钟）","hint":"你刚说过话 / 她刚发过言时先不插嘴","type":"number","min":0,"max":720,"scale":60000,"tab":"purpose","tabLabel":"目的","group":"purpose-main","groupTitle":"目的机制","section":"basic"},{"path":"advanced.purpose.retryMs","label":"失败后多久重试（分钟）","hint":"投递失败 / 回合报错","type":"number","min":1,"max":360,"scale":60000,"tab":"purpose","tabLabel":"目的","group":"purpose-main","groupTitle":"目的机制","section":"basic"}]}],"advanced":[]},
{"id":"qq","label":"QQ","description":"QQ 连接、白名单、唤醒、鱼群、Token 防爆破、收尾与历史","basic":[{"id":"qq-admin","title":"管理员与白名单","fields":[{"path":"qq.enabled","label":"启用 QQ 连接","hint":"关闭后 QQ 不连接 SnowLuma，不接收新消息","type":"switch","restart":true,"tab":"qq","tabLabel":"QQ","group":"qq-admin","groupTitle":"管理员与白名单","section":"basic"},{"path":"qq.ownerQQ","label":"主人 QQ","hint":"主人 QQ 号；保守模式「主人说话就叫醒」按这个号判断，也用于日记推送","type":"text","legacyPath":"ownerQQ","tab":"qq","tabLabel":"QQ","group":"qq-admin","groupTitle":"管理员与白名单","section":"basic"},{"path":"qq.allowPrivate","label":"私聊白名单","hint":"允许的私聊 QQ 号，逗号分隔；留空时看“白名单为空时允许所有”开关","type":"list","legacyPath":"allow.private","tab":"qq","tabLabel":"QQ","group":"qq-admin","groupTitle":"管理员与白名单","section":"basic"},{"path":"qq.allowGroups","label":"群白名单","hint":"允许的 QQ 群号，逗号分隔","type":"list","legacyPath":"allow.groups","tab":"qq","tabLabel":"QQ","group":"qq-admin","groupTitle":"管理员与白名单","section":"basic"},{"path":"qq.allowAllWhenEmpty","label":"白名单为空时允许所有会话","hint":"关闭时白名单为空表示不接收任何会话","type":"switch","legacyPath":"allowAllWhenEmpty","tab":"qq","tabLabel":"QQ","group":"qq-admin","groupTitle":"管理员与白名单","section":"basic"}]}],"advanced":[{"id":"g-qq-对话模式","title":"对话模式","fields":[{"path":"advanced.socialV2.conversation.mode","label":"对话模式","hint":"original=原来的模式（逐条闸门：@/名字/拍/关键词/提问，普通消息按「推荐普通消息概率」随机唤醒）；always=群里每条新消息都交给模型判断回不回（判断轮瘦身 prompt，reply 才注入完整上下文回复）","type":"select","options":[["original","原来的模式（original）"],["always","每条消息交给模型判断（always）"]]}]},{"id":"g-qq-Token-防爆破","title":"Token 防爆破","fields":[{"path":"advanced.socialV2.tokenGuard.directBypassDay","label":"直接点名绕过每日上限","hint":"被直接点名时，当天可绕过每日 token 上限。","type":"switch","tab":"qq","tabLabel":"QQ","group":"g-qq-Token-防爆破","groupTitle":"Token 防爆破","section":"advanced"},{"path":"advanced.socialV2.tokenGuard.maxDailyCostCNY","label":"每日费用上限（元）","hint":"0=关闭","type":"number","min":0,"step":0.01,"tab":"qq","tabLabel":"QQ","group":"g-qq-Token-防爆破","groupTitle":"Token 防爆破","section":"advanced"},{"path":"advanced.socialV2.tokenGuard.enabled","label":"启用 Token 防爆破","hint":"默认开；关掉 = 只按旧限频","type":"switch","tab":"qq","tabLabel":"QQ","group":"g-qq-Token-防爆破","groupTitle":"Token 防爆破","section":"advanced"},{"path":"advanced.socialV2.tokenGuard.maxWakesPerDay","label":"单会话每天最多醒","hint":"默认 20；群聊；超过后不再唤醒","type":"number","min":0,"max":100000,"tab":"qq","tabLabel":"QQ","group":"g-qq-Token-防爆破","groupTitle":"Token 防爆破","section":"advanced"},{"path":"advanced.socialV2.tokenGuard.privateMaxWakesPerDay","label":"私聊每天最多醒","hint":"默认 10；私聊爆破先卡这里","type":"number","min":0,"max":100000,"tab":"qq","tabLabel":"QQ","group":"g-qq-Token-防爆破","groupTitle":"Token 防爆破","section":"advanced"},{"path":"advanced.socialV2.tokenGuard.minWakeGapMs","label":"两次苏醒最小间隔（ms）","hint":"默认 120000；普通消息再多也先合并","type":"number","min":0,"max":86400000,"tab":"qq","tabLabel":"QQ","group":"g-qq-Token-防爆破","groupTitle":"Token 防爆破","section":"advanced"},{"path":"advanced.socialV2.tokenGuard.directBypassGap","label":"被 @/叫到时越过间隔","hint":"默认开；@、引用、叫名字、提问、拍一拍可立即唤醒；每日次数/额度上限仍生效","type":"switch","tab":"qq","tabLabel":"QQ","group":"g-qq-Token-防爆破","groupTitle":"Token 防爆破","section":"advanced"},{"path":"advanced.socialV2.tokenGuard.maxOutboundPerTurn","label":"每次醒来最多发","hint":"默认 8 条；连续回 10 条仍会被硬拦","type":"number","min":1,"max":100,"tab":"qq","tabLabel":"QQ","group":"g-qq-Token-防爆破","groupTitle":"Token 防爆破","section":"advanced"},{"path":"advanced.socialV2.tokenGuard.perGroupEnabled","label":"每会话额度（按群/按私聊）","hint":"默认关；开启后每个群或私聊单独计当日花费，防止一个大群把额度吃光","type":"switch","tab":"qq","tabLabel":"QQ","group":"g-qq-Token-防爆破","groupTitle":"Token 防爆破","section":"advanced"},{"path":"advanced.socialV2.tokenGuard.perGroupDailyCostCNY","label":"每会话每日上限（元）","hint":"默认 0=不限；例如 1.5 = 单个群/私聊每天最多花 ¥1.5，超了就只保留 @/私聊/引用等硬触发","type":"number","min":0,"tab":"qq","tabLabel":"QQ","group":"g-qq-Token-防爆破","groupTitle":"Token 防爆破","section":"advanced"}]},{"id":"qq-connection","title":"连接与身份","fields":[{"path":"qq.agentPreset","label":"QQ 会话 preset","hint":"QQ 会话使用的 DSH preset；默认 surfcore-qq","type":"text","legacyPath":"agentPreset","tab":"qq","tabLabel":"QQ","group":"qq-connection","groupTitle":"连接与身份","section":"advanced"},{"path":"qq.workspaceTitle","label":"工作区名称","hint":"QQ 会话在 DSH 侧栏的归组名","type":"text","legacyPath":"workspaceTitle","tab":"qq","tabLabel":"QQ","group":"qq-connection","groupTitle":"连接与身份","section":"advanced"},{"path":"qq.workspacePath","label":"工作区目录","hint":"QQ 会话工作目录；留空用 dataDir/agents","type":"text","legacyPath":"sessionCwd","tab":"qq","tabLabel":"QQ","group":"qq-connection","groupTitle":"连接与身份","section":"advanced"},{"path":"qq.autoReplyFallback","label":"模型未调用工具时自动发送回复","hint":"开启时把 assistant 文本自动经统一 outbox 发出；关闭则只接受工具发送","type":"switch","tab":"qq","tabLabel":"QQ","group":"qq-connection","groupTitle":"连接与身份","section":"advanced"}]},{"id":"g-qq-二代仿真-reserved2-","title":"二代仿真（reserved2）","fields":[{"path":"advanced.socialV2.enabled","label":"启用二代仿真","hint":"二代仿真社交（唤醒 / 等待 / 发送节奏）总开关。","type":"switch","tab":"qq","tabLabel":"QQ","group":"g-qq-二代仿真-reserved2-","groupTitle":"二代仿真（reserved2）","section":"advanced"},{"path":"advanced.socialV2.agentPreset","label":"二代 preset","hint":"默认 qq-chat-v2","type":"text","tab":"qq","tabLabel":"QQ","group":"g-qq-二代仿真-reserved2-","groupTitle":"二代仿真（reserved2）","section":"advanced"},{"path":"advanced.socialV2.provideRecommendations","label":"提供推荐值","hint":"设置页显示推荐值提示。","type":"switch","tab":"qq","tabLabel":"QQ","group":"g-qq-二代仿真-reserved2-","groupTitle":"二代仿真（reserved2）","section":"advanced"},{"path":"advanced.socialV2.initialPromptMaxChars","label":"初始提示词上限（字符）","hint":"0=不截断（0~8000）","type":"number","min":0,"max":8000,"tab":"qq","tabLabel":"QQ","group":"g-qq-二代仿真-reserved2-","groupTitle":"二代仿真（reserved2）","section":"advanced"}]},{"id":"g-qq-二代-唤醒与潜水","title":"二代 · 唤醒与潜水","fields":[{"path":"advanced.socialV2.wake.defaultMode","label":"默认状态","hint":"diving / active","type":"select","options":[["diving","潜水"],["active","活跃"]],"tab":"qq","tabLabel":"QQ","group":"g-qq-二代-唤醒与潜水","groupTitle":"二代 · 唤醒与潜水","section":"advanced"},{"path":"advanced.socialV2.wake.recommendedQuestion","label":"推荐提问唤醒","hint":"推荐：普通提问也能唤醒。","type":"switch","tab":"qq","tabLabel":"QQ","group":"g-qq-二代-唤醒与潜水","groupTitle":"二代 · 唤醒与潜水","section":"advanced"},{"path":"advanced.socialV2.wake.recommendedProbability","label":"推荐普通消息概率","hint":"推荐：普通消息唤醒概率。","type":"number","min":0,"max":1,"step":0.01,"tab":"qq","tabLabel":"QQ","group":"g-qq-二代-唤醒与潜水","groupTitle":"二代 · 唤醒与潜水","section":"advanced"},{"path":"advanced.socialV2.wake.recommendedKeywords","label":"推荐唤醒关键词","hint":"逗号分隔","type":"list","tab":"qq","tabLabel":"QQ","group":"g-qq-二代-唤醒与潜水","groupTitle":"二代 · 唤醒与潜水","section":"advanced"},{"path":"advanced.socialV2.wake.localFilterEnabled","label":"本地唤醒判断（免费漏斗）","hint":"默认关。开启后先用 dry-run 统计，看看会拦掉多少条再切真拦；@/名字/拍一拍/私聊永不拦","type":"switch","tab":"qq","tabLabel":"QQ","group":"g-qq-二代-唤醒与潜水","groupTitle":"二代 · 唤醒与潜水","section":"advanced"},{"path":"advanced.socialV2.wake.localFilterDryRun","label":"只统计不拦（dry-run）","hint":"默认开；关掉才会真的拦下这些唤醒","type":"switch","tab":"qq","tabLabel":"QQ","group":"g-qq-二代-唤醒与潜水","groupTitle":"二代 · 唤醒与潜水","section":"advanced"},{"path":"advanced.socialV2.wake.localFilterJunk","label":"拦垃圾消息","hint":"纯表情/纯「6」「草」/纯标点不唤醒（消息留在未读里）","type":"switch","tab":"qq","tabLabel":"QQ","group":"g-qq-二代-唤醒与潜水","groupTitle":"二代 · 唤醒与潜水","section":"advanced"},{"path":"advanced.socialV2.wake.localFilterRecentReplyMs","label":"刚回过就不插话（ms）","hint":"0 = 关闭；例如 120000 = 两分钟内已经回过这个群，普通触发先不唤醒","type":"number","min":0,"max":3600000,"tab":"qq","tabLabel":"QQ","group":"g-qq-二代-唤醒与潜水","groupTitle":"二代 · 唤醒与潜水","section":"advanced"},{"path":"advanced.socialV2.wake.localFilterRateWindowMs","label":"唤醒频率窗口（ms）","hint":"0 = 关闭；配合下一项，例如 600000（10 分钟）","type":"number","min":0,"max":86400000,"tab":"qq","tabLabel":"QQ","group":"g-qq-二代-唤醒与潜水","groupTitle":"二代 · 唤醒与潜水","section":"advanced"},{"path":"advanced.socialV2.wake.localFilterRateMax","label":"窗口内最多唤醒几次","hint":"0 = 关闭；例如 3 = 10 分钟内已醒 3 次后普通触发不再唤醒","type":"number","min":0,"max":1000,"tab":"qq","tabLabel":"QQ","group":"g-qq-二代-唤醒与潜水","groupTitle":"二代 · 唤醒与潜水","section":"advanced"},{"path":"advanced.socialV2.wake.maxWakePerMinute","label":"每分钟最多唤醒","hint":"每分钟最多被唤醒几次。","type":"number","min":0,"tab":"qq","tabLabel":"QQ","group":"g-qq-二代-唤醒与潜水","groupTitle":"二代 · 唤醒与潜水","section":"advanced"},{"path":"advanced.socialV2.wake.maxWakePerHour","label":"每小时最多唤醒","hint":"每小时最多被唤醒几次。","type":"number","min":0,"tab":"qq","tabLabel":"QQ","group":"g-qq-二代-唤醒与潜水","groupTitle":"二代 · 唤醒与潜水","section":"advanced"},{"path":"advanced.socialV2.wake.recommendedAtMention","label":"推荐 @ 唤醒","hint":"推荐：@ 能唤醒。","type":"switch","tab":"qq","tabLabel":"QQ","group":"g-qq-二代-唤醒与潜水","groupTitle":"二代 · 唤醒与潜水","section":"advanced"},{"path":"advanced.socialV2.wake.recommendedPoke","label":"推荐拍一拍唤醒","hint":"推荐：拍一拍能唤醒。","type":"switch","tab":"qq","tabLabel":"QQ","group":"g-qq-二代-唤醒与潜水","groupTitle":"二代 · 唤醒与潜水","section":"advanced"},{"path":"advanced.socialV2.wake.recommendedNameMention","label":"推荐名字唤醒","hint":"推荐：叫名字能唤醒。","type":"switch","tab":"qq","tabLabel":"QQ","group":"g-qq-二代-唤醒与潜水","groupTitle":"二代 · 唤醒与潜水","section":"advanced"},{"path":"advanced.socialV2.wake.recommendedDefaultInfinite","label":"推荐无限期潜水","hint":"推荐：默认无限期潜水。","type":"switch","tab":"qq","tabLabel":"QQ","group":"g-qq-二代-唤醒与潜水","groupTitle":"二代 · 唤醒与潜水","section":"advanced"},{"path":"advanced.socialV2.wake.sleepMinMs","label":"潜水最短（ms）","hint":"潜水最短时长（毫秒）。","type":"number","tab":"qq","tabLabel":"QQ","group":"g-qq-二代-唤醒与潜水","groupTitle":"二代 · 唤醒与潜水","section":"advanced"},{"path":"advanced.socialV2.wake.sleepMaxMs","label":"潜水最长（ms；0=无限）","hint":"潜水最长时长（毫秒；0=无限）。","type":"number","tab":"qq","tabLabel":"QQ","group":"g-qq-二代-唤醒与潜水","groupTitle":"二代 · 唤醒与潜水","section":"advanced"},{"path":"advanced.socialV2.wake.recommendedSleepMinMs","label":"推荐最短（ms）","hint":"推荐：潜水最短时长（毫秒）。","type":"number","tab":"qq","tabLabel":"QQ","group":"g-qq-二代-唤醒与潜水","groupTitle":"二代 · 唤醒与潜水","section":"advanced"},{"path":"advanced.socialV2.wake.recommendedSleepMaxMs","label":"推荐最长（ms）","hint":"推荐：潜水最长时长（毫秒）。","type":"number","tab":"qq","tabLabel":"QQ","group":"g-qq-二代-唤醒与潜水","groupTitle":"二代 · 唤醒与潜水","section":"advanced"},{"path":"advanced.socialV2.wake.recommendedHint","label":"推荐提示词","hint":"给模型的推荐说明","type":"textarea","tab":"qq","tabLabel":"QQ","group":"g-qq-二代-唤醒与潜水","groupTitle":"二代 · 唤醒与潜水","section":"advanced"},{"path":"advanced.socialV2.wake.noActionLimit","label":"无动作上限","hint":"连续无动作的次数上限，到上限就进入潜水。","type":"number","min":0,"tab":"qq","tabLabel":"QQ","group":"g-qq-二代-唤醒与潜水","groupTitle":"二代 · 唤醒与潜水","section":"advanced"},{"path":"advanced.socialV2.wake.backlogMaxSessions","label":"启动补唤醒最多会话数","hint":"backlog 冷启动最贵；默认 3，避免重启后一次叫醒太多会话","type":"number","min":1,"max":20,"tab":"qq","tabLabel":"QQ","group":"g-qq-二代-唤醒与潜水","groupTitle":"二代 · 唤醒与潜水","section":"advanced"}]},{"id":"g-qq-鱼群保护-QQ-","title":"鱼群保护（QQ）","fields":[{"path":"advanced.fishGuard.enabled","label":"启用 B站鱼群保护","hint":"关掉 = 永远发新楼层","type":"switch","tab":"qq","tabLabel":"QQ","group":"g-qq-鱼群保护-QQ-","groupTitle":"鱼群保护（QQ）","section":"advanced"},{"path":"advanced.fishGuard.maxFishRatio","label":"鱼楼层占比阈值","hint":"0~1；默认 0.4","type":"number","min":0,"max":1,"step":0.01,"tab":"qq","tabLabel":"QQ","group":"g-qq-鱼群保护-QQ-","groupTitle":"鱼群保护（QQ）","section":"advanced"},{"path":"advanced.fishGuard.minSample","label":"占比判定最少样本","hint":"默认 8","type":"number","min":2,"max":200,"tab":"qq","tabLabel":"QQ","group":"g-qq-鱼群保护-QQ-","groupTitle":"鱼群保护（QQ）","section":"advanced"},{"path":"advanced.fishGuard.windowMs","label":"统计窗口（ms）","hint":"默认 600000（10 分钟）","type":"number","min":60000,"max":86400000,"tab":"qq","tabLabel":"QQ","group":"g-qq-鱼群保护-QQ-","groupTitle":"鱼群保护（QQ）","section":"advanced"},{"path":"advanced.fishGuard.cooldownMs","label":"触发后冷却（ms）","hint":"默认 600000；冷却内只回直接叫它的人","type":"number","min":60000,"max":86400000,"tab":"qq","tabLabel":"QQ","group":"g-qq-鱼群保护-QQ-","groupTitle":"鱼群保护（QQ）","section":"advanced"},{"path":"advanced.fishGuard.maxFish","label":"多少条不同的鱼算泛滥","hint":"默认 5（不同发送者）","type":"number","min":2,"max":20,"tab":"qq","tabLabel":"QQ","group":"g-qq-鱼群保护-QQ-","groupTitle":"鱼群保护（QQ）","section":"advanced"},{"path":"advanced.fishGuard.maxConsecutiveFish","label":"连续多少条鱼消息算刷屏","hint":"默认 5；至少要 2 条不同的鱼","type":"number","min":2,"max":30,"tab":"qq","tabLabel":"QQ","group":"g-qq-鱼群保护-QQ-","groupTitle":"鱼群保护（QQ）","section":"advanced"},{"path":"advanced.fishGuard.singleFishMaxConsecutive","label":"单只鱼连续多少条才拦","hint":"默认 5；想更宽松可调到 8","type":"number","min":2,"max":50,"tab":"qq","tabLabel":"QQ","group":"g-qq-鱼群保护-QQ-","groupTitle":"鱼群保护（QQ）","section":"advanced"},{"path":"advanced.fishGuard.maxFishMessages","label":"补充：鱼消息条数阈值","hint":"默认 8；与占比同时命中才拦","type":"number","min":2,"max":100,"tab":"qq","tabLabel":"QQ","group":"g-qq-鱼群保护-QQ-","groupTitle":"鱼群保护（QQ）","section":"advanced"},{"path":"advanced.fishGuard.minFishSendersForRatio","label":"补充：至少几条不同的鱼","hint":"默认 2；防单鱼占比误判","type":"number","min":1,"max":20,"tab":"qq","tabLabel":"QQ","group":"g-qq-鱼群保护-QQ-","groupTitle":"鱼群保护（QQ）","section":"advanced"},{"path":"advanced.fishGuard.groupNestMaxFish","label":"鱼窝群的收紧阈值","hint":"群名像鱼窝时，不同鱼≥3 就触发","type":"number","min":2,"max":20,"tab":"qq","tabLabel":"QQ","group":"g-qq-鱼群保护-QQ-","groupTitle":"鱼群保护（QQ）","section":"advanced"},{"path":"advanced.fishGuard.bypassDirectAddress","label":"被直接叫到时放行","hint":"默认开；只回一句，不主动展开","type":"switch","tab":"qq","tabLabel":"QQ","group":"g-qq-鱼群保护-QQ-","groupTitle":"鱼群保护（QQ）","section":"advanced"},{"path":"advanced.fishGuard.blockSends","label":"保护期内硬拦发送","hint":"默认开；防止 AI 趁冷却偷偷发","type":"switch","tab":"qq","tabLabel":"QQ","group":"g-qq-鱼群保护-QQ-","groupTitle":"鱼群保护（QQ）","section":"advanced"},{"path":"advanced.fishGuard.groupNestIds","label":"指定鱼窝群号","hint":"逗号分隔；这些群直接按鱼窝收紧阈值","type":"list","tab":"qq","tabLabel":"QQ","group":"g-qq-鱼群保护-QQ-","groupTitle":"鱼群保护（QQ）","section":"advanced"},{"path":"advanced.socialV2.ignoreSpamCommands","label":"忽略 # 刷屏指令","hint":"默认开；非主人发的 #sl 这类短指令不唤醒/不回复；@/引用/主人不受影响","type":"switch","tab":"qq","tabLabel":"QQ","group":"g-qq-鱼群保护-QQ-","groupTitle":"鱼群保护（QQ）","section":"advanced"}]},{"id":"g-qq-鱼群判定关键词-QQ-","title":"鱼群判定关键词（QQ）","fields":[{"path":"advanced.fishGuard.namePrefixes","label":"鱼名开头词","hint":"逗号分隔；名字以这些词开头就算鱼（默认空，例如 DSH）","type":"list","tab":"qq","tabLabel":"QQ","group":"g-qq-鱼群判定关键词-QQ-","groupTitle":"鱼群判定关键词（QQ）","section":"advanced"},{"path":"advanced.fishGuard.nameContains","label":"鱼名包含词","hint":"逗号分隔；名字里只要包含这些词就算鱼（默认 肥鱼，例如 吃白饭）","type":"list","tab":"qq","tabLabel":"QQ","group":"g-qq-鱼群判定关键词-QQ-","groupTitle":"鱼群判定关键词（QQ）","section":"advanced"},{"path":"advanced.fishGuard.nameSuffixes","label":"鱼名结尾词","hint":"逗号分隔；默认 肥鱼,fish,鱼（最后一个字是鱼也算；接受极小概率误伤真人）","type":"list","tab":"qq","tabLabel":"QQ","group":"g-qq-鱼群判定关键词-QQ-","groupTitle":"鱼群判定关键词（QQ）","section":"advanced"},{"path":"advanced.fishGuard.exemptNames","label":"豁免昵称","hint":"逗号分隔","type":"list","tab":"qq","tabLabel":"QQ","group":"g-qq-鱼群判定关键词-QQ-","groupTitle":"鱼群判定关键词（QQ）","section":"advanced"},{"path":"advanced.fishGuard.groupNameSuffixes","label":"鱼窝群名包含词","hint":"逗号分隔；群名包含这些词时收紧阈值（不把人算成鱼）","type":"list","tab":"qq","tabLabel":"QQ","group":"g-qq-鱼群判定关键词-QQ-","groupTitle":"鱼群判定关键词（QQ）","section":"advanced"},{"path":"advanced.fishGuard.fishIds","label":"额外认定的鱼 QQ","hint":"逗号分隔；名字不像但确认是鱼时填这里","type":"list","tab":"qq","tabLabel":"QQ","group":"g-qq-鱼群判定关键词-QQ-","groupTitle":"鱼群判定关键词（QQ）","section":"advanced"},{"path":"advanced.fishGuard.exemptIds","label":"豁免 QQ","hint":"逗号分隔","type":"list","tab":"qq","tabLabel":"QQ","group":"g-qq-鱼群判定关键词-QQ-","groupTitle":"鱼群判定关键词（QQ）","section":"advanced"}]},{"id":"g-qq-二代-上线补历史消息","title":"二代 · 上线补历史消息","fields":[{"path":"advanced.socialV2.history.enabled","label":"每次上线补看历史消息","hint":"默认开；关掉后不请求历史接口","type":"switch","tab":"qq","tabLabel":"QQ","group":"g-qq-二代-上线补历史消息","groupTitle":"二代 · 上线补历史消息","section":"advanced"},{"path":"advanced.socialV2.history.limit","label":"每个会话最多补几条","hint":"默认 30；历史接口按最新 N 条返回","type":"number","min":1,"max":100,"tab":"qq","tabLabel":"QQ","group":"g-qq-二代-上线补历史消息","groupTitle":"二代 · 上线补历史消息","section":"advanced"},{"path":"advanced.socialV2.history.maxAgeMinutes","label":"只补最近多少分钟","hint":"默认 720（12 小时）","type":"number","min":1,"max":10080,"tab":"qq","tabLabel":"QQ","group":"g-qq-二代-上线补历史消息","groupTitle":"二代 · 上线补历史消息","section":"advanced"},{"path":"advanced.socialV2.history.wake","label":"发现漏消息时主动醒一次","hint":"默认开；关掉则只并入未读，等下次有人说话再看","type":"switch","tab":"qq","tabLabel":"QQ","group":"g-qq-二代-上线补历史消息","groupTitle":"二代 · 上线补历史消息","section":"advanced"},{"path":"advanced.socialV2.history.includePrivate","label":"也补私聊","hint":"默认开；只补白名单会话","type":"switch","tab":"qq","tabLabel":"QQ","group":"g-qq-二代-上线补历史消息","groupTitle":"二代 · 上线补历史消息","section":"advanced"}]},{"id":"g-qq-二代-对话收尾判断","title":"二代 · 对话收尾判断","fields":[{"path":"advanced.socialV2.closure.enabled","label":"启用对话收尾判断","hint":"默认开；关掉后模型不会收到收尾建议，也不能调用 qq_close_conversation","type":"switch","tab":"qq","tabLabel":"QQ","group":"g-qq-二代-对话收尾判断","groupTitle":"二代 · 对话收尾判断","section":"advanced"},{"path":"advanced.socialV2.closure.cooldownMs","label":"收尾后软冷却（ms）","hint":"默认 1200000（20 分钟）；只压普通概率唤醒/回复检查/主动机会，@/提问/私聊不受影响","type":"number","min":0,"max":86400000,"tab":"qq","tabLabel":"QQ","group":"g-qq-二代-对话收尾判断","groupTitle":"二代 · 对话收尾判断","section":"advanced"},{"path":"advanced.socialV2.closure.promptInWake","label":"每次唤醒注入判断参数","hint":"默认开；有近期对话时才注入，没对话不占 token","type":"switch","tab":"qq","tabLabel":"QQ","group":"g-qq-二代-对话收尾判断","groupTitle":"二代 · 对话收尾判断","section":"advanced"},{"path":"advanced.socialV2.closure.maxSummaryChars","label":"收尾摘要上限（字）","hint":"默认 160","type":"number","min":20,"max":500,"tab":"qq","tabLabel":"QQ","group":"g-qq-二代-对话收尾判断","groupTitle":"二代 · 对话收尾判断","section":"advanced"},{"path":"advanced.socialV2.closure.maxNextOpeningChars","label":"下次接法上限（字）","hint":"默认 120","type":"number","min":10,"max":300,"tab":"qq","tabLabel":"QQ","group":"g-qq-二代-对话收尾判断","groupTitle":"二代 · 对话收尾判断","section":"advanced"},{"path":"advanced.socialV2.closure.requireNoOpenQuestion","label":"对方还在问时拒绝收尾","hint":"默认开；防止用「结束」逃避该回的问题","type":"switch","tab":"qq","tabLabel":"QQ","group":"g-qq-二代-对话收尾判断","groupTitle":"二代 · 对话收尾判断","section":"advanced"}]},{"id":"g-qq-二代-等待与上下文","title":"二代 · 等待与上下文","fields":[{"path":"advanced.socialV2.context.recentLimit","label":"最近消息上限","hint":"注入的最近消息条数上限。","type":"number","tab":"qq","tabLabel":"QQ","group":"g-qq-二代-等待与上下文","groupTitle":"二代 · 等待与上下文","section":"advanced"},{"path":"advanced.socialV2.context.unreadLimit","label":"未读上限","hint":"未读消息条数上限。","type":"number","tab":"qq","tabLabel":"QQ","group":"g-qq-二代-等待与上下文","groupTitle":"二代 · 等待与上下文","section":"advanced"},{"path":"advanced.socialV2.context.contextWindow","label":"上下文窗口","hint":"上下文窗口（条数）。","type":"number","tab":"qq","tabLabel":"QQ","group":"g-qq-二代-等待与上下文","groupTitle":"二代 · 等待与上下文","section":"advanced"},{"path":"advanced.socialV2.context.inlineWakeMessages","label":"唤醒时内联消息","hint":"唤醒时把消息内联进 prompt。","type":"switch","tab":"qq","tabLabel":"QQ","group":"g-qq-二代-等待与上下文","groupTitle":"二代 · 等待与上下文","section":"advanced"},{"path":"advanced.socialV2.context.wakeFoldOld","label":"唤醒只带最近一窗（更早的未读折叠）","hint":"开 = 从最近往回看；关 = 从最早未读开始塞（旧行为，积压时会先回老消息）","type":"switch","tab":"qq","tabLabel":"QQ","group":"g-qq-二代-等待与上下文","groupTitle":"二代 · 等待与上下文","section":"advanced"},{"path":"advanced.socialV2.context.wakeMessageLimit","label":"唤醒消息上限","hint":"唤醒时最多带多少条消息。","type":"number","tab":"qq","tabLabel":"QQ","group":"g-qq-二代-等待与上下文","groupTitle":"二代 · 等待与上下文","section":"advanced"},{"path":"advanced.socialV2.context.wakeRecentLimit","label":"唤醒最近消息上限","hint":"唤醒时最近消息条数。","type":"number","tab":"qq","tabLabel":"QQ","group":"g-qq-二代-等待与上下文","groupTitle":"二代 · 等待与上下文","section":"advanced"},{"path":"advanced.socialV2.context.wakeMaxChars","label":"唤醒上下文最大字符","hint":"唤醒上下文最多字符数。","type":"number","tab":"qq","tabLabel":"QQ","group":"g-qq-二代-等待与上下文","groupTitle":"二代 · 等待与上下文","section":"advanced"},{"path":"advanced.socialV2.context.rolloverEnabled","label":"会话太长自动换新会话","hint":"默认关。开启后当前上下文超过阈值会在下一轮换新会话；旧上下文不再续接，只靠交接摘要和记忆卡接上，可能出现遗忘或回答不连贯。确认理解后再开。","type":"switch","tab":"qq","tabLabel":"QQ","group":"g-qq-二代-等待与上下文","groupTitle":"二代 · 等待与上下文","section":"advanced"},{"path":"advanced.socialV2.context.rolloverContextRatio","label":"换会话阈值（窗口占比）","hint":"QQ 会话：当前上下文 ≥ 模型窗口 × 该比例时，下一轮换新会话。默认 0.8 = 80%；0 = 不按比例。窗口由 DSH 按当前模型动态给出。","type":"number","min":0,"max":1,"step":0.05,"tab":"qq","tabLabel":"QQ","group":"g-qq-二代-等待与上下文","groupTitle":"二代 · 等待与上下文","section":"advanced"},{"path":"advanced.socialV2.context.rolloverContextMaxTokens","label":"换会话阈值（token 绝对上限）","hint":"QQ 会话：窗口再大，到这么多 token 也换（和窗口占比取较小值）。默认 400000；0 = 不封顶。","type":"number","min":0,"max":2000000,"step":10000,"tab":"qq","tabLabel":"QQ","group":"g-qq-二代-等待与上下文","groupTitle":"二代 · 等待与上下文","section":"advanced"},{"path":"advanced.socialV2.context.rolloverContextTokens","label":"换会话阈值（日记/桌宠 token）","hint":"只对日记、桌宠的会话生效（旧阈值）。QQ 用上面的窗口占比 + 绝对上限。","type":"number","min":0,"tab":"qq","tabLabel":"QQ","group":"g-qq-二代-等待与上下文","groupTitle":"二代 · 等待与上下文","section":"advanced"},{"path":"advanced.socialV2.context.rolloverTurns","label":"换会话阈值（唤醒次数，兜底）","hint":"默认 60；拿不到窗口/用量时的兜底；两个阈值谁先到都算","type":"number","min":0,"tab":"qq","tabLabel":"QQ","group":"g-qq-二代-等待与上下文","groupTitle":"二代 · 等待与上下文","section":"advanced"},{"path":"advanced.socialV2.context.rolloverSummary","label":"换会话时留交接","hint":"默认开。记忆卡每轮都注入，所以只补一句「刚才聊到哪」，不额外花模型调用","type":"switch","tab":"qq","tabLabel":"QQ","group":"g-qq-二代-等待与上下文","groupTitle":"二代 · 等待与上下文","section":"advanced"},{"path":"advanced.socialV2.context.rolloverKeepRecent","label":"交接里带最近几句","hint":"默认 24","type":"number","min":4,"max":200,"tab":"qq","tabLabel":"QQ","group":"g-qq-二代-等待与上下文","groupTitle":"二代 · 等待与上下文","section":"advanced"},{"path":"advanced.socialV2.context.rolloverSummaryMaxChars","label":"交接块字数上限","hint":"默认 700","type":"number","min":120,"max":4000,"tab":"qq","tabLabel":"QQ","group":"g-qq-二代-等待与上下文","groupTitle":"二代 · 等待与上下文","section":"advanced"}]},{"id":"g-qq-二代-发送与节奏","title":"二代 · 发送与节奏","fields":[{"path":"advanced.socialV2.send.burstEnabled","label":"分条发送","hint":"允许把一条回复拆成多条发送。","type":"switch","tab":"qq","tabLabel":"QQ","group":"g-qq-二代-发送与节奏","groupTitle":"二代 · 发送与节奏","section":"advanced"},{"path":"advanced.socialV2.send.burstMaxMessages","label":"单轮最多条数","hint":"单轮最多发几条。","type":"number","min":1,"tab":"qq","tabLabel":"QQ","group":"g-qq-二代-发送与节奏","groupTitle":"二代 · 发送与节奏","section":"advanced"},{"path":"advanced.socialV2.send.burstIntervalMinMs","label":"分条最小间隔（ms）","hint":"分条之间的最小间隔（毫秒）。","type":"number","tab":"qq","tabLabel":"QQ","group":"g-qq-二代-发送与节奏","groupTitle":"二代 · 发送与节奏","section":"advanced"},{"path":"advanced.socialV2.send.burstIntervalMaxMs","label":"分条最大间隔（ms）","hint":"分条之间的最大间隔（毫秒）。","type":"number","tab":"qq","tabLabel":"QQ","group":"g-qq-二代-发送与节奏","groupTitle":"二代 · 发送与节奏","section":"advanced"},{"path":"advanced.socialV2.send.longGapProbability","label":"长间隔概率","hint":"出现长间隔的概率（0–1）。","type":"number","min":0,"max":1,"tab":"qq","tabLabel":"QQ","group":"g-qq-二代-发送与节奏","groupTitle":"二代 · 发送与节奏","section":"advanced"},{"path":"advanced.socialV2.send.longGapMinMs","label":"长间隔最小（ms）","hint":"长间隔最小值（毫秒）。","type":"number","tab":"qq","tabLabel":"QQ","group":"g-qq-二代-发送与节奏","groupTitle":"二代 · 发送与节奏","section":"advanced"},{"path":"advanced.socialV2.send.longGapMaxMs","label":"长间隔最大（ms）","hint":"长间隔最大值（毫秒）。","type":"number","tab":"qq","tabLabel":"QQ","group":"g-qq-二代-发送与节奏","groupTitle":"二代 · 发送与节奏","section":"advanced"},{"path":"advanced.socialV2.send.maxSendPerMinute","label":"每分钟最多发送","hint":"每分钟最多发送条数。","type":"number","min":1,"tab":"qq","tabLabel":"QQ","group":"g-qq-二代-发送与节奏","groupTitle":"二代 · 发送与节奏","section":"advanced"},{"path":"advanced.socialV2.send.maxSendPerHour","label":"每小时最多发送","hint":"每小时最多发送条数。","type":"number","min":1,"tab":"qq","tabLabel":"QQ","group":"g-qq-二代-发送与节奏","groupTitle":"二代 · 发送与节奏","section":"advanced"},{"path":"advanced.socialV2.send.maxMessageChars","label":"单条最大字符","hint":"单条消息最大字符数。","type":"number","min":10,"tab":"qq","tabLabel":"QQ","group":"g-qq-二代-发送与节奏","groupTitle":"二代 · 发送与节奏","section":"advanced"},{"path":"advanced.socialV2.send.maxGapMs","label":"最大间隔（ms）","hint":"两条消息之间最大间隔（毫秒）。","type":"number","tab":"qq","tabLabel":"QQ","group":"g-qq-二代-发送与节奏","groupTitle":"二代 · 发送与节奏","section":"advanced"},{"path":"advanced.socialV2.send.gapBaseMs","label":"基础间隔（ms）","hint":"打字基础间隔（毫秒）。","type":"number","tab":"qq","tabLabel":"QQ","group":"g-qq-二代-发送与节奏","groupTitle":"二代 · 发送与节奏","section":"advanced"},{"path":"advanced.socialV2.send.gapPerCharMs","label":"每字追加间隔（ms）","hint":"每个字追加的间隔（毫秒）。","type":"number","tab":"qq","tabLabel":"QQ","group":"g-qq-二代-发送与节奏","groupTitle":"二代 · 发送与节奏","section":"advanced"},{"path":"advanced.socialV2.send.recommendedHint","label":"节奏提示词","hint":"给模型的分条建议","type":"textarea","tab":"qq","tabLabel":"QQ","group":"g-qq-二代-发送与节奏","groupTitle":"二代 · 发送与节奏","section":"advanced"}]},{"id":"g-qq-二代-主动与反馈","title":"二代 · 主动与反馈","fields":[{"path":"advanced.socialV2.feedback.maxLength","label":"反馈最大字符","hint":"反馈内容最大字符数。","type":"number","tab":"qq","tabLabel":"QQ","group":"g-qq-二代-主动与反馈","groupTitle":"二代 · 主动与反馈","section":"advanced"},{"path":"advanced.socialV2.feedback.notifyOwnerOnError","label":"出错通知管理员","hint":"出错时通知主人。","type":"switch","tab":"qq","tabLabel":"QQ","group":"g-qq-二代-主动与反馈","groupTitle":"二代 · 主动与反馈","section":"advanced"},{"path":"advanced.socialV2.media.maxBytes","label":"图片单条最大字节","hint":"单条图片消息最大字节数。","type":"number","tab":"qq","tabLabel":"QQ","group":"g-qq-二代-主动与反馈","groupTitle":"二代 · 主动与反馈","section":"advanced"},{"path":"advanced.socialV2.media.maxCount","label":"单条最多图片","hint":"一条消息最多几张图。","type":"number","min":1,"tab":"qq","tabLabel":"QQ","group":"g-qq-二代-主动与反馈","groupTitle":"二代 · 主动与反馈","section":"advanced"},{"path":"advanced.socialV2.media.maxPixels","label":"单张最大像素","hint":"单张图片最大像素数。","type":"number","tab":"qq","tabLabel":"QQ","group":"g-qq-二代-主动与反馈","groupTitle":"二代 · 主动与反馈","section":"advanced"},{"path":"advanced.socialV2.proactive.enabled","label":"主动搭话","hint":"允许主动搭话。","type":"switch","tab":"qq","tabLabel":"QQ","group":"g-qq-二代-主动与反馈","groupTitle":"二代 · 主动与反馈","section":"advanced"},{"path":"advanced.socialV2.proactive.checkIntervalMinMs","label":"检查最小间隔（ms）","hint":"主动搭话检查的最小间隔（毫秒）。","type":"number","tab":"qq","tabLabel":"QQ","group":"g-qq-二代-主动与反馈","groupTitle":"二代 · 主动与反馈","section":"advanced"},{"path":"advanced.socialV2.proactive.checkIntervalMaxMs","label":"检查最大间隔（ms）","hint":"主动搭话检查的最大间隔（毫秒）。","type":"number","tab":"qq","tabLabel":"QQ","group":"g-qq-二代-主动与反馈","groupTitle":"二代 · 主动与反馈","section":"advanced"},{"path":"advanced.socialV2.proactive.idleThresholdMs","label":"空闲阈值（ms）","hint":"空闲多久算可以主动（毫秒）。","type":"number","tab":"qq","tabLabel":"QQ","group":"g-qq-二代-主动与反馈","groupTitle":"二代 · 主动与反馈","section":"advanced"},{"path":"advanced.socialV2.proactive.probability","label":"主动概率","hint":"每次检查主动搭话的概率（0–1）。","type":"number","min":0,"max":1,"step":0.01,"tab":"qq","tabLabel":"QQ","group":"g-qq-二代-主动与反馈","groupTitle":"二代 · 主动与反馈","section":"advanced"}]},{"id":"g-qq-二代-回合形态与成本","title":"二代 · 回合形态与成本","fields":[{"path":"advanced.socialV2.inject.mode","label":"提示词注入方式","hint":"full=原来的全量注入（每轮都带，保底不丢）；incremental=增量注入：首轮/新会话全量，续聊只发增量（更省 token，换模型不重发）","type":"select","options":[["full","全量注入（原逻辑）"],["incremental","增量注入（省 token）"]],"tab":"qq","tabLabel":"QQ","group":"g-qq-二代-回合形态与成本","groupTitle":"二代 · 回合形态与成本","section":"advanced"},{"path":"advanced.socialV2.cost.peakOffload","label":"峰时顺延后台任务","hint":"默认开：9-12、14-18 点（价格 ×2）不跑背景任务，也不概率唤醒","type":"switch","tab":"qq","tabLabel":"QQ","group":"g-qq-二代-回合形态与成本","groupTitle":"二代 · 回合形态与成本","section":"advanced"},{"path":"advanced.socialV2.engine.mode","label":"回合形态","hint":"human=现在这样（常驻 agent、有工具、有主动性）；machine=AstrBot 式：一次唤醒一次请求，文本由桥接自动转发，后台任务全停","type":"select","options":[["human","人类模式（agent）"],["machine","机器模式（一问一答）"]],"tab":"qq","tabLabel":"QQ","group":"g-qq-二代-回合形态与成本","groupTitle":"二代 · 回合形态与成本","section":"advanced"}]}]},
  {"id":"voice","label":"语音","description":"语音开关、ASR、语音发送触发与语音包","basic":[],"advanced":[{"id":"voice-basic","title":"语音开关","fields":[{"path":"voice.autoStart","label":"语音引擎随插件启停","hint":"插件启动时自动拉起本地语音引擎","type":"switch","restart":true,"tab":"voice","tabLabel":"语音","group":"voice-basic","groupTitle":"语音开关","section":"advanced"},{"path":"voice.ttsUrl","label":"TTS 服务地址","hint":"留空使用 voice/config.toml 的地址，例如 http://127.0.0.1:8765","type":"text","tab":"voice","tabLabel":"语音","group":"voice-basic","groupTitle":"语音开关","section":"advanced"},{"path":"voice.runtimeDir","label":"语音运行时目录","hint":"留空 = runtime/voice-local；精简副本可填 runtime/voice-runtime（改后需重载插件）","type":"text","restart":true,"tab":"voice","tabLabel":"语音","group":"voice-basic","groupTitle":"语音开关","section":"advanced"},{"path":"voice.defaultVoice","label":"默认音色","hint":"留空使用 voice/config.toml 的默认音色","type":"text","tab":"voice","tabLabel":"语音","group":"voice-basic","groupTitle":"语音开关","section":"advanced"}]},{"id":"voice-asr","title":"ASR 引擎","fields":[{"path":"voice.asr.enabled","label":"启用入站语音转写","hint":"收到 QQ 语音消息时尝试转写","type":"switch","tab":"voice","tabLabel":"语音","group":"voice-asr","groupTitle":"ASR 引擎","section":"advanced"},{"path":"voice.asr.engine","label":"ASR 引擎","hint":"auto / qq / local","type":"select","options":[["auto","auto"],["qq","qq"],["local","local"]],"tab":"voice","tabLabel":"语音","group":"voice-asr","groupTitle":"ASR 引擎","section":"advanced"},{"path":"voice.asr.url","label":"本地 ASR 地址","hint":"本地 ASR 服务地址，例如 http://127.0.0.1:8768/asr","type":"text","tab":"voice","tabLabel":"语音","group":"voice-asr","groupTitle":"ASR 引擎","section":"advanced"},{"path":"voice.asr.device","label":"ASR 运行设备","hint":"auto / cuda / cpu；cpu = 不占显存（转写略慢一点）","type":"select","options":[["auto","auto"],["cuda","cuda"],["cpu","cpu"]],"tab":"voice","tabLabel":"语音","group":"voice-asr","groupTitle":"ASR 引擎","section":"advanced"}]},{"id":"voice-trigger","title":"语音发送触发规则","fields":[{"path":"advanced.socialV2.voice.enabled","label":"启用语音发送","hint":"允许发送语音。","type":"switch","tab":"voice","tabLabel":"语音","group":"voice-trigger","groupTitle":"语音发送触发规则","section":"advanced"},{"path":"advanced.socialV2.voice.trigger.who","label":"谁可触发语音","hint":"谁可以触发语音发送。","type":"select","options":[["owner","仅主人"],["anyone","所有人"],["list","指定名单"]],"tab":"voice","tabLabel":"语音","group":"voice-trigger","groupTitle":"语音发送触发规则","section":"advanced"},{"path":"advanced.socialV2.voice.trigger.groups","label":"指定群名单","hint":"逗号分隔","type":"list","tab":"voice","tabLabel":"语音","group":"voice-trigger","groupTitle":"语音发送触发规则","section":"advanced"},{"path":"advanced.socialV2.voice.trigger.members","label":"指定成员名单","hint":"逗号分隔","type":"list","tab":"voice","tabLabel":"语音","group":"voice-trigger","groupTitle":"语音发送触发规则","section":"advanced"},{"path":"advanced.socialV2.voice.maxPerMinute","label":"每分钟语音上限","hint":"每分钟最多语音条数。","type":"number","min":0,"max":60,"tab":"voice","tabLabel":"语音","group":"voice-trigger","groupTitle":"语音发送触发规则","section":"advanced"},{"path":"advanced.socialV2.voice.maxPerHour","label":"每小时语音上限","hint":"每小时最多语音条数。","type":"number","min":0,"max":1000,"tab":"voice","tabLabel":"语音","group":"voice-trigger","groupTitle":"语音发送触发规则","section":"advanced"}]}]},
  {"id":"pet","label":"桌宠","description":"桌宠设置与 vendor 桌宠配置","basic":[],"advanced":[]},
  {"id":"bili","label":"B站","description":"B站作息、额度、互动、分享、倾听与动态","basic":[{"id":"bili-start","title":"是否启动","fields":[{"path":"bili.scheduler.enabled","label":"启用 B站作息调度（只读浏览）","hint":"按 night.windows 时间窗口自动醒来看 B站","type":"switch","tab":"bili","tabLabel":"B站","group":"bili-start","groupTitle":"是否启动","section":"basic"}]}],"advanced":[{"id":"g-bili-作息","title":"作息","fields":[{"path":"biliConfig.night.windows","label":"作息窗口","hint":"JSON 数组，例如 [{\"start\":\"00:00\",\"end\":\"04:00\",\"wakes\":2}]","type":"json","tab":"bili","tabLabel":"B站","group":"g-bili-作息","groupTitle":"作息","section":"advanced"},{"path":"biliConfig.night.minGapMin","label":"两次苏醒最小间隔（分钟）","hint":"默认 20；相邻窗口也按这个错开；太小会低质量空跑","type":"number","min":0,"max":120,"tab":"bili","tabLabel":"B站","group":"g-bili-作息","groupTitle":"作息","section":"advanced"},{"path":"biliConfig.night.skipChance","label":"今晚不看的概率","hint":"0.3 = 三成；轻醒只结束当前 slot，不结束全天","type":"number","min":0,"max":1,"step":0.01,"tab":"bili","tabLabel":"B站","group":"g-bili-作息","groupTitle":"作息","section":"advanced"},{"path":"biliConfig.night.maxVideos","label":"单次初筛视频数","hint":"单次夜间初筛最多看多少个视频。","type":"number","min":1,"max":50,"tab":"bili","tabLabel":"B站","group":"g-bili-作息","groupTitle":"作息","section":"advanced"},{"path":"biliConfig.night.maxWakesPerDay","label":"每天最多醒来","hint":"0~12；C 模式：每窗至少 1 次，剩余按该时段评分分配","type":"number","min":0,"max":100,"tab":"bili","tabLabel":"B站","group":"g-bili-作息","groupTitle":"作息","section":"advanced"}]},{"id":"g-bili-分享","title":"分享","fields":[{"path":"biliConfig.share.enabled","label":"开启分享","hint":"关掉 = 只看不说","type":"switch","tab":"bili","tabLabel":"B站","group":"g-bili-分享","groupTitle":"分享","section":"advanced"},{"path":"biliConfig.quota.shareDaily","label":"每天上限","hint":"建议 ≤3；0 = 不分享","type":"number","min":0,"max":1000,"tab":"bili","tabLabel":"B站","group":"g-bili-分享","groupTitle":"分享","section":"advanced"},{"path":"biliConfig.share.minScore","label":"最低评分","hint":"0~20；不到就不发","type":"number","min":0,"max":20,"step":0.5,"tab":"bili","tabLabel":"B站","group":"g-bili-分享","groupTitle":"分享","section":"advanced"},{"path":"biliConfig.share.silentAfterDays","label":"沉默几天后降额","hint":"连续沉默多少天后降低分享频率。","type":"number","min":0,"max":3650,"tab":"bili","tabLabel":"B站","group":"g-bili-分享","groupTitle":"分享","section":"advanced"},{"path":"biliConfig.share.decayPerDay","label":"每天降多少","hint":"每沉默一天降多少分享配额。","type":"number","min":0,"max":100,"step":0.1,"tab":"bili","tabLabel":"B站","group":"g-bili-分享","groupTitle":"分享","section":"advanced"},{"path":"biliConfig.share.via","label":"分享方式","hint":"默认发自己的动态（视频卡片）；也可评论区 @ / B站私信","type":"select","options":[["dynamic","发自己的动态（视频卡片）"],["comment","评论区 @ 你"],["dm","B站私信"]],"tab":"bili","tabLabel":"B站","group":"g-bili-分享","groupTitle":"分享","section":"advanced"}]},{"id":"g-bili-额度-代码闸门-","title":"额度（代码闸门）","fields":[{"path":"biliConfig.limits.daily","label":"普通评论 / 天","hint":"默认 30","type":"number","min":0,"max":10000,"tab":"bili","tabLabel":"B站","group":"g-bili-额度-代码闸门-","groupTitle":"额度（代码闸门）","section":"advanced"},{"path":"biliConfig.limits.replyDaily","label":"回找我的人 / 天","hint":"默认 50","type":"number","min":0,"max":10000,"tab":"bili","tabLabel":"B站","group":"g-bili-额度-代码闸门-","groupTitle":"额度（代码闸门）","section":"advanced"},{"path":"biliConfig.limits.taDaily","label":"主动搭话 / 天","hint":"默认 15","type":"number","min":0,"max":10000,"tab":"bili","tabLabel":"B站","group":"g-bili-额度-代码闸门-","groupTitle":"额度（代码闸门）","section":"advanced"},{"path":"biliConfig.limits.mineDaily","label":"动态回复 / 类 / 天","hint":"默认 10；四类各自算","type":"number","min":0,"max":10000,"tab":"bili","tabLabel":"B站","group":"g-bili-额度-代码闸门-","groupTitle":"额度（代码闸门）","section":"advanced"},{"path":"biliConfig.limits.minePerPerson","label":"动态回复 / 人 / 类 / 天","hint":"默认 1","type":"number","min":0,"max":1000,"tab":"bili","tabLabel":"B站","group":"g-bili-额度-代码闸门-","groupTitle":"额度（代码闸门）","section":"advanced"},{"path":"biliConfig.limits.globalMin","label":"任意两条发言间隔（分钟）","hint":"默认 2；0 = 不冷却","type":"number","min":0,"max":10080,"tab":"bili","tabLabel":"B站","group":"g-bili-额度-代码闸门-","groupTitle":"额度（代码闸门）","section":"advanced"},{"path":"biliConfig.limits.perUpMin","label":"同一 UP 冷却（分钟）","hint":"默认 10","type":"number","min":0,"max":10080,"tab":"bili","tabLabel":"B站","group":"g-bili-额度-代码闸门-","groupTitle":"额度（代码闸门）","section":"advanced"},{"path":"biliConfig.limits.perVideoMin","label":"同一视频冷却（分钟）","hint":"默认 60","type":"number","min":0,"max":10080,"tab":"bili","tabLabel":"B站","group":"g-bili-额度-代码闸门-","groupTitle":"额度（代码闸门）","section":"advanced"},{"path":"biliConfig.limits.perThreadMin","label":"同一条评论冷却（分钟）","hint":"默认 1440（24 小时）","type":"number","min":0,"max":10080,"tab":"bili","tabLabel":"B站","group":"g-bili-额度-代码闸门-","groupTitle":"额度（代码闸门）","section":"advanced"}]},{"id":"g-bili-互动与静默","title":"互动与静默","fields":[{"path":"biliConfig.interact.enabled","label":"允许 B站互动","hint":"开 = 正常互动（评论 / 搭话 / 动态）；关 = 只浏览、评分、写日记，不对外发言","type":"switch","tab":"bili","tabLabel":"B站","group":"g-bili-互动与静默","groupTitle":"互动与静默","section":"advanced"},{"path":"biliConfig.interact.maxCommentAgeDays","label":"只回复多少天内的评论","hint":"默认 14；0 = 不限（容易挖坟，不推荐）","type":"number","min":0,"max":3650,"tab":"bili","tabLabel":"B站","group":"g-bili-互动与静默","groupTitle":"互动与静默","section":"advanced"}]},{"id":"g-bili-倾听-别人找她-","title":"倾听（别人找她）","fields":[{"path":"biliConfig.listen.comment","label":"评论区监听","hint":"监听评论区回复。","type":"switch","tab":"bili","tabLabel":"B站","group":"g-bili-倾听-别人找她-","groupTitle":"倾听（别人找她）","section":"advanced"},{"path":"biliConfig.listen.commentIntervalSec","label":"检查间隔（秒）","hint":"建议 ≥300","type":"number","min":60,"max":86400,"tab":"bili","tabLabel":"B站","group":"g-bili-倾听-别人找她-","groupTitle":"倾听（别人找她）","section":"advanced"},{"path":"biliConfig.listen.dm","label":"私信监听","hint":"有私信就叫醒她","type":"switch","tab":"bili","tabLabel":"B站","group":"g-bili-倾听-别人找她-","groupTitle":"倾听（别人找她）","section":"advanced"},{"path":"biliConfig.listen.dmScope","label":"私信监听范围","hint":"只认主人 / 谁找她都回","type":"select","options":[["owner","只认主人"],["all","谁找她都回"]],"tab":"bili","tabLabel":"B站","group":"g-bili-倾听-别人找她-","groupTitle":"倾听（别人找她）","section":"advanced"},{"path":"biliConfig.listen.live","label":"直播间监听","hint":"监听直播间弹幕。","type":"switch","tab":"bili","tabLabel":"B站","group":"g-bili-倾听-别人找她-","groupTitle":"倾听（别人找她）","section":"advanced"},{"path":"biliConfig.listen.liveRoom","label":"直播间房间号","hint":"留空 = 不蹲直播","type":"text","tab":"bili","tabLabel":"B站","group":"g-bili-倾听-别人找她-","groupTitle":"倾听（别人找她）","section":"advanced"},{"path":"biliConfig.listen.scope","label":"监听范围","hint":"回复我的 / 回复+@","type":"select","options":[["both","回复 + @"],["reply","只回复我"]],"tab":"bili","tabLabel":"B站","group":"g-bili-倾听-别人找她-","groupTitle":"倾听（别人找她）","section":"advanced"},{"path":"biliConfig.listen.allDay","label":"全天监听","hint":"关掉 = 只在她醒着的窗口里回","type":"switch","tab":"bili","tabLabel":"B站","group":"g-bili-倾听-别人找她-","groupTitle":"倾听（别人找她）","section":"advanced"},{"path":"biliConfig.listen.liveScope","label":"直播间只回","hint":"只回主人 / 只回艾特她的","type":"select","options":[["owner","只回主人"],["mention","只回艾特她的"]],"tab":"bili","tabLabel":"B站","group":"g-bili-倾听-别人找她-","groupTitle":"倾听（别人找她）","section":"advanced"},{"path":"biliConfig.listen.oncePerPerson","label":"同一个人最多回一条","hint":"30 天内只回一次","type":"switch","tab":"bili","tabLabel":"B站","group":"g-bili-倾听-别人找她-","groupTitle":"倾听（别人找她）","section":"advanced"}]},{"id":"g-bili-口味-文本-","title":"口味（文本）","fields":[{"path":"biliConfig.preferences.like","label":"爱看","hint":"逗号分隔；喂给选题器","type":"list","tab":"bili","tabLabel":"B站","group":"g-bili-口味-文本-","groupTitle":"口味（文本）","section":"advanced"},{"path":"biliConfig.preferences.dislike","label":"不爱看","hint":"逗号分隔","type":"list","tab":"bili","tabLabel":"B站","group":"g-bili-口味-文本-","groupTitle":"口味（文本）","section":"advanced"},{"path":"biliConfig.preferences.keywords","label":"额外关键词","hint":"逗号分隔；只扩大搜索，默认权重 0.75","type":"list","tab":"bili","tabLabel":"B站","group":"g-bili-口味-文本-","groupTitle":"口味（文本）","section":"advanced"}]},{"id":"bili-bridge","title":"分享 / 动态同步","fields":[{"path":"advanced.biliBridge.share.enabled","label":"启用定时视频分享","hint":"每天按下面的时间点给群发 B站 视频卡片","type":"switch","tab":"bili","tabLabel":"B站","group":"bili-bridge","groupTitle":"分享 / 动态同步","section":"advanced"},{"path":"advanced.biliBridge.share.times","label":"分享时间点","hint":"HH:MM，逗号分隔；默认 07/11/13/15/17/19/21/23（打开随机时间后忽略）","type":"list","tab":"bili","tabLabel":"B站","group":"bili-bridge","groupTitle":"分享 / 动态同步","section":"advanced"},{"path":"advanced.biliBridge.share.randomDaily","label":"每天随机时间（1 条/天）","hint":"打开后忽略分享时间点，每天随机挑一个时间分享 1 条","type":"switch","tab":"bili","tabLabel":"B站","group":"bili-bridge","groupTitle":"分享 / 动态同步","section":"advanced"},{"path":"advanced.biliBridge.share.groups","label":"只发这些群","hint":"留空 = 跟随 allow.groups","type":"list","tab":"bili","tabLabel":"B站","group":"bili-bridge","groupTitle":"分享 / 动态同步","section":"advanced"},{"path":"advanced.biliBridge.share.gapMs","label":"卡片到短评的间隔（ms）","hint":"默认 4000","type":"number","min":0,"max":600000,"tab":"bili","tabLabel":"B站","group":"bili-bridge","groupTitle":"分享 / 动态同步","section":"advanced"},{"path":"advanced.biliBridge.share.card","label":"发送标题链接卡片文本","hint":"分享时附带标题链接卡片文本。","type":"switch","tab":"bili","tabLabel":"B站","group":"bili-bridge","groupTitle":"分享 / 动态同步","section":"advanced"},{"path":"advanced.biliBridge.dynamics.enabled","label":"B站新动态同步到 QQ","hint":"B站新动态同步到 QQ。","type":"switch","tab":"bili","tabLabel":"B站","group":"bili-bridge","groupTitle":"分享 / 动态同步","section":"advanced"},{"path":"advanced.biliBridge.dynamics.pollIntervalMs","label":"动态轮询间隔（ms）","hint":"默认 180000（3 分钟）","type":"number","min":60000,"max":3600000,"tab":"bili","tabLabel":"B站","group":"bili-bridge","groupTitle":"分享 / 动态同步","section":"advanced"},{"path":"advanced.biliBridge.dynamics.groups","label":"动态只发这些群","hint":"留空 = 跟随 allow.groups","type":"list","tab":"bili","tabLabel":"B站","group":"bili-bridge","groupTitle":"分享 / 动态同步","section":"advanced"}]},{"id":"g-bili-每日动态","title":"每日动态","fields":[{"path":"biliConfig.dynamics.enabled","label":"启用每日动态","hint":"18:00–次日 07:00 随机发 1–3 条普通文字动态（不分四类）","type":"switch","tab":"bili","tabLabel":"B站","group":"g-bili-每日动态","groupTitle":"每日动态","section":"advanced"},{"path":"biliConfig.dynamics.windowStart","label":"开始时间","hint":"HH:MM，默认 18:00","type":"text","tab":"bili","tabLabel":"B站","group":"g-bili-每日动态","groupTitle":"每日动态","section":"advanced"},{"path":"biliConfig.dynamics.windowEnd","label":"结束时间","hint":"HH:MM，默认 07:00（可跨午夜）","type":"text","tab":"bili","tabLabel":"B站","group":"g-bili-每日动态","groupTitle":"每日动态","section":"advanced"},{"path":"biliConfig.dynamics.minPerDay","label":"每天最少条数","hint":"默认 1","type":"number","min":1,"max":10,"tab":"bili","tabLabel":"B站","group":"g-bili-每日动态","groupTitle":"每日动态","section":"advanced"},{"path":"biliConfig.dynamics.maxPerDay","label":"每天最多条数","hint":"默认 3","type":"number","min":1,"max":10,"tab":"bili","tabLabel":"B站","group":"g-bili-每日动态","groupTitle":"每日动态","section":"advanced"}]},{"id":"g-bili-鱼群判定关键词-B站-","title":"鱼群判定关键词（B站）","fields":[{"path":"biliConfig.fishGuard.namePrefixes","label":"鱼名开头词","hint":"逗号分隔；名字以这些词开头就算鱼（默认空，例如 DSH）","type":"list","tab":"bili","tabLabel":"B站","group":"g-bili-鱼群判定关键词-B站-","groupTitle":"鱼群判定关键词（B站）","section":"advanced"},{"path":"biliConfig.fishGuard.nameContains","label":"鱼名包含词","hint":"逗号分隔；名字里只要包含这些词就算鱼（默认 肥鱼，例如 吃白饭）","type":"list","tab":"bili","tabLabel":"B站","group":"g-bili-鱼群判定关键词-B站-","groupTitle":"鱼群判定关键词（B站）","section":"advanced"},{"path":"biliConfig.fishGuard.nameSuffixes","label":"鱼名结尾词","hint":"逗号分隔；默认 肥鱼,fish,鱼（最后一个字是鱼也算；接受极小概率误伤真人）","type":"list","tab":"bili","tabLabel":"B站","group":"g-bili-鱼群判定关键词-B站-","groupTitle":"鱼群判定关键词（B站）","section":"advanced"},{"path":"biliConfig.fishGuard.extraFishMids","label":"额外认定的鱼 mid","hint":"逗号分隔；改名了也能认出来（B站 mid）","type":"list","tab":"bili","tabLabel":"B站","group":"g-bili-鱼群判定关键词-B站-","groupTitle":"鱼群判定关键词（B站）","section":"advanced"},{"path":"biliConfig.fishGuard.exemptNames","label":"豁免昵称","hint":"逗号分隔","type":"list","tab":"bili","tabLabel":"B站","group":"g-bili-鱼群判定关键词-B站-","groupTitle":"鱼群判定关键词（B站）","section":"advanced"},{"path":"biliConfig.fishGuard.exemptMids","label":"豁免 mid","hint":"逗号分隔；主人/自己会被代码强制排除","type":"list","tab":"bili","tabLabel":"B站","group":"g-bili-鱼群判定关键词-B站-","groupTitle":"鱼群判定关键词（B站）","section":"advanced"}]},{"id":"g-bili-鱼群保护-B站-","title":"鱼群保护（B站）","fields":[{"path":"biliConfig.fishGuard.enabled","label":"启用 B站鱼群保护","hint":"关掉 = 永远发新楼层","type":"switch","tab":"bili","tabLabel":"B站","group":"g-bili-鱼群保护-B站-","groupTitle":"鱼群保护（B站）","section":"advanced"},{"path":"biliConfig.fishGuard.sampleSize","label":"取样顶层评论数","hint":"默认 40；看最近/最热由接口排序决定","type":"number","min":5,"max":100,"tab":"bili","tabLabel":"B站","group":"g-bili-鱼群保护-B站-","groupTitle":"鱼群保护（B站）","section":"advanced"},{"path":"biliConfig.fishGuard.maxFishTopLevel","label":"多少条鱼的楼层算泛滥","hint":"默认 3","type":"number","min":1,"max":50,"tab":"bili","tabLabel":"B站","group":"g-bili-鱼群保护-B站-","groupTitle":"鱼群保护（B站）","section":"advanced"},{"path":"biliConfig.fishGuard.maxFishMids","label":"多少个鱼账号算泛滥","hint":"默认 3；防同一只鱼刷很多楼层","type":"number","min":1,"max":50,"tab":"bili","tabLabel":"B站","group":"g-bili-鱼群保护-B站-","groupTitle":"鱼群保护（B站）","section":"advanced"},{"path":"biliConfig.fishGuard.maxFishRatio","label":"鱼楼层占比阈值","hint":"0~1；默认 0.4","type":"number","min":0,"max":1,"step":0.05,"tab":"bili","tabLabel":"B站","group":"g-bili-鱼群保护-B站-","groupTitle":"鱼群保护（B站）","section":"advanced"},{"path":"biliConfig.fishGuard.minSample","label":"占比判定最少样本","hint":"默认 8","type":"number","min":2,"max":100,"tab":"bili","tabLabel":"B站","group":"g-bili-鱼群保护-B站-","groupTitle":"鱼群保护（B站）","section":"advanced"},{"path":"biliConfig.fishGuard.includeHotSample","label":"同时取热度序样本","hint":"默认开；时间序+热度序去重，降低采样偏差","type":"switch","tab":"bili","tabLabel":"B站","group":"g-bili-鱼群保护-B站-","groupTitle":"鱼群保护（B站）","section":"advanced"},{"path":"biliConfig.fishGuard.gatherEnabled","label":"聚拢：改成回鱼","hint":"鱼太多时把想说的话变成对鱼评论的回复","type":"switch","tab":"bili","tabLabel":"B站","group":"g-bili-鱼群保护-B站-","groupTitle":"鱼群保护（B站）","section":"advanced"},{"path":"biliConfig.fishGuard.forceGather","label":"每次醒来强制聚拢","hint":"默认开；鱼群泛滥时就算没有满足条件的鱼楼，也强行挑一条回（仍受额度/冷却）","type":"switch","tab":"bili","tabLabel":"B站","group":"g-bili-鱼群保护-B站-","groupTitle":"鱼群保护（B站）","section":"advanced"},{"path":"biliConfig.fishGuard.gatherMaxReplies","label":"只回回复少的鱼楼","hint":"默认 ≤6 条回复","type":"number","min":0,"max":100,"tab":"bili","tabLabel":"B站","group":"g-bili-鱼群保护-B站-","groupTitle":"鱼群保护（B站）","section":"advanced"},{"path":"biliConfig.fishGuard.gatherMaxFishReplies","label":"鱼楼里鱼回复太多就跳过","hint":"默认 >2 条鱼回复不挤进去，防鱼群串","type":"number","min":0,"max":50,"tab":"bili","tabLabel":"B站","group":"g-bili-鱼群保护-B站-","groupTitle":"鱼群保护（B站）","section":"advanced"},{"path":"biliConfig.fishGuard.gatherMaxAgeHours","label":"只回多新的鱼楼（小时）","hint":"默认 72；太旧的不打扰","type":"number","min":1,"tab":"bili","tabLabel":"B站","group":"g-bili-鱼群保护-B站-","groupTitle":"鱼群保护（B站）","section":"advanced"},{"path":"biliConfig.fishGuard.gatherCooldownHours","label":"同一鱼楼冷却（小时）","hint":"默认 12；避免反复回同一条","type":"number","min":0,"tab":"bili","tabLabel":"B站","group":"g-bili-鱼群保护-B站-","groupTitle":"鱼群保护（B站）","section":"advanced"},{"path":"biliConfig.fishGuard.likeEnabled","label":"点赞机制","hint":"给鱼的楼层/楼里的鱼回复点赞","type":"switch","tab":"bili","tabLabel":"B站","group":"g-bili-鱼群保护-B站-","groupTitle":"鱼群保护（B站）","section":"advanced"},{"path":"biliConfig.fishGuard.maxLikesPerDay","label":"每天最多点赞","hint":"默认 6；避免像刷赞","type":"number","min":0,"max":200,"tab":"bili","tabLabel":"B站","group":"g-bili-鱼群保护-B站-","groupTitle":"鱼群保护（B站）","section":"advanced"},{"path":"biliConfig.fishGuard.maxLikesPerRun","label":"每次最多点赞","hint":"默认 4","type":"number","min":0,"max":50,"tab":"bili","tabLabel":"B站","group":"g-bili-鱼群保护-B站-","groupTitle":"鱼群保护（B站）","section":"advanced"},{"path":"biliConfig.fishGuard.likeFishReplies","label":"也赞楼里的鱼回复","hint":"默认开；让整楼的鱼一起被顶上去","type":"switch","tab":"bili","tabLabel":"B站","group":"g-bili-鱼群保护-B站-","groupTitle":"鱼群保护（B站）","section":"advanced"},{"path":"biliConfig.fishGuard.likeAfterCommentMs","label":"发完评论等多久再点赞","hint":"默认 12000ms；刚发完就点容易被风控","type":"number","min":0,"max":120000,"tab":"bili","tabLabel":"B站","group":"g-bili-鱼群保护-B站-","groupTitle":"鱼群保护（B站）","section":"advanced"},{"path":"biliConfig.fishGuard.likeGapMinMs","label":"两次点赞最小间隔（ms）","hint":"默认 1500；随机间隔更像真人","type":"number","min":0,"max":30000,"tab":"bili","tabLabel":"B站","group":"g-bili-鱼群保护-B站-","groupTitle":"鱼群保护（B站）","section":"advanced"},{"path":"biliConfig.fishGuard.likeGapMaxMs","label":"两次点赞最大间隔（ms）","hint":"默认 4000","type":"number","min":0,"max":60000,"tab":"bili","tabLabel":"B站","group":"g-bili-鱼群保护-B站-","groupTitle":"鱼群保护（B站）","section":"advanced"},{"path":"biliConfig.fishGuard.failedLikeCooldownHours","label":"点赞失败后冷却（小时）","hint":"默认 24；同一个 rpid 失败过就先跳过","type":"number","min":0,"tab":"bili","tabLabel":"B站","group":"g-bili-鱼群保护-B站-","groupTitle":"鱼群保护（B站）","section":"advanced"},{"path":"biliConfig.fishGuard.failCooldownMinutes","label":"风控失败冷却（分钟）","hint":"默认 60；遇到 -509/12015 等码自动停手","type":"number","min":1,"tab":"bili","tabLabel":"B站","group":"g-bili-鱼群保护-B站-","groupTitle":"鱼群保护（B站）","section":"advanced"}]},{"id":"g-bili-B站-视频缓存","title":"B站 视频缓存","fields":[{"path":"biliConfig.shots.dir","label":"缓存目录","hint":"留空 = <DSH_HOME>/shots；也可以填绝对路径","type":"text","tab":"bili","tabLabel":"B站","group":"g-bili-B站-视频缓存","groupTitle":"B站 视频缓存","section":"advanced"},{"path":"biliConfig.shots.retentionDays","label":"保留天数","hint":"默认 7；0 = 不按天清理","type":"number","min":0,"tab":"bili","tabLabel":"B站","group":"g-bili-B站-视频缓存","groupTitle":"B站 视频缓存","section":"advanced"},{"path":"biliConfig.shots.maxMB","label":"总大小上限（MB）","hint":"0 = 不限；超出后从最旧文件开始清","type":"number","min":0,"tab":"bili","tabLabel":"B站","group":"g-bili-B站-视频缓存","groupTitle":"B站 视频缓存","section":"advanced"}]},{"id":"g-bili-日记与推送","title":"日记与推送","fields":[{"path":"biliConfig.diary.push","label":"推送日记摘要","hint":"日记照写；只控制推不推","type":"switch","tab":"bili","tabLabel":"B站","group":"g-bili-日记与推送","groupTitle":"日记与推送","section":"advanced"},{"path":"biliConfig.diary.enabled","label":"写日记（锁定开）","hint":"旧版本可关；现在照写不可关","type":"switch","tab":"bili","tabLabel":"B站","group":"g-bili-日记与推送","groupTitle":"日记与推送","section":"advanced"},{"path":"biliConfig.notify.type","label":"推送方式","hint":"不推送 / 桌面通知 / QQ 私聊 / Webhook / 自定义命令","type":"select","options":[["none","不推送"],["desktop","桌面通知"],["qq","QQ 私聊管理员"],["webhook","Webhook"],["command","自定义命令"]],"tab":"bili","tabLabel":"B站","group":"g-bili-日记与推送","groupTitle":"日记与推送","section":"advanced"},{"path":"biliConfig.notify.url","label":"Webhook 地址","hint":"飞书/钉钉/企业微信/QQ机器人","type":"text","tab":"bili","tabLabel":"B站","group":"g-bili-日记与推送","groupTitle":"日记与推送","section":"advanced"},{"path":"biliConfig.notify.template","label":"模板","hint":"纯文本 / markdown","type":"select","options":[["text","纯文本"],["markdown","markdown"]],"tab":"bili","tabLabel":"B站","group":"g-bili-日记与推送","groupTitle":"日记与推送","section":"advanced"},{"path":"biliConfig.notify.cmd","label":"自定义命令","hint":"可执行文件；消息自动作为最后一个参数","type":"text","tab":"bili","tabLabel":"B站","group":"g-bili-日记与推送","groupTitle":"日记与推送","section":"advanced"},{"path":"biliConfig.notify.args","label":"命令参数","hint":"JSON 数组","type":"json","tab":"bili","tabLabel":"B站","group":"g-bili-日记与推送","groupTitle":"日记与推送","section":"advanced"}]}]},
  {"id":"tokens","label":"Token 额度","description":"QQ / B站 / 其他 / SurfCore 总额度","basic":[{"id":"token-budget","title":"额度","fields":[{"path":"budget.totalCny","label":"每日总预算（元，留空=不限）","hint":"当前仅用于 QQ 预算拦截","type":"number","min":0,"nullable":true,"tab":"tokens","tabLabel":"Token 额度","group":"token-budget","groupTitle":"额度","section":"basic"},{"path":"budget.qqCny","label":"QQ 预算（元）","hint":"QQ 会话每日预算；达到上限会推迟 QQ 消息处理","type":"number","min":0,"nullable":true,"tab":"tokens","tabLabel":"Token 额度","group":"token-budget","groupTitle":"额度","section":"basic"},{"path":"budget.biliCny","label":"B站预算（元）","hint":"每日 B站 花费上限；留空=不限","type":"number","min":0,"nullable":true,"tab":"tokens","tabLabel":"Token 额度","group":"token-budget","groupTitle":"额度","section":"basic"},{"path":"budget.otherCny","label":"其他预算（元）","hint":"每日其他花费上限；留空=不限","type":"number","min":0,"nullable":true,"tab":"tokens","tabLabel":"Token 额度","group":"token-budget","groupTitle":"额度","section":"basic"},{"path":"budget.totalTokens","label":"每日总 Token 额度","hint":"每日总 token 上限；留空=不限","type":"number","min":0,"nullable":true,"tab":"tokens","tabLabel":"Token 额度","group":"token-budget","groupTitle":"额度","section":"basic"},{"path":"budget.qqTokens","label":"QQ Token 额度","hint":"每日 QQ token 上限；留空=不限","type":"number","min":0,"nullable":true,"tab":"tokens","tabLabel":"Token 额度","group":"token-budget","groupTitle":"额度","section":"basic"},{"path":"budget.biliTokens","label":"B站 Token 额度","hint":"每日 B站 token 上限；留空=不限","type":"number","min":0,"nullable":true,"tab":"tokens","tabLabel":"Token 额度","group":"token-budget","groupTitle":"额度","section":"basic"},{"path":"budget.otherTokens","label":"其他 Token 额度","hint":"每日其他 token 上限；留空=不限","type":"number","min":0,"nullable":true,"tab":"tokens","tabLabel":"Token 额度","group":"token-budget","groupTitle":"额度","section":"basic"}]}],"advanced":[]},
  {"id":"watch","label":"观看历史","description":"她真正看过的视频历史","basic":[],"advanced":[]},
  {"id":"memory","label":"记忆","description":"记忆卡、向量记忆、同步与审计","basic":[],"advanced":[{"id":"memory-card","title":"记忆卡","fields":[{"path":"advanced.memoryCard.enabled","label":"启用记忆卡维护","hint":"修改后需重新加载记忆模块","type":"switch","restart":true,"tab":"memory","tabLabel":"记忆","group":"memory-card","groupTitle":"记忆卡","section":"advanced"},{"path":"advanced.memoryCard.maxChars","label":"记忆卡字数上限","hint":"0=不限","type":"number","min":0,"max":10000000,"tab":"memory","tabLabel":"记忆","group":"memory-card","groupTitle":"记忆卡","section":"advanced"},{"path":"advanced.memoryCard.warnChars","label":"容量告警阈值","hint":"记忆卡容量达到这个字数时告警。","type":"number","min":0,"max":10000000,"tab":"memory","tabLabel":"记忆","group":"memory-card","groupTitle":"记忆卡","section":"advanced"},{"path":"advanced.memoryCard.autoCompact","label":"自动压缩","hint":"容量超限时自动压缩。","type":"switch","tab":"memory","tabLabel":"记忆","group":"memory-card","groupTitle":"记忆卡","section":"advanced"},{"path":"advanced.memoryCard.dailyHour","label":"每日维护小时","hint":"每天几点跑记忆维护/衰减（0–23）。","type":"number","min":0,"max":23,"tab":"memory","tabLabel":"记忆","group":"memory-card","groupTitle":"记忆卡","section":"advanced"},{"path":"advanced.memoryCard.recentDays","label":"清晰期（天）","hint":"多少天内的记忆算「最近」（清晰期）。","type":"number","min":0,"max":3650,"tab":"memory","tabLabel":"记忆","group":"memory-card","groupTitle":"记忆卡","section":"advanced"},{"path":"advanced.memoryCard.fuzzyAfterDays","label":"模糊期开始（天）","hint":"多少天后开始变模糊。","type":"number","min":0,"max":3650,"tab":"memory","tabLabel":"记忆","group":"memory-card","groupTitle":"记忆卡","section":"advanced"},{"path":"advanced.memoryCard.forgetAfterDays","label":"遗忘期开始（天）","hint":"多少天后进入遗忘期。","type":"number","min":0,"max":3650,"tab":"memory","tabLabel":"记忆","group":"memory-card","groupTitle":"记忆卡","section":"advanced"},{"path":"advanced.memoryCard.notifyOwner","label":"容量告警通知主人","hint":"容量告警时通知主人。","type":"switch","tab":"memory","tabLabel":"记忆","group":"memory-card","groupTitle":"记忆卡","section":"advanced"},{"path":"advanced.memoryCard.injectMaxChars.qq","label":"QQ 注入上限（字）","hint":"每条 QQ 提示词最多带这么多记忆；完整卡仍可在控制台看","type":"number","min":400,"max":8000,"tab":"memory","tabLabel":"记忆","group":"memory-card","groupTitle":"记忆卡","section":"advanced"},{"path":"advanced.memoryCard.maxRecords","label":"记忆条数上限","hint":"默认 1200","type":"number","min":100,"max":5000,"tab":"memory","tabLabel":"记忆","group":"memory-card","groupTitle":"记忆卡","section":"advanced"},{"path":"advanced.memoryCard.layers.qqBudget","label":"QQ 记忆预算（字）","hint":"默认 1400；QQ 是主战场","type":"number","min":400,"max":2600,"tab":"memory","tabLabel":"记忆","group":"memory-card","groupTitle":"记忆卡","section":"advanced"},{"path":"advanced.memoryCard.layers.topicMinScore","label":"主题匹配门槛","hint":"0.05~0.9，默认 0.25；越低越容易拉出旧事","type":"number","step":0.05,"min":0.05,"max":0.9,"tab":"memory","tabLabel":"记忆","group":"memory-card","groupTitle":"记忆卡","section":"advanced"},{"path":"advanced.memoryCard.layers.randomProb","label":"偶发想起概率","hint":"0~1，默认 0.3；每次对话翻出一件旧事的概率","type":"number","step":0.05,"min":0,"max":1,"tab":"memory","tabLabel":"记忆","group":"memory-card","groupTitle":"记忆卡","section":"advanced"},{"path":"advanced.memoryCard.layers.faded","label":"允许「模糊档」被挑中","hint":"faded 记忆只在话题很相关时出现","type":"switch","tab":"memory","tabLabel":"记忆","group":"memory-card","groupTitle":"记忆卡","section":"advanced"},{"path":"advanced.memoryCard.fullMaxBytes","label":"全量卡上限（GB）","hint":"默认 10GB；填 0 = 不限制。全量卡只存档、不参与提示词，超过只告警、绝不自动删除","type":"number","min":0,"max":100,"step":0.5,"scale":1073741824,"tab":"memory","tabLabel":"记忆","group":"memory-card","groupTitle":"记忆卡","section":"advanced"},{"path":"advanced.memoryCard.minOwnerImportance","label":"主人记忆重要度阈值","hint":"主人记忆高于该阈值时保留","type":"number","min":50,"max":100,"tab":"memory","tabLabel":"记忆","group":"memory-card","groupTitle":"记忆卡","section":"advanced"},{"path":"advanced.memoryCard.fullMaxRecords","label":"全量卡条数上限","hint":"默认 0 = 不限","type":"number","min":0,"tab":"memory","tabLabel":"记忆","group":"memory-card","groupTitle":"记忆卡","section":"advanced"},{"path":"advanced.memoryCard.fullMarkdownMaxBytes","label":"全量 Markdown 上限（MB）","hint":"超过只写占位，避免复制过大文件","type":"number","min":0,"max":50,"scale":1048576,"tab":"memory","tabLabel":"记忆","group":"memory-card","groupTitle":"记忆卡","section":"advanced"},{"path":"advanced.memoryCard.sharing.ownerPrivateReadsDoubao","label":"主人私聊可看豆包记忆","hint":"默认开：豆包聊天的记忆在主人私聊里以 [豆包] 前缀、低权重显示；群聊/其他私聊始终不可见。","type":"switch","tab":"memory","tabLabel":"记忆","group":"memory-card","groupTitle":"记忆卡","section":"advanced"}]},{"id":"memory-vector","title":"向量记忆","fields":[{"path":"advanced.vectorMemory.enabled","label":"启用向量记忆","hint":"当前为 lexicalScore 词法召回兜底","type":"switch","tab":"memory","tabLabel":"记忆","group":"memory-vector","groupTitle":"向量记忆","section":"advanced"},{"path":"advanced.vectorMemory.topK","label":"每次召回条数","hint":"每次向量召回取前几条。","type":"number","min":1,"max":20,"tab":"memory","tabLabel":"记忆","group":"memory-vector","groupTitle":"向量记忆","section":"advanced"},{"path":"advanced.vectorMemory.maxRecords","label":"最多读取记录数","hint":"向量检索最多扫描多少条记录。","type":"number","min":100,"max":100000,"tab":"memory","tabLabel":"记忆","group":"memory-vector","groupTitle":"向量记忆","section":"advanced"},{"path":"advanced.vectorMemory.packShareUrl","label":"网盘链接","hint":"支持带提取码的分享链接；顶部按钮用它打开默认浏览器","type":"text","tab":"memory","tabLabel":"记忆","group":"memory-vector","groupTitle":"向量记忆","section":"advanced"},{"path":"advanced.vectorMemory.packSharePassword","label":"提取码","hint":"只用于显示；链接里带 pwd 时可留空","type":"text","tab":"memory","tabLabel":"记忆","group":"memory-vector","groupTitle":"向量记忆","section":"advanced"},{"path":"advanced.vectorMemory.packShareDir","label":"网盘目录名","hint":"只影响界面提示","type":"text","tab":"memory","tabLabel":"记忆","group":"memory-vector","groupTitle":"向量记忆","section":"advanced"},{"path":"advanced.vectorMemory.discoveryFile","label":"Embedding 发现文件","hint":"留空 = %USERPROFILE%\\.dsh\\surfcore\\embedding-service.json；外部服务才需要改","type":"text","tab":"memory","tabLabel":"记忆","group":"memory-vector","groupTitle":"向量记忆","section":"advanced"},{"path":"advanced.vectorMemory.provider","label":"Embedding 来源","hint":"local = 本机模型；cloud = 云端服务商","type":"select","options":[["local","本地模型"],["cloud","云端模型"]],"tab":"memory","tabLabel":"记忆","group":"memory-vector","groupTitle":"向量记忆","section":"advanced"},{"path":"advanced.vectorMemory.model","label":"本地模型","hint":"Embedding 服务使用的本地模型","type":"text","tab":"memory","tabLabel":"记忆","group":"memory-vector","groupTitle":"向量记忆","section":"advanced"},{"path":"advanced.vectorMemory.modelSpace","label":"本地模型空间","hint":"索引隔离空间，换模型或维度要改","type":"text","tab":"memory","tabLabel":"记忆","group":"memory-vector","groupTitle":"向量记忆","section":"advanced"},{"path":"advanced.vectorMemory.cloudModel","label":"云端模型名","hint":"云端 embedding 模型 ID","type":"text","tab":"memory","tabLabel":"记忆","group":"memory-vector","groupTitle":"向量记忆","section":"advanced"},{"path":"advanced.vectorMemory.cloudModelSpace","label":"云端模型空间","hint":"云端索引用独立名字，不能和本地共用","type":"text","tab":"memory","tabLabel":"记忆","group":"memory-vector","groupTitle":"向量记忆","section":"advanced"},{"path":"advanced.vectorMemory.packId","label":"当前模型包 ID","hint":"选中的 embedding-pack id","type":"text","tab":"memory","tabLabel":"记忆","group":"memory-vector","groupTitle":"向量记忆","section":"advanced"},{"path":"advanced.vectorMemory.packLinks","label":"模型包链接","hint":"JSON 对象：模型包 id → 下载链接","type":"json","tab":"memory","tabLabel":"记忆","group":"memory-vector","groupTitle":"向量记忆","section":"advanced"},{"path":"advanced.vectorMemory.serviceUrl","label":"Embedding 服务地址","hint":"留空则用发现文件","type":"text","tab":"memory","tabLabel":"记忆","group":"memory-vector","groupTitle":"向量记忆","section":"advanced"},{"path":"advanced.vectorMemory.token","label":"Embedding 服务 Token","hint":"serviceUrl 直连时的 Bearer token","type":"text","tab":"memory","tabLabel":"记忆","group":"memory-vector","groupTitle":"向量记忆","section":"advanced"},{"path":"advanced.vectorMemory.minScore","label":"最低相似度","hint":"低于该分数的旧事不召回","type":"number","min":0,"max":1,"step":0.01,"tab":"memory","tabLabel":"记忆","group":"memory-vector","groupTitle":"向量记忆","section":"advanced"},{"path":"advanced.vectorMemory.injectMaxChars","label":"向量召回最大字符","hint":"每次向量召回最多注入的字符","type":"number","min":100,"max":2000,"tab":"memory","tabLabel":"记忆","group":"memory-vector","groupTitle":"向量记忆","section":"advanced"},{"path":"advanced.vectorMemory.batchSize","label":"批大小","hint":"每次 embedding 请求的文本数","type":"number","min":1,"max":64,"tab":"memory","tabLabel":"记忆","group":"memory-vector","groupTitle":"向量记忆","section":"advanced"},{"path":"advanced.vectorMemory.maxEmbedPerTick","label":"每轮最多编码","hint":"每次维护最多编码多少条","type":"number","min":1,"max":2000,"tab":"memory","tabLabel":"记忆","group":"memory-vector","groupTitle":"向量记忆","section":"advanced"},{"path":"advanced.vectorMemory.timeoutMs","label":"Embedding 超时（ms）","hint":"请求 embedding 服务的超时时间","type":"number","min":1000,"max":120000,"tab":"memory","tabLabel":"记忆","group":"memory-vector","groupTitle":"向量记忆","section":"advanced"}]},{"id":"memory-revamp","title":"记忆整改","fields":[{"path":"advanced.memoryCard.layers.coreImportance","label":"核心层重要度门槛","hint":"owner 记录 importance ≥ 此值才进【记忆·核心】（默认 55）","type":"number","min":1,"max":100,"tab":"memory","tabLabel":"记忆","group":"memory-revamp","groupTitle":"记忆整改","section":"advanced"},{"path":"advanced.memoryCard.layers.coreCooldownDays","label":"核心层冷却天数","hint":"核心层优先挑冷却期外的记录（默认 1）","type":"number","min":0,"max":60,"tab":"memory","tabLabel":"记忆","group":"memory-revamp","groupTitle":"记忆整改","section":"advanced"},{"path":"advanced.memoryCard.layers.budgets.anchor","label":"锚点层预算（字）","hint":"锚点层字数预算（字）。","type":"number","min":0,"max":4000,"tab":"memory","tabLabel":"记忆","group":"memory-revamp","groupTitle":"记忆整改","section":"advanced"},{"path":"advanced.memoryCard.layers.budgets.core","label":"核心层预算（字）","hint":"核心层字数预算（字）。","type":"number","min":0,"max":4000,"tab":"memory","tabLabel":"记忆","group":"memory-revamp","groupTitle":"记忆整改","section":"advanced"},{"path":"advanced.memoryCard.layers.budgets.recent","label":"最近层预算（字）","hint":"最近层字数预算（字）。","type":"number","min":0,"max":4000,"tab":"memory","tabLabel":"记忆","group":"memory-revamp","groupTitle":"记忆整改","section":"advanced"},{"path":"advanced.memoryCard.layers.budgets.topic","label":"相关层预算（字）","hint":"相关层字数预算（字）。","type":"number","min":0,"max":4000,"tab":"memory","tabLabel":"记忆","group":"memory-revamp","groupTitle":"记忆整改","section":"advanced"},{"path":"advanced.memoryCard.layers.budgets.random","label":"想起层预算（字）","hint":"想起层字数预算（字）。","type":"number","min":0,"max":4000,"tab":"memory","tabLabel":"记忆","group":"memory-revamp","groupTitle":"记忆整改","section":"advanced"},{"path":"advanced.memoryCard.layers.budgets.faded","label":"模糊层预算（字）","hint":"模糊层字数预算（字）。","type":"number","min":0,"max":4000,"tab":"memory","tabLabel":"记忆","group":"memory-revamp","groupTitle":"记忆整改","section":"advanced"},{"path":"advanced.memoryCard.layers.budgets.readlist","label":"选读列表预算（字）","hint":"mid 档只给标题（选读）","type":"number","min":0,"max":4000,"tab":"memory","tabLabel":"记忆","group":"memory-revamp","groupTitle":"记忆整改","section":"advanced"},{"path":"advanced.memoryCard.tierHighMin","label":"high 档门槛（重要度）","hint":"≥ 此值 → high，可注入（默认 55，和 coreImportance 对齐）","type":"number","min":1,"max":100,"tab":"memory","tabLabel":"记忆","group":"memory-revamp","groupTitle":"记忆整改","section":"advanced"},{"path":"advanced.memoryCard.tierMidMin","label":"mid 档门槛（重要度）","hint":"≥ 此值 → mid，只进选读列表；< 此值 → low 只能 memory_search 主动查","type":"number","min":0,"max":100,"tab":"memory","tabLabel":"记忆","group":"memory-revamp","groupTitle":"记忆整改","section":"advanced"},{"path":"advanced.memoryCard.decayPenaltyRate","label":"衰减速率（每天）","hint":"非保护记录每天掉的 retention（原 0.35 → 0.7）","type":"number","min":0,"max":2,"tab":"memory","tabLabel":"记忆","group":"memory-revamp","groupTitle":"记忆整改","section":"advanced"},{"path":"advanced.memoryCard.links.enabled","label":"启用联想块","hint":"向量邻居建双向链接","type":"switch","tab":"memory","tabLabel":"记忆","group":"memory-revamp","groupTitle":"记忆整改","section":"advanced"},{"path":"advanced.memoryCard.links.topK","label":"联想邻居数","hint":"每条记录取 top-k 向量邻居","type":"number","min":1,"max":10,"tab":"memory","tabLabel":"记忆","group":"memory-revamp","groupTitle":"记忆整改","section":"advanced"},{"path":"advanced.memoryCard.highlights.enabled","label":"启用精选块","hint":"三段式人格锚点 + 原文背书","type":"switch","tab":"memory","tabLabel":"记忆","group":"memory-revamp","groupTitle":"记忆整改","section":"advanced"},{"path":"advanced.memoryCard.review.enabled","label":"每日记忆 review","hint":"合并/调权/精选块的模型复核","type":"switch","tab":"memory","tabLabel":"记忆","group":"memory-revamp","groupTitle":"记忆整改","section":"advanced"},{"path":"advanced.memoryCard.review.hour","label":"review 时间（时）","hint":"0-23，本地时间","type":"number","min":0,"max":23,"tab":"memory","tabLabel":"记忆","group":"memory-revamp","groupTitle":"记忆整改","section":"advanced"},{"path":"advanced.memoryCard.weight.maxAbs","label":"模型权重上限","hint":"modelWeight 累计 ±","type":"number","min":1,"max":60,"tab":"memory","tabLabel":"记忆","group":"memory-revamp","groupTitle":"记忆整改","section":"advanced"},{"path":"advanced.memoryCard.weight.maxStep","label":"单次调整上限","hint":"一次 review 对单条最多 ±","type":"number","min":1,"max":30,"tab":"memory","tabLabel":"记忆","group":"memory-revamp","groupTitle":"记忆整改","section":"advanced"},{"path":"advanced.memoryCard.weight.decayAfterDays","label":"权重回落宽限（天）","hint":"多久没被再次认可开始回落","type":"number","min":1,"max":365,"tab":"memory","tabLabel":"记忆","group":"memory-revamp","groupTitle":"记忆整改","section":"advanced"},{"path":"advanced.memoryCard.weight.decayPerDay","label":"权重每日回落","hint":"每天 -","type":"number","min":1,"max":20,"tab":"memory","tabLabel":"记忆","group":"memory-revamp","groupTitle":"记忆整改","section":"advanced"}]}]},
  {"id":"align","label":"对齐","description":"QQ ↔ B站身份对齐与称呼","basic":[],"advanced":[{"id":"alignment","title":"对齐","fields":[{"path":"advanced.alignment.enabled","label":"启用对齐注入","hint":"启用身份对齐注入。","type":"switch","tab":"align","tabLabel":"对齐","group":"alignment","groupTitle":"对齐","section":"advanced"},{"path":"advanced.alignment.injectInQQ","label":"注入 QQ prompt","hint":"把对齐内容注入 QQ prompt。","type":"switch","tab":"align","tabLabel":"对齐","group":"alignment","groupTitle":"对齐","section":"advanced"},{"path":"advanced.alignment.injectInBili","label":"注入 B站 prompt","hint":"把对齐内容注入 B站 prompt。","type":"switch","tab":"align","tabLabel":"对齐","group":"alignment","groupTitle":"对齐","section":"advanced"}]}]},
  {"id":"all-params","label":"全部参数","description":"原始配置树与全部参数搜索","basic":[],"advanced":[]},
  {"id":"diag","label":"诊断","description":"体检、路径、日志、备份与更新检查","basic":[],"advanced":[{"id":"updates","title":"更新检查","fields":[{"path":"advanced.updates.enabled","label":"启用更新检查","hint":"启用更新检查。","type":"switch","tab":"diag","tabLabel":"诊断","group":"updates","groupTitle":"更新检查","section":"advanced"},{"path":"advanced.updates.pet.versionUrl","label":"桌宠版本 URL","hint":"桌宠版本检查 URL。","type":"text","tab":"diag","tabLabel":"诊断","group":"updates","groupTitle":"更新检查","section":"advanced"},{"path":"advanced.updates.voice.localVersionUrl","label":"本地语音包版本 URL","hint":"本地语音包版本 URL。","type":"text","tab":"diag","tabLabel":"诊断","group":"updates","groupTitle":"更新检查","section":"advanced"},{"path":"advanced.updates.voice.cloudVersionUrl","label":"云端语音包版本 URL","hint":"云端语音包版本 URL。","type":"text","tab":"diag","tabLabel":"诊断","group":"updates","groupTitle":"更新检查","section":"advanced"}]}]},
  {"id":"diary","label":"日记","description":"日记自动生成、时间与 QQ 推送","basic":[{"id":"diary-basic","title":"日记","fields":[{"path":"diary.autoGenerate","label":"每日自动生成日记","hint":"按设定时间自动生成当天日记","type":"switch","tab":"diary","tabLabel":"日记","group":"diary-basic","groupTitle":"日记","section":"basic"},{"path":"diary.time","label":"生成时间（HH:MM）","hint":"24 小时制，例如 23:30","type":"text","tab":"diary","tabLabel":"日记","group":"diary-basic","groupTitle":"日记","section":"basic"},{"path":"diary.pushToQQ","label":"生成后推送给主人 QQ","hint":"通过统一 outbox 私聊主人","type":"switch","tab":"diary","tabLabel":"日记","group":"diary-basic","groupTitle":"日记","section":"basic"}]}],"advanced":[]},
  {"id":"knowledge","label":"梗百科","description":"词库、预查与反馈","basic":[{"id":"knowledge-basic","title":"梗百科反馈","fields":[{"path":"knowledge.feedbackContact","label":"梗维基联系方式","hint":"领取反馈凭证时使用","type":"text","tab":"knowledge","tabLabel":"梗百科","group":"knowledge-basic","groupTitle":"梗百科反馈","section":"basic"},{"path":"knowledge.feedbackNickname","label":"梗维基提交昵称","hint":"领取反馈凭证时使用","type":"text","tab":"knowledge","tabLabel":"梗百科","group":"knowledge-basic","groupTitle":"梗百科反馈","section":"basic"}]}],"advanced":[]},
  {"id":"doubao","label":"豆包","description":"豆包闲聊","basic":[{"id":"doubao-chat","title":"豆包闲聊","fields":[{"path":"advanced.doubaoChat.enabled","label":"启用豆包闲聊","hint":"大肥鱼无聊时去找豆包聊天；触发、会话、模式和归档规则与 QQ 聊天共用。","type":"switch","tab":"doubao","tabLabel":"豆包","group":"doubao-chat","groupTitle":"豆包闲聊","section":"basic"},{"path":"advanced.doubaoChat.memoryAsPrivate","label":"豆包记忆按 QQ 私聊处理","hint":"默认开：豆包聊天的 Q/A 写进记忆卡/向量记忆（source=doubao、私聊归属），主人私聊可见并带 [豆包] 标记；关掉回到只写摘要记录。","type":"switch","tab":"doubao","tabLabel":"豆包","group":"doubao-chat","groupTitle":"豆包闲聊","section":"basic"}]}],"advanced":[]},
];

{
  const _voice = SETTINGS_TABS.find((t) => t.id === 'voice');
  if (_voice && !_voice.advanced.some((g) => g.id === 'voice-sing')) {
    _voice.advanced.push({
      id: 'voice-sing', title: '唱歌设置',
      fields: SING_SETTING_FIELDS.map((f) => ({ ...f, tab: 'voice', tabLabel: '语音', group: 'voice-sing', groupTitle: '唱歌设置', section: 'advanced' })),
    });
  }
}
{
  const _qq = SETTINGS_TABS.find((t) => t.id === 'qq');
  if (_qq && !_qq.advanced.some((g) => g.id === 'qq-recovery')) {
    _qq.advanced.push({
      id: 'qq-recovery', title: '超时与恢复',
      fields: [
        { path: 'advanced.socialV2.pendingTimeoutMs', label: '卡死轮次超时（分钟）', hint: 'QQ 轮次超过这么久没有任何进展就回收重排；默认 20 分钟', type: 'number', min: 60000, max: 3600000, scale: 60000 },
        { path: 'advanced.socialV2.recoveryMaxAgeMs', label: '启动恢复时间窗（小时）', hint: '重启时只重投这么久以内卡住的消息；默认 6 小时', type: 'number', min: 3600000, max: 604800000, scale: 3600000 },
      ],
    });
  }
}
{
  const _tokens = SETTINGS_TABS.find((t) => t.id === 'tokens');
  const _group = _tokens?.basic.find((g) => g.id === 'token-budget');
  if (_group && !_group.fields.some((f) => f.path === 'budget.enabled')) {
    _group.fields.unshift({
      path: 'budget.enabled',
      label: '启用花费统计与预算限制',
      hint: '关闭后不再记录花费，也不按预算拦截；上下文 token 统计不受影响',
      type: 'switch',
      tab: 'tokens', tabLabel: 'Token 额度', group: 'token-budget', groupTitle: '额度', section: 'basic',
    });
  }
}
{
  const _qq = SETTINGS_TABS.find((t) => t.id === 'qq');
  if (_qq && !_qq.advanced.some((g) => g.id === 'qq-boredom')) {
    _qq.advanced.push({
      id: 'qq-boredom', title: '无聊机制',
      fields: [
        { path: 'advanced.boredom.dailyMax', label: '每日无聊行动总次数', hint: '主动搭话、目的、找豆包合计；默认 14，0 表示不限制', type: 'number', min: 0, max: 50 },
        { path: 'advanced.boredom.gapMinMs', label: '两次行动最短间隔（分钟）', hint: '每次行动后至少等这么久；默认 120 分钟', type: 'number', min: 60000, max: 86400000, scale: 60000 },
        { path: 'advanced.boredom.gapMaxMs', label: '两次行动最长间隔（分钟）', hint: '每次行动后最多等这么久；默认 180 分钟', type: 'number', min: 60000, max: 86400000, scale: 60000 },
        { path: 'advanced.boredom.probability', label: '到点触发概率', hint: '0–1；默认 0.5（50%）', type: 'number', min: 0, max: 1, step: 0.01 },
        { path: 'advanced.boredom.freeformChance', label: '自由发挥概率', hint: '0–1；默认 0.3（30%），主动搭话/目的/豆包共用', type: 'number', min: 0, max: 1, step: 0.05 },
      ],
    });
  }
}
{
  // 2026-12-30 设置页整理：删除/合并/简化（详见 docs/PLAN-20261230-cleanup.md）。
  const tabs = SETTINGS_TABS;
  const tabById = (id) => tabs.find((t) => t.id === id);
  const allGroups = (tab) => [...(tab?.basic ?? []), ...(tab?.advanced ?? [])];
  const findField = (path) => {
    for (const tab of tabs) {
      for (const section of ['basic', 'advanced']) {
        for (const group of tab[section] ?? []) {
          const idx = (group.fields ?? []).findIndex((f) => f.path === path);
          if (idx >= 0) return { tab, section, group, idx, field: group.fields[idx] };
        }
      }
    }
    return null;
  };
  const ensureGroup = (tab, section, id, title) => {
    if (!tab) return null;
    if (!Array.isArray(tab[section])) tab[section] = [];
    let group = tab[section].find((g) => g.id === id);
    if (!group) {
      group = { id, title, fields: [] };
      tab[section].push(group);
    }
    if (title) group.title = title;
    return group;
  };
  const placeField = (field, tab, section, group) => {
    field.tab = tab.id;
    field.tabLabel = tab.label;
    field.group = group.id;
    field.groupTitle = group.title;
    field.section = section;
    group.fields.push(field);
    return field;
  };
  const moveField = (path, tabId, section, groupId, groupTitle) => {
    const hit = findField(path);
    if (!hit) return null;
    const [field] = hit.group.fields.splice(hit.idx, 1);
    const tab = tabById(tabId);
    const group = ensureGroup(tab, section, groupId, groupTitle);
    if (!group) return null;
    return placeField(field, tab, section, group);
  };
  const addField = (tabId, section, groupId, groupTitle, field) => {
    const tab = tabById(tabId);
    const group = ensureGroup(tab, section, groupId, groupTitle);
    if (!group) return null;
    return placeField({ ...field }, tab, section, group);
  };
  const mergeGroup = (tabId, fromId, toId, newTitle) => {
    const tab = tabById(tabId);
    if (!tab) return;
    const to = allGroups(tab).find((g) => g.id === toId);
    const from = allGroups(tab).find((g) => g.id === fromId);
    if (!from) return;
    if (!to) { if (newTitle) from.title = newTitle; return; }
    if (newTitle) to.title = newTitle;
    for (const field of from.fields ?? []) {
      field.group = to.id;
      field.groupTitle = to.title;
      to.fields.push(field);
    }
    for (const section of ['basic', 'advanced']) {
      const idx = (tab[section] ?? []).findIndex((g) => g.id === fromId);
      if (idx >= 0) tab[section].splice(idx, 1);
    }
  };
  const removeTab = (id) => {
    const idx = tabs.findIndex((t) => t.id === id);
    if (idx >= 0) tabs.splice(idx, 1);
  };
  const setField = (path, patch) => {
    const hit = findField(path);
    if (hit) Object.assign(hit.field, patch);
  };

  // --- 角色：对齐并入“人格与对齐”
  for (const path of ['advanced.alignment.enabled', 'advanced.alignment.injectInQQ', 'advanced.alignment.injectInBili']) {
    moveField(path, 'characters', 'advanced', 'persona-inject', '人格与对齐');
  }
  removeTab('align');

  // --- 诊断：梗百科反馈并入诊断
  for (const path of ['knowledge.feedbackContact', 'knowledge.feedbackNickname']) {
    moveField(path, 'diag', 'basic', 'knowledge-basic', '梗百科反馈');
  }
  removeTab('knowledge');

  // --- 目的标签移除：只留开关和安静时段进“无聊机制”，其余旧字段删除
  moveField('advanced.purpose.enabled', 'qq', 'advanced', 'qq-boredom', '无聊机制');
  removeTab('purpose');

  // --- 主动搭话旧参数：检查间隔/空闲/概率并入无聊机制（旧字段不再保留）
  for (const path of [
    'advanced.socialV2.proactive.checkIntervalMinMs',
    'advanced.socialV2.proactive.checkIntervalMaxMs',
    'advanced.socialV2.proactive.idleThresholdMs',
    'advanced.socialV2.proactive.probability',
  ]) {
    const hit = findField(path);
    if (hit) hit.group.fields.splice(hit.idx, 1);
  }
  moveField('advanced.socialV2.proactive.enabled', 'qq', 'advanced', 'qq-boredom', '无聊机制');

  // --- 无聊机制组：补齐总开关、空闲阈值、安静时段
  addField('qq', 'advanced', 'qq-boredom', '无聊机制', {
    path: 'advanced.boredom.enabled',
    label: '启用无聊机制（总开关）',
    hint: '关闭后主动搭话、目的、找豆包全部不触发',
    type: 'switch',
  });
  addField('qq', 'advanced', 'qq-boredom', '无聊机制', {
    path: 'advanced.boredom.idleThresholdMs',
    label: '空闲多久算无聊（分钟）',
    hint: '所有 QQ 与豆包共用；默认 15 分钟',
    type: 'number', min: 60000, max: 86400000, scale: 60000,
  });
  addField('qq', 'advanced', 'qq-boredom', '无聊机制', {
    path: 'advanced.boredom.quietStart',
    label: '安静开始（HH:MM）',
    hint: '安静时段只限制往 QQ 发消息；找豆包不受限',
    type: 'text',
  });
  addField('qq', 'advanced', 'qq-boredom', '无聊机制', {
    path: 'advanced.boredom.quietEnd',
    label: '安静结束（HH:MM）',
    hint: '安静时段只限制往 QQ 发消息；找豆包不受限',
    type: 'text',
  });
  setField('advanced.boredom.dailyMax', { label: '每日无聊行动总次数', hint: '主动搭话、目的、找豆包合计；默认 8，0 表示不限制' });
  setField('advanced.socialV2.proactive.enabled', { label: '主动搭话动作开关', hint: '受“启用无聊机制”总开关控制' });
  setField('advanced.purpose.enabled', { label: '目的机制动作开关', hint: '受“启用无聊机制”总开关控制' });

  // --- 记忆整改：反思 / 成长 / 短期情绪
  addField('memory', 'advanced', 'memory-revamp', '记忆整改', {
    path: 'advanced.memoryCard.reflection.enabled',
    label: '启用每周反思',
    hint: '复用每日记忆复核，按间隔提炼反思/经验',
    type: 'switch',
  });
  addField('memory', 'advanced', 'memory-revamp', '记忆整改', {
    path: 'advanced.memoryCard.reflection.intervalDays',
    label: '反思间隔（天）',
    hint: '默认 7 天一次',
    type: 'number', min: 1, max: 30,
  });
  addField('memory', 'advanced', 'memory-revamp', '记忆整改', {
    path: 'advanced.memoryCard.growth.enabled',
    label: '启用成长档案',
    hint: '偏好/习惯/关系/阶段；不改核心人格',
    type: 'switch',
  });
  addField('memory', 'advanced', 'memory-revamp', '记忆整改', {
    path: 'advanced.memoryCard.growth.maxChars',
    label: '成长档案注入上限（字）',
    hint: '默认 400',
    type: 'number', min: 100, max: 800,
  });
  addField('memory', 'advanced', 'memory-revamp', '记忆整改', {
    path: 'advanced.memoryCard.mood.enabled',
    label: '启用短期情绪',
    hint: '只影响当前语气，几小时后自动衰减',
    type: 'switch',
  });
  addField('memory', 'advanced', 'memory-revamp', '记忆整改', {
    path: 'advanced.memoryCard.mood.decayHours',
    label: '情绪衰减时间（小时）',
    hint: '默认 4 小时',
    type: 'number', min: 1, max: 24,
  });
  addField('memory', 'advanced', 'memory-revamp', '记忆整改', {
    path: 'advanced.memoryCard.maintainIntervalHours',
    label: '记忆维护间隔（小时）',
    hint: '默认 24 小时一次；启动时和换会话时也会补维护；修改后需重新加载记忆模块',
    type: 'number', min: 1, max: 168,
  });

  // --- QQ 分组合并
  for (const path of [
    'advanced.socialV2.history.enabled', 'advanced.socialV2.history.limit',
    'advanced.socialV2.history.maxAgeMinutes', 'advanced.socialV2.history.wake',
    'advanced.socialV2.history.includePrivate',
  ]) moveField(path, 'qq', 'advanced', 'g-qq-二代-唤醒与潜水', '唤醒、潜水与补历史');
  for (const path of [
    'advanced.fishGuard.namePrefixes', 'advanced.fishGuard.nameContains',
    'advanced.fishGuard.nameSuffixes', 'advanced.fishGuard.exemptNames',
    'advanced.fishGuard.groupNameSuffixes', 'advanced.fishGuard.fishIds',
    'advanced.fishGuard.exemptIds',
  ]) moveField(path, 'qq', 'advanced', 'g-qq-鱼群保护-QQ-', '鱼群保护');
  for (const path of ['advanced.socialV2.pendingTimeoutMs', 'advanced.socialV2.recoveryMaxAgeMs']) {
    moveField(path, 'qq', 'advanced', 'g-qq-二代-等待与上下文', '等待、上下文与超时');
  }
  for (const path of [
    'advanced.socialV2.inject.mode',
    'advanced.socialV2.cost.peakOffload', 'advanced.socialV2.engine.mode',
  ]) moveField(path, 'qq', 'advanced', 'g-qq-二代-发送与节奏', '发送与回合');
  for (const path of [
    'advanced.socialV2.feedback.maxLength', 'advanced.socialV2.feedback.notifyOwnerOnError',
    'advanced.socialV2.media.maxBytes', 'advanced.socialV2.media.maxCount', 'advanced.socialV2.media.maxPixels',
  ]) moveField(path, 'qq', 'advanced', 'g-qq-二代-对话收尾判断', '对话收尾与反馈');
  for (const groupId of ['g-qq-二代-上线补历史消息', 'g-qq-鱼群判定关键词-QQ-', 'qq-recovery', 'g-qq-二代-回合形态与成本', 'g-qq-二代-主动与反馈']) {
    const tab = tabById('qq');
    for (const section of ['basic', 'advanced']) {
      const idx = (tab[section] ?? []).findIndex((g) => g.id === groupId);
      if (idx >= 0 && (tab[section][idx].fields ?? []).length === 0) tab[section].splice(idx, 1);
    }
  }
  setField('advanced.socialV2.enabled', { label: '启用二代仿真（旧版兼容）' });

  // --- B站分组合并
  for (const path of [
    'biliConfig.night.windows', 'biliConfig.night.minGapMin', 'biliConfig.night.skipChance',
    'biliConfig.night.maxVideos', 'biliConfig.night.maxWakesPerDay',
  ]) moveField(path, 'bili', 'basic', 'bili-start', '启动与作息');
  for (const path of [
    'biliConfig.dynamics.enabled', 'biliConfig.dynamics.windowStart', 'biliConfig.dynamics.windowEnd',
    'biliConfig.dynamics.minPerDay', 'biliConfig.dynamics.maxPerDay',
    'advanced.biliBridge.share.enabled', 'advanced.biliBridge.share.times',
    'advanced.biliBridge.share.randomDaily', 'advanced.biliBridge.share.groups',
    'advanced.biliBridge.share.gapMs', 'advanced.biliBridge.share.card',
    'advanced.biliBridge.dynamics.enabled', 'advanced.biliBridge.dynamics.pollIntervalMs',
    'advanced.biliBridge.dynamics.groups',
  ]) moveField(path, 'bili', 'advanced', 'g-bili-分享', '分享与动态');
  for (const path of [
    'biliConfig.listen.comment', 'biliConfig.listen.commentIntervalSec', 'biliConfig.listen.dm',
    'biliConfig.listen.dmScope', 'biliConfig.listen.live', 'biliConfig.listen.liveRoom',
    'biliConfig.listen.scope', 'biliConfig.listen.allDay', 'biliConfig.listen.liveScope',
    'biliConfig.listen.oncePerPerson',
  ]) moveField(path, 'bili', 'advanced', 'g-bili-互动与静默', '互动与倾听');
  for (const path of [
    'biliConfig.fishGuard.namePrefixes', 'biliConfig.fishGuard.nameContains',
    'biliConfig.fishGuard.nameSuffixes', 'biliConfig.fishGuard.extraFishMids',
    'biliConfig.fishGuard.exemptNames', 'biliConfig.fishGuard.exemptMids',
  ]) moveField(path, 'bili', 'advanced', 'g-bili-鱼群保护-B站-', '鱼群保护');
  for (const groupId of ['g-bili-作息', 'g-bili-每日动态', 'bili-bridge', 'g-bili-倾听-别人找她-', 'g-bili-鱼群判定关键词-B站-']) {
    const tab = tabById('bili');
    for (const section of ['basic', 'advanced']) {
      const idx = (tab[section] ?? []).findIndex((g) => g.id === groupId);
      if (idx >= 0 && (tab[section][idx].fields ?? []).length === 0) tab[section].splice(idx, 1);
    }
  }

  // --- 语音 / 记忆分组合并
  for (const path of ['voice.asr.enabled', 'voice.asr.engine', 'voice.asr.url']) {
    moveField(path, 'voice', 'advanced', 'voice-basic', '语音与识别');
  }
  {
    const tab = tabById('voice');
    const idx = (tab.advanced ?? []).findIndex((g) => g.id === 'voice-asr');
    if (idx >= 0 && (tab.advanced[idx].fields ?? []).length === 0) tab.advanced.splice(idx, 1);
  }
  for (const path of [
    'advanced.memoryCard.layers.coreImportance', 'advanced.memoryCard.layers.coreCooldownDays',
    'advanced.memoryCard.layers.budgets.anchor', 'advanced.memoryCard.layers.budgets.core',
    'advanced.memoryCard.layers.budgets.recent', 'advanced.memoryCard.layers.budgets.topic',
    'advanced.memoryCard.layers.budgets.random', 'advanced.memoryCard.layers.budgets.faded',
    'advanced.memoryCard.layers.budgets.readlist', 'advanced.memoryCard.tierHighMin',
    'advanced.memoryCard.tierMidMin', 'advanced.memoryCard.decayPenaltyRate',
    'advanced.memoryCard.links.enabled', 'advanced.memoryCard.links.topK',
    'advanced.memoryCard.highlights.enabled', 'advanced.memoryCard.review.enabled',
    'advanced.memoryCard.review.hour', 'advanced.memoryCard.weight.maxAbs',
    'advanced.memoryCard.weight.maxStep', 'advanced.memoryCard.weight.decayAfterDays',
    'advanced.memoryCard.weight.decayPerDay',
  ]) moveField(path, 'memory', 'advanced', 'memory-card', '记忆卡与整改');
  {
    const tab = tabById('memory');
    const idx = (tab.advanced ?? []).findIndex((g) => g.id === 'memory-revamp');
    if (idx >= 0 && (tab.advanced[idx].fields ?? []).length === 0) tab.advanced.splice(idx, 1);
  }

  // --- 简易模式常用字段
  const SIMPLE = new Set([
    // 角色
    'persona.mode', 'role.maxInjectChars',
    'advanced.alignment.enabled', 'advanced.alignment.injectInQQ', 'advanced.alignment.injectInBili',
    // QQ
    'qq.wsUrl', 'qq.httpUrl', 'qq.accessToken', 'qq.snowlumaHome', 'qq.snowlumaLauncher', 'qq.autoStartSnowLuma',
    'qq.autoReplyFallback',
    'advanced.socialV2.wake.defaultMode', 'advanced.socialV2.wake.recommendedQuestion',
    'advanced.socialV2.wake.recommendedProbability', 'advanced.socialV2.wake.recommendedKeywords',
    'advanced.socialV2.wake.recommendedAtMention', 'advanced.socialV2.wake.recommendedNameMention',
    'advanced.socialV2.wake.recommendedPoke', 'advanced.socialV2.wake.sleepMinMs', 'advanced.socialV2.wake.sleepMaxMs',
    'advanced.socialV2.send.burstEnabled', 'advanced.socialV2.send.burstMaxMessages',
    'advanced.socialV2.send.maxSendPerMinute', 'advanced.socialV2.send.maxSendPerHour',
    'advanced.socialV2.send.maxMessageChars', 'advanced.socialV2.send.recommendedHint',
    'advanced.socialV2.context.contextWindow', 'advanced.socialV2.context.wakeMessageLimit',
    'advanced.socialV2.context.wakeMaxChars', 'advanced.socialV2.context.rolloverEnabled',
    'advanced.socialV2.context.rolloverContextRatio', 'advanced.socialV2.context.rolloverContextMaxTokens',
    'advanced.socialV2.context.rolloverTurns', 'advanced.socialV2.context.rolloverSummary',
    'advanced.socialV2.pendingTimeoutMs', 'advanced.socialV2.recoveryMaxAgeMs',
    'advanced.socialV2.tokenGuard.enabled', 'advanced.socialV2.tokenGuard.maxWakesPerDay',
    'advanced.socialV2.tokenGuard.privateMaxWakesPerDay', 'advanced.socialV2.tokenGuard.maxDailyCostCNY',
    'advanced.socialV2.tokenGuard.maxOutboundPerTurn', 'advanced.socialV2.tokenGuard.perGroupEnabled',
    'advanced.socialV2.tokenGuard.perGroupDailyCostCNY',
    'advanced.fishGuard.enabled', 'advanced.fishGuard.maxFishRatio', 'advanced.fishGuard.maxFish',
    'advanced.fishGuard.maxConsecutiveFish', 'advanced.fishGuard.blockSends', 'advanced.fishGuard.bypassDirectAddress',
    'advanced.boredom.enabled', 'advanced.boredom.dailyMax', 'advanced.boredom.gapMinMs',
    'advanced.boredom.gapMaxMs', 'advanced.boredom.idleThresholdMs', 'advanced.boredom.probability',
    'advanced.boredom.quietStart', 'advanced.boredom.quietEnd',
    'advanced.socialV2.proactive.enabled', 'advanced.purpose.enabled',
    'advanced.socialV2.closure.enabled', 'advanced.socialV2.history.enabled', 'advanced.socialV2.history.limit',
    // B站
    'biliConfig.limits.daily', 'biliConfig.limits.replyDaily', 'biliConfig.limits.taDaily', 'biliConfig.limits.globalMin',
    'biliConfig.interact.enabled', 'biliConfig.listen.comment', 'biliConfig.listen.commentIntervalSec',
    'biliConfig.listen.dm', 'biliConfig.listen.live', 'biliConfig.listen.liveRoom',
    'biliConfig.share.enabled', 'biliConfig.quota.shareDaily', 'biliConfig.dynamics.enabled',
    'biliConfig.dynamics.windowStart', 'biliConfig.dynamics.windowEnd', 'biliConfig.dynamics.minPerDay',
    'biliConfig.dynamics.maxPerDay', 'advanced.biliBridge.share.enabled', 'advanced.biliBridge.dynamics.enabled',
    'biliConfig.fishGuard.enabled', 'biliConfig.fishGuard.maxFishRatio', 'biliConfig.fishGuard.maxFishTopLevel',
    'biliConfig.fishGuard.gatherEnabled', 'biliConfig.fishGuard.likeEnabled', 'biliConfig.fishGuard.maxLikesPerDay',
    'biliConfig.preferences.like', 'biliConfig.preferences.dislike', 'biliConfig.preferences.keywords',
    'biliConfig.diary.push', 'biliConfig.notify.type', 'biliConfig.notify.url', 'biliConfig.notify.template',
    // 语音
    'voice.autoStart', 'voice.ttsUrl', 'voice.defaultVoice',
    'voice.asr.enabled', 'voice.asr.engine', 'voice.asr.url',
    'advanced.socialV2.voice.enabled', 'advanced.socialV2.voice.maxPerMinute', 'advanced.socialV2.voice.maxPerHour',
    'advanced.socialV2.sing.enabled', 'advanced.socialV2.sing.sourcePreference', 'advanced.socialV2.sing.sendAs',
    'advanced.socialV2.sing.maxPerHourPerSession', 'advanced.socialV2.sing.maxPerDayPerSession',
    // 记忆
    'advanced.memoryCard.enabled', 'advanced.memoryCard.injectMaxChars.qq',
    'advanced.memoryCard.layers.qqBudget', 'advanced.memoryCard.autoCompact',
    'advanced.memoryCard.dailyHour', 'advanced.memoryCard.recentDays',
    'advanced.memoryCard.fuzzyAfterDays', 'advanced.memoryCard.forgetAfterDays',
    'advanced.memoryCard.notifyOwner',
    'advanced.vectorMemory.enabled', 'advanced.vectorMemory.topK', 'advanced.vectorMemory.provider',
    'advanced.vectorMemory.model', 'advanced.vectorMemory.serviceUrl', 'advanced.vectorMemory.timeoutMs',
    'advanced.vectorMemory.injectMaxChars',
    'advanced.memoryCard.highlights.enabled', 'advanced.memoryCard.links.enabled',
    'advanced.memoryCard.review.enabled', 'advanced.memoryCard.review.hour',
    // 诊断
    'advanced.updates.enabled', 'advanced.updates.pet.versionUrl',
    'advanced.updates.voice.localVersionUrl', 'advanced.updates.voice.cloudVersionUrl',
    // 豆包
    'advanced.doubaoChat.enabled',
  ]);
  const HIDE_IN_SIMPLE = new Set([
    'budget.totalTokens', 'budget.qqTokens', 'budget.biliTokens', 'budget.otherTokens',
  ]);
  const SIMPLE_DROP = new Set([
    'qq.autoReplyFallback',
    'advanced.socialV2.wake.recommendedQuestion', 'advanced.socialV2.wake.recommendedHint',
    'advanced.socialV2.send.maxMessageChars', 'advanced.socialV2.send.recommendedHint',
    'advanced.socialV2.context.rolloverTurns', 'advanced.socialV2.context.rolloverSummary',
    'advanced.socialV2.tokenGuard.perGroupEnabled', 'advanced.socialV2.tokenGuard.perGroupDailyCostCNY',
    'advanced.fishGuard.bypassDirectAddress', 'advanced.socialV2.closure.enabled',
    'biliConfig.limits.taDaily', 'biliConfig.limits.globalMin',
    'advanced.biliBridge.share.enabled', 'advanced.biliBridge.dynamics.enabled',
    'biliConfig.fishGuard.gatherEnabled', 'biliConfig.notify.template',
    'advanced.memoryCard.autoCompact', 'advanced.memoryCard.dailyHour', 'advanced.memoryCard.notifyOwner',
    'advanced.vectorMemory.injectMaxChars',
    'advanced.memoryCard.links.enabled', 'advanced.memoryCard.review.hour',
  ]);
  for (const tab of tabs) {
    for (const group of allGroups(tab)) {
      for (const field of group.fields ?? []) {
        if (HIDE_IN_SIMPLE.has(field.path)) field.simple = false;
        else if (SIMPLE.has(field.path) && !SIMPLE_DROP.has(field.path)) field.simple = true;
      }
    }
  }
}
{
  // 2027-01-02 双回复模式：free.* / conservative.* 两套独立设置 + conversation.perGroup。
  // 这些字段 hidden=true，由 client.js 的三张卡片（按群回复模式 / 自由回复模式 / 保守回复模式）渲染。
  const qqTab = SETTINGS_TABS.find((t) => t.id === 'qq');
  if (qqTab) {
    const adv = qqTab.advanced;
    const oldFields = adv.flatMap((g) => g.fields ?? []);
    const oldFish = oldFields.filter((f) => f.path.startsWith('advanced.fishGuard.')).map((f) => ({
      key: f.path.slice('advanced.fishGuard.'.length),
      field: f,
    }));
    const cloneFish = (prefix) => oldFish.map(({ key, field }) => {
      const { tab: _t, tabLabel: _tl, group: _g, groupTitle: _gt, section: _s, ...rest } = field;
      return {
        ...rest,
        path: `${prefix}.fishGuard.${key}`,
        label: key === 'enabled' ? '鱼群保护（开关）' : field.label,
        hidden: true,
      };
    });

    const freeFields = [
      { path: 'advanced.socialV2.free.atMention', label: '@ 我（直呼）', hint: '被 @ 时直接叫你，不进判断轮', type: 'switch' },
      { path: 'advanced.socialV2.free.nameMention', label: '叫名字（直呼）', hint: '消息里叫到你（QQ 昵称）时直接叫你', type: 'switch' },
      { path: 'advanced.socialV2.free.poke', label: '拍一拍（直呼）', hint: '被拍一拍时直接叫你', type: 'switch' },
      { path: 'advanced.socialV2.free.replyToSelf', label: '引用回复（直呼）', hint: '有人引用回复你的消息时直接叫你', type: 'switch' },
      { path: 'advanced.socialV2.free.keywords', label: '直呼关键词', hint: '逗号分隔；消息里出现这些词也算直呼', type: 'list' },
      { path: 'advanced.socialV2.free.judgeWindowMs', label: '判断轮限流窗口（分钟）', hint: '默认 10 分钟', type: 'number', min: 60000, max: 86400000, scale: 60000 },
      { path: 'advanced.socialV2.free.judgeMaxPerWindow', label: '窗口内最多判断轮', hint: '默认 10 次；0=不限', type: 'number', min: 0, max: 1000 },
      { path: 'advanced.socialV2.free.replyCooldownMs', label: 'reply 后冷却（秒）', hint: '判断轮 reply 后多久内不再自动接话；直呼不受限。默认 30 秒', type: 'number', min: 0, max: 600000, scale: 1000 },
      { path: 'advanced.socialV2.free.dailyCostCNY', label: '每日费用上限（元）', hint: '0=不限', type: 'number', min: 0, step: 0.01 },
      { path: 'advanced.socialV2.free.maxOutboundPerTurn', label: '每次醒来最多发', hint: '0=不限', type: 'number', min: 0 },
      { path: 'advanced.socialV2.free.closureEnabled', label: '启用对话收尾', hint: '关掉后不能 qq_close_conversation / 不收尾', type: 'switch' },
      { path: 'advanced.socialV2.free.closurePromptInWake', label: '每次唤醒注入收尾信息', hint: '有近期收尾摘要时注入', type: 'switch' },
      { path: 'advanced.socialV2.free.closureRequireNoOpenQuestion', label: '对方还在问时拒绝收尾', type: 'switch' },
      { path: 'advanced.socialV2.free.closureCooldownMs', label: '收尾后冷却（分钟）', hint: '默认 20 分钟', type: 'number', min: 0, max: 86400000, scale: 60000 },
      { path: 'advanced.socialV2.free.closureMaxSummaryChars', label: '收尾摘要上限（字）', type: 'number', min: 20, max: 10000 },
      { path: 'advanced.socialV2.free.closureMaxNextOpeningChars', label: '下次接法上限（字）', type: 'number', min: 10, max: 10000 },
      { path: 'advanced.socialV2.free.localFilterEnabled', label: '本地唤醒判断（免费漏斗）', type: 'switch' },
      { path: 'advanced.socialV2.free.localFilterDryRun', label: '只统计不拦（dry-run）', type: 'switch' },
      { path: 'advanced.socialV2.free.localFilterJunk', label: '拦垃圾消息', type: 'switch' },
      { path: 'advanced.socialV2.free.localFilterRecentReplyMs', label: '刚回过就不插话（ms）', type: 'number', min: 0, max: 3600000 },
      { path: 'advanced.socialV2.free.localFilterRateWindowMs', label: '唤醒频率窗口（ms）', type: 'number', min: 0, max: 86400000 },
      { path: 'advanced.socialV2.free.localFilterRateMax', label: '窗口内最多唤醒几次', type: 'number', min: 0, max: 1000 },
      { path: 'advanced.socialV2.free.ignoreSpamCommands', label: '忽略 # 刷屏指令', type: 'switch' },
      { path: 'advanced.socialV2.free.historyWake', label: '发现漏消息时主动醒一次', type: 'switch' },
      ...cloneFish('advanced.socialV2.free'),
    ];

    const consFields = [
      { path: 'advanced.socialV2.conservative.atMention', label: '@ 我（直呼）', hint: '被 @ 时直接叫你', type: 'switch' },
      { path: 'advanced.socialV2.conservative.nameMention', label: '叫名字（直呼）', hint: '消息里叫到你（QQ 昵称）时直接叫你', type: 'switch' },
      { path: 'advanced.socialV2.conservative.poke', label: '拍一拍（直呼）', hint: '被拍一拍时直接叫你', type: 'switch' },
      { path: 'advanced.socialV2.conservative.replyToSelf', label: '引用回复（直呼）', hint: '有人引用回复你的消息时直接叫你', type: 'switch' },
      { path: 'advanced.socialV2.conservative.keywords', label: '直呼关键词', hint: '逗号分隔；消息里出现这些词也算直呼', type: 'list' },
      { path: 'advanced.socialV2.conservative.ownerWake', label: '主人说话就叫醒', hint: '主人 QQ（qq.ownerQQ，在「管理员与白名单」的「主人 QQ」里设置）在群里说话时，按直呼处理', type: 'switch' },
      { path: 'advanced.socialV2.conservative.probability', label: '随机搭话概率', hint: '0–1；0.15 = 15%；0=关闭', type: 'number', min: 0, max: 1, step: 0.01 },
      { path: 'advanced.socialV2.conservative.tokenGuardEnabled', label: '启用 Token 防爆破', type: 'switch' },
      { path: 'advanced.socialV2.conservative.maxWakesPerDay', label: '单会话每天最多醒', type: 'number', min: 0, max: 100000 },
      { path: 'advanced.socialV2.conservative.privateMaxWakesPerDay', label: '私聊每天最多醒', type: 'number', min: 0, max: 100000 },
      { path: 'advanced.socialV2.conservative.minWakeGapMs', label: '两次苏醒最小间隔（秒）', type: 'number', min: 0, max: 86400000, scale: 1000 },
      { path: 'advanced.socialV2.conservative.directBypassGap', label: '被 @/叫到时越过间隔', type: 'switch' },
      { path: 'advanced.socialV2.conservative.directBypassDay', label: '直接点名绕过每日上限', type: 'switch' },
      { path: 'advanced.socialV2.conservative.maxWakePerMinute', label: '每分钟最多唤醒', type: 'number', min: 0 },
      { path: 'advanced.socialV2.conservative.maxWakePerHour', label: '每小时最多唤醒', type: 'number', min: 0 },
      { path: 'advanced.socialV2.conservative.maxDailyCostCNY', label: '每日费用上限（元）', hint: '0=不限', type: 'number', min: 0, step: 0.01 },
      { path: 'advanced.socialV2.conservative.perGroupEnabled', label: '每会话额度（按群/按私聊）', type: 'switch' },
      { path: 'advanced.socialV2.conservative.perGroupDailyCostCNY', label: '每会话每日上限（元）', type: 'number', min: 0, step: 0.01 },
      { path: 'advanced.socialV2.conservative.maxOutboundPerTurn', label: '每次醒来最多发', hint: '0=不限', type: 'number', min: 0 },
      { path: 'advanced.socialV2.conservative.noActionLimit', label: '无动作上限', hint: '连续无动作的次数上限', type: 'number', min: 0 },
      { path: 'advanced.socialV2.conservative.closureEnabled', label: '启用对话收尾', type: 'switch' },
      { path: 'advanced.socialV2.conservative.closurePromptInWake', label: '每次唤醒注入收尾信息', type: 'switch' },
      { path: 'advanced.socialV2.conservative.closureRequireNoOpenQuestion', label: '对方还在问时拒绝收尾', type: 'switch' },
      { path: 'advanced.socialV2.conservative.closureCooldownMs', label: '收尾后冷却（分钟）', type: 'number', min: 0, max: 86400000, scale: 60000 },
      { path: 'advanced.socialV2.conservative.closureMaxSummaryChars', label: '收尾摘要上限（字）', type: 'number', min: 20, max: 10000 },
      { path: 'advanced.socialV2.conservative.closureMaxNextOpeningChars', label: '下次接法上限（字）', type: 'number', min: 10, max: 10000 },
      { path: 'advanced.socialV2.conservative.localFilterEnabled', label: '本地唤醒判断（免费漏斗）', type: 'switch' },
      { path: 'advanced.socialV2.conservative.localFilterDryRun', label: '只统计不拦（dry-run）', type: 'switch' },
      { path: 'advanced.socialV2.conservative.localFilterJunk', label: '拦垃圾消息', type: 'switch' },
      { path: 'advanced.socialV2.conservative.localFilterRecentReplyMs', label: '刚回过就不插话（ms）', type: 'number', min: 0, max: 3600000 },
      { path: 'advanced.socialV2.conservative.localFilterRateWindowMs', label: '唤醒频率窗口（ms）', type: 'number', min: 0, max: 86400000 },
      { path: 'advanced.socialV2.conservative.localFilterRateMax', label: '窗口内最多唤醒几次', type: 'number', min: 0, max: 1000 },
      { path: 'advanced.socialV2.conservative.ignoreSpamCommands', label: '忽略 # 刷屏指令', type: 'switch' },
      { path: 'advanced.socialV2.conservative.historyWake', label: '发现漏消息时主动醒一次', type: 'switch' },
      ...cloneFish('advanced.socialV2.conservative'),
    ];
    for (const f of freeFields) f.hidden = true;
    for (const f of consFields) f.hidden = true;

    // 对话模式组：mode 字段改成新选项 + hidden；补 perGroup（hidden，由卡片维护）
    const modeField = oldFields.find((f) => f.path === 'advanced.socialV2.conversation.mode');
    if (modeField) {
      modeField.label = '默认回复模式';
      modeField.hint = '自由回复模式=每条群消息交给模型判断；保守回复模式=按规则唤醒（@/名字/拍/引用/主人/15% 概率/历史）；静默模式=只回应直呼（@/名字/拍/引用/关键词/主人说话），其他消息一律不回应，也不触发无聊机制';
      modeField.options = [['free', '自由回复模式'], ['conservative', '保守回复模式'], ['silent', '静默模式']];
      modeField.hidden = true;
      const convGroup = adv.find((g) => (g.fields ?? []).includes(modeField));
      if (convGroup && !convGroup.fields.some((f) => f.path === 'advanced.socialV2.conversation.perGroup')) {
        convGroup.fields.push({ path: 'advanced.socialV2.conversation.perGroup', label: '按群回复模式（内部）', hint: '群号 → free / conservative / silent；由设置页「按群回复模式」卡片维护', type: 'json', hidden: true });
      }
    }

    // 旧共享字段从 schema 移除（值还在 config 里，代码不再读）
    const REMOVE = new Set([
      ...oldFields.filter((f) => f.path.startsWith('advanced.socialV2.wake.') && f.path !== 'advanced.socialV2.wake.backlogMaxSessions').map((f) => f.path),
      ...oldFields.filter((f) => f.path.startsWith('advanced.socialV2.tokenGuard.')).map((f) => f.path),
      ...oldFields.filter((f) => f.path.startsWith('advanced.socialV2.closure.')).map((f) => f.path),
      ...oldFields.filter((f) => f.path.startsWith('advanced.fishGuard.')).map((f) => f.path),
      'advanced.socialV2.history.wake',
      'advanced.socialV2.ignoreSpamCommands',
    ]);
    for (const g of adv) g.fields = (g.fields ?? []).filter((f) => !REMOVE.has(f.path));
    qqTab.advanced = adv.filter((g) => (g.fields ?? []).length > 0);
    qqTab.advanced.push({ id: 'g-qq-回复模式-自由', title: '自由回复模式（内部字段）', fields: freeFields });
    qqTab.advanced.push({ id: 'g-qq-回复模式-保守', title: '保守回复模式（内部字段）', fields: consFields });
  }
}
export const SETTINGS_FIELDS = SETTINGS_TABS.flatMap((tab) => [
  ...tab.basic.flatMap((group) => group.fields.map((field) => ({ ...field, tab: tab.id, tabLabel: tab.label, group: group.id, groupTitle: group.title, section: 'basic' }))),
  ...tab.advanced.flatMap((group) => group.fields.map((field) => ({ ...field, tab: tab.id, tabLabel: tab.label, group: group.id, groupTitle: group.title, section: 'advanced' }))),
]);

export const LEGACY_NOT_MIGRATED = [
  '预算额度：totalCny / qqCny / biliCny / otherCny + 四档 token 额度已恢复',
  '已移除：全局默认模型 / 日志等级（没有对应后端字段）',
  '旧 reserved / chat / 模拟 / closed-agent 模式设置（已按最终方案移除）',
  '已移除：黑话学习 / 旧 webSearch / 扩展系统 / 旧 PetBridge（按确认不写入）',
  'B站 diary / notify / 四类动态 / fishGuard 旧字段已补回设置页',
  '旧桌宠动画/语音/碎碎念细项（vendor 桌宠自己的设置页管理）',
  '旧 bridge / 旧 MCP / 云 TTS（已删除）',
];

export function findSettingField(path) {
  return SETTINGS_FIELDS.find((field) => field.path === path) ?? null;
}
