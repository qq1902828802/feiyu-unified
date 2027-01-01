import fs from 'node:fs';
import crypto from 'node:crypto';

export function createDshAdapter(ctx, { log = () => {} } = {}) {
  const get = (name) => {
    try {
      const viaGet = ctx?.get?.(name);
      if (viaGet !== undefined) return viaGet;
    } catch {}
    try { return ctx?.[name]; } catch { return undefined; }
  };
  const controller = () => get('sessionController');

  async function ensureWorkspace({ path, title }) {
    const wc = get('workspaceController');
    if (!wc?.create) return null;
    fs.mkdirSync(path, { recursive: true });
    const value = await wc.create({ path });
    const workspace = value?.workspace ?? value?.data?.workspace ?? value;
    const workspaceId = String(workspace?.workspaceId ?? '').trim();
    if (workspaceId && value?.created && title && typeof wc.rename === 'function') {
      try { await wc.rename({ workspaceId, title }); } catch {}
    }
    return workspaceId || null;
  }

  async function ensureSession({ sessionId, workspacePath, workspaceTitle = '', agentPreset = '' }) {
    const ctrl = controller();
    if (!ctrl?.create) throw new Error('DSH sessionController is unavailable');
    try {
      if (typeof ctrl.inspect === 'function') {
        await ctrl.inspect(sessionId);
        return sessionId;
      }
    } catch {
      // not found -> create below
    }
    let workspaceId = null;
    try {
      if (workspacePath) workspaceId = await ensureWorkspace({ path: workspacePath, title: workspaceTitle });
    } catch (error) {
      log(`[dsh] workspace create failed: ${String(error?.message ?? error)}`);
    }
    const params = { sessionId };
    if (workspaceId) params.workspaceId = workspaceId;
    else if (workspacePath) params.cwd = workspacePath;
    if (agentPreset) params.agentPreset = agentPreset;
    await ctrl.create(params);
    return sessionId;
  }

  async function prompt(sessionId, input) {
    const ctrl = controller();
    if (!ctrl?.prompt) throw new Error('DSH sessionController.prompt is unavailable');
    const content = Array.isArray(input) ? input : [{ type: 'text', text: String(input) }];
    return ctrl.prompt({
      sessionId,
      requestId: `surfcore-unified-${crypto.randomUUID()}`,
      mode: 'queue',
      content,
    }, new AbortController().signal);
  }

  /** 切换某个 DSH 会话使用的模型（provider/model，可选 reasoningEffort），返回是否成功调用。 */
  async function selectModel(sessionId, model) {
    const ctrl = controller();
    if (!ctrl?.selectModel) return false;
    const provider = String(model?.provider ?? '').trim();
    const name = String(model?.model ?? '').trim();
    if (!provider || !name) return false;
    const request = { sessionId, provider, model: name };
    const effort = model?.reasoningEffort;
    if (effort !== undefined && effort !== null && String(effort).trim() !== '') request.reasoningEffort = String(effort).trim();
    await ctrl.selectModel(request);
    return true;
  }

  /** 读取某个会话的模型/思考档位（lastUsed 或尚未消费的 pending）；读不到返回 null。 */
  async function getSessionModel(sessionId) {
    const ctrl = controller();
    if (!ctrl?.projections) return null;
    try {
      const value = await ctrl.projections({ sessionId }, AbortSignal.timeout(5000));
      if (value?.kind !== 'sequenced') return null;
      const row = value.values?.modelSelection;
      // 语义：lastUsed = 最近一次请求头实际用过；pending = 之后选择、尚未被匹配请求消费。
      // 选“当前/下次生效”的是 pending ?? lastUsed（与 DSH 投影的 next 定义一致）。
      // projections() 返回的是视图 { lastUsed, next }；兼容旧缓存形态的 pending。
      const sel = row?.next ?? row?.pending ?? row?.lastUsed ?? null;
      if (!sel || !sel.provider || !sel.model) return null;
      const out = { provider: String(sel.provider), model: String(sel.model) };
      if (sel.reasoningEffort) out.reasoningEffort = String(sel.reasoningEffort);
      return out;
    } catch { return null; }
  }

  function onSessionEvent(fn) {
    if (typeof ctx?.on !== 'function') return () => {};
    return ctx.on('session/event', fn);
  }

  return { ensureSession, prompt, selectModel, getSessionModel, onSessionEvent, controller };
}
