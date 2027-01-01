# 旧 SurfCore 实际有用功能补写清单

筛选依据：旧 `config.json` / `.dsh/surfcore/config.json` / `bili.config.json` 的实际开关和配置值，不按旧代码里“理论上存在”来列。

旧配置里实际开启/配置了：

- QQ：`socialV2.enabled=true`、`closure=true`、`history=true`、`proactive=true`、`wait.mode=bridge`、`rollover=true`；`fishGuard=true`、`tokenGuard=true`；30+ 个 `socialV2.tools.*` 开关为 true；`voice.enabled=true`、`sendVoice=true`。
- 目的：`purpose.enabled=true`，carrier=`qq`，gap 150~300 分钟，dailyMax=4。
- 记忆：`memoryCard.enabled=true`、`alignment.enabled=true`、`vectorMemory.enabled=false`。
- B站：`dynamics.enabled=true`、`fishGuard.enabled=true`、`listen.comment=true`、`interact.enabled=true`、`share.enabled=true`、`diary.enabled=true`；night 配置存在；limits 9 项有值；preferences.like 23 项；`biliBridge.enabled=true`、`biliBridge.share.enabled=true`、`biliBridge.dynamics.enabled=false`。
- 桌宠/扩展/更新：`petBridge.enabled=true`、`extensions.enabled=true`、`updates.enabled=true`。
- 旧配置关闭/未启用：`vectorMemory.enabled=false`、`listen.dm=false`、`listen.live=false`、`slang.enabled=false`、`biliBridge.dynamics.enabled=false`。

## P0：最值得优先补写（旧配置启用，影响日常体验）

| 功能 | 旧配置状态 | 为什么有用 |
| --- | --- | --- |
| QQ 唤醒与潜水、等待消息、对话收尾、主动搭话、上线补历史 | 全部启用 | 这是旧 QQ 二代的核心；没有它新 QQ 只是普通自动回复，不会自主潜水、主动、收尾 |
| QQ 鱼群保护、Token 防爆破 | 启用 | 群聊安全和花费控制，防刷屏/防高频烧 token |
| QQ 工具面恢复 | 30+ 工具开关为 true | 让模型恢复旧能力：读未读/最近/快照、分条发送、等待消息、反馈、消息详情、活跃成员、群历史、群成员、群列表、看历史图片、合并转发、拍一拍、语音列表等 |
| 表情包 / 图片 / 语音工具面 | 启用 | 发图、收藏表情、表情笔记、看自己形象、语音列表等旧日常交互 |
| 目的机制 purpose | `enabled=true`，carrier=qq，dailyMax=4 | 旧配置在用，能主动找主人；QQ 载体、安静时段、每日上限、回退规则 |
| 记忆卡完整功能 + 对齐 | memoryCard=true，alignment=true | 记忆衰减/压缩/容量告警/分层注入/对齐是旧角色体验的一部分 |
| B站完整 whale-night 作息 | night 配置存在，skipChance/maxVideos/maxWakesPerDay/minGapMin 有值 | 新插件只有简单窗口唤醒，缺完整“轻醒/初筛数量/每日上限/候选选择” |
| B站偏好/feed/四类动态 | preferences 23 项、dynamics=true | 旧配置在用；新插件没有 feed 选题、偏好权重、四类动态 |
| B站评论监听、互动、鱼群保护、额度、分享、日记 | 全部启用 | 旧 B站日常行为：听评论回复/@、鱼群保护、限额、分享、B站日记 |
| 语音包管理 / 语音列表 / 试听 / 自检 / 触发规则 | voice=true，sendVoice=true | 旧语音功能在用；新插件只有本地 TTS/ASR 基础 |
| B站→QQ 分享 | biliBridge.share.enabled=true | 旧配置开着，可把 B站内容分享到 QQ |
| 更新检查 / 资源管理 | updates.enabled=true | 旧 SurfCore/语音包/桌宠更新检查与资源安装 |

## P1：有用但优先级较低（旧配置部分启用或可替代）

- 旧桌宠桥接 PetBridge（`petBridge.enabled=true`，voiceEnabled=true）：旧 SurfCore 的专注模式、桌宠对话联动等；vendor 桌宠插件自身已有聊天/设置，可先看是否够用。
- 扩展系统（`extensions.enabled=true`）：旧扩展配置 JSON。
- 旧内置 webSearch：旧配置存在；现在有 `mcp-web-search-safe`，可先保留现状。
- 黑话学习（旧配置关闭）：需要时再做。
- 向量记忆（旧配置关闭）：需要时再做。
- B站私信监听 / 直播间监听（旧配置关闭）：需要时再做。
- B站 `biliBridge.dynamics` 同步（旧配置关闭）：需要时再做。

## 明确不补（按最终方案已删除）

- 旧 QQ bridge 进程、:3100 控制台、旧 MCP server。
- 旧 reserved/chat/模拟/closed-agent 旧模式。
- dsh-mood 情绪状态机、语气注入、情绪迁移。
- 云端 TTS。

## 建议的最小恢复包（如果只先做一轮）

1. QQ 唤醒/潜水 + 等待/收尾/主动/上线补历史。
2. QQ 鱼群保护 + Token 防爆破。
3. QQ 工具面恢复（至少发送分条、等待、上下文、群历史、图片/表情、语音列表）。
4. 目的机制。
5. B站 whale-night + 偏好/四类动态 + 评论监听/互动/鱼群/额度/分享/日记。
6. 记忆卡完整功能 + 对齐。
7. 语音包管理/语音列表/试听/自检。
