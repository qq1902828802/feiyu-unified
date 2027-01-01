# SurfCore 一体版设置页与 QQ 工作区会话整改方案 v3

## 0. 这次要解决的两件事

1. 设置页没有按旧 SurfCore 设置页把设置迁进来，菜单分组也零散、不顺手。
2. 现在 QQ 聊天虽然能回复，但新建的 QQ 会话没有挂进工作区，所以工作区里看不到会话，也看不到运行过程。

## 1. 已查明的原因

### 1.1 设置页

当前新设置页只是“模块状态 + 少量通用字段”的表单，不是旧设置页的迁移版。旧页有 14 个顶层标签和大量二级分组；新页只有 10 个标签和少量字段。

### 1.2 QQ 工作区会话

不是“旧会话没了”的问题，而是新会话没进工作区：

- `createDshAdapter.get()` 先读 `ctx.workspaceController`。`workspaceController` 当时没写进插件 `inject`，Cordis 对未注入属性直接抛错，被 `catch` 吞掉后返回 `undefined`。
- 所以 `ensureWorkspace()` 一直没执行，`workspaceId` 为空，只能传 `cwd` 建会话。
- 结果：会话文件存在，DSH 也能回复，但不在任何 workspace 的 `sessionIds` 里，侧栏工作区看不到它，也看不到运行过程。
- 修复前实测产生的 `session-f0d98ca2...` 属于无工作区会话；下一次消息需要在 `QQ 聊天` 工作区里新建会话。

## 2. 菜单重组：从旧 14 个标签压缩为 7 个

原则：不再按旧插件的技术模块硬拆菜单，而是按用户要做的事分组；旧页的所有字段都保留，只是重新归类。

### 1) 概览

- 插件运行状态
- QQ / SnowLuma 连接状态
- B站 / 语音 / 桌宠 / 梗百科 / 绘图 状态摘要
- 今日预算用量、告警
- 最近错误
- 快捷入口：QQ 配置、角色、记忆、诊断

### 2) QQ 与连接

旧 QQ 的 8 个分组压缩成 5 个：

- **接入与身份**
  - QQ 白名单 / 群白名单 / 主人 QQ
  - SnowLuma 目录、启动器、WS/HTTP 地址、token
  - 自动启动 SnowLuma
- **群与安全**
  - 群管理
  - 鱼群保护
  - 鱼群判定关键词
  - Token 防爆破
- **对话与唤醒**
  - reserved2 / qq-chat-v2 的唤醒与潜水
  - 对话收尾判断
  - 上线补历史
  - 二代发送与节奏
  - 等待与上下文
  - 主动与反馈
- **工具与媒体**
  - 工具面 / 二代工具开关
  - 表情包
  - 图片能力
  - 语音
  - 联网搜索
- **群聊与学习**
  - 黑话学习
  - 群聊行为
  - 其他 QQ 设置

旧 reserved / chat / 模拟 / closed-agent 的设置不进入菜单。

### 3) B站

保留旧 B站的 5 个分组：

- 身份与权限
- 内容与口味
- 作息与分享
- 倾听（别人找她）
- 额度与工具

### 4) 角色与记忆

- 角色
  - 当前角色、角色列表、切换
  - persona.md / persona.full.md / persona.tone.md
- 人格与提示
- 记忆
  - 叙事记忆
  - 向量记忆
  - 手动记忆
  - 记忆卡配置
- 对齐
- 目的

### 5) 功能模块

把旧页里零散的功能入口统一放到这里：

- 语音
- 桌宠
- 日记
- 梗百科
- 绘图
- 观看历史

### 6) 预算与统计

- Token 额度（QQ / B站 / 其他 / 总）
- 今日用量
- 告警阈值
- 用量明细

### 7) 高级与诊断

- 全部参数（按旧字段搜索）
- 扩展
- 诊断
- 未迁入项清单
- 迁移/重启状态

### 菜单交互优化

- 顶部只放 7 个主标签；二级分组在页面左侧或页内折叠导航，不再把 14 个平级标签挤在一行。
- 每个页面顶部提供搜索框，可直接搜字段名/旧路径/提示文字。
- 字段说明保留旧页帮助文案，但不把所有长说明都默认展开。
- 保存栏固定底部：未保存修改数、保存、保存并重载（需要重启的字段单独标）。
- 只读项、已设置凭据、未迁入项用不同状态徽标。

