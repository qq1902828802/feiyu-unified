# 方案：豆包闲聊当成特殊 QQ 私聊（注入增量 + 记忆私聊化）

> 状态：**计划，代码未动**（2027-01-01）
> 目标：把 `doubao:chat` 从“独立的全量注入会话”改成“特殊的 QQ 私聊”：
> 1. 注入走 **首轮全量 + 后续增量**（和 QQ 私聊一致）；
> 2. QQ 相关的记忆链路（记忆卡 / 逐条消息 / 收尾摘要 / 轻量记忆 / 向量记忆）都写入并可用。

## 0. 现状（代码依据）

### 注入
- `lib/modules/qq.js:1934` `buildDoubaoChatPrompt()` 调用 `buildQQPrompt(...)`，只传 `lightMemory` / `conversationKey: 'doubao:chat'`，**没传 `incremental`**（默认 false）→ 每轮都注入完整人设/长期记忆/精选/身份对齐/规则。
- `doubaoChatTick()`（`qq.js:2074`）发送 prompt 后**没有写** `conv.data.injectSessionId / injectStaticHash / injectMemoryHash`（QQ 唤醒路径在 `qq.js:785/907` 会写）。
- `advanced.socialV2.inject.mode = incremental` 目前只对 QQ 群聊/私聊生效，对 `doubao:chat` 不生效。

### 记忆
- ✅ 收尾摘要：`qq_close_conversation`（`qq-tools.js:269`）写 `writeSummary(sessionId)` + `recordClosure(doubao:chat)`，落在角色 `state/summaries.json` 与 kv closure。
- ✅ 记忆卡：`addDoubaoChat`（`memory.js:893`）每次聊完写 **1 条摘要记录**：`source:'doubao'`、`scope:'shared'`、`platform:'doubao'`（加载时归一成 `shared`）、`conversationKey:'doubao:chat'`，文本=summary/最后文本（≤600 字）。
- ✅ 聊天日志：`doubao-chat/chat-log.jsonl`（questions/answers/summary，完整问答）。
- ❌ 逐条消息：QQ 私聊的逐条消息靠 `memory.js` 的 maintainCard 从 `state.db messages` 批量 ingest；豆包聊天的消息不在 `messages` 表里。
- ❌ 向量记忆：`vector-memory-runtime.js:114-120` 只从 `state.db messages`（inboxLines）和 B站记录生成；豆包聊天不进入向量库。
- ❌ 轻量记忆：豆包闲聊 guard（`qq.js:2129-2143`）只允许 `doubao_ask` / `qq_close_conversation`，模型不能调 `qq_memory_append/query/remove`；`doubao:chat` 的轻量记忆只能读、不能写。
- ❌ 私聊归属：豆包记录现在是 `shared`，不是 QQ 私聊；QQ 私聊/群聊的可见性规则基本看不到它。

## 1. 注入：首轮全量 + 增量

### 1.1 改动点
- `buildDoubaoChatPrompt(closeAt, sessionId, opts)` 增加 `incremental` / `memoryRefresh` 参数，透传给 `buildQQPrompt`。
- `doubaoChatTick()` 发送前计算：
  - `injectSig = promptStaticFingerprint(coreRef, 'doubao:chat')`
  - `memorySig = promptMemoryFingerprint(coreRef, 'doubao:chat')`
  - `incremental = inject.mode === 'incremental' && conv.data?.injectSessionId === conv.sessionId && conv.data?.injectStaticHash === injectSig`
  - `memoryRefresh = incremental && memoryBlock.trim() && conv.data?.injectMemoryHash !== memorySig ? memoryBlock : ''`
- 发送后写回 `conv.data`：
  `injectSessionId = conv.sessionId`、`injectStaticHash = injectSig`、`injectMemoryHash = memorySig`（参考 `qq.js:907`）。
- 新会话 / rollover（sessionId 变）/ 静态指纹变（人设、配置规则等）/ `inject.mode=full` → 自动全量；之后只发增量。
- 动态段始终发送：向量记忆、相关记忆、成长档案、心情、梗百科、轻量记忆、豆包专属指令（话题/收尾轮次/工具约束）。
- **增量模式下 `buildQQPrompt` 会跳过 `MEMORY_RULE` 等规则段**：豆包闲聊需要单独在 `buildDoubaoChatPrompt` 里**始终**附上“轻量记忆工具可用”的短规则（见 2.5），不能依赖全量规则段。

### 1.2 预期效果
- 首次/新会话：完整人设 + 长期记忆 + 规则（同现在）。
- 后续轮次：只发「增量注入」标记 + 动态上下文 + 豆包指令；长期记忆变化时附带 `【长期记忆（更新）】`。
- 省 token（人设/长期记忆/规则不再每轮重复）。

## 2. 记忆：按“特殊 QQ 私聊”处理

统一约定：会话键 `doubao:chat` 视为**私聊类会话**（owner 私聊圈），不是群聊、不是 `shared`。

