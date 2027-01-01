# QQ 保守模式「概率搭话」整改计划：看一段 4–6 句群聊，能接才接（2027-01-02）

> 状态：**窗口部分已按用户要求回退**（2027-01-02）：删除【这段群聊（最近 N 句）】窗口与 `probabilityContextCount` 设置，概率唤醒改回原 `buildWakeContext`（【未读消息】块）；仅保留【随机搭话】提示词。见 docs/PROGRESS.md。

## 一、需求（用户原话）

> 概率触发搭话后不只针对只一句话，改成针对那一段聊天的 4-6 句（代码限制），
> 并且接话要自然实在插不上话可以不接（提示词 + 现有的收尾工具）

拆开：

1. 保守回复模式的 **15% 概率随机** 叫醒后，不要只盯触发的那一条消息，要给它「那一段聊天」的 **4–6 句**（**代码限制**）。
2. 接话要自然；实在插不上话 **可以不接** —— 用**提示词** + **现有收尾工具**（`qq_mark_read` / `qq_close_conversation`）。
3. 只影响保守模式的 probability 唤醒；其它（@ / 名字 / 拍 / 引用 / 主人 / 历史补醒）和自由回复模式不变。

## 二、现状（代码）

| 位置 | 现在怎么做的 |
|---|---|
| `lib/advanced/reply-modes/conservative.js` `evaluateWakeGate` | 概率分支：`draw = sha1(key\|row.id\|text)/2^32 < c.probability` → `reason='probability'`，`direct=false`。**逐条消息**独立抽样。 |
| `lib/modules/qq.js` drainInbox | `isJudgeWake = gate.reason === 'judge'`（只有 free 有）；probability 走**完整 prompt** 分支（不是判断轮）。 |
| `lib/modules/qq.js` `buildWakeContext(core,key,row,meta)` | 通用唤醒上下文：`contextWindow` 14 / `wakeMessageLimit` 8（未读）/ `wakeRecentLimit` 3（最近）/ `wakeMaxChars` 6000。输出【最近消息】+【未读消息】；`wakeMeta.inlinedIds` 的未读投递后标 done。**不区分唤醒原因**。 |
| `lib/prompt-blocks.js` `buildQQPrompt` | 末尾 `【QQ 消息】\n{text}`（触发那一条）；conservative 的 `promptSections` 只有【安静收尾】。**没有「概率随机搭话」的说明**，也没说可以「不接」。 |
| 现有工具 | `qq_mark_read`（标 done + concludeTurn，本轮不回）；`qq_close_conversation`（记 closure + 冷却 + concludeTurn）。两个保守模式都能用。 |
| 设置 | `conservative.probability = 0.15`；`context.*` 是共享的（contextWindow / wakeMessageLimit / wakeRecentLimit / wakeMaxChars）。 |

**现状的问题**：
- 概率唤醒给多少上下文完全由通用 `context.*` 决定（可能 8 条未读 + 3 条最近，也可能就 1 条），不是固定的「4–6 句」。
- 提示词没有「随机搭话、可接可不接」的说明 → 模型容易对一句孤零零的消息硬接、或者只针对那一句。
- 没有「这一段」的明确窗口，模型不知道自己在看哪一段。

## 三、设计

### 3.1 触发（不改判定）

- `evaluateWakeGate` 的概率判定不变（每条消息 15% 抽样，同一条消息结果稳定）。
- 命中时 gate 结果已有 `reason: 'probability'`（`direct:false`）→ 下游用它区分「概率唤醒」。

### 3.2 「那一段聊天」窗口 = 4–6 句（代码限制）

- 新设置：**`conservative.probabilityContextCount`**（number，默认 **6**，代码 clamp 到 **4–6**；填 1 或 20 也按 4/6 算）。
  - 放在「保守回复模式参数」卡片主区，跟「随机搭话概率」放一起。
- 概率唤醒时单独构造窗口：`buildProbabilitySegment(core, key, currentRow, count)`
  - 取该会话最近的聊天记录（inbox + outbox 按时间排序，**含触发消息本身**，也**含机器人自己说过的话**）最后 N 条。
  - 不足 N 条就有多少给多少。
  - 输出块：`【这段群聊（最近 N 句）】`，每行 `- 说话人：文本`（自己标「我」）。
  - 单条截断（例如 300 字）+ 总字符上限（复用 `wakeMaxChars`）。
