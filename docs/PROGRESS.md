# 实施进度

## 已完成

### 阶段 0：盘点

- 盘点了旧 SurfCore 本体及 `dshpet-dshwe`、`dsh-mood`、`dsh-memewiki`、`dsh-doubao-painter` 的入口、数据与设置。
- 只读迁移预检已跑过真实旧数据：19 个路径存在，约 5531 个文件、2.29GB（包含语音包和角色存档）。
- 旧插件及旧数据未修改。

### 阶段 1：插件骨架

- 新包 `@local/surfcore-unified`，显示名“SurfCore 一体版”，独立目录 `C:\Users\User\surfcore-unified`。
- 一个 Host 主入口、一个 Client 设置页入口、一个 bundle patch。
- 统一 SQLite 状态库：消息、出站、会话、KV、用量和事件。
- 模块接口与注册表；模块状态显示为 `ready` / `pending` / `disabled` / `error`。
- 设置页标签：概览、QQ、人物与记忆、日记、梗百科、桌宠、语音、B站、绘图、扩展/诊断。
- 已安装到 DSH 并通过实际设置页验证。

### 阶段 2：QQ 核心（进行中）

- 直连 SnowLuma 适配器（独立 vendor 的 SDK 副本，不依赖旧插件）。
- DSH `sessionController` 适配器（会话创建/投递/事件）。
- 入站消息去重、白名单/黑名单准入、会话映射持久化。
- 原生 QQ 工具 `qq_send_message`、`qq_reply_and_finish`。
- 统一出站队列、发送确认、失败重试、文本兜底防重复发送。
- 用模拟适配器验证完整 QQ 消息闭环。
- 当前 QQ 模块在真实 DSH 中保持 `disabled`，不会连接旧 SnowLuma 账号。

### 阶段 3：人物、日记、梗百科（只读加载已接入）

- `memory` 模块读取新数据目录下的 `characters/index.json`、`characters/current.json`、当前角色 `persona.md` 和 `memory/memory-card.json`，报告角色数、记忆条数和人格文本。
- `diary` 模块只读取新数据目录下的 `diary/diary.json`，规范化时只保留 `date/text/ts`，丢弃旧 `mood_diary` 的 peak/low/drivers 等情绪字段；不再有六维状态机和语气注入。
- `knowledge` 模块读取新数据目录下的 `knowledge/memes.db`，支持精确标题、别名和模糊查询；如果旧 `search_meme_wiki` 工具仍在，则不注册重名工具，切换后再注册原生工具。
- 新模块已通过单元测试，并已在运行的 DSH 插件中重载确认（当前新数据目录未导入数据，所以显示待迁入）。
- 迁移预检已修正：现在包含当前角色的真实 `memory` 目录（约 17.9MB），并避免复制时重复父目录。
- 新增 `lib/importer.js`：把旧配置、角色、记忆、日记、梗百科词库、桌宠、B站配置、预算、语音配置和凭据复制/规范化到新插件自己的数据目录。旧数据只读。
- 导入器测试通过；在临时 staging 目录用真实旧数据验证：
  - 日记 34 条
  - 当前角色「白米」，3 个角色，记忆 1200 条
  - 梗百科 6792 条
  - 角色、语音配置、B站配置、预算、桌宠配置均已复制
- 尚未把真实数据导入新插件的正式数据目录，等最终切换确认。

### 阶段 4：绘图模块（已并入）

- 把 `dsh-doubao-painter` 的 `lib/`、`tools/` 和 LICENSE 复制到 `vendor/doubao-painter/`，新包运行时不再从旧插件路径加载。
- `painter` 模块在旧 `doubao_paint` 工具仍存在时让位（显示待迁入，不重复注册）；旧插件停用后由新插件注册 `doubao_paint`、`doubao_ask`、`doubao_status`。
- 已通过测试和真实 DSH 重载验证，未与旧插件冲突。

### 阶段 4：语音模块（健康探测与 TTS 客户端）

- 复制了旧 `voice-tts.js` 到新包 `lib/voice-tts.js`（无旧路径依赖）。
- `voice` 模块读取新数据目录的 `voice/config.toml`，探测本地 `voxd`/GSV 健康状态，并提供 `core.voice.synthesize()` 本地 TTS 客户端。
- 已通过假 HTTP 传输验证健康探测、WAV 合成与缓存写入。
- 真实 DSH 重载后，因本机旧语音引擎仍在运行，新模块能检测到服务在线；语音引擎的启动/停止与发送链路后续接入。

### 阶段 3：人设/记忆注入（已接入 QQ 核心）

- `memory` 模块新增读取当前角色 `memory/memory-card-prompt-qq.md` 的能力。
- QQ 核心构造 prompt 时按顺序加入当前角色 `persona.md`、长期记忆 QQ 提示词，再附上本次 QQ 消息。
- 日记不参与聊天 prompt；已用测试确认。

### 阶段 4：B站与桌宠只读加载

- `bili` 模块读取新数据目录的 `bili.config.json` 和 `bili-memory.json`，报告主人 mid、记忆条数；调度与工具后续接入。
- `pet` 模块读取 `pet/main-config.jsonc` 和 `pet/memory.json`，报告宠物条目与语音开关；桌面 UI 和对话服务后续接入。
- 导入器新增复制 B站记忆文件。
- 在真实 DSH 中重载确认：因新数据目录尚未正式导入，B站/桌宠/记忆/日记/梗百科显示待迁入，语音检测在线，旧插件正常。

### 阶段 5：新 QQ 预设与工具边界

- 在新 bundle patch 中新增独立预设 `surfcore-qq`（Loader 行 `preset-surfcore-qq`，order 12），不再引用旧 `qq-chat-v2`。
- 预设只包含 persona、ask-user、todo、压缩相关插件和自建 `qq-tool-restrict`。
- `qq-tool-restrict.js` 用 `tools.restrict` 隐藏非白名单工具，并用 `tools.guard` 在执行期兜底拒绝。
- 当前允许：`qq_send_message`、`qq_reply_and_finish`、`ask_user_question`、`todo_write`、`search_meme_wiki`、`doubao_paint`、`doubao_ask`、`doubao_status`。
- 默认 `agentPreset` 已从旧 `qq-chat-v2` 改为 `surfcore-qq`；导入器也映射到新预设。
- 真实 DSH 重载后，`include:preset-surfcore-qq` 已激活；旧预设和旧插件仍保留。

### 阶段 2：QQ 会话队列可靠性

- 同一 QQ 会话的消息改为串行投递：上一条 turn 未结束时，下一条消息留在收件箱并延后重试，不再覆盖 pending 状态。
- 投递 prompt 失败时最多重试 3 次（带退避）；成功后进入 `awaiting_reply`。
- 出站队列也按 `next_at` 到期重试，避免失败重试时重复处理未到期项。
- 新增同会话排队测试：第一条回合结束后，第二条才投递并正常回复。

### 阶段 1/5：设置页可编辑

- 新增 `POST /dsh-surfcore-unified/api/settings`：仅接受本机回环、同源、`application/json` 的受控配置补丁。
- 可保存 QQ 白名单、SnowLuma 地址/token、QQ 开关、回复兜底、发送延迟、工作区标题/路径、预算、模块开关。
- 写入时分离公开配置和凭据文件；API 返回的 token 始终脱敏。
- 模块开关或 QQ 开关变化会返回 `reloadRequired`，提示重新加载插件后生效。
- 设置页概览新增预算输入，模块页的设置项改为可编辑控件，并加入“保存配置”按钮。
- 已在实际 DSH 设置页验证新控件和保存按钮渲染；全部测试通过。

### 阶段 4：语音引擎生命周期

- `voice` 模块现在支持 `startEngine()` / `stopEngine()`：
  - 如果新数据目录存在 `runtime/voice-local/run.bat`，可通过 `cmd /c run.bat` 启动语音服务。
  - 只停止**本插件自己启动**的语音引擎；不会误停旧插件或用户手动启动的语音服务。
  - 启动后轮询健康状态（最多约 20 秒）。
- `voice.autoStart` 配置项控制是否随插件自动启动；导入语音运行时时会自动开启，否则默认关闭。
- 设置页语音标签新增“语音引擎随插件启停”和“TTS 服务地址”。
- 已验证默认不会停掉外部语音服务；当前真实环境旧语音引擎在线、新数据目录无运行时，所以显示检测在线但不能自启。

### 阶段 2/4：QQ 语音发送

- SnowLuma 适配器新增 `sendPrivateRecord` / `sendGroupRecord`，发送 OneBot `record` 段。
- QQ 出站队列支持 `record` 类型（文件路径 + inboxId），发送成功后同样标记对应入站消息完成。
- 新增原生工具 `qq_send_voice`：
  - 使用 `core.voice.synthesize(text)` 本地合成 WAV；
  - 通过统一出站队列发送语音条；
  - 合成或发送失败会抛错，不假装已发送；
  - 调用后标记本轮已通过工具发送，回合结束不会再用文本兜底重复发。
- `qq-tool-restrict` 白名单已加入 `qq_send_voice`。
- 新增测试验证：语音工具注册、record 发送、无重复文本。

### 阶段 3：日记手动补写/删除

- `diary` 模块新增 `add({date,text})` 与 `remove(date)`，写回新数据目录的 `diary/diary.json`（临时文件 + rename）。
- 只保存 `date/text/ts`，不引入情绪状态机。
- 新增 API：
  - `GET /dsh-surfcore-unified/api/diary?limit=100`
  - `POST /dsh-surfcore-unified/api/diary`（手动补写/更新）
  - `POST /dsh-surfcore-unified/api/diary/delete`
- 设置页“日记”标签新增手动补写、日期选择、历史列表和删除按钮。
- 已通过测试验证写入、删除、持久化和 API 路由。

### 阶段 3：梗百科自动预查

- `knowledge` 模块加载词库时建立标题/别名索引。
- 新增 `core.knowledge.prefetch(text, max=2)`：在消息中匹配词库标题或别名，返回最多两条简短词条参考。
- QQ prompt 在长期记忆之后、QQ 消息之前加入【梗百科参考】。
- 已通过测试验证：消息包含词条名时会自动带入摘要，不影响日记不注入的规则。

### 阶段 6：统一预算用量采集

- 复制旧 `model-prices.js` 到新包 `lib/model-prices.js`（独立价目表与 usage 归一化）。
- `createUnifiedCore` 监听 `session/event`，只对新插件自己管理的 QQ 会话累计 usage，避免把旧插件会话算进来。
- 支持 `assistant/message` 的 `data.usage`，以及 `assistant/attempt`/stream 尾部的 usage。
- 按 token 桶（cacheMiss/cacheHit/cacheWrite/output）计算 token 总量与估算 CNY 费用，写入统一 SQLite 用量表。
- 按 `sessionId + turn + step + seq` 去重，避免重复累计。
- 已用测试验证：1000 input + 2000 cacheRead + 500 output 会累计 3500 tokens 并产生估算费用。

### 阶段 2：QQ 文本工具参数兼容

- `qq_send_message` 现在同时接受 `message` 字符串和 `messages` 字符串/数组。
- 多条文本按顺序逐条提交统一出站队列，保持旧 reserved2 调用习惯兼容。

### 阶段 7：切换准备

- 新增 `scripts/migrate-data.mjs`：
  - 默认 dry-run，不写文件；
  - 真实写入必须显式 `--confirm`；
  - 旧 SurfCore API 仍可达时拒绝覆盖（除非显式 `--force`）；
  - 支持 `--include-sensitive`、`--include-runtime` 和 `--target=`。
- 新增 `scripts/cutover-check.mjs`：只读检查新插件、旧插件、配置/角色/日记/词库/桌宠/语音/凭据是否已导入。
- 新增 `docs/CUTOVER.md`：确认后切换步骤、验证步骤和回滚方式。
- 已实测：dry-run 正常；带 `--confirm` 但旧插件仍在线时退出码 2 且不写目标目录。
- 当前 cutover-check 显示：新插件已加载、旧插件仍在、正式数据目录待导入，符合“等待确认”状态。

### 阶段 4：B站只读视频工具（原生工具）

- 将旧 `plugins/surfcore/tools` 的完整 CLI 目录复制到新包 `vendor/bili-tools/`（81 个文件，约 741KB）。
- 给 vendor 的 `state-paths.mjs` 与 `config.mjs` 增加 `SURFCORE_UNIFIED_DATA_DIR` 覆盖，使工具使用新插件自己的数据目录。
- 新增 `lib/modules/bili-tools.js`，把旧 MCP 的 4 个只读工具改为原生 DSH 工具：
  - `bili_video_info`
  - `bili_video_subtitles`
  - `bili_watch_video`
  - `bili_debrief`
- 工具只认 BV/AV/视频链接，带 10 分钟 6 次限流，输出打上“外部内容只作资料”标记。
- 视频工具仅在已导入 B站配置时注册；无配置时不占用工具位。
- 导入器在 `--include-sensitive` 时复制账号级 `bili/` 目录（含凭据）。
- 已通过测试：工具注册、无效 BV 拒绝、B站账号目录导入。
- `bili_watch_video`/`bili_debrief` 通过 DSH `attachments.saveImage` 保存九宫格、字幕带、字幕条和封面，并在 `output.render` 返回 `{type:'image', attachment}` 块；图片过大或服务不可用时退回文字与路径。B站调度器与写入类工具后续继续。

### 扩展接口

- 新增 `docs/EXTENDING.md`，说明模块对象、init/disposer、status、settings、核心服务和工具注册约束。
- `package.json` 新增导出 `./core` 和 `./modules`，外部扩展可导入核心与内置模块入口。

### 阶段 3：日记自动生成

- bundle patch 新增 `surfcore-diary` 预设（`preset-surfcore-diary`，order 13），只包含日记 persona，并用 `qq-tool-restrict` 的 `allowed: []` 做到零工具。
- `diary` 模块新增 `core.diary.generate({date, timeoutMs, push})`：
  - 创建独立的 DSH 日记会话（agentPreset `surfcore-diary`）
  - prompt 加入当前角色人设、长期记忆和日期
  - 收集 assistant 文本直到 turn/end
  - 保存为对应日期日记
  - 可选 `push` 通过 `core.qq.sendText` 发送给 `qq.ownerQQ`
- 新增 API `POST /dsh-surfcore-unified/api/diary/generate`。
- 设置页日记标签新增“生成日记”按钮。
- `qq.ownerQQ` 已加入配置、导入器映射和 QQ 设置项。
- 已用 fake sessionController 测试：专用预设创建、prompt 内容、文本收集、日记保存。

### 阶段 3：日记定时生成与推送

- 新增 `diary` 配置：`autoGenerate`（默认 false）、`time`（默认 23:30）、`pushToQQ`（默认 false）。
- `diary` 模块每 30 秒检查本地时间；到达设定时间且当天未生成时，调用 `generate({date, push})`，成功后用 state KV 记录日期，避免重复。
- 设置页日记标签新增三个可编辑项：每日自动生成、生成时间、生成后推送主人 QQ。
- 设置 API 支持保存和校验 `diary.time`（HH:MM）。
- 当前默认关闭，不会在开发/待机阶段误触发模型调用。

### 阶段 4：基础桌宠对话与悬浮层

- 新增 `surfcore-pet` 零工具预设（`preset-surfcore-pet`，order 14）。
- `pet` 模块新增 `core.pet.chat(text)`：复用角色人设/长期记忆，通过专用 DSH 会话生成简短回复。
- 新增 API `POST /dsh-surfcore-unified/api/pet/chat`。
- Client 新增 `shell.overlay` 悬浮层：右下角小鱼按钮，可展开聊天面板。
- 仅当 `pet` 模块 state 为 ready 且未 delegated 时显示；当前旧桌宠插件仍活跃时保持隐藏，切换后启用。
- 旧版动画/语音桌面 UI 未整体迁入；当前是基础文字桌宠对话层。
- 测试验证：专用预设创建、fake DSH 回复收集、桌宠状态 ready。

### 阶段 3：手动长期记忆写入

- `memory` 模块新增 `core.memory.add({title,text,tags,importance,pinned})`：
  - 写入当前角色的 `memory/memory-card.json`
  - 生成 `mem_*` id，来源 `manual`，`manual:true`
  - 原子写入（tmp + rename），更新 `updatedAt` 和记录计数
- 新增 `core.memory.listManual()` 与 `core.memory.remove(id)`（仅允许删除手动来源记录）。
- 新增 API：
  - `GET /dsh-surfcore-unified/api/memory`
  - `POST /dsh-surfcore-unified/api/memory/add`
  - `POST /dsh-surfcore-unified/api/memory/remove`
- 设置页“人物与记忆”标签新增手动记忆标题/内容输入、写入按钮和手动记忆列表/删除。
- 已通过测试验证新增、列表、删除和持久化。

### 阶段 6：预算闸门

- QQ 收到新消息后、投递 DSH 会话前检查 `core.budget.status().blocked.qq`。
- 超出当日预算时不再调用模型，消息保留在收件箱并设置 `next_at` 为次日零点，到期后再处理。
- 状态中记录 `QQ budget exceeded`，避免静默丢失。
- 已用测试验证：超限后 prompt 次数不增加，消息仍在 `received` 队列等待次日。

### 真实数据 staging 回归（最新）

- `scripts/staging-import-check.mjs` 已扩展到日记/记忆/梗百科/B站/桌宠五个模块。
- 临时 staging 使用真实旧数据验证：
  - 日记 34 条，状态 ready
  - 当前角色白米，3 个角色，记忆 1200 条，状态 ready
  - 梗百科 6792 条，状态 ready
  - B站 6 个只读工具已注册，记忆 12 条，状态 ready
  - 桌宠「蓝色大肥鱼」配置读取正常，状态 ready
- 该验证写入临时目录后删除，不触碰旧数据，也不触碰新插件正式数据目录。
- 后续重跑确认新增的 `feedback_meme_wiki`、`bili_search`、`bili_watch_history` 工具也已注册。

### 阶段 2：reserved2 兼容工具补充

- 新增原生工具 `qq_get_prompt`：返回当前 QQ 会话的人设、记忆、梗百科提示。
- 新增 `qq_mark_read`：确认当前消息已读并结束本轮处理。
- 新增 `qq_close_conversation`：结束当前对话，可保存 summary / nextOpening。
- 三个工具已加入 `qq-tool-restrict` 白名单，并已测试注册与 `qq_get_prompt` 返回内容。

### 阶段 4：语音运行时路径迁移

- `importLegacyData` 在 `--include-runtime` 时复制语音包到新数据目录 `runtime/voice-local`。
- 同时把 runtime 的 `config.toml` 和 `voice/config.toml` 中旧语音包绝对路径（含正斜杠/反斜杠形式）改写到新目录，避免切换后 ffmpeg 等路径仍指向旧插件。
- 已用测试验证旧路径被替换、新路径存在。

### 阶段 2：QQ 预设联网搜索白名单

- 把保留的 `mcp__web-search-safe__web_search`、`mcp__web-search-safe__web_fetch` 加入 QQ 预设允许列表。
- 不把旧 SnowLuma MCP 工具加入新白名单，避免切换后仍依赖旧桥接。

### 阶段 2：QQ 轻量记忆工具

- 新增 `qq_memory_append` / `qq_memory_query` / `qq_memory_remove` / `qq_memory_clear`。
- 按 QQ 会话 key 存在统一 SQLite KV 中，分类为 activeTopic / pendingThought / memberImpression。
- 轻量记忆会加入 QQ prompt 的【轻量记忆】区，并包含在 `qq_get_prompt` 返回中。
- 所有工具加入 `qq-tool-restrict` 白名单。
- 测试验证：写入、查询、prompt 注入、清空。

### 阶段 3：梗百科反馈工具与连接

- 新增 `lib/modules/knowledge-feedback.js`：读取/保存 `knowledge/memewiki-feedback.json` 凭据、领取凭证、拉取原文、HTML 转 Markdown、追加小节、提交 `/entry-requests`。
- `knowledge` 模块在旧 `feedback_meme_wiki` 不存在时注册原生 `feedback_meme_wiki` 工具；旧插件仍活跃时自动让位。
- 新增设置项 `knowledge.feedbackContact` / `knowledge.feedbackNickname`。
- 新增 API：
  - `GET /dsh-surfcore-unified/api/knowledge/feedback`
  - `POST /dsh-surfcore-unified/api/knowledge/feedback/claim`
- 设置页梗百科标签新增连接状态和“连接梗维基”/“更新凭据”按钮。
- 导入器在 `--include-sensitive` 时复制旧 `memewiki-feedback.json`（如存在）。
- 测试验证：反馈工具注册、无凭据时返回“还没领凭证”。

### 阶段 4：B站只读工具扩展

- 新增原生工具 `bili_search`：按关键词搜索 B站视频，支持页码。
- 新增原生工具 `bili_watch_history`：读取当前角色观看历史，可按关键词/天数过滤。
- 两个工具复用 `vendor/bili-tools` CLI，只读，并加入 QQ 预设白名单。
- 测试验证工具注册和空 query 拒绝。

### 阶段 4：B站基础作息调度

- 新增 `bili.scheduler.enabled` 设置（默认 false）和设置页开关。
- `bili` 模块按 `bili.config.json` 的 `night.windows` 每 60 秒检查一次，支持跨午夜窗口、wakes 上限、minGapMin 冷却。
- 到窗口时通过 `surfcore-bili` 零写入预设唤醒/复用当天 B站会话，prompt 要求只使用只读 B站工具和联网搜索。
- 新增 `surfcore-bili` 预设（order 15），白名单仅 B站只读工具和 web-search-safe。
- 当前调度只做只读浏览，旧 B站写入/互动工具尚未迁移。
- 测试验证窗口内唤醒、agentPreset 正确、wakes 上限阻止重复唤醒。

### 阶段 2：QQ 拍一拍工具

- SnowLuma 适配器新增 `sendPrivatePoke` / `sendGroupPoke`，分别调用 OneBot `send_poke` / `group_poke`。
- 新增原生工具 `qq_send_poke`：群聊要求 `targetUserId`，私聊可省略。
- 已加入 `qq-tool-restrict` 白名单。
- 测试验证工具注册与私聊拍一拍调用。

### 阶段 2：QQ 上下文查询工具

- 状态库新增 `listInboxByKey(key, limit)`。
- 新增原生工具：
  - `qq_get_context_snapshot`
  - `qq_get_recent_messages`
  - `qq_get_unread_messages`
  - `qq_get_message_detail`
  - `qq_get_active_members`
- 返回当前 QQ 会话的入站消息快照、未读、最近消息、按 messageId 详情和活跃成员计数。
- 全部加入 `qq-tool-restrict` 白名单，并测试快照与活跃成员。

### 阶段 2：QQ 非文本消息段占位

- `textOfMessage` 现在识别 image / record / face / mface / reply / at 段。
- 纯图片消息不再被忽略，会生成 `[图片 URL]` 占位；语音为 `[语音消息]`，表情为 `[表情]`，回复/AT 也会保留。
- 仍不下载图片、不做语音转写；只是让模型知道消息内容类型。

### 阶段 2：QQ 图片附件入 prompt

- `onSnowEvent` 记录图片段的 http(s)/data URL 到 payload.images。
- 新增 `buildImageBlocks(core, urls)`：下载图片、限制 2 张/4MB、经 DSH `attachments.saveImage` 保存后返回 `{type:'image', attachment}` 块。
- `createDshAdapter.prompt` 支持传 content 数组；QQ 投递时把图片块附在文本 prompt 后面。
- 图片下载或保存失败、或带图 prompt 失败时回退纯文字占位。
- 测试验证 data URL 图片转 image block；尚未在 live QQ 中验证真实图片。

### 阶段 2：QQ 引用回复

- SnowLuma `sendPrivate` / `sendGroup` 支持可选 `replyTo`，会在文本前插入 OneBot `reply` 段。
- 出站队列 payload 保存 `replyTo`。
- `qq_send_message` 和 `qq_reply_and_finish` 新增 `replyToMessageId` 参数。
- 测试验证引用 id 经 outbox 传到适配器。

### 阶段 4：语音 ASR

- 复制旧 `voice-asr.js` 到新包 `lib/voice-asr.js`。
- SnowLuma 适配器暴露通用 `request(action, params)`，供 ASR 调用 `get_record_text` / `get_record`。
- QQ 入站 record 段会先尝试 ASR：
  - 默认 auto：先 QQ 自带转写，再本地 SenseVoice（8768/asr）
  - 成功时把 `[语音消息]` 替换为 `[语音：转写文本]`
  - 失败保留占位，不阻塞聊天
- `modules.voice.enabled === false` 时不创建 ASR 客户端。
- 测试验证 QQ 转写文本返回。

### 阶段 4：ASR 配置面

- 默认配置新增 `voice.asr: {enabled:true, engine:'auto', url:'http://127.0.0.1:8768/asr'}`。
- 设置 API 支持保存 `voice.asr.enabled` / `engine` / `url`，并校验 engine 为 auto/qq/local。
- 设置页语音标签新增 ASR 开关、引擎和本地服务地址。

### 阶段 4：B站通知类只读工具

- 新增 `bili_comment_digest`：汇总最近评论回复和 @ 通知，支持 hours/pages/onlyUnread。
- 新增 `bili_likes`：查看最近点赞通知，支持 hours/ownerOnly。
- 两者已加入 QQ 预设默认白名单与 `surfcore-bili` 预设白名单。

### 阶段 4：B站分享动态写入工具

- 新增 `bili_share_dynamic`：把视频分享到自己的 B站动态。
- 默认 `confirm=false` 走 `--dry` 只预览；只有 `confirm=true` 才传 `--go` 真实发送。
- 参数：bvid、text、score、reason、allowText、confirm。
- 复用 vendor 的 share-dynamic CLI，保留评分、理由、配额与身份检查。
- 尚未加入 QQ/`surfcore-bili` 预设白名单，避免群聊自动触发写入。

### 阶段 4：B站评论写入工具

- 新增 `bili_comment`：在视频下发一条评论。
- 默认 `confirm=false` 走 `--dry`；只有 `confirm=true` 才传 `--go`。
- 通过公开 view 接口将 BV 转成 aid，再调用 vendor 的 comment CLI。
- 校验 message 非空且 ≤1000 字。
- 同样未加入 QQ/`surfcore-bili` 预设白名单，避免自动触发。

### 阶段 4：B站动态写入工具

- 新增 `bili_dynamic`：action=list 查看，post 发文字动态，rm 删除。
- post/rm 默认 dry-run，只有 confirm=true 才传 `--go`。
- 未加入 QQ/`surfcore-bili` 预设白名单，避免自动触发。

### 阶段 4：B站配额只读工具

- 新增 `bili_quota`：只调用 `quota status`，查看互动/分享配额。
- 未暴露配额修改入口。

### 阶段 4：B站诊断工具

- 新增 `bili_session`：确认当前凭据属于哪个账号。
- 新增 `bili_deps`：检查 cookie / ffmpeg / Node / 数据目录依赖。
- 均为只读诊断。

### 阶段 4：旧桌宠 Host/Client 并入（vendor）

- 将旧 `dshpet-dshwe` 完整复制到 `vendor/dshpet-dshwe`（约 97MB），并从 DSH app.asar 复制 `@deepseek-ai` 依赖闭包到 vendor node_modules；普通 Node 已验证可导入 Host。
- vendor Host 的 `userRoot` 改为优先使用 `SURFCORE_UNIFIED_PET_DIR`，新插件设为 `dataDir/pet`。
- `pet` 模块在旧桌宠服务不存在且配置存在时调用 vendor Host `apply(ctx)`；旧插件仍活跃时跳过。
- 主插件 `inject` 增加旧桌宠需要的 `agentDefaultModel`、`credentials`、`llm`、`commands`。
- 生成 `vendor/dshpet-dshwe/pet-client-esm.js`（旧 Client factory 改为导出），Host 提供 `/dsh-surfcore-unified/pet-client.js` 静态路由。
- Client 在 pet `vendorUi=true` 时动态 import 该模块并用同一 ctx 调用 apply；旧桌宠 UI 应用后隐藏我们的基础悬浮层。
- 导入器新增复制完整 `~/.dsh/dsh-pet-dshwe` 到新 `dataDir/pet`（含 voice-cache/voice-provider 等）。
- 已通过导入、Host 路由与 Client 加载测试；真实 DSH 中 vendor 桌宠 Host 是否完全激活尚待切换后验证（旧桌宠插件当前仍活跃，所以本次新 Host 让位）。

### 最终切换执行（2026-12-23，用户已确认）

- 执行 `migrate-data.mjs --confirm --include-sensitive --include-runtime --force` 成功：
  - 已迁移角色、记忆、日记、词库、桌宠完整数据、语音运行时、凭据等。
  - 新配置 QQ 启用，白名单/主人 QQ 已迁入，agentPreset=surfcore-qq，凭据已设置。
- 插件管理器已把旧 bundle 设为禁用（保存态）：surfcore、dsh-mood、dsh-memewiki、dsh-doubao-painter、dshpet-dshwe。
- 新 bundle @local/surfcore-unified 保存态为启用。
- 旧 bridge 进程（port 3100）已停止；旧 bridge 不再连接 QQ。
- 因插件管理器提示 restart-required，等待用户手动重启 DSH 以应用新代码与新配置。

### 切换后验证（2026-12-23，重启完成）

- 新 Host PID 36544，端口 49741；旧 Host 40012/旧 API 已消失。
- 全部 8 个模块 ready：QQ、记忆、日记、梗百科、桌宠、语音、B站、绘图。
- QQ connected=true；SnowLuma 登录账号 100000001 在线（good=true）。
- vendor 桌宠 Host 已加载（vendorUi=true）；pet-client 静态路由 200。
- 旧 SurfCore bridge 3100 不再监听；旧 SurfCore、dsh-mood、dsh-memewiki、dsh-doubao-painter、dshpet-dshwe bundle 已禁用。
- 旧 mcp-snowluma / mcp-snowluma-host / mcp-bili-safe 已停用；仅保留通用 mcp-web-search-safe。
- 重启后发现 SnowLuma 不会自动启动（旧插件之前负责），已补上 SnowLuma 自动启动配置/适配器并热重载生效；当前 SnowLuma 已手动启动并连接。
- 热重载后新配置读取到 snowlumaHome/launcher/autoStart；QQ connected=true。
- vendor 桌宠 Host 已启动 Electron helper（路径为新包 vendor/dshpet-dshwe/runtime/electron-helper）。
- 旧 mcp-snowluma、mcp-snowluma-host、mcp-bili-safe 已停用，仅保留 mcp-web-search-safe。

### 切换后实测修复

- 实测 QQ 私聊“在吗”暴露了 3 个真实 DSH 接口问题并已修复：
  1. 直接访问 `ctx.attachments` 未注入会抛错 → 改用 `ctx.get('attachments')`。
  2. `sessionController.prompt` 需要第二个 AbortSignal → adapter 传 `new AbortController().signal`。
  3. `SessionPromptRequest` 需要唯一 `requestId` → adapter 用 `surfcore-unified-<uuid>` 补上。
- 修复后热重载新插件并重置测试消息重试成功：
  - 入站消息 state=done
  - outbox state=sent，external_id=1530710355
  - 回复文本：“在的～有什么事吗？”
- cutover-check 结果：new plugin loaded (8 modules, qq=ready)，旧插件不可达，角色/日记/梗百科/桌宠/语音/QQ token 均已导入。

### 切换后 UI 修复

- 用户反馈设置页底部蓝色按钮无文字：该按钮实际是“保存配置”（`scu-btn primary`），原样式文字色与品牌色背景对比异常。
- 已把 primary 按钮改为高对比主题样式（label-primary 文字 + 深色半透明底 + 品牌色描边），并实际截图确认“保存配置”可见。

### QQ 工作区会话修复

- 问题：新 QQ 会话只用了 cwd，没有挂到 workspace；侧栏工作区看不到会话/运行过程。
- 根因：`createDshAdapter.get()` 先读未注入的 `ctx.workspaceController`，Cordis 抛错被 catch 吞掉，`workspaceId` 一直为空。
- 修复：`get()` 改为先 `ctx.get(name)`；主插件 `inject` 增加 `workspaceController`。
- 清除无工作区 conversation 映射后，下一条 QQ 消息实测：
  - 新 workspace `QQ 聊天`，path `C:\Users\User\.dsh\surfcore-unified\agents`
  - session `session-104f1b07-86c7-4bed-bd65-d7f16bc05999`
  - 消息 state=done，outbox state=sent（external_id=1980585584）

