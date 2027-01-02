/**
 * 保守回复模式（conservative，由 original 改造）——独立实现。
 *
 * 唤醒只认规则：@ / 叫名字 / 拍一拍 / 引用回复 / 主人说话 / 15% 概率 / 历史漏消息。
 * 没有关键词、提问、模型 triggers、active、sleepUntil；没有 qq_set_wake_config。
 * 自己的设置：advanced.socialV2.conservative.*
 * 自己的状态：qq:conservative:<key>
 */
import crypto from 'node:crypto';
import { normalizeLocalFilter, evaluateLocalFilter } from '../wake-filter.js';
import { normalizeQqFishGuard, assessFishDensity, DEFAULT_QQ_FISH_GUARD } from '../fish-guard.js';
import { isSpamCommandText } from '../command-spam.js';
import { evaluateWakeBudget } from '../token-guard.js';

const PREFIX = 'qq:conservative:';
const LEGACY_PREFIX = 'qq:adv:';

const CONS_HARD_DIRECT = new Set(['atMention', 'nameMention', 'poke', 'private', 'owner']);

export const CONSERVATIVE_DEFAULTS = Object.freeze({
  atMention: true,
  nameMention: true,
  poke: true,
  replyToSelf: true,
  keywords: [],
  ownerWake: true,
  probability: 0.15,
  tokenGuardEnabled: true,
  maxWakesPerDay: 200,
  privateMaxWakesPerDay: 240,
  minWakeGapMs: 5000,
  directBypassGap: true,
  directBypassDay: true,
  maxWakePerMinute: 5,
  maxWakePerHour: 30,
  maxDailyCostCNY: 45,
  perGroupEnabled: false,
  perGroupDailyCostCNY: 0,
  maxOutboundPerTurn: 0,
  noActionLimit: 3,
  closureEnabled: true,
  closurePromptInWake: true,
  closureRequireNoOpenQuestion: true,
  closureMaxSummaryChars: 160,
  closureMaxNextOpeningChars: 120,
  closureCooldownMs: 1200000,
  localFilterEnabled: false,
  localFilterDryRun: true,
  localFilterJunk: true,
  localFilterRecentReplyMs: 0,
  localFilterRateWindowMs: 0,
  localFilterRateMax: 0,
  fishGuard: Object.freeze({ ...DEFAULT_QQ_FISH_GUARD, enabled: true }),
  ignoreSpamCommands: true,
  historyWake: true,
});

// ── 状态（qq:conservative:<key>） ─────────────────────────────────────

export function emptyConservativeState() {
  return {
    wakeTimes: [],
    budgetTimes: [],
    lastWakeAt: 0,
    lastReplyAt: 0,
    closure: null,
    lastReason: '',
    noActionCount: 0,
  };
}

export function conservativeState(core, key) {
  const raw = core.state.kvGet(`${PREFIX}${key}`, null) ?? core.state.kvGet(`${LEGACY_PREFIX}${key}`, null) ?? {};
  return {
    wakeTimes: Array.isArray(raw.wakeTimes) ? raw.wakeTimes : [],
    budgetTimes: Array.isArray(raw.budgetTimes) ? raw.budgetTimes : [],
    lastWakeAt: Number(raw.lastWakeAt) || 0,
    lastReplyAt: Number(raw.lastReplyAt) || 0,
    closure: raw.closure ?? null,
    lastReason: raw.lastReason ?? '',
    noActionCount: Number(raw.noActionCount) || 0,
  };
}

export function conservativeSaveState(core, key, state) {
  core.state.kvSet(`${PREFIX}${key}`, state);
  return state;
}

export function conservativeMarkWake(core, key, reason, at = Date.now()) {
  const s = conservativeState(core, key);
  s.wakeTimes = [...s.wakeTimes.slice(-999), at];
  s.budgetTimes = [...s.budgetTimes.slice(-999), at];
  s.lastWakeAt = at;
  s.lastReason = String(reason ?? '');
  return conservativeSaveState(core, key, s);
}

