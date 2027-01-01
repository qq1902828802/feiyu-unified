// QQ preset safety boundary: expose only the QQ-facing tools, never local shell/filesystem tools.
export const name = 'surfcore-qq-tool-restrict';
export const inject = ['tools'];

const ALLOWED = new Set([
  'qq_send_message',
  'qq_reply_and_finish',
  'qq_send_voice',
  'qq_mark_read',
  'qq_close_conversation',
  'qq_get_context_snapshot',
  'qq_get_recent_messages',
  'qq_get_my_recent_messages',
  'qq_get_group_history',
  'search_meme_wiki',
  'doubao_ask',
  'qq_paint',
  'bili_read',
  'bili_act',
  'mcp__web-search-safe__web_search',
  'mcp__web-search-safe__web_fetch',
  'qq_read',
  'qq_memory',
  'qq_sticker',
  'qq_control',
]);

export function apply(ctx, config = {}) {
  const allowed = Array.isArray(config?.allowed) ? new Set(config.allowed.map(String)) : ALLOWED;
  let disposeRestrict = null;
  let refreshing = false;
  let lastAppliedKey = null;
  function refreshRestrict() {
    if (refreshing) return;
    refreshing = true;
    try {
      let current = [];
      try { current = ctx.tools.getAll?.().map((tool) => tool.name) ?? []; } catch {}
      if (!current.length) return;
      const curKey = [...allowed].filter((name) => current.includes(name)).join(',');
      // 如果当前可见的工具集已经是我们想要的状态，就什么都不做。
      // 否则 restrict() → tools/change → refreshRestrict 会递归成死循环
      // （2026-12-28 实测：启动时 259,691 次/秒，把事件循环卡死）。
      if (curKey === lastAppliedKey) return;
      // getAll 会受已有 restrict 影响；先撤旧限制，才能看到之后才注册的工具（如 doubao/bili）。
      try { disposeRestrict?.(); } catch {}
      disposeRestrict = null;
      let visible = [];
      try { visible = ctx.tools.getAll?.().map((tool) => tool.name) ?? []; } catch {}
      if (!visible.length) return;
      try {
        if (allowed.size === 0) { disposeRestrict = ctx.tools.restrict({ deny: visible }); lastAppliedKey = curKey; }
        else {
          const allow = [...allowed].filter((name) => visible.includes(name));
          if (allow.length) { disposeRestrict = ctx.tools.restrict({ allow }); lastAppliedKey = allow.join(','); }
        }
      } catch (error) {
        console.error(`[surfcore-unified] QQ tool restrict failed: ${String(error?.message ?? error)}`);
      }
    } finally {
      refreshing = false;
    }
  }
  const disposeGuard = ctx.tools.guard((exec) => {
    const name = exec?.name;
    if (typeof name === 'string' && allowed.has(name)) return;
    return `工具 "${String(name)}" 不在 SurfCore QQ 允许范围内，已拒绝`;
  });
  let disposeToolsChange = null;
  try { disposeToolsChange = ctx.on?.('tools/change', () => refreshRestrict()); } catch {}
  refreshRestrict();
  ctx.effect?.(() => () => {
    try { disposeToolsChange?.(); } catch {}
    try { disposeGuard?.(); } catch {}
    try { disposeRestrict?.(); } catch {}
  });
}