- 概率唤醒时 **用这段窗口代替** 通用 `buildWakeContext` 的【未读消息】大块（不叠加，避免又把 8 条未读全塞进去）；`wakeMeta.inlinedIds` 改为「窗口里状态还是 received 的行」→ 投递后标 done，避免被再次触发。
- 代码限制点（写死）：
  - clamp 4..6；
  - 最多 6 条；
  - 总字符上限；
  - 窗口只在 `reason === 'probability'` 时生成。

### 3.3 提示词：能接才接

概率唤醒时在 prompt 里加一段（只在概率唤醒时加）：

```
【随机搭话】你是被 15% 概率随机叫醒的（没人 @ 你）。先看上面这段群聊（最近 N 句）：
- 能自然接上、有话想说 → 就接一句，像群里的人一样自然；
- 插不上话 / 话题已经过去 / 别人聊的跟你没关系 → 不要硬接，直接调用 qq_mark_read 结束本轮；
- 想结束这段对话 → qq_close_conversation。
```

- 实现：`buildQQPrompt` 新增 `wakeReason` 选项 → 传给 `modeModule(...).promptSections(core, conversationKey, { batch, mustReply, wakeReason })`；conservative 在 `wakeReason === 'probability'` 时 push 这段。
- 15% 数字从 `conservative.probability` 算（不是写死文案）。
- 现有【安静收尾】保留。

### 3.4 收尾工具（不改工具本身）

- `qq_mark_read`：插不上话 → 调用 → 当前行标 done、本轮结束、不发送。
- `qq_close_conversation`：结束这段对话（写 closure + 冷却）。
- 只改提示词，让模型知道「概率搭话可以 mark_read 不接」。

### 3.5 消息状态

- 概率唤醒：窗口内其它 `received` 消息 → 标 done（同现在的 `wakeMeta.inlinedIds` 机制）。
- 触发消息 → `awaiting_reply`；模型 `qq_mark_read` → done；不接也不会被重复叫醒。

## 四、改动点（拟）

| 文件 | 改动 |
|---|---|
| `lib/advanced/reply-modes/conservative.js` | `promptSections` 支持 `wakeReason` → 概率文案（含动态概率）；gate 的 probability 结果可带 `probability: true` |
| `lib/modules/qq.js` | 概率唤醒时 `buildProbabilitySegment` 替代通用 wakeContext；传 `wakeReason: gate.reason` 给 `buildQQPrompt`；窗口 received 行标 done |
| `lib/prompt-blocks.js` | `buildQQPrompt` 增加 `wakeReason` 选项并传下去 |
| `lib/settings-schema.js` | 新增 `conservative.probabilityContextCount`（number 4–6 默认 6） |
| `lib/config.js` / `reply-modes/index.js` | 默认值 6 + clamp 4..6 |
| tests | 概率唤醒：窗口 4–6 句、clamp、含自己/不含自己、不足 N 句、提示词有【随机搭话】、非概率唤醒没有；`qq_mark_read` 走通 |
| `docs/PROGRESS.md` | 记录 |

## 五、测试计划

- gate：probability 命中带 reason probability；其它 reason 不受影响。
- 窗口：给 10 条消息 → 只取最后 N 条（N=6 默认）；N 设 1 → 按 4 条；设 99 → 按 6 条；只有 2 条 → 给 2 条。
- 窗口含/不含自己消息（按拍板）。
- prompt：概率唤醒有【随机搭话】+【这段群聊（最近 N 句）】；@ 直呼/历史补醒没有。
- 模型调 `qq_mark_read` → 本轮结束、不发送、inbox done。
- free 模式行为不变。
- 全量 run-all + eval + smoke。

## 六、已确认（用户 2027-01-02）

1. **做成设置**：`conservative.probabilityContextCount`，默认 **6**，4–6 可调（代码 clamp 4–6）。
2. **窗口算自己说的话**：inbox + outbox 按时间排序取最后 N 条（含触发消息本身）。
3. **换成 4–6 句窗口**：概率唤醒只用这段窗口，不再叠【未读消息】大块。
4. **窗口内其它 received 标 done**：模型 `qq_mark_read` 不接后，窗口里其它 received 消息标 done，不再单独触发。
