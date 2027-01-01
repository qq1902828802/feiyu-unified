# SurfCore 一体版 · 无用代码/设置清理 + 设置页整理计划（2026-12-30 定档）

> 目标：把这一轮“统一无聊机制 / 记忆加权 / 表情候选 / 预算开关 / 重连校验”之后**已经失效或只剩壳的代码与设置**清掉，让设置页和代码只保留真正生效的东西。
> 原则：只删“确认无调用、无配置、无测试依赖”的东西；历史大块遗留（purpose-engine 等）不在本轮强删，单独列后续。

## 一、代码清理

### 1. QQ 旧独立定时器/调度（本轮被“无聊机制”替代）
文件：`lib/modules/qq.js`

删除以下已不再被调用的函数/变量：
- `startPurposeTimer()`、`purposeTimer` 变量及 dispose 里的 `clearInterval(purposeTimer)` 清理；
- `startProactiveTimer()`、`scheduleProactive()`、`proactiveNextAt` 变量；
- `startDoubaoChatTimer()`、`scheduleDoubaoChat()`、`doubaoChatNextAt` 变量；
- 对应旧 kv 键的读写：`qq:proactive:nextAt`、`qq:doubaoChat:nextAt`（代码里已无新写入；旧值可留可清，见配置迁移）。

保留（现在作为无聊机制的动作函数，不要删）：
- `proactiveTick()`、`purposeTick()`、`doubaoChatTick()`；
- `boredomTick()`、`boredomConfig()`、`startBoredomTimer()`；
- `autoTalkState()`、`buildProactivePrompt()`、`choosePurpose()`、`commitProactiveOutcome()`。

### 2. 目的机制状态里的旧排程字段（已不再用于触发）
文件：`lib/modules/qq.js`
- `purposeTick()` 里 `st.day / st.countToday` 的重置可保留或简化（仅用于状态兼容）；
- `commitProactiveOutcome()` 里不再需要的旧排程写入：
  - `st.countToday = ... + 1`
  - `cfg.gapMinMs / cfg.gapMaxMs` 计算 `st.nextFireAt`
  - 写入 `st.nextFireAt`
- 保留 `lastPurpose / lastText / lastPurposes / lastSentAt / lastContextAt`（提示词仍用）。

### 3. token-guard 里 `replyCheckFree` 的残留
文件：`lib/advanced/token-guard.js`
- 已删配置项与 `isFreeWakeReason`；本轮再清理：
  - `evaluateWakeBudget` 里的 `const free = false;` 及返回对象里的 `free` 字段；
  - 文档注释里关于 `reason`/“不占次数”的旧说明；
  - `reason` 参数可保留但不再参与判断（或从签名移除，调用方传多余字段无影响）。
- 不改 `budgetTimes` / `wakeTimes` 的计次逻辑（仍用于每日唤醒上限）。

### 4. 记忆模块的已死导出
文件：`lib/advanced/memory-card.js`
- 删除 `export function readPromptBlock(paths, platform)`（全仓库无调用）。
- 保留 `memory-card-prompt-pet.md` 的 `fs.rmSync` 清理行（用于清掉旧文件）；等下一版本可再删这行。
- 更新文件头/注释里“桌宠专用注入块”的旧描述。

### 5. 表情包/图片/向量等本轮新增代码
- 本轮新增的 `stickerCandidates`、`readStickersCached`、`withTimeout`、并行 `buildImageBlocks` 均为现用代码，保留。
- `qq-tools.js` 的 `qq_get_my_recent_messages` 已改按会话查询，保留。
- 旧的全量 `listOutbox('sent', 200/500)` 过滤回退分支保留（兼容旧测试/旧 state 接口），可后续统一删。

### 6. 暂不在本轮删除（历史遗留）
- `lib/advanced/purpose-engine.js`：约 2500 行，目前 QQ 只用到 `inQuietHours / localDateKey / parseClock`，其余大量导出（排程、目的候选、素材收集等）无调用。建议下一轮单独评估：把三个时间工具抽成小模块后，再决定整文件删除或保留为实验库。
- `scripts/build-settings-schema.mjs` 已明显过期（内容乱码、字段与当前 schema 不一致），本轮不修，建议单独删或重写。
- 其余历史死设置（`sticker.syncTtlMs / maxListCount / collect.*`、`purpose.ownerUin / materialWindowHours / biliWindowDays / maxMaterials / minMaterials / maxCandidates / maxAttempts / promptMaxChars / retryMs / idleThresholdMs` 等）不在本轮直接删，见“设置清理”的分期。

