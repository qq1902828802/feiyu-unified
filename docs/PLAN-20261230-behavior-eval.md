# SurfCore 一体版 · 完整行为评测集计划（2026-12-30）

## 目标
- 用一套固定、可重复、零模型调用的用例，检查 SurfCore 的关键行为和跨模块契约；
- 每次改提示词、记忆、B站、成长、定时任务后跑一遍，防止“修一个坏一个”；
- 当前已有 `tests/test-behavior-eval.mjs` 的 14 条基础用例，本计划把它扩展成约 45～50 条的完整集。

## 边界
- **自动评测不调用真实模型**：只检查提示词、检索、数据格式、路径、配置、预设、状态、定时逻辑；
- 不检查“说话好不好听/像不像人”这类主观质量（另设人工/在线评测）；
- 不依赖用户真实数据目录：全部用临时目录 + 假 core + 假配置；
- 不联网、不启动 SnowLuma/DSH/B站/embedding 服务；
- 每次测试独立清理临时目录，避免污染。

## 一、评测集结构

建议目录：

- `tests/eval-behavior-cases.mjs`：用例定义（id、分类、说明、检查函数）；
- `tests/test-behavior-eval.mjs`：运行器，逐条执行，输出通过/失败；
- `scripts/smoke-test.mjs`：已有端到端冒烟（单独保留）；
- 可选 `docs/EVAL-live.md`：真实环境人工评测清单。

用例对象：

```js
{
  id: 'prompt_related_memory',
  category: 'prompt',
  description: '全量提示词包含【相关记忆】',
  async check() { ... }
}
```

运行器输出：

```
PASS prompt_related_memory
...
behavior eval: 48/48 passed
```

## 二、用例分类与详细清单（目标 48 条）

### A. 提示词组装（15 条）
1. `prompt_persona`：全量提示词包含角色人设
2. `prompt_memory`：包含长期记忆
3. `prompt_highlights`：包含精选块
4. `prompt_alignment`：包含身份对齐
5. `prompt_related`：包含 `【相关记忆】`
6. `prompt_growth`：包含 `【成长档案】`
7. `prompt_mood`：包含 `【当前心情】`
8. `prompt_image_rule`：包含 `【看图】`
9. `prompt_memory_rule`：包含 `【轻量记忆】`
10. `prompt_voice_rule`：包含 `【语音】`
11. `prompt_search_rule`：包含 `【查资料】`
12. `prompt_paint_rule`：包含 `【画画】`
13. `prompt_doubao_rule`：包含 `【豆包问答】`
14. `prompt_incremental_no_persona`：增量不重复角色人设
15. `prompt_incremental_dynamic`：增量仍带相关记忆/成长/心情
16. `prompt_maxchars`：预算截断时保留当前消息

### B. 注入指纹与增量刷新（5 条）
17. `fingerprint_ignores_memory`：静态指纹不随记忆块变化
18. `fingerprint_memory_separate`：记忆指纹单独变化
19. `fingerprint_pet_ignores_memory`：桌宠静态指纹不随记忆变化
20. `static_incremental_refresh`：增量只补记忆更新，并带成长/心情
21. `static_incremental_no_persona`：增量静态块不重复人设

### C. 路径 / 配置 / 预设（6 条）
22. `paths_character_bili`：角色 B站记忆路径正确
23. `paths_character_memory`：角色记忆卡路径正确
24. `paths_bili_fallback`：角色 B站记忆缺失时回退旧根目录
25. `config_memory_fields`：维护/反思/成长/心情字段存在
26. `config_vector_removed`：已移除的向量维护间隔字段不存在
27. `preset_bili_tool`：B站预设放行 `bili_growth_note` 且有兜底预设

### D. 记忆复核 / 反思 / 成长（8 条）
28. `review_prompt_growth`：复核 prompt 同时要求 reflection/lesson/growth
29. `review_reflection_kind`：反思记录保留 `kind='reflection'`
30. `review_reflection_evidence`：反思记录保留 `evidence`
31. `review_low_confidence`：低置信反思跳过
32. `review_lesson_scene`：经验记录保留 `scene`
33. `growth_valid_evidence`：成长 op 证据有效才应用
34. `growth_invalid_evidence`：成长 op 证据无效跳过
35. `growth_cap_two`：每次最多应用 2 条成长

### E. 情绪 / B站见闻卡（5 条）
36. `mood_prompt`：写入情绪后注入当前心情
37. `mood_expired`：过期情绪不再注入
38. `mood_reset`：重置后不再注入
39. `bili_growth_add`：见闻卡写入、上下文包含、去重
40. `bili_growth_reset`：见闻卡可重置

