import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { resolveDshHome } from './paths.js';

function walkStats(target, limit = 5000) {
  let files = 0;
  let bytes = 0;
  let truncated = false;
  const stack = [target];
  while (stack.length && files < limit) {
    const current = stack.pop();
    let st;
    try { st = fs.statSync(current); } catch { continue; }
    if (st.isFile()) {
      files += 1;
      bytes += st.size;
      continue;
    }
    if (!st.isDirectory()) continue;
    let entries = [];
    try { entries = fs.readdirSync(current, { withFileTypes: true }); } catch { continue; }
    for (const entry of entries) stack.push(path.join(current, entry.name));
  }
  if (stack.length) truncated = true;
  return { files, bytes, truncated };
}

function describePath(label, target) {
  try {
    const st = fs.statSync(target);
    const stats = st.isDirectory() ? walkStats(target) : { files: 1, bytes: st.size, truncated: false };
    return { label, path: target, exists: true, type: st.isDirectory() ? 'directory' : 'file', ...stats };
  } catch {
    return { label, path: target, exists: false, type: null, files: 0, bytes: 0, truncated: false };
  }
}

/**
 * Read-only migration preflight. It never writes to old plugin data.
 * Only metadata is returned; file contents and secrets are not printed.
 */
export function preflightMigration({
  dshHome = resolveDshHome(),
  surfcoreRoot = path.join(os.homedir(), 'surfcore'),
  profileDir = path.join(dshHome, 'profiles', process.env.DSH_PROFILE || 'desktop'),
} = {}) {
  const charactersDir = path.join(dshHome, 'surfcore', 'characters');
  let activeCharacter = null;
  try {
    const current = JSON.parse(fs.readFileSync(path.join(charactersDir, 'current.json'), 'utf8').replace(/^\uFEFF/, ''));
    if (current?.id) activeCharacter = String(current.id);
  } catch {}
  const groups = [
    {
      id: 'settings', title: '默认设置',
      items: [
        ['旧 QQ 配置', path.join(surfcoreRoot, 'config.json')],
        ['旧 SurfCore 统一配置', path.join(dshHome, 'surfcore', 'config.json')],
        ['旧 B站配置', path.join(dshHome, 'surfcore', 'bili.config.json')],
        ['旧梗百科设置', path.join(dshHome, 'memewiki.json')],
        ['旧日记设置', path.join(dshHome, 'storages', 'mood_config.json')],
      ],
    },
    {
      id: 'persona', title: '人设',
      items: [
        ['角色文件目录', path.join(surfcoreRoot, 'roles')],
        ['角色存档', path.join(dshHome, 'surfcore', 'characters')],
      ],
    },
    {
      id: 'memory', title: '记忆',
      items: [
        ['记忆卡目录', path.join(dshHome, 'surfcore', 'memory')],
        ...(activeCharacter ? [['当前角色记忆卡', path.join(charactersDir, activeCharacter, 'memory')]] : []),
        ['对齐数据', path.join(dshHome, 'surfcore', 'alignments.json')],
        ['B站记忆', path.join(surfcoreRoot, 'state', 'bili-memory.json')],
      ],
    },
    {
      id: 'diary', title: '日记',
      items: [
        ['日记内容', path.join(dshHome, 'storages', 'mood_diary.json')],
      ],
    },
    {
      id: 'pet', title: '桌宠',
      items: [
        ['桌宠配置', path.join(dshHome, 'dsh-pet-dshwe', 'main-config.jsonc')],
        ['桌宠记忆', path.join(dshHome, 'dsh-pet-dshwe', 'memory.json')],
      ],
    },
    {
      id: 'knowledge', title: '梗百科',
      items: [
        ['梗百科词库', path.join(profileDir, 'node_modules', 'dsh-memewiki', 'data', 'memes.db')],
      ],
    },
    {
      id: 'voice', title: '语音',
      items: [
        ['本地语音配置', path.join(surfcoreRoot, 'state', 'voice-packs', 'voice-local', 'config.toml')],
        ['本地语音包目录', path.join(surfcoreRoot, 'state', 'voice-packs', 'voice-local')],
      ],
    },
    {
      id: 'budget', title: '预算与用量',
      items: [
        ['额度设置', path.join(dshHome, 'surfcore', 'token-budget.json')],
        ['用量账本', path.join(dshHome, 'surfcore', 'token-usage-daily.json')],
      ],
    },
    {
      id: 'credentials', title: '凭据（单独确认）',
      sensitive: true,
      items: [
        ['SnowLuma/QQ 连接凭据', path.join(surfcoreRoot, 'config.json')],
        ['B站登录信息', path.join(dshHome, 'surfcore', 'bili', 'credentials.json')],
      ],
    },
  ];

  const result = groups.map((group) => ({
    id: group.id,
    title: group.title,
    sensitive: group.sensitive === true,
    items: group.items.map(([label, target]) => describePath(label, target)),
  }));
  return {
    ok: true,
    dryRun: true,
    dshHome,
    surfcoreRoot,
    profileDir,
    generatedAt: Date.now(),
    groups: result,
    totals: {
      files: result.reduce((n, g) => n + g.items.reduce((m, i) => m + (i.exists ? i.files : 0), 0), 0),
      bytes: result.reduce((n, g) => n + g.items.reduce((m, i) => m + (i.exists ? i.bytes : 0), 0), 0),
      present: result.reduce((n, g) => n + g.items.filter((i) => i.exists).length, 0),
    },
  };
}

