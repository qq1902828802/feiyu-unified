# SurfCore 一体版 · 剩余修复计划（2026-12-30 定档）

> 本文件记录 2026-12-30 通过逐项弹窗确认的最终决定。后续实施按本文件执行，不再重复确认。
> 目标：更省（token / 后台开销）、大肥鱼更智能（记忆与表情更贴题）、软件更流畅（不被单会话阻塞、不干等）。

## 一、最终确认清单（16 项）

| # | 事项 | 决定 | 说明 |
|---|------|------|------|
| 1 | 一个 QQ 会话在回复时堵住其他所有会话 | **修** | 会话正忙时跳过它，去处理其他会话的消息 |
| 2 | 重连/重载时与进行中轮次的竞态（旧 turn 结束信号误结束新轮次、旧循环继续跑） | **不修** | 保持现状；用户明确选择不修 |
| 3 | 每会话分层记忆算了但没注入 | **修（新方案）** | 分开整理 + 按权重注入：当前场景主块 + 其他端重要记忆补充；桌宠与主人私聊共用一块，关掉桌宠专用整理；B站单向安全接入 |
| 4 | 每会话花费上限只对群聊生效 | **改为总开关** | 新增“花费统计与预算限制”总开关并**关闭**；不再单独修私聊上限 |
| 5 | “最近消息”只取全局最新 200 条再按会话筛 | **修** | 改为直接按当前会话查最近发出的消息 |
| 6 | 表情包设置没生效、整份目录注入 | **修** | 按聊天内容挑 3～5 个候选 + 强化使用提示；不加发送工具参数、不自动补表情 |
| 7 | 向量记忆查询在每条消息上等最多 60 秒 | **修** | 限时 2 秒 + 超时关键词兜底；和图片下载并行 |
| 8 | 多张图片串行下载，最坏 75 秒 | **修** | 并行下载 + 总时限 10 秒，超时用已下载的 |
| 9 | 任意 QQ 会话在回复就全局暂停主动搭话/目的机制 | **修（新方案）** | 统一“无聊机制”：所有 QQ + 豆包共用一套计时；她自己正在回复时不触发；无聊时从 主动搭话 / 目的 / 找豆包 中只选一件；每日总 8 次、间隔 1～2 小时、权重 40/30/30；删掉豆包 2 小时冷却；安静时段只限制往 QQ 发消息 |
| 10 | 重连失败时页面仍显示“QQ 已重新连接” | **修** | 确认真的连上才报成功；没连上提示“已保存，但 QQ 重连失败” |
| 11 | “回复后回访不占每日次数”是死配置 | **删** | 代码里没有产生 `replyCheck` 的地方，删掉该配置与相关逻辑 |
| 12 | 标了“需要重新加载”的设置保存后不自动生效 | **修** | 保存后自动重载对应模块；有进行中任务时提示稍后重载 |
| 13 | 日记 QQ 推送防重复键含 `Date.now()` | **修** | 改成按日期固定：`diary|<day>`，同一天只推一次 |
| 14 | B站评论监听每 5 分钟一次、每次 60 秒 | **改配置** | 降到每 **6 小时** 一次（`bili.config.json` 的 `listen.commentIntervalSec = 21600`） |
| 15 | QQ accessToken / B站 cookie 明文存储 | **保持现状** | 个人专用电脑，不加密 |
| 16 | 记忆文件每条消息重新读盘 | **加缓存** | 按文件修改时间 + 大小缓存；**不加 1 秒兜底** |

### 明确不做 / 已关闭
- 第 2 项（重连竞态）不修。
- 第 15 项密钥加密不做。
- 群聊记忆隔离、图片 URL SSRF 限制等安全项按“QQ 群和好友都是自己人”的前提保持现状。
- `qq-tool-restrict` 早退逻辑已确认不是问题，不动。
- 花费统计相关：不修“私聊每会话上限”，因为整个花费统计与预算限制会关闭。

---

## 二、分批实施计划

### 批次 A：高优先级

#### A1. 队头阻塞修复（第 1 项）
- 位置：`lib/modules/qq.js` `drainInbox`（约 587–635 行）。
- 改法：当 `pending.has(conv.sessionId)` 时，把该行 `nextAt = now + 250` 后 **`continue`**（而不是 `break`），让下一轮循环取其他到期会话的消息；必要时把取数改为取一批到期消息、优先选非 pending 会话。
- 验收：两个会话同时有消息，会话 A 正在回复时，会话 B 的消息能在下一次 drain 中正常投递。
- 测试：新增或扩展 QQ 消息状态机测试（两个会话、一个 pending）。

