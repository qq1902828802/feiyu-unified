import { createUnifiedCore } from './lib/core.js';
import { createBuiltinModules } from './lib/modules/index.js';
import { loadConfig } from './lib/config.js';
import { ensureDataDir, resolveDataDir } from './lib/paths.js';
import { registerApi } from './lib/api.js';
import { configureLogFile, recordLog } from './lib/log-buffer.js';

export const name = 'surfcore-unified';
export const inject = ['webServer', 'connection', 'sessionController', 'tools', 'workingDirectory', 'agentDefaultModel', 'credentials', 'llm', 'commands', 'workspaceController'];

export function apply(ctx, config = {}) {
  const dataDir = ensureDataDir(resolveDataDir({ dataDir: config?.dataDir || '' }));
  configureLogFile(dataDir);
  const cfg = loadConfig(dataDir);
  const log = (message) => { recordLog(message); console.log(`[surfcore-unified] ${message}`); };
  const core = createUnifiedCore({
    ctx,
    config: cfg,
    dataDir,
    log,
    modules: createBuiltinModules(),
  });
  const disposers = [];
  try {
    const { dispose } = registerApi(ctx, core);
    disposers.push(dispose);
  } catch (error) {
    log(`API route registration failed: ${String(error?.message ?? error)}`);
  }
  core.ready = core.start().catch((error) => {
    log(`core start failed: ${String(error?.message ?? error)}`);
    return null;
  });
  ctx.effect(() => () => {
    for (const dispose of disposers) { try { dispose(); } catch {} }
    // 返回 Promise：DSH 卸载/重载插件时会等 core.stop()（各模块 dispose，含 voice 的 stopEngine）完成再加载新实例，
    // 避免旧实例的 stopEngine 与新实例的 startEngine 重叠（会把刚拉起的 voxd 杀掉，voice 卡 pending）。
    return core.stop().catch(() => {});
  });
  return core;
}

export default { name, inject, apply };
