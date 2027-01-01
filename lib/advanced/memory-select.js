/**
 * 记忆选层（2026-12-08，Phase 3）
 *
 * 纯函数：不读盘、不写盘、不改记录。输入记录数组 + 当前这句话，输出分层后的文本。
 * 目标：把"平铺最近 N 条"换成"锚点 / 核心 / 最近 / 相关 / 偶发 / 模糊"六层，
 * 每层有独立预算，总预算硬顶。
 *
 * 约定：
 *   · 记录字段沿用 memory-card.json：text/title/tags/importance/clarity/isOwner/
 *     platform/scope/createdAt/lastSeenAt/recallCount/pinned/anchor/firstMet/botReply
 *   · faded（模糊档）默认只在"相关"够强时才进 faded 层
 *   · 主题匹配完全本地：中文二元组 + 标签精确命中，不调模型
 */

const DAY_MS = 24 * 60 * 60 * 1000;

/** 各平台的分层预算（字符数）。 */
export const DEFAULT_LAYER_BUDGETS = Object.freeze({
  qq: { anchor: 180, core: 800, recent: 800, topic: 500, random: 150, faded: 150, readlist: 200, total: 2600 },
  pet: { anchor: 150, core: 600, recent: 600, topic: 400, random: 120, faded: 120, readlist: 160, total: 1800 },
});

export const DEFAULT_LAYER_OPTIONS = Object.freeze({
  recentDays: 3,
  coreImportance: 55,
  coreCooldownDays: 1,
  topicMinScore: 0.25,
  topicMax: 3,
  randomMinImportance: 45,
  randomMaxImportance: 80,
  randomProb: 0.3,
  randomMax: 1,
  fadedMinScore: 0.45,
  fadedMax: 1,
});

const STOPWORDS = new Set([
  '的', '了', '呢', '吧', '啊', '呀', '吗', '嘛', '我', '你', '他', '她', '它',
  '是', '在', '有', '和', '就', '不', '都', '也', '还', '这', '那', '个', '一',
  '些', '什', '么', '怎', '最', '很', '太', '说', '话', '句', '下', '上', '去',
]);

/** 中文二元组 + 英文数字词；去停用词。 */
export function tokenize(text) {
  const s = String(text ?? '').toLowerCase();
  const out = [];
  const latin = s.match(/[a-z][a-z0-9_-]{1,20}/g) || [];
  for (const w of latin) {
    if (!STOPWORDS.has(w)) out.push(w);
  }
  const cjkRuns = s.match(/[\u4e00-\u9fa5]{2,}/g) || [];
  for (const run of cjkRuns) {
    for (let i = 0; i < run.length - 1; i++) {
      const bigram = run.slice(i, i + 2);
      // 两个字都是停用词的二元组也不算关键词（"这是""什么"这种）
      const bothStop = STOPWORDS.has(bigram[0]) && STOPWORDS.has(bigram[1]);
      if (!bothStop && !STOPWORDS.has(bigram)) out.push(bigram);
    }
    // 整段也留一个词，便于"大灰"这类双字专名命中
    if (run.length <= 6 && !STOPWORDS.has(run)) out.push(run);
  }
  return [...new Set(out)];
}

/** 记录侧的匹配文本（正文 + 标题 + 标签 + 她当时的回复）。 */
function recordTokens(record) {
  const blob = [
    record?.text, record?.title, record?.detail,
    (record?.tags || []).join(' '),
    record?.botReply,
  ].filter(Boolean).join(' ');
  return { tokens: new Set(tokenize(blob)), tags: new Set((record?.tags || []).map((t) => String(t).toLowerCase())) };
}

/**
 * 主题匹配分：命中的二元组占查询词的比例；标签命中额外加分。
 * @returns {number} 0~1
 */
export function topicScore(record, queryTokens, queryTags = []) {
  const q = Array.isArray(queryTokens) ? queryTokens : tokenize(queryTokens);
  if (!q.length) return 0;
  const { tokens, tags } = recordTokens(record);
  let hits = 0;
  for (const t of q) if (tokens.has(t)) hits += 1;
  // 分母封顶 4：查询句越长，单个关键词命中越不该被稀释。
  let score = hits / Math.min(4, q.length);
  for (const tag of queryTags) if (tags.has(String(tag).toLowerCase())) score += 0.15;
  return Math.min(1, score);
}

/** 单条记忆的综合分（非主题层用）。 */
export function scoreRecord(record, { now = Date.now(), platform = 'qq' } = {}) {
  const imp = Number(record?.importance) || 0;
  const created = Date.parse(record?.createdAt ?? '') || now;
  const days = Math.max(0, (now - created) / DAY_MS);
  const recency = Math.exp(-days / 30);
  const recall = Math.min(1, (Number(record?.recallCount) || 0) / 20);
  let score = imp * 0.5 + recency * 30 + recall * 5;
  if (record?.isOwner || (record?.tags || []).includes('owner')) score *= 1.3;
  if (String(record?.platform || '') === platform) score *= 1.15;
  if (record?.pinned) score += 100;
  if (record?.anchor) score += 60;
  return score;
}