export function conservativeRecordReply(core, key, at = Date.now()) {
  const s = conservativeState(core, key);
  s.lastReplyAt = at;
  return conservativeSaveState(core, key, s);
}

export function conservativeRecordClosure(core, key, { summary = '', nextOpening = '', at = Date.now() } = {}) {
  const c = core.config?.advanced?.socialV2?.conservative ?? {};
  const s = conservativeState(core, key);
  const cooldownMs = Math.max(0, Number(c.closureCooldownMs ?? 1200000));
  const maxSummary = Math.max(20, Number(c.closureMaxSummaryChars) || 160);
  const maxNext = Math.max(10, Number(c.closureMaxNextOpeningChars) || 120);
  s.closure = {
    at,
    cooldownUntil: c.closureEnabled === false ? 0 : at + cooldownMs,
    summary: String(summary ?? '').slice(0, maxSummary),
    nextOpening: String(nextOpening ?? '').slice(0, maxNext),
  };
  return conservativeSaveState(core, key, s);
}

export function conservativeBuildWakeAddon(core, key) {
  const c = core.config?.advanced?.socialV2?.conservative ?? {};
  const s = conservativeState(core, key);
  const lines = [];
  if (c.closureEnabled !== false && c.closurePromptInWake !== false && (s.closure?.summary || s.closure?.nextOpening)) {
    lines.push(`【上次收尾】${s.closure.summary || ''}${s.closure.nextOpening ? `\n【下次接法】${s.closure.nextOpening}` : ''}`);
  }
  return lines.join('\n');
}

// ── 闸门 ──────────────────────────────────────────────────────────────