#### A2. 记忆按权重注入（第 3 项）
- 保留每会话记忆块的生成（`memory-card-prompt-qq-groups.json`），它现在会被真正使用。
- **桌宠与主人私聊共用一块**：
  - 桌宠读取 `private:<ownerQQ>` 的块（该块已包含桌宠记录，现有 `isFromPet` + 桌宠保底逻辑继续保留）；
  - 关掉 `memory-card-prompt-pet.md` 的生成与写入。
- **B站单向安全接入**：
  - B站会话使用自己的 B站块 + 公共/核心记忆（`memory-card-prompt-bili.md` 真正接入 B站提示词）；
  - B站块不包含 QQ 私聊/桌宠的私密记忆；
  - B站记忆以低权重进入 QQ/桌宠的“补充块”。
- **主块 + 补充块**：
  - 当前会话块为主（约 70%～75% 预算，建议 2000 字左右）；
  - 补充块约 600 字，从其他会话/平台中按重要度、清晰度、最近使用挑少量记录（低权重），带简短来源标签（如 `[群]`、`[私]`、`[宠]`、`[B]`）；
  - 总预算沿用 `layers.qqBudget = 2600`，可配置；B站块预算用 `injectMaxChars.bili`（默认 1500）。
  - 提示词加一句：“记忆来自不同聊天，不要主动提来源；不确定是谁说的就别点明是谁。”
  - 公共/核心记忆各端都出现；私聊内容只以低权重补充到 QQ/桌宠，不进入 B站。
- 注入接口：`buildQQPrompt` / `getMemoryPrompt` 传入会话 key（主人私聊与桌宠映射到同一 key）；无 key 时回落全局块。
- 指纹：`promptStaticFingerprint` / `promptStaticFingerprintFor` 纳入选中的记忆块或 key。
- 测试：主人私聊与桌宠得到同一块；群聊主块优先且含补充；B站块不含私聊/桌宠私密内容；B站记忆出现在 QQ 补充块。

### 批次 B：中优先级

#### B1. 花费统计与预算限制总开关（第 4 项）
- 新增设置项：`budget.enabled`（中文名“启用花费统计与预算限制”），放在 Token 额度设置页；默认开启，用户配置设为 **false**。
- 关闭后：
  - `ingestUsage` 直接跳过：不计算价格、不写 `usage_daily`、不写每会话用量 kv、不写 `usage/recorded` 事件；
  - `core.budget.status()` 返回禁用状态（所有 `blocked.* = false`，usage 可显示 0 或“统计已关闭”）；
  - `budget.record` 防御性 no-op；
  - `qq-gate` 的 `maxDailyCostCNY`、`perGroupEnabled` 花费判断、`evaluateWakeBudget` 的 cost 判断全部跳过；
  - QQ/B站/桌宠/日记/记忆复核的 `blocked.*` 检查自然放行。
- 保留：上下文 token 统计（`tokenMeter`/usage 用于 rollover）不受影响；历史用量数据保留不删。
- 测试：开关关闭后不写用量、不拦截；打开后恢复原逻辑。

#### B2. 最近消息按会话查（第 5 项）
- 给 state 增加按会话查询已发送 outbox 的方法：`WHERE key = ? AND state = 'sent' ORDER BY id DESC LIMIT ?`。
- 替换 `buildWakeContext`、`recentConversationMessages`、`qq_get_my_recent_messages` 中的全局 200/500 条查询。
- 测试：全局发送超过 200 条后，安静会话仍能拿到自己的最近发言。

#### B3. 表情包按内容挑候选 + 强化使用提示（第 6 项）
- 读 `stickers.json` 按 mtime+size 缓存。
- 用当前消息文本 + 最近上下文，对表情的 `keywords / emotion / tags / usage / desc` 做轻量打分，取 topK（默认 3，可配置），遵守：
  - `sticker.includeInPrompt === false` 时不注入；
  - `sticker.promptMaxStickers` 上限；
  - `sticker.match.topK` / `minScore`；
  - `sticker.matchEveryNWakes` 语义：候选列表按唤醒/消息刷新（默认按设置；如希望更常用可把配置调成 1）。
- 提示词中强化：“情绪合适就配一张；同一轮最多一张；连续两轮不重复；严肃/拿不准不用。”
- 候选里带简短使用场景（如“生气/吐槽/撒娇/开心”），按 `useCount`/`lastUsedAt` 优先最近没用过的。
- 不做：发送工具加表情参数、自动补表情（用户未选）。
- 测试：候选数不超过上限；不相关消息不注入或只给低分候选；`includeInPrompt=false` 不注入。

#### B4. 向量记忆限时 2 秒 + 关键词兜底（第 7 项）
- 在 QQ 消息准备阶段给 `vectorRecallAsync` 加 2 秒超时（`Promise.race` 或独立 `AbortSignal`）；
- 超时后回落关键词/字面召回（现有 `getVectorRecall` 或 `memorySearch` 的轻量版），不直接丢掉记忆；
- 与图片下载并行执行，减少串行等待。
- 测试：模拟召回超时，消息仍能在 2 秒左右继续；超时后有兜底内容。

