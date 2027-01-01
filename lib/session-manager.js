import crypto from 'node:crypto';
import path from 'node:path';
import { normalizeRolloverConfig, qqRolloverDecision, buildHandoffBlock, handoffIsUseful } from './advanced/session-rollover.js';
import { dataPath } from './paths.js';

/** 会话生命周期：创建/滚动/handoff 统一入口。 */
export function createSessionManager({ core, dsh, getPreset, recentMessages, getClosure, now = Date.now }) {
  const inFlight = new Map();

  function readConversation(key) {
    try { return core.state.getConversation?.(key) ?? null; } catch { return null; }
  }

  function workspaceController() {
    try { return core.ctx?.workspaceController ?? core.ctx?.get?.('workspaceController') ?? null; } catch { return null; }
  }

  async function archiveSession(sessionId) {
    if (!sessionId) return false;
    try {
      const wc = workspaceController();
      if (!wc?.archiveSession) return false;
      await wc.archiveSession({ sessionId });
      return true;
    } catch (error) {
      core.log(`[qq] rollover archive old failed: ${String(error?.message ?? error)}`);
      return false;
    }
  }

  function clearPendingArchive(key, sessionId) {
    try {
      const latest = readConversation(key);
      if (latest && latest.data?.pendingArchiveSessionId === sessionId) {
        core.state.setConversation(key, { ...latest, data: { ...latest.data, pendingArchiveSessionId: '' } });
      }
    } catch {}
  }

  /** 归档失败后的补偿：下次定时/启动时把遗留的旧会话补归档。 */
  async function retryPendingArchives() {
    let rows = [];
    try { rows = core.state.listConversations?.() ?? []; } catch { rows = []; }
    for (const row of rows) {
      const key = String(row?.key ?? '');
      if (!key) continue;
      const conv = readConversation(key);
      const sid = String(conv?.data?.pendingArchiveSessionId || '');
      if (!sid) continue;
      if (await archiveSession(sid)) clearPendingArchive(key, sid);
    }
  }

  function queueRollover(session, entry, turn) {
    const conv = core.state.getConversation(entry.key);
    if (!conv) return;
    const cfg = normalizeRolloverConfig(core.config.advanced?.socialV2?.context ?? {});
    const data = conv.data ?? {};
    const turns = (Number(data.turnsSinceRoll) || 0) + 1;
    const contextTokens = Number(entry.contextTokens) || Number(data.contextTokens) || 0;
    const contextWindow = Number(entry.contextWindow) || Number(data.contextWindow) || 0;
    const contextSource = String(entry.contextSource || data.contextSource || '');
    const contextAt = Number(entry.contextAt) || Number(data.contextAt) || 0;
    const next = core.state.setConversation(entry.key, { ...conv, lastTurn: turn, data: { ...data, turnsSinceRoll: turns, contextTokens, contextWindow, contextSource, contextAt } });
    if (next.data.pendingRollover) return;
    const decision = qqRolloverDecision({ contextTokens, contextWindow, turns, config: cfg });
    if (!decision.roll) return;
    const recent = recentMessages(core, entry.key, cfg.keepRecent);
    const closure = getClosure(entry.key) || '';
    let block = '';
    if (cfg.summary) block = buildHandoffBlock({ key: entry.key, recent, closure, now: now(), config: cfg });
    const pendingHandoff = handoffIsUseful(block) ? block : '';
    core.state.setConversation(entry.key, { ...next, data: { ...next.data, pendingRollover: true, pendingHandoff, pendingHandoffAt: pendingHandoff ? now() : 0, rolloverFrom: session.id, rolloverTurns: turns, rolloverTokens: contextTokens, rolloverContextWindow: contextWindow, rolloverLimit: decision.limit, rolloverReason: decision.reason } });
    core.log(`[qq] rollover queued ${entry.key}: reason=${decision.reason} context=${contextTokens}/${contextWindow} limit=${decision.limit} turns=${turns}`);
  }

  async function runRollover(key, conv) {
    const current = readConversation(key) ?? conv;
    if (!current?.sessionId || current.data?.pendingRollover !== true) return current;
    const oldSession = current.sessionId;
    const newSessionId = `session-${crypto.randomUUID()}`;
    const workspacePath = core.config.qq.workspacePath || dataPath(core.dataDir, 'agents');
    try {
      await dsh.ensureSession({ sessionId: newSessionId, workspacePath, workspaceTitle: core.config.qq.workspaceTitle, agentPreset: getPreset() });
    } catch (error) {
      core.log(`[qq] rollover new session failed: ${String(error?.message ?? error)}`);
      const latest = readConversation(key) ?? current;
      if (latest.sessionId !== oldSession) return latest;
      // 换会话失败：清掉 pendingRollover 和交接块，避免下一条消息把“已换新会话”的交接注入旧会话。
      return core.state.setConversation(key, { ...latest, data: { ...latest.data, pendingRollover: false, pendingHandoff: '', pendingHandoffAt: 0, rolloverFailedAt: now() } });
    }
    // 写回前再读一次：期间可能有 queueRollover 更新计数，或别的流程已经换过会话。
    const beforeWrite = readConversation(key) ?? current;
    if (beforeWrite.sessionId !== oldSession) {
      await archiveSession(newSessionId);
      return beforeWrite;
    }
    const baseData = { ...beforeWrite.data };
    const carriedArchive = String(baseData.pendingArchiveSessionId || '');
    if (carriedArchive && carriedArchive !== oldSession && await archiveSession(carriedArchive)) {
      baseData.pendingArchiveSessionId = '';
    }
    const next = core.state.setConversation(key, {
      ...beforeWrite,
      sessionId: newSessionId,
      lastTurn: null,
      data: {
        ...baseData,
        pendingRollover: false,
        turnsSinceRoll: 0,
        contextTokens: 0,
        contextSource: '',
        contextAt: 0,
        lastRollAt: now(),
        rolledFrom: oldSession,
        pendingArchiveSessionId: oldSession,
      },
    });
    // 模型/思考档位继承：新 session 默认会落到 DSH 默认模型（可能 reasoningEffort=max），
    // 把旧 session 上次实际使用的选择复制过去；读取/切换失败不影响换会话本身。
    let inheritedModel = null;
    try {
      const model = await dsh.getSessionModel?.(oldSession);
      if (model) {
        const ok = await dsh.selectModel?.(newSessionId, model);
        if (ok) inheritedModel = model;
      }
    } catch (error) {
      core.log(`[qq] model inherit failed: ${String(error?.message ?? error)}`);
    }
    core.log(`[qq] rollover ${key}: ${oldSession} -> ${newSessionId} (tokens=${beforeWrite.data?.rolloverTokens ?? 0}, turns=${beforeWrite.data?.rolloverTurns ?? 0}, reason=${beforeWrite.data?.rolloverReason ?? ''}${inheritedModel ? `, model=${inheritedModel.provider}/${inheritedModel.model}${inheritedModel.reasoningEffort ? ` effort=${inheritedModel.reasoningEffort}` : ''}` : ''})`);
    const archivedOld = await archiveSession(oldSession);
    if (archivedOld) clearPendingArchive(key, oldSession);
    const finalConv = readConversation(key) ?? next;
    try { core.memory?.maintainNow?.(); } catch {}
    return { ...finalConv, archivedOld };
  }

  async function completeRollover(key, conv) {
    const existing = inFlight.get(key);
    if (existing) return existing;
    const promise = runRollover(key, conv).finally(() => {
      if (inFlight.get(key) === promise) inFlight.delete(key);
    });
    inFlight.set(key, promise);
    return promise;
  }

  return { queueRollover, completeRollover, retryPendingArchives };
}
