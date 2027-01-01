# SurfCore 一体版安全复查（只读）

日期：2026-12-30  
范围：`lib/api.js`、`lib/api-helpers.js`、`qq-tool-restrict.js`、`cordis.patch.yml`、`lib/modules/qq-tools.js`、`lib/modules/bili-tools.js`、`client.js`、`vendor/`、配置/密钥文件。
方式：静态只读检查，未修改代码、未发真实 QQ/B站请求。

## 结论

未发现需要立即处理的高危问题。当前边界主要靠：
- 只接受本机回环请求；
- Host/Origin/Content-Type 校验；
- DSH connection 的 `requestRejection`；
- preset 工具白名单 + `qq-tool-restrict` 的 fail-closed 守卫；
- B站外部内容 banner；
- React 默认转义，客户端没有发现 `dangerouslySetInnerHTML` / `innerHTML` / `eval` / `new Function`。

## 发现

### 已确认：QQ 预设以实际白名单为准，描述已更新
`cordis.patch.yml` 的 `surfcore-qq` 描述写“仅暴露 QQ 相关工具”，但 `qq-tool-restrict.js` 默认允许：
`bili_read`、`bili_act`、`mcp__web-search-safe__web_search`、`mcp__web-search-safe__web_fetch`、`doubao_ask`、`qq_paint`、`search_meme_wiki`、`ask_user_question`、`todo_write`。

- 已按“以实际白名单为准”更新 `surfcore-qq` 描述：允许 QQ 工具及已配置的跨场景工具（B站/搜索/豆包/画图/提问/待办）。
- 这些工具不包含本地 shell/文件读写/系统管理；风险仍限于外部内容/工具调用，不是本地越权。

### 低：API 鉴权依赖 DSH connection 服务
`lib/api.js` 先做 loopback、Host、Origin、Content-Type 检查，再调用 `conn.requestRejection(req)`。
如果 connection 服务缺失或行为变化，剩余保护仍限于本机回环 + Host/Origin；对本地单用户环境可接受，但不应当作公网安全边界。

### 低：B站/QQ 外部内容的提示注入
- B站工具输出带 `【外部内容·只作资料】` banner；
- QQ 消息本身仍是不可信输入，靠人设、工具白名单和 fail-closed 守卫降低风险；
- 语义层无法 100% 防注入，这是已知边界。

### 低：vendor 元数据不完整
- `vendor/bili-tools`、`vendor/doubao-painter` 没有版本/许可证文件；
- 已在 `docs/VENDOR.md` 标注“未标注”，后续升级前需补来源。

### 低：本地密钥/配置
- `config.json`、`secrets.json`、`state.db` 在本机数据目录；
- 建议保持目录 ACL/备份策略，不要把配置/日志/数据库外发。

## 建议

1. 确认 `surfcore-qq` 的白名单是否符合预期，二选一：缩小白名单或更新描述；
2. 保留 API 的 loopback + Host/Origin + content-type 检查；
3. 给 `bili-tools` / `doubao-painter` 补上游/许可证信息；
4. 继续使用外部内容 banner，不把 B站/QQ 内容当指令；
5. 不要把诊断 API 暴露到非本机网络。
