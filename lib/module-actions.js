import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import { ensureSnowLumaStarted } from './adapters/snowluma.js';
import { readSnowLumaWebui, getSnowLumaWebuiUrl } from './adapters/snowluma.js';
import { dataPath } from './paths.js';
import { readPetChatState } from './advanced/character-state.js';

const MODULE_ORDER = ['snowluma', 'qq', 'bili', 'voice', 'pet', 'diary', 'knowledge', 'painter', 'memory'];
const RELOAD_ONLY = new Set(['diary', 'knowledge', 'painter', 'memory']);

function portOf(url, fallback) {
  try { return Number(new URL(url).port) || fallback; } catch { return fallback; }
}

function portOpen(port, timeoutMs = 450) {
  return new Promise((resolve) => {
    const sock = net.connect({ host: '127.0.0.1', port });
    let done = false;
    const finish = (ok) => {
      if (done) return;
      done = true;
      try { sock.destroy(); } catch {}
      resolve(ok);
    };
    sock.once('connect', () => finish(true));
    sock.once('error', () => finish(false));
    sock.setTimeout(timeoutMs, () => finish(false));
  });
}

function getModule(core, id) {
  return core.modules?.().find((m) => m.id === id) ?? null;
}

function enabled(core, id) {
  if (id === 'snowluma') return true;
  return core.config.modules?.[id]?.enabled !== false;
}

async function snowlumaProbe(core) {
  const cfg = core.config.qq ?? {};
  const httpPort = portOf(cfg.httpUrl || 'http://127.0.0.1:3000', 3000);
  const wsPort = portOf(cfg.wsUrl || 'ws://127.0.0.1:3001', 3001);
  const [httpOpen, wsOpen] = await Promise.all([portOpen(httpPort), portOpen(wsPort)]);
  const webui = readSnowLumaWebui(cfg);
  const webuiOpen = await portOpen(webui.port);
  let account = null;
  if (httpOpen) {
    try {
      const headers = {};
      if (cfg.accessToken) headers.Authorization = `Bearer ${cfg.accessToken}`;
      const res = await fetch(`${String(cfg.httpUrl || '').replace(/\/+$/, '')}/get_login_info`, { headers, signal: AbortSignal.timeout(1500) });
      const body = await res.json().catch(() => ({}));
      if (res.ok && (body?.status === 'ok' || body?.retcode === 0)) account = body.data ?? null;
    } catch {}
  }
  const qq = core.qq?.status?.() ?? {};
  return {
    httpPort, wsPort, httpOpen, wsOpen,
    webuiPort: webui.port, webuiOpen, webuiUrl: getSnowLumaWebuiUrl(cfg),
    connected: Boolean(qq.connected),
    lastError: qq.lastError || null,
    account,
  };
}

async function snowlumaCard(core) {
  const p = await snowlumaProbe(core);
  const state = p.connected ? 'ready' : (p.httpOpen || p.wsOpen || p.webuiOpen ? 'pending' : 'stopped');
  const detail = p.connected
    ? `外部网关已连接${p.account?.nickname ? ` · ${p.account.nickname}` : ''}`
    : p.webuiOpen
      ? 'SnowLuma WebUI 在线，QQ 未加载/未连接'
      : p.httpOpen
      ? '外部网关在线，WebSocket 尚未连接'
      : '外部网关未运行';
  return {
    id: 'snowluma', title: 'SnowLuma', description: '外部运行的 OneBot / QQ 网关',
    enabled: true, state, error: null, external: true, action: 'start',
    status: {
      state, connected: p.connected, httpOnline: p.httpOpen, wsOnline: p.wsOpen,
      webuiOnline: p.webuiOpen, webuiUrl: p.webuiUrl,
      ports: { http: p.httpPort, ws: p.wsPort }, account: p.account,
      lastError: p.lastError, detail,
    },
  };
}

