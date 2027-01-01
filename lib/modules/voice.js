import fs from 'node:fs';
import path from 'node:path';
import { execFile, spawn } from 'node:child_process';
import { synthesizeToFile } from '../voice-tts.js';
import { createVoicePacks } from '../advanced/voice-packs.js';
import { clampVolumeDb, ensureGainedWav, resolveFfmpeg } from '../audio-gain.js';
import { createBackgroundScheduler } from '../background-scheduler.js';
import { dataPath, voiceRuntimeDir } from '../paths.js';

function readVoiceDefaults(configPath) {
  try {
    const text = fs.readFileSync(configPath, 'utf8');
    const port = Number(/^\s*port\s*=\s*(\d+)/m.exec(text)?.[1] || 0);
    const voice = /^\s*default\s*=\s*"([^"]+)"/m.exec(text)?.[1] || '';
    const gsvUrl = /^\s*gsv_url\s*=\s*"([^"]+)"/m.exec(text)?.[1] || '';
    return { port: port || 8765, voice, gsvUrl };
  } catch {
    return { port: 8765, voice: '', gsvUrl: '' };
  }
}

/** 跑一段只读 PowerShell 查询（拿不到结果就返回空串，调用方自行回退）。 */
function psQuery(script, timeoutMs = 8000) {
  return new Promise((resolve) => {
    try {
      execFile('powershell', ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true, timeout: timeoutMs, encoding: 'utf8' }, (err, stdout) => {
        resolve(err ? '' : String(stdout ?? ''));
      });
    } catch { resolve(''); }
  });
}

const VOICE_LOG_MAX_BYTES = 5 * 1024 * 1024;

/** 启动时轮转：超过 5MB 就备份成 .1（只留一份旧文件）。 */
function rotateIfLarge(file, maxBytes = VOICE_LOG_MAX_BYTES) {
  try {
    if (!fs.existsSync(file)) return;
    if (fs.statSync(file).size <= maxBytes) return;
    const backup = `${file}.1`;
    try { fs.rmSync(backup, { force: true }); } catch {}
    fs.renameSync(file, backup);
  } catch {}
}

/** 打开语音进程的 stdout/stderr 日志（追加写 + 启动时轮转），返回供 spawn 继承的 fd。 */
function openVoiceLogs(dir, outName, errName) {
  try {
    fs.mkdirSync(dir, { recursive: true });
    const outFile = path.join(dir, outName);
    const errFile = path.join(dir, errName);
    rotateIfLarge(outFile);
    rotateIfLarge(errFile);
    return { outFd: fs.openSync(outFile, 'a'), errFd: fs.openSync(errFile, 'a'), outFile, errFile };
  } catch { return null; }
}

function closeVoiceLogs(logs) {
  if (!logs) return;
  try { fs.closeSync(logs.outFd); } catch {}
  try { fs.closeSync(logs.errFd); } catch {}
}

