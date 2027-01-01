# 稳定性改进计划（2027-01-01）

> 状态：**待实施**（计划已写，等确认后按 P0 → P1 → P2 落地）
> 目标：把最近暴露的问题从“用户发现、手动救”变成“发版前拦住、运行中自愈、出事能查”。
> 原则：不重写架构、不引入大依赖；先补检查与观测，再补自动恢复；每个修过的 bug 补一条回归检查。

## 一、最近暴露的问题（事实依据）

| # | 问题 | 根因类型 | 为什么漏掉 |
|---|---|---|---|
| 1 | 删掉 `src/identity-guard.js`，`vendor/bili-tools/lib/outbound-guard.mjs` 的 import 断裂 | 引用完整性 | 删除时只搜了 `lib/`；测试没覆盖 vendor 导入链 |
| 2 | 打包脚本拷贝白名单漏 `src/`，v0.1.1 主包 B站互动会 import 失败 | 构建白名单 | 手写目录清单；打包后没解压跑一遍 |
| 3 | v0.1.0 主包 `state.db` 带本机 644 条聊天/581 条出站/712 条事件和含 QQ 号的 kv | 发布数据泄漏 | 脱敏只扫 git 文件，没扫打包产物/数据库内容；模板直接取真实数据目录 |
| 4 | `real-smoke`、`lib/api.js`、`verify-live-ui`、`restart-dsh.ps1` 写死旧路径/旧标签 | 配置多源 | 同一个值在多处写死，没有契约测试 |
| 5 | voxd 连 GSV 9880 被拒 → `qq_send_voice` 503，语音失效 | 外部服务运行态 | 无健康看门狗/自动重启；voxd 输出被 `stdio: ignore` 丢弃，根因查不清 |
| 6 | 重载 voice 模块时 `stop.bat` 杀掉 GSV，`run.bat` 检测端口有竞态，voxd 没起来（模块 pending 需手动 start） | 生命周期/竞态 | 没有“停干净再起”的等待与重试；stop 会杀外部 GSV |
| 7 | 豆包闲聊重启后第一轮走全量 | 预期行为被误判 | 状态/诊断不可见，只能翻会话日志 |
| 8 | `dsh-handoff-session` 预设继承 bug（直接改 node_modules 补丁，更新会覆盖） | 第三方补丁管理 | 没有补丁清单与升级后校验 |
| 9 | 自研交接功能加了又删 | 变更范围 | 需求未冻结、一次做太多 |

## 二、成熟软件的做法（对应到本项目）

1. **失败隔离**：核心链路（QQ 收发）依赖最少；语音/画画/B站等花活坏了不影响聊天。
2. **失败可观测**：持久日志 + 健康检查 + 明确错误原因；能回答“什么时候、哪个服务、什么错”。
3. **失败可自愈**：探测到外部服务异常自动重启/重试，并记录重启次数与原因。
4. **配置单一事实来源**：路径/端口/版本只定义一次，其它地方读取；用测试锁死。
5. **构建可复现、产物可验证**：打包从确定的文件集合构建；产物解压后跑校验与敏感串扫描。
6. **测试分层**：单元（已有 53）→ 契约（配置/路径/import）→ 集成（假服务/生命周期）→ 产物（解压验包）。
7. **小步变更 + 发布冻结**：一次只改一件事；发版前冻结代码、走 checklist；每事故补回归检查。

## 三、现状差距（具体到文件）

