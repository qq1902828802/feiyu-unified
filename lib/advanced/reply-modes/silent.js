/**
 * 静默回复模式（silent）——只回应直呼。
 *
 * 唤醒只认直呼：@ / 叫名字 / 拍一拍 / 引用回复 / 直呼关键词 / 主人说话。
 * 没有概率随机搭话、没有历史漏消息补醒、没有判断轮。
 * 直呼开关与关键词沿用 advanced.socialV2.conservative.*（不单独做设置卡片）。
 * 自己的状态：qq:silent:<key>
 */
import { normalizeLocalFilter, evaluateLocalFilter } from '../wake-filter.js';
import { normalizeQqFishGuard, assessFishDensity } from '../fish-guard.js';
import { evaluateWakeBudget } from '../token-guard.js';

const PREFIX = 'qq:silent:';

export function emptySilentState() {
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

export function silentState(core, key) {
  const raw = core.state.kvGet(`${PREFIX}${key}`, null) ?? {};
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

export function silentSaveState(core, key, state) {
  core.state.kvSet(`${PREFIX}${key}`, state);
  return state;
}

export function silentMarkWake(core, key, reason, at = Date.now()) {
  const s = silentState(core, key);
  s.wakeTimes = [...s.wakeTimes.slice(-999), at];
  s.budgetTimes = [...s.budgetTimes.slice(-999), at];
  s.lastWakeAt = at;
  s.lastReason = String(reason ?? '');
  return silentSaveState(core, key, s);
}

export function silentRecordReply(core, key, at = Date.now()) {
  const s = silentState(core, key);
  s.lastReplyAt = at;
  return silentSaveState(core, key, s);
}

export function silentRecordClosure(core, key, { summary = '', nextOpening = '', at = Date.now() } = {}) {
  const c = core.config?.advanced?.socialV2?.conservative ?? {};
  const s = silentState(core, key);
  const cooldownMs = Math.max(0, Number(c.closureCooldownMs ?? 1200000));
  const maxSummary = Math.max(20, Number(c.closureMaxSummaryChars) || 160);
  const maxNext = Math.max(10, Number(c.closureMaxNextOpeningChars) || 120);
  s.closure = {
    at,
    cooldownUntil: c.closureEnabled === false ? 0 : at + cooldownMs,
    summary: String(summary ?? '').slice(0, maxSummary),
    nextOpening: String(nextOpening ?? '').slice(0, maxNext),
  };
  return silentSaveState(core, key, s);
}

export function silentBuildWakeAddon(core, key) {
  const c = core.config?.advanced?.socialV2?.conservative ?? {};
  const s = silentState(core, key);
  const lines = [];
  if (c.closureEnabled !== false && c.closurePromptInWake !== false && (s.closure?.summary || s.closure?.nextOpening)) {
    lines.push(`【上次收尾】${s.closure.summary || ''}${s.closure.nextOpening ? `\n【下次接法】${s.closure.nextOpening}` : ''}`);
  }
  return lines.join('\n');
}

// ── 闸门 ──────────────────────────────────────────────────────────────

function silentDirectInfo(core, key, payload) {
  if (String(key).startsWith('private:')) return { reason: 'private', direct: true };
  const c = core.config?.advanced?.socialV2?.conservative ?? {};
  if (payload?.atSelf && c.atMention !== false) return { reason: 'atMention', direct: true };
  if (payload?.pokeSelf && c.poke !== false) return { reason: 'poke', direct: true };
  if (payload?.nameMention && c.nameMention !== false) return { reason: 'nameMention', direct: true };
  if (payload?.replyToSelf && c.replyToSelf !== false) return { reason: 'replyToSelf', direct: true };
  // 直呼关键词：沿用保守回复模式那套（读 conservative.keywords）。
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

function silentGroupMessageHistory(core, key) {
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
 * 静默模式闸门：只认直呼（@ / 名字 / 拍 / 引用 / 直呼关键词 / 主人说话）。
 * 其余消息一律不回应；不掷概率、不看历史漏消息、没有判断轮。
 * @returns {{wake:boolean, reason:string, direct?:boolean, blockedBy?:string, retryAfterMs?:number, error?:string}}
 */
export function evaluateWakeGate(core, key, row, payload, { now = Date.now() } = {}) {
  const sv = core.config?.advanced?.socialV2 ?? {};
  const c = sv.conservative ?? {};
  if (sv.enabled === false) return { wake: true, reason: 'legacy' };
  const s = silentState(core, key);
  const info = silentDirectInfo(core, key, payload);
  let reason = info.reason;
  let direct = info.direct;

  const ownerQQ = String(core.config?.qq?.ownerQQ ?? '');
  const senderId = String(payload?.raw?.user_id ?? payload?.userId ?? '');
  const isOwner = Boolean(ownerQQ && senderId === ownerQQ);
  // 主人说话也算直呼（沿用保守模式的 ownerWake 开关）
  if (!reason && c.ownerWake !== false && isOwner) {
    reason = 'owner';
    direct = true;
  }
  if (!reason) return { wake: false, reason: 'silent', retryable: false, error: '静默模式：只回应直呼' };

  direct = true;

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
    const assessment = assessFishDensity(silentGroupMessageHistory(core, key), { now, guard, groupId: key.slice('group:'.length) });
    if (assessment.blocked && !(guard.bypassDirectAddress && direct)) {
      return { wake: false, reason: 'fishGuard', retryable: true, blockedBy: 'fishGuard', retryAfterMs: guard.cooldownMs || 600000, error: assessment.reason || '鱼群保护' };
    }
  }

  // tokenGuard 预算（次数 / 最小间隔 / 每日费用）——沿用保守模式设置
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
  return { wake: true, reason, direct, conversationMode: 'silent' };
}

// ── 提示词段（静默模式专属一份） ─────────────────────────────────────

const SILENT_QUIET = '【静默模式】本群只回应直呼（@我 / 叫我名字 / 拍一拍 / 引用回复 / 直呼关键词 / 主人说话），其他消息不接话、不主动搭话。被直呼时正常回复即可；不想接就调用 qq_mark_read 结束本轮；结束这段对话用 qq_close_conversation。不要在 final 写「（潜水）」之类内心戏，也不要用零宽空格/空白占位——final 的纯文本会被兜底当作 QQ 消息发出。';
const SILENT_PRIVATE = '【静默模式】私聊每条消息都是直呼，照常回复；不想发言就调用 qq_mark_read 结束本轮，结束这段对话用 qq_close_conversation；不要在 final 写「（潜水）」之类内心戏，也不要用零宽空格/空白占位——final 的纯文本会被兜底当作 QQ 消息发出。';

export function promptSections(core, conversationKey, { batch = false, mustReply = false, wakeReason = '' } = {}) {
  const isPrivate = String(conversationKey || '').startsWith('private:');
  if (isPrivate) return [SILENT_PRIVATE];
  const out = [SILENT_QUIET];
  if (mustReply) out.push('【群聊消息】有人叫你 / 在对你说话：请回复消息。');
  return out;
}

export default {
  id: 'silent',
  label: '静默模式',
  statePrefix: PREFIX,
  state: silentState,
  saveState: silentSaveState,
  markWake: silentMarkWake,
  recordReply: silentRecordReply,
  recordClosure: silentRecordClosure,
  buildWakeAddon: silentBuildWakeAddon,
  evaluateWakeGate,
  promptSections,
};