function conservativeDirectInfo(core, key, payload) {
  if (String(key).startsWith('private:')) return { reason: 'private', direct: true };
  const c = core.config?.advanced?.socialV2?.conservative ?? {};
  if (payload?.atSelf && c.atMention !== false) return { reason: 'atMention', direct: true };
  if (payload?.pokeSelf && c.poke !== false) return { reason: 'poke', direct: true };
  if (payload?.nameMention && c.nameMention !== false) return { reason: 'nameMention', direct: true };
  if (payload?.replyToSelf && c.replyToSelf !== false) return { reason: 'replyToSelf', direct: true };
  // 直呼关键词：和自由回复模式同一套匹配规则（独立实现，读 conservative.keywords）。
  const text = String(payload?.text ?? '');
  const keywords = Array.isArray(c.keywords) ? c.keywords : [];
  for (const kw of keywords) {
    const s = String(kw ?? '').trim();
    if (!s) continue;
    if (/^[a-z0-9]+$/i.test(s) && s.length <= 4) {
      if (new RegExp(`\\b${s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(text)) return { reason: `keyword:${s}`, direct: true };
    } else if (text.toLowerCase().includes(s.toLowerCase())) return { reason: `keyword:${s}`, direct: true };
  }
  return { reason: '', direct: false };
}

function conservativeGroupMessageHistory(core, key) {
  const owner = String(core.config?.qq?.ownerQQ ?? '');
  const rows = core.state.listInboxByKey(key, 120).slice().reverse();
  return rows.map((row) => {
    let p = {};
    try { p = JSON.parse(row.payload || '{}'); } catch {}
    const uid = String(p?.raw?.user_id ?? p?.userId ?? '');
    return {
      sender: String(p.senderName || uid || ''),
      userId: uid,
      isSelf: false,
      isOwner: Boolean(owner && uid === owner),
      time: Number(p.receivedAt ?? row.created_at ?? 0),
      kind: 'message',
      text: String(p.text ?? ''),
    };
  });
}

/**
 * 保守回复模式闸门：只认规则（@ / 名字 / 拍 / 引用 / 主人 / 概率 / 历史）。
 * @returns {{wake:boolean, reason:string, direct?:boolean, blockedBy?:string, retryAfterMs?:number, error?:string}}
 */
export function evaluateWakeGate(core, key, row, payload, { now = Date.now() } = {}) {
  const sv = core.config?.advanced?.socialV2 ?? {};
  const c = sv.conservative ?? {};
  if (sv.enabled === false) return { wake: true, reason: 'legacy' };
  if (payload?.history === true && c.historyWake !== false) return { wake: true, reason: 'history' };
  const s = conservativeState(core, key);
  const info = conservativeDirectInfo(core, key, payload);
  let reason = info.reason;
  let direct = info.direct;

  const ownerQQ = String(core.config?.qq?.ownerQQ ?? '');
  const senderId = String(payload?.raw?.user_id ?? payload?.userId ?? '');
  const isOwner = Boolean(ownerQQ && senderId === ownerQQ);

  // 主人说话就叫醒（固定规则，可用 ownerWake 关掉）
  if (!reason && c.ownerWake !== false && isOwner) {
    reason = 'owner';
    direct = true;
  }
  // 15% 概率随机搭话（用消息自身做种子：同一条消息重试时结果稳定）
  if (!reason) {
    const prob = Number(c.probability) || 0;
    if (prob > 0) {
      const seed = `${key}|${row?.id ?? payload?.raw?.message_id ?? ''}|${String(payload?.text ?? '')}`;
      const draw = crypto.createHash('sha1').update(seed).digest().readUInt32BE(0) / 0x100000000;
      if (draw < prob) reason = 'probability';
    }
  }
  if (!reason) return { wake: false, reason: 'diving', retryable: false, error: '未触发唤醒（潜水）；这条消息不再重试' };

  direct = Boolean(direct || CONS_HARD_DIRECT.has(String(reason).split(':')[0]));

  if (key.startsWith('group:') && !isOwner && !direct && c.ignoreSpamCommands !== false && isSpamCommandText(payload?.text)) {
    return { wake: false, reason: 'spamCommand', retryable: false, retryAfterMs: 0, error: '忽略 # 刷屏指令' };
  }
  if (s.closure?.cooldownUntil && now < s.closure.cooldownUntil && !direct) {
    return { wake: false, reason: 'closureCooldown', retryable: true, retryAfterMs: s.closure.cooldownUntil - now, error: '对话收尾冷却中' };
  }
  if (c.localFilterEnabled === true) {
    const filter = evaluateLocalFilter({
      reason, text: payload?.text ?? '', direct, isPrivate: key.startsWith('private:'),
      recentReplyAt: s.lastReplyAt, wakeTimes: s.wakeTimes, now,
      filter: normalizeLocalFilter(c),
    });
    if (filter.blocked && !filter.dryRun) return { wake: false, reason: `filter:${filter.reason}`, retryable: filter.reason !== 'junk', retryAfterMs: 60000, error: filter.label };
  }
  if (c.fishGuard?.enabled && key.startsWith('group:')) {
    const guard = normalizeQqFishGuard(c.fishGuard);
    const assessment = assessFishDensity(conservativeGroupMessageHistory(core, key), { now, guard, groupId: key.slice('group:'.length) });
    if (assessment.blocked && !(guard.bypassDirectAddress && direct)) {
      return { wake: false, reason: 'fishGuard', retryable: true, blockedBy: 'fishGuard', retryAfterMs: guard.cooldownMs || 600000, error: assessment.reason || '鱼群保护' };
    }
  }

  // tokenGuard 预算（次数 / 最小间隔 / 每日费用）
  const guard = {
    enabled: c.tokenGuardEnabled !== false,
    maxWakesPerDay: c.maxWakesPerDay,
    privateMaxWakesPerDay: c.privateMaxWakesPerDay,
    minWakeGapMs: c.minWakeGapMs,
    directBypassGap: c.directBypassGap !== false,
    directBypassDay: c.directBypassDay !== false,
    maxDailyCostCNY: c.maxDailyCostCNY,
    maxOutboundPerTurn: c.maxOutboundPerTurn,
  };
  const cost = Number(core.budget?.usage?.('qq')?.cost) || 0;
  const budget = evaluateWakeBudget({
    key, wakeTimes: s.wakeTimes, budgetTimes: s.budgetTimes, reason, now, guard, direct, cost,
  });
  if (budget.blocked) return { wake: false, reason: `tokenGuard:${budget.reason}`, retryable: true, blockedBy: 'tokenGuard', retryAfterMs: budget.retryAfterMs || 60000, error: budget.error };
  if (core.config?.budget?.enabled !== false && c.perGroupEnabled === true && Number(c.perGroupDailyCostCNY) > 0) {
    const d = new Date(now);
    const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const used = core.state.kvGet(`qq:usage:${day}:${key}`, { cost: 0 });
    if (Number(used?.cost || 0) >= Number(c.perGroupDailyCostCNY)) {
      return { wake: false, reason: 'tokenGuard:groupCost', retryable: true, blockedBy: 'tokenGuard', retryAfterMs: 600000, error: 'Token 防爆破：本会话今日花费已达到上限' };
    }
  }
  // 私聊直通：不占 / 不受每分钟、每小时 wake 次数上限。
  if (!key.startsWith('private:')) {
    const minuteCount = s.wakeTimes.filter((t) => now - Number(t) < 60000).length;
    if (Number(c.maxWakePerMinute) > 0 && minuteCount >= Number(c.maxWakePerMinute)) {
      return { wake: false, reason: 'wakeRateMinute', retryable: true, retryAfterMs: 60000, error: '每分钟最多唤醒次数已到' };
    }
    const hourCount = s.wakeTimes.filter((t) => now - Number(t) < 3600000).length;
    if (Number(c.maxWakePerHour) > 0 && hourCount >= Number(c.maxWakePerHour)) {
      return { wake: false, reason: 'wakeRateHour', retryable: true, retryAfterMs: 600000, error: '每小时最多唤醒次数已到' };
    }
  }
  return { wake: true, reason, direct, conversationMode: 'conservative' };
}

// ── 提示词段（保守回复模式专属一份） ─────────────────────────────────

const CONS_QUIET = '【安静收尾】不想接话/不感兴趣就调用 qq_mark_read 结束本轮；结束这段对话用 qq_close_conversation；不要在 final 写「（潜水）」之类内心戏，也不要用零宽空格/空白占位——final 的纯文本会被兜底当作 QQ 消息发出。';
const CONS_PRIVATE = '【安静收尾】私聊每条消息都会叫醒你，不需要等待；不想发言就调用 qq_mark_read 结束本轮，结束这段对话用 qq_close_conversation；不要在 final 写「（潜水）」之类内心戏，也不要用零宽空格/空白占位——final 的纯文本会被兜底当作 QQ 消息发出。';

function probabilityPercentText(probability) {
  const pct = Math.round((Number(probability) || 0) * 1000) / 10;
  return Number.isInteger(pct) ? String(pct) : pct.toFixed(1);
}

function randomChatSection(probability) {
  return `【随机搭话】你是被 ${probabilityPercentText(probability)}% 概率随机叫醒的（没人 @ 你）。先看下面的群聊消息：
- 能自然接上、有话想说 → 就接一句，像群里的人一样自然；
- 插不上话 / 话题已经过去 / 别人聊的跟你没关系 → 不要硬接，直接调用 qq_mark_read 结束本轮；
- 想结束这段对话 → qq_close_conversation。`;
}

export function promptSections(core, conversationKey, { batch = false, mustReply = false, wakeReason = '' } = {}) {
  const isPrivate = String(conversationKey || '').startsWith('private:');
  if (isPrivate) return [CONS_PRIVATE];
  const out = [CONS_QUIET];
  if (mustReply) out.push('【群聊消息】有人叫你 / 在对你说话：请回复消息。');
  if (wakeReason === 'probability') {
    const c = core?.config?.advanced?.socialV2?.conservative ?? {};
    out.push(randomChatSection(c.probability));
  }
  return out;
}

export default {
  id: 'conservative',
  label: '保守回复模式',
  statePrefix: PREFIX,
  defaults: CONSERVATIVE_DEFAULTS,
  state: conservativeState,
  saveState: conservativeSaveState,
  markWake: conservativeMarkWake,
  recordReply: conservativeRecordReply,
  recordClosure: conservativeRecordClosure,
  buildWakeAddon: conservativeBuildWakeAddon,
  evaluateWakeGate,
  promptSections,
};