## 二、设置清理

### 1. 本轮已失效、直接删除的设置字段
从 `lib/settings-schema.js` 的 `SETTINGS_TABS` 中移除（并同步 `SETTINGS_FIELDS.length` 测试）：

| 字段 | 原用途 | 现在 |
|---|---|---|
| `advanced.socialV2.proactive.checkIntervalMinMs` | 旧主动搭话定时器最小间隔 | 已由无聊机制 `gapMinMs/gapMaxMs` 取代 |
| `advanced.socialV2.proactive.checkIntervalMaxMs` | 旧主动搭话定时器最大间隔 | 同上 |
| `advanced.purpose.dailyMax` | 旧目的机制每日次数 | 已由无聊机制 `dailyMax` 取代 |
| `advanced.purpose.gapMinMs` | 旧目的机制间隔 | 已由无聊机制 `gapMinMs/gapMaxMs` 取代 |
| `advanced.purpose.gapMaxMs` | 旧目的机制间隔 | 同上 |
| `advanced.purpose.initialDelayMinMs` | 旧目的机制首次延迟 | 旧调度已停用 |

### 2. 保留但仍生效的旧字段
| 字段 | 现在的作用 |
|---|---|
| `advanced.socialV2.proactive.enabled` | **主动搭话动作**的开关（不再当总开关，见第 3 条） |
| `advanced.socialV2.proactive.idleThresholdMs` | 无聊机制的默认空闲阈值（`boredom.idleThresholdMs` 未设时使用） |
| `advanced.socialV2.proactive.probability` | 无聊机制的默认触发概率（`boredom.probability` 未设时使用） |
| `advanced.purpose.enabled` | **目的动作**的开关 |
| `advanced.purpose.quietStart` / `quietEnd` | 安静时段（仅限制往 QQ 发消息；豆包允许） |
| `advanced.purpose.carrier` | 目的机制载体检查（当前仅支持 qq） |
| `advanced.doubaoChat.enabled` | **豆包动作**的开关 |
| `advanced.boredom.*` | 新的无聊机制：每日次数、间隔、权重、概率、空闲阈值、安静时段、总开关 |

### 3. 新增/调整：把“旧主动搭话开关”和“新无聊总开关”解耦
- 新增 `advanced.boredom.enabled`（switch，默认 `true`），作为无聊机制**总开关**。
- 修改 `boredomConfig().enabled`：只由 `boredom.enabled` 决定，不再要求 `proactive.enabled === true`。
- 三个动作各自仍由原开关控制：
  - 主动搭话：`proactive.enabled`
  - 目的：`purpose.enabled`
  - 豆包：`doubaoChat.enabled`
- 设置页“无聊机制”组增加：
  - “启用无聊机制（主动搭话 / 目的 / 找豆包）”总开关。
- 旧“主动搭话”开关的说明改成“主动搭话动作开关（受无聊机制总开关控制）”。

### 4. 历史死设置（第二批，可选）
以下字段当前代码没有读取（QQ 侧），建议确认无用后再删，避免误删未来功能：
- 目的：`ownerUin`、`materialWindowHours`、`biliWindowDays`、`maxMaterials`、`minMaterials`、`maxCandidates`、`maxAttempts`、`promptMaxChars`、`idleThresholdMs`、`retryMs`；
- 表情包：`syncTtlMs`、`maxListCount`、`collect.*`；
- 其它此前遗留的旧字段（按需）。

## 三、配置与状态迁移

1. `lib/config.js` 的 `normalizeConfig` 中清理旧字段（读取时直接丢弃，下次保存自动从 `config.json` 消失）：
   - `advanced.purpose.dailyMax / gapMinMs / gapMaxMs / initialDelayMinMs`
   - `advanced.socialV2.proactive.checkIntervalMinMs / checkIntervalMaxMs`
2. 当前用户 `config.json`：
   - 补 `advanced.boredom.enabled = true`；
   - 删除上述 6 个旧字段；
   - 保留 `advanced.socialV2.proactive.enabled = true` 作为主动搭话动作开关。
3. `state.db` 里旧的 `qq:proactive:nextAt`、`qq:doubaoChat:nextAt`：
   - 不再读取；可在 QQ 模块 init 时清理一次（`kvSet(..., 0)` 或删除），也可以留着不管（无影响）。
