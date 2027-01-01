/**
 * 延迟 + 分批注册工具。
 *
 * 背景（2026-12-27 实测）：DSH 的 ctx.tools.register 每个约 0.6–0.9s；SurfCore 有 ~84 个工具
 * （QQ 41 + B站 30 + 其它），全在 init 里注册会让 core.start() 阻塞约 59s —— 窗口要等 2–3 分钟。
 *
 * 做法：init 时只把工具定义收集起来（不注册），等 core/started 之后再逐批注册，每批之间让出
 * 事件循环（setTimeout 0），这样 UI/其它模块的请求还能插进来。
 */
export function createDeferredToolRegistrar({ core, build, onReady = () => {}, log = () => {}, budgetMs = 40 }) {
  const tools = core.ctx?.tools ?? core.ctx?.get?.('tools');
  if (!tools || typeof tools.register !== 'function') return null;

  const defs = [];
  build(defs);

  const disposers = [];
  const timers = new Set();
  const startedAt = Date.now();
  let i = 0;
  let disposed = false;
  let done = false;

  function step() {
    if (disposed) return;
    const t0 = Date.now();
    try {
      while (i < defs.length) {
        disposers.push(tools.register(defs[i++]));
        if (Date.now() - t0 >= budgetMs) break;
      }
    } catch (error) {
      log(`[tools] deferred register failed: ${String(error?.message ?? error)}`);
    }
    if (i < defs.length) {
      const t = setTimeout(() => { timers.delete(t); step(); }, 0);
      timers.add(t);
    } else if (!done) {
      done = true;
      log(`[tools] deferred registration done: ${defs.length} tools (${Date.now() - startedAt}ms)`);
      try { onReady(); } catch {}
    }
  }

  const first = setTimeout(() => { timers.delete(first); step(); }, 0);
  timers.add(first);

  return {
    count: defs.length,
    dispose() {
      disposed = true;
      for (const t of timers) clearTimeout(t);
      timers.clear();
      for (const d of disposers.splice(0).reverse()) { try { d?.(); } catch {} }
    },
  };
}