function textOf(record) {
  const text = String(record?.text ?? '').replace(/\s+/g, ' ').trim();
  const reply = String(record?.botReply ?? '').replace(/\s+/g, ' ').trim();
  let line = text;
  if (reply) {
    const short = reply.length > 40 ? `${reply.slice(0, 40)}…` : reply;
    line += ` → 她回：${short}`;
  }
  return line;
}

function dayKey(now) {
  const d = new Date(now);
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

/** 确定性伪随机（同一天同一句话结果稳定，便于复现）。 */
function pickIndex(seedText, length) {
  let h = 2166136261;
  for (const ch of String(seedText)) {
    h ^= ch.codePointAt(0);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h) % Math.max(1, length);
}

/**
 * 选层主函数。
 * @param {Array} records memory-card 的记录
 * @param {{query?:string, platform?:'qq'|'pet', now?:number, budgets?:object, options?:object}} opts
 * @returns {{layers:object, stats:object}}
 */
export function selectLayers(records, opts = {}) {
  const now = Number(opts.now) || Date.now();
  const platform = opts.platform === 'pet' ? 'pet' : 'qq';
  const budgets = { ...DEFAULT_LAYER_BUDGETS[platform], ...(opts.budgets || {}) };
  const options = { ...DEFAULT_LAYER_OPTIONS, ...(opts.options || {}) };
  const query = String(opts.query ?? '');
  const qTokens = tokenize(query);
  const qTags = (opts.queryTags || []).map(String);

  const pool = (Array.isArray(records) ? records : []).filter((r) => r && (r.text || r.title));
  const used = new Set();
  const usedText = new Set();
  const layers = { anchor: [], core: [], recent: [], topic: [], random: [], faded: [], readlist: [] };
  const tierOf = (record) => {
    if (record?.tier === 'high' || record?.tier === 'mid' || record?.tier === 'low') return record.tier;
    const imp = Number(record?.importance) || 0;
    const hi = Number(options.tierHighMin) || 55;
    const mid = Number(options.tierMidMin) || 30;
    return imp >= hi ? 'high' : (imp >= mid ? 'mid' : 'low');
  };

  const fits = (list, line, cap) => list.reduce((n, x) => n + x.length + 1, 0) + line.length + 1 <= cap;

  const pushLine = (key, record, cap) => {
    if (used.has(record.id)) return false;
    const line = textOf(record);
    if (!line) return false;
    const textKey = String(record.text ?? '').replace(/\s+/g, '').slice(0, 40);
    if (textKey && usedText.has(textKey)) return false;
    if (!fits(layers[key], line, cap)) return false;
    used.add(record.id);
    if (textKey) usedText.add(textKey);
    layers[key].push(line);
    return true;
  };

  const usable = pool.filter((r) => tierOf(r) !== 'low' && !r.supersededBy);
  const normal = usable.filter((r) => r.clarity !== 'faded' && r.clarity !== 'forgotten' && tierOf(r) === 'high');

  // L0 锚点：pinned / anchor / firstMet
  const anchors = normal
    .filter((r) => r.pinned || r.anchor || r.firstMet || r.isInitial === true)
    .sort((a, b) => scoreRecord(b, { now, platform }) - scoreRecord(a, { now, platform }));
  for (const r of anchors) if (pushLine('anchor', r, budgets.anchor)) { /* keep going until budget */ }

  // L1 核心：owner 且重要度够；先挑"冷却期外"的，再按重要度补
  const coreCands = normal
    .filter((r) => !used.has(r.id) && ((r.tags || []).includes('owner') || r.isOwner) && (Number(r.importance) || 0) >= options.coreImportance)
    .sort((a, b) => {
      const aStale = (now - (Date.parse(a.lastSeenAt ?? '') || 0)) > options.coreCooldownDays * DAY_MS ? 1 : 0;
      const bStale = (now - (Date.parse(b.lastSeenAt ?? '') || 0)) > options.coreCooldownDays * DAY_MS ? 1 : 0;
      if (aStale !== bStale) return bStale - aStale;
      return (Number(b.importance) || 0) - (Number(a.importance) || 0);
    });
  for (const r of coreCands) pushLine('core', r, budgets.core);

  // L2 最近：最近 N 天，时间降序
  const recentCands = normal
    .filter((r) => !used.has(r.id) && (now - (Date.parse(r.createdAt ?? '') || 0)) <= options.recentDays * DAY_MS)
    .sort((a, b) => (Date.parse(b.createdAt ?? '') || 0) - (Date.parse(a.createdAt ?? '') || 0));
  for (const r of recentCands) pushLine('recent', r, budgets.recent);

  // L2.5 选读列表：mid 档只给标题（说清是什么事的标题），要详情让模型 memory_search。
  const midCands = usable
    .filter((r) => tierOf(r) === 'mid' && !used.has(r.id))
    .sort((a, b) => (Date.parse(b.createdAt ?? '') || 0) - (Date.parse(a.createdAt ?? '') || 0));
  for (const r of midCands) {
    if (!fits(layers.readlist, `- [${r.id}] ${r.title || r.text || ''}（${String(r.createdAt || '').slice(0, 10)}）`, budgets.readlist)) break;
    const title = String(r.title || r.text || '').replace(/\s+/g, ' ').trim().slice(0, 60);
    if (!title) continue;
    const line = `- [${r.id}] ${title}（${String(r.createdAt || '').slice(0, 10)}）`;
    used.add(r.id);
    layers.readlist.push(line);
  }

  // L3 主题：和当前这句话相关
  if (qTokens.length) {
    const scored = normal
      .filter((r) => !used.has(r.id))
      .map((r) => ({ r, s: topicScore(r, qTokens, qTags) }))
      .filter((x) => x.s >= options.topicMinScore)
      .sort((a, b) => b.s - a.s)
      .slice(0, options.topicMax);
    for (const { r } of scored) pushLine('topic', r, budgets.topic);
  }

  // L4 偶发：中等重要、很久没被提起；概率触发，最多 1 条
  if (Math.abs(pickIndex(dayKey(now) + query, 100)) / 100 < options.randomProb) {
    const randCands = normal
      .filter((r) => !used.has(r.id))
      .filter((r) => {
        const imp = Number(r.importance) || 0;
        if (imp < options.randomMinImportance || imp > options.randomMaxImportance) return false;
        const last = Date.parse(r.lastSeenAt ?? r.createdAt ?? '') || 0;
        return now - last > 7 * DAY_MS;
      })
      .sort((a, b) => scoreRecord(b, { now, platform }) - scoreRecord(a, { now, platform }));
    if (randCands.length) {
      const pick = randCands[pickIndex(query + dayKey(now) + 'r', Math.min(5, randCands.length))];
      if (pick) pushLine('random', pick, budgets.random);
    }
  }

  // L5 模糊：faded 且主题分够高，最多 1 条
  if (options.faded !== false && qTokens.length) {
    const fadedCands = pool
      .filter((r) => r.clarity === 'faded' && !used.has(r.id))
      .map((r) => ({ r, s: topicScore(r, qTokens, qTags) }))
      .filter((x) => x.s >= options.fadedMinScore)
      .sort((a, b) => b.s - a.s)
      .slice(0, options.fadedMax);
    for (const { r } of fadedCands) pushLine('faded', r, budgets.faded);
  }

  // 总预算兜底：层内各自不超，但相加可能超 total；从"最不值钱的层"开始往回削。
  const order = ['readlist', 'faded', 'random', 'topic', 'recent', 'core', 'anchor'];
  const countChars = () => Object.values(layers).reduce((n, list) => n + list.join('\n').length, 0);
  for (const key of order) {
    while (countChars() > budgets.total && layers[key].length) {
      layers[key].pop();
    }
  }

  const stats = {};
  let total = 0;
  for (const [key, list] of Object.entries(layers)) {
    const chars = list.join('\n').length;
    stats[key] = { count: list.length, chars };
    total += chars;
  }
  stats.total = total;
  stats.budget = budgets.total;
  return { layers, stats };
}

const LAYER_TITLES = [
  ['anchor', '【记忆 · 锚点】'],
  ['core', '【记忆 · 核心】'],
  ['recent', '【记忆 · 最近】'],
  ['topic', '【记忆 · 相关】'],
  ['random', '【记忆 · 想起】'],
  ['faded', '【记忆 · 模糊】'],
  ['readlist', '【记忆 · 选读】'],
];

/** 渲染成注入块。 */
export function renderLayers(layers, { budget = 1400 } = {}) {
  const parts = ['（以下是你记得的事；是背景资料，不要复述分类标题。）'];
  for (const [key, title] of LAYER_TITLES) {
    const list = Array.isArray(layers?.[key]) ? layers[key] : [];
    if (!list.length) continue;
    parts.push(title);
    parts.push(list.join('\n'));
  }
  let text = parts.join('\n');
  if (budget > 0 && text.length > budget) text = `${text.slice(0, Math.max(0, budget - 1))}…`;
  return text;
}


