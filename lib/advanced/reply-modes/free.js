/**
 * 自由回复模式（free，原 always）——独立实现。
 *
 * - 每条普通群消息都进「判断轮」（瘦身 prompt，模型只回 reply / skip）
 * - 直呼（@/名字/拍/引用/关键词）直接完整 prompt
 * - 自己的设置：advanced.socialV2.free.*
 * - 自己的状态：qq:free:<key>
 * - 共用的小工具（硬直呼集合、哈希概率等）本文件自带一份，不跨模式 import
 */
import crypto from 'node:crypto';
import { normalizeLocalFilter, evaluateLocalFilter } from '../wake-filter.js';
import { normalizeQqFishGuard, assessFishDensity, DEFAULT_QQ_FISH_GUARD } from '../fish-guard.js';
import { isSpamCommandText } from '../command-spam.js';

const PREFIX = 'qq:free:';
const LEGACY_PREFIX = 'qq:adv:';

const FREE_HARD_DIRECT = new Set(['atMention', 'nameMention', 'poke', 'private']);

export const FREE_DEFAULTS = Object.freeze({
  atMention: true,
  nameMention: true,
  poke: true,
  replyToSelf: true,
  keywords: [],
  judgeWindowMs: 600000,
  judgeMaxPerWindow: 10,
  replyCooldownMs: 30000,
  dailyCostCNY: 45,
  maxOutboundPerTurn: 0,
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
  fishGuard: Object.freeze({ ...DEFAULT_QQ_FISH_GUARD, enabled: false }),
  ignoreSpamCommands: true,
  historyWake: true,
});

// ── 状态（qq:free:<key>） ─────────────────────────────────────────────

export function emptyFreeState() {
  return {
    wakeTimes: [],
    lastWakeAt: 0,
    lastReplyAt: 0,
    judgeTimes: [],
    replyCooldownUntil: 0,
    closure: null,
    lastReason: '',
  };
}

export function freeState(core, key) {
  const raw = core.state.kvGet(`${PREFIX}${key}`, null) ?? core.state.kvGet(`${LEGACY_PREFIX}${key}`, null) ?? {};
  return {
    wakeTimes: Array.isArray(raw.wakeTimes) ? raw.wakeTimes : [],
    lastWakeAt: Number(raw.lastWakeAt) || 0,
    lastReplyAt: Number(raw.lastReplyAt) || 0,
    judgeTimes: Array.isArray(raw.judgeTimes) ? raw.judgeTimes : [],
    replyCooldownUntil: Number(raw.replyCooldownUntil) || 0,
    closure: raw.closure ?? null,
    lastReason: raw.lastReason ?? '',
  };
}

export function freeSaveState(core, key, state) {
  core.state.kvSet(`${PREFIX}${key}`, state);
  return state;
}

export function freeMarkWake(core, key, reason, at = Date.now()) {
  const s = freeState(core, key);
  s.wakeTimes = [...s.wakeTimes.slice(-999), at];
  s.lastWakeAt = at;
  s.lastReason = String(reason ?? '');
  return freeSaveState(core, key, s);
}

export function freeRecordReply(core, key, at = Date.now()) {
  const s = freeState(core, key);
  s.lastReplyAt = at;
  return freeSaveState(core, key, s);
}

export function freeRecordClosure(core, key, { summary = '', nextOpening = '', at = Date.now() } = {}) {
  const f = core.config?.advanced?.socialV2?.free ?? {};
  const s = freeState(core, key);
  const cooldownMs = Math.max(0, Number(f.closureCooldownMs ?? 1200000));
  const maxSummary = Math.max(20, Number(f.closureMaxSummaryChars) || 160);
  const maxNext = Math.max(10, Number(f.closureMaxNextOpeningChars) || 120);
  s.closure = {
    at,
    cooldownUntil: f.closureEnabled === false ? 0 : at + cooldownMs,
    summary: String(summary ?? '').slice(0, maxSummary),
    nextOpening: String(nextOpening ?? '').slice(0, maxNext),
  };
  return freeSaveState(core, key, s);
}

