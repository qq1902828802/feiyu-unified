/**
 * QQ 无聊/主动搭话的纯配置与状态判断（从 qq.js 抽出的无副作用部分）。
 * 只做“该不该触发”和“触发后的计数/冷却状态”，不发消息、不调 DSH。
 */
import { inQuietHours, localDateKey } from '../advanced/time-utils.js';
import { replyModeFor, isBoredomExcludedMode } from '../advanced/reply-modes/index.js';

export function boredomConfig(coreRef) {
  const b = coreRef?.config?.advanced?.boredom ?? {};
  const p = coreRef?.config?.advanced?.socialV2?.proactive ?? {};
  const purpose = coreRef?.config?.advanced?.purpose ?? {};
  const dc = coreRef?.config?.advanced?.doubaoChat ?? {};
  const gapMinMs = Math.max(60000, Number(b.gapMinMs ?? purpose.gapMinMs) || 7200000);
  const gapMaxMs = Math.max(gapMinMs, Number(b.gapMaxMs ?? purpose.gapMaxMs) || 10800000);
  const w = b.weights && typeof b.weights === 'object' ? b.weights : {};
  return {
    enabled: b.enabled !== false,
    idleThresholdMs: Math.max(0, Number(b.idleThresholdMs ?? p.idleThresholdMs) || 900000),
    probability: b.probability !== undefined ? Number(b.probability) : Number(p.probability ?? 0.5),
    dailyMax: b.dailyMax !== undefined ? Math.max(0, Number(b.dailyMax) || 0) : 14,
    gapMinMs,
    gapMaxMs,
    weights: {
      proactive: Math.max(0, Number(w.proactive ?? 40) || 0),
      purpose: Math.max(0, Number(w.purpose ?? 30) || 0),
      doubao: Math.max(0, Number(w.doubao ?? 30) || 0),
    },
    quietStart: String(b.quietStart ?? purpose.quietStart ?? '01:00'),
    quietEnd: String(b.quietEnd ?? purpose.quietEnd ?? '08:00'),
    freeformChance: b.freeformChance !== undefined ? Math.max(0, Math.min(1, Number(b.freeformChance) || 0)) : 0.3,
    proactiveEnabled: p.enabled === true,
    purposeEnabled: purpose.enabled === true,
    doubaoEnabled: dc.enabled !== false,
  };
}

/** 只统计「回复模式为 free」的会话活动：保守/静默群不计入 15 分钟空闲判断。 */
function maxFreeActivity(coreRef, sql) {
  let max = 0;
  try {
    const rows = coreRef.state.db.prepare(sql).all();
    for (const row of rows) {
      const key = String(row?.key || '');
      if (!key || isBoredomExcludedMode(replyModeFor(coreRef, key))) continue;
      max = Math.max(max, Number(row.t) || 0);
    }
  } catch {}
  return max;
}

export function boredomLastActivity(coreRef, state) {
  let last = Number(state?.lastAt) || 0;
  try {
    last = Math.max(
      last,
      maxFreeActivity(coreRef, 'SELECT key, MAX(created_at) AS t FROM messages GROUP BY key'),
      maxFreeActivity(coreRef, "SELECT key, MAX(updated_at) AS t FROM outbox WHERE state='sent' GROUP BY key"),
      maxFreeActivity(coreRef, 'SELECT key, MAX(updated_at) AS t FROM conversations GROUP BY key'),
      Number(coreRef.state.kvGet('qq:proactive:lastAt', 0)) || 0,
      Number(coreRef.state.kvGet('qq:doubaoChat:lastAt', 0)) || 0,
    );
  } catch {}
  return last;
}

/** 返回是否满足“可以掷概率”：安静够久、冷却到了、次数没满。 */
export function boredomReady({ coreRef, state, cfg, nowMs = Date.now(), busy = false }) {
  if (!cfg.enabled) return { ok: false, why: 'disabled' };
  if (busy) return { ok: false, why: 'busy' };
  const today = localDateKey(nowMs);
  let nextState = state;
  if (nextState.day !== today) nextState = { ...nextState, day: today, count: 0 };
  if (nowMs - boredomLastActivity(coreRef, nextState) < cfg.idleThresholdMs) return { ok: false, why: 'idle', state: nextState };
  if (Number(nextState.nextAt) > nowMs) return { ok: false, why: 'cooldown', state: nextState };
  if (cfg.dailyMax > 0 && Number(nextState.count || 0) >= cfg.dailyMax) return { ok: false, why: 'daily-max', state: nextState };
  return { ok: true, state: nextState };
}

export function boredomActionWeights(cfg, nowMs) {
  const quiet = inQuietHours(nowMs, { quietStart: cfg.quietStart, quietEnd: cfg.quietEnd });
  const actions = [];
  if (cfg.proactiveEnabled && !quiet && cfg.weights.proactive > 0) actions.push(['proactive', cfg.weights.proactive]);
  if (cfg.purposeEnabled && !quiet && cfg.weights.purpose > 0) actions.push(['purpose', cfg.weights.purpose]);
  if (cfg.doubaoEnabled && cfg.weights.doubao > 0) actions.push(['doubao', cfg.weights.doubao]);
  return actions;
}

export function nextBoredomState(state, cfg, nowMs = Date.now()) {
  return {
    ...state,
    count: Number(state.count || 0) + 1,
    lastAt: nowMs,
    nextAt: nowMs + Math.floor(cfg.gapMinMs + Math.random() * (cfg.gapMaxMs - cfg.gapMinMs)),
  };
}
