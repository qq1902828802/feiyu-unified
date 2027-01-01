# 重启后接口对接问题检查与方案

## 发现的具体问题

| 问题 | 现象/日志 | 处理 |
|---|---|---|
| `advanced.socialV2.agentPreset = qq-chat-v2` 不存在 | `Unknown agent preset: qq-chat-v2`，proactive tick failed | 改成已注册 preset `surfcore-qq`（已保存并验证） |
| 桌宠 `whisperModel/chatModel = surfcore-pet/surfcore-pet` 无 adapter | `no adapter registered for provider "surfcore-pet"`，每次回落 magpie | 改成 `{provider:"", model:""}` 跟随当前模型；实测 whisper 成功无警告 |
| 一键重启后 pet 重载导致 `petApiDshwe has been registered` | vendor UI 加载失败 | restartAll 跳过 pet reload（保留已加载 UI），其他模块 reload 后 startAll |
| 重启后 voice/GSV 启动窗口 ~15–20s，首次语音 503 | `TTS 服务没起来` / `连不上 gsv 9880` | 用户确认语音模块不用管；临时修改已撤回，不处理 |
| QQ 语音转写失败 | `SnowLuma get_record_text failed: ptt translate failed: error=9` | 属于语音/ASR，按用户要求不处理 |
| 余额刷新失败 provider=magpie unsupported | 周期 warning，不影响模块 ready | 属余额 provider 配置，非接口故障；可后续处理 |

## 当前状态

- socialV2.agentPreset = surfcore-qq
- qq.agentPreset = surfcore-qq
- 桌宠 whisperModel/chatModel = provider:"" / model:""（跟随当前）
- 桌宠 whisper 实测成功：`Ciallo～主人，我乖乖来啦`，无 no-adapter 警告
- 10 个测试全部通过

## 防复发方案

1. **启动前配置校验**：加载 config 时校验 agentPreset 是否在注册 preset 列表中；无效时自动回退 `qq.agentPreset`/`surfcore-qq` 并日志告警。
2. **桌宠模型校验**：加载 pet main-config 时若 whisperModel/chatModel 的 provider 不在当前 provider 列表，自动改空（跟随当前模型）并日志告警。
3. **模块 readiness 语义**：依赖外部服务的模块只有在依赖 ready 后才标记 ready；外部服务启动期调用使用重试/退避。
4. **一键重启顺序**：保留 restartAll 的“reload 后等待 2s → startAll”，且跳过 pet vendor reload；避免端口/服务重复注册。
5. **诊断面板**：check-all 显示各模块接口（preset/provider/端口）是否可达，重启后出现失败自动给出修复建议。
