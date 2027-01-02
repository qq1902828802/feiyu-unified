/**
 * QQ 回复模式路由：自由回复模式（free）/ 保守回复模式（conservative）。
 *
 * - 全局默认：advanced.socialV2.conversation.mode
 * - 按群覆盖：advanced.socialV2.conversation.perGroup = { "<群号>": "free" | "conservative" }
 * - 两个模式是独立实现（./free.js、./conservative.js），这里只做路由。
 */
import freeMode from './free.js';
import conservativeMode from './conservative.js';
import silentMode from './silent.js';
import { normalizeQqFishGuard } from '../fish-guard.js';

export const REPLY_MODE_IDS = ['free', 'conservative', 'silent'];
export const REPLY_MODE_LABELS = { free: '自由回复模式', conservative: '保守回复模式', silent: '静默模式' };

/** 旧值兼容：always → free；original → conservative。 */
export function normalizeReplyMode(value) {
  const v = String(value ?? '').trim().toLowerCase();
  if (v === 'free' || v === 'always') return 'free';
  if (v === 'conservative' || v === 'original') return 'conservative';
  if (v === 'silent') return 'silent';
  return '';
}

/** 保守 / 静默回复模式不参与无聊机制（不触发，也不计入 15 分钟空闲判断）。 */
export function isBoredomExcludedMode(mode) {
  return mode === 'conservative' || mode === 'silent';
}

export function defaultReplyMode(core) {
  return normalizeReplyMode(core?.config?.advanced?.socialV2?.conversation?.mode) || 'conservative';
}

/** 这个会话（key）用哪个模式：群看 perGroup 覆盖，否则全局默认；私聊跟全局默认。 */
export function replyModeFor(core, key) {
  const k = String(key ?? '');
  if (k.startsWith('group:')) {
    const gid = k.slice('group:'.length);
    const perGroup = core?.config?.advanced?.socialV2?.conversation?.perGroup;
    const m = normalizeReplyMode(perGroup && typeof perGroup === 'object' ? perGroup[gid] : '');
    if (m) return m;
  }
  return defaultReplyMode(core);
}

export function modeModule(mode) {
  if (mode === 'free') return freeMode;
  if (mode === 'silent') return silentMode;
  return conservativeMode;
}

export function modeFor(core, key) {
  return modeModule(replyModeFor(core, key));
}

// ── 转发给对应模式模块 ──────────────────────────────────────────────

export function evaluateWakeGate(core, key, row, payload, opts) {
  return modeFor(core, key).evaluateWakeGate(core, key, row, payload, opts);
}

export function advState(core, key) {
  return modeFor(core, key).state(core, key);
}

export function saveAdvState(core, key, state) {
  return modeFor(core, key).saveState(core, key, state);
}

export function markWake(core, key, reason, at) {
  return modeFor(core, key).markWake(core, key, reason, at);
}

export function recordReply(core, key, at) {
  return modeFor(core, key).recordReply(core, key, at);
}

export function recordClosure(core, key, opts) {
  return modeFor(core, key).recordClosure(core, key, opts);
}

export function buildWakeAddon(core, key) {
  return modeFor(core, key).buildWakeAddon(core, key);
}

/** 判断轮只在自由回复模式有；直接调 free 的实现。 */
export function recordJudgeRound(core, key, at) {
  return freeMode.recordJudgeRound(core, key, at);
}

export function judgeRateInfo(core, key, now) {
  return freeMode.judgeRateInfo(core, key, now);
}

// ── 设置归一 / 迁移 ──────────────────────────────────────────────────

const FREE_NUM_KEYS = ['judgeWindowMs', 'judgeMaxPerWindow', 'replyCooldownMs', 'dailyCostCNY', 'maxOutboundPerTurn', 'closureMaxSummaryChars', 'closureMaxNextOpeningChars', 'closureCooldownMs', 'localFilterRecentReplyMs', 'localFilterRateWindowMs', 'localFilterRateMax'];
const CONS_NUM_KEYS = ['probability', 'maxWakesPerDay', 'privateMaxWakesPerDay', 'minWakeGapMs', 'maxWakePerMinute', 'maxWakePerHour', 'maxDailyCostCNY', 'perGroupDailyCostCNY', 'maxOutboundPerTurn', 'noActionLimit', 'closureMaxSummaryChars', 'closureMaxNextOpeningChars', 'closureCooldownMs', 'localFilterRecentReplyMs', 'localFilterRateWindowMs', 'localFilterRateMax'];
const FREE_BOOL_KEYS = ['atMention', 'nameMention', 'poke', 'replyToSelf', 'closureEnabled', 'closurePromptInWake', 'closureRequireNoOpenQuestion', 'localFilterEnabled', 'localFilterDryRun', 'localFilterJunk', 'ignoreSpamCommands', 'historyWake'];
const CONS_BOOL_KEYS = ['atMention', 'nameMention', 'poke', 'replyToSelf', 'ownerWake', 'tokenGuardEnabled', 'directBypassGap', 'directBypassDay', 'perGroupEnabled', 'closureEnabled', 'closurePromptInWake', 'closureRequireNoOpenQuestion', 'localFilterEnabled', 'localFilterDryRun', 'localFilterJunk', 'ignoreSpamCommands', 'historyWake'];

