# QQ 对话逻辑重做 · 详细计划 v3（两模式切换：original 去掉 wait / always 新消息全交模型，2026-12-31）

> 状态：**计划，代码未动**。用户拍板：**原来的模式保留（去掉 wait），新增 always-on 模式，做成可切换**。
> 本文件为唯一有效计划（前几份已作废）。

## 0. 模式开关

配置：`advanced.socialV2.conversation.mode`（设置页：QQ → 对话模式）

| 值 | 行为 | 状态 |
|---|---|---|
| `original` | **原来的模式，去掉 wait**：逐条闸门（@/名字/拍/关键词/提问/15% 概率）+ `qq_set_wake_config` + 直呼切 active（10 分钟兜底）；`qq_wait_for_messages` 删除 | 默认（可切） |
| `always` | **新**：群里每条新消息（连发合并，最多等 6 秒）都交给模型判断回不回（不回就 `qq_mark_read`）；直呼立即投递必达；不需要 `qq_set_wake_config` | 新 |

- 切换读 config，即时生效；工具/提示词/闸门按模式分支。
- 两模式共用：直呼必达、tokenGuard、收尾冷却、rollover、私聊即时唤醒、所有发送/读取/记忆/表情/语音/画图/唱歌工具。

## 1. 两模式都删掉的东西

1. **`qq_wait_for_messages` 工具**（`qq_read` 去掉 method）：连续等待上限（2 次/10 分钟）、`preSleepWaitAt`/`preSleepWaitSatisfied`、私聊 5 秒 cap、`wait.*` 配置 8 项 + 设置页项、`wait.mode` 提示分支（【等待方式】、【安静收尾】里的 wait 文案）、"沉睡前观察"门禁（`qq_set_wake_config(diving)` 的 preSleepWait 检查）、wait 完成自动切回 diving。
2. **`wake.preSleepWaitEnabled` / `wake.preSleepWaitMs`**（门禁删了就没用）。
3. **QQ 鱼群守则**：`lib/advanced/fish-guard.js`、`qq-gate` 的 fishGuard 判定与 `groupMessageHistory`、`advanced.fishGuard` 21 个字段 + 设置页分组、相关测试断言（B站 `biliConfig.fishGuard` 保留）。
4. **死代码**：`lib/advanced/wake-batch.js` + `wake.batchWindowMs/PrivateMs/DirectMs`（已无调用）。
5. `qq-tool-restrict.js` 过时条目 `qq_sing` / `qq_sing_status`（已并入 `qq_control`）；`ask_user_question` / `todo_write` 从 QQ 预设和白名单删掉（QQ 用不上；`cordis.patch.yml` 的 `preset-surfcore-qq` 去掉 `tool-ask-user` / `tool-todo` 两项，预设描述同步改）。
6. 提示词里所有 wait / "沉睡前观察" 文案（两种模式都删）。

## 2. original 模式（原来的模式，去掉 wait）

**闸门**（`evaluateWakeGate`）：
- 直呼类（私聊 / `atSelf` / `pokeSelf` / `nameMention` / `recommendedKeywords` / `replyToSelf`）→ 唤醒（direct）；
- 提问（`recommendedQuestion`）→ 唤醒（非直呼）；
- 15% 概率（`recommendedProbability`）→ 唤醒（非直呼）；
- 其余 → `{ wake:false, reason:'diving', retryable:false }`（ignored）；
- 后续校验：spamCommand、closureCooldown、localFilter、tokenGuard（含 wakeRateMinute/Hour）——照旧；
- 删除 fishGuard 判定；`mode==='active'` / `sleepUntil` / `triggers` 分支**保留**（original 仍用）。

**直呼后**：`markWake` 后 `group && gate.direct` → `enterActive`（`mode='active'`、`activeUntil = now + 10 分钟`）；active 期间每条消息都唤醒（`reason:'active'`）；`activeUntil` 到期自动回默认（`advStateNow`）；**不再有 wait 完成自动切回 diving**（wait 删了）。

**工具**：
- `qq_set_wake_config` **保留**（diving/active/triggers/durationMs）——**去掉 preSleepWait 门禁**：不再要求"先 wait 过"；diving 直接可设；`sleepUntil` 逻辑保留。
- `qq_wait_for_messages` 不存在；`qq_listen` 不存在。
- `qq_social_state` 返回：`{ key, mode:'original', activeUntil, sleepUntil, triggers, wakeTimes(最近20), lastWakeAt, lastReplyAt, closure, unread }`。