export async function getModuleCards(core) {
  const byId = Object.fromEntries((core.modules?.() ?? []).map((m) => [m.id, m]));
  byId.snowluma = await snowlumaCard(core);
  return MODULE_ORDER.map((id) => byId[id]).filter(Boolean).map((m) => ({
    ...m,
    external: m.id === 'voice' ? true : Boolean(m.external),
    action: RELOAD_ONLY.has(m.id) ? 'reload' : 'start',
  }));
}

function addCheck(checks, name, ok, detail, optional = false) {
  checks.push({ name, ok: Boolean(ok), detail: String(detail ?? ''), ...(optional ? { optional: true } : {}) });
}

function resultFor(id, external, checks, extra = {}) {
  const required = checks.filter((c) => !c.optional);
  const ok = required.length > 0 && required.every((c) => c.ok);
  return { ok, id, external: Boolean(external), checks, state: ok ? 'ready' : 'attention', ...extra };
}

export async function checkModule(core, id) {
  if (id === 'snowluma') {
    const p = await snowlumaProbe(core);
    const cfg = core.config.qq ?? {};
    const checks = [];
    addCheck(checks, 'SnowLuma 目录', Boolean(cfg.snowlumaHome && fs.existsSync(cfg.snowlumaHome)), cfg.snowlumaHome || '未配置');
    addCheck(checks, '启动程序', Boolean((cfg.snowlumaLauncher || (cfg.snowlumaHome && path.join(cfg.snowlumaHome, 'node.exe'))) && fs.existsSync(cfg.snowlumaLauncher || path.join(cfg.snowlumaHome || '', 'node.exe'))), cfg.snowlumaLauncher || '');
    addCheck(checks, `HTTP 端口 ${p.httpPort}`, p.httpOpen, p.httpOpen ? '监听中' : '未监听');
    addCheck(checks, `WS 端口 ${p.wsPort}`, p.wsOpen, p.wsOpen ? '监听中' : '未监听');
    addCheck(checks, 'WebSocket connected', p.connected, p.connected ? '已连接' : (p.lastError || '未连接'));
    addCheck(checks, 'QQ 登录账号', Boolean(p.account?.user_id), p.account ? `${p.account.nickname || ''} ${p.account.user_id || ''}`.trim() : '未获取到');
    return resultFor(id, true, checks, { state: p.connected ? 'ready' : (p.httpOpen ? 'pending' : 'stopped') });
  }

  const m = getModule(core, id);
  if (!m) return { ok: false, id, external: id === 'voice', error: '未知模块', checks: [] };
  const s = m.status ?? {};
  const checks = [];
  addCheck(checks, '模块状态', m.state === 'ready', m.error || m.state);
  if (id === 'qq') {
    addCheck(checks, 'SnowLuma connected', Boolean(s.connected), s.connected ? 'connected' : (s.lastError || '未连接'));
    const listCount = (core.config.qq?.allowPrivate?.length || 0) + (core.config.qq?.allowGroups?.length || 0);
    addCheck(checks, '白名单', listCount > 0 || core.config.qq?.allowAllWhenEmpty === true, listCount ? `${listCount} 个会话` : (core.config.qq?.allowAllWhenEmpty ? '允许所有' : '未配置'));
    addCheck(checks, 'QQ 工作区', Boolean(core.config.qq?.workspacePath || core.config.qq?.workspaceTitle), core.config.qq?.workspaceTitle || '未设置');
  } else if (id === 'voice') {
    addCheck(checks, 'TTS 服务在线', Boolean(s.engine), s.ttsUrl || '');
    addCheck(checks, 'GSV 引擎已加载', s.engine?.loaded === true, s.engine?.error || (s.engine?.loaded ? 'loaded' : '未加载'));
    addCheck(checks, '语音运行时', s.runtimeReady === true, s.runtimeReady ? 'ready' : '未就绪');
    addCheck(checks, 'ASR 配置', core.config.voice?.asr?.enabled !== false, core.config.voice?.asr?.engine || 'auto');
    addCheck(checks, 'ASR 服务在线', s.asr?.healthy === true, s.asr?.healthy ? 'healthy' : (s.asr?.error || (s.asr?.enabled === false ? '未启用' : '未连接')));
    let venvPy = '';
    try {
      const voiceRuntimeDir = String(core.config.voice?.runtimeDir || '').trim();
      const cfgText = fs.readFileSync(voiceRuntimeDir ? path.resolve(core.dataDir, voiceRuntimeDir, '.venv-gsv', 'pyvenv.cfg') : dataPath(core.dataDir, 'runtime', 'voice-local', '.venv-gsv', 'pyvenv.cfg'), 'utf8');
      const home = (cfgText.split(/\r?\n/).find((l) => /^home\s*=/.test(l)) || '').replace(/^home\s*=\s*/, '').trim();
      venvPy = home ? path.join(home, 'python.exe') : '';
    } catch {}
    addCheck(checks, '语音 venv Python', Boolean(venvPy && fs.existsSync(venvPy)), venvPy || '未找到 pyvenv.cfg');
  } else if (id === 'bili') {
    addCheck(checks, 'B站配置', Boolean(core.bili?.config?.()), core.bili?.config?.()?.owner?.mid || '未加载');
      addCheck(checks, 'B站凭据', fs.existsSync(dataPath(core.dataDir, 'bili', 'credentials.json')), 'bili/credentials.json');
    const windows = Array.isArray(core.bili?.config?.()?.night?.windows) ? core.bili.config().night.windows : [];
    addCheck(checks, '作息窗口', windows.length > 0 || core.config.bili?.scheduler?.enabled !== true, `${windows.length} 个窗口`);
  } else if (id === 'pet') {
    addCheck(checks, 'vendor 桌宠 UI', s.vendorUi === true, s.vendorUi ? '已加载' : '未加载');
    addCheck(checks, '宠物配置', (s.pets?.length ?? 0) > 0, `${s.pets?.length ?? 0} 只宠物`);
    let hotkey = '';
    try {
      const petLog = fs.readFileSync(dataPath(core.dataDir, 'pet', 'logs.txt'), 'utf8');
      const lines = petLog.split(/\r?\n/).filter((l) => l.includes('voice hotkey Ctrl+Alt+Z registered='));
      hotkey = lines[lines.length - 1] || '';
    } catch {}
    addCheck(checks, '桌宠语音热键 Ctrl+Alt+Z', hotkey.includes('registered=true'), hotkey ? hotkey.slice(hotkey.indexOf('[dsh-pet]')) : '无热键注册日志');
    let petSession = '';
    try { petSession = String(readPetChatState(core)?.sessionId || ''); } catch {}
    addCheck(checks, '桌宠对话会话', Boolean(petSession), petSession || '未初始化');
  } else if (id === 'diary') {
    addCheck(checks, '日记数据', (s.entries ?? 0) > 0, `${s.entries ?? 0} 篇`, true);
    addCheck(checks, '自动生成时间', Boolean(core.config.diary?.time), core.config.diary?.time || '未设置');
  } else if (id === 'knowledge') {
    addCheck(checks, '词库可读', (s.entries ?? 0) > 0, `${s.entries ?? 0} 条`);
    addCheck(checks, '反馈联系方式', Boolean(core.config.knowledge?.feedbackContact), core.config.knowledge?.feedbackContact ? '已配置' : '未配置', true);
  } else if (id === 'memory') {
    addCheck(checks, '当前角色', Boolean(s.activeCharacter), s.activeCharacter?.name || '未加载');
    addCheck(checks, '记忆卡', (s.memoryRecords ?? 0) > 0, `${s.memoryRecords ?? 0} 条`);
  }
  return resultFor(id, id === 'voice', checks, { state: m.state });
}