export function freeBuildWakeAddon(core, key) {
  const f = core.config?.advanced?.socialV2?.free ?? {};
  const s = freeState(core, key);
  const lines = [];
  if (f.closureEnabled !== false && f.closurePromptInWake !== false && (s.closure?.summary || s.closure?.nextOpening)) {
    lines.push(`【上次收尾】${s.closure.summary || ''}${s.closure.nextOpening ? `\n【下次接法】${s.closure.nextOpening}` : ''}`);
  }
  return lines.join('\n');
}

// ── 判断轮限流 ────────────────────────────────────────────────────────

/** 滑动窗口内已用掉多少普通判断轮；窗口 / 次数都读 free.judge* 设置。 */
export function freeJudgeRateInfo(core, key, now = Date.now()) {
  const f = core.config?.advanced?.socialV2?.free ?? {};
  const windowMs = Math.max(0, Number(f.judgeWindowMs ?? 600000) || 0);
  const limit = Math.max(0, Number(f.judgeMaxPerWindow ?? 10) || 0);
  const s = freeState(core, key);
  const times = (Array.isArray(s.judgeTimes) ? s.judgeTimes : [])
    .map(Number)
    .filter((t) => Number.isFinite(t) && t > 0 && windowMs > 0 && now - t < windowMs)
    .sort((a, b) => a - b);
  const used = times.length;
  const blocked = limit > 0 && used >= limit;
  const retryAfterMs = blocked ? Math.max(1000, windowMs - (now - times[0])) : 0;
  return { used, limit, windowMs, blocked, retryAfterMs, times };
}

/** 记一次普通判断轮（滑动窗口）。 */
export function freeRecordJudgeRound(core, key, at = Date.now()) {
  const f = core.config?.advanced?.socialV2?.free ?? {};
  const windowMs = Math.max(0, Number(f.judgeWindowMs ?? 600000) || 0);
  const limit = Math.max(0, Number(f.judgeMaxPerWindow ?? 10) || 0);
  const s = freeState(core, key);
  const times = (Array.isArray(s.judgeTimes) ? s.judgeTimes : [])
    .map(Number)
    .filter((t) => Number.isFinite(t) && t > 0 && windowMs > 0 && at - t < windowMs);
  times.push(at);
  s.judgeTimes = times.slice(-(limit + 5));
  freeSaveState(core, key, s);
  return s.judgeTimes.length;
}

// ── 闸门 ──────────────────────────────────────────────────────────────

