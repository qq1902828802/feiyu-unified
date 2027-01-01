import crypto from 'node:crypto';
import { normalizeLocalFilter, evaluateLocalFilter } from './wake-filter.js';
import { isHardDirectWakeReason } from './wake-policy.js';
import { normalizeQqFishGuard, assessFishDensity } from './fish-guard.js';
import { evaluateWakeBudget } from './token-guard.js';
import { isSpamCommandText } from './command-spam.js';

const KEY_PREFIX = 'qq:adv:';

function adv(core) { return core.config?.advanced ?? {}; }

/** 对话模式：original（原来的模式，去掉 wait）/ always（新消息都交给模型判断）。 */
export function conversationMode(core) {
  const m = String(adv(core).socialV2?.conversation?.mode ?? '').trim().toLowerCase();
  return m === 'always' ? 'always' : 'original';
}

// ── always 模式：普通消息判断轮限流（2026-12-31 用户定：10 分钟 10 次，点名不算）──
export const JUDGE_WINDOW_MS = 10 * 60 * 1000;
export const JUDGE_MAX_PER_WINDOW = 10;

/** 滑动窗口内已用掉多少普通判断轮；窗口过期的时间从 judgeTimes 最旧一条算。 */
export function judgeRateInfo(core, key, now = Date.now()) {
  const s = advState(core, key);
  const times = (Array.isArray(s.judgeTimes) ? s.judgeTimes : []).map(Number).filter((t) => Number.isFinite(t) && t > 0 && now - t < JUDGE_WINDOW_MS).sort((a, b) => a - b);
  const used = times.length;
  const blocked = used >= JUDGE_MAX_PER_WINDOW;
  const retryAfterMs = blocked ? Math.max(1000, JUDGE_WINDOW_MS - (now - times[0])) : 0;
  return { used, limit: JUDGE_MAX_PER_WINDOW, blocked, retryAfterMs, times };
}

/** 记一次普通判断轮（滑动 10 分钟窗口）。 */
export function recordJudgeRound(core, key, at = Date.now()) {
  const s = advState(core, key);
  const times = (Array.isArray(s.judgeTimes) ? s.judgeTimes : []).map(Number).filter((t) => Number.isFinite(t) && t > 0 && at - t < JUDGE_WINDOW_MS);
  times.push(at);
  s.judgeTimes = times.slice(-(JUDGE_MAX_PER_WINDOW + 5));
  saveAdvState(core, key, s);
  return s.judgeTimes.length;
}