### F. 记忆检索 / 平台隔离（4 条）
41. `retrieve_qq`：QQ 能检索到匹配记忆
42. `retrieve_bili_isolation`：B站检索不混入 QQ 私聊
43. `retrieve_shared_bili_growth`：QQ 能检索公开 B站见闻卡
44. `retrieve_pet_scope`：桌宠检索范围合理（不混 B站私密）

### G. 定时 / 后台任务（5 条）
45. `diary_due_after`：日记过了设定时间且当天未生成 → 到期
46. `diary_not_before`：未到时间 → 不触发
47. `diary_not_twice`：当天已生成 → 不重复
48. `background_status`：调度器暴露 owner/interval/runs/lastError
49. `memory_bili_ingest`：角色 B站记忆能导入主记忆卡

### H. 配置/工具契约（补充 2 条，可按需合并）
50. `preset_no_unknown_tool`：预设白名单里的工具名都存在于工具定义
51. `config_unknown_field`：settings schema 字段在代码中有引用（或明确标注保留）

## 三、实现方式

### 1. 假 core / 临时目录
- 提示词类：用 `mockCore`（人设/记忆/成长/心情/检索返回固定文本）检查 `buildQQPrompt`；
- 记忆/成长/情绪/B站见闻：用临时目录 + `createMemoryExtras` 或 `createUnifiedCore + createMemoryModule`；
- 路径/配置：直接调用 `lib/paths.js`、`lib/settings-schema.js`；
- 定时：直接调 `diaryScheduleDue`、`createBackgroundScheduler`；
- 预设：读取 `cordis.patch.yml` 字符串断言。

### 2. 运行器
- `tests/test-behavior-eval.mjs`：
  - import `cases`；
  - 逐条 `await check()`；
  - 捕获异常，打印 `FAIL id: message`；
  - 全部通过打印 `behavior eval: N/N passed`；
  - 任一失败 `process.exit(1)`。
- 继续被 `tests/run-all.mjs` 自动发现（命名 `test-*.mjs`）。

### 3. 稳定性
- 不用真实时间等待（除必要的短 timer 用假数据/状态直接断言）；
- 不依赖用户配置/真实数据；
- 临时目录用完 `rmSync(..., { recursive: true, force: true })`，失败重试；
- 每个用例独立，不共享可变全局状态。

## 四、可选：真实环境人工评测（不进自动测试）
另做 `docs/EVAL-live.md`，列 10～15 个真实场景，人工看：
- 私聊记事后隔天问是否记得；
- 群聊不泄露私聊；
- B站看视频后写见闻卡、第二天问能否引用；
- 成长档案是否在重复证据后才变化；
- 主动搭话是否重复、是否太频繁；
- 语音/表情/模型同步/日记推送是否正常。

## 五、实施顺序
1. 把现有 14 条迁移到 `eval-behavior-cases.mjs`；
2. 补 A/B/C 组（提示词、注入、路径配置）；
3. 补 D/E/F 组（记忆/成长/情绪/B站/检索）；
4. 补 G/H 组（定时、后台状态、契约）；
5. 跑全量 + 修失败；
6. 最后再加 `docs/EVAL-live.md`（人工清单，可选）。

## 六、验收
- 用例总数约 48～51，全部通过；
- `node tests/run-all.mjs` 仍通过；
- 不依赖网络/真实模型/用户数据；
- 新增用例能实际抓住：记忆注入、平台隔离、成长证据、B站路径、预设权限、定时触发等回归。

## 七、风险
- 用例过多导致维护成本：保持每个用例短小、断言单一；
- 断言过死导致正常文案调整失败：优先断言结构/关键词，不锁整段文案；
- 测试慢：记忆 core 启动类用例控制在少量（复用或合并）；
- 不把“主观好不好”写进自动测试，避免误判。

---

## 八、隔离方案（推荐，已确认方向）

### 8.1 结论
- **不把行为评测做成插件运行时模块**；
- **不在设置页单独加标签**；
- 行为评测作为仓库里的独立开发目录 `eval/`，通过命令运行，不进入插件启动链路。

### 8.2 目录结构

```
eval/
  behavior-cases.mjs     # 约 48～51 条用例定义
  run-behavior.mjs       # 命令行运行器
docs/
  PLAN-20261230-behavior-eval.md
tests/
  test-behavior-eval.mjs # 薄封装：调用 eval 用例，让 npm test 也能跑
  test-eval-isolation.mjs# 隔离契约测试
```

