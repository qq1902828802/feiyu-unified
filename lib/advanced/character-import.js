/**
 * 角色载入（2026-12-31）：读角色包 tar.gz（export-character 的产物）→ 校验 manifest + sha256 →
 * 覆盖写入 characters/<id>/（同名角色先整目录备份到 backups/char-import-backup-*）→ 补 characters/index.json 条目；
 * setCurrent=true 时把 current.json 切到该角色。支持 asNewId 导入成新角色（不覆盖原角色）。
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { charactersDir, characterDir } from '../paths.js';

function readTar(buf) {
  const entries = {};
  let off = 0;
  while (off + 512 <= buf.length) {
    const name = buf.slice(off, off + 100).toString('utf8').replace(/\0.*$/, '');
    if (!name) break;
    const size = parseInt(buf.slice(off + 124, off + 136).toString('utf8').replace(/\0.*$/, '').trim() || '0', 8);
    entries[name] = buf.slice(off + 512, off + 512 + size);
    off += 512 + Math.ceil(size / 512) * 512;
  }
  return entries;
}

/**
 * @param {{dataDir: string, file: string, asNewId?: string, setCurrent?: boolean, now?: number}} opts
 * @returns {{ok: boolean, id?: string, files?: number, bytes?: number, backup?: string, setCurrent?: boolean, error?: string}}
 */
export function importCharacter({ dataDir, file = '', asNewId = '', setCurrent = false, now = Date.now() } = {}) {
  const f = String(file || '').trim();
  if (!f) return { ok: false, error: '缺少角色包路径' };
  const src = path.isAbsolute(f) ? f : path.resolve(dataDir, f);
  if (!fs.existsSync(src)) return { ok: false, error: `找不到文件：${src}` };
  let raw;
  try { raw = zlib.gunzipSync(fs.readFileSync(src)); } catch { return { ok: false, error: '不是有效的 tar.gz 文件' }; }
  const entries = readTar(raw);
  const manifestBuf = entries['manifest.json'];
  if (!manifestBuf) return { ok: false, error: '角色包里没有 manifest.json' };
  let manifest;
  try { manifest = JSON.parse(manifestBuf.toString('utf8')); } catch { return { ok: false, error: 'manifest.json 解析失败' }; }
  if (manifest?.format !== 'surfcore-character-bundle') return { ok: false, error: '不是 SurfCore 角色包（format 不匹配）' };
  const origId = String(manifest?.character?.id || '').trim();
  if (!origId) return { ok: false, error: 'manifest 缺少角色 id' };
  const targetId = String(asNewId || '').trim() || origId;
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(targetId)) return { ok: false, error: '目标角色 id 不合法（只能字母数字_-，最长 64）' };
  const prefix = `characters/${origId}/`;
  const files = [];
  for (const item of (Array.isArray(manifest.files) ? manifest.files : [])) {
    const rel = String(item?.path || '');
    if (!rel.startsWith(prefix)) return { ok: false, error: `包内路径不在角色目录：${rel}` };
    const rest = rel.slice(prefix.length);
    if (!rest || rest.includes('..') || rest.startsWith('/') || rest.includes('\\')) return { ok: false, error: `包内路径不合法：${rel}` };
    const data = entries[rel];
    if (!data) return { ok: false, error: `包里缺文件：${rel}` };
    const sha = crypto.createHash('sha256').update(data).digest('hex');
    if (item.sha256 && sha !== item.sha256) return { ok: false, error: `文件校验失败：${rel}` };
    files.push({ rel: rest, data });
  }
  if (!files.length) return { ok: false, error: '角色包里没有文件' };
  const charDir = characterDir(dataDir, targetId);
  let backup = '';
  if (fs.existsSync(charDir)) {
    const ts = new Date(now).toISOString().replace(/[-:T]/g, '').slice(0, 14);
    backup = path.join(dataDir, 'backups', `char-import-backup-${targetId}-${ts}`);
    fs.mkdirSync(path.dirname(backup), { recursive: true });
    fs.cpSync(charDir, backup, { recursive: true, force: true });
    fs.rmSync(charDir, { recursive: true, force: true });
  }
  let bytes = 0;
  for (const item of files) {
    const dst = path.join(charDir, item.rel);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.writeFileSync(dst, item.data);
    bytes += item.data.length;
  }
  const base = charactersDir(dataDir);
  const indexFile = path.join(base, 'index.json');
  let index = null;
  try { index = JSON.parse(fs.readFileSync(indexFile, 'utf8')); } catch {}
  if (!index || !Array.isArray(index.characters)) index = { version: 1, characters: [], currentId: '', epoch: 0 };
  const name = String(manifest?.character?.name || targetId);
  let entry = index.characters.find((c) => c.id === targetId);
  if (!entry) {
    entry = { id: targetId, name, updatedAt: new Date(now).toISOString() };
    index.characters.push(entry);
  } else {
    entry.name = name;
    entry.updatedAt = new Date(now).toISOString();
  }
  fs.mkdirSync(base, { recursive: true });
  let currentChanged = false;
  if (setCurrent) {
    index.currentId = targetId;
    index.epoch = (Number(index.epoch) || 0) + 1;
    fs.writeFileSync(path.join(base, 'current.json'), `${JSON.stringify({ version: 1, id: targetId, name, epoch: index.epoch, dir: charDir }, null, 2)}\n`, 'utf8');
    currentChanged = true;
  }
  fs.writeFileSync(indexFile, `${JSON.stringify(index, null, 2)}\n`, 'utf8');
  return { ok: true, id: targetId, files: files.length, bytes, backup, setCurrent: currentChanged };
}