**提示词**：
- 【安静收尾】（不含 wait）："不想接话/不感兴趣就调用 `qq_mark_read` 结束本轮；结束这段对话用 `qq_close_conversation`；不要在 final 写「（潜水）」之类内心戏，也不要用零宽空格/空白占位——final 的纯文本会被兜底当作 QQ 消息发出。"
- 【活跃期】保留（现有文案）。
- 【潜水 / 唤醒建议】：`wake.recommendedHint` 文案**改写成不含 wait**（例如："潜水时长推荐 5~120 分钟，普通消息概率 0.15；@/名字/关键词/提问唤醒建议保持开启。需要等特定某人/某几人时，可额外设置 triggers.speakerIds。"），字段保留。
- 私聊："私聊每条消息都会叫醒你，不需要等待/沉睡前观察"（现有 805466b 文案，去掉 wait 字样即可）。

**数据（advState）**：`{ mode, wakeTimes, budgetTimes, lastWakeAt, lastReplyAt, sleepUntil, activeUntil, closure, lastReason, triggers }`（去掉 `preSleepWaitAt`）。

**配置**：`wait.*` 删；`wake.preSleepWait*` 删；`wake.recommendedAtMention/NameMention/Poke/Question/Probability/Keywords` **保留**（gate 用）；tokenGuard 不变（240 次/天、45 元/天、36 秒 gap）。

## 3. always 模式（新：新消息交给模型判断）

**闸门**：
- 直呼类（私聊 / atSelf / pokeSelf / nameMention / recommendedKeywords / replyToSelf）→ **立即**唤醒（direct）；
- 非直呼（群聊）：取 inbox 最早 `state=received` 消息时间 t0（含当前这条）：
  - `now - t0 >= conversation.mergeWindowMs`（默认 6000）→ `{ wake:true, reason:'batch', direct:false }`（批量投递）；
  - 否则 → `{ wake:false, retryable:true, reason:'batch', retryAfterMs: mergeWindowMs-(now-t0), error:'合并窗口中' }`（消息留 inbox，1.5 秒 drain 定时器到点重试）；
- 不再用 question / probability 触发（所有消息都会叫醒模型）；
- 后续校验：spamCommand、closureCooldown（非 direct）、localFilter、tokenGuard（`reason:'batch'` 放行 `minWakeGapMs`；仍计次数/费用）。

**批量投递**（复用现有 drain 唤醒路径）：
- `buildWakeContext` 把 inbox 里所有 `received` 未读内联进 prompt 并标 done（`inlined in wake context`）；
- 投递前算 `mustReply`：批内任一消息是 atSelf / nameMention / pokeSelf / replyToSelf / 含 `recommendedKeywords` / 直接针对它的提问（旧 `isDirectedAtAi` 正则）→ mustReply=true；
- 提示文案：mustReply → "【群聊消息】有人叫你 / 在对你说话：… 请回复消息。"；否则 → "【群聊消息】群里刚聊了几句（没人点名你）：… 判断是不是在对你说话：是就正常回；不是/不感兴趣就调用 `qq_mark_read` 结束本轮。"
- 投递后 `markWake`；`qq_mark_read` 本轮不回（不兜底发送）；`qq_close_conversation` 写收尾冷却（非 direct 冷却期内不投递，direct 仍投）。

**工具**：
- `qq_set_wake_config`：**不暴露/调用报错**（`if (mode !== 'original') throw new Error('当前对话模式（always）不需要设置唤醒/潜水')`）；
- `qq_wait_for_messages` / `qq_listen` 不存在；
- `qq_social_state` 返回：`{ key, mode:'always', wakeTimes(最近20), lastWakeAt, lastReplyAt, closure, unread }`。

**提示词**：
- 【安静收尾】（同 original，不含 wait）；
- 【群聊消息】批次提示（见上）；没有【活跃期】/【潜水 / 唤醒建议】。

**数据（advState）**：`{ wakeTimes, budgetTimes, lastWakeAt, lastReplyAt, closure, lastReason }`（mode/sleepUntil/activeUntil/triggers 不用）。

**tokenGuard（always 用）**：`maxWakesPerDay 800`、`maxWakePerMinute 10`、`maxWakePerHour 300`、`minWakeGapMs 0`（`reason:'batch'` 放行 gap）；`maxDailyCostCNY 45`、`maxOutboundPerTurn 12`、`directBypassGap/Day` 不变。撞上限 → retryable 排队（消息留 inbox，不丢）。

## 4. 配置 / 设置页汇总

**新增**：
| 字段 | 默认 | 范围 | 说明 |
|---|---|---|---|
| `conversation.mode` | `original` | original / always | 对话模式 |
| `conversation.mergeWindowMs` | 6000 | 1000..30000 | always 模式新消息合并窗口 |

