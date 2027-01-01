# 旧 SurfCore → 新 SurfCore 一体版 功能差集审计

审计依据：旧 `README.md` 能力总览、旧 `src/mcp-snowluma-safe.js`、`src/mcp-bili-safe.js`、`src/bridge.js` 及 `src/*.js`、旧 `plugins/surfcore/lib/index.js`、旧桌宠插件 config/UI，对照新 `lib/modules/*`、`client.js` 与 `vendor/`。

## 一、已迁入 / 部分迁入

- QQ：SnowLuma 直连、白名单、ownerQQ、工作区会话、文本发送、引用回复、消息数组、语音发送、拍一拍、QQ 轻量记忆、上下文快照、未读/最近/消息详情/活跃成员、`qq_get_prompt`、`qq_mark_read`、`qq_close_conversation`、图片入 prompt（部分）、ASR 入站（部分）。
- B站：视频信息、字幕、watch-video、debrief、搜索、观看历史、评论摘要、点赞通知、分享动态、评论、动态 list/post/rm、quota 状态、session、deps；基础 night.windows/minGapMin 调度。
- 记忆：当前角色、persona.md、memory-card-prompt-qq.md、手动记忆增删、QQ prompt 注入。
- 日记：手动补写、删除、历史、模型生成、定时生成、可选 QQ 推送。
- 梗百科：memes.db 查词、自动预查、反馈凭证领取/提交。
- 语音：本地 TTS 合成发送、voice startEngine/stopEngine、QQ/本地 ASR 入站。
- 桌宠：vendor dshpet-dshwe Host/Client 已加载，桌宠 UI 和设置页可用（待合并入口）。
- 绘图：doubao_paint / doubao_ask / doubao_status vendor 工具。
- 模型用量：记录 token/费用；预算配置目前只对 QQ 实际拦截。

## 二、未写入的功能（重点）

### QQ

- 四种旧运行模式：`chat` / `closed-agent` / `reserved` / `reserved2`。新插件只有简化的 QQ 会话路径，没有模式切换。
- 唤醒与潜水系统：`qq_set_wake_config`、`qq_wait_for_messages`、`qq_social_state`、唤醒过滤、批量窗口、静默/潜水状态。
- 对话收尾判断、主动搭话、上线补历史、问候计划。
- 鱼群保护、Token 防爆破、黑话学习（qq_slang_query / qq_slang_submit）。
- 表情包整套：列表/发图/收藏/改备注/表情笔记/看自己形象。
- 合并转发展开、看历史图片、自己形象图片。
- 群管理工具：list_groups、get_group_members、get_group_history。
- 旧独立发送工具：qq_send_group_message、qq_send_private_message、qq_reply、qq_send_burst、qq_list_voices、qq_get_my_recent_messages、qq_report_feedback。
- 旧内置 webSearch 子系统。
- 旧 bridge 控制台 :3100（按最终方案删除，不属于功能缺失）。

### B站

- 扫码登录/账号切换。
- 选题器 feed、口味偏好 prefs/权重、四类动态 daily、打分 score、每日 gamefeed。
- 完整 whale-night 作息逻辑（skipChance、maxVideos、maxWakesPerDay 等）——新插件只有简单窗口唤醒。
- B站鱼群保护、评论区点赞/聚拢。
- 评论区/私信/直播间监听（comment-await、dm、dm-await、danmaku、danmaku-await）。
- 收藏 fav、私信 dm、评论删除/回复草稿/攻击队列、直播间弹幕。
- B站日记、通知 notify、分享到 QQ / 动态同步（biliBridge）、旧分享 via 模式。
- 完整 quota 操作（set/allow/record/check）；新只有 `bili_quota` 的 status 查询。
- B站会话权限 agent.sandbox、toolsPath、自述 mid/name 的完整管理。
- 旧 B站 memory 刷新/双向同步。

### 记忆 / 人格 / 主动

