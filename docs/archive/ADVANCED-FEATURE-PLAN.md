# SurfCore 一体版：P0/P1 高级功能补写计划

## 0. 范围

按截图排除以下 4 项（不写入）：

- 旧桌宠桥接 PetBridge
- 扩展系统
- 旧内置 webSearch
- 黑话学习（同时不恢复 qq_slang_query / qq_slang_submit）

其余 P0 + P1 全部写入当前 `@local/surfcore-unified` 插件：

### P0

1. QQ 唤醒与潜水、等待消息、对话收尾、主动搭话、上线补历史
2. QQ 鱼群保护、Token 防爆破
3. QQ 工具面恢复（旧 30+ qq_* 工具）
4. QQ 表情包 / 图片 / 语音工具面
5. 目的机制 purpose
6. 记忆卡完整功能 + 对齐
7. B站完整 whale-night 作息
8. B站偏好 / feed / 四类动态
9. B站评论监听、互动、鱼群保护、额度、分享、日记
10. 语音包管理 / 语音列表 / 试听 / 自检 / 触发规则
11. B站→QQ 分享
12. 更新检查 / 资源管理

### P1（截图排除 4 项后剩下）

1. 向量记忆
2. B站私信监听 / 直播间监听
3. B站动态同步

### 继续不做

- 旧 bridge / 控制台 3100 / 旧 MCP server
- 旧 reserved / chat / 模拟 / closed-agent 模式
- dsh-mood 情绪状态机、语气注入
- 云端 TTS

## 1. 总体原则

- 仍然只有一个插件 Host/Client，不起独立 bridge、不新增 MCP 子进程。
- 能复用的旧纯逻辑模块（`src/wake-*`、`fish-guard.js`、`token-guard.js`、`conversation-closure.js`、`history-catchup.js`、`purpose-engine.js`、`memory-card.js`、`voice-packs.js` 等）复制/适配到 `lib/advanced/`，不直接加载旧 bridge。
- 旧 B站 CLI 能力继续走现有 `vendor/bili-tools`；需要常驻监听的（comment-await/dm-await/danmaku-await）由插件管理生命周期，停止插件即停。
- 现有模块和状态不推倒重来：QQ 会话仍用当前 `state.db conversations` / `QQ 聊天` 工作区；B站调度仍用现有会话/工作区；vendor 桌宠保持现状。
- 所有新功能先有明确 feature flag，旧配置值做一次性映射；不覆盖新插件已有配置。
- 本轮先写功能，设置页暂不改；功能落地后再把对应旧设置项接回。

## 2. 避免冲突的架构

### 2.1 QQ 只有一个消息状态机

现在 `qq.js` 的逻辑是：收到消息 → inbox → 直接 prompt → 模型回复/工具发送。

补写后改为：

```
SnowLuma 事件
  → 现有 state.db inbox（保留去重）
  → 允许名单 / deny / 鱼群保护 / Token 防爆破
  → 唤醒判断（唤醒与潜水、批量窗口、本地过滤）
  → 到唤醒时机才创建/复用 DSH 会话并 prompt
  → 等待/收尾/主动/上线补历史 统一由这个状态机管理
```

- 旧的自动 `drainInbox → prompt` 路径由新 orchestrator 接管，不能两个路径同时 prompt。
- 旧的 `autoReplyFallback` 保留为兜底；如果本轮已经调用过发送工具（`toolSent`），禁止再自动发送。
- `qq_wait_for_messages` 用内存 waiter + 入站事件唤醒，不阻塞事件循环。
- 每个 key 同一时间只能有一个活跃 turn / 一个 pending 等待器。
- 状态放 `state.db`（新增 qq_runtime 表或 KV），重启后恢复。

### 2.2 工具名只能注册一次