### 设置页整改 P0

- 新增 `lib/settings-schema.js`：7 个主标签（概览 / QQ 与连接 / B站 / 角色与记忆 / 功能模块 / 预算与统计 / 高级与诊断）、50 个字段，含旧 path、类型、提示、secret、需重载标记。
- API 新增：
  - `GET /dsh-surfcore-unified/api/settings/schema`
  - `GET /dsh-surfcore-unified/api/settings/values`
- `/api/settings` 现在支持 `qq.agentPreset`，并支持 `biliConfig`（读写 bili.config.json 并热重载 bili 模块 config）。
- Client 改为 schema 驱动：组内二级导航、字段控件（switch / number / text / list / select / json / password）、全部参数搜索、未迁入旧设置清单、固定底部保存栏。
- 实测通过：7 标签可见，QQ 有“接入与身份/会话与工作区”，B站有“基本/作息/内容与口味/分享与日记”，功能模块有 5 个分组，高级与诊断有 50 个字段。
- 新增 `tests/test-settings-schema.mjs` 并加入 `npm test`。

### 设置页最终方案 v4（已实现）

- 顶层 12 标签：全局概览、QQ、B站、SnowLuma、语音模型、桌宠、日记、梗百科、绘图、记忆与角色、预算与额度、其他。
- 全局概览：顶部“一键检查全部 / 一键拉起全部”，9 个模块卡片（含 SnowLuma/语音模型外部运行徽标），每卡有检查/拉起（无独立进程模块显示“重新加载”），底部全局设置（模块总开关、数据目录、迁移检查、全部参数搜索、未迁入旧设置、全局诊断）。
- 每个模块标签底部有折叠的“高级设置”二级菜单；QQ 已放入“会话与工作区/发送与上下文”分组。
- SnowLuma、语音模型独立标签；SnowLuma 显示外部网关连接/账号，语音模型显示 TTS 引擎状态。
- 新增 `lib/module-actions.js`：`GET /api/modules/status`、`POST /api/modules/:id/check|start|reload`、`/api/modules/check-all`、`/api/modules/start-all`。
- 新增 `GET /api/migration/check`。
- 审计移除字段：qq.sendDelayMs、biliConfig.night.skipChance/maxVideos/maxWakesPerDay、biliConfig.preferences.*、biliConfig.diary.*、budget.biliCny/otherCny；保留项文案已修正（ownerQQ 仅日记推送、预算仅 QQ 生效）。
- 实机验证：12 标签正常；一键检查 9/9 通过；start-all 9/9 成功且 pet 保持 ready；SnowLuma/语音模型/QQ 拉起幂等返回 already；knowledge reload 成功；QQ connected=true。
- 修复：bili scheduler 定时器始终运行（checkSchedule 内读 enabled），切换设置无需整插件重载；pet start 已 ready 时直接 already，避免 vendor petApiDshwe 未释放导致 reload 后 pending。

### 高级功能补写（P0/P1，进行中）

- 已复制旧纯逻辑模块到 `lib/advanced/`：wake/closure/history/fish-guard/token-guard/purpose-engine/memory-card/vector-memory/voice-packs/voice-tts/voice-asr/token-budget/session-rollover/bili-share-scheduler 等。
- 已把旧 `socialV2` / `fishGuard` / `purpose` / `memoryCard` / `alignment` / `vectorMemory` / `biliBridge` / `updates` 配置拷入新 `config.json.advanced`（旧文件未改）。
- QQ：新增 `lib/advanced/qq-gate.js`，接入唤醒/潜水、本地过滤、鱼群保护、Token 防爆破；drainInbox 改为过闸门后才 prompt；记录 wakeTimes/lastReplyAt；qq_close_conversation 记录收尾 cooldown；sendFromSession 受 maxOutboundPerTurn 限制。
- QQ 工具面新增：qq_social_state、qq_set_wake_config、qq_wait_for_messages、qq_send_burst、qq_report_feedback、qq_get_my_recent_messages、qq_get_message_images、qq_get_forward_msg、qq_get_group_history、qq_get_group_members、qq_list_groups、qq_list_stickers、qq_get_sticker_image、qq_send_sticker、qq_set_sticker_remark、qq_collect_sticker、qq_sticker_note、qq_get_self_image、qq_list_voices、qq_send_group_message、qq_send_private_message、qq_reply；已同步 qq-tool-restrict allowed。
- purpose：QQ 模块加 purpose 定时器（读旧 purpose-outreach 状态，安静时段/每日上限/间隔/owner 私聊/outbox）。
- 记忆：memory 模块接入旧 memory-card maintain（衰减/压缩/归档/ingest，advanced.memoryCard.enabled 时每 10 分钟）。
- B站：新增高级 CLI 工具 bili_feed/prefs/night/gamefeed/score/daily/fav/dm/danmaku/attack/diary/selftest/cache；bili scheduler 加 skipChance/maxWakesPerDay/maxVideos；surfcore-bili 预设允许新工具。
- 语音：voice 模块挂接旧 voice-packs 管理器（packs dir=dataDir/runtime），qq_list_voices 合并音色列表。
- 新增 tests/test-advanced.mjs，全部测试通过。
- 注意：plugin_manager 返回 restart-required（unmanaged-plugin），上述代码尚未在重启后的 DSH 中实机验证。
- 重启后验证（新端口 55617）：新代码已加载，8 模块 ready；发现 SnowLuma 自动启动在重启瞬间竞态失败，已加 5s 重试 + 15s watchdog（断线自动 snow.start）；热重载后 watchdog 成功拉起 SnowLuma，QQ connected=true，check-all 9/9 通过；全部 10 个测试通过。

### 高级功能补写（第二批）

- 修复 SnowLuma 自动启动黑窗口：优先用 SnowLuma 自带 `start-hidden.vbs`（wscript）隐藏启动；已验证 Windows Terminal 窗口消失，QQ connected=true。
- 新增 B站监听工具：bili_comment_await、bili_dm_await、bili_danmaku_await（已加入 surfcore-bili 预设）。
- 对齐注入：复制 alignment-brief.md；memory.getAlignmentText() 读取 QQ/B站对齐摘要，QQ 和 B站调度 prompt 注入（当前文件为空）。
- 语音包：voice 模块挂接 voice-packs 管理器；qq_list_voices 合并包内音色。
- 热重载后 check-all 9/9，测试通过。

### 高级功能补写（第三批）

- B站→QQ 自动分享：接入旧 bili-share-scheduler，读 advanced.biliBridge.share（times/groups/gapMs/card），只从 bili-memory.shareable 取素材；当前 shareable=0 自动跳过。
- QQ 上线补历史：接入 history-catchup + SnowLuma get_group_msg_history/get_friend_msg_history，按水位/messageId 去重，history 唤醒受 socialV2.history.wake 控制。
- 向量记忆：vectorMemory.enabled 时按 lexicalScore 从当前角色 memory/vector-memory.jsonl 取 topK，注入 QQ prompt（无嵌入服务兜底）。
- 语音：voice.selfTest / voice.testPack / voice.canSend / voice.recordSend；qq_send_voice 前检查 socialV2.voice.trigger 与 maxPerMinute/maxPerHour。
- 更新检查：GET /dsh-surfcore-unified/api/updates/check 读 advanced.updates，检查配置的 versionUrl（当前 pet 版本 0.2.3）。
- B站动态同步：复制并适配 bili-dynamics.js/bili-api.js 到新 dataDir，biliBridge.dynamics.enabled=true 才启动。
- B站自动监听调度：bili 模块每分钟检查 config.listen.comment/dm/live，到期调用 comment-await/dm-await/danmaku-await，命中投递 session-bili-listen。
- 最终热重载：8 模块 ready，QQ connected=true，check-all 9/9，10 个测试通过。

### QQ 语音识别修复

- 根因：新插件只启动了 TTS（8765），没有启动旧本地 ASR 服务（8768），最近 QQ 语音入库全部是 `[语音消息]`。
- 修复：把 `asr-server.py`/voice-input.json 复制到新 dataDir `tools/voice-input`；voice 模块增加 ASR 8768 健康检查、自启（新 runtime 的 `.venv-gsv` python，隐藏窗口）、30s 探测/重启、停插件时关闭自有 ASR。
- 验证：8768 /health 返回 `{"ok":true,"model":"iic/SenseVoiceSmall","device":"cuda:0"}`；voice-asr 完整链路 ffmpeg→8768 返回文字；voice.asr.healthy=true；QQ connected=true；check-all 9/9。

### 设置页高级字段恢复（第一批）

- `settings-schema.js` 字段 40 → 161；12 个标签不变。
- QQ 新增高级组：唤醒与潜水、本地过滤、鱼群保护（QQ）、Token 防爆破、上线补历史、目的机制、对话收尾与等待（共 9 组含原有 2 组）。
- B站新增：night skipChance/maxVideos/maxWakesPerDay、limits/quota/share/interact、listen、preferences、biliBridge share、biliBridge dynamics。
- 语音新增：语音发送触发规则（who/groups/members/maxPerMinute/maxPerHour）。
- 记忆新增：记忆卡、向量记忆、对齐。其他新增：更新检查。
- `api.js` 增加基于 schema 的 `advanced.*` / `biliConfig.*` 深路径 setter 与类型/范围校验；restart 字段变更返回 reloadRequired。
- 后端接线：wait.defaultMs/minMs；alignment enabled/injectInQQ/injectInBili；closure enabled/promptInWake/cooldown 闸门；voice.enabled。
- 测试：settings schema 断言更新 + advanced/biliConfig 保存 roundtrip + 越界校验；10 个测试全过。
- 线上验证：/settings/schema tabs=12 fields=161；QQ connected=true；ASR 8768 healthy；settings/values 带出 advanced 值。

### 设置页：vendor 桌宠设置嵌入

- vendor `pet-client-esm.js`：`PetConfigSection` 在 apply 内通过 `module.exports.PetConfigSection` 暴露；嵌入模式 (`__SCU_EMBED_PET_SETTINGS__`) 跳过独立 `settings.section` 注册。
- `client.js`：pet tab 读取 `window.__SCU_PET_CONFIG_SECTION__` 渲染 vendor 设置；监听 `scu-pet-config-ready` 事件；动态 import 加 cache-bust；失败显示错误卡。
- 实机验证：设置侧栏无独立“桌宠配置”；SurfCore → 桌宠 标签显示 vendor 模型/物理/字体等设置；无加载错误。
- 全套 10 个测试通过；check-all 9/9。

### 桌宠设置中文化修复

- 现象：嵌入后 vendor PetConfigSection 显示 `fontFollowToggle` / `modelTitle` 等 raw key。
- 修复：vendor client 的 `t` 改为优先查自身 `dicts`（按当前 locale 选 zh/en/…），缺失再回退 `ctx.locale.bind(NS)`；保留 `{name}` 占位符替换。
- 重启 DSH 后实机验证：桌宠设置中文正常显示（位置、水平偏移、余额功能、碎碎念、全局开关、语音播报等）。

### 原版设置页结构重排（第一阶段）

- 顶层标签改为原版 14 个：概览 / 角色 / 目的 / QQ / 语音 / 桌宠 / B站 / Token 额度 / 观看历史 / 记忆 / 对齐 / 扩展 / 全部参数 / 诊断；追加新模块：日记 / 梗百科 / 绘图。
- 现有字段按原版分组重排：QQ 20 组来源、B站 14 组来源；语音/ASR/触发、记忆卡/向量、对齐、诊断更新分开。
- 字段中文标签/提示/选项优先用旧 `legacy-surfcore-fields.json` 覆盖。
- 新增 6 个已接线字段：fishGuard.groupNestIds、wake.maxWakePerMinute/maxWakePerHour、wake.recommendedAtMention、closure.maxSummaryChars/maxNextOpeningChars。
- qq-gate 接线：@ 开关、每分钟/小时唤醒限频、收尾摘要/接法截断；新增测试覆盖。
- 字段 161 → 167；测试 10 个通过；热重载后 API：17 标签 / 167 字段，QQ connected=true，check-all 9/9。
- 说明：原版 315 项中还有大量字段没有对应后端（发送节奏、上下文、B站四类动态、B站鱼群、B站日记、观看历史等），按“必须确实有效”约束暂未加入 schema。

### 原版设置页对齐（第二阶段：QQ 发送与节奏）

- 加入原版「二代 · 发送与节奏」14 字段并接线：outbox 每分钟/小时限频、条间延迟（burstInterval/gapBase/gapPerChar/maxGap）、长间隔概率、burstMaxMessages 限条、maxMessageChars 自动分条、recommendedHint 注入 QQ prompt。
- 字段 167 → 181；17 标签；全部 10 个测试通过；热重载后 QQ connected=true，check-all 9/9。

### 原版设置页对齐（第三阶段：倾听 / 上下文）

- 补 3 个 B站倾听字段：listen.scope、listen.allDay、listen.liveScope（vendor comment-await/danmaku-await 直接读取）。
- 补 2 个 QQ 上下文字段：socialV2.context.recentLimit / unreadLimit，接入 qq_get_context_snapshot / qq_get_recent_messages / qq_get_unread_messages 默认上限。
- 字段 181 → 186；17 标签；测试通过；热重载后 QQ connected=true，check-all 9/9。

### 原版设置页对齐（第四阶段：B站四类动态）

- 补回原版「四类动态」22 项：dynamics.enabled / gapMin，以及 best/game/anime/gaming 四类的 enabled/slot/minLen/maxLen/prefix。
- vendor `lib/kinds.mjs` / `daily.mjs` 实际读取这些字段（开关/时段/长度/固定开头/间隔）。
- 字段 186 → 208；17 标签；测试通过；热重载后 QQ connected=true，check-all 9/9。

### 原版设置页对齐（第五阶段：B站鱼群保护）

- 补回 B站鱼群两组 28 项：鱼群保护 22 项 + 鱼群判定关键词 6 项。
- vendor `normalizeBiliFishGuard` / `fish-guard` 实际读取这些配置。
- 字段 208 → 236；17 标签；测试通过；热重载后 QQ connected=true，check-all 9/9。

### 原版设置页对齐（第六阶段：QQ 反馈 / 媒体）

- 补回 4 项：socialV2.feedback.maxLength / notifyOwnerOnError、socialV2.media.maxBytes / maxCount。
- qq_report_feedback 使用 maxLength，error 可按开关通知主人；buildImageBlocks 使用 maxBytes/maxCount。
- 字段 236 → 240；17 标签；测试通过；热重载后 QQ connected=true，check-all 9/9。

### 原版设置页对齐（第七阶段：B站视频缓存）

- 补回 shots.dir / shots.retentionDays / shots.maxMB 3 项（vendor shots-cache 实际读取）。
- 字段 240 → 243；17 标签；测试通过；热重载后 QQ connected=true，check-all 9/9。

### 原版设置页对齐（第八阶段：对话收尾）

- 补回 socialV2.closure.requireNoOpenQuestion（对方还在问时拒绝收尾）。
- qq_close_conversation 在最后入站消息仍为问句时抛错，不改 inbox/pending 状态。
- 字段 243 → 244；17 标签；测试通过；热重载后 QQ connected=true，check-all 9/9。

### 原版设置页对齐（第九阶段：拍一拍唤醒）

- 补回 socialV2.wake.recommendedPoke。
- qq 模块处理 SnowLuma notice/sub_type=poke：写入 `[拍一拍]` 入站消息；拍到自己且 recommendedPoke 开启时直唤；关闭时不唤醒。
- 字段 244 → 245；17 标签；测试通过；热重载后 QQ connected=true，check-all 9/9。

### 原版设置页对齐（第十阶段：名字唤醒 / wait 批处理）

- 补回 socialV2.wake.recommendedNameMention：SnowLuma get_login_info 获取昵称（测试机器人），入站消息标记 nameMention，开关控制直唤。
- 补回 socialV2.wait.defaultQuietMs / minQuietAfterNewMs / maxBatchMessages / maxBatchChars。
- qq_wait_for_messages 支持 quietMs 参数、最小静默窗口、条数/字符上限。
- 字段 245 → 250；17 标签；测试通过；热重载后 QQ connected=true，check-all 9/9。

### 原版设置页对齐（第十一阶段：唤醒睡眠参数）

- 补回 wake 的 6 项：recommendedDefaultInfinite、sleepMinMs、sleepMaxMs、recommendedSleepMinMs、recommendedSleepMaxMs、recommendedHint。
- qq_set_wake_config 在无限期潜水/随机睡眠之间使用这些值；recommendedHint 注入 QQ prompt。
- 字段 250 → 256；17 标签；测试通过；热重载后 QQ connected=true，check-all 9/9。

### 原版设置页对齐（第十二阶段：评论同一人限一次）

- 补回 biliConfig.listen.oncePerPerson（同一个人最多回一条，30 天内只回一次；vendor comment.mjs 实际读取）。
- 字段 256 → 257；17 标签；测试通过；热重载后 QQ connected=true，check-all 9/9。

### 原版设置页对齐（第十三阶段：忽略 # 刷屏指令）

- 补回 socialV2.ignoreSpamCommands。
- 复制旧 command-spam.js；qq-gate 对非主人、非直唤的群消息，若文本为 # + ASCII 命令词则拦截不唤醒。
- 字段 257 → 258；17 标签；测试通过；热重载后 QQ connected=true，check-all 9/9。

### 原版设置页对齐（第十四阶段：图片最大像素）

- 补回 socialV2.media.maxPixels。
- buildImageBlocks 支持 PNG/GIF/JPEG/WebP(VP8X) 尺寸解析，超过 maxPixels 跳过；真实截图解析验证 1440000 px。
- 字段 258 → 259；17 标签；测试通过；热重载后 QQ connected=true，check-all 9/9。

### 原版设置页对齐（第十五阶段：沉睡前观察）

- 补回 socialV2.wake.preSleepWaitEnabled / preSleepWaitMs。
- qq_wait_for_messages 无新消息且等满观察窗口时记录 preSleepWaitAt；qq_set_wake_config 潜水前检查最近观察；新入站消息清空观察标记。
- 字段 259 → 261；17 标签；测试通过；热重载后 QQ connected=true，check-all 9/9。

### 原版设置页对齐（第十六阶段：按群 Token 防爆破）

- 补回 socialV2.tokenGuard.perGroupEnabled / perGroupDailyCostCNY。
- core.ingestUsage 记录 qq:usage:<day>:<key> 的 cost/tokens；qq-gate 对群按 perGroupEnabled + perGroupDailyCostCNY 拦截。
- 字段 261 → 263；17 标签；测试通过；热重载后 QQ connected=true，check-all 9/9。

### 原版设置页对齐（第十七阶段：连续无动作上限）

- 补回 socialV2.wake.noActionLimit。
- turn/end 时若有 toolSent 或最终文本则清零 noActionCount；连续无动作达到上限恢复默认 mode 并清 triggers。
- 字段 263 → 264；17 标签；测试通过；热重载后 QQ connected=true，check-all 9/9。

### 原版设置页对齐（第十八阶段：主动搭话 proactive）

- 补回 socialV2.proactive 5 项：enabled、checkIntervalMinMs/MaxMs、idleThresholdMs、probability。
- QQ 模块新增 proactiveTimer：按随机间隔检查空闲阈值与概率，用独立 session-proactive 生成文本并发到最近会话；与 purpose 互斥。
- 字段 264 → 269；17 标签；测试通过；热重载后 QQ connected=true，check-all 9/9。

### 原版设置页对齐（第十九阶段：二代 preset / 推荐 / 初始提示上限）

- 补回 socialV2.agentPreset（QQ 会话 preset 优先）、provideRecommendations（控制推荐提示注入）、initialPromptMaxChars（buildQQPrompt 截断）。
- 字段 269 → 272；17 标签；测试通过；热重载后 QQ connected=true，check-all 9/9。

### 原版设置页对齐：20 轮结算（未完全达成）

- 已达成：17 标签（原版 14 + 日记/梗百科/绘图）；272 个有效字段；10 个测试全部通过；QQ connected=true；check-all 9/9。
- 剩余 27 个非排除旧字段：
  - 二代仿真：autoReplyCheckMs
  - 唤醒与潜水：backlogMaxSessions、maxWakeConfigReminders
  - 回合形态与成本：engine.mode、inject.mode、cost.peakOffload、wait.mode
  - 等待与上下文：contextWindow、inlineWakeMessages、wakeFoldOld、wakeMessageLimit、wakeRecentLimit、wakeMaxChars、rolloverEnabled、rolloverContextTokens、rolloverTurns、rolloverSummary、rolloverKeepRecent、rolloverSummaryMaxChars
  - 分享：share.via
  - 日记与推送：diary.push、diary.enabled、notify.type、notify.url、notify.template、notify.cmd、notify.args
- 目标仍 active，未标记完成。

### 设置页对齐（续）：唤醒上下文 + 会话滚动 rollover

- 唤醒上下文 6 项已接入：contextWindow / inlineWakeMessages / wakeFoldOld / wakeMessageLimit / wakeRecentLimit / wakeMaxChars。
  - buildWakeContext 读取 state.db inbox/outbox，生成【唤醒上下文】块并注入 drainInbox prompt。
- 会话滚动 6 项已接入：rolloverEnabled / rolloverContextTokens / rolloverTurns / rolloverSummary / rolloverKeepRecent / rolloverSummaryMaxChars。
  - onSessionEvent 记录 contextTokens/turns；turn/end 触发 pendingRollover + handoff；下次 drainInbox 时 completeRollover 建新 session 并更新 conversations.session_id；handoff 只注入一次。
  - 旧配置 rolloverEnabled=true, tokens=500000, turns=40, keepRecent=6, summaryMaxChars=500, minTurns=3。
- 字段 272 → 284；17 标签；测试通过；热重载后 QQ connected=true，check-all 9/9。

## 下一步

1. 接入真实 SnowLuma 连接并在隔离环境验证（切换前不启用真实 QQ）。
2. 完成角色、人格、记忆、对齐的写入与注入逻辑，而不只是只读加载。
3. 完成日记生成、补写和统一 QQ 推送。
4. 完成梗百科自动预查和反馈工具。
5. 将桌宠、语音、B站、绘图迁入对应模块，删除冗余功能。
6. 对真实旧数据做迁移预检确认、复制、校验；最终切换前等用户确认。

## 重构 W0/W1/W3 + 向量记忆

- 插件保持关闭；W0 产出 docs/W0-REFACTOR-BASELINE.md。
- 空白标签隐藏：characters / watch / extensions / painter（17→13 可见标签）。
- 全部参数接回 allParamsSearch()。
- 新增 vector-memory-runtime.js：state.db inbox → vector records → embedTexts → writeVectorIndex → rankVectorMemories → prompt 向量召回。
- memory 模块新增 vectorStatus / vectorMaintain / vectorRecallAsync；QQ drainInbox 异步调用 vectorRecallAsync（失败回退 lexical）。
- API 新增 GET/POST /vector-memory（maintain / rebuild）。
- 记忆页新增向量记忆状态卡与「立即整理 / 重建索引」按钮。
- schema 284 → 292：补回 memoryCard.injectMaxChars.qq/bili、includeQqInBili、maxRecords；vectorMemory.packShareUrl/packSharePassword/packShareDir/discoveryFile。
- 测试通过（8 个核心测试套件）；插件仍关闭，未热重载。

## 角色/人格 + 记忆方式

- schema 292 → 301。
- 新增 persona.mode / role.maxInjectChars 默认值；memory.getPersonaText 按 full/split 注入并按上限截断。
- 角色页恢复显示：当前角色、角色列表切换、新建并加载角色、人格分层编辑（full/core/tone/daily/scene）。
- 新增 /characters、/persona API。
- 新增 memory.mode（narrative/vector）与 memoryCard.layers.* 6 个设置；注入逻辑按 memory.mode 切换叙事/向量召回。
- 测试通过；插件仍关闭。

## 人格卡去重精简（2026-12-25）

- initialPromptMaxChars 已从 2000 改为 0（config.json + settings-schema min=0），重启后确认运行时 0，prompt 不再截断。
- 删除 persona.full/tone 重复小规则（凶起来是演的、张嘴过一遍、不客服腔、适度～哦啦）。
- 合并「我的调性」总览中与「三、傲、呆、腹黑」重复的三条，保留详细语录。
- 删「别像 AI」前三条与 AI 味清单重复项；反鱼八股只留「同一句尾连续两轮不要重复」。
- persona.full 7300→6982 字（-318），模拟 buildQQPrompt 9464→9146 字，仍保留【QQ 消息】。
- 长期记忆 prompt 是 memory-card 自动生成文件，本次未动。备份 snapshots/manual-before-dedupe-20261225-121328。

### W2 完成：proactive 迁移

- proactiveTimer 的 setTimeout 随机延迟改为 proactiveNextAt + background-scheduler 60秒检查。
- scheduleProactive 只计算 nextAt；startProactiveTimer 注册 qq:proactive 任务。
- 测试通过；插件仍关闭。
- W2 基础项完成（settings-registry、background-scheduler、prompt-blocks、PAGE_VIEWS、session-manager、旧 TABS 清理）。

## 诊断页视图

- PAGE_VIEWS.diag 增加 diagnosticsView：体检按钮、通过数、模块状态、检查详情、数据目录。
- 复用已有 moduleChecks/runCheckAll；测试通过；插件仍关闭。

## notify 后端

- 新增 lib/advanced/notify.js：读取 bili.config.notify，支持 none/qq/webhook/command/desktop。
- 新增 POST /notify/test；诊断页新增「测试通知」按钮。
- notify.type/url/template/cmd/args 现在有实际发送路径；测试通过。

## engine.mode 与 diary.enabled

- engine.mode=machine：backgroundTasksAllowed 一律 false（后台任务停）；turn/end 后给 conv.data 标 pendingRollover，下一轮换新 session。
- diary.enabled：vendor commands/diary.mjs 读取 config.diary.enabled；runBili 已指向新 bili.config，因此该字段已生效。
- 测试通过。

## 剩余字段收尾

- 按确认从设置页移除 autoReplyCheckMs、maxWakeConfigReminders（旧版无后端/新插件无对应流程）。
- diary.push 接入新日记生成后的 notify 推送（读 bili.config.diary.push，发送后返回 notified）。
- 字段 352 → 350；测试通过。

## W7 实机验收（用户确认后重新启用）

- @local/surfcore-unified 已重新启用（applied）。
- API：moduleCount=8，QQ connected=true，check-all 9/9。
- schema：17 tabs（15 visible / hidden extensions,painter），350 fields。
- 设置页 UI：15 标签可见；目的页新字段可见（ownerUin/promptMaxChars/carrier/idleThresholdMs 分钟控件）；记忆页向量状态卡可见（服务可用，记录 45 / 已索引 2241 / 待编码 0 / bge-m3）。
- 插件当前为启用状态。

## 语音音色选择恢复

- voice 模块新增 listVoices：请求本地 TTS `/v1/voices`（10 个音色，默认 klee-gsv）。
- API 新增 GET /voice/voices、POST /voice/preview。
- 语音页 voice.defaultVoice 改为动态 select（音色 id + desc）；新增「本地语音 · 音色选择与试听」卡片、刷新音色、试听当前音色。
- 热重载后验证：voices ok=true count=10 default=klee-gsv current=klee-gsv，QQ connected=true。
- 音色下拉从高级设置移到「本地语音 · 音色选择与试听」卡片内；fieldRow 跳过原 defaultVoice 字段避免重复；实机确认下拉显示。
- 音色名称改用原版 LOCAL_VOICE_NAMES（小鲸鱼（初始）/德丽莎·合训/可莉·合训/满穗·合训/布洛妮娅·合训/十二岁·云端/火花/C 版音色·初训/C 版音色·重训/花颜·备用女声），按 LOCAL_VOICE_ORDER 排序。

## 最终方案执行：阶段1 向量一致性 + QQ 为主配置

- 向量诊断：records 45 全部在 index 中；index 2241 有 2196 stale。备份到 memory/vector-backup-20261224-031747。
- vector-memory-runtime 增加 stale/missing/consistent 状态；维护检测 stale 时清旧 index 重建。
- 热重载后向量状态：records 45 / indexed 45 / pending 0 / stale 0 / consistent true。
- 补 applySettingsPatch 缺失的 top-level 保存：memory.mode、persona.mode、role.maxInjectChars、budget token 字段。
- 通过 settings API 保存 QQ 为主：memory.mode=narrative、injectMaxChars.qq=2000/bili=1000、layers.qqBudget=2000/petBudget=1000、includeQqInBili=true、maxRecords=2000。

### A+C 共享向量记忆

- vector-memory-runtime 摄入 `characters/<id>/bili/bili-memory.json` 的 entries（recordsFromBiliEntries），与 QQ inbox records 合并入同一索引。
- vectorRecall 加平台亲和权重：同平台 1.0 / shared 0.85 / 跨平台 0.55；topK=4 时跨平台最多 1 条。
- 热重载后维护：records 146 / indexed 146 / pending 0 / stale 0 / consistent true（含 B站过滤后 101 条新增）。

## 语音包安装更新（独立 installer 子模块）

- API 新增 GET/POST /voice/packs：list/install/start/stop/activate/remove/cancelInstall/test。
- 语音页新增「语音包安装与更新」卡片：显示 packsDir、voice-local/voice-cloud 状态、版本、安装/更新、启动/停止、刷新。
- 热重载后 /voice/packs 返回 2 个包：voice-local installed/running，voice-cloud installed/not running；/voice/voices 10 个，default klee-gsv。
- 语音包资源仍独立于插件本体（runtime 目录），云端语音包未做更新。

## 角色存档 / Token 快捷按钮

- memory 模块新增 snapshotsFor、snapshotCharacter、restoreSnapshot、deleteCharacter。
- /characters 新增 action=snapshot/restore/delete；charactersInfo 返回 snapshots。
- 角色页新增「立即存档」「角色存档」列表与回档按钮；非当前角色可删除（移到 characters/.deleted）。
- Token 额度页新增快捷操作（设为 ¥8 / 设为 8M / =QQ+B站+其他 / 只留总额度 / 清空总额）和用量进度条。
- 热重载后：chars=3 snapshots=9，QQ connected，check-all 9/9。

## 诊断日志

- 新增 lib/log-buffer.js：index.js log 写入最近 500 行内存环。
- 新增 GET /diagnostics/logs?lines=N；诊断页新增「最近日志」卡片 + 刷新日志。
- 热重载后日志接口返回最近 6 条（QQ connected / pet / B站分享 / core started）；check-all 9/9。

## 对齐页（简化版）

- 新增 lib/advanced/alignment-store.js：alignment.json 读写、links 添加/删除、QQ/B站 alignment brief 生成。
- API 新增 GET/POST /align（add/delete）。
- 对齐页新增已对齐身份表、手动添加（称呼/QQ/B站 mid/备注）、删除。
- 热重载后 /align ok，links=0 candidates=0，check-all 9/9。

## 收尾：A+C 混合召回 + 对齐候选/语音包离线导入

- narrative 模式现在也注入共享向量召回（buildQQPrompt / getVectorRecall / vectorRecall 去掉 vector-only 限制），QQ 叙事记忆为主 + 共享向量补充。
- 语音包 API 增加 inspectImport/startImport/cancelImport/deleteImportSource/deleteImportBackup。
- 对齐 store 增加 scanAlignmentCandidates/confirmAlignmentCandidate/rejectAlignmentCandidate；API action scan/confirmCandidate/rejectCandidate；对齐页加候选列表/扫描/确认/拒绝。
- 实际扫描最近 1000 条 QQ 消息：added=0，candidates 空。

## 最终整体回归验收（2026-12-24）

- 全部 10 个 test-*.mjs 通过（含 migration/importer）。
- overview ok / modules=8 / QQ connected=true / check-all 9/9。
- schema 17 tabs / 15 visible / 350 fields。
- vector records=150 indexed=150 pending=0 stale=0 consistent=true。
- characters=3 snapshots=9 packs=2 voices=10 alignLinks=0 alignCandidates=0 logs=5。
- QQ 为主配置持久化：memory.mode=narrative / qq=2000 bili=1000 / qqBudget=2000 petBudget=1000 / includeQqInBili=true / maxRecords=2000。

