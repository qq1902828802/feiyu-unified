# SurfCore 一体版设置页最终方案（字段审计后）

## 已确认决策

- “概览”改名“全局概览”，全局设置放在该标签页下面。
- 顶层不设“高级设置”标签。
- 每个模块标签最下面做一个可展开的“高级设置”折叠区。
- “其他”标签保留，只放无法归类的旧项/废弃项。
- “预算与额度”保留独立顶层标签。
- 全局设置包含：模块总开关、数据目录/配置路径、全局诊断、迁移检查、全部参数搜索、未迁入旧设置。
- 模块总开关统一放在“全局概览 → 全局设置”，模块标签里不再重复。
- SnowLuma、语音模型作为外部运行模块单独做标签，概览显示并标“外部运行”。
- 全局概览最上面：一键检查全部、一键拉起全部；每张模块卡片有“检查”和对应动作按钮。
- 无独立进程的模块（日记、梗百科、绘图、记忆与角色）用“重新加载”，不用“拉起”。
- 无效设置全部从设置页移除，并在“其他 → 未迁入旧设置”记录原因。
- 预算只保留 totalCny、qqCny；biliCny、otherCny 移除。

## 一、顶层标签（12 个）

1. 全局概览
2. QQ
3. B站
4. SnowLuma
5. 语音模型
6. 桌宠
7. 日记
8. 梗百科
9. 绘图
10. 记忆与角色
11. 预算与额度
12. 其他

## 二、字段审计结论

### 有效、保留

- QQ：qq.enabled、qq.ownerQQ（仅用于日记推送，提示文案要改准）、qq.allowPrivate、qq.allowGroups、qq.allowAllWhenEmpty、qq.wsUrl、qq.httpUrl、qq.accessToken、qq.snowlumaHome、qq.snowlumaLauncher、qq.autoStartSnowLuma、qq.agentPreset、qq.workspaceTitle、qq.workspacePath、qq.autoReplyFallback
- B站：modules.bili.enabled、bili.scheduler.enabled、biliConfig.night.windows、biliConfig.night.minGapMin、biliConfig.share.enabled
- 语音：modules.voice.enabled、voice.autoStart、voice.ttsUrl、voice.defaultVoice、voice.asr.enabled、voice.asr.engine、voice.asr.url
- 日记：modules.diary.enabled、diary.autoGenerate、diary.time、diary.pushToQQ
- 梗百科：modules.knowledge.enabled、knowledge.feedbackContact、knowledge.feedbackNickname
- 模块开关：modules.memory.enabled、modules.pet.enabled、modules.painter.enabled（以及上面各模块 enabled）
- 预算：budget.totalCny、budget.qqCny（当前只对 QQ 生效，页面必须写明）

### 无效、移除并记录到“其他 → 未迁入旧设置”

- qq.sendDelayMs：代码未读取，没有发送间隔实现。
- biliConfig.night.skipChance、maxVideos、maxWakesPerDay：只有旧 whale-night 命令使用，新插件未接入。
- biliConfig.preferences.like、dislike、keywords：只有旧 feed/prefs 命令使用，新插件未接入。
- biliConfig.diary.enabled、diary.push：新插件没有 B站日记流程。
- budget.biliCny、budget.otherCny：没有拦截逻辑，只有 QQ 预算会真正阻止。
- 原计划里的“全局默认模型 / 日志等级”：没有对应后端字段，移出方案。

### 文案修正

- qq.ownerQQ：当前实际只用于日记推送，去掉“授权和身份识别”的说明。
- budget.totalCny / qqCny：说明“当前仅 QQ 预算会阻止消息”，不能写成全模块预算。
- voice.ttsUrl / defaultVoice：留空时回退到 voice/config.toml，提示中说明。

## 三、全局概览

### 顶部：一键操作区

- 一键检查全部
- 一键拉起全部（无独立进程的模块执行重新加载）
- 最近检查摘要：通过 / 警告 / 错误 / 外部模块数

### 中部：模块状态卡片

- QQ
- B站
- SnowLuma（外部运行）
- 语音模型（外部运行）
- 桌宠
- 日记
- 梗百科
- 绘图
- 记忆与角色

每张卡片：

- 状态徽标：就绪 / 停止 / 错误
- 运行位置：DSH 内运行 / 外部运行
- 状态详情、最近错误
- 有进程/连接的模块：检查 + 拉起
- 无独立进程的模块：检查 + 重新加载

### 底部：全局设置

- 模块总开关：modules.qq.enabled、modules.memory.enabled、modules.diary.enabled、modules.knowledge.enabled、modules.pet.enabled、modules.voice.enabled、modules.bili.enabled、modules.painter.enabled
- 数据目录 / 配置文件路径（只读）
- 全局诊断
- 迁移检查
- 全部参数搜索
- 未迁入旧设置（含上面被移除的无效字段及原因）

不包含：预算（独立标签）、全局默认模型/日志（无对应功能，不显示）。

## 四、各模块标签与底部高级设置

每个模块标签页：模块状态卡 → 基础设置 → 底部折叠的“高级设置”二级菜单。