function boolOrDefault(v, dflt) {
  if (v === undefined || v === null) return dflt;
  return v !== false && v !== 'false' && v !== 0 && v !== '0';
}

function normalizeFreeSettings(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const out = { ...freeMode.defaults, ...src };
  for (const k of FREE_BOOL_KEYS) out[k] = boolOrDefault(src[k], freeMode.defaults[k]);
  for (const k of FREE_NUM_KEYS) out[k] = Math.max(0, Number(src[k] ?? freeMode.defaults[k]) || 0);
  out.probability = undefined; // 自由回复模式没有概率搭话
  delete out.probability;
  out.keywords = Array.isArray(src.keywords)
    ? [...new Set(src.keywords.map((x) => String(x ?? '').trim()).filter(Boolean))]
    : (typeof src.keywords === 'string' ? [...new Set(src.keywords.split(/[\s,，]+/).map((x) => x.trim()).filter(Boolean))] : []);
  out.fishGuard = normalizeQqFishGuard(src.fishGuard ?? { ...freeMode.defaults.fishGuard, enabled: false });
  return out;
}

function normalizeConservativeSettings(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const out = { ...conservativeMode.defaults, ...src };
  for (const k of CONS_BOOL_KEYS) out[k] = boolOrDefault(src[k], conservativeMode.defaults[k]);
  for (const k of CONS_NUM_KEYS) out[k] = Math.max(0, Number(src[k] ?? conservativeMode.defaults[k]) || 0);
  out.keywords = Array.isArray(src.keywords)
    ? [...new Set(src.keywords.map((x) => String(x ?? '').trim()).filter(Boolean))]
    : (typeof src.keywords === 'string' ? [...new Set(src.keywords.split(/[\s,，]+/).map((x) => x.trim()).filter(Boolean))] : []);
  out.fishGuard = normalizeQqFishGuard(src.fishGuard ?? { ...conservativeMode.defaults.fishGuard });
  return out;
}

function legacyToFree(sv, adv) {
  const w = sv.wake ?? {};
  const tg = sv.tokenGuard ?? {};
  const cl = sv.closure ?? {};
  const fg = adv.fishGuard ?? {};
  const hist = sv.history ?? {};
  return normalizeFreeSettings({
    atMention: w.recommendedAtMention !== false,
    nameMention: w.recommendedNameMention !== false,
    poke: w.recommendedPoke !== false,
    replyToSelf: true,
    keywords: Array.isArray(w.recommendedKeywords) ? w.recommendedKeywords : [],
    judgeWindowMs: 600000,
    judgeMaxPerWindow: 10,
    replyCooldownMs: 30000,
    dailyCostCNY: tg.maxDailyCostCNY ?? 45,
    maxOutboundPerTurn: tg.maxOutboundPerTurn ?? 0,
    closureEnabled: cl.enabled !== false,
    closurePromptInWake: cl.promptInWake !== false,
    closureRequireNoOpenQuestion: cl.requireNoOpenQuestion !== false,
    closureMaxSummaryChars: cl.maxSummaryChars ?? 160,
    closureMaxNextOpeningChars: cl.maxNextOpeningChars ?? 120,
    closureCooldownMs: cl.cooldownMs ?? 1200000,
    localFilterEnabled: w.localFilterEnabled === true,
    localFilterDryRun: w.localFilterDryRun !== false,
    localFilterJunk: w.localFilterJunk !== false,
    localFilterRecentReplyMs: w.localFilterRecentReplyMs ?? 0,
    localFilterRateWindowMs: w.localFilterRateWindowMs ?? 0,
    localFilterRateMax: w.localFilterRateMax ?? 0,
    fishGuard: { ...fg, enabled: fg.enabled === true },
    ignoreSpamCommands: sv.ignoreSpamCommands !== false,
    historyWake: hist.wake !== false,
  });
}