## 桌宠语音与 QQ 统一

- pet.init 在 vendor pet UI 加载后，通过 `petApiDshwe.voice.register` 注册 id=surfcore provider。
- synthesize 调用 `core.voice.synthesize`（与 QQ 共用本地 TTS、默认音色和超时），返回音频字节给桌宠播放。
- voiceEnabled=false 时保留桌宠内置语音；dispose 时 unregister。
- 热重载后日志确认 `[pet-voice] 桌宠语音已切到 surfcore TTS`，pet 状态 ready。

### 桌宠/QQ 语音 503 修复

- 根因：8765 被旧目录 `C:\Users\User\surfcore\state\voice-packs\voice-local` 的 voxd/GSV 进程占用（PID 42948→39904，GSV 33752→38532→44600）。旧 GSV 对新文本报 `gsv 合成失败 400 [Errno 22] Invalid argument`，缓存文本仍成功，造成“看似 TTS 在线但合成失败”。
- 处理：taskkill 旧 voxd/GSV 进程树 → `/modules/voice/reload` → `/modules/voice/start` 从新 runtime 启动（8765 PID 44804）。
- 验证：`/voice/preview` 新文本成功（118604 字节）；新增 `/pet/voice-test` 调用已注册的 surfcore provider 成功（92204 字节）。
- pet 状态 voiceProvider=surfcore / voiceRegistered=true；voice 状态 ready。

## B站作息调度已启用

- bili.scheduler.enabled=true（设置 API 保存）。
- 参数：windows 沿用 [08:00–12:00 wakes=1, 00:00–04:00 wakes=1]；maxWakesPerDay=3；maxVideos=3；minGapMin=20；skipChance=0.3。
- overview bili.state=ready / scheduler=true。
- 待补：B站扫码登录卡片（鱼/主人），目前新 client 无登录 UI；鱼 cookie 有效，主人 cookie 过期。

## B站扫码登录页已补齐

- 复制旧 bili-qr-login.mjs 到 lib/advanced，并适配新 dataDir（bili/credentials.json、owner-credentials.json、bili.config.json + reloadConfig）。
- API 新增：GET /bili/accounts、POST /bili/qr/start、GET /bili/qr/poll、POST /bili/qr/cancel、POST /bili/account/verify。
- B站页新增「B站 登录账号」卡片：鱼/主人账号状态、扫码登录、核查登录、二维码/扫描中/成功/过期/错号提示。
- 实测：accounts 读取成功；verify fish=有效（偷偷吃你家白饭 3200656），owner=过期（bili.cookie-expired）；qr/start 返回 data:image/png 二维码，poll=waiting，cancel ok。

## 手动刷一次 B站 + 动态 + 群分享

- bili_feed 选 BV1eP1gzJELx（大肥鱼列车人贩子 AI 短片），bili_debrief 深看并记观看历史。
- 修复 vendor/bili-tools/lib/outbound-guard.mjs 的旧绝对 import：复制 identity-guard.js 到新 src/，路径改 ../../../src/identity-guard.js。
- bili_share_dynamic 被沉默衰减（feedback.last 11-26，超过 7 天 → 有效分享 cap=0）拦下；按主人明确授权改用 bili_dynamic post 发文字动态（dyn_id=1285218085150654488）。
- qq_send_group_message 发到 100000002；群历史确认 message_seq=112560。

## 一键重启全部

- 概览「一键拉起全部」旁新增「一键重启全部」按钮，调用 POST /modules/restart-all。
- restartAll：逐个 reload 除 pet 外所有模块（pet vendor 的 petApiDshwe 同进程不能重复 provide，保留已加载 UI），等待 2 秒后 startAll。
- 修复 restart 后 voice 因旧端口未释放 pending：等待再 startAll，GSV 加载约 20–25s 后 ready。
- 实测：restart-all results 9/9 ok；等待后 9 模块全 ready，check-all 9/9；scheduler=true、QQ 为主设置、vector 一致均保留。

## 桌宠右键配图不能主动发修复

- 根因：vendor client 的配图菜单 /whisper 写死 `surface=web`，而当前桌宠 display=desktop；host requirePet surface 校验返回 pet-not-displayed，fireAction 只 console.warn，未写日志。
- 修复：createMenuActions 传 display，whisper URL 按 display 选择 surface（web→web，其余→desktop）。
- 验证：直接调用 publishWhisper(pet=main,image=吃白饭的大肥鱼) 成功返回「挨两句骂，照样乖乖干饭～」+ image；voice speak 成功。服务端 served pet-client.js 已含动态 surface。
- 用户反馈仍无效：确认只是文件更新、桌面桌宠窗口仍跑旧 JS（Electron helper 创建时间早于补丁）。set_bundle enabled true 没有真正 reload；改为 disable→enable 强制重载，新 Electron helper 10:03:08 启动，模块全 ready、check-all 9/9。
- 测试入口：/pet/whisper-test 已改为调用 vendor PET_SERVICE.debug.whisper（publishWhisper）；debug 也提供 state/sleeping 便于排查。
- 用户反馈仍无反应：发现桌面 helper 是另一份菜单代码（runtime/electron-helper/sprite/menu.js），本来就用 surface=desktop，浏览器 client 的 surface 修复对桌面无效。按用户要求直接移除「配图」子菜单（桌面 sprite/menu.js + 浏览器 pet-client-esm.js），只保留「对话」。再次 disable→enable 强制重载，新 Electron helper 10:08:19，9 模块 ready，check-all 9/9。
- 用户要求恢复配图：已恢复桌面+浏览器两份配图子菜单，并在桌面菜单点击时向 GET /pet/client-debug?msg=... 写 core.log（click whisper / post start / result）。再次 disable→enable，新 helper 10:11:00，check-all 9/9。
- 根因定位：desktop helper `showWhisperFromMenu` 调用 `S.markVoicePending()`，但 shared-core 没有这个函数/导出 → 点击瞬间 TypeError，后面的 postAction 根本不执行，所以没有日志。删除该调用（语音由 host 的 voiceTo=desktop 自动播），disable→enable，新 helper 10:20:37，check-all 9/9。

## 完全关闭 SnowLuma 后自动拉起实测

- 杀掉 3 组 SnowLuma node 进程树（根 43440/29376/43456）后 3000/3001 关闭、remaining=0。
- 调用 `/modules/snowluma/start` 后插件在 02:44:08 拉起新 SnowLuma（node PID 14932），02:44:10 QQ 自动重连 ws://127.0.0.1:3001。
- 验证：qq=ready / snowluma=ready 外部网关已连接 · 测试机器人 / qqConnected=true。

## SnowLuma 进程风暴修复 + 卡片 QQ 选择/手动打开 WebUI

- 根因：ensureSnowLumaStarted 用 OneBot HTTP 3000 判活；QQ 未加载时 3000 不开但 WebUI 5099 活着；QQ 15s reconnectTimer 又反复 snow.start→ensure→spawn，堆到 58 个 node。
- 修复：ensure 改用 runtime.json webuiPort 5099 判活 + single-flight；删除 QQ 模块 reconnectTimer/scheduleSnowRetry，交给 SDK reconnect；adapter 增加 onOpen/onClose 同步 connected；core.qq.status() 动态读取 snow.status。
- 新增 lib/snowluma-onebot.js：从 config/onebot_<uin>.json 枚举候选 QQ、ws/http 端口/token（token 不返回给 UI）、在线状态；API /snowluma/qq-candidates、/snowluma/connect-qq（校验 uin）、/snowluma/open-webui（手动打开 5099）。
- SnowLuma 卡片新增：QQ 连接状态、QQ 候选下拉、刷新 QQ 列表、连接所选 QQ、打开 SnowLuma WebUI 按钮；WebUI 在线但 QQ 未加载时显示 pending。
- 验证：kill SnowLuma→reload QQ 只 spawn 一次（5099 listening，2 node），20 秒后仍 2 node，started 日志 1 次；autoStartSnowLuma 已恢复 true；11 测试全部通过。

## QQ 私聊延迟修复：catchUpHistory selfId 过滤

- 根因：catchUpHistory 用 config.qq.selfId/account 过滤 self 消息，但两者都没配置；self-identity.json 里的 userId 没被读取。重连补历史时把机器人自己的历史回复（history:true）当新私聊入队，消耗 wake 配额。
- 修复：loadSelfIdentity 保存 get_login_info.user_id 到 selfUserId；catchUpHistory 自己用 get_login_info / self-identity.json 兜底取 selfId，拿不到 selfId 就跳过补捞；onSnowEvent 也从事件 self_id 记录；额外过滤 post_type=message_sent。
- 验证：强制 plugin disable→enable 后日志 `history catchup private:100000000: +0`，不再新增 self 私聊行；QQ 仍 connected=true、3001 一条 ESTABLISHED。
- 用户确认后的参数调整：私聊直通（evaluateWakeGate 中 private 跳过 maxWakePerMinute/maxWakePerHour；tokenGuard 每日额度仍生效）；群聊 maxWakePerMinute 2→5（settings 接口保存并重载生效）。
- gate 验证：private 同分钟 10 次仍 wake=true；group 第 5 次后返回 wakeRateMinute，4 次通过；重载后 catchup +0、qqConnected=true、9/9 ready。

## 主动搭话状态持久化修复

- purpose 跨天 bug：purposeTick 在 `st.day !== today` 时只改内存不写盘，下一 tick 又重读旧 day 并重置 nextFireAt→永远不到点。修复：跨天重置后立即 writePurposeState。验证 day 从 2026-12-23 → 2026-12-24，nextFireAt=2026-12-24 12:42:03。
- proactive 内存 nextAt bug：proactiveNextAt 仅内存，reload 重置为 now+30~90min。修复：scheduleProactive 读写 state.kv `qq:proactive:nextAt`，过期/缺失才随机，成功设置写回。验证 nextAt=2026-12-24 13:16:58，reload 后保持同值。
- 其它定时器审计：bili 作息/分享/动态、diary lastAutoDate、token 日用量均有 state.kv/文件持久化；发现 diary 只在 HH:MM 那一分钟检查，若插件该分钟不在运行会错过当天（无补跑）。
- diary 漏跑修复：新增 diaryScheduleDue(now,time,lastAutoDate) → 过了 diary.time 且当天未生成就到期，可当天补跑；失败后 5 分钟内不重试（kv diary:lastAutoAttemptAt）。新增 tests/test-diary-schedule.mjs，12 测试全过；重载后 diary:lastAutoDate 仍 2026-12-23（12:16<22:00 未提前生成），9/9 ready。

## 主动搭话实测

- 临时设 probability=1、idleThresholdMs=1、nextAt=now+30s、最新会话临时指向 private:100000000；reload 后 60s tick 触发，outbox 54 state=sent，文本「在干嘛呀？刚闲下来顺手冒个泡～最近有没有啥新鲜事，说来听听呗😄」，qq:proactive:lastAt 写入。
- 测完已恢复：probability=0.15、idleThresholdMs=900000、原 nextAt=13:16:58、原 conversations updated_at；reload 后 9/9 ready、qqConnected=true、pending=0。

## 豆包工具消失修复（qq-tool-restrict 快照问题）

- 症状：QQ 模型说“没带画笔”，但 doubao_paint/doubao_ask/doubao_status 实际已注册（当前 Agent 工具列表里都有）。QQ 会话日志里 03:23:29 一次 tool-registry 更新移除了 41 个工具，包括 doubao_* 和 bili_*。
- 根因：qq-tool-restrict.apply 只在 apply 时取一次 ctx.tools.getAll() 的 visible，再 restrict({allow})。如果当时 painter/bili 工具还没注册，allow 快照就不含它们；之后工具注册了也不会重新计算，restrict 就把它们从 QQ 会话工具列表里移除。
- 修复：qq-tool-restrict 监听 tools/change，refreshRestrict 先撤旧 restrict → 重新 getAll 完整 visible → 按白名单重建 restrict（refreshing 防重入）。已落盘并 node --check 通过。
- 注意：plugin_manager 返回 restart-required (unmanaged-plugin)，运行中实例未热重载；需要重启 DSH 后生效。

## 豆包绘图/图片发送/括号旁白修复（参照原版）

- selfId 遮蔽 bug：catchUpHistory 外层算的 selfId 被 for 循环里旧的 `const selfId = config.qq.selfId/account` 遮蔽为空，导致自回复（message 108 等）仍被 history catchup 入队。已删除内层旧行，使用外层 get_login_info/self-identity 解析出的 selfId。
- 移植原版 src/qq-send-fallback.js → lib/qq-send-fallback.js；turn/end 的 autoReplyFallback 发送前走 stripPurposeMemo + shouldFallbackSend，`（没有新消息，不重复回复）` 等括号内心戏不再发 QQ，inbox 标 done(error=internal thought filtered)。
- 原版有 qq_paint：直接出图并按 QQ image 段发回当前会话。新插件之前只暴露 doubao_paint（只返回本地路径），模型只能乱发 Markdown 路径。
- 新增 qq_paint 工具：调用 doubao_paint → 校验 agents/doubao-images 内文件 ≤12MB → base64:// image 段直接 send_private_msg/send_group_msg；可选 caption/count(1~3)/timeout_ms；发送成功设 toolSent/ inbox done。若本轮还没发等待，自动发「画着呢，稍等一下～」。
- qq-tool-restrict 白名单：移除 doubao_paint / doubao_status，加入 qq_paint，保留 doubao_ask；buildQQPrompt 新增【画画】提示：先发等待再 qq_paint，成功后不要发 Markdown 路径。
- 新增 tests/test-qq-send-fallback.mjs，13 测试全过。plugin_manager 仍返回 restart-required(unmanaged-plugin)，需要重启 DSH 生效。
- 补充：原版有画画 qq_paint + 豆包问答 qq_ask 两个入口；新插件保留 doubao_ask（在 QQ 白名单，前面 11 次误调也都成功返回文字），画画改走 qq_paint。buildQQPrompt 无条件加入【画画】和【豆包问答】提示：文字问题用 doubao_ask 后转述，画图用 qq_paint，两者不要混用。

## qq_paint 参考图 refMessageId（对照原版补齐）

- 新 qq_paint 之前缺 refMessageId，只做文生图。已补：参数 refMessageId；从当前会话 inbox 按 message_id/row id 找消息 → payload.images URL → fetch 下载（最多2张、≤12MB、magic/content-type 校验）→ 写 agents/doubao-images/ref-<ts>-<i>.<ext> → 传 doubao_paint 的 ref_images。
- 原版流程：/api/paint 的 refMessageId → findMessageMedia → fetchMediaData(media.slice(0,2)) → 写 AGENT_IMAGE_DIR/ref-* → runDoubaoPaintCli(prompt,180000,refFiles) → JSON payload refImages。
- prompt 的【画画】补：对方发图让照着画/P图时传 refMessageId；【豆包问答】提示也保留。13 测试全过；需要重启 DSH 生效。

## 白米人格卡定档整理（仅人格文本）

- 改 persona.full.md / tone.md / daily.md / persona.md；改前备份在 snapshots/manual-before-plan-20261225-111758。
- 旧工具名更新：qq_send_message / qq_send_poke / qq_list_stickers / qq_send_sticker / qq_get_sticker_image / qq_sticker_note / qq_memory_* / mcp__web-search-safe__web_search|web_fetch；删除 hasMedia、atUserId、qq_get_message_images 的 key 参数、OWNER_INTENT。
- 删除全部角色扮演相关（含示例、RP 括号动作、出戏）并重编号章节。
- 自称统一为按语境：本鱼大多数，偶尔我/人家/本鲸鱼/白米，得意时可本小姐，演戏/开玩笑可本尊/本大人。
- 合并重复红线/AI味/说前过一遍/潜水/叫停等；新增「## 二、我的调皮」（同一性格不同强度，不换性格）、「我的真实反应」「像人一点的正反例」「反鱼八股」；保留原三档与雌小鬼语料库原文。
- 提高雌小鬼语料库和表情包使用频率文案（不改插件频率参数）。
- persona.full.md 6569→7300 字（净增约731）。memory reload 成功，/api/persona 含新文本，9/9 ready，qqConnected=true。

### W2 清理：旧 TABS / otherView

- client.js 删除旧 12 项 TABS fallback、otherView、tab==="other" 分支、exports.TABS。
- schemaTabs 仅来自 schema.tabs（未加载时为空，加载后显示）；test-client-load 更新为断言 TABS 不存在。
- 测试通过；插件仍关闭。

### W2 续：prompt blocks / 页面注册 / session manager

- 新增 lib/prompt-blocks.js：buildQQPrompt + promptStaticFingerprint 从 qq.js 抽出，qq.js re-export 兼容。
- client.js 新增 PAGE_VIEWS 注册表，schemaTabView 的 memory/characters/watch/diary/knowledge/all-params 特判收敛为页面注册。
- 新增 lib/session-manager.js：rollover queue/complete 从 qq.js 抽出，通过依赖注入 core/dsh/preset/recent/closure。
- 测试通过；插件仍关闭。

## 观看历史页

- memory 模块新增 watchHistory（读 active 角色 bili/watch-history.jsonl）。
- 新增 GET /watch-history。
- 观看历史标签恢复显示，页面含统计（今天/深看抽帧/不同视频）、搜索、列表。
- 可见标签 15，字段 301；测试通过；插件仍关闭。

## 1–3 项：wait.mode / inject.mode / peakOffload

- 补回 socialV2.wait.mode：bridge 时 prompt 最前加“不要调 wait，说完结束回合”硬说明。
- 补回 socialV2.inject.mode：incremental 时同一 session 且静态指纹未变才发动态段；首轮/rollover/静态变化强制全量；记录 injectSessionId/injectStaticHash。
- 补回 socialV2.cost.peakOffload：background-gate.js 本地 9–12、14–18 闸门；purposeTick、proactiveTick、bili checkSchedule、listenerTick 已 gate；用户主动消息不受影响。
- 字段 301 → 304；测试通过；插件仍关闭。

## 目的页面字段补全

- 补 9 个 purpose 原版字段：ownerUin、materialWindowHours、biliWindowDays、maxMaterials、minMaterials、maxCandidates、maxAttempts、promptMaxChars、carrier。
- 字段 304 → 313；purpose 共 16 字段；测试通过。
- 待确认：idleThresholdMs / retryMs 原版用分钟控件显示、配置存毫秒，是否做单位转换。
- 已按确认实现：schema 字段加 scale:60000，client 显示/编辑用分钟，保存换算毫秒；补 idleThresholdMs、retryMs。字段 313 → 315；测试通过。
- 补 memoryCard.fullMaxBytes（GB 控件，scale=1024^3，step 0.5，0=不限）；字段 315 → 316；测试通过。

## Token 额度补齐

- 恢复 budget.biliCny / otherCny；新增 totalTokens / qqTokens / biliTokens / otherTokens。
- config normalize 支持四档 token 限额；core.budget.status 增加 tokenLimits/tokenRatios，并把 token 超限加入 blocked。
- 字段 316 → 322；更新旧测试断言；测试通过。

## 一次性补字段（322 → 352）

- memoryCard 补 4：minOwnerImportance / fullMaxRecords / fullMarkdownMaxBytes / sharing
- vectorMemory 补 14：provider/model/modelSpace/cloudModel/cloudModelSpace/packId/packLinks/serviceUrl/token/minScore/injectMaxChars/batchSize/maxEmbedPerTick/timeoutMs
- QQ/BILI 补最后 12：autoReplyCheckMs、backlogMaxSessions、maxWakeConfigReminders、engine.mode、share.via、diary.enabled/push、notify.type/url/template/cmd/args
- 已接后端：backlogMaxSessions（catchUpHistory 限制会话数）、share.via（分享 prompt）
- 尚未接后端：autoReplyCheckMs、maxWakeConfigReminders、engine.mode、diary.* / notify.*（7）
- 字段 352；QQ/BILI 非排除字段缺 0；memoryCard/vectorMemory 缺 0；alignment 4 项是内部 config 非原 UI，未放空开关。

## W2 起步：settings-registry

- 新增 lib/settings-registry.js（getSettingsSchema/getVisibleSettingsTabs/getSettingsFieldsByTab/findSettingField）。
- api.js settings/schema 改为从注册表读取；测试通过。
- 仍未做：后台任务统一调度注册、prompt block 拆分、session manager。

### W2 第二步：background-scheduler

- 新增 lib/background-scheduler.js：统一 every 调度、自动 backgroundTasksAllowed 闸门、异常日志。
- memory 的 memoryCard / vector 定时器已接入调度器（peakOffload 自动生效）。
- 测试通过；bili/qq 定时器尚未迁移。

### W2 第二步续：bili/qq 定时器迁移

- bili schedulerTimer/listenerTimer 迁移到 background-scheduler（bili:scheduler / bili:listener）。
- qq purposeTimer 迁移到 background-scheduler（qq:purpose）；proactiveTimer 随机延迟保持现状。
- 测试通过；插件仍关闭。

## QQ 标签手动换会话按钮（2026-12-25）

- QQ tab 顶部新增「手动换会话」卡片（scu-card/scu-table 同旧插件风格）：显示会话 key、上下文 token、轮数、上次回复，每行「换个新会话」。
- 点击先 confirm：「给「label」换一条新会话？换完她会带一段交接接着聊；旧会话仍归档在 DSH 里，不会丢。」
- 新 API：GET /api/qq/conversations；POST /api/qq/session/reset {key}。
- qq.js 新增 manualRollover(key)：生成 buildHandoffBlock → completeRollover 建新 session → 清 injectSessionId/hash 强制完整注入 → 尝试 workspaceController.archiveSession 旧 session。
- test-core 增加 API 列表/重置/新 session/交接/归档断言；13 测试全过。需要重启 DSH 生效。

## B站作息调高到 10 条/天（2026-12-26）
- bili.config.json night: windows [06:00-08:00 wakes1, 15:00-17:00 wakes1]; maxVideos 3→5; skipChance 0.3→0; maxWakesPerDay 3; minGapMin 20.
- 依据最近7天QQ活跃度：09-14、21-22 忙，06-08、15-17 闲；两窗口各5条=10条/天。
- 通过 /api/settings biliConfig patch 写入并 reloadConfig，无需重启；今天 00:00 已用1次，06:00/15:00 仍可跑。

### B站作息按 token 闲时重排（更正，2026-12-26 00:07）
- token 高峰：工作日 9-12、14-18（×2）；其余时段/周末全天为闲时。
- night.windows: 06:00-08:00(w1), 12:00-14:00(w1), 18:00-20:00(w1), 22:00-24:00(w2) → 5 次唤醒/天。
- maxVideos=2 → 5×2=10 条/天；maxWakesPerDay=5; minGapMin=20; skipChance=0。
- 今天已用旧 00:00 窗口1次，剩余4次=8条；明天起完整10条/天。此前按QQ活跃度排的15-17窗口是高峰，已废弃。

## 桌宠内嵌语音输入（2026-12-26）

- client.js 新增 PetVoiceOverlay：页面内全局 Ctrl+Alt+Z（DSH 窗口焦点内）；固定右下角 🎤 按钮。
- 流程：按热键→提示音(880Hz 短 beep)→桌宠气泡 🎤 在听…→VAD 检测；连续1s静音自动停；提示音后3s没说话直接取消（不提示没听清）；停后气泡「收到，容我想想」→ 转写 → /api/pet/chat → 气泡回复 + vendor voice/speak TTS。
- lib/api.js 新增 POST /api/pet/voice/transcribe：base64 webm→ffmpeg 16k mono wav→ASR 8768→text。
- 不新增插件，不启用旧 voice-input 守护；不经过 QQ。
- 需要重启 DSH 生效。

## 桌宠语音输入改后台全局热键（2026-12-26）

- 桌宠 Electron helper main.js：注册系统级 globalShortcut Ctrl+Alt+Z（仅 BRIDGE 非 APP_MODE）→ petWindows 主窗口 webContents.send('pet-voice:hotkey')；before-quit 注销；session 权限只允许 pet 窗口使用 media。
- preload.js 新增 onVoiceHotkey / voiceApi；main.js 新增 pet:voice-api IPC 代理，允许 transcribe 与 pet/chat 两个 SurfCore API。
- 新增 helper 内部 pet-voice.js（index.html 在 renderer.js 后加载）：在 helper renderer 内预热麦克风，热键→提示音→桌宠 showWhisper 气泡「🎤 在听…」→VAD（1s静音停，3s没说话静默取消）→气泡「收到，容我想想」→transcribe→pet/chat→showWhisper 回复；不调用 TTS/voice/speak。
- client.js 不再挂载 PetVoiceOverlay 到 shell.overlay（DSH 界面不再显示语音 UI，也不再 window keydown/TTS）。
- 需要重启 DSH 生效（helper main/preload/renderer 重新加载）。

### 桌宠语音：最终回复恢复正常 TTS 路径
- pet-voice.js 的 handleRecorded 不再直接 showWhisper(reply)：改为 POST BASE/broadcast?pet=<id>&surface=desktop，让 vendor applySayLeaf 走正常 say（气泡 + S.playSayVoice TTS）。
- 「🎤 在听…」「收到，容我想想」仍用 showWhisper 直接显示，不朗读。广播失败才 fallback showWhisper(reply,20000) 无 TTS。

### 桌宠气泡优先级：对话/语音状态优先于任务完成
- helper sprite/bubble.js renderBubble: whisperOn ? whisper : workTerminal ? work : balance : work.
- vendor pet-client-esm.js / lib/client.js decideBubbleSlot: todo > whisper > work-terminal > balance > work（源码 bubble-slots.ts 同步）。
- 正常跑任务（无 whisper）仍照常弹任务完成；只有语音/回复占用时，work-terminal 暂时让位（10s 过期则不补）。

## 群聊/私聊自动搭话：真实会话 + 目的轮换（2026-12-26）
- qq.js purposeTick/proactiveTick 不再 generatePurposeText 独立 session；改用真实 conv.sessionId 的 synthetic pending（inboxId:null, proactive 元数据）。
- 复用 onSessionEvent turn/end：toolSent 或 fallback 发送成功后 commitProactiveOutcome；toolSent 不重复 fallback。
- 新增 PROACTIVE_PURPOSES(group/private)、choosePurpose(排除 lastPurpose)、buildProactivePrompt(场景+当前时间+上次目的+本次目的+上次内容+防重复，不注入聊天上下文)。
- proactiveTick 用 qq:proactive:meta:<key> 存 lastPurpose/lastText；purposeTick 复用 purpose-outreach.json 的 lastPurpose/lastText，成功后 countToday/nextFireAt 等更新。
- 两个 tick 都做 pending 互斥 + pendingRollover 先 completeRollover；旧 generatePurposeText 保留但无调用。

## 桌宠/日记：套用 QQ 阈值 rollover + 增量注入（2026-12-26）
- 新增 lib/rollover-support.js：contextTokensFromEvent / recordTurnForRollover（QQ 同阈值：500000 tokens 或 40 turns，minTurns3），handoff 可选。
- prompt-blocks.js 新增 promptStaticFingerprintFor(platform) + buildStaticPromptSections；QQ 原函数未动。
- pet.js：kv pet:chat:state (sessionId/turns/contextTokens/pendingRollover/pendingHandoff/injectSessionId/injectStaticHash/recent)；ensurePetSession 阈值 rollover + archiveSession + 桌宠 buildHandoffBlock 摘要；增量注入。
- diary.js：kv diary:session:state；ensureDiarySession 阈值 rollover + 归档（无 handoff）；增量注入。
- QQ 不动。注意：reload API 不重载 ESM 代码；必须重启 DSH 生效。reload pet 曾导致 vendor host service 冲突，重启恢复。

## 自动搭话：等待回复 + 目的按新鲜度过滤（2026-12-26）
- qq.js 加 autoTalkState(key)：比较 messages 最后入站与 outbox state=sent 最后出站；lastOut>lastIn → 自动搭话跳过（proactiveTick/purposeTick 都调用）。
- PROACTIVE_FRESH_MS=30min；fresh 时全部目的可选，否则排除 CONTEXT_PURPOSES（接当前话题/回扣旧事）。
- choosePurpose 支持 lastPurposes 最近3个去重；commit 成功时写 lastPurposes（proactive meta 与 purpose-outreach 都写），context 目的写 lastContextAt。
- buildProactivePrompt 加“这是主动搭话不是回复旧消息”“不把历史旧聊天当当前话题”“非回扣目的不要引旧人名/邮件/旧梗”；context 目的+新鲜时才加“可接最近30分钟入站消息”。
- 需重启 DSH 加载。

## 启动优化（2026-12-26）
- workspace.json: 目的机制 332 个未归档 session 全部加入 archivedSessionIds（总721，purpose 338/338）；备份 workspace.json.bak-before-purpose-archive-20261225182653。
- session_projcache/sessions: 338 个 purpose 缓存（1.35MB）移到 storages/session_projcache-purpose-backup-20261225182946；剩余 416 json。
- qq.js 删除未调用的 generatePurposeText / purposePending 死代码及 guard。
- client.js: loadVendorPetUi 改为 requestIdleCallback（timeout 2000）首屏后加载，不改变功能。
- 未动：插件禁用（需确认）、runtime 语音模型大文件。

## QQ 收藏表情动图发送修复（2026-12-26）
- qq_send_sticker: image data 加 subType:1 + summary:desc，SnowLuma image.toSegment 会传 sub_type:1（之前缺省0普通图片→静态首帧）。
- 需重启 DSH 生效。

### 表情包提示词（2026-12-26）
- buildQQPrompt 的【表情包】改为“情绪合适可以多用，由模型自己判断；不要连续发/刷屏，同一轮最多1张，上一轮刚发过先不发”。
- 不加程序冷却/硬限制。

## 表情包混合注入（2026-12-26）
- buildQQPrompt 新增 stickerCatalog 选项：首轮/哈希变化才注入精简列表 `no. desc｜usage`（25条约777字符），短提醒每轮常驻。
- qq.js drainInbox: conv.data.stickerInjectSessionId / stickerInjectHash 控制每 session 仅首次（或列表 hash 变）注入；成功后记录。
- qq_list_stickers 返回精简为 no/desc/usage/emotion；query 仍匹配 usage。
- 当前两会话无 stickerInject 字段，重启后下一条入站消息各自注入一次。

## voice 配置实时读取修复（2026-12-26）
- voice.js: defaultVoice/ttsUrl/asr.url/asr.enabled 改为 currentX() 实时读 coreRef.config.voice（之前 init 缓存导致设置保存后仍用旧音色）。
- 隔离测试：改 config.voice.defaultVoice 后 status().voice/listVoices().current 立即变化。
- 仍需重启 DSH 加载修改后的 voice.js。

## 桌宠语音：麦克风改为按热键打开（2026-12-26）
- pet-voice.js 删除启动 1.5s 预热 getUserMedia/ensureAudio。
- 新增 openMic() 每次热键 getUserMedia+AudioContext+Analyser；提示音用独立短命 AudioContext。
- finishRecording/取消/异常 调用 releaseMic(sess)：track.stop() + audioCtx.close()，micOpen=false。
- mock 验证：boot gumCalls=0；热键后 1；3s 无语音取消后 idle/micOpen false/tracksStopped=1。
- 需重启 DSH 生效。

## 豆包驿站按钮白底白字修复（2026-12-26）
- C:\Users\User\.dsh\profiles\desktop\node_modules\dsh-doubao-dock\client.js CSS 末尾追加：普通 .dbd-btn 用 --dbd-panel + --dbd-ink + --dbd-line；主按钮保持 --dbd-ink 背景/--dbd-bg 文字，disabled 不降透明度；补 hover/focus-visible。
- 备份：C:\Users\User\AppData\Local\Temp\scu-doubao-dock-backup-20261226-152215\client.js（262525B）。实际入口是 package exports ./client, 不是 dist/doubao/client.js。
- 浏览器自动验证因环境进程限制未跑通；已通过 node --check 和 CSS 补丁标记检查，未改后端/配置。

## 豆包驿站白按钮补充修复（2026-12-26 15:29）
- 截图确认「一键签到」/「同步在线模型目录」等主按钮仍白底白字：上次只改普通 .dbd-btn，没处理 .dbd-btn-primary 依赖宿主 --dbd-ink/--dbd-bg。
- 进一步改 client.js CSS：主按钮固定 #111215 背景白字（暗色主题 .dbd-btn-primary 用 #e6e6e6 背景 #1c1d21 字），包含 disabled/hover，避免白色按钮无字。
- node --check 通过；需重启 DSH 生效。

