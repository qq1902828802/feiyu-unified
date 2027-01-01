import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import { spawn } from 'node:child_process';

function portOf(url, fallback) {
  try { const u = new URL(url); return Number(u.port) || fallback; } catch { return fallback; }
}

function waitPort(port, timeoutMs) {
  return new Promise((resolve) => {
    const deadline = Date.now() + timeoutMs;
    const attempt = () => {
      const sock = net.connect({ host: '127.0.0.1', port });
      let done = false;
      const finish = (ok) => {
        if (done) return;
        done = true;
        try { sock.destroy(); } catch {}
        if (ok) resolve(true);
        else if (Date.now() >= deadline) resolve(false);
        else setTimeout(attempt, 500);
      };
      sock.once('connect', () => finish(true));
      sock.once('error', () => finish(false));
      sock.setTimeout(800, () => finish(false));
    };
    attempt();
  });
}

export function readSnowLumaWebui(cfg = {}) {
  const home = String(cfg.snowlumaHome ?? '').trim();
  let host = '127.0.0.1';
  let port = 0;
  if (home) {
    for (const rel of [['config', 'runtime.json'], ['app', 'config', 'runtime.json']]) {
      try {
        const runtime = JSON.parse(fs.readFileSync(path.join(home, ...rel), 'utf8'));
        if (Number(runtime?.webuiPort) > 0) port = Number(runtime.webuiPort);
        const runtimeHost = String(runtime?.webuiHost ?? '').trim();
        if (runtimeHost && runtimeHost !== '0.0.0.0' && runtimeHost !== '::') host = runtimeHost;
        if (port > 0) break;
      } catch {}
    }
  }
  if (!port) port = 5099;
  return { host, port };
}

export function getSnowLumaWebuiUrl(cfg = {}) {
  const { host, port } = readSnowLumaWebui(cfg);
  return `http://${host}:${port}/`;
}

let ensureInFlight = null;
export function ensureSnowLumaStarted(cfg, log = () => {}) {
  if (ensureInFlight) return ensureInFlight;
  ensureInFlight = ensureSnowLumaStartedInner(cfg, log).finally(() => { ensureInFlight = null; });
  return ensureInFlight;
}

async function ensureSnowLumaStartedInner(cfg, log = () => {}) {
  const home = cfg.snowlumaHome;
  if (!home) return { ok: false, error: '未配置 SnowLuma 目录' };
  const script = path.join(home, 'index.mjs');
  const exe = cfg.snowlumaLauncher || path.join(home, 'node.exe');
  const webui = readSnowLumaWebui(cfg);
  // DSH 刚重启时旧 SnowLuma 可能正忙于清理大量断开的连接，给 5 秒判活窗口，避免误判后又 spawn 一组。
  const up = await waitPort(webui.port, 5000);
  if (up) return { ok: true, already: true };
  if (!fs.existsSync(script) || !fs.existsSync(exe)) {
    return { ok: false, error: `SnowLuma 文件不存在：${!fs.existsSync(exe) ? exe : script}` };
  }
  try {
    const hiddenVbs = path.join(home, 'start-hidden.vbs');
    const child = fs.existsSync(hiddenVbs)
      ? spawn('wscript.exe', [hiddenVbs], { cwd: home, windowsHide: true, stdio: 'ignore', detached: true })
      : spawn(exe, [script], { cwd: home, windowsHide: true, stdio: 'ignore', detached: true });
    child.unref();
    log('[qq] started SnowLuma runtime');
    const ready = await waitPort(webui.port, 30000);
    return ready ? { ok: true, started: true, webuiPort: webui.port } : { ok: false, error: 'SnowLuma 启动后 WebUI 端口未就绪' };
  } catch (error) {
    return { ok: false, error: String(error?.message ?? error) };
  }
}

