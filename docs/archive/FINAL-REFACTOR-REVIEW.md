# SurfCore 一体版重构最终检查

## 一、代码规模对比（排除 vendor/runtime/node_modules/备份）

| 指标 | 原版 | 重构后 | 变化 |
|---|---:|---:|---:|
| 自研源码文件 | 123 | 62 | -49.6% |
| 自研源码行数 | 73,190 | 19,912 | -72.8% |
| 自研源码字节 | 3,263,224 | 921,037 | -71.8% |
| 主 client.js 行数 | 8,581 | 1,175 | -86.3% |
| 旧 src/bridge.js | 19,551 行单文件 | 已移除 | 不再有独立 bridge |

说明：新版源码数不含 vendor、runtime、docs、tests。

## 二、结构优化

- 旧独立 bridge 不再运行；现在全部在 DSH 插件进程内。
- 新增单一 settings-registry（settings schema / visible tabs / field lookup）。
- 新增 background-scheduler：memory/bili/qq purpose/proactive 统一调度，自动套用 peakOffload 闸门。
- 新增 prompt-blocks：QQ prompt 分段构建从 qq.js 抽出。
- 新增 session-manager：rollover/handoff 统一入口。
- 新增 PAGE_VIEWS：客户端页面特判收敛为页面注册。
- 删除旧 12 项 TABS fallback、otherView、tab="other" 分支、exports.TABS。
- 设置页 visible 15 标签（17 schema tabs；hidden extensions/painter）。

## 三、功能/设置覆盖

- schema 字段：350。
- 原版 QQ/BILI 非排除字段：除用户确认移除的 autoReplyCheckMs、maxWakeConfigReminders 外，缺口 0。
- memoryCard / vectorMemory 原版 config 键已映射。
- 新增/恢复：persona.mode、role.maxInjectChars、memory.mode、memoryCard.layers 6 项、向量记忆后端/API/状态卡、角色页、观看历史页、诊断体检视图、notify 后端、音色列表选择/试听、Token 8 字段、purpose 18 字段。
- 用户确认保留的新插件自有设置：modules.* 8 个模块总开关、qq.autoReplyFallback、bili.scheduler.enabled、voice.autoStart/asr、budget.totalCny/qqCny。

## 四、验证

- 测试：10 个 test 文件、1,032 行、289 个 assert 调用，全部通过。
- 运行状态：moduleCount=8，QQ connected=true，check-all 9/9。
- 设置页 UI：15 标签可见；目的页字段可见；记忆页向量状态卡可见；语音页音色下拉与试听可见。
- 热重载 applied，插件当前启用。

## 五、后续已补齐（第二轮）

- 向量状态 45/2241 不一致已修复：旧索引 stale 2196 条已压缩，当前 150/150/0/stale0/consistent=true。
- QQ 为主：memory.mode=narrative、QQ 2000/B站 1000、qqBudget 2000/petBudget 1000、includeQqInBili=true、maxRecords 2000。
- A+C：B站记忆进入共享向量索引；narrative 模式也注入共享向量召回（混合召回）。
- 语音包安装更新：/voice/packs API + 语音页卡片（list/install/start/stop/activate/remove/cancel/test + 离线 import API）。
- 角色存档/回档/删除、Token 快捷按钮/用量进度条、完整诊断日志、对齐页（手动添加/删除/update/import + 候选 scan/confirm/reject）已补。
- 最终回归：10 个测试全通过；check-all 9/9；QQ connected。

## 六、仍存在 / 风险

- 未做新旧运行时性能/成本 A/B 基准；不能量化真实速度或 token 节省。
- 语音包离线导入目前是 API 级（UI 尚未提供路径输入）；云端语音包更新未做。
- 对齐候选扫描只做了 QQ 最近 1000 条消息的简单模式，当前扫描 0 候选。
- alignment 4 个内部配置（priority/autoDetect/requireApproval/maxEntries）未放设置页。
- 原版某些设置的单位/选项沿用历史值；后续若发现差异需继续修正。

## 六、结论

- 静态结构和规模：明显优于原版（源码行数减少约 73%，文件数减少约 50%，主 client 减少约 86%）。
- 设置与功能覆盖：主要页面和 350 个字段已恢复/接入，但仍存在原版自定义 UI 操作未补齐。
- 运行时性能：未测量，不能报具体速度/token 提升数字。
