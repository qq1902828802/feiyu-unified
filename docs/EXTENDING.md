# SurfCore 一体版扩展接口

主插件把功能拆成 Host 内部模块，模块注册在 `createUnifiedCore()` 的 `core` 对象上。一个模块是一个普通对象：

```js
export const myModule = {
  id: 'my-module',
  title: '我的模块',
  description: '可选说明',
  settings: [{ key: 'modules.my-module.enabled', label: '启用', kind: 'switch' }],
  async init(core) {
    // 初始化服务、工具、连接或定时器
    // 返回 disposer 函数（或 disposer 数组）
    return () => { /* 清理 */ };
  },
  status(core) {
    return { state: 'ready', detail: '可选状态说明' };
  },
};
```

可用核心对象：

- `core.ctx`：DSH Host 上下文
- `core.config`：当前配置（保存后由设置接口更新）
- `core.state`：SQLite 状态库，含 inbox/outbox/会话/用量等
- `core.bus`：进程内事件总线
- `core.budget`：统一用量和预算
- `core.log`：日志函数
- `core.registerModule(module)`：运行期注册模块
- `core.getModule(id)`：取模块
- `core.modules()`：查看模块状态视图

约束：

1. `init()` 返回的 disposer 必须可重复安全调用，并在插件卸载时清理定时器、连接、工具注册和子进程。
2. 模块自身抛错由核心捕获并标记为 `error`，不拖垮其他模块。
3. 不要直接把密钥打印到日志或返回给设置页；凭据放 `secrets.json`。
4. 模块通过 `core.ctx.tools.register()` 注册工具时，返回的 disposer 必须在模块卸载时调用。
5. 需要外部扩展的包可以 import `@local/surfcore-unified/core` 或 `@local/surfcore-unified/modules`。

模块注册示例：

```js
import { createUnifiedCore } from '@local/surfcore-unified/core';
```

在插件内部，`lib/modules/index.js` 的 `createBuiltinModules()` 决定内置模块列表；设置页会按模块 `id/title/settings/status` 自动渲染标签和设置项。
