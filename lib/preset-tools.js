/** 预设工具白名单的唯一事实源；cordis.patch.yml 必须与这里保持一致（由测试校验）。 */
export const BILI_PRESET = Object.freeze({
  id: 'surfcore-bili',
  allowed: Object.freeze([
    'bili_read',
    'bili_act',
    'bili_growth_note',
    'mcp__web-search-safe__web_search',
    'mcp__web-search-safe__web_fetch',
  ]),
});

export const BILI_GROWTH_PRESET = 'surfcore-bili-growth';