function freeDirectInfo(core, key, payload) {
  if (String(key).startsWith('private:')) return { reason: 'private', direct: true };
  const f = core.config?.advanced?.socialV2?.free ?? {};
  if (payload?.atSelf && f.atMention !== false) return { reason: 'atMention', direct: true };
  if (payload?.pokeSelf && f.poke !== false) return { reason: 'poke', direct: true };
  if (payload?.nameMention && f.nameMention !== false) return { reason: 'nameMention', direct: true };
  if (payload?.replyToSelf && f.replyToSelf !== false) return { reason: 'replyToSelf', direct: true };
  const text = String(payload?.text ?? '');
  const keywords = Array.isArray(f.keywords) ? f.keywords : [];
  for (const kw of keywords) {
    const s = String(kw ?? '').trim();
    if (!s) continue;
    if (/^[a-z0-9]+$/i.test(s) && s.length <= 4) {
      if (new RegExp(`\\b${s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(text)) return { reason: `keyword:${s}`, direct: true };
    } else if (text.toLowerCase().includes(s.toLowerCase())) return { reason: `keyword:${s}`, direct: true };
  }
  return { reason: '', direct: false };
}

function freeGroupMessageHistory(core, key) {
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
 * 自由回复模式闸门：直呼 → 完整 prompt；非直呼 → 判断轮。
 * @returns {{wake:boolean, reason:string, direct?:boolean, blockedBy?:string, retryAfterMs?:number, error?:string}}
 */
export function evaluateWakeGate(core, key, row, payload, { now = Date.now() } = {}) {
  const sv = core.config?.advanced?.socialV2 ?? {};
  const f = sv.free ?? {};
  if (sv.enabled === false) return { wake: true, reason: 'legacy' };
  if (payload?.history === true && f.historyWake !== false) return { wake: true, reason: 'history' };
  const s = freeState(core, key);
  const info = freeDirectInfo(core, key, payload);
  const reason = info.reason || 'judge';
  const direct = Boolean(info.direct || FREE_HARD_DIRECT.has(String(reason).split(':')[0]));
  const ownerQQ = String(core.config?.qq?.ownerQQ ?? '');
  const senderId = String(payload?.raw?.user_id ?? payload?.userId ?? '');
  const isOwner = Boolean(ownerQQ && senderId === ownerQQ);
  if (key.startsWith('group:') && !isOwner && !direct && f.ignoreSpamCommands !== false && isSpamCommandText(payload?.text)) {
    return { wake: false, reason: 'spamCommand', retryable: false, retryAfterMs: 0, error: '忽略 # 刷屏指令' };
  }
  if (s.closure?.cooldownUntil && now < s.closure.cooldownUntil && !direct) {
    return { wake: false, reason: 'closureCooldown', retryable: true, retryAfterMs: s.closure.cooldownUntil - now, error: '对话收尾冷却中' };
  }
  // 判断 reply（要接话）后 replyCooldownMs 内不再自动接话（直呼不受限）。
  if (!direct && reason === 'judge' && s.replyCooldownUntil && now < s.replyCooldownUntil) {
    return { wake: false, reason: 'replyCooldown', retryable: true, retryAfterMs: s.replyCooldownUntil - now, error: '刚刚接过话，稍后可再接' };
  }
  if (f.localFilterEnabled === true) {
    const filter = evaluateLocalFilter({
      reason, text: payload?.text ?? '', direct, isPrivate: key.startsWith('private:'),
      recentReplyAt: s.lastReplyAt, wakeTimes: s.wakeTimes, now,
      filter: normalizeLocalFilter(f),
    });
    if (filter.blocked && !filter.dryRun) return { wake: false, reason: `filter:${filter.reason}`, retryable: filter.reason !== 'junk', retryAfterMs: 60000, error: filter.label };
  }
  if (f.fishGuard?.enabled && key.startsWith('group:')) {
    const guard = normalizeQqFishGuard(f.fishGuard);
    const assessment = assessFishDensity(freeGroupMessageHistory(core, key), { now, guard, groupId: key.slice('group:'.length) });
    if (assessment.blocked && !(guard.bypassDirectAddress && direct)) {
      return { wake: false, reason: 'fishGuard', retryable: true, blockedBy: 'fishGuard', retryAfterMs: guard.cooldownMs || 600000, error: assessment.reason || '鱼群保护' };
    }
  }
  // 每日花费上限（0=不限）
  {
    const cap = Math.max(0, Number(f.dailyCostCNY ?? 45) || 0);
    const cost = Number(core.budget?.usage?.('qq')?.cost) || 0;
    if (cap > 0 && cost >= cap) {
      return { wake: false, reason: 'dailyCost', retryable: true, blockedBy: 'dailyCost', retryAfterMs: 600000, error: `今日 QQ 花费已达上限 ¥${cap}` };
    }
  }
  if (reason === 'judge' && !direct) {
    const rate = freeJudgeRateInfo(core, key, now);
    if (rate.blocked) {
      const mins = Math.max(1, Math.round(rate.windowMs / 60000));
      return { wake: false, reason: 'judgeRate', retryable: true, retryAfterMs: rate.retryAfterMs, error: `${mins} 分钟最多 ${rate.limit} 次普通消息判断，稍后再接` };
    }
  }
  return { wake: true, reason, direct, conversationMode: 'free' };
}

// ── 提示词段（自由回复模式专属一份） ─────────────────────────────────

const FREE_QUIET = '【安静收尾】不想接话/不感兴趣就调用 qq_mark_read 结束本轮；结束这段对话用 qq_close_conversation；不要在 final 写「（潜水）」之类内心戏，也不要用零宽空格/空白占位——final 的纯文本会被兜底当作 QQ 消息发出。';
const FREE_PRIVATE = '【安静收尾】私聊每条消息都会叫醒你，不需要等待；不想发言就调用 qq_mark_read 结束本轮，结束这段对话用 qq_close_conversation；不要在 final 写「（潜水）」之类内心戏，也不要用零宽空格/空白占位——final 的纯文本会被兜底当作 QQ 消息发出。';

export function promptSections(core, conversationKey, { batch = false, mustReply = false } = {}) {
  const isPrivate = String(conversationKey || '').startsWith('private:');
  if (isPrivate) return [FREE_PRIVATE];
  const out = [FREE_QUIET];
  if (batch || mustReply) {
    out.push(mustReply
      ? '【群聊消息】有人叫你 / 在对你说话：请回复消息。'
      : '【群聊消息】群里刚聊了几句（没人点名你）：判断是不是在对你说话：是就正常回；不是/不感兴趣就调用 qq_mark_read 结束本轮。');
  }
  return out;
}

/** 判断轮瘦身 prompt：只看这批消息 + 判断指令，模型只输出 reply 或 skip。 */
export function buildJudgePrompt(core, key, judgeCtx, text) {
  const f = core.config?.advanced?.socialV2?.free ?? {};
  const keywords = Array.isArray(f.keywords) ? f.keywords.slice(0, 8).join('、') : '';
  return [
    judgeCtx || '',
    text ? `【QQ 消息】\n${text}` : '',
    '【判断】群里刚来了新消息（没有人 @ 你）。你是在 QQ 群聊里，可以自己决定要不要接这些话。',
    '别人聊得热闹、话题你感兴趣、或者你有话想说时，也可以插一句；不关你的事/没话接就 skip。不用每条都接，也不用等被点名——偶尔插一句更像真人，硬凑反而怪。',
    keywords ? `（被提到这些词也算叫你：${keywords}）` : '',
    '只输出一个词：reply（我该接/想接这句话）或 skip（不关我的事、不想接）。不要输出别的内容。',
  ].filter(Boolean).join('\n\n');
}

/** 解析判断轮的模型输出：reply / skip / ''（无法判断时按 skip 处理）。 */
export function parseJudgeVerdict(text) {
  const s = String(text || '').trim().toLowerCase();
  if (!s) return '';
  if (/^[\s*_`"']*reply[\s*_`"'.!！。]*$/i.test(s)) return 'reply';
  if (/^[\s*_`"']*(skip|pass|不接)[\s*_`"'.!！。]*$/i.test(s)) return 'skip';
  const words = s.replace(/[^a-z]+/g, ' ').trim().split(/\s+/);
  if (words.includes('skip')) return 'skip';
  if (words.includes('reply')) return 'reply';
  return '';
}

export default {
  id: 'free',
  label: '自由回复模式',
  statePrefix: PREFIX,
  defaults: FREE_DEFAULTS,
  state: freeState,
  saveState: freeSaveState,
  markWake: freeMarkWake,
  recordReply: freeRecordReply,
  recordClosure: freeRecordClosure,
  buildWakeAddon: freeBuildWakeAddon,
  evaluateWakeGate,
  judgeRateInfo: freeJudgeRateInfo,
  recordJudgeRound: freeRecordJudgeRound,
  promptSections,
  buildJudgePrompt,
  parseJudgeVerdict,
};
