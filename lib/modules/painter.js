import { apply as applyPainter } from '../../vendor/doubao-painter/lib/index.js';

const PAINTER_CONFIG = {
  enabled: true,
  cdpPort: 9222,
  appExe: 'D:\\Doubao\\app\\Doubao.exe',
  timeoutMs: 180000,
  newChatPerTask: true,
  reuseSession: true,
  outSubdir: 'doubao-images',
  projectName: '',
};

export function createPainterModule() {
  let registered = false;
  let delegated = false;
  let error = null;
  let disposers = [];
  return {
    id: 'painter',
    title: '绘图',
    description: '豆包画画与问答，供 QQ 实际使用的工具调用。',
    settings: [
      { key: 'modules.painter.enabled', label: '启用绘图', kind: 'switch' },
    ],
    async init(core) {
      if (core.config.modules?.painter?.enabled === false) return () => {};
      const tools = core.ctx?.tools ?? core.ctx?.get?.('tools');
      if (!tools || typeof tools.register !== 'function') return () => {};
      try {
        if (tools.get?.('doubao_paint')) {
          delegated = true;
          return () => { delegated = false; };
        }
      } catch {}
      const wrappedTools = new Proxy(tools, {
        get(target, prop) {
          if (prop === 'register') {
            return (tool) => {
              const dispose = target.register(tool);
              if (typeof dispose === 'function') disposers.push(dispose);
              return dispose;
            };
          }
          return Reflect.get(target, prop);
        },
      });
      const workingDirectory = core.ctx?.workingDirectory ?? core.ctx?.get?.('workingDirectory');
      const proxyCtx = new Proxy(core.ctx ?? {}, {
        get(target, prop) {
          if (prop === 'tools') return wrappedTools;
          if (prop === 'workingDirectory') return workingDirectory;
          return Reflect.get(target, prop);
        },
      });
      try {
        applyPainter(proxyCtx, PAINTER_CONFIG);
        registered = true;
        error = null;
      } catch (err) {
        error = String(err?.message ?? err);
        core.log(`[painter] init failed: ${error}`);
      }
      return () => {
        for (const dispose of disposers.splice(0).reverse()) { try { dispose(); } catch {} }
        registered = false;
      };
    },
    status(core) {
      if (core.config.modules?.painter?.enabled === false) return { state: 'disabled' };
      if (delegated) return { state: 'pending', delegated: true, detail: '旧绘图插件仍在提供工具；切换后由本模块接管。' };
      if (error) return { state: 'error', error };
      return registered ? { state: 'ready', detail: '豆包画画/问答工具已由本插件注册。' } : { state: 'pending', detail: '绘图工具尚未注册。' };
    },
  };
}
