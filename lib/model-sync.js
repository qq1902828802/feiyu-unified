/**
 * SurfCore 模型同步：一次性把统一模型写入选中会话，支持全部/部分同步与热加载。
 * 配置挂在 config.modelSync；运行态实时读 core.config.modelSync。
 */
import { readPetChatState } from './advanced/character-state.js';

export const MODEL_SYNC_DEFAULTS = Object.freeze({
  provider: '',
  model: '',
  mode: 'none',
  targets: {},
  lastSyncAt: 0,
});

/** 可同步的模型调用项（全部经过 DSH 会话）。 */
export const MODEL_SYNC_TARGETS = Object.freeze([
  { id: 'qq-private', label: 'QQ 私聊', module: 'qq', hint: '私聊会话回复（含自动搭话 / 目的机制，共用会话）' },
  { id: 'qq-group', label: 'QQ 群聊', module: 'qq', hint: '群聊会话回复（含自动搭话，共用会话）' },
  { id: 'pet-chat', label: '桌宠对话', module: 'pet', hint: '桌宠对话框回复' },
  { id: 'diary', label: '日记生成', module: 'diary', hint: '自动/手动写日记（独立 DSH 会话）' },
  { id: 'bili', label: 'B站自主浏览', module: 'bili', hint: '看视频/总结/分享（独立 DSH 会话）' },
  { id: 'doubao-chat', label: '豆包闲聊', module: 'qq', hint: '大肥鱼无聊时找豆包聊天（独立 DSH 会话）' },
  { id: 'memory-review', label: '记忆复核', module: 'memory', hint: '每日记忆 review（独立 DSH 会话）' },
]);

export function normalizeModelSync(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const targets = {};
  for (const t of MODEL_SYNC_TARGETS) targets[t.id] = src.targets?.[t.id] === true;
  return {
    provider: String(src.provider || '').trim(),
    model: String(src.model || '').trim(),
    mode: ['all', 'partial', 'none'].includes(src.mode) ? src.mode : 'none',
    targets,
    lastSyncAt: Number(src.lastSyncAt) || 0,
  };
}

export function syncSummary(core, targets = MODEL_SYNC_TARGETS) {
  const ms = normalizeModelSync(core?.config?.modelSync);
  return targets.map((t) => ({
    id: t.id,
    label: t.label,
    module: t.module,
    hint: t.hint,
    enabled: ms.targets[t.id] === true,
  }));
}