4. 设置页字段总数变化：
   - 删除 6 个字段 + 新增 1 个 `advanced.boredom.enabled` = 净减 5；同步更新 `tests/test-settings-schema.mjs` 的字段数断言。

## 四、测试与验收

- 更新 `tests/test-settings-schema.mjs`：字段数、已删字段不存在、`boredom.enabled` 存在且可保存。
- 更新 `tests/test-qq-improvements.mjs`：
  - 无聊机制测试改为用 `boredom.enabled` 做总开关；
  - 新增：`boredom.enabled=false` 时三种动作都不触发；
  - 新增：`boredom.enabled=true` 且 `proactive.enabled=false` 时，目的/豆包仍可触发（验证解耦）。
- 更新 `tests/test-core.mjs`：豆包/主动相关测试配置补 `boredom.enabled`（如需要）。
- 新增/补充 `normalizeConfig` 清理旧字段的断言（旧字段读入后消失）。
- 全量 `node tests/run-all.mjs` 通过。
- 重启 DSH 后真机检查：设置页不再出现已删旧字段；无聊机制组有总开关；主动搭话开关关闭不影响目的/豆包；QQ 正常收发。

## 五、执行顺序

1. 代码清理：qq.js 旧定时器/变量/状态写入 → token-guard 残留 → memory-card 死导出。
2. 设置清理：schema 删 6 字段 + 加 `boredom.enabled` → boredomConfig 解耦 → normalizeConfig 迁移。
3. 用户配置清理（`config.json` 补总开关、删旧字段）。
4. 测试更新 + 全量跑通。
5. 重启后真机验证；更新 `docs/DETAIL.md` / 本计划状态。

## 六、明确不动

- 不删 `proactiveTick / purposeTick / doubaoChatTick`（仍是无聊机制的动作实现）。
- 不删 `purpose-engine.js`（下一轮单独评估）。
- 不删 `memory-card-prompt-pet.md` 的 rmSync 清理行（清理旧文件用）。
- 不删旧的 `budget.enabled` 开关、记忆加权、表情候选等本轮新增功能。

---

## 七、设置页整体整理方案（与上面的清理合并执行）

### 定档决定（用户已确认）

- **豆包标签保留**，不并入“无聊机制”；豆包不只是无聊机制，后续还会扩展。
- **SnowLuma 字段不移动**，继续留在“概览”里。
- 其余按本方案执行。

### 目标

- 当前 17 个标签、377 个字段，选项过多。
- 目标：标签 **17 → 14**（保留豆包；移除目的/对齐/梗百科），默认“简易模式”可见字段约 **140 个以内**；高级模式/全部参数仍能访问全部能力。
- 删除死字段、合并重复分组、把高粒度参数收进“高级模式”，常用项用预设/少量覆盖。

### 1. 标签页整理（17 → 14）

保留：
1. 概览
2. 模型
3. 角色
4. QQ
5. 语音
6. 桌宠
7. B站
8. 记忆
9. Token 额度
10. 日记
11. 诊断
12. 观看历史
13. 豆包（保留独立标签）
14. 全部参数（可改名为“全部参数（高级搜索）”）

移除并合并：
- **目的** → 并入 QQ 的“无聊机制”：只保留 `purpose.enabled`、`quietStart`、`quietEnd`（安静时段移入无聊机制）；其余 14 个旧目的字段删除（见第 5 条）。
- **对齐** → 3 个字段并入“角色”（或“记忆”）。
- **梗百科** → 2 个字段并入“诊断”。
- **豆包标签保留**，`advanced.doubaoChat.enabled` 继续留在豆包标签。
- **概览里的 SnowLuma 6 个字段不移动**，继续留在概览。

### 2. 分组合并

**QQ（当前 14 个高级组 → 9 个）**
1. 管理员与白名单（5）
2. 连接与身份（原 4 + SnowLuma 6 = 10）
3. 唤醒与潜水（原 28 + 上线补历史 5 = 33）
4. 鱼群保护（15 + 判定关键词 7 = 22）
5. Token 防爆破（10）
6. 等待与上下文（23 + 超时与恢复 2 = 25）
7. 发送与节奏（14 + 回合形态与成本 4 = 18）
8. 对话收尾与反馈（收尾 6 + 主动与反馈里的 feedback/media 5）
9. 无聊机制（原 4 + 总开关/空闲/安静时段/权重/主动搭话开关/目的开关；豆包开关仍在豆包标签）

