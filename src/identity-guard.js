/**
 * 出站身份闸的纯匹配层。
 *
 * 规则：
 *   · 名单里的 ID（主人/别人的 QQ、B站 mid、贴吧 uid 等）不得以独立数字形态出现；
 *   · 任何「QQ / 群号 + 数字」形态，即使不在名单里也拦（等于往外递联系方式）；
 *   · 普通数字、她自己公开的 B站 mid 不拦（由调用方在收集名单时排除）。
 */

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * 在文本里查找身份泄露。
 * @param {string} text
 * @param {{ids?: string[]}} options
 * @returns {{kind: string, value: string, keyword?: string}[]}
 */
export function findIdentityLeaks(text, { ids = [] } = {}) {
  const source = String(text ?? '');
  if (!source) return [];

  const hits = [];
  const seen = new Set();

  for (const raw of Array.isArray(ids) ? ids : []) {
    const id = String(raw ?? '').trim();
    if (!/^\d{4,15}$/.test(id) || seen.has(`id:${id}`)) continue;
    const pattern = new RegExp(`(?<!\\d)${escapeRegExp(id)}(?!\\d)`);
    if (pattern.test(source)) {
      seen.add(`id:${id}`);
      hits.push({ kind: 'protected-id', value: id });
    }
  }

  const contactPattern = /(qq|q群|扣扣|企鹅|群号|群)\s*(?:号码?|号)?\s*[:：=]?\s*(\d{5,15})(?!\d)/gi;
  for (const match of source.matchAll(contactPattern)) {
    const value = match[2];
    if (seen.has(`contact:${value}`)) continue;
    seen.add(`contact:${value}`);
    hits.push({ kind: 'contact-pattern', value, keyword: match[1] });
  }

  return hits;
}

/**
 * 把命中项格式化成给调用方抛出/打印的错误文案。
 * @param {{kind?: string, value: string, keyword?: string}[]} hits
 * @param {string} surface
 * @returns {string}
 */
export function formatIdentityLeakError(hits, surface = 'B站 内容') {
  const list = Array.isArray(hits) ? hits : [];
  const values = [...new Set(list.map((hit) => String(hit?.value ?? '').trim()).filter(Boolean))];
  const detail = values.length ? values.join('、') : '未知敏感信息';
  return `出站身份闸拦截（${surface}）：内容包含不该公开的身份/联系方式（${detail}），请删除后再发送。`;
}