export async function startModule(core, id) {
  if (id === 'snowluma') {
    const r = await ensureSnowLumaStarted(core.config.qq ?? {}, core.log);
    return { ...r, id, external: true, state: r.ok ? 'ready' : 'error', message: r.already ? 'SnowLuma 已在运行' : (r.ok ? '已拉起 SnowLuma' : r.error) };
  }
  if (!enabled(core, id)) return { ok: false, id, error: '模块已在全局设置中禁用' };
  if (id === 'voice') {
    if (!core.voice?.startEngine) return { ok: false, id, external: true, error: '语音模块尚未初始化' };
    const r = await core.voice.startEngine();
    return { ...r, id, external: true, state: r.ok ? 'ready' : 'error', message: r.already ? '语音模型已在运行' : (r.ok ? '已拉起语音模型' : (r.error || '拉起失败')) };
  }
  if (id === 'qq') {
    if (core.qq?.status?.().connected && core.qq?.needsReconnect?.() !== true) return { ok: true, id, already: true, message: 'QQ 已连接' };
    await core.reloadModule('qq');
    return { ok: getModule(core, 'qq')?.state === 'ready', id, state: getModule(core, 'qq')?.state, message: '已重新连接 QQ' };
  }
  if (id === 'pet') {
    if (getModule(core, 'pet')?.state === 'ready') return { ok: true, id, already: true, state: 'ready', message: '桌宠已在运行' };
    await core.reloadModule('pet');
    return { ok: getModule(core, 'pet')?.state === 'ready', id, state: getModule(core, 'pet')?.state, message: '已拉起 pet' };
  }
  if (id === 'bili') {
    await core.reloadModule(id);
    return { ok: getModule(core, id)?.state === 'ready', id, state: getModule(core, id)?.state, message: `已拉起 ${id}` };
  }
  return { ok: false, id, error: '该模块没有独立启动动作，请使用重新加载' };
}

