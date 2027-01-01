# 大肥鱼插件整合包（SurfCore 一体版）

> 🔴 **非商业化声明**：本插件及安装包仅供个人学习、研究与交流使用，禁止任何商业用途（包括但不限于售卖、付费分发、捆绑销售、商业代部署）。插件引用的第三方插件、工具、模型、素材的版权/著作权归各自原作者所有；本包为非官方个人整合，与原作者/公司无隶属或合作关系。如有侵权请联系删除。

基于 SurfCore 架构重构的个人整合版 DeepSeek Harness（DSH）插件包：随 DSH 启停，单进程运行 **QQ、QQ 唱歌、记忆、日记、梗百科、桌宠、语音、B站、绘图** 9 个模块，不再需要独立的 QQ 桥接进程、控制台或桌宠聊天桥。

- 插件标识：`@local/surfcore-unified`
- 作者：Kaaami
- 适配：Windows x64，DSH Desktop `0.3.0-rc.2`（`engines.dsh >= 0.3.0-rc.2`，其他版本可能不兼容）

## 功能概览

- **QQ**：SnowLuma 直连、消息去重、白名单、唤醒/潜水/判断轮、统一出站队列、主动搭话/无聊机制、表情包、图片、语音、拍一拍、合并转发、上线补历史。
- **QQ 唱歌**：网易云无损原版优先（失败走 B站），UVR 人声分离 + RVC 换声，自动变调、自动副歌、成品自检（破音/抖/断拍/末句顶）、只重唱那句。
- **记忆**：记忆卡、每日维护、向量记忆（bge-m3）、记忆复核、每周反思、成长档案、短期情绪、B站见闻卡、相关记忆注入。
- **日记**：定时生成、手动补写、可选 QQ 推送。
- **梗百科**：本地梗库查询（词库来源 dsh-memewiki）。
- **桌宠**：桌宠对话、桌面 overlay、语音、热键 Ctrl+Alt+Z。
- **语音**：本地 TTS（GPT-SoVITS/GSV）+ ASR（SenseVoice，默认 CPU）+ 语音发送/转写。
- **B站**：浏览/搜索/视频信息/字幕/抽帧/debrief；互动（评论/动态/收藏/私信/弹幕）；作息、动态同步、群分享、见闻卡。
- **绘图**：豆包桌面客户端生图（CDP 驱动），返回无水印原图。

设置页 14 个标签：概览 / 模型 / 角色 / QQ / 语音 / 桌宠 / B站 / Token 额度 / 观看历史 / 记忆 / 全部参数 / 诊断 / 日记 / 豆包。

## 默认角色

主包自带一个简单的默认角色模板「大肥鱼」（`char-default`）：蓝色大肥鱼，爱吃、爱睡、爱玩魔方、嘴硬黏人、碎碎念；**不带任何记忆**，只是模板，具体角色卡请用户在「设置 → 角色」里自行修改/完善。白米等完整角色/记忆由可选的「大肥鱼白米数据包」提供（不随本仓库提供）。

## 安装

### 下载

- Release：https://github.com/qq1902828802/feiyu-unified/releases/tag/v0.1.0
- Release 附件：
  - `SurfCore-main-v0.1.0.zip`（主包，约 821 MB）
  - `SurfCore-baimi-data-pack.zip`（白米数据整包，约 15 MB，AES-256 加密）
  - `SurfCore-docs-v0.1.0.zip`（使用说明 / 插件介绍 / 内容清单，约 16 KB）
- 注意：仓库已公开；数据整包为加密文件，含个人角色/记忆/日记等，请勿二次分发或公开密码。

### 安装包内容

安装包分两部分（放在 Release 附件里，不在 git 仓库内）：

- **主包**：`SurfCore-main-v0.1.0.zip`
  （插件 + 默认数据模板 + 当前音色权重 + qq-ai-sing + 配方 + 安装/导入/卸载脚本 + 三份文档）
- **数据整包**（可选）：`SurfCore-baimi-data-pack.zip`（大肥鱼白米数据包）
  （AES-256 加密，导入时输入密码）

### 一键安装