#### B5. 图片并行下载 + 总时限 10 秒（第 8 项）
- `buildImageBlocks` 改为并行 `fetch`（`Promise.allSettled`），设整体截止时间 10 秒；失败/超时的图片跳过，保留成功图片的顺序；
- 保留现有 content-type 图片校验与大小限制（后续可改流式限制）。
- 测试：多图并行、总时限生效、单张失败不影响其他图片。

#### B6. 统一“无聊机制”（第 9 项）
- **共用一套活动计时**：`lastActivity = max(` 所有 QQ 消息 `MAX(created_at)`、所有会话 `MAX(updated_at)`、`qq:proactive:lastAt`、`qq:doubaoChat:lastAt`、`qq:boredom:lastAt`、已发送 outbox 的最近时间 `)`。所有 QQ 会话与豆包共用。
- **触发条件**：
  1. 总开关（沿用 `proactive.enabled` / `doubaoChat.enabled` 等）开启；
  2. 她自己当前没有在回复：`pending.size === 0` 且 `doubaoChatPending.size === 0`；
  3. 空闲时间 ≥ `idleThresholdMs`（当前 15 分钟）；
  4. 当前时间 ≥ 下次无聊行动时间；
  5. 当天共享次数 < 8（新配置 `boredom.dailyMax = 8`）；
  6. 概率闸门（沿用 `proactive.probability`，默认 0.25，可按需调）；
  7. 安静时段（沿用 `purpose.quietStart/quietEnd`，当前 01:00–08:00）只限制往 QQ 发消息（主动搭话/目的）；豆包闲聊在安静时段也允许。
- **选动作**：按权重随机选一件：
  - 主动搭话：40%
  - 目的机制：30%
  - 找豆包聊天：30%
  - 选中的动作不满足条件（如无可用目标、安静时段禁止 QQ）时，从剩余可行动作中按权重重选；都不行就跳过本次。
- **目标选择**：不要求“对方需要”；从允许的 QQ 会话里按最近活跃优先选择（主人私聊兜底），避免连续对同一会话自说自话（上一条是机器人自己的消息则降低/跳过）。
- **动作完成后**：共享当日次数 +1；`nextAt = now + random(1h, 2h)`；更新共享 `lastAt` 和原有 `lastAt`。
- **删除/停用**：
  - 豆包聊天的 2 小时冷却（`qq:doubaoChat:nextAt` 的 2h 延长逻辑删掉，`scheduleDoubaoChat` 的独立调度并入统一调度）；
  - 目的机制单独的 `dailyMax` / `gapMinMs` / `gapMaxMs` / `nextFireAt` 调度逻辑（`dailyMax` 等不再单独限制；保留 purpose 状态里的 `lastPurpose/lastText/lastPurposes` 用于提示词质量）；
  - 主动搭话单独的 `startProactiveTimer` 调度；三个定时器合并为一个“无聊”定时器（每 60 秒检查）。
- **配置**：新增/复用 `advanced.socialV2.proactive` 或新 `boredom` 配置：`dailyMax=8`、`gapMinMs=3600000`、`gapMaxMs=7200000`、`weights={proactive:40,purpose:30,doubao:30}`；如进设置页需同步 schema/测试。
- **保留**：豆包自己的轮次上限（4–6 轮）、防重复、豆包工具忙判断、写日志/写记忆；主动搭话/目的的提示词生成逻辑与去重（lastPurpose/lastText）保留。
- 测试：空闲不足不触发；她在回复时不触发；每日 8 次用完后不触发；1–2 小时间隔；安静时段 QQ 动作跳过但豆包可触发；权重选择可注入随机数测试；豆包不再额外等 2 小时。

#### B7. 重连成功校验（第 10 项）
- 保存连接配置后重载 QQ，等待最多 2～3 秒确认 `core.qq.status().connected === true`：
  - 连上：返回 `reconnected: true`，页面提示“已保存，QQ 已重新连接。”
  - 没连上：返回 `reconnected: false`、`reconnectRequired: true`，页面提示“已保存，但 QQ 重连失败，请手动重连。”
- 测试：模拟 SnowLuma 连接失败，断言不误报成功。

### 批次 C：低优先级

#### C1. 删除死配置（第 11 项）
- 删除 `replyCheckFree` 配置、`isFreeWakeReason` 相关判断与设置页字段；同步测试字段数。

