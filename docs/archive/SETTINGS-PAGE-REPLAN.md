# 设置页修改重新计划（高级功能已落地版）

## 0. 当前状态

- 当前设置页：12 个标签，40 个字段（`lib/settings-schema.js`）。
- 高级功能配置已完整在 `config.json.advanced`：
  `socialV2`、`fishGuard`、`purpose`、`biliBridge`、`greetings`、`memoryCard`、`alignment`、`vectorMemory`、`updates`。
- `bili.config.json` 已与旧文件一致。
- 之前 `OLD-SETTINGS-RESTORE-PLAN.md` 中“未写入 → 删除”的判定已经过时：
  现在只要新代码实际读取/执行，就应该把对应旧字段接回设置页。
- 判定原则仍然是：**代码实际读取/执行 → 放回字段；没有后端 → 不放可编辑字段**。
- 不照搬旧 208/98 项全量；只接回当前已有后端真实读取的字段。

## 1. 目标结构

保留现有 12 个标签，不新增大标签。新增设置全部放进相关标签的“高级设置”分组。

### QQ 标签

已有：基础 5 项 + 高级 4 项（agentPreset / workspaceTitle / workspacePath / autoReplyFallback）。

新增分组：

1. **唤醒与潜水**
   - `advanced.socialV2.wake.defaultMode`（select: diving/active）
   - `advanced.socialV2.wake.recommendedQuestion`（switch）
   - `advanced.socialV2.wake.recommendedProbability`（number）
   - `advanced.socialV2.wake.recommendedKeywords`（list）
   - `advanced.socialV2.wake.batchWindowMs`
   - `advanced.socialV2.wake.batchWindowPrivateMs`
   - `advanced.socialV2.wake.batchWindowDirectMs`
2. **本地过滤**
   - `localFilterEnabled`、`localFilterDryRun`、`localFilterJunk`
   - `localFilterRecentReplyMs`、`localFilterRateWindowMs`、`localFilterRateMax`
   （以上均在 `advanced.socialV2.wake.*`）
3. **鱼群保护（QQ）**
   - `advanced.fishGuard.enabled`、`windowMs`、`cooldownMs`
   - `maxFish`、`maxConsecutiveFish`、`singleFishMaxConsecutive`
   - `maxFishMessages`、`maxFishRatio`、`minSample`、`minFishSendersForRatio`
   - `groupNestMaxFish`、`bypassDirectAddress`、`blockSends`
   - 列表：`namePrefixes`、`nameContains`、`nameSuffixes`、`groupNameSuffixes`、`fishIds`、`exemptNames`、`exemptIds`
4. **Token 防爆破**
   - `advanced.socialV2.tokenGuard.enabled`
   - `maxWakesPerDay`、`privateMaxWakesPerDay`、`minWakeGapMs`
   - `directBypassGap`、`directBypassDay`、`replyCheckFree`
   - `maxOutboundPerTurn`、`maxDailyCostCNY`
5. **上线补历史**
   - `advanced.socialV2.history.enabled`、`limit`、`maxAgeMinutes`、`wake`、`includePrivate`
6. **目的机制**
   - `advanced.purpose.enabled`、`carrier`（只读/固定 qq）、`dailyMax`
   - `gapMinMs`、`gapMaxMs`、`quietStart`、`quietEnd`、`initialDelayMinMs`
7. **对话收尾 / 等待消息**
   - `advanced.socialV2.closure.cooldownMs`
   - `advanced.socialV2.wait.maxMs`
   - `wait.defaultMs`、`wait.minMs`（需要先让 `qq_wait_for_messages` 读这两个字段）
   - `closure.enabled`、`closure.promptInWake`（需要先接入代码，再显示）
8. **语音发送触发（也可放语音标签）**
   - `advanced.socialV2.voice.trigger.who`
   - `trigger.groups`、`trigger.members`
   - `advanced.socialV2.voice.maxPerMinute`、`maxPerHour`

### B站 标签

已有：基础 1 项 + 高级 3 项（night.windows / night.minGapMin / share.enabled）。

新增分组：

1. **作息补充**
   - `biliConfig.night.skipChance`、`maxVideos`、`maxWakesPerDay`
2. **额度 / 分享 / 互动**
   - `biliConfig.limits.daily`、`replyDaily`、`taDaily`、`mineDaily`、`minePerPerson`
   - `globalMin`、`perUpMin`、`perVideoMin`、`perThreadMin`
   - `quota.shareDaily`、`share.minScore`、`share.silentAfterDays`、`share.decayPerDay`
   - `interact.enabled`、`interact.maxCommentAgeDays`
3. **监听**
   - `biliConfig.listen.comment`、`commentIntervalSec`
   - `listen.dm`、`dmScope`、`listen.live`、`liveRoom`
