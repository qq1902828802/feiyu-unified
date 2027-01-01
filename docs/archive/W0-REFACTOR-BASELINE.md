# W0 重构基线盘点

> 只读盘点；当前 `@local/surfcore-unified` 已关闭。
> 当前 schema：17 标签 / 284 字段。

## 表 1：功能对照表

| 原版页面 | 原版主要功能 | 新插件现状 | 处理 |
|---|---|---|---|
| 概览 | 状态概览、一键检查/拉起、模块状态、SnowLuma/网关、快捷入口 | 有 overview：模块卡、检查/拉起、模块总开关（14 字段） | 保留，补缺口 |
| 角色 | 当前角色、角色切换、人格卡编辑器、整卡/拆分、备份 | **0 字段，无自定义 UI，空白** | 补齐（W4） |
| 目的 | 目的载体、每日次数、间隔、安静时段、初始延迟、桌宠测试 | 7 字段（enabled/dailyMax/gapMinMs/gapMaxMs/quietStart/quietEnd/initialDelayMinMs） | 部分，补齐 |
| QQ | 管理员/白名单、问候、鱼群、唤醒、等待、发送、收尾等 | 129 字段，11 个高级组 | 部分，补旧字段 |
| 语音 | 语音开关、触发规则、自检、语音包安装/更新、TTS/ASR | 12 字段 + 模块卡 | 部分，补齐 |
| 桌宠 | 碎碎念、桥接、安装、对话、内置形象、vendor 配置 | vendor 自定义 UI 已嵌入（schema 0 字段） | 保留 vendor UI |
| B站 | 作息、口味、分享、互动、倾听、鱼群、动态、缓存 | 96 字段，11 个高级组 | 部分，补旧字段 |
| Token 额度 | 今日用量、四档金额/token 额度、快捷按钮、说明 | 2 字段（budget.totalCny/qqCny） | 部分，补齐 |
| 观看历史 | 统计卡、搜索、观看记录表、操作 | **0 字段，空白** | 补齐 |
| 记忆 | 当前使用方式、分层注入、容量/遗忘、向量、同步、高级 | 12 字段 + 手动记忆面板 | 部分，补齐 |
| 对齐 | 手动添加、候选扫描、已对齐身份表、导入导出 | 3 字段（enabled/injectInQQ/injectInBili） | 部分，补齐 |
| 扩展 | 平台接入/扩展列表/配置 JSON | 0 字段 | **移除（已确认不做）** |
| 全部参数 | QQ/B站/合体三份参数树、搜索 | 0 字段；`allParamsSearch()` 已存在但挂在旧 `otherView`，未接 `all-params` | **修复接入** |
| 诊断 | 体检、路径、备份恢复、日志、一键安装 | 4 字段（updates.enabled + 3 个版本 URL） | 部分，补齐 |
| 日记（新增模块） | 自动生成、时间、QQ 推送 | 3 字段 + diaryView | 保留（有设置） |
| 梗百科（新增模块） | 反馈联系方式、昵称、连接状态 | 2 字段 + knowledgeView | 保留（有设置） |
| 绘图（新增模块） | 豆包画画/问答工具 | 无独立设置，只有模块卡 | **移除 tab，只在概览保留启用开关** |

### 空白标签结论

- `characters` 角色：0 字段 → 不能保留空标签，补齐人格/角色功能后再显示
- `watch` 观看历史：0 字段 → 补齐后显示
- `extensions` 扩展：已确认不做 → 从标签栏移除
- `all-params` 全部参数：不是没功能，是 `allParamsSearch()` 没接上 → 修复
- `painter` 绘图：无设置 → 移出 tab，概览保留启用开关

## 表 2：设置对照表

### 当前 schema 字段数

| 标签 | 字段数 | 标签 | 字段数 |
|---|---:|---|---:|
| 概览 | 14 | 角色 | 0 |
| 目的 | 7 | QQ | 129 |
| 语音 | 12 | 桌宠 | 0（vendor UI） |
| B站 | 96 | Token 额度 | 2 |
| 观看历史 | 0 | 记忆 | 12 |
| 对齐 | 3 | 扩展 | 0 |
| 全部参数 | 0 | 诊断 | 4 |
| 日记 | 3 | 梗百科 | 2 |
| 绘图 | 0 | 合计 | **284** |