function todayLocal(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

async function collectTargetSessions(core, enabled, ctrl, { includeFallback = false } = {}) {
  const bySession = new Map();
  const add = (sid, target) => {
    const id = String(sid || '').trim();
    if (!id) return;
    if (!bySession.has(id)) bySession.set(id, new Set());
    bySession.get(id).add(target);
  };

  let conversations = [];
  try { conversations = core.state?.listConversations?.() ?? []; } catch {}
  for (const c of conversations) {
    if (!c?.sessionId) continue;
    const key = String(c.key || '');
    if (key.startsWith('private:') && enabled.has('qq-private')) add(c.sessionId, 'qq-private');
    if (key.startsWith('group:') && enabled.has('qq-group')) add(c.sessionId, 'qq-group');
  }

  if (enabled.has('pet-chat')) {
    const sid = readPetChatState(core)?.sessionId;
    if (sid) add(sid, 'pet-chat');
  }
  if (enabled.has('diary')) {
    const sid = core.state?.kvGet?.('diary:session:state')?.sessionId;
    if (sid) add(sid, 'diary');
  }
  if (enabled.has('doubao-chat')) {
    const sid = core.state?.getConversation?.('doubao:chat')?.sessionId;
    if (sid) add(sid, 'doubao-chat');
  }
  if (enabled.has('memory-review')) {
    const sid = core.state?.kvGet?.('memory:reviewSessionId');
    if (sid) add(sid, 'memory-review');
  }
  // bili / memory-review 的会话 id 可能不在 state 里：用 sessionController.list 按前缀找已有会话。
  // diary 只认当前 diary:session:state 里的会话，历史日记会话不再参与显示/同步。
  let listed = null;
  if (enabled.has('bili') || enabled.has('memory-review')) {
    try {
      const value = await ctrl.list?.({}, AbortSignal.timeout(5000));
      listed = Array.isArray(value?.items) ? value.items : null;
      for (const it of listed ?? []) {
        const sid = String(it?.sessionId ?? it?.id ?? it?.session?.id ?? '');
        if (!sid) continue;
        if (enabled.has('bili') && sid.startsWith('session-bili-')) add(sid, 'bili');
        if (enabled.has('memory-review') && sid.startsWith('session-memory-review-')) add(sid, 'memory-review');
      }
    } catch {}
  }
  // 列表不可用时才退回按约定 id 枚举（不存在的会话会在下面 selectModel 失败，属于正常）。
  if (includeFallback && enabled.has('bili') && listed === null) {
    add(`session-bili-${todayLocal()}`, 'bili');
    add('session-bili-listen', 'bili');
  }
  return bySession;
}

/**
 * 用户点「全部同步 / 部分同步」时立即调用：把统一模型写入被选中目标的当前会话（热加载，无需重启）。
 * 同步完成后不再每轮强制改模型；之后用户手动改的模型会一直保留，直到再次点同步。
 */
export async function applyModelSync(core, { provider, model, targets }) {
  const enabled = new Set(Object.entries(targets || {}).filter(([, v]) => v === true).map(([k]) => k));
  let ctrl = null;
  try { ctrl = core.ctx?.get?.('sessionController') ?? core.ctx?.sessionController; } catch { ctrl = core.ctx?.sessionController; }
  if (!ctrl?.selectModel) throw new Error('DSH sessionController.selectModel 不可用');
  const bySession = await collectTargetSessions(core, enabled, ctrl, { includeFallback: true });

  const applied = [];
  const failed = [];
  for (const [sessionId, targetSet] of bySession) {
    try {
      await ctrl.selectModel({ sessionId, provider, model });
      applied.push({ sessionId, targets: [...targetSet] });
    } catch (error) {
      failed.push({ sessionId, error: String(error?.message ?? error) });
    }
  }
  return { applied, failed };
}

/** 实时读取每个调用项目前会话实际使用的模型（供设置页显示）。 */
export async function currentModelByTarget(core) {
  let ctrl = null;
  try { ctrl = core.ctx?.get?.('sessionController') ?? core.ctx?.sessionController; } catch { ctrl = core.ctx?.sessionController; }
  const all = new Set(MODEL_SYNC_TARGETS.map((t) => t.id));
  let bySession = new Map();
  try { bySession = await collectTargetSessions(core, all, ctrl, { includeFallback: false }); } catch {}
  const modelBySession = new Map();
  if (ctrl?.projections) {
    await Promise.all([...bySession.keys()].map(async (sessionId) => {
      try {
        const value = await ctrl.projections({ sessionId }, AbortSignal.timeout(3000));
        if (value?.kind !== 'sequenced') return;
        const row = value.values?.modelSelection;
        const sel = row?.next ?? row?.pending ?? row?.lastUsed ?? null;
        if (!sel?.provider || !sel?.model) return;
        modelBySession.set(sessionId, {
          provider: String(sel.provider),
          model: String(sel.model),
          ...(sel.reasoningEffort ? { reasoningEffort: String(sel.reasoningEffort) } : {}),
        });
      } catch {}
    }));
  }
  const ms = normalizeModelSync(core?.config?.modelSync);
  const configured = ms.provider && ms.model ? { provider: ms.provider, model: ms.model } : null;
  const out = {};
  for (const target of MODEL_SYNC_TARGETS) {
    const sessions = [...bySession.entries()].filter(([, set]) => set.has(target.id)).map(([sid]) => sid);
    const grouped = new Map();
    for (const sid of sessions) {
      const model = modelBySession.get(sid);
      const key = model ? `${model.provider}\u0000${model.model}\u0000${model.reasoningEffort ?? ''}` : 'unknown';
      if (!grouped.has(key)) grouped.set(key, { ...(model ?? { provider: '', model: '' }), count: 0 });
      grouped.get(key).count += 1;
    }
    const models = [...grouped.values()];
    let text;
    if (!models.length) {
      text = configured && ms.targets[target.id] ? `暂无会话（同步：${configured.provider}/${configured.model}）` : '暂无会话';
    } else if (models.every((m) => !m.model)) {
      text = '未知模型';
    } else if (models.length === 1) {
      const m = models[0];
      text = `${m.provider}/${m.model}${m.reasoningEffort ? ` (${m.reasoningEffort})` : ''}${m.count > 1 ? ` ×${m.count}` : ''}`;
    } else {
      text = models.map((m) => (m.model ? `${m.provider}/${m.model}${m.reasoningEffort ? ` (${m.reasoningEffort})` : ''}${m.count > 1 ? ` ×${m.count}` : ''}` : '未知模型')).join('、');
    }
    out[target.id] = { sessions: sessions.length, models, text };
  }
  return out;
}