**删除**：`wait.*`（8 项）、`wake.preSleepWaitEnabled`、`wake.preSleepWaitMs`、`wake.batchWindowMs/PrivateMs/DirectMs`、`advanced.fishGuard.*`（21 项）、设置页对应分组/项。
**保留**：`wake.recommendedAtMention/NameMention/Poke/Question/Probability/Keywords`、`wake.localFilter*`、`wake.maxWakePerMinute/Hour`、`wake.backlogMaxSessions`、`wake.recommendedHint`（改文案）、`wake.recommendedDefaultInfinite`、`wake.sleepMinMs/sleepMaxMs`、`wake.recommendedSleepMinMs/MaxMs`、`wake.defaultMode`、`wake.noActionLimit`（original 用）、`provideRecommendations`、`tokenGuard.*`（默认值按 always 调：见第 3 节；original 也用同一份，240→800 等对 original 无影响）、`closure.*`、`send.*`、`engine.*`、`inject.*`、`context.*`、`history.*`、`sticker.*`、`voice.*`、`proactive.*`、`feedback.*`、`cost.*`、`media.*`、`vision.*`、`tools.*`、`autoReplyCheckMs`、`ignoreSpamCommands`、`initialPromptMaxChars`、`agentPreset`、`fallbackSendText`、`socialV2.enabled`。

## 5. 代码改动清单

| 文件 | 改动 |
|---|---|
| `lib/advanced/qq-gate.js` | ① `advState` 去掉 `preSleepWaitAt`（保留 mode/sleepUntil/activeUntil/triggers）；② 删 `enterActive`? 不——original 仍用（保留 `enterActive`/`advStateNow`/`ACTIVE_MAX_MS`/`leaveActive`）；③ 删 fish-guard 与 wake-batch 的 import、`groupMessageHistory`；④ `evaluateWakeGate` 加 `conversation.mode` 分支：`original` = 现有逻辑（去 fishGuard）；`always` = 直呼立即 wake；非直呼按 `mergeWindowMs` 合并窗口（`reason:'batch'`）；`always` 不检查 mode/sleepUntil/triggers/question/probability |
| `lib/advanced/token-guard.js` | `evaluateWakeBudget` 加 `bypassGap` 参数（`reason==='batch'` 时 true）；注释去掉鱼群守则那句 |
| `lib/advanced/fish-guard.js` | **删除** |
| `lib/advanced/wake-batch.js` | **删除** |
| `lib/modules/qq.js` | ① 唤醒通过处：`enterActive` 只在 `mode==='original' && group && gate.direct`；② `onSnowEvent`：删 `preSleepWaitAt` 清理；③ `onSessionEvent` turn/end：`engaged` 去掉 `entry.waited`/`waitCount`（wait 删了），保留 `wakeConfigSet`；noActionCount 块保留（original 用）；④ 唤醒投递处：`always` 模式算 `mustReply` 并传 `batch`/`mustReply` 给 `buildQQPrompt`；⑤ 1.5 秒 drain 定时器保留（合并窗口重试靠它） |
| `lib/modules/qq-tools.js` | 删 `qq_wait_for_messages` 定义 + `QQ_READ_TOOLS` 去掉；`qq_set_wake_config`：去掉 preSleepWait 门禁，`execute` 开头检查 `conversation.mode === 'original'` 否则报错；`qq_close_conversation`：清 `activeUntil`（original）；`qq_social_state`：按模式返回字段；`QQ_CONTROL_TOOLS` 去掉 `qq_wait_for_messages`? 不在该列表；删 `preSleepWaitAt` 引用 |
| `lib/prompt-blocks.js` | 按 `conversation.mode` 分支：original = 【安静收尾】无 wait +【活跃期】+【潜水/唤醒建议】（文案不含 wait）；always = 【安静收尾】+【群聊消息】批次提示（mustReply/非 mustReply 两版）；私聊文案去掉 wait 字样；删 `wait.mode` 分支 |
| `lib/settings-schema.js` | 第 4 节字段增删；删 `g-qq-鱼群保护-QQ-` 分组与 moveField 引用；删 wait 分组；加"对话模式"分组（mode + mergeWindowMs） |
| `qq-tool-restrict.js` | 删 `qq_sing`/`qq_sing_status`；删 `ask_user_question`/`todo_write` |
| `cordis.patch.yml`（preset-surfcore-qq） | 删 `tool-ask-user`、`tool-todo`；预设描述去掉"提问/待办" |
| 数据目录 `config.json` | 备份后：删第 4 节"删除"键；加 `conversation.mode`/`mergeWindowMs`；tokenGuard 调 4 项（800/10/300/0）；`wake.recommendedHint` 改写成不含 wait 的文案 |
| 测试 | 第 6 节 |
| 文档 | `PROGRESS.md` 追加；`HANDOFF-20261231.md` 更新 |

