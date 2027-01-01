import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { normalizeConfig, saveConfig } from './config.js';
import { normalizeDiary } from './modules/diary.js';
import { resolveDshHome } from './paths.js';

function readJson(file, fallback = null) {
  try {
    let text = fs.readFileSync(file, 'utf8');
    if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
    return JSON.parse(text);
  } catch {
    return fallback;
  }
}

function copyDirIfExists(source, target) {
  if (!fs.existsSync(source)) return { copied: false, files: 0, bytes: 0 };
  let files = 0;
  let bytes = 0;
  const stack = [source];
  while (stack.length) {
    const cur = stack.pop();
    let st;
    try { st = fs.statSync(cur); } catch { continue; }
    if (st.isFile()) { files += 1; bytes += st.size; continue; }
    if (!st.isDirectory()) continue;
    for (const entry of fs.readdirSync(cur, { withFileTypes: true })) stack.push(path.join(cur, entry.name));
  }
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.cpSync(source, target, { recursive: true, force: true });
  return { copied: true, files, bytes };
}

function copyFileIfExists(source, target, mode = 0o640) {
  if (!fs.existsSync(source)) return false;
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.copyFileSync(source, target);
  try { fs.chmodSync(target, mode); } catch {}
  return true;
}

/**
 * Copy old SurfCore / linked-plugin data into the new plugin's private directory.
 * Old files are read-only sources. This is intentionally explicit: call it only
 * after the user approves the cutover, or point dataDir at a staging directory.
 */
