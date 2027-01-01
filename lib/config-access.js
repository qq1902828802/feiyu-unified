/**
 * 配置读取 helper：统一从 core.config 按点路径读取，保持实时读取（不缓存），
 * 避免各模块直接写 core.config.xxx 导致字段/默认值分散。
 */
export function getConfigValue(source, path, fallback) {
  let cur = source;
  if (!path) return cur === undefined || cur === null ? fallback : cur;
  for (const part of String(path).split('.')) {
    if (cur === null || cur === undefined) return fallback;
    cur = cur[part];
  }
  return cur === undefined || cur === null ? fallback : cur;
}

/** 读取主配置 core.config。 */
export function getConfig(core, path, fallback) {
  return getConfigValue(core?.config, path, fallback);
}

/** 读取 modules.<id> 配置段。 */
export function getModuleConfig(core, id, fallback = {}) {
  return getConfig(core, `modules.${id}`, fallback);
}

/** 读取 B站配置段（core.config.bili；不是 bili.config.json）。 */
export function getBiliConfig(core, path, fallback) {
  const base = getConfig(core, 'bili', {});
  return path ? getConfigValue(base, path, fallback) : base;
}