- 记忆卡衰减、遗忘、压缩、容量告警、分层注入、向量记忆、embedding pack。
- QQ↔B站双向记忆同步、隐私 scope、回看/审计设置。
- 角色包切换、新建/导入/存档/回档、管理员双身份、身份对齐。
- 目的机制 purpose（目标假设、QQ/桌宠载体、互斥回落、安静时段）。
- alignment 对齐设置与注入。

### 语音

- 语音包安装/导入/启停/更新/备份、本地语音包与云端语音包管理。
- 音色列表/试听、语音自检、语音触发规则、频率/时长/字节限制、音量/响度/autoReadback、ffmpeg 配置、云端 TTS。
- 新插件只保留本地 TTS/ASR 和基础 voice 设置。

### 桌宠

- vendor 桌宠插件本身的功能已加载。
- 旧 SurfCore 的桥接桌宠联动部分未迁入：专注模式、启用桌宠对话、写进记忆、文本/语音回复上限、上下文轮数、思考强度等旧 PetTab 设置。

### 额度 / 资源 / 工具面

- 完整 Token 额度：B站/其他/总额度执行、80% 提醒、100% 停、消费看板；新插件仅 QQ 预算会实际阻止。
- 更新检查：SurfCore/语音包/桌宠版本检查与自动更新。
- 语音包/桌宠包/向量记忆包的安装、下载、回滚、资源管理。
- 旧 14 标签设置页和 10 页浏览器控制台（控制台按最终方案删除）。
- 旧扩展配置 JSON、全部参数编辑、旧诊断/自检页。
- 旧三个 MCP server 的部分 host/snowluma 管理工具（新插件用模块动作部分替代）。
- 旧 QQ 工具面 39 个 qq_* 工具，新插件只有 16 个；旧工具名差集包括：
  `qq_ask`, `qq_collect_sticker`, `qq_get_forward_msg`, `qq_get_group_history`, `qq_get_group_members`, `qq_get_message_images`, `qq_get_my_recent_messages`, `qq_get_self_image`, `qq_get_sticker_image`, `qq_list_groups`, `qq_list_stickers`, `qq_list_voices`, `qq_paint`, `qq_reply`, `qq_report_feedback`, `qq_send_burst`, `qq_send_group_message`, `qq_send_private_message`, `qq_send_sticker`, `qq_set_sticker_remark`, `qq_set_wake_config`, `qq_slang_query`, `qq_slang_submit`, `qq_social_state`, `qq_status`, `qq_sticker_note`, `qq_wait_for_messages`。
- 旧 B站 CLI 34 个命令，新插件只有 14 个 native bili_* 工具；缺失 feed/prefs/whale-night/daily/gamefeed/score/fish-guard/attack/fav/dm/danmaku/listen/comment-await 等。

## 三、按最终方案明确不做（不是遗漏）

- 旧 QQ bridge 进程、控制台 :3100、旧 MCP server 配置。
- 旧四种运行模式中的 reserved/chat/模拟/closed-agent。
- dsh-mood 情绪状态机、语气注入、情绪迁移。
- 云端 TTS。
- 旧桥接端口/旧进程管理。

## 四、结论

新 SurfCore 一体版已经覆盖“QQ 基础对话 + 简单 B站只读/部分写入 + 日记 + 梗百科 + 本地语音 + vendor 桌宠 + 绘图 + 手动记忆 + 基础调度”的骨架，但旧 SurfCore 的大量高阶功能没有写入：

1. QQ 的唤醒/潜水/鱼群/Token 防爆破/表情包/群管理/黑话学习整套。
2. B站的 feed/prefs/whale-night/四类动态/鱼群/倾听/私信/直播/收藏/通知整套。
3. 记忆分层/向量记忆/角色包/对齐/目的机制。
4. 语音包管理、语音触发规则、云端 TTS。
5. 完整额度执行、更新/资源管理、旧扩展/诊断。

建议先把缺失功能按“是否影响当前已迁入主流程”分级，再决定补写或明确删除，避免设置页再次出现“有设置没后端”或“有功能没入口”的情况。
