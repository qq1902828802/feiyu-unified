import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { normalizeConfig, deepMerge } from './config.js';
import { SETTINGS_FIELDS } from './settings-registry.js';
import { biliConfigPath, dataPath } from './paths.js';

export function isLoopbackRequest(req) {
  const addr = String(req?.socket?.remoteAddress ?? '');
  return addr === '127.0.0.1' || addr === '::1' || addr === '::ffff:127.0.0.1';
}

/** Host 头必须是本机回环地址：防止 DNS rebinding 把攻击者域名解析到 127.0.0.1 后访问接口。 */
export function isAllowedHost(req) {
  const host = String(req?.headers?.host ?? '').trim();
  if (!host) return false;
  try {
    const u = new URL(`http://${host}`);
    const h = u.hostname.toLowerCase();
    return h === '127.0.0.1' || h === 'localhost' || h === '::1' || h === '[::1]';
  } catch { return false; }
}

export function isSameOrigin(req) {
  const origin = req?.headers?.origin;
  if (!origin) return true;
  try {
    const originUrl = new URL(origin);
    const host = String(req.headers.host ?? '');
    // Origin 必须与 Host 完全一致；不再放行“任意 localhost 端口”的其他页面。
    return originUrl.host === host;
  } catch {
    return false;
  }
}

export function sendJson(res, status, data) {
  res.statusCode = status;
  res.setHeader?.('content-type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(data));
}

export function readJsonBody(req, limit = 1024 * 1024) {
  return new Promise((resolve, reject) => {
    if (req.body !== undefined) { resolve(req.body); return; }
    if (typeof req.on !== 'function') { reject(new Error('请求体不可读')); return; }
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) { reject(new Error('请求体过大')); req.destroy?.(); return; }
      chunks.push(Buffer.from(chunk));
    });
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf8').trim();
        resolve(text ? JSON.parse(text) : {});
      } catch { reject(new Error('请求体不是有效 JSON')); }
    });
    req.on('error', reject);
  });
}

export function stringList(value) {
  if (Array.isArray(value)) return [...new Set(value.map((x) => String(x).trim()).filter(Boolean))];
  if (typeof value === 'string') return [...new Set(value.split(/[\s,，]+/).map((x) => x.trim()).filter(Boolean))];
  return null;
}

export function hasPath(obj, path) {
  let cur = obj;
  for (const part of String(path).split('.')) {
    if (cur == null || typeof cur !== 'object' || !(part in cur)) return false;
    cur = cur[part];
  }
  return true;
}

export function getPathValue(obj, path) {
  let cur = obj;
  for (const part of String(path).split('.')) {
    if (cur == null) return undefined;
    cur = cur[part];
  }
  return cur;
}

export function setPathValue(obj, path, value) {
  const parts = String(path).split('.');
  let cur = obj;
  for (let i = 0; i < parts.length - 1; i += 1) {
    if (cur[parts[i]] == null || typeof cur[parts[i]] !== 'object' || Array.isArray(cur[parts[i]])) cur[parts[i]] = {};
    cur = cur[parts[i]];
  }
  cur[parts[parts.length - 1]] = value;
}

export function coerceSettingField(field, raw) {
  if (field.type === 'switch') return raw === true || raw === 'true' || raw === 1 || raw === '1';
  if (field.type === 'number') {
    if (raw === '' || raw == null) {
      if (field.nullable) return null;
      throw new Error(`${field.label} 必须是数字`);
    }
    const n = Number(raw);
    if (!Number.isFinite(n)) throw new Error(`${field.label} 必须是数字`);
    if (field.min !== undefined && n < Number(field.min)) throw new Error(`${field.label} 不能小于 ${field.min}`);
    if (field.max !== undefined && n > Number(field.max)) throw new Error(`${field.label} 不能大于 ${field.max}`);
    return n;
  }
  if (field.type === 'list') {
    const v = stringList(raw);
    if (!v) throw new Error(`${field.label} 必须是列表或逗号分隔文本`);
    return v;
  }
  if (field.type === 'json') {
    let v = raw;
    if (typeof raw === 'string') {
      try { v = JSON.parse(raw); } catch { throw new Error(`${field.label} 不是有效 JSON`); }
    }
    if (field.path === 'biliConfig.night.windows' && !Array.isArray(v)) throw new Error('作息窗口必须是数组');
    if (field.path === 'advanced.socialV2.conversation.perGroup') {
      if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error('按群回复模式必须是 JSON 对象（群号 → free/conservative/silent）');
      const out = {};
      for (const [k, val] of Object.entries(v)) {
        const gid = String(k).trim();
        const m = String(val ?? '').trim().toLowerCase();
        if (!/^\d+$/.test(gid)) throw new Error(`按群回复模式：群号「${gid}」不是数字`);
        if (m !== 'free' && m !== 'conservative' && m !== 'silent') throw new Error(`按群回复模式：群 ${gid} 的模式必须是 free、conservative 或 silent`);
        out[gid] = m;
      }
      return out;
    }
    return v;
  }
  if (field.type === 'select') {
    const opts = (field.options ?? []).map(([value]) => String(value));
    const v = String(raw);
    if (opts.length && !opts.includes(v)) throw new Error(`${field.label} 的选项无效`);
    return v;
  }
  return String(raw ?? '');
}