下载 Release 附件后，把主包 zip 解压到任意目录（建议 `%USERPROFILE%\.dsh\surfcore-unified-app`），数据包 zip 放同目录：

1. 右键解压目录里的 `安装.bat` → 以管理员身份运行（检测到当前目录就是解压后的主包，直接安装：探测 DSH profile、装插件、写入默认数据/权重/qq-ai-sing、检测第三方软件路径、自检）
2. 重启 DSH
3. 如需白米的人设/记忆/日记/B站记忆：运行 `导入数据整包.bat`（会要求输入密码，自动找同目录的 `SurfCore-baimi-data-pack.zip`），或在 设置 → 角色 → 导入数据整包
4. 打开 SurfCore 设置页：配置模型（7 个目标）、QQ（SnowLuma 地址/token/白名单/主人 QQ）、语音/唱歌运行时等
5. 设置 → 概览 → 一键检查

安装程序会自动检测 SnowLuma、豆包、语音/唱歌运行时、Python、Ollama、ffmpeg 的路径；找不到时交互安装会提示输入，留空跳过（`-Yes` 无人值守只自动探测）。

手动安装、第三方软件不在默认位置、语音/唱歌运行时配方等详见 Release 的 `SurfCore-docs-v0.1.0.zip` 内的 `使用说明.txt` 与主包内的 `docs/recipes/`。

## 换电脑恢复

新电脑装好 DSH 并配置好模型连接后，把本仓库网址 + 数据整包密码交给 AI，让它按下面步骤做即可：

1. 从 Release 下载 `SurfCore-main-v0.1.0.zip` 和 `SurfCore-baimi-data-pack.zip`，解压主包到程序目录（如 `%USERPROFILE%\.dsh\surfcore-unified-app`），数据包 zip 放同目录；
2. 在解压目录运行 `安装.ps1`（或 `安装.bat`）安装主包：
   `安装.ps1 -ProfileDir <DSH profile> -DataDir <数据目录> -Yes`；
3. 在同一目录运行 `导入数据整包.ps1` 导入数据整包（需要密码）：
   `导入数据整包.ps1 -DataPack <数据包zip> -DataDir <数据目录> -AppDir <程序目录> -Password <密码> -Yes`，
   导入后当前角色切到白米，默认角色大肥鱼保留；
4. 按 `使用说明.txt` 配置模型（7 个目标）、QQ（SnowLuma 地址/token/白名单/主人 QQ）、B站、豆包、语音/唱歌运行时。

仍需手动准备：DSH 模型连接/API key、SnowLuma 安装与 QQ 扫码登录、B站 cookie、豆包桌面客户端、语音/唱歌运行时（GPU/Python/ffmpeg）、Ollama（可选）。

## 仓库结构

```
├─ index.js / client.js / qq-tool-restrict.js   插件入口（Host / Client / 预设工具白名单）
├─ package.json / cordis.patch.yml / icon.svg   bundle 配置与图标
├─ lib/                                          Host 侧模块（9 个模块 + API + 配置 + 存储）
├─ vendor/                                       第三方运行时依赖
├─ locale/                                       en.json / zh.json
├─ docs/                                         插件文档与配方
├─ tests/ / eval/ / scripts/                     测试 52 项、行为评测 55 项、冒烟/导入导出脚本
├─ packaging/                                    默认角色模板、说明文档、配方、overlays、安装/导入/卸载脚本
└─ README.md / LICENSE
```

## 运行与验证

```bash
node tests/run-all.mjs        # 插件测试（52/52）
node eval/run-behavior.mjs    # 行为评测（55/55）
node scripts/smoke-test.mjs   # 本地冒烟
node scripts/real-smoke.mjs --base http://127.0.0.1:<port> --data <dataDir>   # 真实环境冒烟（13/13）
```

## 运行要求

- Windows x64；DSH Desktop（建议 0.3.0-rc.2）
- 文字功能：DSH 已配置可用模型即可；QQ 需要安装并登录 SnowLuma
- 语音/唱歌：需要 NVIDIA GPU + CUDA、ffmpeg，以及按 `docs/recipes/` 安装的 Python 运行时与公共底模；未安装时对应模块为 pending，不影响其他功能
- 向量记忆：可选，需要本机 Ollama + bge-m3
- 绘图/豆包问答：可选，需要本机豆包桌面客户端
- 凭据（QQ accessToken、B站 cookie）只存在本机数据目录，不随仓库分发

