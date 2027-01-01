/**
 * B站状态存储整合（2026-12-31）：
 *   bili/state/kv.json       ← state.db kv 里所有 `bili:*` 键（计划/作息/监听游标等）
 *   bili/state/dynamics/     ← 原 bili-dynamics/（bili-dynamics-state.json / bili-dynamics-cache.json）
 *   bili/state/share/        ← 原 bili-share/（bili-share-state.json）
 * 兼容：读先看新文件，没有再回退 kv / 旧目录（迁移前）；写新文件 + 镜像回 kv。
 */
import fs from 'node:fs';
import path from 'node:path';
import { dataPath } from '../paths.js';

export function biliStateRoot(dataDir) { return dataPath(dataDir || '', 'bili', 'state'); }
export function biliStateFile(dataDir) { return path.join(biliStateRoot(dataDir), 'kv.json'); }

function normalizeKey(key) {
  const s = String(key ?? '');
  return s.startsWith('bili:') ? s.slice('bili:'.length) : s;
}

function readAll(dataDir) {
  try {
    const j = JSON.parse(fs.readFileSync(biliStateFile(dataDir), 'utf8'));
    return j && typeof j === 'object' && !Array.isArray(j) ? j : {};
  } catch { return {}; }
}

function writeAll(dataDir, all) {
  const file = biliStateFile(dataDir);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(tmp, `${JSON.stringify(all, null, 2)}\n`, 'utf8');
  fs.renameSync(tmp, file);
}

export function readBiliKv(core, key, fallback) {
  const k = normalizeKey(key);
  const dataDir = core?.dataDir || '';
  if (dataDir) {
    const all = readAll(dataDir);
    if (Object.prototype.hasOwnProperty.call(all, k)) return all[k];
  }
  try { return core.state.kvGet(`bili:${k}`, fallback); } catch { return fallback; }
}

export function writeBiliKv(core, key, value) {
  const k = normalizeKey(key);
  const dataDir = core?.dataDir || '';
  if (dataDir) {
    const all = readAll(dataDir);
    all[k] = value;
    writeAll(dataDir, all);
  }
  try { core.state.kvSet(`bili:${k}`, value); } catch {}
}

export function deleteBiliKv(core, key) {
  const k = normalizeKey(key);
  const dataDir = core?.dataDir || '';
  if (dataDir) {
    const all = readAll(dataDir);
    if (Object.prototype.hasOwnProperty.call(all, k)) {
      delete all[k];
      writeAll(dataDir, all);
    }
  }
  try { core.state.db?.prepare?.('DELETE FROM kv WHERE key = ?')?.run(`bili:${k}`); } catch {}
}

/** 状态子目录：新位置 bili/state/<name>；迁移前新位置还没有、旧目录（bili-<name>）还在时用旧目录（兼容）。 */
export function biliStateSubdir(dataDir, name) {
  const fresh = path.join(biliStateRoot(dataDir), name);
  const legacy = dataPath(dataDir || '', `bili-${name}`);
  if (!fs.existsSync(fresh) && fs.existsSync(legacy)) return legacy;
  return fresh;
}