4. **口味 / 偏好**
   - `biliConfig.preferences.like`、`dislike`、`keywords`
5. **B站 → QQ 自动分享**
   - `advanced.biliBridge.share.enabled`、`times`、`groups`、`gapMs`、`card`
6. **B站动态同步**
   - `advanced.biliBridge.dynamics.enabled`、`pollIntervalMs`、`groups`
7. 可选只读：`biliConfig.self.mid`、`self.name`
8. 暂不显示：`dynamics.kinds.*` 等 22 项旧四类动态配置（新调度目前没有全部读取，避免空字段）；`diary.*`、B站 fishGuard 旧字段同理，等实际读取再接。

### 语音模型 标签

新增“语音发送规则”：

- `advanced.socialV2.voice.trigger.who`（anyone/owner）
- `trigger.groups`、`trigger.members`
- `advanced.socialV2.voice.maxPerMinute`、`maxPerHour`

### 记忆与角色 标签

新增：

1. **记忆卡**
   - `advanced.memoryCard.enabled`、`maxChars`、`warnChars`、`autoCompact`
   - `dailyHour`、`recentDays`、`fuzzyAfterDays`、`forgetAfterDays`、`notifyOwner`
2. **向量记忆**
   - `advanced.vectorMemory.enabled`、`topK`、`maxRecords`
   - 说明：当前实现是 lexicalScore 兜底，不显示尚未接入的 provider/model 字段。
3. **对齐**
   - `advanced.alignment.enabled`、`injectInQQ`、`injectInBili`
   - 需要先让 `memory.getAlignmentText` 读这些开关，再显示字段。

### 其他 标签

新增“更新检查”：

- `advanced.updates.enabled`
- `advanced.updates.pet.versionUrl`
- `advanced.updates.voice.localVersionUrl`
- `advanced.updates.voice.cloudVersionUrl`
- 可加只读状态显示（最近检查结果），不自动覆盖安装。

### 桌宠（单独一项，后续）

之前确认的 vendor 桌宠设置嵌入仍然是独立任务：

- 隐藏 vendor 自己的独立 `桌宠配置` settings.section。
- 把它的 `PetConfigSection` 嵌进 SurfCore 的 桌宠 标签。
- 只保留不重复的设置。

## 2. 代码修改点

1. `lib/settings-schema.js`
   - 新增上述分组和字段，使用现有 field 类型（switch / number / text / list / select / json）。
   - 所有新字段 path 直接用 `advanced.*` 或现有 `biliConfig.*`。
2. `lib/api.js`
   - `applySettingsPatch` 目前是手工分支，需增加 allowlist 的 `advanced.*` 深路径 setter。
   - 数组整体替换、数字转换、布尔严格转换、JSON 字段解析。
   - 保持当前敏感字段掩码逻辑（不要暴露 token）。
3. `lib/modules/*`
   - 把少数“有字段但还没读取”的配置先接上：
     - `socialV2.wait.defaultMs/minMs` → `qq_wait_for_messages`
     - `alignment.enabled/injectInQQ/injectInBili` → `getAlignmentText`
     - `socialV2.closure.enabled/promptInWake` → `recordClosure/buildWakeAddon`
     - 可选 `socialV2.voice.enabled` → `canSend`
4. `lib/settings-schema.js` 测试
   - 更新 `tests/test-settings-schema.mjs` 的字段/路径断言。
   - 新增 save roundtrip 测试：修改 advanced 值 → 保存 → 重新读取。

## 3. 分阶段执行

1. 阶段 1：写死字段 allowlist + schema 分组（先只读展示）。
2. 阶段 2：API patch 支持 `advanced.*`，跑保存/回读测试。
3. 阶段 3：QQ 设置组（唤醒/过滤/鱼群/Token/历史/purpose/收尾/等待）。
4. 阶段 4：B站设置组（night/limits/quota/interact/listen/preferences/share/dynamics）。
5. 阶段 5：语音触发、记忆卡/向量/对齐、更新检查字段 + 缺的读取接线。
6. 阶段 6：设置页 UI 回归（搜索、折叠组、保存、重启提示、legacyNotMigrated）。
7. 阶段 7：桌宠 vendor 设置嵌入（单独大项，最后做）。

## 4. 验收

- 新字段都能从旧 `config.json.advanced` 正确显示当前值。
- 修改并保存后，`config.json`/`bili.config.json` 对应路径更新，模块热重载后生效。
- 数字/列表/JSON 错误有明确校验，不破坏配置。
- 不出现没有后端的空开关。
- 现有 12 标签 40 字段的行为不回归。
- 测试：schema 路径全部有效；设置保存 roundtrip；现有 10 个测试继续通过。