“二代仿真（reserved2）”4 个字段：确认仍在使用则改名为“实验/旧版兼容”并默认高级隐藏；确认无用则删除。

**B站（当前 12 组 → 8 组）**
1. 启动与作息（1 + 5）
2. 分享与动态（分享 6 + 每日动态 5 + 分享/动态同步 9）
3. 额度（9）
4. 互动与倾听（互动 2 + 倾听 10）
5. 鱼群保护（22 + 判定关键词 6 = 28）
6. 口味（3）
7. 视频缓存（3）
8. 日记与推送（7）

**语音（4 → 3）**
1. 语音与识别（语音开关 3 + ASR 3）
2. 语音发送规则（6）
3. 唱歌设置（19）

**记忆（3 → 2）**
1. 记忆卡与整改（19 + 21 = 40）
2. 向量记忆（21）

### 3. 简易模式 / 高级模式

- 设置页顶部加一个“**简易 / 高级**”开关（默认简易，记在本地）。
- **简易模式**：每个标签只显示 basic 组 + 标记为“常用”的高级字段；其余高级组默认隐藏，保留“展开高级设置”按钮。
- **高级模式**：显示全部高级组（与现在类似）。
- **全部参数**：始终可以搜索全部字段，不怕找不到。
- 实现：给字段加 `simple: true` 标记（或在 schema 维护 `SIMPLE_PATHS` 白名单）；client 按当前模式过滤显示。

简易模式优先展示：
- QQ：连接（ws/http/token/SnowLuma 目录/自动启动）、白名单、主人 QQ、唤醒核心（默认状态/概率/关键词/@/叫名字/拍一拍/潜水时长）、发送上限与节奏、上下文窗口与自动换会话、卡死超时、Token 防爆破开关与次数、鱼群保护开关/阈值/硬拦、无聊机制（总开关/次数/间隔/安静时段/三个动作开关）。
- B站：调度开关、作息窗口与每天次数、每日/回复/搭话额度、互动开关、评论/私信/直播监听、动态与分享开关、鱼群保护开关/阈值、推送方式。
- 语音：语音引擎开关/地址/默认音色、ASR 开关/引擎/地址、语音发送开关/频率上限、唱歌开关/音源/发送方式/每会话上限。
- 记忆：记忆卡开关/注入上限/分层预算/清晰模糊遗忘天数、向量记忆开关/topK/来源/模型/服务地址/超时、精选/联想/每日 review 开关。
- Token 额度：花费统计总开关 + 总额度 + QQ/B站/其他额度（token 额度收进高级）。
- 角色：人格注入方式、人格字数上限、对齐开关/内容。
- 日记：3 项全保留。
- 诊断：更新检查 4 项 + 梗百科 2 项。

### 4. 高粒度参数用“预设 + 少量覆盖”

- **鱼群保护（QQ/B站）**：提供“宽松 / 标准 / 严格”3 档预设；简易模式只显示 启用、预设、阈值、是否硬拦；其余细项高级模式。
- **唤醒与潜水**：简易模式只显示 默认状态、推荐概率、关键词、@/叫名字/拍一拍、潜水最短/最长；本地过滤、批量窗口、频率上限、沉睡前观察等高级模式。
- **发送与节奏**：简易显示 分条、单轮最多、每分钟/小时上限、单条字数、节奏提示；长间隔、间隔公式等高级模式。
- **唱歌设置**：简易显示 启用、首选音源、发送方式、每会话每日/每小时上限；路径、Python/脚本、显存、保留期、耗时估算等高级模式。
- **记忆分层**：简易显示 启用分层、QQ 预算、核心重要度；各层预算、权重、冷却、衰减、联想/精选细项高级模式。

预设只负责把一组字段写成推荐值，不引入新的运行模式。

### 5. 删除 / 合并的字段

