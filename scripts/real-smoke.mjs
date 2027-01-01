import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const arg = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : ''; };
const base = String(arg('--base') || process.env.DSH_WEB_URL || '').replace(/\/+$/, '');
const dataDir = String(arg('--data') || process.env.SURFCORE_UNIFIED_DATA_DIR || path.join(process.env.USERPROFILE || '.', '.dsh', 'surfcore-unified'));
const snowLog = String(arg('--snowluma-log') || path.join(process.env.USERPROFILE || '.', 'SnowLuma', 'logs', 'snowluma-2026-12-30.log'));
const results = [];
const check = (name, ok, detail = '', optional = false) => {
  results.push({ name, ok, detail, optional });
  console.log(`${ok ? 'PASS' : (optional ? 'WARN' : 'FAIL')}  ${name}${detail ? ` — ${detail}` : ''}`);
};

let cfg = null;
try { cfg = JSON.parse(fs.readFileSync(path.join(dataDir, 'config.json'), 'utf8')); } catch {}

if (base) {
  try {
    const r = await fetch(`${base}/dsh-surfcore-unified/api/health`, { signal: AbortSignal.timeout(4000) });
    check('API 未登录 401', r.status === 401, `HTTP ${r.status}`);
  } catch (error) { check('API 可达', false, String(error?.message ?? error)); }
  // 桌宠 Electron helper 没有 DSH Cookie：这两个接口必须能被免登录访问（空 body 返回业务错误即可，不能是 401/403）。
  try {
    const r = await fetch(`${base}/dsh-surfcore-unified/api/pet/voice/transcribe`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}', signal: AbortSignal.timeout(4000),
    });
    check('桌宠语音转写接口免 Cookie 可达', r.status !== 401 && r.status !== 403, `HTTP ${r.status}`);
  } catch (error) { check('桌宠语音转写接口免 Cookie 可达', false, String(error?.message ?? error)); }
  try {
    const r = await fetch(`${base}/dsh-surfcore-unified/api/pet/chat`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"text":""}', signal: AbortSignal.timeout(4000),
    });
    check('桌宠对话接口免 Cookie 可达', r.status !== 401 && r.status !== 403, `HTTP ${r.status}`);
  } catch (error) { check('桌宠对话接口免 Cookie 可达', false, String(error?.message ?? error)); }
} else {
  check('API 检查', false, '未提供 --base 或 DSH_WEB_URL');
}

try {
  const text = fs.readFileSync(snowLog, 'utf8');
  const tail = text.split(/\r?\n/).slice(-80).join('\n');
  check('SnowLuma 最近有 get_login_info', tail.includes('get_login_info'), path.basename(snowLog));
} catch (error) { check('SnowLuma 日志可读', false, String(error?.message ?? error)); }

try {
  const asrOrigin = (() => { try { return new URL(cfg?.voice?.asr?.url || 'http://127.0.0.1:8768/asr').origin; } catch { return 'http://127.0.0.1:8768'; } })();
  const r = await fetch(`${asrOrigin}/health`, { signal: AbortSignal.timeout(4000) });
  const body = await r.json().catch(() => ({}));
  check('ASR 服务在线', r.ok && body?.ok !== false, `${asrOrigin}/health`);
} catch (error) { check('ASR 服务在线', false, String(error?.message ?? error)); }

try {
  const ttsBase = String(cfg?.voice?.ttsUrl || 'http://127.0.0.1:8765').replace(/\/+$/, '');
  const r = await fetch(`${ttsBase}/v1/health`, { signal: AbortSignal.timeout(4000) });
  check('TTS 服务在线', r.ok, `${ttsBase}/v1/health`);
} catch (error) { check('TTS 服务在线', false, String(error?.message ?? error)); }

try {
  const runtimeRel = String(cfg?.voice?.runtimeDir || '').trim() || 'runtime/voice-local';
  const rt = path.isAbsolute(runtimeRel) ? runtimeRel : path.resolve(dataDir, runtimeRel);
  const venvs = ['.venv-gsv', '.venv'];
  const missing = [];
  for (const name of venvs) {
    const cfgFile = path.join(rt, name, 'pyvenv.cfg');
    const text = fs.readFileSync(cfgFile, 'utf8');
    const line = text.split(/\r?\n/).find((l) => /^home\s*=/.test(l)) || '';
    const home = line.replace(/^home\s*=\s*/, '').trim();
    const py = path.join(home, 'python.exe');
    if (!home || !fs.existsSync(py)) missing.push(`${name}: ${home || 'no home'}`);
  }
  check('语音 venv Python 路径有效', missing.length === 0, missing.join('; ') || 'ok');
} catch (error) { check('语音 venv Python 路径有效', false, String(error?.message ?? error)); }

try {
  const petLog = path.join(dataDir, 'pet', 'logs.txt');
  const text = fs.readFileSync(petLog, 'utf8');
  const lines = text.split(/\r?\n/).filter((l) => l.includes('voice hotkey Ctrl+Alt+Z registered='));
  const last = lines[lines.length - 1] || '';
  check('桌宠热键 Ctrl+Alt+Z 已注册', last.includes('registered=true'), last ? last.slice(last.indexOf('[dsh-pet]')) : '无热键注册日志');
} catch (error) { check('桌宠热键 Ctrl+Alt+Z 已注册', false, String(error?.message ?? error)); }

try {
  check('B站动态同步已开启', cfg?.advanced?.biliBridge?.dynamics?.enabled === true);
  check('B站记忆配置存在', Boolean(cfg?.advanced?.memoryCard?.maintainIntervalHours));
} catch (error) { check('配置可读', false, String(error?.message ?? error)); }

try {
  const current = JSON.parse(fs.readFileSync(path.join(dataDir, 'characters', 'current.json'), 'utf8'));
  const id = String(current?.id || '');
  const biliMemory = path.join(dataDir, 'characters', id, 'bili', 'bili-memory.json');
  check('角色 B站记忆文件存在', fs.existsSync(biliMemory), biliMemory);
  if (fs.existsSync(biliMemory)) {
    const entries = JSON.parse(fs.readFileSync(biliMemory, 'utf8')).entries || [];
    check('角色 B站记忆有可分享素材', entries.some((e) => e?.shareable === true), `entries=${entries.length}`);
  }
  const cardFile = path.join(dataDir, 'characters', id, 'memory', 'memory-card.json');
  if (fs.existsSync(cardFile)) {
    const card = JSON.parse(fs.readFileSync(cardFile, 'utf8'));
    const biliCount = (card.records || []).filter((r) => r.platform === 'bili' || r.scope === 'bili' || String(r.source || '').startsWith('bili')).length;
    check('B站记录已入主记忆卡', biliCount > 0, `biliRecords=${biliCount}${biliCount === 0 ? '（可能等待下一次维护）' : ''}`, biliCount === 0);
  }
} catch (error) { check('角色数据可读', false, String(error?.message ?? error)); }

const failed = results.filter((r) => !r.ok && !r.optional).length;
console.log(`\n${results.length - failed}/${results.length} real smoke checks passed`);
process.exit(failed ? 1 : 0);
