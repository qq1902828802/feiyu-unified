/**
 * 每日记忆 review：把候选记录 + 精选块交给模型，输出 JSON ops（weight / tier / supersede / link / merge / highlight），
 * 由规则逐条校验后应用。所有 op 都是可选、可回滚的：校验不过就跳过。
 */
import { mergeMemories, addMemoryRecord } from './memory-card.js';
import { normalizeHighlight, loadHighlights, saveHighlights, resolveHighlightsPath } from './memory-highlights.js';

const DAY = 24 * 60 * 60 * 1000;

/** 组装 review 输入（候选：最近 3 天 + 重要度 ≥70 的，最多 80 条）。 */
export function buildReviewPrompt({ card, highlights = [], now = Date.now(), maxCandidates = 80, reflection = false, extraContext = '', windowDays = 3 } = {}) {
  const records = (card?.records || []).filter((r) => !r.supersededBy);
  const recent = records.filter((r) => (Date.parse(r.createdAt || '') || 0) >= now - Math.max(1, Number(windowDays) || 3) * DAY);
  const important = records.filter((r) => (Number(r.importance) || 0) >= 70).slice(-40);
  const picked = new Map();
  for (const r of [...recent, ...important]) picked.set(r.id, r);
  const list = [...picked.values()]
    .sort((a, b) => (Date.parse(b.createdAt || '') || 0) - (Date.parse(a.createdAt || '') || 0))
    .slice(0, maxCandidates);
  const lines = list.map((r) => `- ${r.id} | ${String(r.createdAt || '').slice(0, 10)} | ${r.importance ?? ''} | ${r.tier || '?'} | ${r.kind || 'mem'} | ${String(r.title || '').slice(0, 60)} :: ${String(r.text || '').replace(/\s+/g, ' ').slice(0, 120)}${r.botReply ? ` → ${String(r.botReply).slice(0, 80)}` : ''}`);
  const hlLines = (Array.isArray(highlights) ? highlights : []).slice(0, 30).map((h) => `- ${h.id} [${h.class}] ${String(h.coreIdea || '').slice(0, 100)}`);
  return [
    '你是记忆复核员。下面是从长期记忆卡里挑出的候选记录和现有精选块。',
    '请判断是否需要：合并相似记忆(merge)、调整重要度(weight)、降档(tier)、新旧结论替代(supersede)、补链接(link)、新增或调整精选块(highlight)。',
    '只输出一个 JSON 对象，不要任何其他文字：{"ops":[...]}。没有要改的就输出 {"ops":[]}。',
    '',
    '可用 op（所有 id 必须来自下面候选记录）：',
    '1) {"op":"weight","id":"mem_xxx","delta":-5,"reason":"…"}  delta 整数 ±8 以内，累计 modelWeight 不超过 ±20；pinned/firstMet 不能降权',
    '2) {"op":"tier","id":"mem_xxx","tier":"low","reason":"…"}  tier ∈ high|mid|low',
    '3) {"op":"supersede","oldId":"mem_xxx","newId":"mem_yyy","reason":"…"}  同话题新结论替代旧结论',
    '4) {"op":"link","a":"mem_xxx","b":"mem_yyy","relation":"related"}',
    '5) {"op":"merge","ids":["mem_xxx","mem_yyy"],"title":"…","reason":"…"}  最多 5 组；pinned/firstMet 不能合并',
    '6) {"op":"highlight","title":"…","eventSummary":"…","coreIdea":"…","whyValuable":"…","refs":["mem_xxx"],"class":"common|special|frozen|obsolete","weight":0-100}  refs 必填（没有原文背书的不收）',
    ...(reflection ? [
      '7) {"op":"reflection","text":"…","evidence":["mem_xxx"],"confidence":0.8}  高层结论/反思；必须基于候选记录，最多 3 条，不要重复已有反思',
      '8) {"op":"lesson","text":"…","scene":"qq-group|qq-private|bili|pet|general","evidence":["mem_xxx"],"confidence":0.8}  可复用的做事经验；最多 3 条',
      '9) {"op":"growth","field":"preferences|habits|phase|relationship","target":"owner","text":"…","evidence":["mem_xxx"],"confidence":0.8}  成长档案变更；仅在有重复证据时写，每次最多 2 条',
    ] : []),
    '',
    '候选记录（id | 日期 | importance | tier | 标题 :: 文本 → 她回）：',
    ...lines,
    '',
    '现有精选块：',
    ...(hlLines.length ? hlLines : ['（无）']),
    ...(String(extraContext || '').trim() ? ['', '补充材料（日记/豆包/B站等摘要）：', String(extraContext).trim().slice(0, 3000)] : []),
  ].join('\n');
}