## 第三方致谢与来源

以下仅用于标注来源，不代表原作者对本项目的认可或支持；许可证以各项目仓库为准。

- **原版 SurfCore**（旧版 QQ/B站 桥接插件，本项目由旧版迁移/重构而来）— 作者 Mieksido — https://github.com/Mieksido/surfcore （MIT）
  - 配套仓库：https://github.com/Mieksido/surfvoicelocal · https://github.com/Mieksido/surfvoicecloud · https://github.com/Mieksido/surfpet
- **原版梗百科** dsh-memewiki 0.1.20 — 作者 thawline — https://github.com/thawline/dsh-memewiki （社区：https://cnmeme.wiki）
- **桌宠插件** dshpet-dshwe 0.4.2（MIT）— 作者 Fish-under-sea — https://github.com/Fish-under-sea/dshpet-dshwe （基于 dsh-pet，作者 PC2005-cloud）
- **SnowLuma / @snowluma/sdk** — 作者 MotricSeven / SnowLuma — https://github.com/SnowLuma/SnowLuma
- **豆包生图** dsh-doubao-painter — 作者 liangzz1998 — https://github.com/liangzz1998/dsh-doubao-painter
- **语音包仓库** Mieksido/surfvoicelocal — 作者 Mieksido — https://github.com/Mieksido/surfvoicelocal
- **GPT-SoVITS** — RVC-Boss — https://github.com/RVC-Boss/GPT-SoVITS
- **RVC** — RVC-Project — https://github.com/RVC-Project/Retrieval-based-Voice-Conversion-WebUI
- **UVR** v5.6.1 — Anjok07 — https://github.com/Anjok07/ultimatevocalremovergui
- **SenseVoice** — FunAudioLLM — https://github.com/FunAudioLLM/SenseVoice
- **piper** — rhasspy — https://github.com/rhasspy/piper
- **ffmpeg** — https://ffmpeg.org
- **Ollama** — https://github.com/ollama/ollama
- **bge-m3** — BAAI — https://huggingface.co/BAAI/bge-m3
- **DeepSeek Harness（DSH）** — DeepSeek — https://github.com/deepseek-ai/deepseek-harness
- **豆包桌面客户端** — 字节跳动（不随包分发）
- **bili-tools / web-search-mcp** — 来源旧 surfcore 内置工具包 / 迁移（原作者未标注）

## 安全与隐私

- 本仓库不含任何真实账号凭据、角色记忆、数据整包或自定义音色权重。
- 凭据（`secrets.json`、`bili/credentials.json`）只保存在本机数据目录，不随仓库分发。
- 自定义音色权重与训练素材因涉及角色/声音版权，不随仓库公开。

## 打包发布流程

新版打包发布流程见 [docs/RELEASE.md](docs/RELEASE.md)：一条命令生成 `SurfCore-main-v<版本>.zip`、`SurfCore-baimi-data-pack.zip`、`SurfCore-docs-v<版本>.zip` 和 `release-manifest.json`，再用 `scripts/publish-release.mjs` 上传 GitHub Release。

## 交接

双击仓库根目录的 `交接.bat`（或运行 `node scripts/handoff.mjs`）会生成一份交接文档到 `桌面\surfcore-handoff\`：包含仓库/提交状态、DSH 模块健康、当前角色与数据概况、最近完成、待办、脱敏后的关键配置和常用命令。只生成文档，不改代码、不提交、不发布。

在 DSH 左侧会话列表的「...」菜单 / 右键菜单里选 **「交接对话」**，会为那个会话生成交接文档（含会话 ID、标题、最近用户消息/助手回复/工具调用 + 仓库/数据状态），同样只生成文档、不继续任务。

## License

[MIT](LICENSE) — 保留原 SurfCore 版权声明（Copyright (c) 2026 Derpyu520 and qq-bridge / QSH contributors）及 Kaaami 的修改版权。