## SurfCore「模型」设置页（2026-12-26 17:xx）
- 新增 lib/model-sync.js：MODEL_SYNC_TARGETS（前台:qq-private/qq-group/pet-chat；后台:diary/bili/qq-proactive/qq-purpose），normalizeModelSync/modelForTarget/syncSummary。
- config.js 增加 modelSync 默认与规范化；settings-schema.js 在 overview 后插入 `model` tab（模型），现共 18 tabs。
- api.js: GET/POST /dsh-surfcore-unified/api/model-sync（action all/partial/sync，写 config + 热读）；client.js 新增 modelView（provider/model 输入、前台/后台勾选列表、底部「全部同步」「部分同步」按钮）。
- adapters/dsh.js: prompt(sessionId,input,{model}) 先 selectModel；新增 selectModel。bili/diary/pet/qq 调用 prompt 前按 target 模型同步。
- 注意：DSH sessionController.selectModel 同时保存 DSH agentDefaultModel（已有实现），未来可再评估是否避免污染场景。
- 测试 test-model-sync.mjs / test-model-sync-api.mjs 通过，原 13 个测试通过（更新 test-settings-schema tab 18 断言）；需重启 DSH 生效。

## 模型页 provider/model 改为下拉（2026-12-26）
- api.js 新增 GET /dsh-surfcore-unified/api/models：用 ctx.get('llm').listProviders()/listModels(p) 返回 providers+models；当前 config.modelSync 的值若不在列表会兜底补入；llm 取不到返回空列表不报 500。
- client.js 模型页 provider/model 从输入框改为 select 下拉；切换 provider 自动选中该 provider 第一个 model；无数据时提示。
- 测试更新 test-model-sync-api.mjs（模型列表/兜底），全量通过。需重启 DSH。

## 豆包绘图插件 CDP 端口自动匹配（2026-12-26）
- 原因：豆包进程以 --remote-debugging-port=9222 运行，dsh-doubao-painter 配置默认 9225，连不上导致 QQ 私聊 qq_paint→doubao_paint 失败。
- lib/bridge.mjs 新增 doubaoProcessPorts()（读取运行中 Doubao.exe 主进程命令行 --remote-debugging-port）与 discoverCdpPort(preferred)（配置端口→进程声明端口→9225/9222/9223/9229/9333）；DoubaoBridge.connect() 先用发现端口并回写 this.port。
- lib/index.js doubao_status 用 discoverCdpPort 并显示实际端口。
- 实测：doubaoProcessPorts=[9222]，discoverCdpPort(9225)=9222，DoubaoBridge.connect() 成功连聊天页。备份：%TEMP%\scu-doubao-painter-bak-171833。需重启 DSH。

## 豆包画画根因（2026-12-26 17:34）：SurfCore 自己的 vendor 绘图模块才是 QQ qq_paint 实际用的
- QQ qq_paint → tools.get('doubao_paint') 拿到的是 SurfCore lib/modules/painter.js 从 vendor/doubao-painter 注册的旧副本（config 写死 cdpPort 9225），不是 node_modules/dsh-doubao-painter（我先前改的）。所以改 node_modules 无效、diag 不落盘。
- 豆包驿站（dsh-doubao-dock）默认用 --remote-debugging-port=9222 启动豆包（DEFAULT_BRIDGE_PORT=9222），与画家旧配置 9225 不一致。
- 修复：把已改（discoverCdpPort/doubaoProcessPorts + connect 自动发现）的 lib/bridge.mjs,index.js 复制到 surfcore-unified/vendor/doubao-painter/lib/（原文件与插件原版 hash 相同）；lib/modules/painter.js PAINTER_CONFIG.cdpPort 9225→9222；profile cordis.patch.yml dsh-doubao-painter cdpPort 9225→9222（备份 .bak-before-painter-port-9222）。
- 实测 vendor bridge discover=9222, connect OK；test-modules/contract 通过。需重启 DSH 生效。

## 模型同步语义修正（2026-12-26 17:5x）：改为点同步立即热加载一次
- 用户要求：点「全部同步/部分同步」后立即把统一模型应用到会话（热加载）；之后不再每轮强制 selectModel，手动改的模型保留到下次点同步。
- 实现：lib/model-sync.js 新增 applyModelSync(core,{provider,model,targets})：枚举 QQ conversations（state.listConversations 新增）、pet kv、diary kv + sessionController.list 前缀兜底、bili 今日 session/listen；逐 session ctrl.selectModel。返回 {applied,failed}。
- lib/api.js POST /api/model-sync：action all/partial 保存配置后 await applyModelSync 并返回 apply 统计；client.js 提示「已同步：已应用到 N 个会话」。
- 删除 qq/pet/diary/bili 中所有 modelForTarget/takePendingModelSync per-call 强制代码；dsh.js prompt 不再带 opts.model（保留 selectModel 方法）。
- tests: 新增 test-model-sync-apply.mjs；全部16个测试通过。需重启 DSH 生效。

## 模型同步失败 1 个会话解释（17:53）
- 重跑 POST all 得到 failed: session-bili-listen "session not found"（B站监听会话尚未创建，按需创建）。其它 9 个会话 applied。
- 修：applyModelSync 先 ctrl.list 拿已有会话，diary/bili 只按列表里的前缀枚举；list 不可用时才按约定 id 兜底（今日 bili、bili-listen）。

## B站互动迁移（2026-12-26 晚）
- 范围：搭话（顺其自然，不催）、每日动态（18:00–07:00 随机 1–3 条普通文字动态，不分四类）、B站动态分享（1条/天随机）、QQ群分享（1条/天随机）、回复找我的人（旧规则，replyDaily=10）。
- bili.js: 新增 interactTick(core, now)（background.every bili:interact 60s；受 backgroundTasksAllowed + interact.enabled 控制）：
  - 每日动态 plan 存 kv bili:dailyDynamic:plan:<cycleKey>（count/times/sent），到点 prompt bili_dynamic post。
  - B站动态分享 plan 存 kv bili:shareDynamic:plan:<date>（at/sent），到点 prompt bili_share_dynamic。
  - 浏览 prompt 加“可顺手 bili_comment 搭话（root/parent+ta）”；state17 暂停时提示不要发评论。
  - promptBiliListener 对「评论回复」换成旧版回复规则 prompt；state17 当天跳过；listenerTick 增加 interact.enabled 检查。
  - state17：bili_comment 成功 --go 后 check-comment 检测到非0 state → kv bili:commentPauseDay=今天；当天 bili_comment 直接拒绝（提示明天恢复）。
- bili-tools.js: bili_comment 增加 root/parent/ta/auto/oncePerPerson 参数映射 CLI flags；成功评论后 check-comment 检测 state。
- background-gate.js: peakOffloadActive 改用 model-prices isPeakAt（北京时间工作日 9–12、14–18 高峰，周末/法定节假日空闲）。
- bili-share-scheduler.js: 加 randomDaily 模式（每日随机时间 1 次，state 里 randomDate/randomAt；失败 5min 重试；成功次日再随机）；bili.js 传入 sc.randomDaily。
- settings-schema.js B站 tab：删四类动态22字段 → 新「每日动态」组5字段（enabled/windowStart/windowEnd/minPerDay/maxPerDay）；bili-bridge 加 advanced.biliBridge.share.randomDaily；interact.enabled label 改「允许 B站互动」。SETTINGS_FIELDS 350→334。
- bili.config.json：limits.replyDaily 10、quota.shareDaily 1、dynamics 新结构；config.json advanced.biliBridge.share.randomDaily=true。
- 测试：test-settings-schema 更新(334 + 新字段断言)、test-advanced 峰时改新时段断言、新增 test-bili-interact.mjs；全17个测试通过。需重启 DSH。

## QQ prompt 补【语音】段 + 生图路由覆盖（2026-12-26 19:30）
- 原因：旧模型 magpie 曾自己决定调 qq_send_voice（收到语音消息时），prompt 无语音段；doubao/9 不主动调工具。豆包 adapter 的 imageRoutingRule 也与 QQ【画画】"只用 qq_paint" 冲突。
- lib/prompt-blocks.js buildQQPrompt：在【画画】末尾加「即使工具列表里有 doubao_generate_image，本 QQ 会话画图也只用 qq_paint。」；新增【语音】段：用户发语音/要语音回复时用 qq_send_voice(text)，别只打字。
- tests/test-advanced.mjs 加断言；全17测试通过。需重启 DSH。

## QQ prompt 【豆包问答】补身份说明（2026-12-26 20:30）
- 豆包模型跑 QQ 私聊时把“豆包/豆姐”当成自己，不去调 doubao_ask。prompt-blocks.js 【豆包问答】补：你始终是白米（大肥鱼），模型只是底下的引擎，即使跑在豆包模型上也不要把豆包当成自己；用户让你去问豆包时必须真的调 doubao_ask；用户要豆包口吻就照原话转述。
- tests/test-advanced 加断言；17 测试通过。需重启 DSH。

## QQ 自动 rollover 补归档（2026-12-26 21:35）
- 原因：session-manager.completeRollover 只建新 session + 交接，没 archive；只有 manualRollover 有 workspaceController.archiveSession。
- lib/session-manager.js completeRollover：成功后调 core.ctx.workspaceController.archiveSession({sessionId: oldSession})，返回 { ...next, archivedOld }；失败只记日志。
- lib/modules/qq.js manualRollover：archived 先用 next.archivedOld，避免重复调。
- lib/api.js 新增 POST /dsh-surfcore-unified/api/qq/session/archive {sessionId}（手动归档旧 session 用）。
- tests/test-session-rollover-archive.mjs 新增；全测试通过。需重启 DSH，然后调 archive API 归档 session-7cd09284…

## 记忆系统整改 Phase 0/1（2026-12-27 01:40，进行中）
- 备份：%TEMP%\scu-memory-revamp-backup-20261227-013554
- memory.js：maintainCard SQL 加 id → lines.messageId；传 fullPaths；memorySearch/memoryGet 方法。
- memory-card.js：新增 tier/tierForImportance（55/30）、modelWeight/weightHistory/weightSetAt/links/supersededBy 字段；ingest 写 sourceId=qqmsg:<messages.id>；config 默认与 normalize 新增 layers.coreImportance/coreCooldownDays/budgets、tierHighMin/tierMidMin、decayPenaltyRate、links、highlights、review、weight；saveMemoryCardOutputs 接 coreImportance/coreCooldownDays/recentDays/tier 阈值/分层预算；buildMemoryLinks（token 相似度双向链接）、applyWeightDecay；targetClarity penaltyRate 用 decayPenaltyRate。
- memory-select.js：默认预算 180/800/800/500/150/150/readlist 200（qq total 2600；pet 1800）；coreImportance 55、coreCooldownDays 1、recentDays 3；tier 过滤（high 注入 / mid 只进【记忆·选读】标题 / low 不注入，supersededBy 跳过）；renderLayers 加 readlist 标题层。
- 新文件 lib/advanced/memory-highlights.js（精选块 normalize/认知门灌 refs/概述渲染）；prompt-blocks 加【记忆 · 精选】段 + 指纹。
- 新工具 memory_search / memory_get 注册于 qq.js；qq-tool-restrict ALLOWED + profile allowedPluginTools 加两名字。
- 设置 schema：删除 memory.mode / sharing / includeQqInBili / injectMaxChars.bili / layers.enabled / layers.petBudget（6 个）；新增「记忆整改」组 21 字段（coreImportance、coreCooldownDays、7 个分层预算、tierHighMin/MidMin、decayPenaltyRate、links、highlights、review、weight 4 项）；SETTINGS_FIELDS 334→349。
- config.json 已写新参数并删旧键；prompt-blocks/config/api 里 memory.mode 代码已清理。
- scripts/memory-backfill-20261227.mjs（回填 sourceId+tier，需重启后跑）；tests/test-memory-revamp.mjs 新增；全测试通过。
- 待办：重启后跑 backfill；Phase 2 索引层/people.json；Phase 3 review 模块（每日模型 review、ops 应用、supersede）未做。

## 记忆整改 Phase 0 回填 + Phase 3 review（2026-12-27 01:55）
- 重启后跑 scripts/memory-backfill-20261227.mjs：1402 条 tier 全回填（high 849 / mid 490 / low 63）；sourceId 回填 174 条（messages 表只有 298 条、12-23~12-26，更早的记录无原文可配，留空）。
- 新 memory-card-prompt-qq.md 2304 字，含【记忆 · 选读】层（mid 标题 4 条）；tier 在 maintain 后保持。
- 新 lib/advanced/memory-review.js：buildReviewPrompt / parseReviewOps / applyReviewOps（weight/tier/supersede/link/merge/highlight，校验 + 上限）；tests/test-memory-review.mjs。
- memory.js 加 review 调度：每日 review.hour 后跑（10 分钟 tick，kv memory:lastReviewDate），review 会话 session-memory-review，预设 surfcore-memory-review（cordis.patch.yml 新增，零工具）；API POST /dsh-surfcore-unified/api/memory/review 可手动触发；runMemoryReview 暴露在 core.memory。
- 全 20 测试通过。需再次重启 DSH 才加载 review 代码/预设。
- 未做：memory-index.json 索引层、people.json 人物画像层。

## 记忆 review 首次试跑 + merge 事故修复（2026-12-27 02:05）
- 首次 review：ops=56 applied=52 skipped=4（merge5/tier28/weight16/link6/highlight1）。但 merge 调 mergeMemories 时没传 config → addMemoryRecord 用默认 maxRecords=600 → 1402 被裁到 828（-574），stats.forgotten 2451。
- 修复：mergeMemories 加 config 参数并传 addMemoryRecord；applyReviewOps 传 config；normalizeHighlight 无 id 时用 title|coreIdea 哈希做稳定 id；highlight refs 被 merge 掉的 id 映射到 merged 记录的 id。
- 从 backup 恢复 1402 → 重新回填 tier/sourceId → 用修好的代码重放同一批 ops：1390 条（5 组 merge 17→5），tier high820/mid489/low81，links 1000，highlights 1（refs 6/6 valid）。
- 新增 merge maxRecords 回归测试。全测试通过。需再重启加载 merge 修复（否则 4 点自动 review 还会踩旧 bug）。

## 记忆整改收尾：people.json + memory-index.json（2026-12-27 02:15）
- 重启后确认：1390 条、tier 820/489/81；prompt 含选读；buildQQPrompt 会注入【记忆 · 精选】（hl_5331bcb3a6dc）。
- 生成 characters/.../memory/people.json：7 人（owner 100000000 177 条；群友 6 个），来自 state.db messages uid/senderName 统计。
- 生成 memory-index.json：20 个 topic（高频 token → recordIds 前 15）——初版较粗糙，后续 review 可精修。
- kv memory:lastReviewDate=2026-12-27（今天 4 点自动 review 会跳过；明天 4 点起每天一次）。
- 状态：Phase 0-3 主体完成。

## DSH 启动变慢排查 + 优化（2026-12-27 02:20）
- 实测：memory init 的 maintainCard 约 0.42s（buildMemoryLinks 253ms + save 54ms）；selectLayers 13ms；JSON parse 9ms。
- 启动日志对比：qq connected→core started 从 ~3.8s 变 9.4s，但 memory 只占 ~0.4s（其余 gap 在 voice/bili init 附近，未定位）。
- 优化1：memory.init 首次 maintainCard 改为 setTimeout 1500ms 延迟（不阻塞启动），并记录 [memory] initial maintain Xms。
- 优化2：buildMemoryLinks 加缓存（meta.linksBuiltAt / linksRecordCount，24h 内记录数未变就跳过）→ 第二次 maintain 108ms（首次 406ms）。
- 相关测试通过。需重启生效。

## QQ init 不再阻塞等 SnowLuma（2026-12-27 02:22）
- 模块计时发现启动大头是 qq init 35.5s（await snow.start() 等 SnowLuma 连接）；memory 仅 107ms。
- qq.js init：去掉 await snow.start() → status.state='ready' 立即返回，snow.start() 放后台 .then/.catch（失败 log + scheduleSnowRetry(1)）。
- drainInbox / flushOutbox 顶部加 `if (!snow?.status?.().connected) return;` 守卫（未连接时不消费 inbox/outbox，连上后 onOpen → catchUpHistory）。
- 全测试通过。需重启验证。

## 启动慢排查：撤销 SnowLuma 后台化 + 恢复原 maintain（2026-12-27 02:30）
- 用户反馈「窗口跳出来要等几分钟」，要求先撤销上面修改再找原因。
- 已撤销：qq.js init 改回 await snow.start()（去掉后台 .then 和 drain/flush connected 守卫）；memory.js 首次 maintainCard 恢复同步；memory-card.js links 缓存去掉（恢复每次 buildMemoryLinks）。保留 core.js 的 [module:x] init Nms 计时日志。
- 观测（18:22:55 启动，已撤销后）：qq 25.5s、bili 22.6s、knowledge 1.8s、pet 1.6s、voice 1.3s、painter 2.2s、memory 0.1s（共 ~55s）。18:16 启动：qq 35.5s、bili 5.3s、knowledge 1.6s、voice 1.0s、painter 0.6s（~44s）。→ qq(等 SnowLuma) 和 bili 两大且波动。
- 另发现 02:00:55 一条 web-boot crash：desktop web failed to load plugins/??@deepseek-ai/dsh-client-modules/client.js&rev=721693c250dd（renderer boot 失败，可能是「窗口出不来」的线索；仅此一条，旧日志没有）。
- 待查：bili init 22.6s 内部到底花在哪（无 await，疑似 tools.register 或某同步读盘）；窗口出现前的 DSH host 启动阶段耗时。

## 优化计划执行：P0 + P1 + P1.5（2026-12-27 03:20）
- P0: git init + baseline commit a3446e0；tests/run-all.mjs（20/20，含此前漏跑的 7 个）；package.json test 改为 run-all；.gitignore（vendor/dshpet-dshwe 95.8MB 不入库）
- P1: lib/advanced/deferred-tools.js（collect → core/started 后分批注册，budget 40ms，setTimeout 0 让出）；qq.js registerNativeTools(core, sink) + 41 处 reg()；bili-tools.js registerBiliTools(core, sink) + 12 处 reg()；qq/bili init 改为 core.bus.on('core/started') 后 createDeferredToolRegistrar；drainInbox 加 toolsReady 守卫；cleanup dispose；tests 2 个加了等待；test-deferred-tools.mjs 新增 → 21/21
- P1.5: lib/advanced/perf-monitor.js（event loop lag 每 5s、record 统计、>100ms 记日志）；core.perf（start/stop 在 core.start/stop）；background-scheduler 每个 tick 计时 `bg:<id>`；memory init maintain 计时；GET /api/perf 查看 stats
- test-perf-monitor.mjs 新增 → 22/22
- commit: 2a831be (P1), 之后 P1.5 commit
- 待重启验证：窗口时间、[tools] deferred registration done 日志、/api/perf

## 优化执行：P1 生效数据 + P1.5b links 缓存 + P2 B站工具合并（2026-12-27 03:10）
- 重启后实测：core.start 总 ~1.6s（qq init 314ms / snow 313ms；bili init 3ms；memory 338ms；knowledge 276ms；voice 246ms；painter 739ms；pet 52ms）→ 窗口秒出。
- 延迟注册：[tools] deferred registration done: 30 tools (9134ms) / 41 tools (10953ms)；期间 [perf] event loop lag 404ms 一条。
- P1.5b：links 缓存（meta.linksBuiltAt + linksSig=记录数+id 哈希，24h）→ maintain 429ms → 109ms。
- P2（B站部分）：bili-tools.js 30 个工具 → 2 个：bili_read(17, 只读) / bili_act(13, 互动发布)，method enum 选子功能；mergeBiliToolDefs；输出 schema {} + 按 method 派发 render。
- 同步改：bili.js 5 处 prompt 文案；qq-tool-restrict ALLOWED（8 个 bili 名→bili_read/bili_act）；cordis.patch.yml bili 预设 allowed 30→2；profile cordis.patch.yml allowedPluginTools 30→2；tests test-modules/test-bili-interact 改用新名。
- 22/22 测试通过。待重启验证 bili 合并。
- 待做：QQ 工具合并（41 → 少）、P3 启动架构、P4 结构整理、P5 设置卫生。

## P2 QQ 工具合并（2026-12-27 03:25）
- 重启验证 bili 合并：deferred 2 tools (501ms)（原 30 个 9134ms）；qq 41 tools 6873ms。
- QQ 41 → 14：保留 10 个高频原名（qq_send_message / qq_reply_and_finish / qq_get_context_snapshot / qq_mark_read / qq_close_conversation / qq_send_voice / qq_paint / qq_get_recent_messages / qq_get_group_history / qq_get_my_recent_messages）+ 4 个 method 合集：
  - qq_read (13): get_unread_messages/get_message_detail/get_active_members/get_message_images/get_forward_msg/get_group_members/list_groups/list_stickers/get_self_image/list_voices/get_prompt/social_state/wait_for_messages
  - qq_memory (6): qq_memory_append/query/remove/clear + memory_search/memory_get
  - qq_sticker (5): send_sticker/sticker_note/get_sticker_image/set_sticker_remark/collect_sticker
  - qq_control (7): set_wake_config/report_feedback/send_poke/send_burst/send_group_message/send_private_message/reply
- mergeQQToolDefs 追加在 qq.js 末尾；registerNativeTools 改为收集 defs → 合并 → 注册。
- 改：prompt-blocks 2 处（qq_wait_for_messages / qq_list_stickers → qq_read method=）；qq-tool-restrict ALLOWED（49→22）；profile allowedPluginTools（去 31 加 4）；tests test-core/test-advanced 改调用 + 断言 QQ 工具=14。
- 22/22 通过。commit a00c821。待重启验证 QQ 合并。

## P4 续：拆 memory-card（2026-12-27 03:30）
- 重启验证 QQ 合并：deferred 14 tools (2270ms) + 2 tools (515ms)；core.start ~3s。
- 删死代码 1010 行（conversation-closure 526 / voice-core 469 / factory 16）+ 6 个 bak + tmp 脚本 + restart.log；25 个旧 docs 归档 docs/archive。
- 拆 memory-card.js 2531 → 1993 行：
  - memory-links.js 65 行（buildMemoryLinks / applyWeightDecay，re-export 保持兼容）
  - memory-card-full.js 386 行（full archive 12 个导出，内部 helper 引用 memory-card）
  - memory-card 导出 iso/timeOf/asArray/asObject/short/dateOnly/normalizeRecord 供 full 用（循环 import 仅函数级调用，安全）
- 22/22 测试通过；commit 9742358 (清理) + c518526 (拆 memory-card)。

## P4 续：拆 qq.js → qq-tools.js（2026-12-27 03:40）
- qq.js 2215 → 1421 行；新 lib/modules/qq-tools.js 902 行（registerNativeTools 块 + mergeQQToolDefs + QQ_*_TOOLS 常量）。
- 闭包依赖改为 ctx 注入：18 个名字（coreRef/snow/started/pending/status/allowed/getLightMemory/...）在块内改成 ctx.xxx；qq.js 在 return 前创建 createQQTools({...})，coreRef/snow/started 用 getter 保持 live。
- qq-tools.js 补 import：crypto/path/fs + recordClosure/advState/saveAdvState + buildQQPrompt；now()/LIGHT_CATEGORIES 本地定义。
- 22/22 通过。

## 修复：拆 memory-card-full 漏 import（2026-12-27 03:32）
- 重启日志：[memory] card maintenance failed: refreshInitialState is not defined
- memory-card-full.js 缺 import：refreshInitialState、MEMORY_CAPACITY_THRESHOLDS、writeTextAtomic、textTokens、node:fs（memory-card.js 相应 export）。
- 冒烟：maintainMemoryCard、fullMemoryCardStatus、readAllFullRecords、tailFullRecords、recallFullMemory、renderFullMemoryCard、scanFullRecords、saveFullMemoryCard 均通过；22/22 测试通过。
- 教训：拆文件后需要跑一次运行时冒烟（测试没覆盖 full archive 路径）。

## 验证：重启后 memory 报错消失 + 补冒烟测试（2026-12-27 03:35）
- 重启日志无 memory 报错；deferred 2 tools (767ms) / 14 tools (3105ms)；core.start ~4s。
- 新增 tests/test-memory-full-smoke.mjs：走 maintainMemoryCard + full archive（fullMemoryCardStatus / readAllFullRecords / saveMemoryCardOutputs）路径，防拆文件漏 import 回归。23 个测试。

## P4 续：拆 api.js（2026-12-27 03:40）
- api.js 974 → 681 行；新 lib/api-helpers.js 302 行（12 个 helper + 2 个 const）。
- api.js 删掉搬迁后的无用 import（normalizeConfig/deepMerge/SETTINGS_FIELDS）。
- 23/23 测试通过。

## P4 续：拆 memory-decay.js（2026-12-27 03:45）
- memory-card.js 1993 → 1930 行；新 memory-decay.js 157 行（ownerImportant/targetClarity/applyDailyDecay/decayDaysBetween/needsDailyDecay/stepDown/compactMemoryCard）。
- memory-card.js export todayKey/clamp 供 decay 用；re-export 保持对外接口。
- 23/23 测试通过。

## P4 续：拆 memory-ingest.js（2026-12-27 03:50）
- memory-card.js 1930 → 1450 行；新 memory-ingest.js 484 行（textTokens/scoreMemory/makeRecord/findDuplicate/addMemoryRecord/touchMemories/ingestInboxLines/ingestBiliEntries）。
- 拆分时把 memory-decay 的 import 一起吞进了 ingest（needsDailyDecay is not defined）→ 已移回 memory-card.js，23/23 通过。

## P5 收尾 + P3 并行 init（2026-12-27 03:55）
- 空 tab：删 2 个 hidden 空 tab（extensions / painter）→ SETTINGS_TABS 18→16（model/pet/watch/all-params 有 client 自定义面板，保留）；改 test-settings-schema / test-client-contract 断言。
- hint：给 91 个无 hint 字段补了中文说明。
- sharing：删 DEFAULT_MEMORY_CARD_CONFIG.sharing / normalizeMemorySharing / normalizeMemoryCardConfig 的 sharing 字段（其余 visibleFor 内 runtime 逻辑仍在，默认等价）。
- P3：core.start 改依赖分组并行 init：initDeps {pet:[voice], bili:[qq]}；同批 Promise.all（qq/memory/diary/knowledge/voice/painter 并行，然后 pet/bili）。23/23 通过。

## P3 并行 init：试了，回退了（2026-12-27 04:00）
- 重启数据：core.start ~7s（之前 ~3.1s）；memory init 4832ms / diary 4127 / knowledge 4124 / painter 2533 / voice 4426 / qq 6816。
- 原因：JS 单线程，init 里的同步代码互相阻塞；waitPort 的 5s 超时被拖爆 → 误判 SnowLuma 没跑 → 又 spawn 一个（日志 [qq] started SnowLuma runtime，snow.start 6813ms）。
- 结论：并行 init 不适合当前同步 init 结构。已 revert（0ef3c88），回到串行 for 循环。23/23 测试通过。
- 同次重启验证：settings tabs 16 正常、memory 3 groups 正常。

## 画图回链接不返图（2026-12-27 04:23）
- 现象：qq_paint 三次都失败（豆包页面回「抱歉，我无法生成你要求的内容」）；随后模型自走「原生出图通道」把 byteimg URL 用 qq_send_message 发成文字链接。
- 原因：doubao-painter 默认 reuseSession:true 复用同一固定豆包会话；该会话带之前「肥鱼吃大便白米饭」等上下文 → 豆包一直拒绝。
- 修：profile cordis.patch.yml dsh-doubao-painter 加 reuseSession:false（每次新会话）；prompt-blocks 【画画】加规则「qq_paint 报错就如实说，不要用 Markdown 链接/URL 代替图片」。

## QQ 会话交接标准：模型无关的窗口占比阈值（2026-12-27 13:45）
- 标准（只针对 QQ 对话会话）：当前上下文 ≥ min(模型窗口 × 80%, 400000) → 下一轮换会话；兜底 turnsSinceRoll ≥ 40；最少 3 轮。
- 数据源：DSH 自带 tokenMeter。上下文用 measure(session).totalTokens（replay-aware，compaction 后按新 surface 重算；无 provider usage 也估）；窗口用 contextPressure(session).contextWindow（最新 request/context）。模型一换窗口自动跟着变，不写死模型。
- 实测坑：contextPressure.pressureTokens 是「上次 provider 报的 prompt 大小」，compaction 后会过期（群会话 199099 旧值 vs measure 34616）→ 不能当当前上下文（pickContextTokens 只用 measure().totalTokens / projectedTokens）。
- 新增诊断 GET /api/qq/context-probe（直接读 tokenMeter：window/limit/picked/measure/pressure）。实测 group 128000→102400，picked 34616；private picked 24943。
- 生效方式：plugin_manager set_plugin include:surfcore-unified false→true（application=applied）→ core 重新 init（core stopped/started，qq connected），不用整机重启。
- lib/advanced/session-rollover.js：DEFAULT_ROLLOVER 加 contextRatio 0.8 / contextMaxTokens 400000；新增 qqRolloverLimit / qqRolloverDecision / shouldRollQQSession；原 shouldRollSession 不动（diary/pet 走旧语义）。
- lib/modules/qq.js：onSessionEvent 记 request/context.contextWindow；turn/end 读 tokenMeter → entry.contextTokens / contextWindow / contextSource / contextAt；usage 仍作后备（usageContextTokens）。
- lib/session-manager.js：queueRollover 改用 qqRolloverDecision；data 写 contextWindow / contextSource / contextAt / rolloverReason / rolloverLimit / rolloverContextWindow；completeRollover 清 contextTokens / contextSource / contextAt（保留 contextWindow）；日志带 reason。
- lib/api.js：/api/qq/conversations 返回 contextWindow / contextLimit / contextSource / contextAt / rolloverReason。
- client.js：会话表显示「上下文 / 换线」（used / limit），title 显示窗口和来源。
- settings-schema.js：新增 rolloverContextRatio（0.8）、rolloverContextMaxTokens（400000）两个 QQ 字段；旧 rolloverContextTokens 改标「日记/桌宠 token」、rolloverTurns 标「兜底」。SETTINGS_FIELDS 349→351。
- 注意：scripts/build-settings-schema.mjs 已过期（legacy JSON 被归档、重建会回退 P5 的 tab 改动），本轮直接改 settings-schema.js，没走它。
- config.json：+ rolloverContextRatio 0.8、rolloverContextMaxTokens 400000（备份 config.json.bak-before-qq-rollover-standard-202612270535）。
- 测试：新增 tests/test-qq-rollover-standard.mjs（128K→102400、1M→400000、窗口未知、minTurns、40 轮兜底、queueRollover 接线、completeRollover 清零、旧 shouldRollSession 不受影响）；test-settings-schema 349→351。25/25 通过。
- 待重启 DSH 验证：/api/qq/conversations 的 contextWindow / contextLimit / contextSource。

## 群聊空白消息：零宽空格被兜底发出（2026-12-27 17:55）
- 现象：群 group:100000002 连发空白：outbox 266-269（14:04–14:07，4 条）、270（17:54），payload text="\u200b"。
- 原因：14:04:06 群会话模型切到 doubao 9；随后各轮模型只输出零宽空格 \u200b，没调 qq_mark_read → onSessionEvent 走 autoReplyFallback → isInternalThought 的 trim() 不去 U+200B → 把零宽空格当群消息兜底发出。
- 零宽空格是 02:59 compaction summary 里的旧经验（「qq_mark_read 后 final 只输出零宽空格」）；seed-2-2-preview 照做（调了 mark_read → pending 删除 → 不兜底），doubao 9 漏了 mark_read。
- 修：lib/qq-send-fallback.js isInternalThought 先剥零宽/不可见字符（\u200b-\u200f \u2060 \ufeff \u00ad）再判空；prompt-blocks.js 加【安静收尾】提示：不想发言只调 qq_mark_read，别用零宽空格占位。
- 测试：test-qq-send-fallback 加 4 条断言；25/25 通过。plugin reload（set_plugin false→true）生效。