/** 从模型回复里抠出 JSON ops（允许 ```json 围栏）。解析失败返回 null。 */
export function parseReviewOps(text) {
  const s = String(text ?? '');
  const a = s.indexOf('{');
  const b = s.lastIndexOf('}');
  if (a < 0 || b <= a) return null;
  try {
    const j = JSON.parse(s.slice(a, b + 1));
    if (Array.isArray(j?.ops)) return j.ops;
    if (Array.isArray(j)) return j;
    return null;
  } catch {
    return null;
  }
}

/**
 * 校验并应用 ops。所有校验不过的 op 跳过（不会中断其余）。
 * @returns {{applied:number,skipped:number,errors:string[]}}
 */
export function applyReviewOps(card, ops, { now = Date.now(), config = {}, highlightsFile = '' } = {}) {
  const res = { applied: 0, skipped: 0, errors: [] };
  const records = Array.isArray(card?.records) ? card.records : [];
  const byId = new Map(records.map((r) => [r.id, r]));
  const maxStep = Number(config?.weight?.maxStep) || 8;
  const maxAbs = Number(config?.weight?.maxAbs) || 20;
  let weightCount = 0;
  let mergeCount = 0;
  let reflectionCount = 0;
  let lessonCount = 0;
  const addLink = (a, b, relation) => {
    const rel = String(relation || 'related').slice(0, 24);
    for (const [x, y] of [[a, b], [b, a]]) {
      if (!Array.isArray(x.links)) x.links = [];
      if (!x.links.some((l) => l && l.to === y.id)) x.links.push({ to: y.id, relation: rel, weight: 0.5, by: 'review' });
    }
  };
  for (const op of Array.isArray(ops) ? ops : []) {
    try {
      if (!op || typeof op !== 'object') { res.skipped += 1; continue; }
      if (op.op === 'weight') {
        if (weightCount >= 20) { res.skipped += 1; continue; }
        const r = byId.get(String(op.id)); if (!r) { res.skipped += 1; continue; }
        let d = Math.round(Number(op.delta) || 0); if (!d) { res.skipped += 1; continue; }
        d = Math.max(-maxStep, Math.min(maxStep, d));
        if ((r.pinned || r.firstMet) && d < 0) { res.skipped += 1; continue; }
        const mw = Math.max(-maxAbs, Math.min(maxAbs, (Number(r.modelWeight) || 0) + d));
        const actual = mw - (Number(r.modelWeight) || 0);
        r.modelWeight = mw;
        r.importance = Math.max(1, Math.min(100, (Number(r.importance) || 50) + actual));
        r.weightSetAt = new Date(now).toISOString();
        r.weightHistory = [...(Array.isArray(r.weightHistory) ? r.weightHistory : []), { at: new Date(now).toISOString(), delta: actual, reason: String(op.reason ?? '').slice(0, 200) }].slice(-5);
        weightCount += 1; res.applied += 1; continue;
      }
      if (op.op === 'tier') {
        const r = byId.get(String(op.id)); const t = String(op.tier || '');
        if (!r || !['high', 'mid', 'low'].includes(t) || r.pinned || r.firstMet) { res.skipped += 1; continue; }
        r.tier = t; res.applied += 1; continue;
      }
      if (op.op === 'supersede') {
        const oldR = byId.get(String(op.oldId)); const newR = byId.get(String(op.newId));
        if (!oldR || !newR || oldR.id === newR.id || oldR.pinned || oldR.firstMet) { res.skipped += 1; continue; }
        oldR.supersededBy = newR.id; oldR.tier = 'low';
        addLink(oldR, newR, 'superseded');
        res.applied += 1; continue;
      }
      if (op.op === 'link') {
        const a = byId.get(String(op.a)); const b = byId.get(String(op.b));
        if (!a || !b || a.id === b.id) { res.skipped += 1; continue; }
        addLink(a, b, op.relation);
        res.applied += 1; continue;
      }
      if (op.op === 'merge') {
        if (mergeCount >= 5) { res.skipped += 1; continue; }
        const ids = Array.isArray(op.ids) ? op.ids.map(String) : [];
        if (ids.length < 2 || ids.some((id) => !byId.has(id))) { res.skipped += 1; continue; }
        if (ids.some((id) => { const r = byId.get(id); return r.pinned || r.firstMet; })) { res.skipped += 1; continue; }
        const out = mergeMemories(card, ids, { title: String(op.title ?? '').slice(0, 80), pinned: false, now, config });
        if (!out?.ok) { res.skipped += 1; continue; }
        mergeCount += 1; res.applied += 1; continue;
      }
      if (op.op === 'highlight') {
        if (!highlightsFile) { res.skipped += 1; continue; }
        const currentIds = new Set(card.records.map((r) => r.id));
        const refs0 = (Array.isArray(op.refs) ? op.refs : []).map(String);
        const refs = refs0.map((id) => currentIds.has(id) ? id : (card.records.find((r) => Array.isArray(r.mergedFrom) && r.mergedFrom.includes(id))?.id || id));
        if (!refs.length || refs.some((id) => !currentIds.has(id))) { res.skipped += 1; continue; }
        const h = normalizeHighlight({ ...op, refs }, now);
        if (!h) { res.skipped += 1; continue; }
        const data = loadHighlights(highlightsFile);
        const i = data.highlights.findIndex((x) => x.id === h.id);
        if (i >= 0) data.highlights[i] = { ...data.highlights[i], ...h };
        else data.highlights.push(h);
        saveHighlights(highlightsFile, data);
        res.applied += 1; continue;
      }
      if (op.op === 'reflection' || op.op === 'lesson') {
        const kind = op.op;
        if (reflectionCount + lessonCount >= 6) { res.skipped += 1; continue; }
        const text = String(op.text ?? '').trim().slice(0, 300);
        if (text.length < 4) { res.skipped += 1; continue; }
        const confidence = op.confidence === undefined ? 0.7 : Math.max(0, Math.min(1, Number(op.confidence) || 0));
        if (confidence < 0.6) { res.skipped += 1; continue; }
        const scene = ['qq-group', 'qq-private', 'bili', 'pet', 'general'].includes(String(op.scene)) ? String(op.scene) : 'general';
        const evidence = (Array.isArray(op.evidence) ? op.evidence : []).map(String).filter((id) => byId.has(id));
        if (!evidence.length) { res.skipped += 1; continue; }
        const existing = records.find((r) => r.kind === kind && String(r.text || '').trim() === text);
        if (existing) {
          existing.lastSeenAt = new Date(now).toISOString();
          existing.evidenceCount = Math.min(99, (Number(existing.evidenceCount) || 1) + 1);
          existing.confidence = Math.max(Number(existing.confidence) || confidence, confidence);
          res.applied += 1;
          continue;
        }
        const out = addMemoryRecord(card, {
          text,
          title: kind === 'reflection' ? '反思' : '经验',
          source: 'review-reflection',
          kind,
          tags: kind === 'lesson' ? ['lesson', scene] : ['reflection'],
          importance: kind === 'reflection' ? 70 : 65,
          confidence,
          evidence,
          scene,
          evidenceCount: 1,
          createdAt: new Date(now).toISOString(),
          sourceId: `review:${kind}:${now}:${records.length}`,
          conversationKey: '',
        }, { ...config, maxRecords: Number(config?.maxRecords) || 1000 }, now);
        if (out?.record) {
          byId.set(out.record.id, out.record);
          if (kind === 'reflection') reflectionCount += 1;
          else lessonCount += 1;
          res.applied += 1;
          continue;
        }
        res.skipped += 1;
        continue;
      }
      res.skipped += 1;
    } catch (e) {
      res.errors.push(String(e?.message ?? e));
      res.skipped += 1;
    }
  }
  // 反思/经验记录全局上限：避免长期膨胀挤占记忆卡候选。
  const trimKind = (kind, max) => {
    const rows = records.filter((r) => r.kind === kind).sort((a, b) => (Date.parse(a.createdAt || '') || 0) - (Date.parse(b.createdAt || '') || 0));
    while (rows.length > max) {
      const old = rows.shift();
      const idx = records.indexOf(old);
      if (idx >= 0) records.splice(idx, 1);
    }
  };
  trimKind('reflection', 30);
  trimKind('lesson', 50);
  return res;
}

export { resolveHighlightsPath };