- 合并旧 `qq_*` 工具和现有 16 个 native QQ 工具成单一注册表。
- 同名工具只保留一个实现（以旧 schema 兼容为准），不能再出现旧 MCP + 新 native 两份同名工具。
- 旧工具里现有等价项：`qq_send_message` / `qq_reply_and_finish` / `qq_send_voice` / `qq_send_poke` / `qq_mark_read` / `qq_close_conversation` / `qq_memory_*` / `qq_get_context_snapshot` / `qq_get_recent_messages` / `qq_get_unread_messages` / `qq_get_message_detail` / `qq_get_active_members` / `qq_get_prompt`。
- 需要补回的旧工具（按旧工具表）：`qq_send_burst`、`qq_wait_for_messages`、`qq_social_state`、`qq_set_wake_config`、`qq_report_feedback`、`qq_get_my_recent_messages`、`qq_get_group_history`、`qq_get_group_members`、`qq_list_groups`、`qq_get_message_images`、`qq_get_forward_msg`、`qq_list_stickers`、`qq_get_sticker_image`、`qq_send_sticker`、`qq_set_sticker_remark`、`qq_sticker_note`、`qq_collect_sticker`、`qq_get_self_image`、`qq_list_voices`、`qq_send_group_message`、`qq_send_private_message`、`qq_reply`。
- `qq_ask` / `qq_paint` 与现有 doubao 工具统一映射，不重复注册。
- `socialV2.tools.*` 开关控制工具是否可见；`qq-tool-restrict` / preset allowed 列表同步更新，排除已删的 `qq_slang_*`。

### 2.3 B站只有一个调度器

- 用旧 whale-night 逻辑替换当前简单 `checkSchedule`（保留 `bili.scheduler.enabled` 作为总开关）。
- 调度器仍只创建一个 B站会话（沿用 `B站生物钟` 工作区），一次只跑一个 wake，`schedulerBusy` 互斥。
- feed/prefs/四类动态/监听/分享/日记都由同一个调度器统一安排，不能各自起定时器抢会话。
- 评论/私信/直播监听用“轮询/短命令 + 互斥锁”，或由插件管理长期 CLI 子进程并在 dispose 时 `taskkill /T /F`。
- 与现有 `bili_quota` / `bili_comment` / `bili_share_dynamic` 共享同一份 `bili.config.json`；额度检查、鱼群保护、评分阈值在调用前统一 gate。

### 2.4 数据与配置

- 当前 `state.db`、`config.json`、`bili.config.json`、`bili-memory.json`、`characters/`、`diary/`、`knowledge/`、`voice/` 保持。
- 旧配置新增映射到新 config 的 `advanced` 分区：
  - `socialV2.*`（wake / closure / send / wait / proactive / history / tools / voice 等）
  - `fishGuard.*`、`tokenGuard.*`（QQ）
  - `purpose.*`
  - `memoryCard.*`、`alignment.*`、`vectorMemory.*`
  - `biliBridge.*`（B站→QQ 分享）、B站 `night.*` / `preferences.*` / `dynamics.*` / `listen.*` / `limits.*` / `quota.*` / `shots.*` / `interact.*` / `fishGuard.*` / `diary.*`
- 已迁移旧数据只读使用，不覆盖；新增运行状态写新 dataDir。
- 旧 `socialV2.tools.*` 和旧 quota/limits 等字段在新插件里重新接回；之前因“未写入”删除的旧设置项，在对应功能落地后重新加入设置 schema。

### 2.5 与现有功能的兼容

- 现有 QQ 工作区会话、QQ 连接、发送 outbox 不变；新唤醒调度不改 session ID 规则。
- 现有 B站只读工具、搜索、视频、观看历史、评论摘要不变；新调度器只是替换 wake 逻辑。
- 现有 voice.startEngine/stopEngine 和 `voice.asr.*` 不变；语音包管理扩展为同一个 voice 模块的子能力，不新建第二套语音进程管理。
- vendor 桌宠 Host/Client、日记、梗百科、绘图、基础预算不受影响。
- 所有高级功能可单独关闭；旧配置默认值沿用，但新装用户默认保守（高风险功能如自动评论/分享默认关闭）。

## 3. 分阶段实施

### 阶段 A：底层与配置（先做）