### 已确认的明确缺口（原版有 / 当前 schema 无）

#### A. QQ/BILI 旧字段：15 项

- `socialV2.autoReplyCheckMs`
- `socialV2.wake.backlogMaxSessions`
- `socialV2.wake.maxWakeConfigReminders`
- `socialV2.engine.mode`
- `socialV2.inject.mode`
- `socialV2.cost.peakOffload`
- `socialV2.wait.mode`
- `share.via`
- `diary.enabled`
- `diary.push`
- `notify.type`
- `notify.url`
- `notify.template`
- `notify.cmd`
- `notify.args`

#### B. memoryCard：旧 18 键，已映射 9，缺 9

- `injectMaxChars`
- `minOwnerImportance`
- `includeQqInBili`
- `maxRecords`
- `layers`
- `fullMaxBytes`
- `fullMaxRecords`
- `fullMarkdownMaxBytes`
- `sharing`

#### C. vectorMemory：旧 21 键，已映射 3，缺 18

- `provider`
- `model`
- `modelSpace`
- `cloudModel`
- `cloudModelSpace`
- `packId`
- `packLinks`
- `packShareUrl`
- `packSharePassword`
- `packShareDir`
- `serviceUrl`
- `discoveryFile`
- `token`
- `minScore`
- `injectMaxChars`
- `batchSize`
- `maxEmbedPerTick`
- `timeoutMs`

#### D. alignment：旧 7 键，已映射 3，缺 4

- `priority`
- `autoDetect`
- `requireApproval`
- `maxEntries`

#### E. 人格/角色：缺 2 个设置

- `persona.mode`（人格注入方式：full / split）
- `role.maxInjectChars`（人格注入上限）

### 其他待 W1 逐页核对

- 目的 / Token 额度 / 诊断 / 语音 / 观看历史 / 角色 / 记忆 / 对齐：目前只有少量 schema 字段，原版还有大量自定义页面/操作
- 原版自定义页面（CharactersTab、MemoryTab、PurposeTab、VoiceTab、WatchTab、TokenTab、DiagnosticsTab）中的非字段操作，需要 W1 逐项确认保留/补齐
- `memoryCard`/`vectorMemory` 的旧配置值还在新 config 的 `advanced` 里；**设置页未映射，后端是否逐项读取需 W1 确认**

## 表 3：优化映射表

| 优化点 | 原版对应设置位置 | 原版是否已有同义字段 | 处理 |
|---|---|---|---|
| 模型回合内等待 vs 结束回合后由桥接唤醒 | `socialV2.wait.mode` | 有：model / bridge | 复用原字段，原位置重做 |
| 全量提示词 vs 增量提示词 | `socialV2.inject.mode` | 有：full / incremental | 复用原字段，原位置重做 |
| 峰时顺延后台任务 | `socialV2.cost.peakOffload` | 有：switch | 复用原字段 |
| 会话太长自动换新会话 | `socialV2.context.rollover*` | 有：6 个原版字段 | 复用原字段 |
| 唤醒上下文窗口/折叠 | `socialV2.context.wake*` | 有：6 个原版字段 | 复用原字段 |
| 主动搭话 | `socialV2.proactive.*` | 有：5 个原版字段 | 复用原字段 |
| 统一 scheduler / 后台任务闸门 | 无独立设置 | 无 | 内部实现优化，不加设置 |
| 统一 prompt block / session manager | 无独立设置 | 无 | 内部实现优化，不加设置 |
| 设置注册表 / 标签页面注册 | 无独立设置 | 无 | 内部实现优化，不加设置 |

### 优化规则

- 原版有同义设置 → 在原版字段/位置重做，不新增设置
- 原版没有对应字段 → 不新增，先标记“待讨论”
- 纯内部实现优化、用户行为不变 → 不放进设置
- 改变行为/成本/速度的优化 → 必须有原版字段承载，否则先问

## W0 结论 / 下一步

- 当前可确认：17 标签 / 284 字段；至少 48 个原版设置未映射（15 QQ/BILI + 9 memoryCard + 18 vectorMemory + 4 alignment + 2 persona/role）
- 4 个空白/无效标签：角色、观看历史、扩展、全部参数
- 下一步 W1：对上述缺口逐项确认“保留 / 补齐 / 替换 / 移除”，以及原版自定义页面中的非字段操作是否迁移