export function createSnowLumaAdapter({ config, log = () => {}, onEvent = () => {}, onOpen = () => {}, onClose = () => {} }) {
  let client = null;
  let connected = false;
  let lastError = '';
  let startPromise = null;
  let reconnectPromise = null;
  const getConfig = () => (typeof config === 'function' ? config() : config) ?? {};

  async function startInner() {
    const cfg = getConfig();
    if (cfg.autoStartSnowLuma !== false && cfg.snowlumaHome) {
      const launched = await ensureSnowLumaStarted(cfg, log);
      if (!launched.ok) log(`[qq] SnowLuma launch failed: ${launched.error}`);
    }
    const sdk = await import(new URL('../../vendor/snowluma-sdk/dist/index.js', import.meta.url).href);
    try { client?.close?.(1000, 'surfcore-unified-restart'); } catch {}
    client = new sdk.SnowLumaWebSocketClient({
      url: cfg.wsUrl || 'ws://127.0.0.1:3001',
      accessToken: cfg.accessToken || undefined,
      reconnect: true,
    });
    client.on('open', () => {
      connected = true;
      lastError = '';
      log(`[qq] SnowLuma connected: ${cfg.wsUrl || 'ws://127.0.0.1:3001'}`);
      try { onOpen(); } catch {}
    });
    client.on('close', (...args) => {
      connected = false;
      log(`[qq] SnowLuma closed: ${args.map((x) => String(x)).join(' ')}`);
      try { onClose(); } catch {}
    });
    client.onEvent((event) => {
      try { onEvent(event); } catch (error) { log(`[qq] event handler error: ${String(error?.message ?? error)}`); }
    });
    try {
      await client.connect();
    } catch (error) {
      lastError = String(error?.message ?? error);
      log(`[qq] SnowLuma connect failed: ${lastError}`);
      // The SDK owns reconnect; a failed first connect is a normal startup state.
    }
    return connected;
  }

  async function start() {
    if (startPromise) return startPromise;
    startPromise = startInner().finally(() => { startPromise = null; });
    return startPromise;
  }

  async function reconnect() {
    if (connected) return true;
    if (reconnectPromise) return reconnectPromise;
    reconnectPromise = (async () => {
      if (!client) return start();
      try {
        await client.connect();
      } catch (error) {
        lastError = String(error?.message ?? error);
      }
      return connected;
    })().finally(() => { reconnectPromise = null; });
    return reconnectPromise;
  }

  function assertConnected() {
    if (!client) throw new Error('SnowLuma adapter not started');
  }

  async function request(action, params) {
    assertConnected();
    const res = await client.request(action, params);
    if (res && typeof res === 'object' && res.status && res.status !== 'ok') {
      throw new Error(`SnowLuma ${action} failed: ${res.wording || res.retcode || res.status}`);
    }
    return res?.data ?? res;
  }

  return {
    async start() { return start(); },
    reconnect,
    request,
    async sendPrivate(userId, text, replyTo = null) {
      const message = [];
      if (replyTo) message.push({ type: 'reply', data: { id: String(replyTo) } });
      message.push({ type: 'text', data: { text: String(text) } });
      return request('send_private_msg', {
        user_id: Number(userId),
        message,
      });
    },
    async sendGroup(groupId, text, replyTo = null) {
      const message = [];
      if (replyTo) message.push({ type: 'reply', data: { id: String(replyTo) } });
      message.push({ type: 'text', data: { text: String(text) } });
      return request('send_group_msg', {
        group_id: Number(groupId),
        message,
      });
    },
    async sendPrivateRecord(userId, file) {
      return request('send_private_msg', {
        user_id: Number(userId),
        message: [{ type: 'record', data: { file: String(file) } }],
      });
    },
    async sendGroupRecord(groupId, file) {
      return request('send_group_msg', {
        group_id: Number(groupId),
        message: [{ type: 'record', data: { file: String(file) } }],
      });
    },
    async sendPrivateFile(userId, file, name = '') {
      const fileName = String(name || path.basename(String(file)) || 'file');
      return request('upload_private_file', {
        user_id: Number(userId),
        file: String(file),
        name: fileName,
        upload_file: true,
      });
    },
    async sendGroupFile(groupId, file, name = '') {
      const fileName = String(name || path.basename(String(file)) || 'file');
      const uploaded = await request('upload_group_file', {
        group_id: Number(groupId),
        file: String(file),
        name: fileName,
        folder: '/',
        upload_file: true,
      });
      const fileId = uploaded?.file_id ?? uploaded?.fileId;
      if (!fileId) throw new Error('SnowLuma upload_group_file returned no file_id');
      return request('send_group_msg', {
        group_id: Number(groupId),
        message: [{ type: 'file', data: { file_id: String(fileId), name: fileName } }],
      });
    },
    async sendPrivatePoke(userId) {
      return request('send_poke', { user_id: Number(userId) });
    },
    async sendGroupPoke(groupId, userId) {
      return request('group_poke', { group_id: Number(groupId), user_id: Number(userId) });
    },
    async getStatus() {
      try { return await request('get_status', {}); } catch (error) { lastError = String(error?.message ?? error); return null; }
    },
    stop() {
      try { client?.close?.(1000, 'surfcore-unified-stop'); } catch {}
      client = null;
      connected = false;
    },
    status() {
      return { connected, lastError: lastError || null, url: getConfig().wsUrl || 'ws://127.0.0.1:3001' };
    },
  };
}