export function createVoiceModule({ fetchImpl = null, spawnImpl = null, psQueryImpl = null, probeIntervalMs = 30000, restartBackoffMs = 60000 } = {}) {
  const doFetch = fetchImpl || ((...args) => fetch(...args));
  const doSpawn = spawnImpl || spawn;
  const doPsQuery = psQueryImpl || psQuery;
  let health = null;
  let error = null;
  let ttsUrl = 'http://127.0.0.1:8765';
  let gsvUrl = 'http://127.0.0.1:9880';
  let gsvProbeOk = null;
  let gsvError = '';
  let gsvChild = null;
  let defaultVoice = '';
  let background = null;
  let active = false;
  let runtimeDir = '';
  let runtimeReady = false;
  let autoStart = false;
  let ownedChild = null;
  let ownedRootPid = 0;
  let ownedByPlugin = false;
  let probeFailures = 0;
  let restartAttempts = 0;
  let nextRestartAllowedAt = 0;
  let watchdogPaused = false;
  let restarting = false;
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
      const logs = openVoiceLogs(path.join(runtimeDir, 'logs'), 'asr-server.out.log', 'asr-server.err.log');
      if (!logs) throw new Error('无法打开 ASR 日志文件');
      const asrDevice = String(coreRef?.config?.voice?.asr?.device || 'auto');
      const child = doSpawn(py, [script, '--port', String(asrPort())], { cwd: path.dirname(script), windowsHide: true, stdio: ['ignore', logs.outFd, logs.errFd], env: { ...process.env, ASR_DEVICE: asrDevice } });
      closeVoiceLogs(logs);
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
      try { doSpawn('taskkill', ['/PID', String(asrChild.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }).unref(); } catch {}
    }
    asrChild = null; asrHealth = null; asrOwned = false;
  }

  async function probe(force = false) {
    if (!active && !force) return;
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

  /** GSV（9880）独立探测：voxd 的 engines[].loaded 只在启动时设置一次，GSV 中途挂掉不会反映在 /v1/health 里。 */
  async function probeGsv() {
    if (!active) return false;
    try {
      const res = await doFetch(`${gsvUrl}/docs`, { signal: AbortSignal.timeout(2500) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      try { await res.body?.cancel?.(); } catch {}
      gsvProbeOk = true;
      gsvError = '';
      return true;
    } catch (err) {
      gsvProbeOk = false;
      gsvError = String(err?.message ?? err);
      return false;
    }
  }

  /** 当前配置是否用 GSV 引擎（voxd 的 engines 列表里有没有 gsv）。 */
  function gsvExpected() {
    return Boolean(health?.engines?.some?.((e) => e.name === 'gsv'));
  }

  function gsvReady() {
    if (!gsvExpected()) return true;
    if (gsvProbeOk === true) return true;
    if (gsvProbeOk === false) return false;
    const gsv = health?.engines?.find?.((e) => e.name === 'gsv');
    return Boolean(gsv?.loaded);
  }

  function ttsPort() {
    try { return Number(new URL(currentTtsUrl()).port) || 8765; } catch { return 8765; }
  }

  /**
   * 找出本插件拉起的 run.bat 进程树里的 voxd 进程。
   * 注意：run.bat 会用 `start "" /b gsv.bat` 把 GSV（9880）也挂在同一棵进程树下，
   * 所以不能对 run.bat 做 taskkill /T，否则会把 GSV 一起带走。
   */
  async function findOwnedVoxdPids(rootPid) {
    const port = ttsPort();
    const ps = [
      `$root=${Number(rootPid)};`,
      `$port=${Number(port) || 8765};`,
      `$all=Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,CommandLine;`,
      `$by=@{}; foreach($p in $all){ $by[[int]$p.ProcessId]=$p };`,
      `function IsUnder($p){ $cur=$p; $depth=0; while($cur -and $depth -lt 16){ if([int]$cur.ParentProcessId -eq $root){ return $true }; $cur=$by[[int]$cur.ParentProcessId]; $depth++ }; return $false };`,
      `$hits=@(); foreach($p in $all){ if((IsUnder $p) -and ($p.CommandLine -match 'voxd')){ $hits+=[int]$p.ProcessId } };`,
      `if($hits.Count -eq 0){ $c=Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1; if($c){ $lp=$by[[int]$c.OwningProcess]; if($lp -and (IsUnder $lp)){ $hits+=[int]$c.OwningProcess } } };`,
      `$hits -join ','`
    ].join(' ');
    const out = (await doPsQuery(ps)).trim();
    return out.split(',').map((s) => Number(s.trim())).filter((n) => Number.isInteger(n) && n > 0);
  }

  async function killOwnedEngine(waitMs = 8000) {
    const rootPid = ownedChild?.pid || ownedRootPid;
    if (!ownedByPlugin || !rootPid) return;
    const voxdPids = await findOwnedVoxdPids(rootPid);
    for (const pid of voxdPids) {
      // /T 只作用于 voxd 自身（launcher → 真正监听端口的子进程），不会碰到 gsv.bat / GSV
      try { doSpawn('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }).unref(); } catch {}
    }
    const deadline = Date.now() + waitMs;
    while (Date.now() < deadline && ownedChild && ownedChild.pid === rootPid) await new Promise((resolve) => setTimeout(resolve, 250));
    if (ownedChild?.pid === rootPid) {
      // run.bat 自己还没退出（例如停在 pause / 端口检测）：只结束它本身，不带 /T，保留 gsv.bat/GSV
      try { doSpawn('taskkill', ['/PID', String(rootPid), '/F'], { windowsHide: true, stdio: 'ignore' }).unref(); } catch {}
      ownedChild = null;
    }
    ownedChild = null;
    ownedRootPid = 0;
    ownedByPlugin = false;
    const hDeadline = Date.now() + 5000;
    while (Date.now() < hDeadline) {
      await probe(true);
      if (!health) break;
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }

  /** 只拉起 GSV（gsv.bat），不动 voxd；GSV 加载约 30~40 秒，后续探测确认。 */
  async function startGsv() {
    const bat = path.join(runtimeDir, 'gsv.bat');
    if (!fs.existsSync(bat)) return { ok: false, error: `缺少 ${bat}` };
    try {
      // 日志由 gsv.bat 自己重定向到 logs/gsv/api.out.log|api.err.log（不能同时把同一文件作为继承句柄传入，否则重定向打开会冲突）
      // 注意不能用 detached:true：Windows 下 DETACHED_PROCESS 会让批处理内的 >> 重定向丢输出
      const child = doSpawn('cmd', ['/c', 'gsv.bat'], { cwd: runtimeDir, windowsHide: true, detached: false, stdio: 'ignore' });
      gsvChild = child;
      child.on('exit', () => { if (gsvChild === child) gsvChild = null; });
      child.unref?.();
      return { ok: true, starting: true };
    } catch (err) {
      return { ok: false, error: String(err?.message ?? err) };
    }
  }

  /**
   * 看门狗：
   * - voxd（8765）连续 3 次探测失败（约 90 秒）→ 重启 voxd（run.bat 会按需拉起 GSV）；
   * - voxd 在线但 GSV（9880）不可用 → 连续 3 次后只拉起 gsv.bat，不重启 voxd；
   * - 每次失败隔 1 分钟再试；连续 3 次仍失败则暂停并在 status.error 报错。
   */
  async function maybeAutoRestartEngine() {
    if (!active || !autoStart || !runtimeReady) return;
    const now = Date.now();
    if (health && gsvReady()) { probeFailures = 0; restartAttempts = 0; watchdogPaused = false; return; }
    if (restarting) return;
    probeFailures += 1;
    if (probeFailures < 3) return;
    if (now < nextRestartAllowedAt) return;
    if (restartAttempts >= 3) {
      if (!watchdogPaused) {
        watchdogPaused = true;
        error = `${error || (health ? (gsvError || 'GSV 引擎不可用') : 'TTS 服务不可用')}（已自动重启 3 次仍失败，暂停自动重启；重载语音模块或手动拉起可恢复）`;
        coreRef?.log?.('[voice] 自动重启已连续失败 3 次，暂停自动重启');
      }
      return;
    }
    restarting = true;
    probeFailures = 0;
    restartAttempts += 1;
    nextRestartAllowedAt = now + Math.max(0, Number(restartBackoffMs) || 0);
    try {
      if (health && !gsvReady()) {
        coreRef?.log?.(`[voice] GSV 引擎不可用，自动拉起 gsv（第 ${restartAttempts}/3 次）`);
        const r = await startGsv();
        coreRef?.log?.(`[voice] 自动拉起 GSV${r.ok ? '成功' : `失败：${r.error || '未知错误'}`}`);
      } else {
        coreRef?.log?.(`[voice] TTS 服务连续不可用，自动重启 voxd（第 ${restartAttempts}/3 次）`);
        if (ownedByPlugin && (ownedChild || ownedRootPid)) await killOwnedEngine(8000);
        const r = await startEngine();
        coreRef?.log?.(`[voice] 自动重启${r.ok ? '成功' : `失败：${r.error || '未知错误'}`}`);
      }
    } finally {
      restarting = false;
    }
  }

  async function startEngine() {
    if (health && gsvReady()) return { ok: true, already: true };
    if (!runtimeReady) return { ok: false, error: '新插件数据目录没有 voice 运行时，请先导入 runtime/voice-local。' };
    if (health && !gsvReady()) {
      const r = await startGsv();
      return r.ok ? { ok: true, starting: true } : r;
    }
    if (ownedChild) return { ok: true, starting: true };
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      try {
        const logs = openVoiceLogs(path.join(runtimeDir, 'logs'), 'voxd.out.log', 'voxd.err.log');
        const child = doSpawn('cmd', ['/c', 'run.bat'], { cwd: runtimeDir, windowsHide: true, detached: false, stdio: logs ? ['ignore', logs.outFd, logs.errFd] : 'ignore' });
        closeVoiceLogs(logs);
        ownedChild = child;
        ownedRootPid = child.pid || 0;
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
        if (health) return { ok: true, starting: false };
        if (ownedChild) return { ok: true, starting: true };
        // run.bat 已退出但服务没起来（常见：旧 voxd 端口还没释放，run.bat 误判已在运行）→ 重试一次
        if (attempt === 1) coreRef?.log?.('[voice] run.bat 已退出但 TTS 未就绪，重试启动一次');
      } catch (err) {
        error = String(err?.message ?? err);
        if (attempt === 2) return { ok: false, error };
      }
    }
    return { ok: Boolean(health), starting: !health, ...(health ? {} : { error: error || 'TTS 服务未就绪' }) };
  }

  async function stopEngine() {
    if (!ownedByPlugin) return { ok: true, skipped: true, reason: '语音引擎不是本插件启动的' };
    // 只关本插件启动的 voxd 进程树；GSV 引擎（9880，约 1.5GB 显存）保留，下次发语音更快
    await killOwnedEngine(8000);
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
      runtimeDir = voiceRuntimeDir(core.dataDir, core.config);
      runtimeReady = fs.existsSync(path.join(runtimeDir, 'run.bat'));
      const runtimeDefaults = runtimeReady ? readVoiceDefaults(path.join(runtimeDir, 'config.toml')) : { port: 0, voice: '', gsvUrl: '' };
      autoStart = core.config.voice?.autoStart === true;
      ttsUrl = String(core.config.voice?.ttsUrl || `http://127.0.0.1:${runtimeDefaults.port || defaults.port}`).replace(/\/+$/, '');
      gsvUrl = String(runtimeDefaults.gsvUrl || defaults.gsvUrl || 'http://127.0.0.1:9880').replace(/\/+$/, '');
      defaultVoice = String(core.config.voice?.defaultVoice || runtimeDefaults.voice || defaults.voice || '');
      health = null; error = null;
      probeFailures = 0; restartAttempts = 0; nextRestartAllowedAt = 0; watchdogPaused = false; restarting = false;
      gsvProbeOk = null; gsvError = ''; gsvChild = null;
      active = true;
      await probe();
      void probeGsv();
      background = createBackgroundScheduler({ core, log: core.log, owner: 'voice' });
      background.every('voice:probe', Math.max(1000, Number(probeIntervalMs) || 30000), async () => {
        await probe();
        await probeGsv();
        const ok = await probeAsr();
        if (!ok && autoStart) void ensureAsrServer();
        await maybeAutoRestartEngine();
      }, { gate: false, timeoutMs: 45 * 1000 });
      asrUrl = String(core.config.voice?.asr?.url || 'http://127.0.0.1:8768/asr');
      asrEnabled = core.config.voice?.asr?.enabled !== false;
      if (asrEnabled) void probeAsr().then((ok) => { if (!ok && autoStart) void ensureAsrServer(); });
      core.voice = {
        status: () => ({ health, ttsUrl: currentTtsUrl(), voice: currentDefaultVoice(), error, runtimeReady, autoStart, owned: ownedByPlugin, watchdog: { probeFailures, restartAttempts, paused: watchdogPaused, nextRestartAt: nextRestartAllowedAt }, gsv: { url: gsvUrl, ok: gsvProbeOk, ready: gsvReady(), error: gsvError || null }, asr: { enabled: currentAsrEnabled(), healthy: Boolean(asrHealth), health: asrHealth, error: asrError || null, owned: asrOwned } }),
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
      if (autoStart && !(health && gsvReady())) void startEngine();
      if (autoStart && currentAsrEnabled()) void ensureAsrServer();
        return async () => {
          active = false;
          if (background) background.stop();
          background = null;
          // 等 voxd 真正退出再返回：否则重载时新模块 init 的 probe 会看到旧 voxd 还活着而跳过 autoStart
          try { await stopEngine(); } catch {}
          stopAsrServer();
          gsvChild = null;
          voicePacks = null;
          coreRef = null;
        core.voice = null;
      };
    },
    status(core) {
      if (core.config.modules?.voice?.enabled === false) return { state: 'disabled' };
      const gsv = health?.engines?.find?.((e) => e.name === 'gsv');
      const gsvOk = gsvReady();
      if (health) {
        return {
          state: gsvOk ? 'ready' : 'pending',
          ttsUrl: currentTtsUrl(),
          voice: currentDefaultVoice(),
          engine: gsv ? { name: 'gsv', loaded: gsvOk, error: gsvOk ? null : (gsv.error || gsvError || null) } : null,
          queue: health.queue ?? null,
          runtimeReady,
          autoStart,
          owned: ownedByPlugin,
          watchdog: { probeFailures, restartAttempts, paused: watchdogPaused, nextRestartAt: nextRestartAllowedAt },
          gsv: { url: gsvUrl, ok: gsvProbeOk, error: gsvError || null },
          asr: { enabled: currentAsrEnabled(), healthy: Boolean(asrHealth), error: asrError || null, owned: asrOwned },
          backgroundTasks: background?.status?.() ?? [],
          detail: gsvOk
            ? (runtimeReady ? '本地语音服务在线；语音引擎运行时已就绪，可由本插件启停。' : '本地语音服务在线；新数据目录尚无语音运行时，暂不能由本插件自启。')
            : '语音服务在线但 GSV 引擎不可用。',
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
        watchdog: { probeFailures, restartAttempts, paused: watchdogPaused, nextRestartAt: nextRestartAllowedAt },
        gsv: { url: gsvUrl, ok: gsvProbeOk, error: gsvError || null },
        asr: { enabled: currentAsrEnabled(), healthy: Boolean(asrHealth), error: asrError || null, owned: asrOwned },
        backgroundTasks: background?.status?.() ?? [],
        detail: '本地语音服务未连接；需要启动语音引擎或导入运行时。',
      };
    },
  };
}