1. 新建 `lib/advanced/` 目录，迁入纯逻辑：wake、closure、history、fishGuard、tokenGuard、purpose、memoryCard、alignment、vectorMemory、voicePacks、updateCheck。
2. 新 config advanced 分区 + 旧配置迁移映射 + defaults。
3. 新 state.db 运行时表/KV 结构（QQ 唤醒状态、waiters、cooldown、purpose 状态、B站调度状态）。
4. 统一 QQ 工具注册表（旧+新去重）；统一 B站调度器入口。

### 阶段 B：记忆卡完整功能 + 对齐

1. 接回 memoryCard：衰减、遗忘、压缩、容量告警、分层注入、分享/隐私 scope。
2. 接回 alignment：对齐条目、注入 QQ/Bili、审批/自动检测。
3. 接回 vectorMemory（P1 功能，先用独立 flag，默认关闭）。
4. 用新 `memory.js` 的 prompt 构建接入，不再只读静态 `memory-card-prompt-qq.md`。

### 阶段 C：QQ 核心状态机

1. 唤醒与潜水（wake policy / batch / local filter / 推荐触发）。
2. 等待消息（qq_wait_for_messages + bridge wait 模式）。
3. 对话收尾（closure 状态、cooldown、summary / nextOpening）。
4. 主动搭话（socialV2.proactive）。
5. 上线补历史（history catchup）。
6. 将当前 drainInbox 的直接 prompt 改由状态机触发。

### 阶段 D：QQ 安全与工具面

1. 鱼群保护 + Token 防爆破（先 gate，再唤醒）。
2. 工具面：恢复旧工具清单 + 现有新工具合并去重。
3. 表情包/图片/语音：sticker 库、qq_get_message_images、qq_get_forward_msg、qq_get_self_image、qq_list_voices。
4. 发送节奏/分条/等待上下文/rollover（按旧 socialV2 配置）。

### 阶段 E：目的机制

1. 移植 purpose engine：目标/材料/节奏/安静时段/每日上限/carrier QQ。
2. 与 QQ 唤醒/主动搭话、B站素材、记忆卡统一；同一时刻只能有一个主动发送源。
3. 预览/试一次/状态查询。

### 阶段 F：B站完整功能

1. whale-night 完整作息替换简单调度器。
2. feed/prefs 偏好与选题。
3. 四类动态 daily/gamefeed。
4. 评论监听、互动、鱼群保护、额度、分享、B站日记。
5. B站→QQ 分享（biliBridge.share）。
6. P1：B站私信监听、直播间监听、动态同步。

### 阶段 G：语音包管理与更新

1. 语音包安装/导入/启停/更新/备份，voice 列表/试听/自检。
2. 语音触发规则：谁可触发、频率上限、AI 主动发语音、ASR 开关。
3. 更新检查/资源管理：检查 SurfCore/语音包/桌宠版本，下载/回滚/提示；默认只提示不自动覆盖。

### 阶段 H：集成与验证

1. 单元测试：每个移植模块。
2. 状态机测试：入站→唤醒→prompt→工具发送→收尾；重复事件不重复回复。
3. 工具注册测试：无同名重复、allowed 列表正确、旧 slang 工具不出现。
4. 调度测试：B站只有一个 scheduler；purpose 不与 wake 同时发；重启后状态恢复。
5. 实际页面/API：QQ 收发、B站检查、语音 start/check、记忆卡注入。
6. 回归：当前 12 标签设置页、模块检查/拉起/重新加载、vendor 桌宠、日记/梗百科/绘图/QQ 工作区不受影响。

## 4. 验收标准

- 以上 P0 + P1（除截图 4 项）全部可用，且都有真实后端，不是空开关。
- QQ 新消息不再走“来一条就 prompt 一条”的旧简单路径，唤醒/潜水/收尾/主动/历史都由同一状态机管理。
- 不会出现重复回复、双 scheduler、双工具注册、重复语音进程、重复 B站 wake。
- 旧配置值迁移正确；新装用户默认安全保守。
- 停用插件时所有 timer、waiter、child CLI 全部停止。
- 现有功能（QQ 工作区、B站工具、语音、日记、梗百科、桌宠、绘图、设置页）全部回归通过。