#### C2. 需重载设置保存后自动重载（第 12 项）
- `applySettingsPatch` 返回需要重载的模块列表（由变化的 `modules.*.enabled`、`qq.enabled`、`voice.autoStart`、`advanced.purpose.enabled`、`advanced.memoryCard.enabled` 及 `restart:true` 字段推导）。
- API 保存后：对没有进行中任务的模块自动 `reloadModule`；有任务时保留 `reloadRequired: true` 并提示稍后重载。
- 测试：改需要重载的设置后自动重载对应模块；有进行中任务时不打断并保留提示。

#### C3. 日记推送防重复（第 13 项）
- `diary.js` 推送 QQ 的幂等键由 `diary|<day>|<Date.now()>` 改为 `diary|<day>`。
- 测试：同一天重复生成/重试只推一次。

#### C4. B站评论监听降到 6 小时（第 14 项）
- 修改用户 `bili.config.json`：`listen.commentIntervalSec = 21600`（代码已按该配置计算间隔，`Math.max(60, ...)`）。
- 不改 DM/直播监听；不改代码默认（或同步评估默认值）。

#### C5. 记忆文件缓存（第 16 项）
- `memory.js` 的 `getMemoryPrompt` / `getHighlightsPrompt` / `getAlignmentText` / `getPersonaText` 增加按“文件路径 + mtimeMs + size”的缓存；文件没变不重读。
- **不加 1 秒 TTL 兜底**（用户明确要求）。
- 测试：文件内容不变命中缓存；文件更新（mtime/size 变）后重新读取。

---

## 三、配置变更汇总

| 配置 | 变更 |
|------|------|
| `budget.enabled` | 新增，默认 `true`；用户配置设为 **`false`**（关闭花费统计与预算限制） |
| `bili.config.json` → `listen.commentIntervalSec` | 改为 **21600**（6 小时） |
| 无聊机制（`advanced.socialV2.proactive` / 新 `boredom`） | `dailyMax=8`、`gapMinMs=3600000`、`gapMaxMs=7200000`、权重 40/30/30；安静时段沿用 `purpose.quietStart/quietEnd`，只限 QQ |
| 记忆 | 桌宠使用 `private:<ownerQQ>` 块；停止生成 `memory-card-prompt-pet.md`；B站块接入 B站会话；补充块预算约 600 字、主块约 2000 字（总 2600） |
| 表情 | 使用现有 `sticker.match.topK=3`、`minScore=0.22`、`promptMaxStickers=10`、`includeInPrompt=true` |

---

## 四、验收与测试

- 全量 `node tests/run-all.mjs` 通过（当前 39 项，新增测试后应全部通过）。
- 新增/扩展测试覆盖：
  1. 队头阻塞：两个会话，一个忙不影响另一个；
  2. 记忆加权注入：主人私聊与桌宠一致、群聊主块+补充、B站不含私密记忆、B站记忆进 QQ 补充；
  3. 花费总开关关闭/开启；
  4. 最近消息按会话查询（超过全局 200 条后仍准确）；
  5. 表情候选 topK / includeInPrompt / 不重复；
  6. 向量召回 2 秒超时 + 关键词兜底；
  7. 图片并行 + 总时限；
  8. 无聊机制：空闲、pending、每日 8 次、1–2 小时间隔、安静时段、权重、豆包无 2 小时冷却；
  9. 重连成功/失败提示；
  10. 需重载设置自动重载；
  11. 日记推送幂等；
  12. 记忆文件缓存。
- 重启 DSH 后做一次真机冒烟：设置页保存（普通设置不重连、连接设置弹窗）、QQ 收发、表情/画图、主动搭话/豆包、预算显示“已关闭”。

## 五、执行顺序

1. 批次 A：A1 队头阻塞 → A2 记忆加权注入。
2. 批次 B：B1 花费总开关 → B2 最近消息 → B3 表情 → B4 向量限时 → B5 图片并行 → B6 无聊机制 → B7 重连校验。
3. 批次 C：C1 → C2 → C3 → C4 → C5。
4. 每批完成后跑测试并汇报；全部完成后重启 DSH 做真机验证。

## 六、执行状态（2026-12-30）

- 批次 A / B / C 已全部按本文件实施（第 2 项按决定不修，第 15 项保持明文）。
- 测试：`node tests/run-all.mjs` **41/41 通过**（新增 `test-qq-improvements.mjs`、`test-memory-weighted.mjs`，并扩展了设置/预算/模块测试）。
- 用户配置已更新：`budget.enabled = false`；`bili.config.json` 的 `listen.commentIntervalSec = 21600`；`advanced.boredom` 设为 每日 8 次 / 间隔 1–2 小时 / 权重 40-30-30。
- 待用户重启 DSH 后做真机验证（设置页“无聊机制”“花费开关”、记忆块重新生成、QQ 收发、表情候选、主动搭话/豆包）。