function legacyToConservative(sv, adv) {
  const w = sv.wake ?? {};
  const tg = sv.tokenGuard ?? {};
  const cl = sv.closure ?? {};
  const fg = adv.fishGuard ?? {};
  const hist = sv.history ?? {};
  return normalizeConservativeSettings({
    atMention: w.recommendedAtMention !== false,
    nameMention: w.recommendedNameMention !== false,
    poke: w.recommendedPoke !== false,
    replyToSelf: true,
    ownerWake: true,
    probability: 0.15,
    tokenGuardEnabled: tg.enabled !== false,
    maxWakesPerDay: 200,
    privateMaxWakesPerDay: tg.privateMaxWakesPerDay ?? 240,
    minWakeGapMs: 5000,
    directBypassGap: tg.directBypassGap !== false,
    directBypassDay: tg.directBypassDay !== false,
    maxWakePerMinute: w.maxWakePerMinute ?? 5,
    maxWakePerHour: 30,
    maxDailyCostCNY: tg.maxDailyCostCNY ?? 45,
    perGroupEnabled: tg.perGroupEnabled === true,
    perGroupDailyCostCNY: tg.perGroupDailyCostCNY ?? 0,
    maxOutboundPerTurn: tg.maxOutboundPerTurn ?? 0,
    noActionLimit: w.noActionLimit ?? 3,
    closureEnabled: cl.enabled !== false,
    closurePromptInWake: cl.promptInWake !== false,
    closureRequireNoOpenQuestion: cl.requireNoOpenQuestion !== false,
    closureMaxSummaryChars: cl.maxSummaryChars ?? 160,
    closureMaxNextOpeningChars: cl.maxNextOpeningChars ?? 120,
    closureCooldownMs: cl.cooldownMs ?? 1200000,
    localFilterEnabled: w.localFilterEnabled === true,
    localFilterDryRun: w.localFilterDryRun !== false,
    localFilterJunk: w.localFilterJunk !== false,
    localFilterRecentReplyMs: w.localFilterRecentReplyMs ?? 0,
    localFilterRateWindowMs: w.localFilterRateWindowMs ?? 0,
    localFilterRateMax: w.localFilterRateMax ?? 0,
    fishGuard: { ...fg, enabled: true },
    ignoreSpamCommands: sv.ignoreSpamCommands !== false,
    historyWake: hist.wake !== false,
  });
}

/**
 * normalizeConfig 里调用：把 conversation.mode / perGroup 归一，缺 free / conservative 时从旧设置迁移一份。
 * 幂等：已经有的新设置不再覆盖（只补缺失的键）。
 */
export function normalizeReplyModeSettings(adv) {
  if (!adv || typeof adv !== 'object') return;
  const sv = adv.socialV2 = (adv.socialV2 && typeof adv.socialV2 === 'object') ? adv.socialV2 : {};
  const conv = sv.conversation = (sv.conversation && typeof sv.conversation === 'object') ? sv.conversation : {};
  conv.mode = normalizeReplyMode(conv.mode) || 'conservative';
  // perGroup：群号 → free | conservative；其它值丢掉
  const pg = {};
  if (conv.perGroup && typeof conv.perGroup === 'object' && !Array.isArray(conv.perGroup)) {
    for (const [gid, v] of Object.entries(conv.perGroup)) {
      const m = normalizeReplyMode(v);
      if (m && /^\d+$/.test(String(gid).trim())) pg[String(gid).trim()] = m;
    }
  }
  conv.perGroup = pg;

  if (!sv.free || typeof sv.free !== 'object') sv.free = legacyToFree(sv, adv);
  else sv.free = normalizeFreeSettings(sv.free);
  const consHadKeywords = Boolean(sv.conservative && typeof sv.conservative === 'object' && Object.prototype.hasOwnProperty.call(sv.conservative, 'keywords'));
  if (!sv.conservative || typeof sv.conservative !== 'object') sv.conservative = legacyToConservative(sv, adv);
  else sv.conservative = normalizeConservativeSettings(sv.conservative);
  // 保守模式直呼关键词首次缺失时，从自由模式复制一份；之后两边各自独立维护（不共享数组/字段）。
  if (!consHadKeywords) sv.conservative.keywords = Array.isArray(sv.free.keywords) ? [...sv.free.keywords] : [];
}