### 2.1 消息入库（逐条）
- `onDoubaoChatEvent` 在 `turn/end` 时，把本轮的 Q/A 写入 `state.db messages`：
  - `key = 'doubao:chat'`
  - `dedupe_key = doubao:<sessionId>:<turn>:q|a:<n>`（防重复）
  - `payload = { text, senderName: '白米'/'豆包', receivedAt, source:'doubao', conversationKey:'doubao:chat' }`
- 写入后复用现有链路：`memory.js` maintainCard 的 `ingestInboxLines` + `vector-memory-runtime` 的 `inboxLines` 会自动 ingest（只需让它们认识 `doubao:chat`）。
- 注意：`messages` 表目前主要被 memory/vector/alignment 读，不参与 QQ 收件箱（收件箱是 inbox 表），不会把豆包消息当 QQ 消息回复。

### 2.2 memory-ingest / memory-card
- `memory-card.js` `SOURCE_PLATFORM` 增加 `doubao: 'qq'`（或 source 用 `qq-private` + tags doubao，二选一，见待确认）。
- `recordIsPrivate()` 增加：`conversationKey === 'doubao:chat'` 也算私聊记录。
- `ingestInboxLines`：
  - 识别 `key === 'doubao:chat'`：`isPrivate=true`、`source='doubao'`（建议新增来源，标签 `doubao`/`chat`）、`scope='qq'`、`private=true`、`conversationKey='doubao:chat'`。
  - `stats.fromQq` 正常累加（或新增 fromDoubao 计数，待确认）。
- `addDoubaoChat`（收尾摘要记录）：保留，但改成 QQ 私聊归属：
  `platform:'qq'`、`scope:'qq'`、`private:true`、`conversationKey:'doubao:chat'`、`source:'doubao'`、`title:'和豆包聊天：...'`。
- 去重：摘要记录与逐条消息记录用 sourceId 区分（`doubao:<ts>` vs 消息 dedupe_key），`findDuplicate` 已有相似度去重。

### 2.3 记忆卡渲染 / 可见性
- `memory-card.js` 渲染 groups blocks 时：把 `doubao:chat` 加入 keys（只要存在该会话记录），生成 `blocks['doubao:chat']`。
- 豆包闲聊提示词用 `getMemoryPrompt(6000, 'doubao:chat')` → 命中该块（不再回退到通用 QQ 记忆）。
- 可见性规则（建议默认）：
  | 场景 | 豆包记录 | 说明 |
  |---|---|---|
  | `doubao:chat` | ✅ | 自己的会话块 |
  | 主人私聊 `private:<owner>` | ✅（低权重/带[豆包]前缀） | “特殊 QQ 私聊”，和桌宠记录类似互通 |
  | 群聊 / 其他私聊 | ❌ | 隐私边界 |
  | B站 | ❌ | 除非手动/共享规则 |
- 若不想让主人私聊看到豆包记录，可加配置开关 `advanced.memoryCard.sharing.ownerPrivateReadsDoubao`（默认 true/false 待确认）。

### 2.4 向量记忆
- `vector-memory.js` `recordsFromInboxLines`：
  - `key === 'doubao:chat'` → `platform:'qq'`、`source:'doubao'`、`private:true`、`conversationKey:'doubao:chat'`、`tags:['qq','doubao']`、importance 约 50（可调）。
  - `vector-memory-runtime.js` 的 `inboxLines` 已从 messages 表取数，入库后自动增量索引。
- 召回：
  - 豆包闲聊的 `vectorRecall` 用 query（当前话题）→ 能召回豆包自己的记录；
  - 主人私聊是否召回豆包记录：建议按共享规则放行（或只保留豆包会话召回，待确认）。

### 2.5 轻量记忆
- `installDoubaoChatGuard` 允许：`doubao_ask`、`qq_close_conversation`、`qq_memory_append`、`qq_memory_query`、`qq_memory_remove`。
- `buildDoubaoChatPrompt` 始终加一句：可用 `qq_memory_append/query/remove` 记轻量记忆（`activeTopic/pendingThought/memberImpression`）。
- 轻量记忆 key：`doubao:chat`（`getLightMemory(sessionId)` 已按 conversation key 读写）；与主人私聊 `private:<owner>` 分开（是否互通待确认）。
- 注意：增量模式下 `MEMORY_RULE` 不注入，所以这句必须单独加。

### 2.6 收尾摘要
- 现有 `qq_close_conversation` 已经写 `writeSummary(sessionId)` + `recordClosure(doubao:chat)`；
- 检查 `state/summaries.json` 里 `doubao` 会话的摘要是否会被 rollover/handoff 使用（QQ 侧按 sessionId 读）；补测试确认。

## 3. 文件改动清单