- 引用检查：无 import 图检查；`scripts/build-portable-package.mjs:194` 手写 `['lib','vendor','locale','docs','tests','eval','scripts']`；脱敏只扫 `git ls-files`，未跟踪文件（如工作区里的 `src/identity-guard.js`）不扫；构建直接拷工作树，未提交改动可能进包。
- 路径解析：`lib/modules/voice.js` 已按 `voice.runtimeDir` 解析；`scripts/real-smoke.mjs`、`lib/api.js` 已改为读配置；`verify-live-ui.mjs` 标签列表已更新；仍需统一入口与契约测试防回归。
- 语音生命周期：`voice:probe` 每 30s 只刷新 `health`，**不会**自动重启 voxd；`startEngine` 仅在 `init` 时按 `autoStart` 调一次；`stopEngine` 调 `stop.bat` 会连 9880 的 GSV 一起杀；`run.bat` 检测 8765 已监听就直接退出（旧进程还没退完时会产生竞态）。
- 日志：`lib/log-buffer.js` 只有内存 500 行；voxd/GSV 的 stdout/stderr 未落盘（voxd 由 `spawn(..., stdio: 'ignore')` 拉起）。
- 发布：build 记录 build 时的 HEAD 作为 manifest.commit，要二次 build 才能绑定 release commit；无自动解压验包；README 版本链接/大小手工改；发布后核验靠手动/临时脚本。
- 测试：53 单测 + eval 55 + smoke + real-smoke；缺 import 图、打包产物、配置路径契约、外部服务失败/恢复、发布脱敏扫描的测试。

## 四、分阶段计划

### P0（先做，约 0.5–1 天，低风险高收益）

- **P0-1 `tests/test-imports.mjs`**：扫描仓库内所有 `.js/.mjs` 的相对 `import/export from/require/import()`，解析目标文件是否存在（含 `vendor/`、`scripts/`、`tests/`、`eval/`、`packaging/`、`src/`）；把结果纳入 `run-all.mjs`。
  - 验收：删任意被引用文件时测试失败；当前工作区通过。
  - 依赖决策：是否把工作区里恢复的 `src/identity-guard.js` 与 `package.json` 的 `"src"` 纳入仓库（见“待确认”）。
- **P0-2 构建改为确定性清单**：`build-portable-package.mjs` 的 plugin 文件集合改为从 `git ls-files`（或 `package.json files` + 显式清单）生成，不再手写目录白名单；默认要求工作树干净（`--allow-dirty` 才放行）；构建前打印将纳入的文件数。
  - 验收：主包 `plugin/` 内文件与清单一致；`src/` 不再漏。
- **P0-3 产物级脱敏检查**：build 完成后自动解压主包到临时目录，跑 `verify-package.mjs` + 扫描全包文本/文件名/`state.db` 全表敏感串（复用现有 `forbiddenRe`），命中即中止；`--skip-sanitize-check` 时也保留 state.db 清空逻辑。
  - 验收：主包 `主包数据模板/state.db` 6 张表 0 行、敏感串 0 命中；产物内无 `MSIK`/真实 QQ/群号/昵称。
- **P0-4 路径单一来源**：新增 `lib/paths-config.js`（或放 `lib/paths.js`）提供 `voiceRuntimeDir(core)` 等解析函数；`real-smoke`、`api.js`、`voice.js` 统一调用；新增 `tests/test-config-paths.mjs` 断言 `runtime/voice-local` 只作为回退默认值出现在解析函数里。
  - 验收：把 `voice.runtimeDir` 改成绝对路径/相对路径/空，三处解析结果一致。
- **P0-5 一条命令发布自检 `scripts/release-check.mjs`**：串起 build（可跳过测试）→ 解压验包 → 脱敏扫描 → manifest sha256 校验 → 打印 checklist；发布后核验（assets/tag/README）也收进同一脚本或 `publish-release.mjs --verify`。
  - 验收：一条命令输出“可发布/不可发布”及原因。

### P1（1–2 周，稳定性核心）

- **P1-1 语音看门狗与生命周期修复**
  - `voice:probe` 连续 3 次（约 90s）health 失败且 `autoStart`/owned 时自动 `startEngine()`；重启记录原因/次数并写日志；退避（避免每 30s 狂重启）。
  - 修 reload 竞态：`stopEngine` 后等待 8765/9880 端口释放或子进程退出（带超时，如 10s）；`run.bat` 检测端口逻辑改为“进程存在且健康”而非仅端口；或 `startEngine` 失败时自动重试一次。
  - `stopEngine` 不再默认杀外部 GSV（只杀本插件启动的 voxd 树；GSV 由 `run.bat` 按需启动/复用）；如需全停提供显式“全部停止”。
  - `qq_send_voice` 遇到 voxd 503/连接被拒时：记录根因，触发一次 voxd 重启后重试（限一次），仍失败则文字兜底（现有兜底保留）。
  - 验收：杀掉 voxd 后 ≤ 2 分钟自动恢复（体检/real-smoke 恢复）；杀掉 GSV 后自动拉起；重载 voice 模块一次成功、不再 pending。