## QQ turnsSinceRoll 漏计（2026-12-28 04:02）
- 现象：群 group:100000002 的 turnsSinceRoll 和 session 实际 turn 数对不上：旧 session e2e8d4f1 85 轮只记到 40（触发了 rollover）；新 session 065dcd3c 14 轮只记 5。
- 原因：qq_mark_read / qq_close_conversation 会 ctx.pending.delete(sessionId)。之后 turn/end 到来时 onSessionEvent 的 `const entry = pending.get(session.id); if (!entry) return;` 直接 return → queueRollover 不跑 → turnsSinceRoll 不 +1。（mark_read 里立即 drainInbox 还可能在 turn 结束前投递下一条，pending 错配。）
- 修：qq-tools.js 的 qq_mark_read / qq_close_conversation 不再删 pending，改 `entry.markedRead = true`（inbox 照样 done；drainInbox 交给 turn/end 统一调用）；qq.js turn/end 在 queueRollover 之后加 `if (entry.markedRead) { void drainInbox(); return; }`，跳过兜底发送。
- 测试：新增 tests/test-qq-mark-read-count.mjs（mark_read / close_conversation 后 turnsSinceRoll 仍 +1 且不兜底发送；普通 turn 照常计数+兜底）；26/26 通过。
- 数据修正：group:100000002 的 turnsSinceRoll 5 → 14（实际 14 轮）；plugin reload 生效。

## QQ 点歌接线（qq_sing / qq_sing_status）（2026-12-28 04:25）
- 新增 lib/modules/qq-sing.js：createQQSingService。用 `cover_job.py submit ... --no-send` 提交（流水线照常跑、质量检查照常做）；任务 done 后 15s tick 用 SnowLuma record 通道（enqueueOutbox kind=record）把 job.cover 发回原会话；failed 发文字通知；跟踪表 kv `qq:sing:track`。
- qq-tools.js：注册 qq_sing（song, mode）与 qq_sing_status（job）；目标会话由 exec.agent.id → getConversationBySession 绑定，模型不能自选目标。
- qq.js：createQQSingService 接入 ctx.sing；init start() / dispose stop()。
- qq-tool-restrict.js：ALLOWED + qq_sing / qq_sing_status。
- config.json：advanced.socialV2.sing（root D:/qq-ai-sing-data、python main 3.10、script cover_job.py、jobsDir、限额…）；备份 config.json.bak-before-qq-sing-20261228。
- 测试：tests/test-qq-sing.mjs（cleanSong/publicCoverStatus/提交去重/跨会话拒绝/tick 发 record/失败发文字）；test-core QQ 工具 14→16；27/27 通过。plugin reload 后 deferred registration done: 16 tools。
- 未做：qq_relay_targets / qq_relay_send（代唱/代发）—— 只做了群内点歌 + 查进度。

## 唱歌语音包设置（语音 tab 下拉 + Let Me Go 试听）（2026-12-28 05:25）
- lib/modules/qq-sing.js：SING_VOICES 目录（hualing / delisa / klee，含 model+index），voices() / setVoice(id)（写 qq-ai-sing config.local.json 的 rvcModel/rvcIndex/voiceId/voiceLabel + hash-models --force）/ preview(id)（读 dataDir/sing-previews/<id>.wav）。
- lib/api.js：GET /api/sing/voices、POST /api/sing/voice、POST /api/sing/preview。
- lib/modules/qq.js：core.qq.sing = qqSing。
- client.js：语音 tab 新增「唱歌语音包 · 音色选择与试听」卡片（下拉选音色、刷新音色、试听当前音色（Let Me Go））。
- 试听素材：B站 Let Me Go（BV1mThC6LEbA）→ chorus 36s → hualing 模型 → dataDir/sing-previews/hualing.wav。
- 修 qq-ai-sing bilibili_source：baseUrl 带 :8082 端口被 _split 拒绝 → 候选也看 backupUrl（无端口 bilivideo.com）。这是该视频「没有可公开取得的完整DASH音轨」的原因。
- 目前只有 hualing 可用；delisa / klee 训练中（available=false）。测试 27/27；plugin reload 后接口验证 OK。

## QQ 点歌没反应：qq_sing 不在旧会话的工具列表（2026-12-28 05:55）
- 现象：QQ 私聊说“唱 let me go”，模型用 qq_send_voice 念词（还把歌名听成 Let It Go），没调 qq_sing；jobs 目录无任务。
- 原因：查 session 7576b168 的 request/header，21 个工具里没有 qq_sing / qq_sing_status（该 session 建于 04:46Z，早于 qq_sing 上线；qq-tool-restrict 的 restrict allow 是会话创建时编译的，旧会话不刷新）。
- 修：prompt-blocks 加【唱歌】提示（明确用 qq_sing、别用 qq_send_voice 代替、歌名照用户原话别改）；reload；对 private / group 会话 manualRollover 换新 session（session-c865d0fb / session-d4b4e7d9，带交接）→ 新会话用新 ALLOWED（含 qq_sing）。
- 另：用户已开黑胶会员，vipType=11。

## 三个唱歌音色训练完成 + 三个 Let Me Go 试听（2026-12-28 07:30）
- delisa 200 epoch 完（05:57），klee 200 epoch 完（07:16）。hualing.pth / delisa.pth / klee.pth 与各自 index 都在。
- /api/sing/voices 三个 available=true；current 切到 klee。
- 三个试听：sing-previews/{hualing,delisa,klee}.wav（各 36s Let Me Go chorus，BV1mThC6LEbA）。
- doctor 0 失败 0 提醒。

## QQ 唱歌仍失败：preset restrict 的 allow 是旧快照（2026-12-28 11:45）
- 查了 rollover 后的新 session（c865d0fb）header：仍 21 个工具，无 qq_sing。说明 rollover 不解决：qq-tool-restrict 模块是 DSH 进程启动(12-27 04:33)时加载的旧版，ALLOWED 无 qq_sing；reload surfcore 不重载该模块（后来 reload 时确实重载了一次，但当时 surfcore 工具正被卸载，visible=5 → allow 只有 4 个工具）。
- 临时修：把 qq_sing / qq_sing_status 并进 qq_control 的 method（qq_control 一直在 allow 里）。prompt 改成 qq_control method=qq_sing。
- 等唱歌时的话：prompt 加了「提交成功后先用一句话回对方（现场发挥，如“等等，我酝酿一下”），别干等」。
- 试了 tools/change emit 让 refreshRestrict 重算（没生效）。目前 QQ preset 的 allow 只剩 4 个工具 → 需要**完全退出 DSH 重开**，重启后 ALLOWED=24 且工具齐全，qq_control 带 qq_sing 方法。

## 桌宠语音输入 Ctrl+Alt+X（带屏幕截图）（2026-12-28 12:20）
- vendor/dshpet-dshwe electron-helper main.js：注册 CommandOrControl+Alt+X → webContents.send(pet-voice:hotkey, {screenshot:true})；before-quit 一并 unregister。
- preload.js：onVoiceHotkey 回调带上 payload。pet-voice.js：shotMode 下转写后用 petBridge.captureScreen()（已有的 pet:capture-screen IPC，宠物所在屏 JPEG）→ 请求 /api/pet/chat 带 {text,image}。
- lib/api.js：/api/pet/chat 读 body 上限 16MB，可带 image{data,mediaType}；lib/modules/pet.js chat(text,image) → attachments.saveImage → dsh.prompt([text, image block])。
- 冲突检查：代码里只有这一个 helper 注册 globalShortcut（Z / X 两个不同组合，互不冲突；Ctrl+Alt+X 在仓库里没别的用途）。register 返回值会打日志，若被别的程序占用会 registered=false。
- 注意：vendor 目录被 .gitignore 忽略（只在本地 vendor 里改）。改完需要重启 DSH 才生效（不要用 plugin reload：会把 allow 缩成 4）。

## 群聊点歌「在做了」但没发出来：supervisor 找不到 hq_cover + SnowLuma 解不了 PCM24（2026-12-28 12:25）
- job 1228-120855-30720e（group:100000002, let me go, full, klee）12:08:55 提交成功但一直 queued。supervisor 日志：ModuleNotFoundError: No module named hq_cover —— cover_job.py 只 sys.path.insert 没传 PYTHONPATH，spawn_supervisor 用 cwd=dataRoot 跑 -m hq_cover.jobs 找不到包。
- 修 cover_job.py：找到 hq_cover 目录后写进 os.environ[PYTHONPATH]。手动起 supervisor 后 job 跑完（cover 216.5s）。
- 第二个坑：tick 直接把 PCM24 WAV 当 record 发 → SnowLuma「No decodable audio stream: Decoder not found」，outbox 292 attempts=3 failed。
- 修：用官方 hq_cover.transport.prepare_transport_parts 转 320kbps mp3（part_01_320kbps.mp3 8.66MB）→ outbox 292 指到 mp3 重置 queued → sent（message id 2000219597）。
- 代码：qq-sing tick 现在先 transportParts（pipeline/tools/make_transport_parts.py）转 mp3 分片再逐个入 outbox（idempotencyKey cover / cover|i），outboxIds 跟踪；test-qq-sing 更新。27/27 通过。需要重启 DSH 让 qq-sing.js 生效。

## 唱歌音量设置 + 变调（2026-12-28 13:25）
- 音量：advanced.socialV2.sing.volumeDb（-12..12，默认0）；POST /api/sing/volume；client 语音tab唱歌语音包卡片加下拉（-6/-3/0/+3/+6/+9/+12 dB）。
- transport：make_transport_parts.py --volume-db / --ffmpeg；ffmpeg volume+alimiter(limit 0.891) → 输出 WAVEX 要 soundfile 重写成普通 PCM24 WAV（transport 只认 WAV）→ prepare_transport_parts。试 +6dB：mean -17.6→-12.1dB, max -0.6dB。
- preview：preview(id) 用同一个 volumeDb 走 ffmpeg 生成 {id}.vol{N}.wav 缓存后返回。
- 变调：pipeline.process(transpose=N) → UVR 后新增 transpose_stage.py（hq_cover/，librosa pitch_shift 两条 stem 同量）→ RVC → mix；transpose!=0 跳过 cache lookup/register。jobs.py submit/render 加 --transpose；qq_sing 工具加 transpose 参数（qq_control method）。
- 孤勇者重跑：--transpose 7 → f0 中位 210→311Hz (p90 371→551) → job 1228-131722-fd424e done → outbox 300 sent（-1857920688）。首次 1228-131408-c9879a 因 transpose_stage.py 放错目录失败，群里发过一条没做成通知。
- 这些 SurfCore 侧改动（volumeDb UI/api、qq_sing transpose 参数）要重启 DSH 才生效；pipeline 侧是 python 直接生效。

## 雨爱 A/B + 自动变调 + 默认一段 + 显卡占用直接拒绝（2026-12-28 13:55）
- 雨爱 A/B：rvc_stage 加 RVC_PROTECT/RVC_INDEX_RATE/RVC_CHUNK_SECONDS/RVC_OVERLAP_SECONDS 环境变量；跑了 protect .5 / index .5 / overlap .5 / chunk12 四个变体 + baseline。高音窗(176-191s)周期度指标完全一样(mean 0.77-0.78, bad<0.4 14.6-15.8%) → 参数不是原因。36s 试听样本在 D:\qq-ai-sing-data\ab\yuai\mixes\yuai-*.wav，等用户听。
- 自动变调：hq_cover/pitch_fit.py（VOICE_F0 表：klee 348/505, hualing & delisa 366/565）；UVR 后测 vocal f0 中位 → 12*log2(target/src) 四舍五入，|差|<4 就 0。jobs 的 --transpose 默认 auto；pipeline.process(transpose="auto")。
- 默认一段：qq_sing 默认 mode=chorus；pipeline 在 UVR 前按源音频能量选 36s 窗口裁 chorus_source.wav（pick_chorus_window/crop_source），只对这一段跑 UVR/RVC/mix → chorus 任务 55s（full 125-132s）。chorus/auto 跳过 cache。
- 显卡占用：hq_cover/gpu_guard.py（nvidia-smi memory.free < 5500 MiB → RuntimeError 显卡被占用，暂时唱不了）；pipeline.process 开头调用。qq-sing.js submitOnce 也先查（gpuFreeMib / gpuMinFreeMib 配置，默认 5500）→ 不够直接 throw，不排队不重试。修了一个 Number("")=0 的解析 bug。
- 验证：孤勇者 chorus auto → transpose 6, start 201s, 36s；雨爱 chorus auto → transpose 0, start 200s。28/28 tests。需要重启 DSH 加载 SurfCore 侧改动。

## 修正「只唱一段」= 从开头到第一段结束（2026-12-28 14:00）
- 用户澄清：不是 36s 副歌窗，是从开头到第一段结束。pipeline.first_section_end：用歌词时间戳（去掉职员行）找第一段后的 >=12s 长停顿 → 结束点 = 下一段开始 -0.3s；没歌词退回 90s。
- 孤勇者 → 128.41s（22.29 起唱，128.71 下一段）；雨爱 → 124.02s（96.5 后 124.3 下一段）。
- chorus 模式：从 0 裁到 first_section_end，再跑 UVR/RVC；mix_cover 用 full（不再 36s 切片），quality.mode 改回 chorus、source_start_seconds=0。
- 实测 雨爱 chorus：124.022s，80.1s 跑完（之前 36s 窗 55s，full 125-132s）。测试 28/28。prompt/工具描述已改为「从开头到第一段结束」。

## 小步重构与体检修复（2026-12-30）
- 体检发现并修复：
  - B站记忆读取角色目录 `characters/<id>/bili/bili-memory.json`（分享/记忆块不再空转）；`maintainMemoryCard` 传入 `biliEntries`，B站记录进入记忆卡；
  - 记忆复核 prompt 补 `growth` op 说明；成长证据校验真实 ID；反思/经验记录保留 `kind/evidence/confidence/scene`；
  - `surfcore-bili` 预设放行 `bili_growth_note`；新增 `surfcore-bili-growth` 预设供兜底提取使用；
  - B站提示词带最近见闻卡；向量维护 60 分钟 + 上次时间防抖；换会话维护后重排下一次维护；删除死配置和未使用变量。
- 重构：
  - 新增 `lib/advanced/time-utils.js`（从 purpose-engine.js 抽出被引用的 3 个函数），删除只剩 3 个引用的 `purpose-engine.js`（2486 行遗留）；
  - 新增 `lib/modules/qq-boredom.js`（无聊配置/状态判断纯函数），`qq.js` 只做 IO；
  - 新增 `lib/modules/memory-extras.js`（成长/情绪/B站见闻卡状态管理），`memory.js` 注入 getters 保持行为；
  - `background-scheduler` 记录每个任务的 owner/interval/runs/lastRun/lastOk/lastError，模块 status 与 `core.status().backgroundTasks` 暴露；
  - 新增 `tests/test-bili-memory-path.mjs`；全量测试 43/43 通过。
- 风险收口（2026-12-30 15:xx）：
  - 路径统一：`lib/paths.js` 增加角色/记忆/B站/状态/配置路径 helper；`bili.js`、`memory.js` 改用 helper，旧根目录仅兜底；
  - 契约测试：新增 `tests/test-paths.mjs`、`tests/test-config-contract.mjs`（schema 字段、B站预设工具、review growth op、成长证据校验）；全量 **45/45 通过**；
  - 后台状态：diary/voice/qq-sing 也暴露 `backgroundTasks`，`core.status().backgroundTasks` 汇总；
  - 端到端冒烟：新增 `scripts/smoke-test.mjs`（`npm run smoke`），验证启动、模块状态、B站记忆入记忆卡、后台任务诊断；
  - `client.js` 拆分按计划后置，避免 DSH client 单文件加载风险。
- 继续收口（2026-12-30 15:xx）：
  - diary/voice/qq-sing 也接入 `createBackgroundScheduler`（`gate:false` 保持原有不受峰时顺延影响的行为），后台任务状态统一；
  - 新增 `tests/test-behavior-eval.mjs`（14 个固定行为用例：人设/记忆/相关记忆/成长/心情/规则/增量注入）；
  - 全量测试 **46/46 通过**，`npm run smoke` 通过。
- 完整行为评测集（2026-12-30 15:51）：
  - 独立目录 `eval/`：`behavior-cases.mjs`（51 条中文说明用例）、`run-behavior.mjs`（命令行运行器）；
  - `npm run eval` 生成 `eval/reports/behavior-时间.md`、`latest.md`、`latest.json`；
  - `tests/test-behavior-eval.mjs` 改为薄封装复用 `eval/` 用例；`tests/test-eval-isolation.mjs` 检查运行时不得引用 `eval/`、`package.json files` 不含 `eval/tests/scripts`；
  - 用例覆盖提示词/注入指纹/路径/配置/预设/记忆复核/成长/情绪/B站见闻/检索隔离/定时/契约；
  - 全量测试 **47/47 通过**；`npm run eval` 51/51 通过。
- 继续收口（2026-12-30 15:xx）：
  - 记忆维护/向量维护也暴露到 `backgroundTasks`（memory:maintain / memory:vector）；
  - `lib/paths.js` 增加 `dataPath/currentCharacterPath/character*` 等 helper，B站/记忆关键路径改用 helper；
  - 新增 `lib/preset-tools.js`（预设工具白名单唯一事实源）+ 契约测试校验 `cordis.patch.yml`；
  - 新增 `scripts/real-smoke.mjs`（`npm run smoke:real -- --base ...`），检查 API 401、SnowLuma 登录日志、B站配置/记忆文件/记忆卡记录；
  - 全量测试 **46/46 通过**，本地 smoke 通过，真实 smoke 7/7（B站入记忆卡为 WARN，等待下一次维护）。
- 评估收尾（2026-12-30 16:xx）：
  - README 更新为当前真实状态（9 模块/14 标签/47 测试/数据目录），明确旧控制台、跨界面、token 账本/遥测不迁移；
  - `background-scheduler` 增加 `timeoutMs`、并发上限、`skipped/timedOut` 状态；B站/记忆复核/日记/语音/唱歌/无聊任务设置宽松超时；
  - 向量维护增加 10 分钟超时、防重入和错误记录；
  - 确认“57 万 token/步”样本是当前长对话（session-b06...，30MB 日志），不是 B站/记忆模块；QQ 步约 3.5 万 token；
  - 工具 schema 统计：合并后 QQ 14 + B站 3 个工具，约 1.4 万字符（粗估 3.5k tokens）；决定暂不优化；
  - 全量测试 **47/47 通过**。
- 确认项收尾（2026-12-30 17:xx）：
  - 新增 `docs/VENDOR.md`，诊断页「体检」增加“查看 vendor 清单”链接（API `/api/vendor` 返回文档）；
  - 剩余 `core.dataDir` 直接路径全部迁到 `lib/paths.js`（当前 0 处直接拼接）；
  - 行为评测扩充到 **54 条**（唱歌 NeedsReview 兜底、vendor 清单、后台超时状态）；
  - 新增只读安全复查报告 `docs/SECURITY-REVIEW-20261230.md`；
  - 联网搜索 MCP 从旧 `surfcore/src` 迁到 `vendor/web-search-mcp`，profile 路径已更新；旧代码归档待重启后执行；
  - 全量测试 **47/47 通过**。
- 重启后收尾（2026-12-30 17:xx）：
  - 确认新 MCP 进程从 `surfcore-unified/vendor/web-search-mcp` 启动；
  - 旧 `C:\Users\User\surfcore` 归档为 `surfcore-old-20261230`，旧 `~/.dsh/surfcore` 数据归档为 `~/.dsh/surfcore-old-20261230`；
  - profile 中已禁用的旧 MCP 路径同步改为归档路径；
  - 真实 smoke 7/7（B站入记忆卡仍为 WARN），全量测试 **47/47 通过**。
- 配置访问层（2026-12-30 17:xx）：
  - 新增 `lib/config-access.js`（`getConfig/getModuleConfig/getBiliConfig`，实时读取不缓存）；
  - 已迁移 `bili.js`、`memory.js`、`qq.js` 三个核心模块的配置读取；
  - 新增配置 helper 契约测试；全量测试 **47/47 通过**；
  - `api.js` 等剩余直接 `core.config` 读取（约 138 处，含设置写入）保留，避免改变热更新语义。
- 超时复核（2026-12-30 16:xx）：
  - QQ 唱歌 tick 60s → 15min（整首 transport 转换可能几分钟）；
  - B站调度 30min、监听/互动 10min；`bili_watch_video` 10min、`bili_debrief` 15min；见闻兜底提取 2min；
  - QQ 无聊检查 5min；向量维护 10min；记忆复核 5min、日记 2min、语音探测 45s 保持；
  - 全量测试 **47/47 通过**。

## 交接核验（2026-12-30 17:55）
- 新会话接手，旧长会话 session-b06cb3f7 不再继续（手写交接文档 `docs/HANDOFF-20261230.md`）；
- 核验：`node tests/run-all.mjs` 47/47、`node scripts/smoke-test.mjs` 通过、`node scripts/real-smoke.mjs --base http://127.0.0.1:58684` 7/7、`node eval/run-behavior.mjs` 55/55、`node --check index.js/client.js` 通过；
- 将 2026-12-30 全天未提交改动提交为交接基线（路径/配置层、记忆复核与成长、后台超时、行为评测、vendor 文档等）；
- 待用户确认：旧归档 `C:\Users\User\surfcore-old-20261230` 与 `C:\Users\User\.dsh\surfcore-old-20261230` 是否删除；向量记忆是否要与主卡衰减同步（用户已确认：旧归档保留做参考、向量记忆保持现状）。

## 修复：桌宠语音没反应（ASR venv 路径 + API 鉴权）（2026-12-30 18:20）
- 现象：Ctrl+Alt+Z 说完后桌宠没有回复。
- 原因 1：旧 `C:\Users\User\surfcore` 归档后，`runtime/voice-local/.venv-gsv` 与 `.venv` 的 `pyvenv.cfg` 仍指向旧绝对路径 `.../surfcore/state/voice-packs/voice-local/runtime/python312|313` → venv python 启动报 `No Python at ...`，ASR 8768 起不来（err 日志持续刷）。已改到 `C:\Users\User\.dsh\surfcore-unified\runtime\voice-local\runtime\python312|313`；ASR 自动拉起，`/health` ok，转写实测通过。
- 原因 2：12-30 交接基线把 SurfCore API 路由从 `auth: 'anonymous'` 改成 `auth: 'required'`，桌宠 Electron helper 的 fetch 没有 DSH 登录 Cookie → `/api/pet/voice/transcribe`、`/api/pet/chat` 全部 401（helper 前端只清气泡不报错）。
- 修复：`registerApi` 为 `/dsh-surfcore-unified/api/pet/chat`、`/api/pet/voice/transcribe` 单独注册 `exact` + `auth: 'anonymous'` 路由（DSH webserver 规则：exact 优先于最长前缀），其余 `/api` 前缀仍 `required`；`api.handle` 内部回环/Host/Origin/JSON 校验保持不变。
- 测试：`tests/test-host.mjs` 断言 4 条路由（API required + pet-client anonymous + 两条 pet 语音 exact anonymous）；全量 **47/47 通过**。
- 生效验证：plugin reload 后匿名探针 `transcribe` 200（`"前买个萌在说。"`）、`pet/chat` 可达、`/api/health` 仍 401；helper 重启后热键 `Ctrl+Alt+Z/X registered=true`。

## 体检补齐（2026-12-30 18:30）
- 现有体检盲区：诊断页「体检」的 voice 只查 `ASR 配置` 不查 8768 是否真在线；`real-smoke` 不查 ASR/TTS/热键/venv；`API 未登录 401` 检查没覆盖桌宠 helper 免 Cookie 路由（所以 12-30 鉴权收紧后没被发现）。
- `lib/module-actions.js` checkModule：
  - voice 新增「ASR 服务在线」（`core.voice.status().asr.healthy`）与「语音 venv Python」（读 `.venv-gsv/pyvenv.cfg` 的 home，确认 python.exe 存在）；
  - pet 新增「桌宠语音热键 Ctrl+Alt+Z」（读 `pet/logs.txt` 最近一条注册记录）与「桌宠对话会话」（kv `pet:chat:state`）。
- `scripts/real-smoke.mjs`：7 → 13 项，新增：桌宠语音/对话接口免 Cookie 可达（非 401/403）、ASR `/health`、TTS `/v1/health`、语音 venv Python 路径有效、桌宠热键已注册。
- 验证：全量测试 **47/47 通过**；plugin reload 后 `real-smoke` **13/13 通过**。

## 开发脚本去旧路径（2026-12-30 18:40）
- 新增 `scripts/lib/dsh-dev.mjs`：从旧 surfcore 抽出 `discoverDshBaseUrl` / `discoverDshSessionCookie`（读取 `~/.dsh/.credentials.yaml` 的 `client-connection/browser-session` 密钥本地铸造 Cookie，无第三方依赖）；
- `scripts/inspect-client-loader.mjs`、`scripts/verify-dsh-client.mjs`、`scripts/verify-live-ui.mjs` 改为 `import './lib/dsh-dev.mjs'`；`verify-dsh-client` 的 `/api/overview` 请求补 Cookie（鉴权收紧后必需）；
- 验证：`node --check` 通过；`verify-dsh-client.mjs` 实跑当前 DSH（58684）：module URL found true / api ok true modules 9 qq ready；活动文件旧路径扫描 **0 处**；全量 **47/47 通过**。

## 修复：点歌失败提示外发 + 模型没走 B站兜底（2026-12-30 20:50）
- 现象：群里点《新贵妃醉酒》，模型回“已经排上了”，约 9 秒后群里收到“《新贵妃醉酒》没做成：网易云结果不唯一，无法自动确定原版；请先尝试B站搜索，仍不确定时再明确问用户要哪个歌手/版本或B站链接。”——给模型看的指令原样发到了 QQ；用户追问“你去b站找找吧”后才走 B站兜底。
- 原因：`qq_sing` 提交成功即返回 `ok=true`，网易云选源失败是异步的（job `1230-203742-f82468` 提交 9 秒后 failed/NeedsReview）；tick 发现 failed 后把 `publicCoverStatus(job).error`（模型口径）直接拼成 QQ 通知发送，模型没收到失败信息，自然没兜底。
- 修复：
  - `lib/modules/qq-sing/submit.js`：提交后加早期失败观察窗（`earlyFailWaitMs` 默认 15000ms，每 500ms 轮询）；窗口内 job failed 时标记 track finished/failed（tick 不再发重复通知），把 `ps.error` 抛回模型，模型同一回合即可按提示换源兜底；
  - `lib/modules/qq-sing/tick.js`：失败通知改用 `userFailureText()`（按 failure_type 输出人话），不再外发 `ps.error`；
  - `lib/modules/qq-sing/config.js`：新增 `earlyFailWaitMs`（默认 15000，0..60000）。
- 测试：`test-qq-sing` 新增早期失败抛错且不发群通知、NeedsReview 通知不含“请先尝试B站搜索”；全量 **47/47 通过**。
- 生效：plugin reload 后 `real-smoke` **13/13**；B站兜底任务 `1230-203938-f63042`（`BV1XB4y187sa`）已 done，成品经 record 发出（outbox 465 sent）。

## 点歌：删掉候选让用户选版本，网易云失败直接走 B站兜底（2026-12-30 20:55）
- `status.js`：`NeedsReview` 不再输出 `candidates`；`error` 改为「网易云结果不唯一，无法自动确定原版；直接走B站搜索兜底（用 bili_search 选视频后带 video_url 重调 qq_sing）。」；
- `prompt.js`：FULL/BRIEF/TOOL_USAGE 删除「B站也找不到再让用户从 candidates 选版本」的步骤，改为 B站也失败就如实告诉用户没找到；
- 测试：`test-qq-sing` 断言 NeedsReview 不暴露 candidates 且提示 B站兜底；`test-config-contract`/`eval` 契约同步；全量 **47/47**、eval **55/55** 通过；
- plugin reload 后 `real-smoke` **13/13**。

