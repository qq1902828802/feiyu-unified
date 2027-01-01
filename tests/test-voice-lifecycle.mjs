// P1-3 语音生命周期集成测试：假 HTTP + 假 spawn/psQuery，验证看门狗重启 voxd、看门狗拉起 GSV、
// stopEngine 只杀本插件 voxd 不碰 GSV、voice 模块 reload 会等 stopEngine 完成再自动拉起。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { createUnifiedCore } from '../lib/core.js';
import { normalizeConfig } from '../lib/config.js';
import { createVoiceModule } from '../lib/modules/voice.js';
import { reloadModule } from '../lib/module-actions.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(fn, timeoutMs = 12000, label = 'condition') {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try { if (await fn()) return true; } catch {}
    await sleep(100);
  }
  throw new Error(`timeout waiting for ${label}`);
}

function tinyWav() {
  const samples = Buffer.alloc(4800 * 2);
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + samples.length, 4); h.write('WAVE', 8); h.write('fmt ', 12);
  h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(24000, 24);
  h.writeUInt32LE(48000, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36);
  h.writeUInt32LE(samples.length, 40);
  return Buffer.concat([h, samples]);
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'surfcore-unified-voice-life-'));
const logs = [];
try {
  const dataDir = path.join(tmp, 'data');
  fs.mkdirSync(path.join(dataDir, 'voice'), { recursive: true });
  fs.writeFileSync(path.join(dataDir, 'voice', 'config.toml'), '[server]\nport = 8765\n[engine]\ngsv_url = "http://127.0.0.1:9880"\n[voice]\ndefault = "klee-gsv"\n');
  const runtimeDir = path.join(dataDir, 'runtime', 'voice-runtime');
  fs.mkdirSync(runtimeDir, { recursive: true });
  fs.writeFileSync(path.join(runtimeDir, 'run.bat'), '@echo off\r\n');
  fs.writeFileSync(path.join(runtimeDir, 'gsv.bat'), '@echo off\r\n');

  const state = { voxd: false, gsv: false, speakFail: 0 };
  const fakeFetch = async (url) => {
    const u = String(url);
    if (u.endsWith('/v1/health')) {
      if (!state.voxd) throw new Error('fetch failed');
      return new Response(JSON.stringify({ ok: true, engines: [{ name: 'gsv', loaded: state.gsv, error: null }], queue: { queued: 0 } }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    if (u.endsWith('/docs')) {
      if (!state.gsv) throw new Error('fetch failed');
      return new Response('<html>docs</html>', { status: 200, headers: { 'content-type': 'text/html' } });
    }
    if (u.endsWith('/v1/speak/file')) {
      if (state.speakFail > 0) { state.speakFail -= 1; return new Response('busy', { status: 503 }); }
      return new Response(tinyWav(), { status: 200, headers: { 'content-type': 'audio/wav', 'x-duration-ms': '100' } });
    }
    return new Response('not found', { status: 404 });
  };

  const spawns = [];
  const children = [];
  const VOXD_PID = '50001';
  function fakeSpawn(cmd, args, opts) {
    const argv = [...(args || [])];
    spawns.push({ cmd, args: argv, opts: opts || {} });
    if (cmd === 'taskkill') {
      const pid = String(argv[argv.indexOf('/PID') + 1] || '');
      if (pid === VOXD_PID) state.voxd = false;
      // 结束被点名的假子进程（/T 杀 voxd 时 run.bat 也随之退出；单独 /PID run.bat /F 只结束它自己）
      const target = children.find((c) => String(c.pid) === pid && !c.exited);
      if (target) setImmediate(() => { if (!target.exited) { target.exited = true; target.emit('exit', 0); } });
      if (argv.includes('/T') && pid === VOXD_PID) {
        const runner = children.find((c) => c.role === 'run.bat' && !c.exited);
        if (runner) setImmediate(() => { if (!runner.exited) { runner.exited = true; runner.emit('exit', 0); } });
      }
      return { unref() {}, on() {} };
    }
    const child = new EventEmitter();
    child.pid = 40000 + children.length;
    child.exited = false;
    child.unref = () => {};
    child.role = argv.includes('run.bat') ? 'run.bat' : (argv.includes('gsv.bat') ? 'gsv.bat' : 'other');
    children.push(child);
    if (child.role === 'run.bat') {
      // run.bat：voxd 起来，并在 GSV 没跑时顺带拉起 gsv.bat
      setTimeout(() => { state.voxd = true; state.gsv = true; }, 30);
    } else if (child.role === 'gsv.bat') {
      setTimeout(() => { state.gsv = true; }, 30);
    }
    return child;
  }
  const fakePs = async () => VOXD_PID;

  const config = normalizeConfig({ voice: { autoStart: true, runtimeDir: 'runtime/voice-runtime', asr: { enabled: false } } });
  const core = createUnifiedCore({
    ctx: {},
    config,
    dataDir,
    log: (m) => logs.push(String(m)),
    modules: [createVoiceModule({ fetchImpl: fakeFetch, spawnImpl: fakeSpawn, psQueryImpl: fakePs, probeIntervalMs: 1000, restartBackoffMs: 100 })],
  });
  await core.start();
  assert.equal(core.modules().find((m) => m.id === 'voice').state, 'pending', 'starts pending until voxd/GSV are up');
  assert.ok(await waitFor(() => core.voice.status().health && core.voice.status().gsv?.ready, 8000, 'initial autoStart'), 'autoStart should launch run.bat and become ready');
  assert.equal(core.modules().find((m) => m.id === 'voice').state, 'ready');
  assert.equal(core.voice.status().owned, true);
  assert.ok(spawns.some((s) => s.cmd === 'cmd' && s.args.includes('run.bat')), 'run.bat should be spawned');
  assert.equal(spawns.some((s) => s.args.includes('stop.bat')), false, 'must never call stop.bat (kills external GSV)');

  // 1) 杀 voxd → 连续 3 次探测失败后看门狗重启 voxd，GSV 保留
  state.voxd = false;
  assert.ok(await waitFor(() => core.voice.status().health === null, 4000, 'voxd down detected'));
  const runSpawnsBefore = spawns.filter((s) => s.args.includes('run.bat')).length;
  assert.ok(await waitFor(() => spawns.filter((s) => s.args.includes('run.bat')).length > runSpawnsBefore, 9000, 'watchdog voxd restart'), 'watchdog should restart voxd after 3 failed probes');
  assert.ok(await waitFor(() => core.voice.status().health && core.voice.status().gsv?.ready, 8000, 'voice ready after restart'), 'voice should recover after watchdog restart');
  assert.equal(state.gsv, true, 'GSV must survive voxd restart');
  assert.ok(spawns.some((s) => s.cmd === 'taskkill' && s.args.includes(VOXD_PID)), 'watchdog should kill only the owned voxd pid');
  assert.equal(spawns.some((s) => s.cmd === 'taskkill' && s.args.includes('/T') && !s.args.includes(VOXD_PID)), false, 'taskkill /T must not target the run.bat tree (would kill GSV)');
  assert.ok(logs.some((l) => l.includes('自动重启 voxd')), 'watchdog restart should be logged');
  assert.ok(await waitFor(() => core.voice.status().watchdog.restartAttempts === 0, 5000, 'watchdog counters reset'));

  // 2) 杀 GSV（voxd 在线）→ 看门狗只拉起 gsv.bat，不重启 voxd
  state.gsv = false;
  const gsvSpawnsBefore = spawns.filter((s) => s.args.includes('gsv.bat')).length;
  assert.ok(await waitFor(() => spawns.filter((s) => s.args.includes('gsv.bat')).length > gsvSpawnsBefore, 9000, 'watchdog gsv restart'), 'watchdog should spawn gsv.bat when GSV is down');
  assert.ok(await waitFor(() => core.voice.status().gsv?.ready === true, 6000, 'gsv ready again'), 'GSV should recover');
  const voxdRestartsAfterGsv = spawns.filter((s) => s.args.includes('run.bat')).length;
  assert.equal(voxdRestartsAfterGsv, runSpawnsBefore + 1, 'GSV recovery must not restart voxd again');
  assert.ok(logs.some((l) => l.includes('自动拉起 gsv')), 'GSV recovery should be logged');

  // 3) stopEngine：只杀本插件 voxd（/T 只给 voxd pid；run.bat 若还活着只结束它自己，不带 /T），GSV 保留
  state.gsv = true;
  const stopResult = await core.voice.stopEngine();
  assert.equal(stopResult.stopped, true);
  assert.equal(core.voice.status().owned, false);
  assert.equal(state.gsv, true, 'stopEngine must keep GSV alive');
  const runChild = children.find((c) => c.role === 'run.bat');
  const killRootTree = spawns.some((s) => s.cmd === 'taskkill' && runChild && s.args.includes(String(runChild.pid)) && s.args.includes('/T'));
  assert.equal(killRootTree, false, 'stopEngine must not taskkill /T the run.bat tree');
  assert.equal(spawns.some((s) => s.args.includes('stop.bat')), false, 'stopEngine must not call stop.bat');

  // 4) reloadModule('voice')：dispose 等 stopEngine 完成 → 新 init 自动拉起 → reload 返回 ready
  state.voxd = true; state.gsv = true;
  await core.voice.startEngine();
  assert.ok(await waitFor(() => core.voice.status().owned === true && core.voice.status().health, 6000, 'engine owned again'));
  const reloadSpawnsBefore = spawns.filter((s) => s.args.includes('run.bat')).length;
  const reloaded = await reloadModule(core, 'voice');
  assert.equal(reloaded.ok, true, `reload should succeed once, got ${JSON.stringify(reloaded)}`);
  assert.equal(reloaded.state, 'ready');
  assert.ok(spawns.filter((s) => s.args.includes('run.bat')).length > reloadSpawnsBefore, 'reload should auto-start voxd again');
  assert.equal(state.gsv, true, 'reload must keep GSV');
  assert.equal(core.voice.status().owned, true);

  await core.stop();
  console.log('voice lifecycle OK: watchdog voxd/GSV restart, stopEngine keeps GSV, reload awaits dispose');
} finally {
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
}