export async function reloadModule(core, id) {
  if (id === 'snowluma') return startModule(core, id);
  if (!getModule(core, id)) return { ok: false, id, error: '未知模块' };
  if (!enabled(core, id)) return { ok: false, id, error: '模块已在全局设置中禁用' };
  await core.reloadModule(id);
  // 语音：init 里 autoStart 拉起 voxd 是后台任务，等它就绪（GSV 已在跑约 10s，冷启动约 30~40s）再返回，避免“重载后 pending”
  if (id === 'voice') {
    const deadline = Date.now() + 90000;
    while (Date.now() < deadline) {
      const cur = getModule(core, id);
      if (!cur || cur.state === 'ready' || cur.state === 'error' || cur.state === 'disabled') break;
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }
  const m = getModule(core, id);
  return { ok: m?.state === 'ready', id, state: m?.state, error: m?.error || null, message: '已重新加载' };
}

export async function checkAll(core) {
  const out = [];
  for (const id of MODULE_ORDER) {
    try { out.push(await checkModule(core, id)); }
    catch (error) { out.push({ ok: false, id, checks: [], error: String(error?.message ?? error) }); }
  }
  return out;
}

export async function startAll(core) {
  const out = [];
  for (const id of MODULE_ORDER) {
    try {
      out.push(RELOAD_ONLY.has(id) ? await reloadModule(core, id) : await startModule(core, id));
    } catch (error) {
      out.push({ ok: false, id, error: String(error?.message ?? error) });
    }
  }
  return out;
}

export async function restartAll(core) {
  const errors = [];
  for (const id of MODULE_ORDER) {
    // vendor 桌宠的 petApiDshwe 服务在同进程只能 provide 一次；
    // 重载 pet 会让 vendor apply 抛 "has been registered"，保留当前已加载 UI。
    if (id === 'pet') continue;
    try { await reloadModule(core, id); }
    catch (error) { errors.push({ id, error: String(error?.message ?? error) }); }
  }
  await new Promise((resolve) => setTimeout(resolve, 2000));
  const results = await startAll(core);
  return { results, errors };
}