- **P1-2 持久日志与可观测性**
  - `lib/log-buffer.js` 同时写 `dataDir/logs/plugin-YYYYMMDD.log`（5MB × 5 轮转），`getLogs` 合并内存 + 文件尾部；诊断页/API 暴露“最近错误”与日志路径。
  - voxd / GSV / ASR 输出落盘：`voice-runtime/logs/voxd.out.log`、`logs/gsv/api.out.log|api.err.log`、`logs/asr-server.*`（ASR 已有），启动时轮转，避免 `stdio: ignore`。
  - 验收：语音失败后能在日志里看到 voxd/GSV 的原始错误；体检返回“最近错误”摘要。
- **P1-3 集成/契约测试**
  - 假 HTTP 服务测 voice 看门狗（voxd 挂→自动重启、503→重试一次）、`stopEngine` 不杀外部 GSV、reload 等待逻辑。
  - 打包产物测试：用临时 fixture（小数据目录）跑 build `--skip-tests --skip-data-pack`，解压校验 state.db 为空/无敏感串/文件齐全。
  - 配置契约：`voice.runtimeDir` 三种形态；`verify-live-ui` 标签与 `client.js` 标签常量一致（抽公共常量或断言）。
  - 验收：`run-all.mjs` 新增测试全绿；故意删 `src/identity-guard.js` 时 import 测试与产物测试都能拦住。

### P2（按需，长期）

- **P2-1 本地 CI / `npm run verify`**：`tests/run-all + eval + smoke + release-check --skip-data-pack` 一键跑；可选 GitHub Actions Windows runner（离线测试为主）。
- **P2-2 第三方补丁管理**：记录对 `dsh-handoff-session`（node_modules 内 index.js 约 1555 行预设继承补丁）等本地修改；升级后检查补丁是否还在，不在则提示/自动重放；profile 依赖清单与 lock 校验脚本。
- **P2-3 数据安全**：每日 `VACUUM INTO` 备份 `state.db`（保留 N 天）；数据包导入/恢复回归测试；清理脚本定期执行。
- **P2-4 变更管理**：功能开关化、小步提交、发布冻结；每个 bug 修完补一条测试/检查并写进 `docs/PROGRESS.md`。

## 五、验收标准（整体）

- `node tests/run-all.mjs` 含新增检查全绿（当前 53 → 目标 58+）。
- `node scripts/release-check.mjs` 通过：主包解压后 `state.db` 6 表 0 行、敏感串 0、manifest 文件齐全且 sha256 一致。
- 语音故障演练：杀 voxd → ≤2 分钟自动恢复；杀 GSV → 自动拉起；voice 模块重载一次成功。
- 日志：`dataDir/logs/` 有持久日志且包含语音服务错误原文；诊断页可看到最近错误。
- `real-smoke` 13/13、体检 36/36、`verify-live-ui` 正常。

## 六、待确认（实施前需要拍板）

1. 工作区未提交的 `src/identity-guard.js` + `package.json`（`files` 加 `"src"`）是否纳入仓库？不纳入的话 P0-1 的 import 测试在干净 clone 上会失败（vendor/bili-tools 仍 import 它）。
2. 构建脚本是否默认要求工作树干净（`--allow-dirty` 才放行）？这会改变“边改边打包”的习惯，但能防止未提交/未跟踪文件混进发布包。
3. 语音看门狗默认参数：连续失败 3 次（约 90s）重启、重启退避 1 分钟、最多连续重启 3 次后暂停并报错——是否接受？
4. `stopEngine` 不再杀外部 GSV 是否可接受（停止语音时 GSV 继续驻留占显存约 1.5GB）？

## 七、暂不做

- 不重写整体架构、不引入新的大依赖/构建工具。
- 不改 `strict` 音色策略（定稿音色不降级到 Piper 是有意设计）。
- 不动 `runtime/voice-local` 训练环境（9.2GB）。
- 不追查/回补 v0.1.0 历史泄露（用户已决定由使用者自行处理）。