## 6. 测试 / eval 清单

- `tests/test-qq-gate-behavior.mjs`：original 闸门（直呼/提问/概率/ignored，无 fishGuard）；always 闸门（直呼立即；非直呼 mergeWindow retryable → 到点 wake `reason:'batch'`）；模式切换。
- `tests/test-qq-active-phase.mjs`：改为 `test-qq-conversation-modes.mjs`（或保留名）：original = 直呼切 active/10 分钟兜底/到期回默认/`qq_set_wake_config` 无 preSleepWait 门禁；always = 合并窗口批量投递/未读内联/mustReply 文案/判断文案/`qq_mark_read` 不回/`qq_close_conversation` 冷却/直呼立即/`qq_set_wake_config` 报错/tokenGuard（batch 放行 gap）。
- `tests/test-qq-handoff.mjs`：删 `qq_wait_for_messages` 段（等待/上限/消费）；保留 handoff/consume/estimate。
- `tests/test-qq-mark-read-count.mjs`：删第 4 段（preSleepWaitAt + qq_set_wake_config diving）；保留 turn 计数/不兜底。
- `tests/test-advanced.mjs`：删 fishGuard 断言；prompt 断言改为 original/always 两套（无 wait/潜水 wait 文案）。
- `tests/test-settings-schema.mjs`：更新已删/新增字段列表。
- `tests/test-client-contract.mjs`：设置页分组标题断言（"鱼群保护"、"唤醒、潜水与补历史"等）同步改。
- 其余 qq 测试（improvements/recovery/reload/rollover/outbox/outbound-gate/send-fallback）：先 grep 被删字段/工具引用，改断言。
- `eval/behavior-cases.mjs`：`config_removed_fields`、prompt 契约等同步。
- 全量 `node tests/run-all.mjs`、`node scripts/smoke-test.mjs`、`real-smoke`（reload 后）、`node eval/run-behavior.mjs`。

## 7. 上线 / 迁移 / 回滚

1. 改代码 + 测试全过；
2. 备份并更新数据目录 `config.json`（备份 `config.json.bak-before-conversation-redesign-20261231`）：删第 4 节键、加 `conversation.mode`（先 `original`）/`mergeWindowMs`、调 tokenGuard 4 项、改 `wake.recommendedHint`；
3. 重载插件（`plugin_manager set_plugin include:surfcore-unified false→true`）；
4. `real-smoke` 13/13；
5. 切 `conversation.mode: always` 实群观察：不 @ 聊几句 → 6 秒合并后交模型、模型判断回或不回；@ → 立即回；再切回 original 验证；
6. 提交 git；更新 `PROGRESS.md` / `HANDOFF`。
7. 回滚：`git revert` + 恢复 config 备份 + 重载插件。

## 8. 成熟做法对照

- OpenClaw 群聊 `always` 激活 + `NO_REPLY` → always 模式 = 全部消息给模型，`qq_mark_read` ≈ NO_REPLY。
- 分层（CSDN）：always 用「合并窗口」管时机、模型管回不回；成本高再加本地粗筛/灰区判官（先不做）。
- PITCH（时机）、Knowing When to Speak（自决）、Who Spoke Next（零样本判断弱 → 直呼/直接问它用代码 mustReply 保底）、AG2 GroupChat、Teams（只投 @）、stella Arbiter（@ 必回、自己消息不触发）、Generative Agents、旧 surfcore 仿真群友。

## 9. 待确认

1. **"原来的模式"（original）是否保留今天的 active-on-wake**（直呼 → active 10 分钟兜底，期间每条消息都醒）？
   - A：保留 = 当前线上行为 minus wait（建议）；
   - B：不保留 = 纯逐条闸门（@/名字/拍/关键词/提问/15% 概率）+ `qq_set_wake_config`（去掉 active-on-wake/activeUntil）。
2. **默认模式**：`original`（建议，切过去要手动/设置页切）还是 `always`？
3. **tokenGuard 调整**（always 用）：`maxWakesPerDay 800`、`maxWakePerMinute 10`、`maxWakePerHour 300`、`minWakeGapMs 0`——按建议？
4. 合并窗口 6 秒 + 直呼立即投递（已定）。
5. `wake.recommended*` 触发开关：original 仍用 → **保留**（不删）。