## 3. QQ 工作区会话修复方案（P0）

### 3.1 修复 workspace 创建

1. 主插件 `inject` 加 `workspaceController`。
2. `createDshAdapter.get()` 改成优先 `ctx.get(name)`，不能先读未注入属性（已修）。
3. 每个 QQ 私聊/群聊 key 仍对应一个持久会话；首次消息时：
   - `workspaceController.create({ path: path.join(dataDir, 'agents') })`
   - 若新建 workspace，调用 `workspaceController.rename` 改名为 `QQ 聊天`
   - 用 `workspaceId` 调 `sessionController.create({ sessionId, workspaceId, agentPreset: 'surfcore-qq' })`
4. workspace 创建失败时必须记录并暴露错误，不能静默退化成仅 `cwd` 会话。

### 3.2 清理无工作区的会话映射

- 已删除 `private:100000000` 的旧无工作区 conversation 映射（只删新插件 state.db 里的映射，不删 DSH 会话文件）。
- 下一条 QQ 消息触发首次消息流程，在 `QQ 聊天` 工作区创建新的 `surfcore-qq` 会话。
- 旧的历史会话不删除，也不要求继续使用旧 `qq-chat-v2` 会话。

### 3.3 运行过程展示

- 会话创建后，DSH 侧栏的 `QQ 聊天` 工作区应出现该会话。
- 插件收到 `session/event` 的 `turn/start` / `assistant/message` / `turn/end` 后，DSH 的会话页面自然显示运行过程。
- QQ 侧回复仍走统一 outbox；工作区会话与 QQ 侧回复使用同一个 sessionId。

### 3.4 验收

- 发一条 QQ 消息后，`workspace.json` 出现 `QQ 聊天` 工作区且 `sessionIds` 包含新会话 ID。
- DSH 侧栏工作区能看到该会话，点进去能看到本轮运行过程。
- 回复通过 outbox 发出，`conversations` 表持久化该 key → sessionId。
- 不再出现“能回复但工作区没有会话”的情况。

## 4. 设置 schema 与旧配置迁移

保留上一版方案中的 schema 设计：

- `lib/settings-schema.js`：字段路径、旧路径、标签、类型、默认值、提示、secret、restart。
- `GET /api/settings/schema`
- `GET /api/settings/values`
- `POST /api/settings` 按 schema 校验保存
- 凭据只写 `secrets.json`，页面只显示已设置/未设置。

旧配置重新映射来源：

- `C:\Users\User\surfcore\config.json`
- `C:\Users\User\.dsh\surfcore\config.json`
- `C:\Users\User\.dsh\surfcore\bili.config.json`
- `C:\Users\User\.dsh\memewiki.json`
- `C:\Users\User\.dsh\storages\mood_config.json`
- `C:\Users\User\.dsh\dsh-pet-dshwe\main-config.jsonc`
- `C:\Users\User\.dsh\surfcore\token-budget.json`
- 语音 `config.toml`
- 旧 `sessions.json`

每个旧字段标记 `mapped` / `ignored` / `needs-backend`。未迁入功能在诊断页列出，不能放空开关。

## 5. 实施顺序

### P0（先做）

1. 生成旧设置字段 → 新 schema 的完整映射表。
2. 恢复 QQ 会话：导入旧 `sessions.json`、设置旧 `qq.workspacePath`、验证旧 session 可 resume；不行就做 handoff 兜底。
3. 恢复旧设置页 7 大主菜单 + 旧字段分组；先把 QQ/B站/角色与记忆/功能模块的现有设置接进 schema。

### P1

1. 全部参数搜索。
2. Token 额度、观看历史、扩展、诊断、未迁入项清单。
3. 旧配置值批量补迁（仅补未迁移项，不覆盖已修改值）。

### P2

1. 逐项处理旧功能未迁项（目的、表情包、B站完整写入设置等）。
2. 按旧页/新页字段覆盖清单做最终验收和截图对比。

## 6. 这次不再做的事

- 不再用“通用模块状态 + 几个字段”当作设置页。
- 不再把 QQ 会话新建到新目录而丢掉旧会话映射。
- 不再用 `workspacePath` 为空然后静默退回 `dataDir/agents`。