function safeLabel(text) {
  return String(text ?? '').replace(/[\\/:*?"<>|]/g, '_').trim() || 'item';
}

/**
 * Copy selected migration sources into the new plugin's own directory.
 * The source tree is only read. Sensitive groups are skipped unless explicitly enabled.
 */
export function copyMigration({
  dshHome = resolveDshHome(),
  surfcoreRoot = path.join(os.homedir(), 'surfcore'),
  profileDir = path.join(dshHome, 'profiles', process.env.DSH_PROFILE || 'desktop'),
  destDir,
  categories = null,
  includeSensitive = false,
} = {}) {
  if (!destDir) throw new Error('destDir is required');
  const preflight = preflightMigration({ dshHome, surfcoreRoot, profileDir });
  const wanted = categories ? new Set(categories) : null;
  const copied = [];
  const skipped = [];
  for (const group of preflight.groups) {
    if (wanted && !wanted.has(group.id)) { skipped.push({ group: group.id, reason: 'not selected' }); continue; }
    if (group.sensitive && !includeSensitive) { skipped.push({ group: group.id, reason: 'sensitive; includeSensitive=false' }); continue; }
    for (const item of group.items) {
      if (!item.exists) continue;
      if (copied.some((x) => item.path === x.source || item.path.startsWith(`${x.source}${path.sep}`))) {
        skipped.push({ group: group.id, label: item.label, reason: 'already copied inside a parent directory' });
        continue;
      }
      const target = path.join(destDir, 'migration', group.id, safeLabel(item.label));
      fs.mkdirSync(path.dirname(target), { recursive: true });
      const st = fs.statSync(item.path);
      if (st.isDirectory()) fs.cpSync(item.path, target, { recursive: true, force: false, errorOnExist: true });
      else {
        fs.copyFileSync(item.path, target);
        try { fs.chmodSync(target, group.sensitive ? 0o600 : 0o640); } catch {}
      }
      copied.push({ group: group.id, label: item.label, source: item.path, target, sensitive: group.sensitive === true, files: item.files, bytes: item.bytes });
    }
  }
  const manifest = { version: 1, createdAt: Date.now(), dryRun: false, destDir, includeSensitive: Boolean(includeSensitive), copied, skipped };
  fs.mkdirSync(destDir, { recursive: true });
  fs.writeFileSync(path.join(destDir, 'migration-manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 });
  return manifest;
}