export const ADVANCED_FIELDS = SETTINGS_FIELDS.filter((f) => f.path.startsWith('advanced.'));
export const BILI_CONFIG_FIELDS = SETTINGS_FIELDS.filter((f) => f.path.startsWith('biliConfig.'));

export function applySettingsPatch(current, patch) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw new Error('设置必须是对象');
  const next = structuredClone(current);
  let moduleReloadRequired = false;
  if (patch.qq && typeof patch.qq === 'object') {
    const q = patch.qq;
    if (q.allowPrivate !== undefined) { const v = stringList(q.allowPrivate); if (!v) throw new Error('qq.allowPrivate 格式无效'); next.qq.allowPrivate = v; }
    if (q.allowGroups !== undefined) { const v = stringList(q.allowGroups); if (!v) throw new Error('qq.allowGroups 格式无效'); next.qq.allowGroups = v; }
    if (q.allowAllWhenEmpty !== undefined) next.qq.allowAllWhenEmpty = Boolean(q.allowAllWhenEmpty);
    if (q.enabled !== undefined) { if (Boolean(q.enabled) !== Boolean(next.qq.enabled)) moduleReloadRequired = true; next.qq.enabled = Boolean(q.enabled); }
    if (q.wsUrl !== undefined) { const v = String(q.wsUrl).trim(); if (!/^wss?:\/\//i.test(v)) throw new Error('qq.wsUrl 必须是 ws:// 或 wss://'); if (String(next.qq.wsUrl) !== v) moduleReloadRequired = true; next.qq.wsUrl = v; }
    if (q.httpUrl !== undefined) { const v = String(q.httpUrl).trim(); if (!/^https?:\/\//i.test(v)) throw new Error('qq.httpUrl 必须是 http:// 或 https://'); if (String(next.qq.httpUrl) !== v) moduleReloadRequired = true; next.qq.httpUrl = v; }
    if (q.accessToken !== undefined && String(q.accessToken) !== '********') { const v = String(q.accessToken); if (String(next.qq.accessToken ?? '') !== v) moduleReloadRequired = true; next.qq.accessToken = v; }
    if (q.autoReplyFallback !== undefined) next.qq.autoReplyFallback = Boolean(q.autoReplyFallback);
    if (q.workspaceTitle !== undefined) next.qq.workspaceTitle = String(q.workspaceTitle).slice(0, 200);
    if (q.workspacePath !== undefined) next.qq.workspacePath = String(q.workspacePath).slice(0, 1000);
    if (q.agentPreset !== undefined) next.qq.agentPreset = String(q.agentPreset).trim() || 'surfcore-qq';
    if (q.ownerQQ !== undefined) next.qq.ownerQQ = String(q.ownerQQ).trim();
    if (q.snowlumaHome !== undefined) { const v = String(q.snowlumaHome).trim(); if (String(next.qq.snowlumaHome) !== v) moduleReloadRequired = true; next.qq.snowlumaHome = v; }
    if (q.snowlumaLauncher !== undefined) { const v = String(q.snowlumaLauncher).trim(); if (String(next.qq.snowlumaLauncher) !== v) moduleReloadRequired = true; next.qq.snowlumaLauncher = v; }
    if (q.autoStartSnowLuma !== undefined) { const v = Boolean(q.autoStartSnowLuma); if (Boolean(next.qq.autoStartSnowLuma) !== v) moduleReloadRequired = true; next.qq.autoStartSnowLuma = v; }
  }
  if (patch.budget && typeof patch.budget === 'object') {
    if (patch.budget.enabled !== undefined) next.budget.enabled = Boolean(patch.budget.enabled);
    for (const key of ['totalCny', 'qqCny', 'biliCny', 'otherCny']) {
      if (patch.budget[key] !== undefined) {
        const v = patch.budget[key];
        if (v === null || v === '') next.budget[key] = null;
        else {
          const n = Number(v);
          if (!Number.isFinite(n) || n < 0) throw new Error(`budget.${key} 必须是非负数字或 null`);
          next.budget[key] = n;
        }
      }
    }
    for (const key of ['totalTokens', 'qqTokens', 'biliTokens', 'otherTokens']) {
      if (patch.budget[key] !== undefined) {
        const v = patch.budget[key];
        if (v === null || v === '') next.budget[key] = null;
        else {
          const n = Number(v);
          if (!Number.isFinite(n) || n < 0) throw new Error(`budget.${key} 必须是非负数字或 null`);
          next.budget[key] = n;
        }
      }
    }
  }
  if (patch.persona && typeof patch.persona === 'object' && patch.persona.mode !== undefined) {
    next.persona = { ...(next.persona ?? {}), mode: patch.persona.mode === 'split' ? 'split' : 'full' };
  }
  if (patch.role && typeof patch.role === 'object' && patch.role.maxInjectChars !== undefined) {
    const n = Number(patch.role.maxInjectChars);
    if (!Number.isFinite(n)) throw new Error('role.maxInjectChars 必须是数字');
    next.role = { ...(next.role ?? {}), maxInjectChars: Math.min(20000, Math.max(1000, Math.round(n))) };
  }
  if (patch.modules && typeof patch.modules === 'object') {
    for (const [id, value] of Object.entries(patch.modules)) {
      if (!next.modules?.[id] || typeof value !== 'object') continue;
      if (value.enabled !== undefined) {
        if (Boolean(value.enabled) !== Boolean(next.modules[id].enabled)) moduleReloadRequired = true;
        next.modules[id].enabled = Boolean(value.enabled);
      }
    }
  }
  if (patch.voice && typeof patch.voice === 'object') {
    if (patch.voice.autoStart !== undefined) {
      if (Boolean(patch.voice.autoStart) !== Boolean(next.voice?.autoStart)) moduleReloadRequired = true;
      next.voice = { ...(next.voice ?? {}), autoStart: Boolean(patch.voice.autoStart) };
    }
    if (patch.voice.runtimeDir !== undefined) {
      if (String(patch.voice.runtimeDir || '').trim() !== String(next.voice?.runtimeDir || '')) moduleReloadRequired = true;
      next.voice = { ...(next.voice ?? {}), runtimeDir: String(patch.voice.runtimeDir || '').trim() };
    }
    if (patch.voice.ttsUrl !== undefined) next.voice = { ...(next.voice ?? {}), ttsUrl: String(patch.voice.ttsUrl).trim() };
    if (patch.voice.defaultVoice !== undefined) next.voice = { ...(next.voice ?? {}), defaultVoice: String(patch.voice.defaultVoice).trim() };
    if (patch.voice.asr && typeof patch.voice.asr === 'object') {
      const a = patch.voice.asr;
      next.voice = {
        ...(next.voice ?? {}),
        asr: {
          ...(next.voice?.asr ?? {}),
          ...(a.enabled !== undefined ? { enabled: Boolean(a.enabled) } : {}),
          ...(a.engine !== undefined ? { engine: ['auto', 'qq', 'local'].includes(String(a.engine)) ? String(a.engine) : 'auto' } : {}),
          ...(a.url !== undefined ? { url: String(a.url).trim() } : {}),
          ...(a.device !== undefined ? { device: ['auto', 'cuda', 'cpu'].includes(String(a.device)) ? String(a.device) : 'auto' } : {}),
        },
      };
    }
  }
  if (patch.diary && typeof patch.diary === 'object') {
    if (patch.diary.autoGenerate !== undefined) next.diary.autoGenerate = Boolean(patch.diary.autoGenerate);
    if (patch.diary.pushToQQ !== undefined) next.diary.pushToQQ = Boolean(patch.diary.pushToQQ);
    if (patch.diary.time !== undefined) {
      const time = String(patch.diary.time).trim();
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new Error('diary.time 必须是 HH:MM');
      next.diary.time = time;
    }
  }
  if (patch.knowledge && typeof patch.knowledge === 'object') {
    if (patch.knowledge.feedbackContact !== undefined) next.knowledge.feedbackContact = String(patch.knowledge.feedbackContact).trim();
    if (patch.knowledge.feedbackNickname !== undefined) next.knowledge.feedbackNickname = String(patch.knowledge.feedbackNickname).trim();
  }
  if (patch.bili?.scheduler && typeof patch.bili.scheduler === 'object') {
    if (patch.bili.scheduler.enabled !== undefined) next.bili = { ...(next.bili ?? {}), scheduler: { ...(next.bili?.scheduler ?? {}), enabled: Boolean(patch.bili.scheduler.enabled) } };
  }
  for (const field of ADVANCED_FIELDS) {
    if (!hasPath(patch, field.path)) continue;
    const value = coerceSettingField(field, getPathValue(patch, field.path));
    const oldValue = getPathValue(next, field.path);
    setPathValue(next, field.path, value);
    if (field.restart && JSON.stringify(oldValue) !== JSON.stringify(value)) moduleReloadRequired = true;
  }
  const reloadModules = new Set();
  for (const id of Object.keys(next.modules ?? {})) {
    if (Boolean(current.modules?.[id]?.enabled) !== Boolean(next.modules?.[id]?.enabled)) reloadModules.add(id);
  }
  if (Boolean(current.qq?.enabled) !== Boolean(next.qq?.enabled)) reloadModules.add('qq');
  if (Boolean(current.voice?.autoStart) !== Boolean(next.voice?.autoStart)) reloadModules.add('voice');
  for (const field of ADVANCED_FIELDS) {
    if (!field.restart) continue;
    if (JSON.stringify(getPathValue(current, field.path)) === JSON.stringify(getPathValue(next, field.path))) continue;
    if (field.path.startsWith('advanced.purpose.') || field.path.startsWith('advanced.socialV2.')) reloadModules.add('qq');
    else if (field.path.startsWith('advanced.memoryCard.') || field.path.startsWith('advanced.vectorMemory.')) reloadModules.add('memory');
  }
  return { config: normalizeConfig(next), reloadRequired: moduleReloadRequired, reloadModules: [...reloadModules] };
}

export function applyBiliConfigPatch(core, patch) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw new Error('biliConfig 必须是对象');
    const file = biliConfigPath(core.dataDir);
  let current = {};
  try { current = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {}
  const nextPatch = structuredClone(patch);
  for (const field of BILI_CONFIG_FIELDS) {
    const rel = field.path.slice('biliConfig.'.length);
    if (!hasPath(nextPatch, rel)) continue;
    setPathValue(nextPatch, rel, coerceSettingField(field, getPathValue(nextPatch, rel)));
  }
  if (nextPatch.night && typeof nextPatch.night.windows === 'string') {
    try { nextPatch.night.windows = JSON.parse(nextPatch.night.windows); } catch { throw new Error('biliConfig.night.windows 必须是有效 JSON'); }
  }
  for (const [key, value] of [
    ['night', 'skipChance'], ['night', 'maxVideos'], ['night', 'maxWakesPerDay'], ['night', 'minGapMin'],
  ]) {
    if (nextPatch[key] && nextPatch[key][value] !== undefined && nextPatch[key][value] !== '') nextPatch[key][value] = Number(nextPatch[key][value]);
  }
  if (nextPatch.night?.windows !== undefined && !Array.isArray(nextPatch.night.windows)) throw new Error('biliConfig.night.windows 必须是数组');
  const next = deepMerge(current, nextPatch);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(next, null, 2)}\n`, 'utf8');
  fs.renameSync(tmp, file);
  try { core.bili?.reloadConfig?.(); } catch {}
  return next;
}

export async function transcribePetVoice(core, body) {
  const b64 = String(body?.audio ?? '').replace(/^data:[^,]+,/, '').trim();
  if (!b64) throw new Error('缺少音频');
  const buf = Buffer.from(b64, 'base64');
  if (buf.length < 500) throw new Error('录音太短');
  if (buf.length > 16 * 1024 * 1024) throw new Error('录音太大');
  const root = dataPath(core.dataDir, 'voice');
  fs.mkdirSync(root, { recursive: true });
  const dir = fs.mkdtempSync(path.join(root, 'pet-voice-'));
  const input = path.join(dir, 'in.webm');
  const wav = path.join(dir, 'out.wav');
  try {
    fs.writeFileSync(input, buf);
    const ffmpeg = String(core.config?.voice?.ffmpegPath || core.config?.advanced?.socialV2?.voice?.ffmpegPath || process.env.FFMPEG_PATH || 'ffmpeg');
    await new Promise((resolve, reject) => {
      const child = spawn(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', '-i', input, '-t', '30', '-ar', '16000', '-ac', '1', '-c:a', 'pcm_s16le', wav], { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
      let err = '';
      child.stderr?.on('data', (d) => { if (err.length < 2000) err += String(d); });
      const timer = setTimeout(() => { try { child.kill(); } catch {} reject(new Error('ffmpeg 超时')); }, 15000);
      child.on('error', (e) => { clearTimeout(timer); reject(e); });
      child.on('close', (code) => {
        clearTimeout(timer);
        if (code === 0) resolve();
        else reject(new Error(`ffmpeg 失败（${code}）${err.trim().split('\n').pop() || ''}`));
      });
    });
    const wavBuf = fs.readFileSync(wav);
    const asrUrl = String(core.config?.voice?.asr?.url || 'http://127.0.0.1:8768/asr');
    const res = await fetch(asrUrl, { method: 'POST', headers: { 'content-type': 'audio/wav' }, body: wavBuf, signal: AbortSignal.timeout(30000) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data?.ok === false) throw new Error(String(data?.error || `ASR HTTP ${res.status}`));
    const text = String(data?.text ?? '').replace(/<\|[^|]*\|>/g, ' ').replace(/\s+/g, ' ').trim();
    return { text, ms: Number(data?.ms) || 0 };
  } finally {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
  }
}