### 8.3 运行方式
- `npm run eval`：直接跑 `eval/run-behavior.mjs`；
- `npm test`：现有 `tests/run-all.mjs` 仍会自动跑 `tests/test-behavior-eval.mjs`；
- 两种入口共用 `eval/behavior-cases.mjs`，用例只维护一份。

### 8.4 隔离规则
1. `eval/` 不被 `index.js`、`client.js`、`lib/**` 任何运行时文件 import/require；
2. `package.json` 的 `files` 不包含 `eval/`、`tests/`、`scripts/`（发布包不带）；
3. `eval/` 只用临时目录 + 假 core/假配置，不读写用户真实数据目录，不联网、不调模型；
4. `eval/` 失败只影响 `npm run eval` / `npm test`，不影响插件启动；
5. 不新增设置页标签、不新增运行时模块状态、不新增 API 路由。

### 8.5 隔离契约测试
新增 `tests/test-eval-isolation.mjs`：
- 扫描 `index.js`、`client.js`、`lib/**/*.js`，断言没有 import/require `eval/` 或 `tests/`；
- 读 `package.json`，断言 `files` 不包含 `eval/`、`tests/`、`scripts/`；
- 断言 `eval/behavior-cases.mjs` 存在，且不包含网络/真实模型调用（静态检查）；
- 断言设置页 `client.js` 没有新增“行为评测”标签/入口。

### 8.6 迁移步骤
1. 新建 `eval/`，把现有 14 条基础用例迁入 `eval/behavior-cases.mjs`；
2. 新建 `eval/run-behavior.mjs`；
3. `tests/test-behavior-eval.mjs` 改成薄封装（import eval 用例并运行）；
4. `package.json` 加 `eval` 脚本，确认 `files` 不含 `eval/`；
5. 新增 `tests/test-eval-isolation.mjs`；
6. 扩展用例到约 48～51 条；
7. 跑 `npm test`、`npm run eval`、`npm run smoke`。

### 8.7 验收
- `npm run eval` 通过；
- `npm test` 通过；
- 隔离契约测试通过；
- 插件启动/设置页无新增评测标签、无运行时加载 `eval/`；
- `package.json` 的 `files` 不包含 `eval/`、`tests/`、`scripts/`。

### 8.8 风险与取舍
- 如果未来真的想在设置页看评测结果，只做“诊断页只读小卡片”，不单独开标签；
- 评测集只测契约和结构，不测主观说话质量；
- 如果测试变慢，记忆 core 类用例复用临时 core，避免每个用例启动一次。

---

## 九、评测报告与可读性计划（补充）

### 9.1 报告生成
- `npm run eval` 运行结束后生成两份报告：
  - `eval/reports/behavior-YYYYMMDD-HHmmss.md`：本次完整报告；
  - `eval/reports/latest.md`：始终指向最近一次报告（便于查看）；
  - 可选 `eval/reports/latest.json`：机器可读结果。
- 报告内容：
  - 运行时间、耗时、Node 版本、git 提交号（能取到就写）；
  - 总数、通过数、失败数；
  - 按分类（提示词/注入/路径/记忆/成长/B站/检索/定时/契约）列出每条结果；
  - 失败项显示：用例 id、中文说明、期望、实际错误/断言信息；
  - 最终结论：全部通过 / 有失败，失败时退出码非 0。
- `eval/reports/` 只由评测脚本写入，**不参与插件运行时**；建议加入 `.gitignore`，避免每次运行产生脏文件。

### 9.2 注释与可读性
- 用例对象必须带中文 `description`（说明测什么）和 `why`（为什么重要）；
- 每个用例检查函数前写简短注释，说明“期望什么、怎么判断”；
- 运行器输出中文进度：
  - `通过 [提示词] 全量提示词包含相关记忆`
  - `失败 [记忆] 成长证据无效时跳过：期望 applied=0，实际 1`
- 报告同样用中文，不要求读代码也能看懂“哪项坏了、为什么重要”。

### 9.3 不影响主功能
- 评测脚本不 import 进 `index.js` / `client.js` / `lib/**`；
- 不修改 `config.json`、`state.db`、记忆卡、B站记忆、人格卡；
- 不启动/重启插件、不调用真实 DSH/SnowLuma/B站/embedding；
- 只用临时目录，结束后清理；
- 报告只写到 `eval/reports/`，不写入插件数据目录；
- `package.json` 的 `files` 不包含 `eval/`、`tests/`、`scripts/`。

### 9.4 验收
- `npm run eval` 生成 Markdown 报告和 `latest.md`；
- 报告能看清每条用例、分类汇总、失败原因；
- `npm test` 仍通过，插件运行无变化；
- 隔离契约测试确认运行时没有引用 `eval/`。