| 文件 | 改动 |
|---|---|
| `lib/modules/qq.js` | `buildDoubaoChatPrompt` 增量参数；`doubaoChatTick` 读写 inject 字段；`onDoubaoChatEvent` 写 messages；guard 放开记忆工具；轻量记忆提示 |
| `lib/prompt-blocks.js` | 确认 `buildQQPrompt` 增量分支对 doubao 的段（可能无需改；如需把豆包工具规则放 always 段则改） |
| `lib/advanced/memory-card.js` | `SOURCE_PLATFORM.doubao`；`recordIsPrivate` 认 `doubao:chat`；渲染 keys 加 `doubao:chat`；主人私聊块放行豆包记录（可选配置） |
| `lib/advanced/memory-ingest.js` | `ingestInboxLines` 识别 `doubao:chat` 为私聊来源、scope/private/tags |
| `lib/advanced/vector-memory.js` / `vector-memory-runtime.js` | `recordsFromInboxLines` 支持 `doubao:chat`（platform qq/source doubao/private）；召回可见性 |
| `lib/modules/memory.js` | `addDoubaoChat` 改私聊归属；必要时 summary 记录与逐条记录去重 |
| `lib/modules/qq-tools.js` | `qq_memory_*` 工具在豆包会话可用（若 guard 已放行，工具本身无需改；确认 `getLightMemory` 解析） |
| `tests/` | 新增豆包私聊注入/记忆/向量/可见性/轻量记忆测试；更新相关断言 |
| `docs/PROGRESS.md` | 记录改动与验证结果 |

## 4. 分阶段实施

1. **P1 注入增量**（低风险，先做）：`qq.js` 两个函数 + 测试（首轮全量、第二轮增量、记忆变化触发 memoryRefresh、rollover 后重新全量）。
2. **P2 消息入库 + 记忆卡/向量**：`messages` 写入、`memory-ingest`/`vector-memory` 识别 `doubao:chat`、`addDoubaoChat` 归属；测试记忆卡记录/向量记录/去重。
3. **P3 可见性 + 轻量记忆**：渲染 `blocks['doubao:chat']`、主人私聊共享（开关）、guard 放开记忆工具、提示词；测试可见性矩阵。
4. **P4 验证/文档/发布**：`node tests/run-all.mjs` 52+ 通过、`eval` 55/55；`docs/PROGRESS.md`；按 `docs/RELEASE.md` 发 v0.1.1（主包/数据包/文档）。

## 5. 风险与回滚

- 消息表体积增大：每条 Q/A 一条 message，按现有 `memory-card` 最近 1000 条窗口处理；可加保留/清理（如 30 天或上限条数）。
- 记忆重复：逐条消息 + 摘要记录可能相似 → 依赖 `findDuplicate` 相似度去重；必要时摘要记录改为 pinned/高重要度并跳过逐条重复。
- 向量噪声：豆包闲聊口语多，importance 设低一些（约 50），避免压过主人 QQ 私聊（75）。
- 可见性：默认只在豆包会话 + 主人私聊；群聊/其他私聊不出现；用测试锁死边界。
- 回滚：新增逻辑用配置/开关隔离（如 `advanced.doubaoChat.memoryAsPrivate` 默认 true，可关）；关闭后回到当前行为（摘要记录 + 全量注入）。

## 6. 已确认（2027-01-01）

1. **可见性**：豆包会话 + 主人私聊可见（主人私聊里带 `[豆包]` 前缀、低权重）；群聊/其他私聊不可见。
2. **逐条消息**：把豆包 Q/A 写进 `state.db messages`（key `doubao:chat`），走现有记忆卡 ingest + 向量记忆维护；同时保留收尾摘要记录。
3. **来源命名**：新增 `source:'doubao'`（platform qq、scope qq、private true、conversationKey `doubao:chat`、tags doubao/chat）；主人判定仍按 `qq-owner`，不会误认。
4. **轻量记忆**：`doubao:chat` 与主人私聊 `private:<owner>` **两边分开、不互通**（各记各的 key）。
5. **配置开关**：加两个，默认开：
   - `advanced.doubaoChat.memoryAsPrivate`（默认 true；关掉回到当前行为：只写摘要记录、不写 messages/向量）
   - `advanced.memoryCard.sharing.ownerPrivateReadsDoubao`（默认 true；主人私聊可看豆包记忆）
   - 需要同步设置页字段/schema（字段数 +2）和 `test-settings-schema` 字段数断言。

## 7. 验收标准（实施时对照）

- [ ] 豆包闲聊第 1 轮（新会话/rollover/静态指纹变化）全量；第 2 轮起增量；记忆变化时带 `【长期记忆（更新）】`
- [ ] 豆包 Q/A 写入 `state.db messages`（key `doubao:chat`），记忆卡出现逐条记录 + 收尾摘要记录（source doubao、scope qq、private true）
- [ ] 向量记忆有豆包记录；主人私聊按关键词能召回豆包记录（受 `ownerPrivateReadsDoubao` 控制）
- [ ] 豆包会话提示词能读到自己的记忆块 `blocks['doubao:chat']`；主人私聊块带 `[豆包]` 前缀、低权重
- [ ] 轻量记忆：豆包会话可用 `qq_memory_append/query/remove`，key `doubao:chat`；主人私聊看不到豆包轻量记忆
- [ ] 关掉 `memoryAsPrivate` 回到原行为（摘要记录 + 全量注入）
- [ ] 插件测试 52+ 通过、eval 55/55；按 `docs/RELEASE.md` 发 v0.1.1