## 可莉全音域模型训练与接入（2026-12-30 21:30 → 2026-12-31 03:35）
- 素材包 `D:\RVC\datasets\klee_full\`：可莉原素材 16.9 分钟×2 + WORLD 保共振峰升调 +2/+3/+4（各 16.9 分钟）+ 德丽莎高音 33 段（1.8 分钟）；`train/` 1398 个 wav / 86.4 分钟；README/manifest/`_prepare.py` 齐全。
- 训练：RVC v2 / 48k / f0，bs 4，120 epoch（约 3 小时 25 分），权重 `klee_full.pth` + `klee_full_e10..e120_s*.pth`；索引 `logs/klee_full/added_IVF6549_Flat_nprobe_1_klee_full_v2.index`（807MB）。
- A/B（`D:\qq-ai-sing-data\ab\klee_full_20261231\`）：
  - 新贵妃醉酒（约 600Hz 高音段）：e120 最接近原唱（频谱平坦度 0.00172 vs 原唱 0.00084，旧 klee 0.00458）；
  - 青藏高原（李娜原版，205–240s，最高 ~837Hz）：原调下所有版本最高音都崩成宽带噪声（有声帧 9%–24%），e120 相对最好；**降 4 半音（→665Hz）e120 voiced 99%/音准 91%，降 6 半音（→593Hz）voiced 99%/音准 96%**。结论：模型有效覆盖到约 650–700Hz，800Hz+ 需降调或补持续高音素材。
- 接入：`lib/modules/qq-sing/voices.js` 与 `D:\RVC\tools\voice_switch.mjs` 新增 `klee_full`（label `可莉（全音域）`）；`qq-ai-sing/pipeline/hq_cover/pitch_fit.py` 的 `VOICE_F0` 增加 `klee_full: median 399 / p90 534`（实测 40 片）；生成试听 `sing-previews/klee_full.wav`；通过 `POST /api/sing/voice` 切换当前音色为 `klee_full`，`config.local.json` / `models.lock.json` 已更新，doctor **0 失败 0 提醒**，`rvc_stage` 冒烟 success，试听接口 200；全量测试 **47/47**。

## 人格卡版本备注（2026-12-31 12:45）
- `memory.js`：人格卡预设新增 `note` 字段（保存/列表/切换/删除均返回；新增 `action: 'note'` 修改备注，最长 200 字）；
- `client.js`：人格卡版本下拉选项带备注、下方显示「当前版本说明」；新增「修改备注」按钮；「另存当前为新预设」时同时询问备注；
- 白米现有两个预设已写备注：旧约「最早写的老版本：写得很细、例子和语料多，但规矩密、字数长（6982 字），比较费 token」；当前版「精简后的当前版本：更口语自然、不背规则，字数少一半多（3425 字）」；
- 测试：`test-modules` 覆盖 note 保存/修改；全量 **47/47**；API `/api/persona` 已确认返回备注。

## 回滚 5 分钟监听窗口 + 改用 qq_wait_for_messages 等待（2026-12-31 00:55）
- 按用户决定：`git revert` `4cfca9f`（5 分钟监听窗口）与 `67a3923`（监听提示），删除计划文档 `docs/PLAN-20261231-qq-active-phase.md`、删除 `config.json` 的 `listenWindowMs`；其他提交保留。
- 等待方式改为第二句（model 模式）：`config.json` 的 `advanced.socialV2.wait.mode: bridge → model`；不再注入【等待方式】的“不要调用 qq_wait_for_messages”，保留【潜水 / 唤醒建议】的 wait 观察。
- 防无限等待：`qq_wait_for_messages` 增加同回合连续等待上限（最多 2 次 / 累计 10 分钟，`timeout>=5000ms` 计数），超限返回 `{ timedOut:true, shouldSleep:true, limitReached:true, hint }`，提示设置潜水或结束本轮。
- 测试：`test-qq-handoff` 新增连续等待上限断言；全量 **47/47**、eval **55/55**；plugin reload 后 `real-smoke` **13/13**。

## wait 模式提示：不感兴趣继续 wait（2026-12-31 01:05）
- `prompt-blocks.js`：`wait.mode=model` 时【安静收尾】改为「不想接话/不感兴趣就继续调用 qq_read（method=qq_wait_for_messages）等待（同一回合最多 2 次 / 累计 10 分钟）；真想结束本轮才调用 qq_mark_read，结束这段对话用 qq_close_conversation；…」；bridge 模式保持原文。
- 测试：`test-advanced` 断言 model 模式提示与不再出现【等待方式】；全量 **47/47**；plugin reload 后 `real-smoke` **13/13**。

## 收尾两个小尾巴（2026-12-31 01:15）
- `config.json` 的 `wake.recommendedHint` 里“普通消息概率 0.05”改为 **0.15**（与 `recommendedProbability` 对齐）；
- `noActionLimit`：`turn/end` 时调用过 `qq_wait_for_messages`（`entry.waited` / `waitCount`）或成功调用 `qq_set_wake_config`（`entry.wakeConfigSet`）也算“有动作”，不再累计 `noActionCount`、不会清 `triggers`；`qq-tools` 在对应工具里给 pending entry 打标记。
- 测试：`test-qq-mark-read-count` 新增“静默设置潜水不算无动作且保留 triggers”；全量 **47/47**；plugin reload 后 `real-smoke` **13/13**。

## 高音自动降调：auto transpose 加高音区上限（2026-12-31 13:40）
- 问题：`qq-ai-sing/pipeline/hq_cover/pitch_fit.py` 的 auto 只看 f0 中位数；青藏高原中位 420Hz 与 klee_full 训练中位 417Hz 接近 → 不降调，但 p98 774–786Hz / 最高 802Hz 超出模型有效覆盖（约 650–700Hz），高音段仍会崩。
- 实测（2048 窗自相关 f0，UVR vocal）：青藏高原整曲 p50 420 / p98 774–786；高潮段 205–240s p98 762；Let Me Go p50 394 / p98 596；鸳鸯戏（网易云）p50 246 / p98 374；鸳鸯戏（B站 等什么君版）p50 274 / p98 647；新贵妃醉酒 p98 697；赤伶 p98 445；1230-154305 p98 621。
- 改 `pitch_fit.py`：
  - `measure_f0` 返回 dict `{median, p90, p98, frames}`；`suggest_transpose` 同时接受 dict 与旧的中位数数字；
  - 保留中位对齐（差 <4 半音不动），新增 `SAFE_CEILING_HZ = 650`：移调后源 f0 p98 超过 650 就把移调量压到刚好不超（`cap = floor(12*log2(650/p98))`，只往下压，不额外上抬）；
  - `pipeline.py`：auto 时把 `transpose_stats` 一并写进 `result.json`。
- 回测（klee_full）：青藏高原整曲 0 → **-4**；高潮段 -3；Let Me Go 0（不变）；鸳鸯戏网易云 +8（不变）；鸳鸯戏 B站 **+7 → 0**（p98 647 升调后会 969Hz）；新贵妃醉酒 0 → -2；赤伶 0；1230-154305 +4 → 0。
- 测试：新增 `qq-ai-sing/pipeline/hq_cover/tests/test_pitch_fit.py`（6 条：中位对齐、高音上限、只压不抬、非法输入、measure_f0 分布、pipeline auto 走 transpose_stage 且 result 带 stats）；hq_cover 全量 341 条：340 通过 + 1 跳过 + 1 个既有失败（`test_repo_health.test_no_machine_specific_paths` 命中本机未跟踪的 `config.local.json` / `README_netease_cookie.md`，与本轮无关）。
- 端到端（不发送）：用 A/B 的《青藏高原》李娜原版音源跑 `pipeline.process(mode=full, transpose=auto)` → `transpose=-4`、`transpose_stats={median:420, p90:565.4, p98:773.7, frames:463}`、quality_passed；成品 `D:\qq-ai-sing-data\runs\render-qingzang-auto-full\mix\cover_klee_full_24bit.wav`（241.2s）；高潮段（对齐 trim 后 202.1–237.1s）voiced 80.9% / p90 658Hz / ≥800Hz 0.6%（对照 A/B 验证过的 -4 e120：87.2% / 667Hz / 1.1%）。
- 注：`C:\Users\User\qq-ai-sing` 仓库 12-28 以来未提交的 12 个改动 + 8 个未跟踪文件仍未提交（本轮只改 `pitch_fit.py` / `pipeline.py` / 新增 `tests/test_pitch_fit.py`）。

## QQ 直呼唤醒后进 active 活跃期（2026-12-31 14:40）
- 背景：查群会话（session-56c76c74，31 个 turn）与全部 17 个 QQ 会话历史，`qq_wait_for_messages` / `qq_set_wake_config` 调用次数都是 0；"沉睡前观察"只在 `qq_set_wake_config(diving)` 时检查，而群会话默认就是 `diving`（`sleepUntil=0`），永远走不到；长会话里还留着 15 条旧 bridge 模式"不要调用 qq_read"提示词（12-31 13:20 起才变成 model 模式）。
- 用户逐条确认：① 只直呼类（@/名字/拍/关键词，`gate.direct===true`）唤醒 → 群聊切 `active`；② active 期间普通消息**不放行** 36 秒最小间隔（`minWakeGapMs=36000` 照旧，仍受每分钟/每小时/每日次数和每日费用上限约束）；③ `qq_wait_for_messages` 满足（`timeoutMs ≥ preSleepWaitMs` 且无新消息）→ 自动切回默认 `diving`，保留模型手动 `qq_set_wake_config`；④ `noActionLimit` 保留原样（兜底）；⑤ 切回后 `sleepUntil=0`（无限期，按 `recommendedDefaultInfinite`）；⑥ active 加 10 分钟兜底（`activeUntil`）自动回默认；⑦ 仅在 `wait.mode=model` 生效，私聊不切。
- 改动：
  - `lib/advanced/qq-gate.js`：`advState` 加 `activeUntil`；新增 `ACTIVE_MAX_MS=600000`、`enterActive` / `leaveActive` / `advStateNow`；`evaluateWakeGate` 改用 `advStateNow`（active 到期自动回默认）；
  - `lib/modules/qq.js`：唤醒通过后 `group + gate.direct + wait.mode=model` → `enterActive`；
  - `lib/modules/qq-tools.js`：`qq_wait_for_messages` 沉睡前观察完成时 `leaveActive`；`qq_set_wake_config(active)` 写 `activeUntil` / diving 清掉；`qq_social_state` 用 `advStateNow`；
  - `lib/prompt-blocks.js`：model 模式新增【活跃期】说明（直呼唤醒→active；回完话调 `qq_wait_for_messages(timeoutMs=300000)`，没人说话自动切回 diving）；
  - 测试：新增 `tests/test-qq-active-phase.mjs`（闸门纯逻辑 + 集成：@ 唤醒切 active、active 普通消息唤醒、wait 完成自动回 diving、提问不切 active、手动 active/diving 的 activeUntil）；`test-advanced` 断言【活跃期】。
- 验证：全量 **48/48**、eval **55/55**；plugin reload 后 `real-smoke` **13/13**（重载瞬间 ASR 8768 会重启，等几秒再跑）。

## 私聊不进入等待（2026-12-31 14:46）
- 问题：model 模式的【安静收尾】/【潜水 / 唤醒建议】之前群聊私聊共用，私聊里模型也可能调 `qq_wait_for_messages(300000)` → 私聊会话"一直思考" 5 分钟；私聊每条消息都会叫醒（reason=private），根本不需要沉睡前观察（`enterActive` 本来也只对群聊直呼生效）。
- 改：`prompt-blocks.js` 私聊单独一段【安静收尾】（明确"私聊每条消息都会叫醒你，不需要沉睡前观察/等待（不要调用 qq_wait_for_messages）"），私聊不注入【活跃期】和【潜水 / 唤醒建议】；`qq-tools.js` 的 `qq_wait_for_messages` 在私聊里最多等 5 秒（安全网）。
- 测试：`test-advanced` 加私聊提示断言；全量 **48/48**；reload 后 `real-smoke` **13/13**。
- 注：14:45 重载插件时打断了群里一个正在跑的 5 分钟 wait（工具返回 `Error: statement has been finalized`）；群状态 active、`activeUntil=14:50:03`，到点后 `advStateNow` 兜底自动回 diving。

## QQ 对话模式重做：original（去 wait）/ always（新消息都交模型判断）（2026-12-31 16:50）
- 用户拍板：不做三套模式；**原来的模式保留（去掉 wait）+ 新增 always 模式**，可切换；鱼群守则保留但默认关闭；tokenGuard 调高；直呼立即、普通消息合并窗口 6 秒。
- `advanced.socialV2.conversation`：`mode`（`original` 默认 / `always`）、`mergeWindowMs`（6000，1000–30000）。设置页 QQ → 对话模式。
- **两模式都删**：`qq_wait_for_messages` 工具（+ 连续等待上限、`preSleepWaitAt`/`preSleepWaitSatisfied`、私聊 5 秒 cap、`wait.*` 配置 8 项 + 设置页项、`wait.mode` 提示、【等待方式】、【安静收尾】wait 文案、"沉睡前观察"门禁、wait 完成自动切回 diving）；`wake.preSleepWaitEnabled/preSleepWaitMs`；死代码 `wake-batch.js` + `wake.batchWindow*`；`qq-tool-restrict` 过时条目 `qq_sing`/`qq_sing_status`；QQ 预设去掉 `tool-ask-user`/`tool-todo`（`ask_user_question`/`todo_write` 从白名单删）。
- **original**：逐条闸门（@/名字/拍/关键词/提问/15% 概率）+ 直呼切 active（10 分钟兜底）+ `qq_set_wake_config`（**去掉 preSleepWait 门禁**；diving 直接可设）+ 【活跃期】/【潜水 / 唤醒建议】（recommendedHint 文案去掉 wait）；active 到期自动回默认。
- **always**：直呼立即唤醒；非直呼进**合并窗口**（`now - 最早 received 消息时间 >= mergeWindowMs` 才唤醒，`reason:'batch'`；否则 retryable，`retryAfterMs` 剩余）；批量投递时 `buildWakeContext` 把 inbox 未读内联；`mustReply`（atSelf/nameMention/pokeSelf/replyToSelf/关键词/直接针对它的提问正则 `isDirectedAtAi`）→ 提示"请回复消息"；否则提示"判断是不是在对你说话…不回就 `qq_mark_read`"；`qq_set_wake_config` 调用报错；tokenGuard：`reason:'batch'` 放行 `minWakeGapMs`（`bypassGap` 参数）。
- **鱼群守则**：保留，`DEFAULT_QQ_FISH_GUARD.enabled=false`（默认关闭，设置页"启用 B站鱼群保护"开关可开）；`qq-gate` 的 fishGuard 判定保留（enabled 时才生效）。
- **tokenGuard 默认**（config.json 已改）：`maxWakesPerDay 240→800`、`maxWakePerMinute 5→10`、`maxWakePerHour 100→300`、`minWakeGapMs 36000→0`；`maxDailyCostCNY 45`、`maxOutboundPerTurn 12` 不变。
- **drain 重试**：`reason:'batch'` 的 retryable 用 `retryAfterMs`（最小 200ms），不再等 15 秒。
- **提示词**：`PROMPT_RULES_VERSION` → `2026-12-31.1`（让已有会话下一轮刷新静态段，换成新【安静收尾】/【活跃期】）；always 直呼带【群聊消息】请回复消息。
- **测试**：新增 `tests/test-qq-conversation-modes.mjs`（original：@ 唤醒 active、`qq_set_wake_config` 无门禁、wait 工具不存在；always：合并窗口批量投递、mustReply 文案、直呼立即、`qq_set_wake_config` 报错）；删除 `test-qq-active-phase.mjs`；改 `test-advanced`（prompt 两模式断言 + fishGuard 默认关）、`test-qq-handoff`（删 wait 段）、`test-qq-mark-read-count`（第 4 段去 preSleepWaitAt）、`test-settings-schema`（字段数 368→357）。
- **验证**：全量 **48/48**、eval **55/55**、`smoke-test` OK；数据 `config.json` 已备份并更新（`conversation`、tokenGuard、删 wait.*/wake 冗余、fishGuard.enabled=false）；插件重载（`plugin_manager set_plugin` 提示 restart-required 时实际已重启，DSH 新端口 **55068**）后 `real-smoke` **13/13**。
- **注意**：DSH 重启后 Web GUI 端口从 63793 变为 55068；`scripts/lib/dsh-dev.mjs` 的 `discoverDshBaseUrl()` 会自动发现。

## QQ always 模式重做：判断轮（reply/skip）+ 完整增量回复 + 新限流（2026-12-31 18:30）
- 用户拍板（多轮确认后的最终设计）：
  - 群聊**每条新消息立即**交给模型判断（**关掉合并窗口**；`conversation.mergeWindowMs` 设置/字段已删除）；私聊不变。
  - **两阶段**：普通群消息 → **判断轮**（瘦身 prompt：只带【未读消息】【最近消息】+ 当前消息 + 一句「判断该不该接，只输出 reply 或 skip」；不带人设/记忆/规则/表情/发送节奏）→ 模型输出 **reply** → 同一会话补一份**完整增量**（记忆/梗/人设规则/表情/发送节奏 + 【回复】标记）让它真回；**skip** → 消息标 skipped（不重判、但留在【最近消息】里给后文参考）、不注入、不回复。
  - **直呼类**（@/名字/拍/关键词/引用/私聊）不走判断轮，直接完整 prompt + 请回复消息。
  - **新防爆破**（替代旧 tokenGuard 的唤醒预算）：普通判断轮**滑动 10 分钟最多 10 次**（点名不算、不受限）；超了普通消息暂时不接收（retryable，留在 inbox，窗口滑出后自动恢复）；**旧 tokenGuard 在 always 模式停用**（每日次数/每分钟/每小时/最小间隔都不再用），**保留每日花费上限 45 元**（`dailyCost`，超了暂停）；original 模式 tokenGuard 照旧。
  - **reply 后 30 秒冷却**：判断 reply 并真实回复后 30 秒内普通消息不再自动接话（`replyCooldown`，直呼不受限）。
  - **首轮全量**：会话还没注入过静态段（新会话/rollover 后）时，判断轮走完整 prompt（首轮全量），不让判断轮缺人设；之后才是瘦身判断轮。
- 代码：
  - `lib/advanced/qq-gate.js`：删 `mergeWindowMsOf`；`advState` 加 `judgeTimes`/`replyCooldownUntil`；新增 `JUDGE_WINDOW_MS/JUDGE_MAX_PER_WINDOW/judgeRateInfo/recordJudgeRound/dailyCostCapCNY`；`evaluateWakeGate` always 非直呼 → `reason:'judge'`（立即），并做 replyCooldown / 每日花费 / 判断轮 10 分钟 10 次 限流；always 不再走 tokenGuard 唤醒预算（保留每日花费上限）。
  - `lib/modules/qq.js`：删本地预判 skip 与 batch 合并窗口；`buildJudgePrompt`（瘦身）；`parseJudgeVerdict`（reply/skip 解析，容错）；`continueJudgeReply`（同会话补完整增量回复、设 30 秒冷却）；turn/end 判断轮分支（reply → continueJudgeReply；skip → 标 skipped + safeDrain）；judge 唤醒记 `recordJudgeRound`。
  - `lib/prompt-blocks.js`：`buildQQPrompt` 加 `judgeReply` 选项（回复轮加【回复】标记）。
  - `lib/settings-schema.js`：删 `conversation.mergeWindowMs`，更新对话模式 hint；字段数 357→356（测试同步）。
  - 数据 `config.json`：`conversation = { mode: 'always' }`（删 mergeWindowMs）。
- 测试：重写 `tests/test-qq-conversation-modes.mjs`（gate：always 立即 judge / 10 分钟 10 次限流+点名不受限 / replyCooldown / dailyCost；集成：普通消息→判断轮瘦身 prompt（不含【安静收尾】）→skip 标 skipped 不发回复→reply 补完整增量含【回复】+【安静收尾】+30s 冷却；直呼直接完整 prompt；首轮全量）。
- 验证：全量 **48/48**、eval **55/55**；重载插件后 `real-smoke` **13/13**。

## 网易云选歌放宽（B 档）+ 诊断（2026-12-31 20:15）
- 用户反馈「网易云每次都失败」；诊断结论：**不是登录问题**——cookie 有效（账号 271826463，VIP 正常），搜索/取无损链接都成功（实测 圣诞结 65355 → FLAC 799kbps）。
- 真正原因：① 选版歧义（`圣诞结 陈奕迅` 4 个精确同名专辑版 → `select_candidate` 要求唯一 → NeedsReview）；② 无版权（`恭喜发财 刘德华` 唯一精确匹配 109827 无版权、取不到 url）；插件把两类都显示成「网易云结果不唯一」。
- 用户选 B 档（放宽选歌）：`qq-ai-sing/pipeline/hq_cover/song_resolver.py` 新增 `resolve_relaxed()`：标题模糊匹配（精确/包含）+ 歌手尽量匹配（给了歌手就必须歌手匹配，不换人）+ 不要求唯一；排序：非变体 → 匹配分 → 官方原版徽标 → 搜索顺序；依次探测无损可用性（最多 12 个），取第一个可用的。`source.py` 的 `acquire_lossless` 严格路径失败（歧义/截断解析失败）→ 回退 `resolve_relaxed`；仍失败才 NeedsReview。`test_reported_bugs.py` 同步断言。
- 实测：`圣诞结 陈奕迅` → 网易云 track 65355《圣诞结》陈奕迅《你的陈奕迅 国语精选》FLAC 799kbps（28MB）下载通过；`恭喜发财 刘德华` → 官方版无版权，放宽后选到刘德华《恭喜发财之一家人》（2007 香港演唱会 live 版）；`大鱼 周深` → 516823132《大鱼 (唱片版)》周深。
- 插件 `lib/modules/qq-sing/status.js` NeedsReview 文案改为「网易云没选到可用的无损版本（歧义/无版权/无可用音源）；直接走B站搜索兜底」。
- 验证：插件全量 48/48、eval 55/55；pipeline 单测除 pre-existing `test_repo_health`（config.local.json/README 里有本机路径）外全过；重载插件后 real-smoke 13/13。

## 网易云放宽选歌改「标题精确优先」（2026-12-31 20:25）
- 用户确认标题精确优先（会选到别人的同名歌）：`resolve_relaxed` 排序改为 **排除变体（bootleg/DJ/remix/cover/翻唱/live/童声/串烧/伴奏…）→ 标题精确 > 包含 → 同标题内歌手匹配 → 官方原版徽标 → 搜索顺序**；歌手不再硬性要求。变体只是排到最后（没有非变体可用时才用）。新增 `_RELAXED_VARIANT` / `_relaxed_variant()`。
- 实测：`恭喜发财 刘德华` → Higher Brothers《恭喜发财》（标题精确、原版徽标、非变体；刘德华原版 109827 无版权、live 版是变体排后）；`圣诞结 陈奕迅` → 65355（标题精确+歌手匹配）；`大鱼 周深` → 516823132《大鱼 (唱片版)》周深；`JINGLE BELLS` → 儿歌多多版。
- 复核：登录/会员正常（G弦上的魔王彡 id 271826463、vipType 11、红V1、音乐包到期 2027-01-03 23:59:59）；`109827 恭喜发财` privilege `st=-200`（无版权），standard~hires 五档全部 code 404。
- 验证：pipeline 单测 342 项除 pre-existing `test_repo_health` 外全过；插件 48/48、eval 55/55。

## 网易云放宽选歌最终版：原版歌判定（去版本说明）→ 歌手 → 徽标（2026-12-31 20:45）
- 用户澄清「标题优先」= 按标题确认**是不是原版歌**：去掉版本说明后标题 == 点歌标题才算原版（《大鱼 (唱片版)》算，《恭喜发财之一家人》不算）；确认原版后再优先原歌手，没有原歌手才选别的歌手的原版。
- 最终排序（`resolve_relaxed`）：**排除变体 → 是不是原版歌 → 标题精确(3)/包含(2) → 同标题内歌手匹配 → 原版徽标(originCoverType=1) → 搜索顺序**；变体排最后兜底。
- 新增 `_strip_edition_notes()`（去掉括号里的版本说明：唱片版/专辑版/正式版/完整版/主题曲/片尾曲/插曲/印象曲/OST/原唱：XX 等；括号含变体词则保留）+ `_is_original_title()`；`_relaxed_title_artist_score` 返回 `(original, title_level, artist_level)`。
- 实测：`大鱼 周深` → 516823132《大鱼 (唱片版)》周深（原版+原歌手）；`恭喜发财 刘德华` → 109827 无版权 → 1342022280 Higher Brothers《恭喜发财》（别家原版）；`圣诞结 陈奕迅` → 65355；`JINGLE BELLS` → 儿歌多多版。
- 复核 `_is_original_title` 用例：大鱼 (唱片版)✓、恭喜发财之一家人✗、大鱼（原唱：周深）✓、大鱼 (Live)✗、大鱼（钢琴版）✗、大鱼(纯享版)✓。
- 验证：pipeline 单测 342 项除 pre-existing `test_repo_health` 外全过。

## 网易云最终规则：只认原版，判定失败直接 B站兜底（2026-12-31 20:50）
- 用户定：不再「放宽选别人/翻唱/live」——网易云搜索后**只判定原版**（标题去掉版本说明后 == 点歌标题；给了歌手就必须歌手匹配；排除变体）；原版能播无损就用，判定失败或原版不能播 → `NeedsReview` → 直接走 B站兜底。
- `song_resolver.py`：`resolve_relaxed` 改为 `resolve_original`（保留旧名 alias）——只收「原版 + 歌手匹配（如给了歌手）+ 非变体 + 无损可播」候选；排序 原歌手匹配 → 原版徽标 → 搜索顺序；探测最多 20 个，全不可用 → 失败。
- `source.py`：严格选版失败（歧义/截断/无匹配）→ `resolve_original`；仍失败 → `NeedsReview("网易云没有可用的原版无损音源；请走B站搜索兜底。")`；严格选到但取无损失败（如 109827 无版权）→ 也试一次 `resolve_original`，不行转 NeedsReview（B站兜底）。
- 实测：`圣诞结 陈奕迅` → 网易云 65355（下载通过）；`大鱼 周深` → 516823132《大鱼 (唱片版)》周深；`死了都要爱` → 387812 信乐团；`JINGLE BELLS` → 2110378878；`恭喜发财 刘德华` → NeedsReview（网易云原版无版权）→ B站兜底。
- 验证：pipeline 单测 342 项除 pre-existing `test_repo_health` 外全过；`test_reported_bugs` 断言同步。

## 唱歌方法写入提示词 + 副歌按歌词时间切（2026-12-31 21:30）
- 看了雪雪的视频《教大肥鱼唱歌》（BV1YYS7z7E91）前半段给鱼的部分：挑熟歌 → 抄词念顺画换气杠 → 先挑 40 秒副歌反复唱 → 按歌词时间切（避开长间奏）→ 末句别往上顶、换气提前半拍 → 唱完自己听三处（多字/断拍/抖），哪句坏了只重唱那句，听不下去别发。
- `qq-ai-sing/pipeline`（工作区未提交）：`process(..., segment_start, segment_end)`；`hq_cover/jobs.py` 的 `submit`/`render` 加 `--segment START-END`（原曲时间轴秒）；`mode=chorus` 且有 segment 时按该段裁剪（换算前导静音偏移），quality 记 `source_segment`。
- 插件：`lib/modules/qq-sing/prompt.js` 的【唱歌】加「唱法」4 条（挑熟歌/看歌词时间、副歌用 chorus+segment 按歌词切、transpose auto 压高音、哪句坏了只重唱那句）；`tools.js` 的 qq_sing 加 `segment` 参数；`submit.js` 校验格式（`起-止` 秒）并传 `--segment`。
- 实测：赤伶（李玉刚版）副歌 89.0–132.0（43 秒，含「台下人走过…谁是客 + 啊……」）→ 自动变调 -3（p98 735Hz > 650 上限）；整首 full 298 秒 → 变调 0（p98 639Hz）；两版 quality_passed，true peak -1.2dBFS，0 削波。成品：`D:\qq-ai-sing-data\runs\test-chiling-seg\mix\chiling_chorus_89-132.mp3`、`...\test-chiling-full\mix\chiling_full.mp3`。
- 耗时：副歌 43 秒 62 秒（UVR 32s + 变调 7s + RVC 14s）；整首 298 秒 2 分 39 秒（UVR 112s + RVC 34s）。
- 还没做：自检三处（多字/断拍/抖）+ 交付前 hold + 只重唱那句（代码级）；自动按歌词选副歌窗口（现在要手动传 segment）；qq-ai-sing 改动未提交。
- 验证：全量 48/48、eval 55/55；重载插件后 real-smoke 13/13。

## 唱歌自检 + 自动按歌词选副歌（2026-12-31 21:45）
- `qq-ai-sing/pipeline/hq_cover/selfcheck.py`（新）：按歌词时间戳逐句自检——`break`（voiced<0.6）/ `wobble`（f0_std > max(4, 2.2×全曲中位)）/ `gap`（句内 >=1.5s 能量塌陷）/ `push`（末句 p98>650Hz 或响度>中位×1.41）；8k 重采样 + 自相关 f0（八度校正 + 抛物线插值）；`offset` 支持 chorus 切段（issues.time 报原曲时间）；只报告不改音频，`SING_SELFCHECK_MODE=hold` 时转 `DeliveryHeld`。
- `chorus.py`：`lyric_lines()` 抽出；`pick_chorus_by_lyrics(source, duration, seconds=40, source_path)`——行首起/行尾止、22–48s、窗口内无长间奏、能量×时长加权打分；无歌词/无合格窗口返回 None。
- `pipeline.py`：chorus 没传 segment 时自动用 `pick_chorus_by_lyrics`（回退 `first_section_end`）；`quality['source_segment']` 记 auto；mix 后写 `quality['selfcheck']`；`SING_SELFCHECK_MODE=hold` 时 `selfcheck.passed===false` → `DeliveryHeld`。
- `jobs.py`：`job['selfcheck']` 带上；`run()` 只在有 segment 时才传 `segment_start/segment_end`（保持旧测试断言）。
- 插件：`qq-sing/status.js` 把 `job.selfcheck.issues`（kind/line/time/detail，最多 5 条）放进 status；`prompt.js` 第 4 条改为「status 里 selfcheck.issues 报 break/wobble/gap/push 就用 segment 只重唱那句（time 是起止秒）」。
- 实测：赤伶 full → selfcheck 报 2 条（line29 gap + push p98=800Hz）；赤伶 chorus（offset 89）→ passed；`--mode chorus` 不传 segment → 自动挑 189.36–224.31（34.9s，含「台下人走过…情字难落墨」）；耗时 ~0.8s。
- 测试：新增 `test_selfcheck.py`（5 项）、`test_chorus_picker.py`（3 项）；pipeline 351 项除 pre-existing `test_repo_health` 外全过；插件 48/48、eval 55/55。
- 未做：qq-ai-sing 提交（工作区还混着之前未提交的改动，待整理）；wobble 阈值较保守（8k f0 精度有限）。

### 收尾（21:55）
- wobble 判据改为 **jitter（相邻 voiced 帧 2.5–9 半音跳变占比）+ f0_std 兜底**：赤伶全曲 jitter 0–0.057（阈值 max(0.25, 4×中位)）→ 不误报；新增合成 wobble 测试（50ms 交替 300/430Hz）→ 命中。`test_selfcheck` 6 项。
- qq-ai-sing 提交整理（工作区已清）：`af61c13 feat(pipeline): original-only NetEase selection with Bilibili fallback (resolve_original)`、`4a9ebdb feat(pipeline): leading-silence trim, SILK/MP3 transport, pitch_fit ceiling, lyric-timed chorus segment, auto chorus, selfcheck`。
- pipeline 352 项单测：仅 pre-existing `test_repo_health` 失败；注意 GPU 被 ASR/桌面程序占着时 `assert_gpu_free` 会让几个 mock 测试报「显卡被占用」——用 `SING_GPU_MIN_FREE_MIB=0` 跑可绕过（环境问题，非代码）。

## QQ 卡片（B站分享卡）解析（2026-12-31 22:20）
- 问题：B站卡片进来是 `[CQ:json,data={…}]` 原始 CQ 码（HTML 转义 `&#44;`/`&#91;` + JSON 转义），`textOfMessage` 不认 json/xml 段 → 退回 raw_message，1.2KB 乱麻进 prompt，链接埋在 `meta.detail_1.qqdocurl`；卡片无 @/名字，original 不唤醒、always 大概率 skip。`bili_read.resolveBvid` 本来支持 b23.tv 短链，只是模型拿不到干净链接。
- `lib/modules/qq.js`：新增 `htmlUnescape()` + `cardText()`（json/xml 卡片 → `[QQ卡片] 标题：描述 链接`；支持 `[CQ:json,data=...]` 兜底、OneBot json/xml 段、meta.detail_1 / meta.news / prompt / xml url+brief）；`textOfMessage` 处理 json/xml 段并在 raw_message 兜底时调 `cardText`。
- `lib/modules/bili-tools.js`：bvid 参数描述改为「BV 号、含 BV 号的链接，或 b23.tv 短链」。
- 测试：新增 `tests/test-qq-card.mjs`（真实 B站卡片 CQ:json 兜底 / json 段 structmsg / xml 段 / 普通文本不受影响）；插件 49/49、eval 55/55；重载后 real-smoke 13/13。

## 发送端限制全部关闭（2026-12-31 23:00）
- 用户要求「发送端的限制都关了」。数据 `config.json`（备份 `config.json.bak-before-send-limits-20261231`）：
  `send.burstEnabled=false`（不再按条间隔 1~3s / 20% 长间隔）、`burstMaxMessages=0`、`maxSendPerMinute=0`、`maxSendPerHour=0`（不限每分钟/每小时条数）、`maxMessageChars=0`（不再按字数自动拆条）、`longGapProbability=0`；`tokenGuard.maxOutboundPerTurn=9999`（每轮出站条数上限实质关闭）。
- 保留：接收端的 10 分钟 10 次普通判断、reply 后 30 秒冷却、收尾冷却 20 分钟、每日 45 元花费上限；outbox 失败重试 3 次（可靠性，不是限制）。
- 重载插件后 `real-smoke` 13/13；API `/api/settings/values` 确认新值已生效。

### 调整（23:05）：条间间隔改回来
- 用户要求把「每条间隔 1~3 秒 + 20% 概率停顿 5~10 秒」改回来：`send.burstEnabled=true`、`longGapProbability=0.2`（`burstIntervalMinMs 1000` / `MaxMs 3000`、`longGapMinMs 5000` / `MaxMs 10000` 不变）。其余发送限制仍关闭（`maxSendPerMinute/Hour=0`、`maxMessageChars=0`、`maxOutboundPerTurn=9999`、`burstMaxMessages=0`）。已重载，real-smoke 13/13。

## 角色存储整合（人格+记忆+状态收进角色目录）+ 导出（2026-12-31 23:35）
- 目标：`characters/<id>/` = 完整角色（人格 + 记忆 + 状态 + 身份对齐），复制/打包一个目录就是完整备份；旧位置保留可读（兼容）。
- 新 `lib/advanced/character-state.js`：`readLightMemory/writeLightMemory`（原 `qq:memory:<key>` → `state/light-memory.json`）、`readSummary/writeSummary`（`qq:summary:<sid>` → `state/summaries.json`）、`readPetChatState/writePetChatState`（`pet:chat:state` → `state/pet-chat.json`）；**读：新位置优先，没有回退旧 kv；写：新位置 + 镜像回旧 kv**。
- `lib/advanced/alignment-store.js`：对齐文件搬到 `characters/<id>/alignment/alignment.json` + `alignment-brief.md` + `alignment-for-bili.md`（读新优先、写新+镜像旧根目录；`alignmentBriefFile(core, platform)` 给 prompt 用）。
- 接线：`qq.js` getLightMemory/setLightMemory、`qq-tools.js` summary 写入、`pet.js` load/savePetChatState、`model-sync.js` / `module-actions.js` 读 pet 会话、`memory.js` getAlignmentText。
- 新 `lib/advanced/character-storage-migrate.js` + `scripts/migrate-character-storage.mjs`：幂等迁移（备份到 `backups/storage-migration-<ts>/`：旧 alignment/bili 文件 + kv-backup.json；搬 light memory/summaries/pet-chat/alignment；根目录旧 `bili-memory.json` 归档）。已在真实数据执行：1 轻量记忆、5 摘要、pet-chat、alignment、bili 旧副本归档；备份 `backups/storage-migration-20261231152921`。
- 新 `lib/advanced/character-export.js` + `scripts/export-character.mjs`：tar.gz（自写 ustar + gzip，无外部依赖），含 `manifest.json`（文件清单 + sha256）+ `README.md`（恢复步骤）+ 角色目录全部文件；`--no-backups` 可跳过 .bak 备份。真实导出：`backups/char-xiaojingyu-20261231153035.tar.gz`（13.4MB / 105 文件）。
- 测试：新增 `tests/test-character-storage.mjs`（新位置读写/旧 kv fallback/alignment 新路径/迁移幂等/导出 tar 内容）；插件 **50/50**、eval 55/55；重载后 real-smoke 13/13、体检 36/36（重载瞬间 voice 模块 pending 会 34/36，等 10 秒恢复）。

