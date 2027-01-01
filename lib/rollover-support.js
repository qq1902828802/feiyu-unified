import { normalizeUsage, totalTokensOf } from './model-prices.js';
import { normalizeRolloverConfig, shouldRollSession, buildHandoffBlock, handoffIsUseful } from './advanced/session-rollover.js';

export function rolloverConfig(core) {
  return normalizeRolloverConfig(core?.config?.advanced?.socialV2?.context ?? {});
}

/** 从 assistant/message 事件提取本轮真正带入模型的 contextTokens（与 qq.js 同口径）。 */
export function contextTokensFromEvent(event) {
  let usage = event?.data?.usage;
  if (!usage && Array.isArray(event?.data?.stream)) {
    for (let i = event.data.stream.length - 1; i >= 0; i -= 1) {
      if (event.data.stream[i]?.usage !== undefined) { usage = event.data.stream[i].usage; break; }
    }
  }
  if (!usage) return 0;
  try { return totalTokensOf(normalizeUsage(usage)); } catch { return 0; }
}

/**
 * turn/end 后调用：turnsSinceRoll+1、记录 contextTokens、按 QQ 同阈值决定是否 pendingRollover。
 * handoff=true 时（桌宠）用最近对话拼交接摘要；日记传 false。
 */
export function recordTurnForRollover(core, state, contextTokens, { recent = null, handoff = false } = {}) {
  const cfg = rolloverConfig(core);
  const turns = (Number(state?.turnsSinceRoll) || 0) + 1;
  const next = {
    ...state,
    pendingRollover: state?.pendingRollover === true,
    turnsSinceRoll: turns,
    contextTokens: Number(contextTokens) || Number(state?.contextTokens) || 0,
  };
  if (shouldRollSession({ contextTokens: next.contextTokens, turns, config: cfg })) {
    next.pendingRollover = true;
    if (handoff) {
      const block = buildHandoffBlock({ recent: recent ?? state?.recent ?? [], closure: '', now: Date.now(), config: cfg });
      next.pendingHandoff = handoffIsUseful(block) ? block : '';
    }
  }
  return next;
}
