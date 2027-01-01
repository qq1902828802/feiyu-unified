# 唱歌后续计划：自检三处 / 自动副歌 / 重唱那句 / 提交整理（2026-12-31）

> 状态：**计划，代码未动**。承接《教大肥鱼唱歌》视频（BV1YYS7z7E91）前半段和 2026-12-31 已落地的部分
> （`--segment` 切段、qq_sing 接 segment、提示词「唱法」4 条、赤伶两版实测）。

## 0. 已落地 vs 待做

| 项 | 状态 |
|---|---|
| `process(segment_start, segment_end)` + `jobs.py --segment`（按歌词时间切副歌） | ✅ 已写（qq-ai-sing 工作区未提交） |
| qq_sing 工具 `segment` 参数（校验 + 传 `--segment`） | ✅ 已写 |
| 提示词「唱法」4 条（挑熟歌/看歌词时间/chorus+segment/transpose auto/坏句重唱） | ✅ 已写（`c8fe1e9`） |
| **自检三处（破音/抖/断拍/末句顶）+ 交付前 hold** | ❌ 待做 |
| **自动按歌词选副歌窗口**（chorus 不传 segment 时自动挑） | ❌ 待做 |
| **只重唱那句**（自检给出句时间 → segment 重跑） | ❌ 待做（主要是自检输出 + 提示词） |
| **qq-ai-sing 提交整理**（原版判定 + segment 一起 commit） | ❌ 待做 |

> 注意：我们是**原唱人声 → RVC 换声**，不是重新唱。所以视频里的「多字/漏字」不会出现；
> 自检重点放在换声后真正会出的瑕疵：**破音（高音崩成噪声）、抖（f0 不稳）、断拍（静音/气口断）、末句顶**。

## 1. 自检报告 + 交付前 hold（先做）

**新文件** `hq_cover/selfcheck.py`（纯函数，输入：`vocals.wav`(RVC 换声后)、`mix/cover.wav`、`source.lyrics`、`quality`；输出 `{passed, issues:[{line, time, kind, detail}], metrics}`）。

检查项（按句，用歌词时间戳切句）：

| 项 | 做法 | 判据（初版，可调） |
|---|---|---|
| 破音 | 每句 f0（复用 `pitch_fit.measure_f0` 的短时自相关）看 voiced 比例 & 噪声化 | 句中 voiced 比例 < 60%，或 f0 跳变 > 12 半音/帧 → `break` |
| 抖 | 句内 f0 逐帧抖动（相邻帧差分的标准差） | 中位抖动的 2 倍以上 → `wobble` |
| 断拍 | 句内 vocal 能量 RMS 低于句中位 20% 持续 > 0.8s | → `gap`（气口被切断/静音） |
| 末句顶 | 最后一句的 p98 f0 与 RMS 对比全曲 | p98 > 650Hz 或 RMS > 全曲中位 + 3dB → `push` |
| 削波/非有限 | 复用 `mixing.py` 已有检查 | 已有，不动 |

**写入** `quality.json`：`selfcheck: { passed, issues, metrics }`。
**模式**：先 `report-only`（只写报告、不拦，跑几天看误报），阈值稳定后开 `hold`：
`selfcheck.passed === false` → 抛 `DeliveryHeld`（已有 status 文案「成品交付检查未通过，已保留母带」），
不自动发；job 里记 `failure_type: DeliveryHeld`。
**配置**（`advanced.socialV2.sing.selfCheck`）：`enabled`（默认 true）、`mode: 'report'|'hold'`（默认 `report`）、各项阈值。
**测试**：`tests`（pipeline 侧 unittest）造 3 段合成音：正常句、高音崩坏句（加噪声）、句中断静音 → 断言 issues 命中/不命中；`quality.json` 写入断言。

## 2. 自动按歌词选副歌（chorus 不传 segment 时）

**`hq_cover/chorus.py`** 新增 `pick_chorus_by_lyrics(source, duration, seconds=40)`，`pipeline.py` chorus 分支：
`segment_start` 没传时 → 先 `pick_chorus_by_lyrics`，没有歌词/选不出 → 回退现有 `first_section_end`。

算法（简单可解释）：
1. 歌词行（过滤作词/作曲/制作等职员行）按时间排序；行尾 = min(下一行时间, 行首 + 8s)。
2. 候选窗口：每行行首为起点（前 0.4s），向后攒到 ~`seconds`（容差 28–48s），终点落在行尾。
3. 打分 = 行密度（句数） + 重复行加分（副歌常重复） − 窗口内长间隔（>8s，间奏）惩罚 + **能量分**（窗口 RMS，读一遍源 wav 按 1s 块算，复用 `pick_chorus_window` 的算法）。
4. 取最高分窗口；找不到合适窗口 → 返回 None（回退 `first_section_end`）。
- 实测预期：赤伶（李玉刚版）→ 89–131（「台下人走过…谁是客 + 啊……」），而不是现在的 0–89（主歌）。
- 测试：用赤伶歌词 fixture（时间戳）断言窗口落在 85–135；无歌词 → None；加一个短歌词/纯间奏的边界用例。

## 3. 只重唱那句/段

- 自检 issues 带 `line`（第几句）和 `time: [start, end]`（该句在**原曲时间轴**的起止，换算回 segment 口径）。
- 提示词/工具：`qq_sing_status` 或 job 结果里带 `selfcheck.issues[].time`；模型看到某句 `break/wobble` → 用 `qq_sing({song, mode:'chorus', segment:'起-止'})` 只重唱那一句（10–20 秒，很快），不要整首重来。
- 可选（二期）：`--retry-of <job>` 复用原 source/UVR 中间产物，只重跑 RVC+mix 该段 → 更快；先不做。
- 测试：自检输出里 time 字段正确；提示词断言「只重唱那句」。

## 4. qq-ai-sing 提交整理

- `git diff` 复核（`song_resolver.py` 原版判定 + `source.py` 回退 + `chorus.py`/`pipeline.py`/`jobs.py` segment + 测试改动）；
- 跑全量单测（342 项，除 pre-existing `test_repo_health`）；
- 分 2 个提交：`feat(pipeline): original-only NetEase selection with Bilibili fallback` / `feat(pipeline): lyric-timed chorus segment`；
- 更新 `docs/PROGRESS.md` 的提交记录。

## 5. 顺序 / 风险

1. **自检报告（report-only）** → 跑几天看误报 → 开 hold（低风险，先报告）
2. **自动按歌词选副歌**（纯函数，容易测）
3. **只重唱那句**（依赖自检输出）
4. **qq-ai-sing 提交**（最后做，整理）

风险：
- 自检阈值容易误报（气声/假声/颤音被当破音/抖）→ 先 report-only，用赤伶/圣诞结/大鱼 几首真数据调阈值；
- 自动副歌靠歌词重复/能量猜，可能挑错段 → 保留 `--segment` 手动兜底，模型觉得不对可以指定；
- hold 误拦会让人等 → 默认 `report`，稳定后再切 `hold`。
