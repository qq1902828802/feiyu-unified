import { normalizeMemoryCardConfig } from './memory-card.js';
import { tokenize } from './memory-select.js';

const LINK_DAY_MS = 24 * 60 * 60 * 1000;

/** 联想块（初版）：用文本 token 相似度给近期记录建双向 links；review 之后可改。 */
export function buildMemoryLinks(card, config = {}, now = Date.now()) {
  const cfg = normalizeMemoryCardConfig(config);
  if (cfg.links?.enabled === false) return 0;
  const records = Array.isArray(card?.records) ? card.records : [];
  if (records.length < 2) return 0;
  const tokenCache = new Map();
  const tokensOf = (r) => {
    if (tokenCache.has(r.id)) return tokenCache.get(r.id);
    const set = new Set(tokenize(`${r.title || ''} ${r.text || ''}`).slice(0, 24));
    tokenCache.set(r.id, set);
    return set;
  };
  const recent = records.filter((r) => !r.supersededBy && (Date.parse(r.createdAt || '') || 0) >= now - 14 * LINK_DAY_MS);
  let changed = 0;
  for (const r of recent) {
    const rt = tokensOf(r);
    if (!rt.size) continue;
    const scored = [];
    for (const o of records) {
      if (o.id === r.id || o.supersededBy) continue;
      const ot = tokensOf(o);
      let hit = 0;
      for (const t of ot) if (rt.has(t)) hit += 1;
      if (hit >= 2) scored.push([o, hit]);
    }
    scored.sort((a, b) => b[1] - a[1]);
    const top = scored.slice(0, cfg.links.topK || 3);
    if (!top.length) continue;
    const before = JSON.stringify(r.links || []);
    const kept = (Array.isArray(r.links) ? r.links : []).filter((l) => l && l.by === 'review');
    const next = top.map(([o, hit]) => ({ to: o.id, relation: 'related', weight: Math.min(1, Math.round((hit / 6) * 100) / 100), by: 'auto' }));
    r.links = [...kept, ...next].slice(0, 20);
    if (JSON.stringify(r.links) !== before) changed += 1;
    for (const [o] of top) {
      const ol = Array.isArray(o.links) ? o.links : [];
      if (!ol.some((l) => l && l.to === r.id)) {
        o.links = [...ol, { to: r.id, relation: 'related', weight: 0.17, by: 'auto' }].slice(0, 20);
        changed += 1;
      }
    }
  }
  return changed;
}

/** 模型权重的弹性回落：超过宽限期没有再次认可，每天往 base 回 decayPerDay。 */
export function applyWeightDecay(card, config = {}, now = Date.now()) {
  const cfg = normalizeMemoryCardConfig(config);
  let changed = 0;
  for (const r of card.records || []) {
    const w = Number(r.modelWeight) || 0;
    if (!w) continue;
    const setAt = Date.parse(r.weightSetAt || r.lastSeenAt || r.createdAt || '') || 0;
    if (now - setAt <= (Number(cfg.weight?.decayAfterDays) || 14) * LINK_DAY_MS) continue;
    const step = Math.min(Math.abs(w), Number(cfg.weight?.decayPerDay) || 1);
    const sign = Math.sign(w);
    r.modelWeight = w - sign * step;
    r.importance = Math.max(1, Math.min(100, (Number(r.importance) || 50) - sign * step));
    if (!r.modelWeight) delete r.weightSetAt;
    changed += 1;
  }
  return changed;
}