### 设置页导出按钮（23:40）
- `character-export.js` 加 `exportCharacterText()`：文字版 Markdown（人格整卡/日常/语气/场景 + 长期记忆 memory-card.md + B站记忆 + 成长 + 身份对齐 + 轻量记忆/收尾摘要）；`exportCharacter`/`exportCharacterText` 都支持 `dir`（默认数据目录\backups）。
- `api.js`：`POST /dsh-surfcore-unified/api/character/export` `{format:'bundle'|'text', dir?, out?, skipBackups?}`（dir 相对路径按 dataDir 解析）。
- `client.js`：设置 → 角色 tab 新增「导出人格与记忆」卡片：导出目录输入框（留空=数据目录\backups，可填绝对路径）+「导出角色包（tar.gz）」「导出文字版（.md）」两个按钮，结果行显示导出路径和大小。**需要刷新设置页**才看到新卡片。
- 实测（live API）：文字版 `backups\char-xiaojingyu-20261231153846-text.md` 368KB；角色包 `backups\char-xiaojingyu-20261231153847.tar.gz` 13.4MB / 105 文件。
- 测试：`test-character-storage` 补文字版 + API 路由；插件 50/50、eval 55/55、real-smoke 13/13。

### 载入角色包（23:45）
- `lib/advanced/character-import.js`：`importCharacter({dataDir, file, asNewId?, setCurrent?})` —— gunzip + 解析 tar + 校验 `manifest.json`（format）+ 每个文件 sha256 + 防路径穿越（只允许 `characters/<id>/...`，禁止 `..`/`\\`）；目标角色目录存在时先整目录备份到 `backups/char-import-backup-<id>-<ts>/` 再覆盖；补 `characters/index.json` 条目；`setCurrent` 时写 current.json（epoch+1）；支持 `asNewId` 导入成新角色。
- `api.js`：`POST /dsh-surfcore-unified/api/character/import` `{file, asNewId?, setCurrent?}`；成功后自动 `reloadModule(core,'memory')`。
- `client.js`：设置 → 角色新增「载入角色包」卡片（路径输入框 + 「载入角色包」按钮，结果行显示 id/文件数/备份路径）。
- `scripts/import-character.mjs --file <tar.gz> [--as-new-id X] [--set-current]`。
- 实测（live API）：坏路径 → 400「找不到文件」；真实角色包导入为 `char-import-check` → 103 文件 ok，随后清理并 reload memory。
- 测试：`test-character-storage` 补 导出→载入回环 / 覆盖前备份 / asNewId+setCurrent / 路径穿越拒绝 / API 导入；插件 50/50、eval 55/55、real-smoke 13/13。

## 数据目录大扫除（2026-12-31 23:50 → 2027-01-01 00:05）
按「记忆模块同款混乱」审计结果做整合（只搬存储、不改功能；读新优先回退旧、写新+镜像旧；先备份再迁移；幂等）：
- **B站**：
  - 新 `lib/advanced/bili-state.js`：`bili/state/kv.json` 承接 state.db 里所有 `bili:*` kv（计划/作息/监听游标…）；`biliStateSubdir()` 兼容旧目录（`bili-dynamics/`、`bili-share/` 未迁移时仍可读）；`bili.js`/`bili-tools.js` 的 kv 读写全部改走包装（写新+镜像 kv）。
  - `bili.js` 的 share/dynamics stateDir 改为 `bili/state/share`、`bili/state/dynamics`（未迁移时 fallback 旧目录）。
  - 新 `lib/advanced/bili-storage-migrate.js` + `scripts/migrate-bili-storage.mjs`：kv → kv.json、目录搬家、`secrets/bili-credentials.json` 归档；按日期旧计划键（`schedule:<date>:*`/`dailyDynamic:plan:<date>`/`shareDynamic:plan:<date>`）保留最近 7 天、旧的从 kv 删。实测迁移 51 键、2 目录搬家、旧凭据归档；备份 `backups/bili-storage-migration-20261231155951`。
- **跟角色走**：
  - `character-state.js` 新增 `diaryFile/readDiary/writeDiary`（→ `characters/<id>/diary.json`，旧 `diary/diary.json` fallback+镜像）与 `readPetMemory/writePetMemory/petMemoryFile`（→ `characters/<id>/pet/memory.json`）；`diary.js`、`pet.js` 接上；`character-storage-migrate.js` 补搬 diary/pet-memory。
  - 实测：`characters/char-xiaojingyu/diary.json` 35.8KB（43 篇）、`pet/memory.json` 1KB；`/api/diary` count 43 ok。
  - `self-identity.json` 不搬：它是机器人 QQ 账号身份（全局一个号），不是角色内容。
- **清扫**：新 `lib/advanced/storage-cleanup.js` + `scripts/cleanup-leftovers.mjs`：根目录/`pet/` 的 `.bak-*` 14 个归档到 `backups/old-baks/`；`secrets/bili-credentials.json`（旧 importer 副本，代码不读）归档；`voice/cache`（401 文件 81MB）与 `pet/voice-cache`（116 文件 20.7MB）纯缓存清空（约 102MB，可重建）。`sing-previews` 不删（音色预览是必需资源）；`shots` 已有 7 天轮转；`secrets.json`/`migration-manifest.json`/`roles`/`knowledge` 仍被使用。
- 测试：新增 `tests/test-bili-storage.mjs`（bili-state 包装 fallback/写新镜像/子目录 fallback；B站迁移幂等+旧日期键清理；清扫归档+缓存清理幂等）；`test-character-storage` 补 diary/pet-memory；`test-bili-interact` 改走 bili-state 包装。插件 **51/51**、eval 55/55；重载后 real-smoke 13/13、体检 36/36。

## ASR 转 CPU（省 1.1GB 显存，2027-01-01 00:20）
- 实测：SenseVoiceSmall CPU 加载 ~5.5–12s（启动一次）、转写 0.2–0.4s/条（约 4 线程）、RSS ~3.5GB；GPU 版占 1.1GB 显存。TTS（GSV）保持 GPU（CPU 版实测 2.3s/句 × 16 核、+4.3GB 内存，不划算）。
- `tools/voice-input/asr-server.py`（数据目录文件，不在仓库）：支持 `ASR_DEVICE=auto|cuda|cpu` 环境变量（默认 auto 仍按原逻辑）。
- 插件：`config.js` 归一化 `voice.asr.device`（auto/cuda/cpu，默认 auto）；`api-helpers.js` 接受该设置；`voice.js` 设置项「ASR 运行设备（auto / cuda / cpu）」+ spawn asr-server 时传 `env.ASR_DEVICE`；`settings-schema.js` 加字段（voice-asr 组），`test-settings-schema` 字段数 356→357。
- 数据 config：`voice.asr.device = "cpu"`。重载后：`/health` → `{"device":"cpu"}`，ASR 进程 RSS 3490MB，显存空闲 5600→**6634 MiB**（只剩 GSV TTS 1721MB）；`/asr` 实测 399ms 转写正常；real-smoke 13/13、体检 36/36、eval 55/55、插件 51/51。

## 语音/唱歌 运行时拆分（2027-01-01 00:50）
按用户决定：原目录全部保留给训练，只拷一份「运行时精简副本」给运行用；配置原样保留。
- **GSV 权重恢复**：查清 12-23 数据目录搬家时 `bootstrap-env` 按 vendor 默认重生了 `logs\gsv\tts_infer.yaml`（= gsv-v2final 底模），之后 klee-gsv 一直用底模；经 API `set_gpt_weights`/`set_sovits_weights` 切回 `models/unified-voice-v3/unified-voice-v3-e10.ckpt` + `unified-voice-v3_e8_s520.pth`（yaml 已更新）；实测 voxd `/v1/speak` 1.6~1.9s 正常。
- **语音精简副本** `runtime\voice-runtime`（~7.4GB，原 voice-local 9.3GB 不动）：.venv / .venv-gsv / runtime / vendor / voxd / voices / voicepack / tools / licenses / config.toml / run.bat / gsv.bat / stop.bat / models.json / models\unified-voice-v3 只带 e10+pth / models\zh_CN-huayan-medium.onnx（配置原样保留）/ logs\gsv\tts_infer.yaml。副本内 `pyvenv.cfg`(两个 venv)、`config.toml`(ffmpeg 路径)、`tts_infer.yaml`(权重路径) 改指向 voice-runtime；去掉 BOM。
- **插件**：新增 `voice.runtimeDir`（空 = runtime/voice-local）：`config.js` 归一化、`api-helpers.js` 接受（变更需重载）、`voice.js` 用它解析 runtimeDir、`module-actions.js` 语音 venv 体检跟它走、`settings-schema.js` 加字段（字段数 357→358，test-settings-schema 同步）；数据 config 设 `voice.runtimeDir = "runtime/voice-runtime"`。重载后：voxd/GSV/ASR 进程 cmdline 都是 voice-runtime；`/v1/speak` 1.63s、`/asr` 162ms（cpu）、体检 36/36、real-smoke 13/13、插件 51/51。
- **唱歌精简副本** `D:\sing-runtime\{RVC,UVR}`（RVC 8.4GB 原 12.5GB；UVR 6.6GB 原 8.9GB）：RVC 带 runtime/infer/configs/tools/i18n/ffmpeg/ffprobe + assets\{hubert,rmvpe,weights} + logs 4 个音色的 .index；UVR 带 venv/UVR-beta/models/stub-pesq。`pipeline/config.local.json` 改指 `D:/sing-runtime/RVC`、`D:/sing-runtime/UVR`、`D:/sing-runtime/RVC/runtime/python.exe`、`D:/sing-runtime/UVR/venv/Scripts/python.exe`。实测：`赤伶` chorus 自动选段渲染（UVR+RVC+mix）成功，quality_passed/selfcheck True（34.9s）；测试产物已删。
- **清理**：删 `D:\qq-ai-sing-data\runs`（367 文件 4549MB，用户要求）；删真重复的 `models\huohua-s2x\huohua-e12.ckpt`（与 huohua\ 同一 SHA1，148MB）；`unified-voice-v3-e9.ckpt` 非重复（不同 epoch）保留；`gsv-v2final` 底模保留（训练用）。

## 运行时精简优化（2027-01-01 01:40）
原则：功能不受损（音色/回退/VAD 都不删），只做不改变功能的优化。
- **裁代码（voice-runtime 副本）**：删 `vendor\GPT-SoVITS\code` 里没用到的部分——`pretrained_models\gsv-v2final-pretrained`（338MB，当前模型 unified-voice-v3 不用）、`webui.py`/`api.py`/`test_*.py`/`install.*`/`go-webui.*`/`docker*`/`*.ipynb`/`README`/`.github`/`Docker`/`docs`、`GPT_SoVITS\{prepare_datasets, inference_*, s1_train, s2_train*, export_torch_script*, onnx_export, stream_v2pro, download}`。**踩坑**：`module/models.py` 要 `f5_tts`、`TTS.py` 要 `sv.py`（→`eres2net`）→ 已恢复，GSV 正常启动。voice-runtime 7533→7193MB。
- **唱歌前卸 ollama**：`lib/modules/qq-sing/gpu.js` 加 `unloadOllamaEmbedding({serviceUrl, model})`（只允许本机地址，POST `/api/generate {model, keep_alive:0}`）；`index.js` 构造 `unloadEmbedding`（vectorMemory enabled/provider=local 才做）；`submit.js` 在 GPU 检查前调用 + 等 200ms 再查显存。平时 ollama 仍按 5 分钟 keep-alive，不受影响；唱歌时腾 ~0.7GB。
- **GSV 关 CUDA graph**：`voice-runtime\gsv.bat` 加 `set CUDAGraph=0`。实测：GSV 显存 **1721→1489 MB（-232MB）**，TTS 新句 0.89~1.44s（原 1.47s，无变慢），音色不变。保留。
- 验证：插件 51/51、real-smoke 13/13（新 base 53041）、体检 36/36；GPU used 3787 / free 8209 MiB（GSV 1489MB；ASR CPU 0 显存；ollama 空闲时 0）。

### ollama 空闲 30s 自动卸载（01:45）
- `lib/advanced/vector-memory.js` `embedTexts`：service.url 是本机 Ollama（127.0.0.1/localhost + /v1/embeddings）时改走 `/api/embed`，带 `keep_alive: '30s'`（原来 /v1/embeddings 不能带 keep_alive，默认 5 分钟）；非本机/云端保持原 `/v1/embeddings`；响应解析兼容 `body.embeddings`。
- `lib/modules/qq.js`：两处向量召回 `withTimeout(..., 2000)` → `5000`（冷启动 ~3s 能等到；超时仍回退词法召回）。
- `lib/modules/qq-sing/gpu.js` `unloadOllamaEmbedding`：`/api/generate` 对 embedding 模型报「does not support generate」→ 改 `/api/embed {input:['x'], keep_alive:0}`，并先查 `/api/ps` 没加载就不卸。
- 测试：`tests/test-qq-improvements.mjs` 超时断言 5s→9s / 4.5s→6.5s。
- 实测：`embedTexts` 走 /api/embed 成功（dim 1024），`/api/ps` expires_at = 当前+30s；`unloadOllamaEmbedding` 卸载成功（ps 0）；插件 51/51、real-smoke 13/13、体检 36/36；GPU used 3723 / free 8273 MiB，ollama ps 空。

### 回滚 30s keep-alive（01:55，用户决定）
- 用户决定不改向量记忆的常驻策略：`vector-memory.js` 的 embedTexts 回到 `/v1/embeddings`（ollama 默认 5 分钟 keep-alive），`qq.js` 召回超时回到 2s，`test-qq-improvements` 断言回 5000/4500。
- 保留：`qq-sing/gpu.js` 的 `unloadOllamaEmbedding` 用 `/api/embed + keep_alive:0`（`/api/generate` 对 bge-m3 报 does not support generate，唱歌前卸载需要它）。

### 插件死代码清理（02:10）
- 删 A 类死文件：`lib/advanced/token-budget.js`（旧额度模块，core.budget 已自实现）、`lib/advanced/voice-asr.js`、`lib/advanced/voice-tts.js`（与 `lib/voice-asr.js`/`lib/voice-tts.js` 重复；**踩坑**：`voice-packs.js` 原来 import 的是 `advanced/voice-tts.js` 的 `wavDurationMs` → 改指 `../voice-tts.js`）、`src/identity-guard.js`（+空 `src/`）。
- 验证：插件 51/51、eval 55/55、real-smoke 13/13、体检 36/36（重载后 voice 需等 GSV 启动 ~40s）。
- B 类「导出了但没人用」的函数/常量未删（待定），排查结论：绝大多数是重构后遗留的死代码，不是「暂时关闭的功能」；唯一沾边的是 fish-guard（功能默认关，但那两个函数即使开功能也没接线）。

### B 类死导出清理（02:15）
- 删掉 26 个没人用的导出（13 个文件，纯删除 335 行）：memory-card.js 8 个（looksNoteworthyMessage / INITIAL_WINDOW_DAYS / designateFirstMeeting / clearFirstMeeting / addManualMemory / appendMemoryInboxEvent / shouldNotifyOwner / markOwnerNotified）、history-catchup.js 3、fish-guard.js 2、model-prices.js 3、wake-policy.js 1、memory-select.js 1、bili-api.js 1、qq-send-fallback.js 1、settings-registry.js 2、qq-sing/prompt.js 1（SING_PROMPT）、paths.js 1（agentsPath）、character-state.js 1（petMemoryFile）、preset-tools.js 1（PRESET_TOOL_CONTRACT）。vendor 未动。
- 验证：插件 51/51、eval 55/55、real-smoke 13/13、体检 36/36。

### 空转值=0 即关闭（02:52）
- 规则：限制类数值填 0（或负数）保存即关闭；运行时不调用相关判定函数（不是调用后 early-return）。
- `config.js` `normalizeConfig`：`send.maxMessageChars/maxSendPerMinute/maxSendPerHour`、`tokenGuard.maxOutboundPerTurn` 统一为非负整数（0=关）；设置保存走 `applySettingsPatch → normalizeConfig`，加载也走同一处。
- `token-guard.js` `evaluateOutbound`：`maxOutboundPerTurn <= 0` 视为不限（`max=0`，直接放行）；`enabled===false` 同样放行。
- `qq.js`：`splitTextByChars` 仅 `maxMessageChars>0` 时调用；`sendRateDeferMs` 仅 `maxSendPerMinute||maxSendPerHour` 时调用（flushOutbox 两处、beginDirectSend、sendImage），`sendTimes.push/prune` 同条件；`sendGapMs` 仅 `burstEnabled!==false`；`guardOutbound` 在 `enabled===false` 或 `maxOutboundPerTurn<=0` 时直接 return（不调 evaluateOutbound）。
- `qq-gate.js`：`localFilter` 仅 `wake.localFilterEnabled===true` 时才 `normalizeLocalFilter`+`evaluateLocalFilter`。
- `bili.js`(3)/`diary.js`/`memory.js`/`pet.js`：`budget.status().blocked` 检查前加 `budget.enabled !== false`（`budget.record/usage` 保留，45 元/天 QQ 上限要用）。
- 数据 config：`tokenGuard.maxOutboundPerTurn` 9999 → **0**（其余已是 0：maxMessageChars/maxSendPerMinute/maxSendPerHour、budget.enabled=false、localFilterEnabled=false）。
- 验证：normalize 负数→0、小数取整、0 保留；evaluateOutbound(0) blocked=false；插件 51/51、eval 55/55、real-smoke 13/13、体检 36/36。

### C 类过时脚本清理（02:20）
- 删 6 个：`memory-backfill-20261227.mjs`、`migrate-data.mjs`、`migration-preflight.mjs`、`cutover-check.mjs`、`staging-import-check.mjs`（旧 surfcore 迁移一次性脚本，旧目录已不存在）、`build-settings-schema.mjs`（legacy 路径失效且会冲掉手加 schema 字段）。
- 保留：`real-smoke`、`smoke-test`、`verify-dsh-client`、`verify-live-ui`、`inspect-client-loader`、`restart-dsh.ps1`、`export-character`、`import-character`、`migrate-character-storage`、`migrate-bili-storage`、`cleanup-leftovers`。
- D 类全部保留（vendor 运行时依赖、qq-sing.js 兼容入口有测试 import、locale、docs、eval/reports）。插件 51/51、eval 55/55。

### 纠正：误关判断轮，已恢复（02:35）
- 用户说“关掉吧”指的是关掉 **15% 概率触发接话**（原 original 模式的 `wake.recommendedProbability`），我误当成关掉 always 判断轮 → 已 `git revert a97cc79`（`5df8207`）：删掉 `conversation.judge` 开关，always 判断轮恢复（普通群消息 → `reason:'judge'`）。
- 真正关掉 15% 概率：config `advanced.socialV2.wake.recommendedProbability = 0`（original 模式下 200 次抽样 0 命中），`recommendedHint` 文字里的“0.15”同步改成“不随机触发（概率 0）”；config 里多余的 `conversation.judge` 键已删。
- 验证：插件 51/51、real-smoke 13/13、体检 36/36；`conversation = {"mode":"always"}`，`recommendedProbability = 0`。

### 判断轮提示词：允许偶尔插一句（02:37）
- 用户要求不用代码约束、只在判断轮 prompt 里引导：`buildJudgePrompt`（`lib/modules/qq.js`）加一句「别人聊得热闹、话题你感兴趣、或者你有话想说时，也可以插一句；不关你的事/没话接就 skip。不用每条都接，也不用等被点名——偶尔插一句更像真人，硬凑反而怪。」
- 判断轮本来就是模型自主 reply/skip（带【最近消息】【未读消息】上下文），现在提示词明确允许“没人叫也可以插一句”。
- 验证：插件 51/51、eval 55/55、real-smoke 13/13、体检 36/36。

## 便携安装包（2027-01-01 04:30）
- 新 `lib/advanced/data-pack.js`：数据整包导出/导入（tar.gz + manifest + sha256；导出排除 runtime/凭据/缓存；导入先备份、校验路径白名单、保留目标机凭据/路径、合并 characters/index（保留默认角色）、切换当前角色、config 路径改写、state.db 可 liveStateDb ATTACH 在线合并或留 state.db.import-pending 下次启动处理；目标机没配 modelSync 时清空包里的旧模型）。
- `lib/api.js` 加 `POST /dsh-surfcore-unified/api/data-pack/import`；`client.js` 设置 → 角色新增「导入数据整包」卡片；`scripts/export-data-pack.mjs` / `scripts/import-data-pack.mjs` CLI；`tests/test-data-pack.mjs`。
- 新 `packaging/`：默认角色模板「大肥鱼」（空记忆）、三份说明文档、recipes（语音/唱歌/外部服务）、overlays/voice（asr-server.py、gsv.bat CUDAGraph=0、tts_infer.yaml 模板、config.toml）、安装.ps1/安装.bat/安装并导入数据整包.bat/卸载.ps1。
- 新 `scripts/build-portable-package.mjs`：组装便携包到 `D:\下载\surf core一体版（安装包）`（plugin + 主包数据模板（大肥鱼/空记忆/清理过的 state.db/knowledge/sing-previews）+ weights（klee_full + unified-voice-v3）+ qq-ai-sing + overlays + docs/recipes + 数据整包（白米，不含 knowledge/sing-previews/state.db/凭据）+ manifest.json）。
- 主包 state.db 清理：删 qq:memory:* / qq:summary:* / pet:chat:state / diary:session:state / memory:reviewSessionId / bili:dailySessionId；清空 conversations（会话 ID 属于本机）；保留 messages/outbox/events/usage_daily/qq:adv 等。
- `package.json` engines.dsh = >=0.3.0-rc.2。
- 验证：插件 52/52、eval 55/55；临时 profile/data 模拟安装（安装并导入数据整包）自检 13/13；卸载脚本验证通过；manifest 4607 文件 sha256 全对；数据整包 213 文件（不含 knowledge/sing-previews/state.db/凭据）；主包模板 state.db kv 88（无记忆镜像）、conversations 0、messages 632。

## 豆包闲聊当成特殊 QQ 私聊（2027-01-01 16:50）
- 注入：`buildDoubaoChatPrompt` 透传 `incremental/memoryRefresh`；`doubaoChatTick` 读写 `doubao:chat` 的 `injectSessionId/injectStaticHash/injectMemoryHash` → 首轮全量、之后增量；rollover/静态指纹变化自动全量。
- 记忆：`onDoubaoChatEvent` turn/end 把本轮 Q/A 写入 `state.db messages`（key `doubao:chat`，state=done，不进入 QQ 收件箱）；`memory.js` maintainCard 映射为 `platform:'doubao'`、`private:true`、`kind:'doubao'`、`isSelf`；`memory-ingest.js` 新增豆包分支：`source:'doubao'`、`platform/scope:'qq'`、`private:true`、`conversationKey:'doubao:chat'`、tags doubao/chat/qq、importance 50、title `[豆包] 和豆包聊天 · ...`；`addDoubaoChat` 摘要记录改为 platform/scope qq、private true、conversationKey doubao:chat（`memoryAsPrivate=false` 回到旧的 platform=doubao/scope=shared）。
- 记忆卡/向量：`SOURCE_PLATFORM.doubao='qq'`、`recordIsPrivate` 认 `doubao:chat`、`normalizeMemoryCardConfig` 保留 `sharing`；`visibleFor` 支持 `doubao:chat` 块 + 主人私聊按 `ownerPrivateReadsDoubao`（默认 true）可见；主人私聊块带 `[豆包]` 前缀 + `【豆包那边（也是你）】` 低权重补充；`renderOtherMemoryBlock` 排除豆包记录（不泄漏到群/其他私聊）；`vector-memory.js` 新增 `vectorRecordVisible`（豆包记录只进豆包会话 + 主人私聊；私聊记录不进群），`recordsFromInboxLines` 支持豆包；`vectorRecall`/`getVectorRecall` 增加 conversationKey 过滤；QQ 调用点传 key。
- 轻量记忆：豆包 guard 允许 `qq_memory`（含 append/query/remove）；豆包提示词始终带记忆规则；key 与主人私聊分开（`doubao:chat`）。
- 设置：`advanced.doubaoChat.memoryAsPrivate`（默认 true）与 `advanced.memoryCard.sharing.ownerPrivateReadsDoubao`（默认 true）字段 + schema（358→360）；`tests/test-settings-schema.mjs` 更新。
- 测试：新增 `tests/test-doubao-chat-private.mjs`（记忆卡/向量/可见性/开关）；`test-core.mjs` 覆盖首轮全量/二轮增量、Q/A 入库 state=done、guard 放行 qq_memory、轻量记忆写入；`test-memory-review.mjs` 覆盖 addDoubaoChat 私聊归属 + memoryAsPrivate=false 回退。
- 验证：插件 **53/53**、eval **55/55**。

## 本地现版本检查与残留清理（2027-01-01 18:50）
- 全面测试（本机 profile link 的 `<用户目录>\surfcore-unified`，未发布新版本）：
  - `node tests/run-all.mjs` **53/53**；`node eval/run-behavior.mjs` **55/55**；`node scripts/smoke-test.mjs` OK；`node scripts/verify-dsh-client.mjs` OK（客户端包 10.6MB，9 模块 ready）。
  - `node scripts/real-smoke.mjs --base http://127.0.0.1:51474 --snowluma-log <当天日志>` **13/13**；在线体检 `POST /dsh-surfcore-unified/api/modules/check-all` **36/36**（9 模块全部 ready）。
  - `node scripts/verify-live-ui.mjs` 通过：14 个标签页逐一渲染正常，界面一键检查 **9/9 通过**。
- 清理：
  - 数据目录：`node scripts/cleanup-leftovers.mjs` 清空 `voice/cache`（194 文件 33.6MB）与 `pet/voice-cache`（96 文件 16.2MB）；子目录 18 个历史 `.bak`（11.0MB，角色/角色库/voice-local）按同规则归档到 `backups/old-baks/`（原清理脚本只覆盖根目录与 pet，这次手动补）。
  - 仓库本地：`eval/reports/behavior-*.md` 39 份只保留最新 3 份（`latest.md/json` 保留）；`.gitignore` 加 `.dsh/`（交接插件写的本地交接文档/临时文件不再显示未跟踪）。
  - 修复开发脚本旧路径残留：`scripts/verify-live-ui.mjs` 截图输出从硬编码 `C:/Users/User/surfcore-unified/docs` 改为仓库 `eval/reports/`（已忽略），标签页列表更新为当前 14 个标签；`scripts/restart-dsh.ps1` 的 `restart.log` 改为相对仓库根。
  - `docs/RELEASE.md` 示例路径去本机用户名（`C:\Users\<用户名>` → `C:\Users\你`）——否则打包脱敏检查会命中本机用户名而中止；测试数 52/52 → 53/53。
- 审计未发现死代码：`lib/`、`scripts/` 全部可被入口/测试/脚本引用；无零字节/临时/可疑文件；`packaging` 中英文脚本重复与默认角色空模板是有意保留。
- 保留未动：`runtime/voice-local`（9.2GB，训练原目录，按之前决定保留）、`backups/`（39MB 迁移前备份）、`agents/doubao-images`（90.6MB 豆包生成图）、`shots`（32MB，按 7 天轮转）、`docs/archive` 旧截图、`vendor/dshpet-dshwe`（95.8MB vendored 桌宠依赖）。
- 复核：插件 53/53、eval 55/55、smoke OK、verify-dsh-client OK、real-smoke 13/13、体检 36/36、verify-live-ui OK。
- 语音运行时路径去写死：`scripts/real-smoke.mjs` 检查 venv 改读 `voice.runtimeDir`（空则回退 `runtime/voice-local`）；`lib/api.js` 的 `migration/check` 的「语音运行时」改按 `voice.runtimeDir` 拼 `run.bat`（绝对路径也支持）。实测：配置 `runtime/voice-runtime` → ok=true；空 → 回退 voice-local；real-smoke 13/13、插件 53/53。`runtime/voice-local`（9.2GB 训练环境）保留未动。

## 发布 v0.1.1（2027-01-01 19:00）
- 内容：v0.1.0 之后的改动，主要是「豆包闲聊当特殊 QQ 私聊」（注入首轮全量+增量、Q/A 进消息表/记忆卡/向量、主人私聊可见豆包记录、轻量记忆放开）以及本地检查/清理修复。
- 发布前修复隐私泄漏：主包 `state.db` 模板之前只删记忆镜像/会话映射，仍会把本机真实聊天（644 条 messages、581 条 outbox、712 条 events）和含 QQ 号的 kv 带进公开主包；现改为清空 `messages/outbox/events/conversations/kv/usage_daily` 只留空表结构，并在打包时扫描模板 state.db 敏感串（0 命中才通过）。`docs/RELEASE.md` 同步说明。
- 打包：`SurfCore-main-v0.1.1.zip` 820.7MB（manifest 4613 文件）、`SurfCore-baimi-data-pack.zip` 12.4MB（184 文件，AES-256）、`SurfCore-docs-v0.1.1.zip` 16.3KB；脱敏检查通过、插件测试 53/53。
- 发布完成：https://github.com/qq1902828802/feiyu-unified/releases/tag/v0.1.1 （tag `v0.1.1` → `1ed8730`，3 个附件已上传，sha256 与本地 `release-manifest.json` 一致；README 已更新 v0.1.1 链接）。

## 稳定性改进 P0 + 语音看门狗（2027-01-01 22:00）
按 `docs/PLAN-20270101-stability-hardening.md` 落地（用户确认：提交 identity-guard、打包默认要求干净树、看门狗 90s/退避 1min/最多 3 次、停语音不关 GSV）：
- **P0-1 引用完整性**：新增 `tests/test-imports.mjs`（扫描全仓库相对 import/export/require，含 `vendor/`、`src/`、`scripts/`、`tests/`、`eval/`，当前 307 文件 562 引用全解析；并校验 package.json `files` 存在且含 `src`）。顺带修 `vendor/bili-tools/commands/notify.mjs` 的坏 import（`../../lib/paths.js` 不存在 → 改为旧 QQ 桥接路径本地常量，notify 可正常加载）。
- **P0-2/3 打包加固**：`scripts/build-portable-package.mjs` 默认要求工作树干净（`--allow-dirty` 放行）；脱敏扫描加未跟踪文件；插件文件集合改从 `package.json files` 派生（+tests/eval/scripts/package.json，自动含 `src`）；打包前扫描整个 stage 文本敏感串 + `verify-package` 校验 manifest；state.db 模板继续清空。
- **P0-4 路径统一**：`lib/paths.js` 新增 `voiceRuntimeDir(dataDir, config)`；`lib/modules/voice.js`、`lib/api.js` migration check、`scripts/real-smoke.mjs` 统一调用；新增 `tests/test-config-paths.mjs`。
- **P0-5 发布自检**：新增 `scripts/release-check.mjs`（打包或 `--verify-only`）：manifest 版本/tag/commit、附件大小+sha256、主包条目（含 `plugin/src/identity-guard.js`）、`plugin/package.json` 版本、模板 state.db 空库+敏感串、文档包 3 文件。
- **P1-1 语音看门狗**：`lib/modules/voice.js` 连续 3 次（约 90s）探测失败自动重启 voxd（退避 1 分钟、连续 3 次后暂停并在 status.error 报错；status 增加 `watchdog` 信息）；`startEngine` 在 `run.bat` 提前退出时重试一次（修重载竞态）；`stopEngine` 只杀本插件启动的 voxd 进程树，不再调 `stop.bat` 杀外部 GSV（用户确认：GSV 保留）。
- **测试**：`tests/run-all.mjs` **55/55**；import 检查 307 文件/562 引用 OK；config paths OK。
- **验证**：`release-check.mjs` 端到端实测（`--skip-data-pack --skip-tests` 到 `D:\下载\_release-p0test`）：主包 820.7MB / manifest 4617 文件校验通过 / 产物脱敏扫描 0 命中 / `plugin/src/identity-guard.js` 在包内 / 模板 state.db 空库 / 文档包 3 文件；`--verify-only` 11/11 通过。顺带修：主包产物扫描把 `qq-ai-sing/pipeline/secrets/README_netease_cookie.md`（含本机路径）拦下，已改为整个 `pipeline/secrets/` 不进包。

