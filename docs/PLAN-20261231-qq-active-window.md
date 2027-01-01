# QQ 活跃窗口重做计划（2026-12-31，已拍板，待实施）

> **已作废**：合并进单模式方案 `docs/PLAN-20261231-qq-conversation-redesign.md`（本文件保留作参考）。

> 状态：**已合并**到 `docs/PLAN-20261231-qq-conversation-modes.md`（本文件保留作 window 模式的详细参考）。
> 注意：本计划里"删掉 qq_wait_for_messages / qq_set_wake_config"只适用于 window/model 模式；classic 模式保留这两个工具，因此实现时按模式隐藏/拒绝调用，不物理删除。

## 目标行为

群聊被**直呼类**（@ / 叫名字 / 拍一拍 / 关键词）唤醒后，进入 **5 分钟活跃窗口**：

- 窗口内群里没 @ 的新消息**也会交给模型**：普通消息攒批投给模型，由模型判断是不是在对它说——是就回，不是就 `qq_mark_read` 结束本轮；
- `mustReply` 类（@/名字/关键词/直接针对它的提问/引用或回复它）→ 明确"请回复消息"；
- 窗口到点（5 分钟）自动失效，回到默认唤醒规则（@/名字/拍/关键词/提问/15% 概率）；
- **不阻塞、不 wait、不会回复后一直思考**；私聊不变（每条消息即时叫醒）。

## 用户拍板的决定

| 项 | 决定 |
|---|---|
| 窗口时长 | 5 分钟（默认，可配置） |
| 哪些唤醒开窗 | 只直呼类（@/名字/拍/关键词） |
| 实现风格 | 旧 surfcore 活跃期（批量检测 + mustReply），**不做代码侧随机沉默**（普通消息交给模型判断） |
| `qq_wait_for_messages` | 整个删掉 |
| `qq_set_wake_config` | 整个删掉（含 active/diving/triggers/duration） |
| 窗口内节奏 | 批量检测（8–30 秒随机），不随机沉默 |
| QQ 鱼群守则 | 全部删掉（`advanced.fishGuard` + qq-gate 判定 + 设置/配置/测试） |
| B站鱼群保护 | 保留不动（`biliConfig.fishGuard`） |

## 删掉的旧规则（避免冲突）

1. **`qq_wait_for_messages` 工具整个删**（qq_read 去掉该方法）+ 连续等待上限（2 次/10 分钟）、`preSleepWaitAt`/`preSleepWaitSatisfied`、私聊 5 秒 cap、`wait.*` 配置字段 + 设置页项、`wait.mode` 提示分支。
2. **`qq_set_wake_config` 工具整个删**（含 active/diving/triggers/duration）+ `wake.defaultMode`、`sleepUntil`、`triggers`、`preSleepWaitEnabled`/`preSleepWaitMs`、`sleepMinMs`/`sleepMaxMs`/`recommendedDefaultInfinite`/`recommendedSleepMinMs`/`recommendedSleepMaxMs`、`recommendedHint`（【潜水/唤醒建议】段）、`noActionLimit`（它兜底的就是 mode/triggers，一起删）+ 对应配置字段、设置页项、代码分支。
3. 上一轮加的 **active 整套**（`enterActive`/`leaveActive`/`advStateNow`/`ACTIVE_MAX_MS`/`activeUntil`、唤醒切 active、wait 自动切回、提示词【活跃期】）→ 由新的活跃窗口替代。
4. 提示词里「继续调用 qq_wait_for_messages 等待…」文案 → 换成新的【安静收尾】+【活跃窗口】说明。
5. gate 里 `mode === 'active'`、`sleepUntil`、`triggers` 分支；`qq_social_state` 的 mode/sleepUntil 字段 → 换成 phase/activeUntil。
6. **QQ 鱼群守则**：删 `lib/advanced/fish-guard.js`；`qq-gate.js` 删 `normalizeQqFishGuard`/`assessFishDensity` import、`groupMessageHistory`、fishGuard 判定块；`config.json` 删 `advanced.fishGuard`；`settings-schema.js` 删 `advanced.fishGuard.*` 21 个字段 + `g-qq-鱼群保护-QQ-` 分组；`token-guard.js` 注释里的鱼群守则表述顺手改；测试里相关断言/配置字段清理。

## 新增（旧 surfcore 活跃期逻辑，精简版）

- 每个群会话的状态（advState，存 state.db）：
  - `phase`: `idle` | `active`（默认 idle）
  - `activeUntil`：窗口结束（直呼唤醒时 now + 5 分钟，**不续期**）
  - `nextCheckAt` / `lastCheckAt`：批量检测节奏（旧默认 **8–30 秒**随机）
  - `lastAiReplyAt`
- **进活跃**：只直呼类唤醒成功 → `phase=active`、`activeUntil=now+5min`、`nextCheckAt=now+rand(8s,30s)`、`lastCheckAt=now`；当次照常立即投递（"请回复消息"）。
- **活跃期新消息**：不逐条唤醒；每 5 秒 tick 检查（`backgroundTasksAllowed` 时），到 `nextCheckAt` 时把 `lastCheckAt` 之后的新消息攒一批：
  - `mustReply`（@ / 名字 / `wake.recommendedKeywords` / 直接针对它的提问（旧正则：你…吗/你是…还是/回我/人呢…）/ 引用或回复它）→ 投「【新消息】… 请回复消息」；
  - 其他普通消息 → 投「【新消息】… 请根据情况决定是否回复；不想接话就 `qq_mark_read` 结束本轮，否则正常回复」（**模型判断**；不做代码侧随机沉默）；
  - 投递延迟 1–5 秒随机（旧默认）；投递后 `lastCheckAt=now`、`nextCheckAt=now+rand(8–30s)`。
- **窗口结束**：到 `activeUntil` 先做最后一次批量检测，再回 `idle`；窗口外的消息走默认闸门。
- `qq_close_conversation` → 清活跃窗口回 idle；`qq_mark_read` → 本轮不回但**不清**窗口。
- **不搬**旧版的：冷场试探、活跃最长时长退场发言、主动开话题、代码侧选择性沉默。
- 参数（旧默认，放配置/设置页可调）：窗口 `active.windowMs` 300000；检测间隔 `active.checkMinMs` 8000 / `checkMaxMs` 30000；投递延迟 `active.replyDelayMinMs` 1000 / `replyDelayMaxMs` 5000；mustReply 关键词复用 `wake.recommendedKeywords`。

## 保留不动

tokenGuard（每日次数/36 秒 gap/每日费用/出站条数）、收尾冷却、rollover、batchWindow*、`wake.recommendedAtMention/NameMention/Poke/Question/Probability/Keywords`、localFilter、`maxWakePerMinute/Hour`、`backlogMaxSessions`、`qq_mark_read`、`qq_close_conversation`、`qq_social_state`（更新字段）。

## 影响面

`lib/advanced/qq-gate.js`、`lib/modules/qq.js`（活跃期 tick + 批量投递）、`lib/modules/qq-tools.js`（删 wait/set_wake_config）、`lib/prompt-blocks.js`、`lib/settings-schema.js`、`config.json`、相关测试（删旧 wait/set_wake_config 用例、新增活跃窗口用例）、eval 契约。

## 已确认不做

- 旧版的冷场试探、活跃最长时长退场发言、主动开话题、代码侧随机沉默；
- B站评论区鱼群保护（`biliConfig.fishGuard`）。