- 删除前面清理清单里的 6 个本轮失效字段。
- 删除目的机制旧字段 14 个：`ownerUin`、`materialWindowHours`、`biliWindowDays`、`maxMaterials`、`minMaterials`、`maxCandidates`、`maxAttempts`、`promptMaxChars`、`idleThresholdMs`、`retryMs`、`carrier`（仅支持 qq，确认后可删）、`dailyMax`、`gapMinMs`、`gapMaxMs`、`initialDelayMinMs`（后 4 个已在清理清单）。
- 主动搭话：`checkIntervalMinMs / checkIntervalMaxMs` 删除；`idleThresholdMs / probability` 移到 `advanced.boredom.*`（新增 `boredom.idleThresholdMs` 字段），旧字段删除，避免两套重复。
- 新增 `advanced.boredom.enabled` 总开关；`advanced.boredom.weights` 可先作为高级字段或暂不展示（默认 40/30/30）。
- `advanced.purpose.enabled`、`quietStart/quietEnd` 移入“无聊机制”组；旧“目的”标签删除。
- `advanced.doubaoChat.enabled` **保持原位**，继续在“豆包”标签里。
- 旧 `advanced.socialV2.enabled/agentPreset/provideRecommendations/initialPromptMaxChars`：先确认是否仍有用途，再决定保留（高级隐藏）或删除。

### 6. 配置迁移

- `normalizeConfig` 读取时：
  - 删除上面已删字段；
  - 若 `advanced.boredom.idleThresholdMs` 未设置，把旧 `advanced.socialV2.proactive.idleThresholdMs` 复制过来；
  - 若 `advanced.boredom.probability` 未设置，把旧 `advanced.socialV2.proactive.probability` 复制过来；
  - 保留旧字段不报错（读取即丢弃）。
- 当前用户 `config.json` 同步清理旧字段，补 `advanced.boredom.enabled=true` 和 `boredom.idleThresholdMs/probability`。
- 设置字段总数、标签列表相关测试同步更新。

### 7. 实施顺序（与清理计划合并）

1. 先做死代码/死字段清理（本文第一至六节）。
2. 重组 schema：标签 17→14（保留豆包、保留概览 SnowLuma）、分组合并、字段迁移/删除、新增 `boredom.enabled` / `boredom.idleThresholdMs`。
3. 加 `simple` 标记与“简易/高级”开关（`client.js` + schema），默认简易。
4. 加预设（第二批可做：鱼群保护/唤醒/发送节奏/唱歌）。
5. 更新测试（字段数、标签契约、迁移、无聊机制解耦、简易模式过滤）并全量跑通。
6. 重启后真机检查设置页。

### 8. 预期效果

- 标签：17 → 14；
- 默认可见字段：约 140 项以内（当前 377，减少约 2/3）；
- 高级字段仍可在“高级模式/全部参数”找到；
- 重复/失效设置清零，分组更少更直观。

### 9. 风险与约束

- 旧配置字段必须保留读取兼容，不能因删字段导致启动报错；
- 简易模式隐藏的字段要能通过“全部参数”搜索到，避免用户找不到；
- 预设只写值，不新增运行模式；
- 涉及 schema 重构，需同步更新 `tests/test-client-contract.mjs` 的标签断言、`tests/test-settings-schema.mjs` 字段数断言。

## 八、执行状态（2026-12-30）

- 已按本定档计划执行：
  - 旧定时器/调度/变量（`startPurposeTimer`、`startProactiveTimer`、`scheduleProactive`、`startDoubaoChatTimer`、`scheduleDoubaoChat` 等）已删除；
  - `token-guard` 的 `free` 残留、`memory-card.readPromptBlock` 已删除；
  - 设置标签 **17 → 14**：保留豆包与概览 SnowLuma；移除目的/对齐/梗百科并合并到 QQ 无聊机制 / 角色 / 诊断；
  - QQ 高级组 14 → 9，B站 12 → 8，语音 4 → 3，记忆 3 → 2；
  - 删除本轮失效 6 个字段 + 目的机制 15 个旧字段 + 主动搭话旧参数 4 个；新增 `boredom.enabled`、`boredom.idleThresholdMs`、`boredom.quietStart/quietEnd`；
  - 新增简易/高级模式开关（默认简易），默认简易可见字段约 135 个（schema 中 simple 字段 141 个，含概览中实际不渲染的 SnowLuma 6 个）；
  - 配置迁移：旧 `proactive.idleThresholdMs/probability`、`purpose.quietStart/quietEnd` 迁移到 `advanced.boredom`；旧目的/主动搭话字段丢弃；用户配置已更新。
- 测试：`node tests/run-all.mjs` **41/41 通过**（设置字段数更新为 360，标签/字段迁移/无聊机制解耦测试已更新）。
- 待重启 DSH 后真机验证设置页简易/高级切换、14 个标签、合并后的分组，以及主动搭话/豆包/目的动作是否正常。