## P1-1 线上验证 + 语音看门狗补强（2027-01-01 22:25）
- 线上验证（DSH 51699）：
  - 重载 voice 模块（`POST /api/modules/voice/reload`）：**11s** 返回 `ok:true/ready`，GSV PID 不变、voxd 换新 PID，不再 pending 90s；
  - 杀 voxd（8765）：**94s** 自动重启恢复（≤2 分钟），GSV PID 不变，`status.watchdog.attempts=1` → 恢复后清零；
  - 杀 GSV（9880）：**102s** 自动拉起 `gsv.bat` 恢复，voxd PID 不变；
  - 停用/启用插件：停用时 voxd/ASR 退出、GSV 存活；启用后 GSV 同 PID 复用、voxd 6s 就绪；TTS `/api/voice/preview` 200（137KB / 2.86s）。
  - 注意：`POST /api/modules/voice/reload` 只重跑内存里模块的 init，**不会重新 import 磁盘代码**；加载新代码要用 `plugin_manager set_plugin` 对 `include:surfcore-unified` 做 disable→enable（或重启 DSH）。
- 修的问题（线上实测暴露）：
  - `killOwnedEngine` 原 `taskkill /T` 会把 run.bat 树里的 gsv.bat/GSV 一起杀 → 改为用 PowerShell 找 owned 树里 CommandLine 含 `voxd` 的进程逐个杀（含 TTS 端口兜底），run.bat 自己若还活着只结束它本身（不带 /T），保留 gsv.bat/GSV；`stopEngine` 仍只处理本插件启动的 voxd。
  - reload 竞态：dispose 里 `void stopEngine()` 未 await → 新 init 的 probe 看到旧 voxd 还活着跳过 autoStart，要等 90s 看门狗；改为 dispose 异步 `await stopEngine()`，`module-actions.reloadModule('voice')` 轮询等到 ready（≤90s）再返回。
  - GSV 中途挂掉不可见：voxd 的 `engines[].loaded` 只在启动时设置一次 → 新增 `probeGsv()`（GET `${gsv_url}/docs`，`gsv_url` 从 runtimeDir/config.toml 读取、回退 dataDir/voice/config.toml）；看门狗判定 `health && gsvReady()`，GSV 连续 3 次失败只 `startGsv()`（spawn gsv.bat，不重启 voxd）；status/overview 暴露 `watchdog` 与 `gsv {url, ok, error}`，state 以 gsvReady 为准；去掉会拖慢恢复的 90s 启动宽限期。
  - `probe()` 不再重置 restartAttempts/paused（只在看门狗确认健康时重置），避免 GSV 失败时无限重试不暂停。
- 测试：`tests/test-modules.mjs`、`tests/test-volume.mjs` 的 fakeFetch 补 `/docs` 200；`tests/run-all.mjs` **55/55**、eval **55/55**、real-smoke **13/13**、在线体检 **36/36**。

## P1-2 持久日志与可观测性（2027-01-01 22:45）
- `lib/log-buffer.js`：`configureLogFile(dataDir)` 后每条日志同时写 `dataDir/logs/plugin-YYYYMMDD.log`（5MB × 5 份轮转：当前 + `.1`~`.4`，跨天自动换文件，单行化换行）；`getLogs` 合并内存 500 行 + 当日文件尾部（去重排序）；新增 `getRecentErrors(limit)`（error/failed/timeout/错误/失败/超时/不可用/连不上…）与 `getLogInfo()`（dir/file/size/maxFiles/rotated）；落盘失败静默不影响主流程。`index.js` 在 apply 时调用 `configureLogFile(dataDir)`。
- 语音输出落盘（`lib/modules/voice.js`）：`startEngine` 的 `cmd /c run.bat` 改为把 stdout/stderr 写入 `runtime/voice-runtime/logs/voxd.out.log|voxd.err.log`；ASR 日志 `asr-server.out.log|err.log` 增加启动时 5MB 轮转；`startGsv` 不再把日志文件作为继承句柄传（避免与 gsv.bat 内部重定向冲突），改由 gsv.bat 自己重定向。
- `packaging/overlays/voice/gsv.bat`（GBK 编码，数据目录 runtime 副本已同步）：GSV 的 stdout/stderr 追加写 `logs/gsv/api.out.log|api.err.log`，启动时 >5MB 轮转成 `.1`。
- API/诊断页：`/api/diagnostics/logs` 返回 `{ lines, recentErrors, log }`；`/api/modules/check-all` 返回 `{ results, recentErrors, log }`；诊断页「最近日志」显示日志文件路径/大小/轮转规则 + 「最近错误」折叠块。
- 测试：新增 `tests/test-log-buffer.mjs`（持久化/合并/最近错误/5MB×5 轮转/静态契约）；`tests/run-all.mjs` **56/56**。
- 线上实测：`logs/plugin-20270101.log` 正常写入；voxd.out/err 落盘（voxd echo + uvicorn 日志）；杀 GSV 后看门狗 114s 拉起且 `logs/gsv/api.out.log`（23KB）/`api.err.log`（2KB）有 Uvicorn/加载原文；诊断接口 `recentErrors` 能列出 `[voice] GSV 引擎不可用，自动拉起 gsv（第 1/3 次）` 等记录；体检 36/36。
- 踩坑记录：① Windows 批处理是 GBK/ANSI 编码，改写 `gsv.bat` 必须保持 GBK（UTF-8 会让中文 echo 行被 cmd 拆成命令）；② Node `spawn(..., { detached: true })` 在 Windows 是 DETACHED_PROCESS，会导致批处理里的 `>>` 重定向丢输出（必须 `detached: false` + `stdio: 'ignore'`）。

## P1-3 集成测试 + P2 长期项（2027-01-01 23:00）
- **P1-1 补项：`qq_send_voice` 失败重试一次**：`lib/modules/qq-tools.js` 合成抛 503/连接被拒/fetch failed/timeout 等可重试错误时，记录根因 → `stopEngine()` + `startEngine()` 重启一次 voxd（保留 GSV）→ 若 GSV 未就绪最多等 45s → 重新合成一次；仍失败才把错误抛给模型走文字兜底。`tests/test-core.mjs` 新增 503 重试断言。
- **P1-3 语音生命周期集成测试**：`tests/test-voice-lifecycle.mjs`（假 HTTP + 假 spawn/psQuery，`createVoiceModule` 新增注入项 `spawnImpl/psQueryImpl/probeIntervalMs/restartBackoffMs`）：验证 autoStart 拉起、杀 voxd 3 次探测失败后看门狗重启 voxd（只杀 owned voxd pid，不对 run.bat 树 `/T`，不调 stop.bat）、杀 GSV 后看门狗只 spawn gsv.bat 不重启 voxd、`stopEngine` 只杀 voxd 保留 GSV、`reloadModule('voice')` 等 dispose 完成并自动恢复返回 ready。
- **P2-1 `npm run verify`**：`package.json` 新增 `verify`（run-all + eval + smoke + 第三方补丁校验）、`verify:patches`、`backup:state`。
- **P2-2 第三方补丁管理**：新增 `scripts/lib/third-party-patches.mjs`（补丁清单：`dsh-handoff-session` 的 `presetForSession` 继承补丁的 markers/原因/重放提示）与 `scripts/check-third-party-patches.mjs`（`--profile` 可指定 profile；补丁在=OK、升级覆盖=MISSING+重放提示、未安装=SKIP）；本机实测 `dsh-handoff-session@0.12.6` 补丁 OK。`tests/test-third-party-patches.mjs` 覆盖三种状态。
- **P2-3 state.db 每日备份**：新增 `lib/advanced/state-backup.js`（`VACUUM INTO backups/state/state-YYYYMMDD.db`，同日跳过，保留 7 天自动清理，缺失不报错）；`lib/core.js` 启动时补一次 + 每 6 小时检查；`scripts/backup-state.mjs`；本机实测生成 `backups/state/state-20270101.db`（929,792 bytes）。`tests/test-state-backup.mjs` 覆盖备份内容/同日跳过/旧备份清理/缺失/契约。
- **验证**：`node tests/run-all.mjs` **59/59**；`node eval/run-behavior.mjs` 55/55；`node scripts/check-third-party-patches.mjs` OK；`node scripts/backup-state.mjs` 实测 ok；`npm run verify` 全绿（待最终复核）。未做：P1-3 的打包产物 fixture 测试（build 依赖完整权重/sing-runtime，暂用 release-check 实测替代）。

### 收尾：插件重载竞态修复（23:00）
- 现象：快速 disable→enable 插件后 voice 卡 `pending`（owned=false、watchdog 计数不动、voxd 没起来）。
- 原因：`index.js` 的 `ctx.effect` 清理里 `void core.stop()` 没返回 Promise → 旧 core 的 `voice.stopEngine`（异步杀 voxd）与新 core 的 `init → startEngine` 重叠，把新拉起的 voxd 杀掉；`cordis` 的插件卸载本身是 async 且会 await effect disposer，所以改为 `return core.stop().catch(() => {})`。
- 验证：日志顺序变为 `[core] stopped` → `[module:voice] init`；enable 后 4s voice ready、GSV PID 不变；`npm run verify` **59/59 + eval 55/55 + smoke OK + patches OK**；在线体检 **36/36**、real-smoke **13/13**、TTS `/api/voice/preview` 200。
- 提交：`93a0d4e`（P1-1 线上验证+GSV 看门狗）→ `ff5be1b`（P1-2 持久日志）→ `06079bc`（P1-3 集成测试 + P2）→ `654caca`（插件卸载 await core.stop），均已推送 origin/main。

## P1-3 补项：打包产物 fixture 测试（2027-01-01 23:20）
- 新增 `tests/test-package-artifact.mjs`（纳入 `run-all`，**60/60**）：临时小数据目录 fixture（state.db 6 张运行时表含 QQ 号/用户名/昵称、knowledge/sing-previews、假 klee/GSV 权重、假 qq-ai-sing 含凭据/本地配置/缓存/音频/.git）跑 `scripts/build-portable-package.mjs --skip-tests --skip-data-pack --allow-dirty`：
  - 校验 release-manifest 版本/tag/commit/附件大小+sha256、文档包 3 文件；
  - 解压主包：`verify-package.mjs` 通过、解压文件集合与 manifest.files 完全一致、`plugin/src/identity-guard.js` 等关键文件齐全、凭据/缓存/音频/.git 不进包；
  - 模板 state.db 6 表全 0 行且敏感串 0 命中；产物级文本脱敏扫描 0 命中；`release-check.mjs --verify-only` 通过；
  - 负例：fixture 放含敏感串的普通文件 → 打包失败（脱敏检查失败）且不产出主包 zip；默认拒绝脏工作树（临时 git 仓库验证守卫函数 + 本仓库脏时真实 build 不带 `--allow-dirty` 被拒）。
- 抽公共校验：新增 `scripts/lib/package-checks.mjs`（`assertCleanWorktree`/`dirtyEntries`、`listUserTables`/`scanDbForForbidden`/`inspectStateDb`、`findTar`/`tarList`），`build-portable-package.mjs` 与 `release-check.mjs` 改为复用，行为不变；`scripts/lib/forbidden-rules.mjs` 导出 `FORBIDDEN_SAMPLES` 并由其生成 `FORBIDDEN_RE`（规则字面量仍只在该文件内，测试不重复写真实值），新旧正则源码等价性已校验。
- 验证：`node tests/run-all.mjs` **60/60**（~58s）；`npm run verify` 全绿（60/60 + eval 55/55 + smoke OK + third-party patches OK）。

## 发布 v0.1.2（2027-01-01 23:20）
- 发版前语音演练（DSH 51699，插件为最新代码）：杀 voxd 后 **77s** 自动重启恢复（GSV PID 44092 保持不变，新 voxd PID 40408）；杀 GSV 后 **102s** 自动拉起 `gsv.bat`（voxd PID 40408 保持不变，新 GSV PID 14996）；恢复后 TTS `/api/voice/preview` 200（137,324 bytes / 2860ms）、`check-all` **36/36**、voice ready/owned=true。
- 版本与文档：`package.json` 0.1.1 → **0.1.2**；`README.md` 的 Release 链接/附件名更新为 v0.1.2、测试数更新为 60；`docs/RELEASE.md` 测试数 55/55 → 60/60、示例版本 0.1.2。提交 `280d872`（release: v0.1.2）已推送。
- 打包自检（真实数据目录 + 真实权重，密码从本机 `self-identity.json` 的 userId 读取、仅环境变量传入）：`release-check.mjs` **14/14 通过**；主包 `SurfCore-main-v0.1.2.zip` 820.7 MB（manifest 4627 文件，条目 5199，`plugin/src/identity-guard.js` 在包内、plugin 版本 0.1.2）；数据整包 `SurfCore-baimi-data-pack.zip` 13.4 MB（191 文件，AES-256，当前角色 char-xiaojingyu）；文档包 `SurfCore-docs-v0.1.2.zip` 16.3 KB（3 文件）；模板 `state.db` 6 表全 0 行、敏感串 0 命中；产物级脱敏扫描 0 命中。
- 发布：tag `v0.1.2` → `280d872e5ce3291b8ad5968991d295373859d140`，Release https://github.com/qq1902828802/feiyu-unified/releases/tag/v0.1.2 已创建，3 个附件上传完成（API 复核 uploaded：main 860,564,409 bytes / data 14,015,947 bytes / docs 16,699 bytes），Release 说明含 v0.1.1 以来的更新摘要。
- 未重打 v0.1.1；`runtime/voice-local` 未动。
- 后续可选（未做）：`packaging/导入数据整包.ps1` 的 PowerShell 端到端回归（P2-3 遗留，本次未改数据包逻辑）；发版 preflight 脚本（发版频率上来后再做）。

## QQ original：去掉直呼后 10 分钟活跃 + 恢复 5% 概率搭话（2027-01-02 03:05）
- 用户要求：original 直呼后不再自动进 10 分钟 active；把 5% 随机搭话加回来。
- 代码：`lib/modules/qq.js` 删除直呼后 `enterActive` 调用（`conversationMode` 引用一并移除）；`lib/prompt-blocks.js` 【活跃期】文案改为「直呼只处理这一条，不自动活跃；手动 qq_set_wake_config(active) 仍可用（10 分钟兜底）」；`lib/settings-schema.js` 对话模式 hint 同步；`lib/advanced/qq-gate.js` 注释同步。
- 配置：`advanced.socialV2.wake.recommendedProbability` 0 → 0.05；`recommendedHint` 同步改「普通消息 5% 概率随机触发」；备份 `config.json.bak-before-original-no-active-20270102`。
- 保留：模型手动 `qq_set_wake_config(mode=active)` 仍生效（10 分钟兜底）。
- 测试：`tests/test-qq-conversation-modes.mjs` 改为：直呼后普通消息不再醒；5% 概率 200 条抽样有中有不中；手动 active 仍生效并到期回潜水。`run-all` 60/60、eval 55/55、smoke OK。
- 线上：settings POST 生效（reloadRequired=false）、`POST /api/modules/qq/reload` 后 qq ready/connected；用保存后的 config 模拟：@ 后普通消息不醒，1000 条普通消息命中 4.8%。
- 后续：用户要做「自由回复模式 / 保守回复模式」双轨（见 PLAN-20270102-qq-reply-modes-split.md）。

## QQ 双回复模式（自由回复 / 保守回复）+ 按群模式（2027-01-02 04:05）
- 用户定稿并执行：两套回复模式彻底隔离。
  - **自由回复模式 free**（原 always）：普通群消息 → 判断轮；直呼 → 完整 prompt；判断轮 10 分钟 10 次；reply 后 30s 冷却；每日 45 元；无 5% 概率。
  - **保守回复模式 conservative**（由 original 改造）：只认规则 @ / 叫名字 / 拍一拍 / 引用回复 / 主人说话(ownerWake) / 15% 概率 / 历史补醒；不要关键词、提问、triggers、active、sleepUntil、qq_set_wake_config；限额 200/天、5000ms、5/分、30/时、鱼群保护开、每日 45 元、无动作 3、收尾冷却 20 分钟。
  - 按群：`conversation.perGroup` = { 群号: free|conservative }；`replyModeFor(core,key)`；设置页卡片自动列 `qq.allowGroups` 白名单群，每群一条下拉。
- 代码：新 `lib/advanced/reply-modes/{free,conservative,index}.js`（两份独立 gate/state/prompt 实现 + 路由 + 设置归一/迁移），删除 `lib/advanced/qq-gate.js`。
  - 状态拆 `qq:free:<key>` / `qq:conservative:<key>`（读时回退旧 `qq:adv:<key>`）。
  - `lib/modules/qq.js`、`lib/prompt-blocks.js`、`lib/modules/qq-tools.js` 改走路由；删 `qq_set_wake_config`；删【活跃期】/【潜水·唤醒建议】；noActionLimit 只在 conservative。
  - `lib/settings-schema.js` 新增 free.* / conservative.* 共 99 个 hidden 字段（由卡片渲染）；删旧 wake.*/tokenGuard.*/closure.*/fishGuard.*/history.wake/ignoreSpamCommands 字段；字段数 360→399。
  - `lib/config.js` normalizeReplyModeSettings 迁移（always→free；旧 wake/tokenGuard/closure/fishGuard 等复制到两边；用户定稿的新值：probability .15、maxWakesPerDay 200、minWakeGapMs 5000、maxWakePerHour 30、fishGuard on、ownerWake on）。
  - `lib/api-helpers.js` perGroup 校验；`client.js` 三张卡片（按群回复模式 / 自由回复模式 / 保守回复模式）+ hidden 字段过滤；`PROMPT_RULES_VERSION` → 2027-01-02.1。
- 测试：重写 test-qq-conversation-modes / test-qq-gate-behavior / test-advanced / test-settings-schema / test-budget-scope / test-qq-mark-read-count；`run-all` 60/60、eval 55/55、smoke OK。
- 线上：plugin disable→enable 加载新代码 → config 迁移并 POST 保存（mode=free）；qq ready/connected。
- 备份：config.json.bak-before-reply-modes-20270102。

### QQ 双回复模式 UI 调整 + reply 冷却读数修复（2027-01-02 04:15）
- 自由回复模式卡片：把当前未启用的两块（本地过滤 6 项、鱼群保护 21 项）收进「展开未启用设置（N 项）」折叠栏；保守回复模式卡片同样把本地过滤 6 项收进折叠栏。
- 三张回复模式卡片（按群回复模式 / 自由回复模式 / 保守回复模式）只在设置右上角「高级模式」显示，简易模式隐藏。
- 修 bug：自由模式 reply 后冷却原来写死 30000ms，改成读 `free.replyCooldownMs`（默认 30000）。
- 测试：test-qq-conversation-modes 增加 replyCooldownMs=5000 生效断言；client-load / client-contract / conversation-modes 通过。
- 已 plugin disable→enable 重载新代码；qq ready/connected。

### QQ 回复模式卡片命名 + 简易/高级显示再调（2027-01-02 04:30）
- 三张卡片改名：群回复模式 / 自由回复模式参数 / 保守回复模式参数。
- 简易模式只显示「群回复模式」卡片（默认模式 + 白名单群下拉）；「自由回复模式参数」「保守回复模式参数」两张参数卡只在高级模式显示。
- 用无头 Edge 实测：SIMPLE → group:true, free:false, cons:false；ADVANCED → 三张都在。
- 已 plugin disable→enable 重载（client 快照 rev 更新）。

### QQ 保守模式「概率搭话」看 4–6 句群聊窗口（2027-01-02 04:55）
- 按 `docs/PLAN-20270102-qq-probability-wake-segment.md` 实施（用户确认后）：只影响保守模式 `wakeReason === 'probability'` 的唤醒，其它唤醒与 free 模式不变。
- `lib/advanced/reply-modes/conservative.js`：默认 `probabilityContextCount: 6`；`promptSections(...)` 接收 `wakeReason` / `probabilitySegmentCount`，概率唤醒加【随机搭话】段（百分比从 `conservative.probability` 动态算：能自然接就接，插不上话直接 `qq_mark_read`，结束对话 `qq_close_conversation`）；【安静收尾】保留。
- `lib/advanced/reply-modes/index.js`：`CONS_NUM_KEYS` 加 `probabilityContextCount`；`normalizeConservativeSettings` clamp 4–6（1→4、0→4、99→6、非法→6）。
- `lib/settings-schema.js`：新增 `advanced.socialV2.conservative.probabilityContextCount`（number，min 4 / max 6 / step 1，hidden，默认 6；字段数 399→400）→ 渲染在「保守回复模式参数」卡片主区、随机搭话概率下方。
- `lib/modules/qq.js`：新增导出 `buildProbabilitySegment(core, key, currentRow, count, meta)`：inbox + outbox 按时间排序最后 N 条（含触发消息、含自己说的话；不足 N 条有多少给多少），header `【这段群聊（最近 N 句）】`，单条截 300 字、总长复用 `wakeMaxChars`；`meta.inlinedIds` = 窗口内仍为 received 的行（投递后标 done），`meta.segmentCount` = 实际条数。概率唤醒时用它替代 `buildWakeContext`（不再叠【未读消息】大块）；`buildQQPrompt` 传 `wakeReason: gate.reason` 和 `probabilitySegmentCount`。
- `lib/prompt-blocks.js`：`buildQQPrompt` 新增 `wakeReason` / `probabilitySegmentCount` 选项并传给 `modeModule(...).promptSections`。
- 测试：新增 `tests/test-qq-probability-segment.mjs`（设置 clamp/schema；窗口默认 6 / 夹到 4–6 / 不足 N 条 / 含自己 / 单条 300 字 / 总长上限 / currentRow 补入 / inlinedIds；概率提示词含【随机搭话】+ 动态百分比，非概率和 free 没有；集成：概率唤醒无【未读消息】、窗口内 received 标 done、窗口外不动、`qq_mark_read` 不接不发送）；`test-settings-schema` 字段数 399→400。`run-all` **61/61**、eval **55/55**、smoke OK。
- 线上：先查 `/api/modules/status` 确认 qq.pending==0，再 plugin `include:surfcore-unified` disable→enable；qq ready connected pending 0、voice ready gsv ok watchdog 0；live config 自动补 `probabilityContextCount: 6`（用户当前 probability 0.1 / mode free / perGroup 1064722459=conservative 未动）；schema API 返回新字段；无头 Edge 实测高级模式「保守回复模式参数」卡显示「概率搭话看最近几句」=6（min4 max6 step1）。

### 回退：概率搭话改回原【未读消息】块，删除【这段群聊】窗口（2027-01-02 05:05）
- 用户要求：改回原来的【未读消息】块，【这段群聊（最近 N 句）】删除。
- 删除 `buildProbabilitySegment` 窗口与 `conservative.probabilityContextCount` 设置（schema 400→399，默认值 / clamp / prompt 的 `probabilitySegmentCount` 一并删）；`drainInbox` 的概率唤醒改回 `buildWakeContext(coreRef, key, row, wakeMeta)`（【最近消息】+【未读消息】，内联未读投递后标 done）。
- 保留【随机搭话】提示词（只在 `wakeReason === 'probability'` 时）：去掉「最近 N 句」措辞 →「先看下面的群聊消息：」；百分比仍按 `conservative.probability` 动态算；`qq_mark_read` / `qq_close_conversation` 照旧。
- 测试：`tests/test-qq-probability-segment.mjs` → `tests/test-qq-probability-prompt.mjs`（窗口导出/设置已删；概率 prompt 有【随机搭话】无【这段群聊】；集成：概率唤醒有【未读消息】+【最近消息】、内联未读标 done、`qq_mark_read` 不接不发送）；`test-settings-schema` 400→399。run-all **61/61**、eval **55/55**、smoke OK。
- 线上：pending==0 后 plugin disable→enable；qq ready connected pending 0；live config 不再有 probabilityContextCount；schema 无该字段。

### 保守回复模式直呼对齐自由回复模式（直呼关键词）（2027-01-02 14:00）
- 用户要求：保守模式「直呼相关」改成和自由回复模式一样，卡片设置也加上；两边独立；缺的从自由模式复制。
- `lib/advanced/reply-modes/conservative.js`：`CONSERVATIVE_DEFAULTS.keywords = []`；`conservativeDirectInfo` 加直呼关键词匹配（中文/长词 `includes` 不分大小写；≤4 位纯字母数字按 `\b` 词边界——与 free 同一套规则，独立实现，读 `conservative.keywords`）；`promptSections` 在 `mustReply` 时加「【群聊消息】有人叫你 / 在对你说话：请回复消息。」（与 free 直呼一致）。
- `lib/advanced/reply-modes/index.js`：`normalizeConservativeSettings` 归一 keywords（数组 / 逗号空白分隔字符串、trim 去重，同 free）；`normalizeReplyModeSettings` 在 conservative 首次没有 keywords 时从 `sv.free.keywords` 复制一份（新数组，只复制一次；之后两边独立，改 free 不影响 conservative，显式 `[]` 不被覆盖）。
- `lib/settings-schema.js`：`conservative.keywords`（list，label「直呼关键词」，hint 同 free）加在保守参数卡「引用回复（直呼）」下方；四个直呼开关补上同款 hint；字段数 399→400。
- 测试：新增 `tests/test-qq-conservative-direct.mjs`（默认值 / schema、字符串归一、首次从 free 复制且独立、关键词闸门：中文 / 短 ASCII 词边界 / 长词 / 大小写 / free 关键词不唤醒保守；mustReply 提示词；集成：关键词直呼 → 完整 prompt 带「请回复消息」）；`test-settings-schema` 399→400。run-all **62/62**、eval **55/55**、smoke OK。
- 线上：pending==0 后 plugin disable→enable；qq ready connected pending 0、voice ready gsv ok；live config 的 conservative.keywords 已从 free 复制为同一份 18 个词，并 POST `/api/settings` 持久化到 config.json（18 词）；schema 返回 conservative.keywords（400 字段）；无头 Edge 实测「保守回复模式参数」卡出现「直呼关键词」输入框（18 个词）+ 四个直呼开关 hint。

### 排查：保守模式「主人说话就叫醒」没回应（2027-01-02 14:10）
- 用户问：这条设置生效吗？为什么在群里说话没回应？这条设置记录了主人是谁吗？
- 核查：`conservative.ownerWake=true`、`qq.ownerQQ=`<主人QQ>``、`group:1064722459 → conservative`；用当前 config + state 模拟 `evaluateWakeGate(..., raw.user_id=`<主人QQ>`)` → `{wake:true, reason:'owner', direct:true}`（fishGuard 开着、bypassDirectAddress=true 也能过）。规则生效。
- 数据：state.db / SnowLuma 日志里 `<主人QQ>` 在保守群最后一条消息是 2027-01-02 04:41:48（当时机器人回了，outbox 664/665）；之后到 14:09 没有任何来自该 QQ 的消息（近 3h owner-like=0；06:00–06:09 的 325 条群消息都是别人）。另一群 <群号> 是 free 模式且最近无消息。→ 这条群消息没有进到 bot（换 QQ 号 / 换群 / SnowLuma 没收到）。
- 「主人说话就叫醒」只是开关，不记录主人是谁：主人 QQ 读的是 `qq.ownerQQ`（「管理员与白名单」→「主人 QQ」）。
- UI 文案：qq.ownerQQ hint 改为「…保守模式「主人说话就叫醒」按这个号判断，也用于日记推送」；ownerWake hint 补「在「管理员与白名单」的「主人 QQ」里设置」。已 reload 验证（400 字段）。

### 静默回复模式 + 保守/静默不参与无聊机制（2027-01-02 15:08）
- 用户要求：群回复模式加「静默模式」——只回应直呼，其他都不回应；不用做设置卡片。静默模式和保守回复模式不触发无聊机制，也不计入无聊机制的 15 分钟判断。主人说话算直呼。
- 新增 `lib/advanced/reply-modes/silent.js`：闸门只认直呼（@ / 叫名字 / 拍一拍 / 引用回复 / 直呼关键词 / 主人说话；私聊全直呼）；不掷概率、不历史补醒、没有判断轮；直呼开关与关键词沿用 `advanced.socialV2.conservative.*`；状态 `qq:silent:<key>`；prompt 带【静默模式】。
- `reply-modes/index.js`：注册 silent（normalizeReplyMode / REPLY_MODE_IDS / REPLY_MODE_LABELS / modeModule），新增 `isBoredomExcludedMode`。
- `settings-schema.js` / `client.js` / `api-helpers.js`：默认回复模式与按群下拉加「静默模式」选项，perGroup 校验接受 silent。
- `qq.js`：silent 不做历史漏消息补醒；`proactiveTick` 选目标只选 free 会话（跳过 conservative/silent），`purposeTick` 的 private:owner 非 free 就跳过。
- `qq-boredom.js`：`boredomLastActivity` 只统计 free 会话的 messages/outbox/conversations 时间（conservative/silent 群活动不计入 15 分钟空闲判断）。
- 测试：新增 `tests/test-qq-boredom-scope.mjs`；`test-qq-conversation-modes` 加静默闸门/路由/集成；`test-qq-improvements` 无聊夹具显式 free + 目标排除集成；`test-settings-schema` 加 silent 选项/perGroup 接受。run-all **62/63**（唯一失败是既有 docs/PROGRESS.md 脱敏检查）。
- 线上：reload 后 9 模块 ready、体检 36/36。perGroup 未动（715548955 / 1064722459=conservative，<群号> 跟默认 free）。

## 发布 v0.1.3（2027-01-03 01:45）
- 版本与文档：`package.json` 0.1.2 → **0.1.3**；`README.md` Release 链接/附件名 → v0.1.3、测试数 60 → 63；`docs/RELEASE.md` 版本示例 0.1.3、测试数 63/63。提交 `aa6b516`（release: v0.1.3）已推送（连同前一个 `2bbace9` 修复提交）。
- 发版前修：`docs/PROGRESS.md` 两处真实号码（主人 QQ / 群号）换成占位符 → 脱敏扫描 0 命中，`test-package-artifact` 恢复通过；`test-qq-improvements` 第 7 段 boredom 测试补 `probability: 1`（原默认 0.5 → 50% 偶发失败）；`sing-previews/_src/let_me_go_79-115/{result,source_metadata}.json` 的 source_path 等含本机用户名的路径前缀改成 `<USERPROFILE>`（数据目录内改，未进 git）。
- 测试：`node tests/run-all.mjs` **63/63**。
- 打包自检（真实数据目录 + 真实权重，密码从本机 `self-identity.json` 的 userId 读取、仅环境变量传入）：`release-check.mjs` **14/14 通过**；主包 `SurfCore-main-v0.1.3.zip` 866.8 MB（manifest 4645 文件 / 条目 5220，plugin 版本 0.1.3）；数据整包 `SurfCore-baimi-data-pack.zip` 24.0 MB（303 文件，AES-256，当前角色 char-xiaojingyu）；文档包 `SurfCore-docs-v0.1.3.zip` 16.3 KB（3 文件）；模板 state.db 6 表全 0 行、敏感串 0 命中；产物级脱敏扫描 0 命中。
- 发布：tag `v0.1.3` → `aa6b516379b7633200dd8949e1714ced7bf7371c`，Release https://github.com/qq1902828802/feiyu-unified/releases/tag/v0.1.3 已创建，3 个附件 uploaded（API 复核：main 908,888,087 / data 25,126,302 / docs 16,699 bytes）；Release 说明含 v0.1.2 以来的更新摘要（双回复模式/静默模式/无聊排除/表情包提示/花铃音色）。
