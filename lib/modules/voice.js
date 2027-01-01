import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { synthesizeToFile } from '../voice-tts.js';
import { createVoicePacks } from '../advanced/voice-packs.js';
import { clampVolumeDb, ensureGainedWav, resolveFfmpeg } from '../audio-gain.js';
import { createBackgroundScheduler } from '../background-scheduler.js';
import { dataPath } from '../paths.js';

function readVoiceDefaults(configPath) {
  try {
    const text = fs.readFileSync(configPath, 'utf8');
    const port = Number(/^\s*port\s*=\s*(\d+)/m.exec(text)?.[1] || 0);
    const voice = /^\s*default\s*=\s*"([^"]+)"/m.exec(text)?.[1] || '';
    return { port: port || 8765, voice };
  } catch {
    return { port: 8765, voice: '' };
  }
}

export function createVoiceModule({ fetchImpl = null } = {}) {
  const doFetch = fetchImpl || ((...args) => fetch(...args));
  let health = null;
  let error = null;
  let ttsUrl = 'http://127.0.0.1:8765';
  let defaultVoice = '';
  let background = null;
  let active = false;
  let runtimeDir = '';
  let runtimeReady = false;
  let autoStart = false;
  let ownedChild = null;
  let ownedByPlugin = false;
  let voicePacks = null;
  const voiceSendTimes = [];
  let asrUrl = 'http://127.0.0.1:8768/asr';
  let asrEnabled = true;
  let asrHealth = null;
  let asrError = '';
  let asrChild = null;
  let asrOwned = false;
  let asrStarting = false;
  let coreDirRef = '';
  let coreRef = null;

  function currentTtsUrl() { return String(coreRef?.config?.voice?.ttsUrl || ttsUrl).replace(/\/+$/, ''); }
  function currentDefaultVoice() { return String(coreRef?.config?.voice?.defaultVoice || defaultVoice || ''); }
  function currentVoiceVolumeDb() { return clampVolumeDb(coreRef?.config?.advanced?.socialV2?.voice?.volumeDb); }
  function currentAsrUrl() { return String(coreRef?.config?.voice?.asr?.url || asrUrl); }
  function currentAsrEnabled() { return coreRef?.config?.voice?.asr?.enabled !== false; }

  async function synthesizeVoice(text, opts = {}) {
    const raw = await synthesizeToFile({
      text,
      voice: opts.voice || currentDefaultVoice(),
      character: opts.character || '',
      style: opts.style ?? null,
      baseUrl: currentTtsUrl(),
      timeoutMs: opts.timeoutMs || 60000,
      leadSilenceMs: opts.leadSilenceMs ?? 500,
    outDir: dataPath(coreRef.dataDir, 'voice', 'cache'),
      fetchImpl: doFetch,
    });
    if (opts.raw === true) return raw;
    const explicit = opts.volumeDb !== undefined && opts.volumeDb !== null;
    const db = explicit ? clampVolumeDb(opts.volumeDb) : currentVoiceVolumeDb();
    if (db === 0) return raw;
    let gained;
    try {
      gained = ensureGainedWav(raw.path, db, resolveFfmpeg(coreRef));
    } catch (error) {
      throw new Error(`语音音量处理失败（${db > 0 ? '+' : ''}${db} dB）：${String(error?.message ?? error)}`);
    }
    return { ...raw, path: gained, volumeDb: db, rawPath: raw.path };
  }

  function asrOrigin() {
    try { return new URL(currentAsrUrl()).origin; } catch { return 'http://127.0.0.1:8768'; }
  }
  function asrPort() {
    try { return Number(new URL(currentAsrUrl()).port) || 8768; } catch { return 8768; }
  }
  async function probeAsr() {
    if (!active || !currentAsrEnabled()) return false;
    try {
      const res = await doFetch(`${asrOrigin()}/health`, { signal: AbortSignal.timeout(2000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const body = await res.json().catch(() => ({}));
      if (body?.ok === false) throw new Error('ASR health not ok');
      asrHealth = body;
      asrError = '';
      return true;
    } catch (err) {
      asrHealth = null;
      asrError = String(err?.message ?? err);
      return false;
    }
  }
  async function ensureAsrServer() {
    if (!active || !currentAsrEnabled()) return { ok: false, disabled: true };
    if (asrHealth) return { ok: true, already: true };
    if (asrStarting || (asrChild && !asrChild.killed)) return { ok: true, starting: true };
    const script = path.join(coreDirRef, 'tools', 'voice-input', 'asr-server.py');
    const py = path.join(runtimeDir, '.venv-gsv', 'Scripts', 'python.exe');
    if (!fs.existsSync(script)) { asrError = `缺少 ${script}`; return { ok: false, error: asrError }; }
    if (!fs.existsSync(py)) { asrError = `缺少 ${py}`; return { ok: false, error: asrError }; }
    asrStarting = true;
    try {
      const logDir = path.join(runtimeDir, 'logs');
      fs.mkdirSync(logDir, { recursive: true });
      const outFile = path.join(logDir, 'asr-server.out.log');
      const errFile = path.join(logDir, 'asr-server.err.log');
      const outFd = fs.openSync(outFile, 'a');
      const errFd = fs.openSync(errFile, 'a');
      const asrDevice = String(coreRef?.config?.voice?.asr?.device || 'auto');
      const child = spawn(py, [script, '--port', String(asrPort())], { cwd: path.dirname(script), windowsHide: true, stdio: ['ignore', outFd, errFd], env: { ...process.env, ASR_DEVICE: asrDevice } });
      fs.closeSync(outFd); fs.closeSync(errFd);
      asrChild = child; asrOwned = true; asrStarting = false;
      child.on('exit', (code) => { if (asrChild === child) asrChild = null; asrHealth = null; if (code !== 0) asrError = `ASR 服务退出 ${code}`; });
      child.on('error', (err) => { asrError = String(err?.message ?? err); asrStarting = false; });
      for (let i = 0; i < 60 && active && asrChild === child; i += 1) {
        await new Promise((resolve) => setTimeout(resolve, 1000));
        if (await probeAsr()) break;
      }
      return { ok: Boolean(asrHealth), starting: !asrHealth };
    } catch (err) {
      asrStarting = false;
      asrError = String(err?.message ?? err);
      return { ok: false, error: asrError };
    }
  }
  function stopAsrServer() {
    if (asrChild?.pid) {
      try { spawn('taskkill', ['/PID', String(asrChild.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }).unref(); } catch {}
    }
    asrChild = null; asrHealth = null; asrOwned = false;
  }

  async function probe() {
    if (!active) return;
    try {
      const res = await doFetch(`${currentTtsUrl()}/v1/health`, { signal: AbortSignal.timeout(1500) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      health = await res.json();
      error = null;
    } catch (err) {
      health = null;
      error = String(err?.message ?? err);
    }
  }

  async function startEngine() {
    if (health) return { ok: true, already: true };
    if (!runtimeReady) return { ok: false, error: '新插件数据目录没有 voice 运行时，请先导入 runtime/voice-local。' };
    if (ownedChild) return { ok: true, starting: true };
    try {
      const child = spawn('cmd', ['/c', 'run.bat'], { cwd: runtimeDir, windowsHide: true, stdio: 'ignore', detached: false });
      ownedChild = child;
      ownedByPlugin = true;
      child.on('exit', () => {
        if (ownedChild === child) ownedChild = null;
        void probe();
      });
        for (let i = 0; i < 40 && active; i += 1) {
          await new Promise((resolve) => setTimeout(resolve, 500));
          await probe();
          if (health) break;
        }
        return { ok: Boolean(health), starting: !health };
    } catch (err) {
      error = String(err?.message ?? err);
      return { ok: false, error };
    }
  }

  async function stopEngine() {
    if (!ownedByPlugin) return { ok: true, skipped: true, reason: '语音引擎不是本插件启动的' };
    if (ownedChild?.pid) {
      try { spawn('taskkill', ['/PID', String(ownedChild.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }).unref(); } catch {}
      ownedChild = null;
    }
    const stopBat = path.join(runtimeDir, 'stop.bat');
    if (fs.existsSync(stopBat)) {
      try { spawn('cmd', ['/c', 'stop.bat'], { cwd: runtimeDir, windowsHide: true, stdio: 'ignore' }).unref(); } catch {}
    }
    ownedByPlugin = false;
    health = null;
    return { ok: true, stopped: true };
  }

  return {
    id: 'voice',
    title: '语音模型',
    external: true,
    description: '本地 TTS/ASR 进程管理、语音发送；语音失败自动降级为文字。',
    settings: [
      { key: 'modules.voice.enabled', label: '启用语音', kind: 'switch' },
      { key: 'voice.autoStart', label: '语音引擎随插件启停', kind: 'switch' },
      { key: 'voice.ttsUrl', label: 'TTS 服务地址', kind: 'text' },
      { key: 'voice.runtimeDir', label: '语音运行时目录（留空 = runtime/voice-local）', kind: 'text' },
      { key: 'voice.asr.enabled', label: '启用入站语音转写', kind: 'switch' },
      { key: 'voice.asr.engine', label: 'ASR 引擎（auto / qq / local）', kind: 'text' },
      { key: 'voice.asr.url', label: '本地 ASR 地址', kind: 'text' },
      { key: 'voice.asr.device', label: 'ASR 运行设备（auto / cuda / cpu）', kind: 'text' },
    ],
    async init(core) {
      if (core.config.modules?.voice?.enabled === false) return () => {};
      coreRef = core;
      const configPath = dataPath(core.dataDir, 'voice', 'config.toml');
      const defaults = readVoiceDefaults(configPath);
      coreDirRef = core.dataDir;
      const configuredRuntimeDir = String(core.config.voice?.runtimeDir || '').trim();
      runtimeDir = configuredRuntimeDir ? path.resolve(core.dataDir, configuredRuntimeDir) : dataPath(core.dataDir, 'runtime', 'voice-local');
      runtimeReady = fs.existsSync(path.join(runtimeDir, 'run.bat'));
      autoStart = core.config.voice?.autoStart === true;
      ttsUrl = String(core.config.voice?.ttsUrl || `http://127.0.0.1:${defaults.port}`).replace(/\/+$/, '');
      defaultVoice = String(core.config.voice?.defaultVoice || defaults.voice || '');
      active = true;
      await probe();
      background = createBackgroundScheduler({ core, log: core.log, owner: 'voice' });
      background.every('voice:probe', 30000, async () => {
        await probe();
        const ok = await probeAsr();
        if (!ok && autoStart) void ensureAsrServer();
      }, { gate: false, timeoutMs: 45 * 1000 });
      asrUrl = String(core.config.voice?.asr?.url || 'http://127.0.0.1:8768/asr');
      asrEnabled = core.config.voice?.asr?.enabled !== false;
      if (asrEnabled) void probeAsr().then((ok) => { if (!ok && autoStart) void ensureAsrServer(); });
      core.voice = {
        status: () => ({ health, ttsUrl: currentTtsUrl(), voice: currentDefaultVoice(), error, runtimeReady, autoStart, owned: ownedByPlugin, asr: { enabled: currentAsrEnabled(), healthy: Boolean(asrHealth), health: asrHealth, error: asrError || null, owned: asrOwned } }),
        listVoices: async () => {
          try {
            const res = await doFetch(`${currentTtsUrl()}/v1/voices`, { signal: AbortSignal.timeout(3000) });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const body = await res.json().catch(() => ({}));
            const voices = (Array.isArray(body?.voices) ? body.voices : [])
              .map((v) => ({ id: String(v?.id ?? '').trim(), desc: String(v?.desc ?? '') }))
              .filter((v) => v.id);
            return { ok: true, voices, default: String(body?.default ?? ''), current: String(currentDefaultVoice() || body?.default || '') };
          } catch (error) {
            return { ok: false, voices: [], default: '', current: String(currentDefaultVoice() || ''), error: String(error?.message ?? error) };
          }
        },
        startEngine,
        stopEngine,
        synthesize: synthesizeVoice,
        volumeDb: () => currentVoiceVolumeDb(),
        packs: () => voicePacks,
        selfTest: async (text = '语音自检，你好呀。') => {
          try {
            const audio = await core.voice.synthesize(text);
            const bytes = (() => { try { return fs.statSync(audio.path).size; } catch { return 0; } })();
            return { ok: true, path: audio.path, durationMs: audio.durationMs ?? 0, bytes };
          } catch (err) { return { ok: false, error: String(err?.message ?? err) }; }
        },
        testPack: async (id, opts = {}) => {
          if (!voicePacks?.test) return { ok: false, error: 'voice-packs 管理器未就绪' };
          try { return await voicePacks.test(id, opts); } catch (err) { return { ok: false, error: String(err?.message ?? err) }; }
        },
        canSend: ({ key = '', userId = '', isOwner = false } = {}) => {
          const v = core.config.advanced?.socialV2?.voice ?? {};
          if (v.enabled === false) return { ok: false, error: '语音发送已关闭' };
          const tr = v.trigger ?? {};
          const [kind, id] = String(key).split(':');
          if (tr.who === 'owner' && !isOwner) return { ok: false, error: '语音触发规则：仅主人可触发' };
          if (Array.isArray(tr.groups) && tr.groups.length && kind === 'group' && !tr.groups.map(String).includes(String(id))) return { ok: false, error: '语音触发规则：该群不在允许列表' };
          if (Array.isArray(tr.members) && tr.members.length && !tr.members.map(String).includes(String(userId))) return { ok: false, error: '语音触发规则：该成员不在允许列表' };
          const now = Date.now();
          const minute = voiceSendTimes.filter((t) => now - t < 60000).length;
          const hour = voiceSendTimes.filter((t) => now - t < 3600000).length;
          if (v.maxPerMinute > 0 && minute >= Number(v.maxPerMinute)) return { ok: false, error: '语音触发规则：每分钟上限' };
          if (v.maxPerHour > 0 && hour >= Number(v.maxPerHour)) return { ok: false, error: '语音触发规则：每小时上限' };
          return { ok: true };
        },
        recordSend: () => { voiceSendTimes.push(Date.now()); while (voiceSendTimes.length > 200) voiceSendTimes.shift(); },
      };
      try {
      voicePacks = createVoicePacks({ voicePacks: { dir: dataPath(core.dataDir, 'runtime') } });
      } catch (err) {
        voicePacks = null;
        core.log(`[voice] voice pack manager init failed: ${String(err?.message ?? err)}`);
      }
      if (autoStart && !health) void startEngine();
      if (autoStart && currentAsrEnabled()) void ensureAsrServer();
      return () => {
        active = false;
        if (background) background.stop();
        background = null;
        void stopEngine();
        stopAsrServer();
        voicePacks = null;
        coreRef = null;
        core.voice = null;
      };
    },
    status(core) {
      if (core.config.modules?.voice?.enabled === false) return { state: 'disabled' };
      const gsv = health?.engines?.find?.((e) => e.name === 'gsv');
      if (health) {
        return {
          state: gsv?.loaded ? 'ready' : 'pending',
          ttsUrl: currentTtsUrl(),
          voice: currentDefaultVoice(),
          engine: gsv ? { name: 'gsv', loaded: Boolean(gsv.loaded), error: gsv.error ?? null } : null,
          queue: health.queue ?? null,
          runtimeReady,
          autoStart,
          owned: ownedByPlugin,
          asr: { enabled: currentAsrEnabled(), healthy: Boolean(asrHealth), error: asrError || null, owned: asrOwned },
          backgroundTasks: background?.status?.() ?? [],
          detail: gsv?.loaded
            ? (runtimeReady ? '本地语音服务在线；语音引擎运行时已就绪，可由本插件启停。' : '本地语音服务在线；新数据目录尚无语音运行时，暂不能由本插件自启。')
            : '语音服务在线但 GSV 引擎尚未加载。',
        };
      }
      return {
        state: 'pending',
        ttsUrl: currentTtsUrl(),
        voice: currentDefaultVoice(),
        error: error || null,
        runtimeReady,
        autoStart,
        owned: ownedByPlugin,
        asr: { enabled: currentAsrEnabled(), healthy: Boolean(asrHealth), error: asrError || null, owned: asrOwned },
        backgroundTasks: background?.status?.() ?? [],
        detail: '本地语音服务未连接；需要启动语音引擎或导入运行时。',
      };
    },
  };
}
