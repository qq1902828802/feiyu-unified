# vendor 第三方代码清单

`vendor/` 里的代码是**直接复制进仓库**的第三方/外部工具，不通过 npm 安装。下面用中文名标明用途，括号里是实际目录；升级/排错时按实际目录找。

| 中文名 | 实际目录 | 上游 / 版本 | 许可证 | 说明 |
|---|---|---|---|---|
| 桌宠插件 | `vendor/dshpet-dshwe` | `dshpet-dshwe` 0.4.2，上游 `github.com/Fish-under-sea/dshpet-dshwe` | MIT | 桌宠 UI/客户端，含自身依赖 |
| B站工具 | `vendor/bili-tools` | 来源：旧 `surfcore` 内置工具包；版本未标注 | 未标注 | `bili.mjs` 及 B站 CLI 子命令 |
| 豆包绘图 | `vendor/doubao-painter` | 来源：旧 `surfcore` 内置工具包；版本未标注（注释里的 v0.5.0 不作版本依据） | 未标注 | 豆包生图桥 |
| SnowLuma SDK | `vendor/snowluma-sdk` | `@snowluma/sdk` 1.14.20，上游 `github.com/SnowLuma/SnowLuma` | 见包内 LICENSE | OneBot HTTP/WebSocket SDK |
| 联网搜索 MCP | `vendor/web-search-mcp` | 从旧 `surfcore/src` 迁移，`web-search-safe` 0.2.0-r4 | 跟随旧仓库 | `mcp-web-search-safe`、`safe-fetch`、`web-search` 及依赖 |

## 使用说明

- 这些目录是运行时依赖，不要随意删除或改名；
- 升级前先看对应上游版本和许可证，替换后跑全量测试；
- 没有标注版本/许可证的目录，后续需要补来源信息；
- 这份清单只是维护文档，不影响插件运行。

## 更新流程

1. 确认上游版本和许可证；
2. 替换 `vendor/<实际目录>`；
3. 跑 `node tests/run-all.mjs`；
4. 重启 DSH 验证对应功能。