export function importLegacyData({
  dshHome = resolveDshHome(),
  surfcoreRoot = path.join(os.homedir(), 'surfcore'),
  profileDir = path.join(dshHome, 'profiles', process.env.DSH_PROFILE || 'desktop'),
  dataDir,
  includeSensitive = false,
  includeRuntime = false,
} = {}) {
  if (!dataDir) throw new Error('dataDir is required');
  const oldCfg = readJson(path.join(surfcoreRoot, 'config.json'), {}) ?? {};
  const unified = readJson(path.join(dshHome, 'surfcore', 'config.json'), {}) ?? {};
  const budget = readJson(path.join(dshHome, 'surfcore', 'token-budget.json'), {}) ?? {};
  const oldLimits = budget.limits ?? {};
  const qq = oldCfg.allow ?? {};
  const start = unified.platforms?.start ?? {};
  const cfg = normalizeConfig({
    version: 1,
    qq: {
      enabled: start.qq !== false,
      wsUrl: oldCfg.snowluma?.wsUrl || 'ws://127.0.0.1:3001',
      httpUrl: oldCfg.snowluma?.httpUrl || 'http://127.0.0.1:3000',
      snowlumaHome: oldCfg.snowluma?.homeDir || '',
      snowlumaLauncher: oldCfg.snowluma?.launcherPath || '',
      autoStartSnowLuma: oldCfg.snowluma?.allowLaunch !== false,
      allowPrivate: Array.isArray(qq.private) ? qq.private : [],
      allowGroups: Array.isArray(qq.groups) ? qq.groups : [],
      allowAllWhenEmpty: oldCfg.allowAllWhenEmpty === true,
      agentPreset: 'surfcore-qq',
      ownerQQ: oldCfg.ownerQQ ?? unified.admin?.qq ?? '',
      workspaceTitle: oldCfg.workspaceTitle || 'QQ 聊天',
      accessToken: includeSensitive ? String(oldCfg.snowluma?.accessToken ?? '') : '',
    },
    budget: {
      totalCny: oldLimits.total?.cny ?? null,
      qqCny: oldLimits.qq?.cny ?? null,
      biliCny: oldLimits.bili?.cny ?? null,
      otherCny: oldLimits.other?.cny ?? null,
    },
    modules: {
      qq: { enabled: start.qq !== false },
      memory: { enabled: true },
      diary: { enabled: true },
      knowledge: { enabled: true },
      pet: { enabled: true },
      voice: { enabled: true },
      bili: { enabled: start.bili !== false },
      painter: { enabled: true },
    },
    voice: { autoStart: includeRuntime },
  });
  fs.mkdirSync(dataDir, { recursive: true });
  saveConfig(dataDir, cfg);
  const result = { dataDir, includeSensitive, includeRuntime, copied: [], warnings: [] };

  const characters = path.join(dshHome, 'surfcore', 'characters');
  if (fs.existsSync(characters)) {
    const r = copyDirIfExists(characters, path.join(dataDir, 'characters'));
    result.copied.push({ kind: 'characters', ...r });
    const cur = readJson(path.join(dataDir, 'characters', 'current.json'), null);
    if (cur?.id) {
      cur.dir = path.join(dataDir, 'characters', cur.id);
      fs.writeFileSync(path.join(dataDir, 'characters', 'current.json'), `${JSON.stringify(cur, null, 2)}\n`, 'utf8');
    }
  }
  for (const [kind, src, dst] of [
    ['roles', path.join(surfcoreRoot, 'roles'), path.join(dataDir, 'roles')],
    ['memory-extra', path.join(dshHome, 'surfcore', 'memory'), path.join(dataDir, 'memory')],
  ]) {
    if (fs.existsSync(src)) result.copied.push({ kind, ...copyDirIfExists(src, dst) });
  }
  const petRoot = path.join(dshHome, 'dsh-pet-dshwe');
  if (fs.existsSync(petRoot)) {
    result.copied.push({ kind: 'pet-data', ...copyDirIfExists(petRoot, path.join(dataDir, 'pet')) });
  }
  const diaryRaw = readJson(path.join(dshHome, 'storages', 'mood_diary.json'), null);
  if (diaryRaw) {
    const entries = normalizeDiary(diaryRaw);
    fs.mkdirSync(path.join(dataDir, 'diary'), { recursive: true });
    fs.writeFileSync(path.join(dataDir, 'diary', 'diary.json'), `${JSON.stringify({ version: 1, entries }, null, 2)}\n`, 'utf8');
    result.copied.push({ kind: 'diary', entries: entries.length });
  }
  const memes = path.join(profileDir, 'node_modules', 'dsh-memewiki', 'data', 'memes.db');
  if (copyFileIfExists(memes, path.join(dataDir, 'knowledge', 'memes.db'))) {
    result.copied.push({ kind: 'knowledge', copied: true });
    copyFileIfExists(path.join(dshHome, 'memewiki.json'), path.join(dataDir, 'knowledge', 'settings.json'));
  }
  for (const [kind, src, dst] of [
    ['pet-config', path.join(dshHome, 'dsh-pet-dshwe', 'main-config.jsonc'), path.join(dataDir, 'pet', 'main-config.jsonc')],
    ['pet-memory', path.join(dshHome, 'dsh-pet-dshwe', 'memory.json'), path.join(dataDir, 'pet', 'memory.json')],
    ['bili-config', path.join(dshHome, 'surfcore', 'bili.config.json'), path.join(dataDir, 'bili.config.json')],
    ['bili-memory', path.join(surfcoreRoot, 'state', 'bili-memory.json'), path.join(dataDir, 'bili-memory.json')],
    ['budget', path.join(dshHome, 'surfcore', 'token-budget.json'), path.join(dataDir, 'budget', 'token-budget.json')],
    ['usage', path.join(dshHome, 'surfcore', 'token-usage-daily.json'), path.join(dataDir, 'budget', 'token-usage-daily.json')],
    ['voice-config', path.join(surfcoreRoot, 'state', 'voice-packs', 'voice-local', 'config.toml'), path.join(dataDir, 'voice', 'config.toml')],
  ]) {
    if (copyFileIfExists(src, dst)) result.copied.push({ kind, copied: true });
  }
  if (includeRuntime) {
    const voicePack = path.join(surfcoreRoot, 'state', 'voice-packs', 'voice-local');
    if (fs.existsSync(voicePack)) {
      const runtimeTarget = path.join(dataDir, 'runtime', 'voice-local');
      result.copied.push({ kind: 'voice-runtime', ...copyDirIfExists(voicePack, runtimeTarget) });
      for (const file of [path.join(runtimeTarget, 'config.toml'), path.join(dataDir, 'voice', 'config.toml')]) {
        try {
          if (!fs.existsSync(file)) continue;
          let text = fs.readFileSync(file, 'utf8');
          const oldSlash = voicePack.replaceAll('\\', '/');
          const newSlash = runtimeTarget.replaceAll('\\', '/');
          text = text.split(voicePack).join(runtimeTarget).split(oldSlash).join(newSlash);
          fs.writeFileSync(file, text, 'utf8');
        } catch {}
      }
    }
  }
  if (includeSensitive) {
    if (copyFileIfExists(path.join(dshHome, 'memewiki-feedback.json'), path.join(dataDir, 'knowledge', 'memewiki-feedback.json'), 0o600)) {
      result.copied.push({ kind: 'knowledge-feedback', copied: true, sensitive: true });
    }
    const cred = path.join(dshHome, 'surfcore', 'bili', 'credentials.json');
    if (copyFileIfExists(cred, path.join(dataDir, 'secrets', 'bili-credentials.json'), 0o600)) result.copied.push({ kind: 'bili-credentials', copied: true, sensitive: true });
    const biliAccount = path.join(dshHome, 'surfcore', 'bili');
    if (fs.existsSync(biliAccount)) {
      result.copied.push({ kind: 'bili-account', ...copyDirIfExists(biliAccount, path.join(dataDir, 'bili')), sensitive: true });
    }
    if (!oldCfg.snowluma?.accessToken) result.warnings.push('old SnowLuma accessToken missing');
  }
  const manifest = { version: 1, createdAt: Date.now(), dataDir, includeSensitive, includeRuntime, copied: result.copied, warnings: result.warnings };
  fs.writeFileSync(path.join(dataDir, 'migration-manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 });
  return manifest;
}