| 模块 | 底部高级设置分组 |
| --- | --- |
| QQ | 接入与身份、人格与提示、群与安全、唤醒与收尾、发送与上下文、群聊与学习、工具与媒体、其他 |
| B站 | 身份与权限、内容与口味、作息与分享、倾听、额度与工具、其他 |
| SnowLuma | 连接参数、检测参数、启动参数、日志/超时 |
| 语音模型 | TTS 引擎、ASR 引擎、音色/默认语音、运行时/缓存 |
| 桌宠 | 对话、语音、碎碎念、显示/动画、记忆 |
| 日记 | 自动生成、QQ 推送、历史/存储 |
| 梗百科 | 预查、匹配、反馈/凭证 |
| 绘图 | 工具注册、连接、会话 |
| 记忆与角色 | 人格分层、记忆卡、向量记忆、对齐、目的 |
| 预算与额度 | 告警阈值、用量明细、限额规则（只展示已实现部分） |

说明：

- 高级分组里只放已实现或明确保留的字段。
- 旧 SurfCore 未迁入字段不放进可编辑设置，统一放“其他 → 未迁入旧设置”。
- 废弃模式（reserved / chat / 模拟 / closed-agent）不显示。

## 五、外部运行模块

### SnowLuma 标签

- 外部运行徽标
- 进程状态、WS 3001 / HTTP 3000 端口状态、WebSocket connected、HTTP online、QQ 登录账号/昵称、最近错误
- 设置：SnowLuma 目录、启动程序、WS 地址、HTTP 地址、accessToken、自动启动 SnowLuma
- 按钮：一键检查、一键拉起

### 语音模型 标签

- 外部运行徽标
- TTS health、引擎加载状态、TTS URL/默认音色、本地 ASR 状态、运行时目录、是否由插件拉起
- 设置：modules.voice.enabled（从全局设置统一开关）、voice.autoStart、voice.ttsUrl、voice.defaultVoice、voice.asr.enabled、voice.asr.engine、voice.asr.url
- 按钮：一键检查、一键拉起

## 六、模块动作接口

```text
GET  /dsh-surfcore-unified/api/modules/status
POST /dsh-surfcore-unified/api/modules/:id/check
POST /dsh-surfcore-unified/api/modules/:id/start
POST /dsh-surfcore-unified/api/modules/:id/reload
POST /dsh-surfcore-unified/api/modules/check-all
POST /dsh-surfcore-unified/api/modules/start-all
```

模块动作语义：

| 模块 | 检查 | 动作 |
| --- | --- | --- |
| SnowLuma | 目录/启动器、端口、HTTP、WS、登录账号 | 拉起：未运行则启动 launcher，等端口就绪并重连 QQ |
| 语音模型 | TTS health、engines、TTS URL、默认音色、ASR、运行时目录 | 拉起：启动 voice engine / 必要 ASR，不重复启动 |
| QQ | SnowLuma 连接、白名单、token、工作区映射 | 拉起：重新初始化/连接 QQ 适配器 |
| B站 | bili.config.json、凭据、scheduler 窗口 | 拉起：启动/重载 B站调度器 |
| 桌宠 | vendor Host、Electron helper、宠物配置 | 拉起：重新加载桌宠 Host / 确保 helper |
| 日记 | 日记数据、自动生成开关/时间 | 重新加载：重新初始化日记调度 |
| 梗百科 | memes.db、词条数、反馈凭证 | 重新加载：重新加载词库/反馈状态 |
| 绘图 | 豆包工具注册、cdpPort | 重新加载：重新注册绘图工具 |
| 记忆与角色 | 当前角色、persona、记忆卡 | 重新加载：重新加载角色与记忆 |

约束：检查只读；拉起幂等；失败返回明确错误；不修改已保存 enabled；状态即时刷新。

## 七、实施顺序

### P0：字段审计落地

1. 从 schema 移除无效字段：qq.sendDelayMs、biliConfig.night.skipChance/maxVideos/maxWakesPerDay、biliConfig.preferences.*、biliConfig.diary.*、budget.biliCny/otherCny。
2. 修正 ownerQQ、budget、voice 提示文案。
3. 在“其他 → 未迁入旧设置”记录被移除字段及原因。

### P1：模块状态与动作

1. 模块状态增加 external 标记。
2. SnowLuma / 语音模型状态详情。
3. check / start / reload 接口与模块动作。
4. 测试只读、幂等、失败明确。

### P2：顶层结构

1. “概览”改名“全局概览”；建立 12 个顶层标签。
2. 全局概览顶部一键操作区、模块状态卡片、底部全局设置（含模块总开关）。
3. SnowLuma、语音模型独立标签。
4. 模块标签底部高级设置折叠区。

### P3：旧字段归位与验证

1. 按旧 SurfCore 分组把高级字段归位到模块标签底部。
2. 其他标签放无法分类旧项。
3. 单元测试 + 实际设置页截图 + 一键检查/拉起/重新加载实测。
4. 确认 QQ 收发正常。

## 八、验收标准

- 顶层 12 个标签，无顶层“高级设置”。
- 全局设置位于全局概览底部，模块总开关只在全局设置。
- 每个模块标签底部有高级设置折叠区。
- 无效设置已移除并有未迁入记录。
- SnowLuma、语音模型独立标签，概览标外部运行。
- 全局概览顶部有一键检查/拉起，每卡有检查+对应动作。
- 无进程模块显示“重新加载”，不显示“拉起”。
- 一键检查只读、一键拉起/重新加载幂等。
- 预算只保留 totalCny、qqCny，且文案明确仅 QQ 生效。