/** 每日费用上限（元）：tokenGuard 停用时仍保留的“钱袋子”（0=不限）。 */
export function dailyCostCapCNY(core) {
  const g = adv(core).socialV2?.tokenGuard ?? {};
  const raw = g.maxDailyCostCNY;
  if (raw === undefined || raw === null || raw === '') return 45;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export function advState(core, key) {
  const raw = core.state.kvGet(`${KEY_PREFIX}${key}`, null) ?? {};
  return {
    mode: typeof raw.mode === 'string' ? raw.mode : '',
    wakeTimes: Array.isArray(raw.wakeTimes) ? raw.wakeTimes : [],
    budgetTimes: Array.isArray(raw.budgetTimes) ? raw.budgetTimes : [],
    lastWakeAt: Number(raw.lastWakeAt) || 0,
    lastReplyAt: Number(raw.lastReplyAt) || 0,
    sleepUntil: Number(raw.sleepUntil) || 0,
    activeUntil: Number(raw.activeUntil) || 0,
    judgeTimes: Array.isArray(raw.judgeTimes) ? raw.judgeTimes : [],
    replyCooldownUntil: Number(raw.replyCooldownUntil) || 0,
    closure: raw.closure ?? null,
    lastReason: raw.lastReason ?? '',
    triggers: raw.triggers && typeof raw.triggers === 'object' ? raw.triggers : undefined,
  };
}

export function saveAdvState(core, key, state) {
  core.state.kvSet(`${KEY_PREFIX}${key}`, state);
  return state;
}

export function markWake(core, key, reason, at = Date.now()) {
  const s = advState(core, key);
  s.wakeTimes = [...s.wakeTimes.slice(-999), at];
  s.budgetTimes = [...s.budgetTimes.slice(-999), at];
  s.lastWakeAt = at;
  s.lastReason = String(reason ?? '');
  return saveAdvState(core, key, s);
}

/** active 活跃期兜底时长：手动设 active 后到点还没切回默认（异常），自动回默认潜水。 */
export const ACTIVE_MAX_MS = 10 * 60 * 1000;

/** 手动进入 active（群聊）：每条消息都会醒；activeUntil 是 10 分钟兜底。直呼不再自动调用它。 */
export function enterActive(core, key, at = Date.now()) {
  try {
    const s = advState(core, key);
    s.mode = 'active';
    s.activeUntil = at + ACTIVE_MAX_MS;
    saveAdvState(core, key, s);
    return s.activeUntil;
  } catch { return 0; }
}

/** 切回默认潜水（无限期）：active 兜底到期 / 手动设置。 */
export function leaveActive(core, key, at = Date.now()) {
  const wake = adv(core).socialV2?.wake ?? {};
  const s = advState(core, key);
  s.mode = wake.defaultMode || 'diving';
  s.sleepUntil = 0;
  s.activeUntil = 0;
  saveAdvState(core, key, s);
  return s;
}

/** 读取会话状态；active 兜底到期时自动回默认潜水。 */
export function advStateNow(core, key, now = Date.now()) {
  const s = advState(core, key);
  if (s.mode === 'active' && s.activeUntil && now >= s.activeUntil) return leaveActive(core, key, now);
  return s;
}

export function recordReply(core, key, at = Date.now()) {
  const s = advState(core, key);
  s.lastReplyAt = at;
  return saveAdvState(core, key, s);
}

export function recordClosure(core, key, { summary = '', nextOpening = '', at = Date.now() } = {}) {
  const s = advState(core, key);
  const cfg = adv(core).socialV2?.closure ?? {};
  const cooldownMs = Math.max(0, Number(cfg.cooldownMs ?? 1200000));
  const maxSummary = Math.max(20, Number(cfg.maxSummaryChars) || 160);
  const maxNext = Math.max(10, Number(cfg.maxNextOpeningChars) || 120);
  s.closure = {
    at,
    cooldownUntil: cfg.enabled === false ? 0 : at + cooldownMs,
    summary: String(summary ?? '').slice(0, maxSummary),
    nextOpening: String(nextOpening ?? '').slice(0, maxNext),
  };
  return saveAdvState(core, key, s);
}

function isQuestion(text) {
  return /[?？]/.test(String(text ?? '')) || /(?:吗|呢)[\s。.!！?？]*$/u.test(String(text ?? ''));
}

/** 旧 surfcore 的"直接针对 AI 的提问"判断（mustReply 用）。 */
export function isDirectedAtAi(textContent) {
  const lower = String(textContent ?? '').toLowerCase();
  const aiMention = /deepseek|claude|chatgpt|gpt|肥鱼|白米|小鲸鱼|鲸鱼|d指导|d老师|d师傅|深度求索|\bds\b|ai|人工智障|机器人|模型/.test(lower);
  const challenge = /强|弱|行不行|能不能|会不会|是不是|一半|水平|垃圾|废物|白嫖|菜|不如|厉害|赢|输|比.*强|比.*弱/.test(lower);
  const question = /[?？吗呢吧]|怎么|为什么|哪|谁/.test(lower);
  if (aiMention && (question || challenge)) return true;
  // "你/您" + 疑问/比较/挑战
  if (/(你|您).{0,10}(吗|呢|？|\?|怎么|是不是|能不能|行不行|有没有|有|没有|比|不如|强|弱|一半|厉害|垃圾|菜|赢|输)/.test(lower)) return true;
  if (/^(你|您)(是不是|行不行|能不能|会不会|觉得|有|没有)/.test(lower)) return true;
  if (/(你|您)是[^？?。！!]{0,14}(还是|或者|吗|么|？|\?)/.test(lower)) return true;
  if (/怎么不说话|人呢|回我|说话啊|理我|别装死|在不在|装死|说话/.test(lower)) return true;
  return false;
}

/** 文本是否必须回：含唤醒关键词 / 直接针对它的提问。 */
export function isMustReplyText(core, text) {
  const wake = adv(core).socialV2?.wake ?? {};
  const keywords = Array.isArray(wake.recommendedKeywords) ? wake.recommendedKeywords : [];
  const low = String(text ?? '').toLowerCase();
  for (const kw of keywords) {
    const s = String(kw ?? '').trim();
    if (s && low.includes(s.toLowerCase())) return true;
  }
  return isDirectedAtAi(text);
}

/** 一条消息是否 mustReply（@/名字/拍/引用回复它/关键词/直接针对它的提问）。 */
export function payloadMustReply(core, payload) {
  if (!payload || typeof payload !== 'object') return false;
  if (payload.atSelf || payload.pokeSelf || payload.nameMention || payload.replyToSelf) return true;
  return isMustReplyText(core, payload.text || '');
}

function directInfo(core, key, payload, row = null, convMode = 'original') {
  const text = String(payload?.text ?? '');
  const wake = adv(core).socialV2?.wake ?? {};
  if (key.startsWith('private:')) return { reason: 'private', direct: true };
  if (payload?.atSelf && wake.recommendedAtMention !== false) return { reason: 'atMention', direct: true };
  if (payload?.pokeSelf && wake.recommendedPoke !== false) return { reason: 'poke', direct: true };
  if (payload?.nameMention && wake.recommendedNameMention !== false) return { reason: 'nameMention', direct: true };
  if (payload?.replyToSelf) return { reason: 'replyToSelf', direct: true };
  const keywords = Array.isArray(wake.recommendedKeywords) ? wake.recommendedKeywords : [];
  for (const kw of keywords) {
    const s = String(kw ?? '').trim();
    if (!s) continue;
    if (/^[a-z0-9]+$/i.test(s) && s.length <= 4) {
      if (new RegExp(`\\b${s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(text)) return { reason: `keyword:${s}`, direct: true };
    } else if (text.toLowerCase().includes(s.toLowerCase())) return { reason: `keyword:${s}`, direct: true };
  }
  // original 模式的软触发（提问/概率）；always 模式所有非直呼消息都走合并窗口，不再用软触发
  if (convMode === 'original') {
    if (wake.recommendedQuestion !== false && isQuestion(text)) return { reason: 'question', direct: false };
    const prob = Number(wake.recommendedProbability);
    if (prob > 0) {
      // 用消息自身做种子：同一条消息重试时结果稳定，不会因为每次重掷概率变成“多次必中”。
      const seed = `${key}|${row?.id ?? payload?.raw?.message_id ?? ''}|${text}`;
      const draw = crypto.createHash('sha1').update(seed).digest().readUInt32BE(0) / 0x100000000;
      if (draw < prob) return { reason: 'probability', direct: false };
    }
  }
  return { reason: '', direct: false };
}

function groupMessageHistory(core, key) {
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
 * 入站消息的唤醒闸门。
 * @returns {{wake:boolean, reason:string, direct?:boolean, blockedBy?:string, retryAfterMs?:number, error?:string}}
 */
export function evaluateWakeGate(core, key, row, payload, { now = Date.now() } = {}) {
  const a = adv(core);
  const s = advStateNow(core, key, now);
  const wake = a.socialV2?.wake ?? {};
  const enabled = a.socialV2?.enabled !== false;
  if (!enabled) return { wake: true, reason: 'legacy' };
  if (payload?.history === true && a.socialV2?.history?.wake !== false) return { wake: true, reason: 'history' };
  const convMode = conversationMode(core);
  const info = directInfo(core, key, payload, row, convMode);
  if (convMode === 'original' && !info.reason && s.triggers && typeof s.triggers === 'object') {
    const text = String(payload?.text ?? '');
    const sender = String(payload?.raw?.user_id ?? payload?.userId ?? '');
    const speakers = Array.isArray(s.triggers.speakerIds) ? s.triggers.speakerIds.map((x) => String(x ?? '').trim()).filter(Boolean) : [];
    const keywords = Array.isArray(s.triggers.keywords) ? s.triggers.keywords.map((x) => String(x ?? '').trim()).filter(Boolean) : [];
    if (sender && speakers.includes(sender)) info.reason = 'trigger:speaker';
    else {
      const low = text.toLowerCase();
      const hit = keywords.find((k) => low.includes(k.toLowerCase()));
      if (hit) info.reason = `trigger:keyword:${hit}`;
    }
  }
  let reason = info.reason;
  if (convMode === 'original') {
    const mode = s.mode || wake.defaultMode || 'diving';
    if (!reason && mode === 'active') reason = 'active';
    if (!reason && s.sleepUntil && now < s.sleepUntil) return { wake: false, reason: 'sleep', retryable: true, retryAfterMs: s.sleepUntil - now, error: '潜水等待中' };
    if (!reason) return { wake: false, reason: 'diving', retryable: false, error: '未触发唤醒（潜水）；这条消息不再重试' };
  } else if (!reason) {
    // always：非直呼消息不合并窗口，直接进入“判断轮”（模型看瘦身 prompt 说 reply/skip）。
    // 限流：10 分钟最多 10 次普通判断轮；超了就暂时不接收普通消息（留在 inbox，窗口滑出后自动恢复）。
    reason = 'judge';
  }
  const direct = Boolean(info.direct || isHardDirectWakeReason(reason));
  const ownerQQ = String(core.config?.qq?.ownerQQ ?? '');
  const senderId = String(payload?.raw?.user_id ?? payload?.userId ?? '');
  const isOwner = Boolean(ownerQQ && senderId === ownerQQ);
  if (key.startsWith('group:') && !isOwner && !direct && a.socialV2?.ignoreSpamCommands !== false && isSpamCommandText(payload?.text)) {
    return { wake: false, reason: 'spamCommand', retryable: false, retryAfterMs: 0, error: '忽略 # 刷屏指令' };
  }
  if (s.closure?.cooldownUntil && now < s.closure.cooldownUntil && !direct) {
    return { wake: false, reason: 'closureCooldown', retryable: true, retryAfterMs: s.closure.cooldownUntil - now, error: '对话收尾冷却中' };
  }
  // always 模式：判断 reply（要接话）后 30 秒内不再自动接话（直呼不受限）。
  if (convMode === 'always' && !direct && reason === 'judge' && s.replyCooldownUntil && now < s.replyCooldownUntil) {
    return { wake: false, reason: 'replyCooldown', retryable: true, retryAfterMs: s.replyCooldownUntil - now, error: '刚刚接过话，稍后可再接' };
  }
  if (wake.localFilterEnabled === true) {
    const filter = evaluateLocalFilter({
      reason, text: payload?.text ?? '', direct, isPrivate: key.startsWith('private:'),
      recentReplyAt: s.lastReplyAt, wakeTimes: s.wakeTimes, now,
      filter: normalizeLocalFilter(wake),
    });
    if (filter.blocked && !filter.dryRun) return { wake: false, reason: `filter:${filter.reason}`, retryable: filter.reason !== 'junk', retryAfterMs: 60000, error: filter.label };
  }
  if (a.fishGuard?.enabled && key.startsWith('group:')) {
    const guard = normalizeQqFishGuard(a.fishGuard);
    const assessment = assessFishDensity(groupMessageHistory(core, key), { now, guard, groupId: key.slice('group:'.length) });
    if (assessment.blocked && !(guard.bypassDirectAddress && direct)) {
      return { wake: false, reason: 'fishGuard', retryable: true, blockedBy: 'fishGuard', retryAfterMs: guard.cooldownMs || 600000, error: assessment.reason || '鱼群保护' };
    }
  }
  if (convMode === 'always') {
    // 旧 tokenGuard 停用（用户定：只保留每日花费上限 + 新的普通判断轮限流）。
    // 每日花费上限（45 元/天）：tokenGuard 停用后仍保留的“钱袋子”（0=不限）；budget.enabled=false 也要生效。
    {
      const cap = dailyCostCapCNY(core);
      const cost = Number(core.budget?.usage?.('qq')?.cost) || 0;
      if (cap > 0 && cost >= cap) {
        return { wake: false, reason: 'dailyCost', retryable: true, blockedBy: 'dailyCost', retryAfterMs: 600000, error: `今日 QQ 花费已达上限 ¥${cap}` };
      }
    }
    // 普通消息判断轮：滑动 10 分钟最多 10 次；超了暂时不接收普通消息（点名 direct 不算不受限）。
    if (reason === 'judge' && !direct) {
      const rate = judgeRateInfo(core, key, now);
      if (rate.blocked) {
        return { wake: false, reason: 'judgeRate', retryable: true, retryAfterMs: rate.retryAfterMs, error: `10 分钟最多 ${rate.limit} 次普通消息判断，稍后再接` };
      }
    }
  } else {
    // original 模式：tokenGuard 照旧。
    const guard = a.socialV2?.tokenGuard ?? {};
    const cost = Number(core.budget?.usage?.('qq')?.cost) || 0;
    const budget = evaluateWakeBudget({
      key, wakeTimes: s.wakeTimes, budgetTimes: s.budgetTimes, reason, now, guard, direct, cost,
    });
    if (budget.blocked) return { wake: false, reason: `tokenGuard:${budget.reason}`, retryable: true, blockedBy: 'tokenGuard', retryAfterMs: budget.retryAfterMs || 60000, error: budget.error };
    if (core.config?.budget?.enabled !== false && guard.perGroupEnabled === true && Number(guard.perGroupDailyCostCNY) > 0) {
      const d = new Date(now);
      const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const used = core.state.kvGet(`qq:usage:${day}:${key}`, { cost: 0 });
      if (Number(used?.cost || 0) >= Number(guard.perGroupDailyCostCNY)) {
        return { wake: false, reason: 'tokenGuard:groupCost', retryable: true, blockedBy: 'tokenGuard', retryAfterMs: 600000, error: 'Token 防爆破：本会话今日花费已达到上限' };
      }
    }
    // 私聊直通：不占/不受每分钟、每小时 wake 次数上限。
    if (!key.startsWith('private:')) {
      const wakeCfg = a.socialV2?.wake ?? {};
      const minuteCount = s.wakeTimes.filter((t) => now - Number(t) < 60000).length;
      if (Number(wakeCfg.maxWakePerMinute) > 0 && minuteCount >= Number(wakeCfg.maxWakePerMinute)) {
        return { wake: false, reason: 'wakeRateMinute', retryable: true, retryAfterMs: 60000, error: '每分钟最多唤醒次数已到' };
      }
      const hourCount = s.wakeTimes.filter((t) => now - Number(t) < 3600000).length;
      if (Number(wakeCfg.maxWakePerHour) > 0 && hourCount >= Number(wakeCfg.maxWakePerHour)) {
        return { wake: false, reason: 'wakeRateHour', retryable: true, retryAfterMs: 600000, error: '每小时最多唤醒次数已到' };
      }
    }
  }
  return { wake: true, reason, direct, conversationMode: convMode };
}

export function buildWakeAddon(core, key) {
  const s = advState(core, key);
  const c = adv(core).socialV2?.closure;
  const lines = [];
  if (c?.enabled !== false && c?.promptInWake !== false && (s.closure?.summary || s.closure?.nextOpening)) {
    lines.push(`【上次收尾】${s.closure.summary || ''}${s.closure.nextOpening ? `\n【下次接法】${s.closure.nextOpening}` : ''}`);
  }
  return lines.join('\n');
}
