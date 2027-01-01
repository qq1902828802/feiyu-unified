/**
 * 数据整包（2027-01-01）：把整个数据目录（不含 runtime / 凭据 / 缓存）打成 tar.gz，用于换机迁移或备份。
 * 格式：manifest.json { format:'surfcore-data-pack', version:1, files:[{path,size,sha256}], currentCharacter, counts }
 * 导入：校验 manifest + sha256 → 备份会被覆盖的数据 → 写回数据目录 → 合并角色索引、切换当前角色、
 *       保留目标机凭据与已配置的本机路径。state.db 可离线替换，也可通过 liveStateDb 在线合并。
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { charactersDir, characterDir } from '../paths.js';

export const DATA_PACK_FORMAT = 'surfcore-data-pack';

// 数据整包允许的顶层条目（凭据、runtime、备份、截图、生成图工作区不在内）
const ALLOWED_TOP = new Set([
  'characters', 'config.json', 'bili.config.json', 'self-identity.json', 'stickers.json',
  'state.db', 'knowledge', 'sing-previews', 'pet', 'voice', 'diary', 'memory', 'budget',
  'roles', 'tools', 'doubao-chat', 'bili', 'migration-manifest.json',
]);

/** 数据整包内路径是否允许（相对数据目录，正斜杠）。 */
export function dataPackPathAllowed(rel) {
  if (typeof rel !== 'string' || !rel) return false;
  if (rel.includes('\\') || rel.includes('\0') || rel.startsWith('/')) return false;
  if (/^[A-Za-z]:/.test(rel)) return false;
  const parts = rel.split('/');
  if (parts.some((p) => p === '' || p === '.' || p === '..')) return false;
  const top = parts[0];
  if (!ALLOWED_TOP.has(top)) return false;
  if (top === 'voice' && !(parts.length === 2 && parts[1] === 'config.toml')) return false;
  if (top === 'bili' && parts.length === 2 && (parts[1] === 'credentials.json' || parts[1] === 'owner-credentials.json')) return false;
  if (/\.(log|tmp)$/i.test(rel)) return false;
  return true;
}

function tarHeader(name, size, mtime = 0, mode = 0o644) {
  const buf = Buffer.alloc(512, 0);
  const write = (str, off, len) => { Buffer.from(String(str), 'utf8').copy(buf, off, 0, Math.min(len, Buffer.byteLength(String(str), 'utf8'))); };
  write(name, 0, 100);
  write(mode.toString(8).padStart(7, '0'), 100, 8);
  write('0000000', 108, 8);
  write('0000000', 116, 8);
  write(size.toString(8).padStart(11, '0'), 124, 12);
  write(Math.max(0, Math.floor(mtime / 1000)).toString(8).padStart(11, '0'), 136, 12);
  buf.fill(0x20, 148, 156);
  buf[156] = 0x30;
  write('ustar', 257, 6);
  write('00', 263, 2);
  let sum = 0;
  for (let i = 0; i < 512; i += 1) sum += buf[i];
  write(sum.toString(8).padStart(6, '0') + '\0 ', 148, 8);
  return buf;
}

function tarAppend(parts, name, data, mtime) {
  const content = Buffer.isBuffer(data) ? data : Buffer.from(String(data), 'utf8');
  parts.push(tarHeader(name, content.length, mtime));
  parts.push(content);
  const pad = (512 - (content.length % 512)) % 512;
  if (pad) parts.push(Buffer.alloc(pad, 0));
}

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

// ---- AES-256 加密 zip（WinZip AE-2，兼容 7-Zip / WinRAR / Bandizip）----
function aesCtrXor(data, key) {
  const out = Buffer.allocUnsafe(data.length);
  const blocks = Math.ceil(data.length / 16);
  const ecb = crypto.createCipheriv('aes-256-ecb', key, null);
  ecb.setAutoPadding(false);
  const chunkBlocks = 4096;
  for (let b = 0; b < blocks; b += chunkBlocks) {
    const n = Math.min(chunkBlocks, blocks - b);
    const ctr = Buffer.alloc(n * 16);
    for (let i = 0; i < n; i += 1) {
      let v = b + i + 1; // WinZip AES CTR：128 位小端计数器，从 1 开始
      const off = i * 16;
      for (let j = 0; j < 8 && v > 0; j += 1) { ctr[off + j] = v & 0xff; v = Math.floor(v / 256); }
    }
    const ks = ecb.update(ctr);
    const start = b * 16;
    const end = Math.min(data.length, start + n * 16);
    for (let i = start; i < end; i += 1) out[i] = data[i] ^ ks[i - start];
  }
  ecb.final();
  return out;
}

function dosDateTime(d) {
  const time = ((d.getHours() & 0x1f) << 11) | ((d.getMinutes() & 0x3f) << 5) | (Math.floor(d.getSeconds() / 2) & 0x1f);
  const date = (((d.getFullYear() - 1980) & 0x7f) << 9) | (((d.getMonth() + 1) & 0x0f) << 5) | (d.getDate() & 0x1f);
  return { time, date };
}

function writeAesZip(entries, password, now) {
  const { time, date } = dosDateTime(new Date(now));
  const parts = [];
  const central = [];
  let offset = 0;
  for (const ent of entries) {
    const nameBuf = Buffer.from(ent.name, 'utf8');
    const raw = Buffer.isBuffer(ent.data) ? ent.data : Buffer.from(ent.data);
    const deflated = zlib.deflateRawSync(raw, { level: 6 });
    const method = 8;
    const salt = crypto.randomBytes(16);
    const keyLen = 32;
    const dk = crypto.pbkdf2Sync(Buffer.from(String(password), 'utf8'), salt, 1000, keyLen * 2 + 2, 'sha1');
    const encKey = dk.subarray(0, keyLen);
    const macKey = dk.subarray(keyLen, keyLen * 2);
    const verifier = dk.subarray(keyLen * 2);
    const ciphertext = aesCtrXor(deflated, encKey);
    const auth = crypto.createHmac('sha1', macKey).update(ciphertext).digest().subarray(0, 10);
    const data = Buffer.concat([salt, verifier, ciphertext, auth]);
    const extra = Buffer.alloc(11);
    extra.writeUInt16LE(0x9901, 0);
    extra.writeUInt16LE(7, 2);
    extra.writeUInt16LE(2, 4); // AE-2
    extra.write('AE', 6, 'ascii');
    extra[8] = 3; // AES-256
    extra.writeUInt16LE(method, 9);
    const flags = 0x0001 | 0x0800;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(51, 4);
    local.writeUInt16LE(flags, 6);
    local.writeUInt16LE(99, 8);
    local.writeUInt16LE(time, 10);
    local.writeUInt16LE(date, 12);
    local.writeUInt32LE(0, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(extra.length, 28);
    parts.push(local, nameBuf, extra, data);
    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(51, 4);
    cd.writeUInt16LE(51, 6);
    cd.writeUInt16LE(flags, 8);
    cd.writeUInt16LE(99, 10);
    cd.writeUInt16LE(time, 12);
    cd.writeUInt16LE(date, 14);
    cd.writeUInt32LE(0, 16);
    cd.writeUInt32LE(data.length, 20);
    cd.writeUInt32LE(raw.length, 24);
    cd.writeUInt16LE(nameBuf.length, 28);
    cd.writeUInt16LE(extra.length, 30);
    cd.writeUInt16LE(0, 32);
    cd.writeUInt16LE(0, 34);
    cd.writeUInt16LE(0, 36);
    cd.writeUInt32LE(0, 38);
    cd.writeUInt32LE(offset, 42);
    central.push(cd, nameBuf, extra);
    offset += 30 + nameBuf.length + extra.length + data.length;
  }
  const cdBuf = Buffer.concat(central);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);
  return Buffer.concat([...parts, cdBuf, eocd]);
}

function readZipEntries(buf) {
  if (buf.length < 22 || buf.readUInt32LE(0) !== 0x04034b50) throw new Error('不是有效的 zip 文件');
  let eocd = -1;
  const min = Math.max(0, buf.length - 65557);
  for (let i = buf.length - 22; i >= min; i -= 1) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('不是有效的 zip 文件');
  const total = buf.readUInt16LE(eocd + 10);
  let cdOff = buf.readUInt32LE(eocd + 16);
  const entries = [];
  for (let i = 0; i < total; i += 1) {
    if (buf.readUInt32LE(cdOff) !== 0x02014b50) throw new Error('zip 中央目录损坏');
    const flags = buf.readUInt16LE(cdOff + 8);
    const method = buf.readUInt16LE(cdOff + 10);
    const compSize = buf.readUInt32LE(cdOff + 20);
    const uncompSize = buf.readUInt32LE(cdOff + 24);
    const nameLen = buf.readUInt16LE(cdOff + 28);
    const extraLen = buf.readUInt16LE(cdOff + 30);
    const commentLen = buf.readUInt16LE(cdOff + 32);
    const localOff = buf.readUInt32LE(cdOff + 42);
    const name = buf.subarray(cdOff + 46, cdOff + 46 + nameLen).toString('utf8');
    const extra = buf.subarray(cdOff + 46 + nameLen, cdOff + 46 + nameLen + extraLen);
    let aes = null;
    for (let p = 0; p + 4 <= extra.length;) {
      const id = extra.readUInt16LE(p);
      const sz = extra.readUInt16LE(p + 2);
      if (id === 0x9901 && sz >= 7 && p + 11 <= extra.length) {
        aes = { version: extra.readUInt16LE(p + 4), vendor: extra.subarray(p + 6, p + 8).toString('ascii'), strength: extra[p + 8], method: extra.readUInt16LE(p + 9) };
        break;
      }
      p += 4 + sz;
    }
    if (buf.readUInt32LE(localOff) !== 0x04034b50) throw new Error('zip 本地头损坏');
    const lNameLen = buf.readUInt16LE(localOff + 26);
    const lExtraLen = buf.readUInt16LE(localOff + 28);
    const dataStart = localOff + 30 + lNameLen + lExtraLen;
    entries.push({ name, flags, method, compSize, uncompSize, aes, data: buf.subarray(dataStart, dataStart + compSize) });
    cdOff += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

function decryptZip(buf, password) {
  const entries = readZipEntries(buf);
  const out = {};
  for (const e of entries) {
    if (e.name.endsWith('/')) continue;
    if (e.aes) {
      if (!password) throw new Error('数据整包已加密，请输入密码');
      const strength = e.aes.strength;
      const keyLen = strength === 3 ? 32 : strength === 2 ? 24 : 16;
      const saltLen = strength === 3 ? 16 : strength === 2 ? 12 : 8;
      if (e.data.length < saltLen + 2 + 10) throw new Error('加密数据损坏');
      const salt = e.data.subarray(0, saltLen);
      const storedVerifier = e.data.subarray(saltLen, saltLen + 2);
      const ciphertext = e.data.subarray(saltLen + 2, e.data.length - 10);
      const auth = e.data.subarray(e.data.length - 10);
      const dk = crypto.pbkdf2Sync(Buffer.from(String(password), 'utf8'), salt, 1000, keyLen * 2 + 2, 'sha1');
      const encKey = dk.subarray(0, keyLen);
      const macKey = dk.subarray(keyLen, keyLen * 2);
      const verifier = dk.subarray(keyLen * 2);
      if (!crypto.timingSafeEqual(verifier, storedVerifier)) throw new Error('密码错误');
      const plain = aesCtrXor(ciphertext, encKey);
      const mac = crypto.createHmac('sha1', macKey).update(ciphertext).digest().subarray(0, 10);
      if (!crypto.timingSafeEqual(mac, auth)) throw new Error('密码错误或数据损坏');
      out[e.name] = e.aes.method === 8 ? zlib.inflateRawSync(plain) : plain;
    } else {
      out[e.name] = e.method === 8 ? zlib.inflateRawSync(e.data) : e.data;
    }
  }
  return out;
}

function readJsonFile(file, fallback = null) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}

function listFiles(root) {
  const out = [];
  const walk = (dir) => {
    let entries = [];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) walk(full);
      else if (e.isFile()) out.push({ full, rel: path.relative(root, full).split(path.sep).join('/') });
    }
  };
  walk(root);
  return out;
}

function copyTree(src, dst, skipRel = () => false) {
  const st = fs.statSync(src);
  if (st.isDirectory()) {
    fs.mkdirSync(dst, { recursive: true });
    for (const e of fs.readdirSync(src, { withFileTypes: true })) {
      if (skipRel(e.name)) continue;
      copyTree(path.join(src, e.name), path.join(dst, e.name), (rel) => skipRel(`${e.name}/${rel}`));
    }
  } else if (st.isFile()) {
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(src, dst);
  }
}

/**
 * 导出数据整包。
 * @param {{dataDir: string, out?: string, now?: number}} opts
 * @returns {{ok: boolean, out?: string, bytes?: number, files?: number, character?: {id: string, name: string}, error?: string}}
 */
function collectDataPack({ dataDir, now = Date.now(), exclude = [] }) {
  if (!dataDir || !fs.existsSync(dataDir)) return { ok: false, error: `数据目录不存在：${dataDir}` };
  const cur = readJsonFile(path.join(charactersDir(dataDir), 'current.json'), {}) || {};
  const ex = Array.isArray(exclude) ? exclude : [];
  const excluded = (rel) => ex.some((e) => { const p = String(e || '').replace(/\/+$/, ''); return p && (rel === p || rel.startsWith(`${p}/`)); });
  const all = listFiles(dataDir).filter((f) => dataPackPathAllowed(f.rel) && !excluded(f.rel)).sort((a, b) => a.rel.localeCompare(b.rel));
  if (!all.length) return { ok: false, error: '数据目录里没有可打包的文件' };
  const manifest = {
    format: DATA_PACK_FORMAT,
    version: 1,
    createdAt: new Date(now).toISOString(),
    currentCharacter: { id: String(cur.id || ''), name: String(cur.name || '') },
    files: [],
    counts: { files: 0, bytes: 0 },
  };
  const items = [];
  for (const f of all) {
    const data = fs.readFileSync(f.full);
    manifest.files.push({ path: f.rel, size: data.length, sha256: crypto.createHash('sha256').update(data).digest('hex') });
    manifest.counts.files += 1;
    manifest.counts.bytes += data.length;
    items.push({ rel: f.rel, data, mtimeMs: fs.statSync(f.full).mtimeMs });
  }
  return { ok: true, manifest, items };
}

export function exportDataPack({ dataDir, out = '', now = Date.now(), exclude = [] } = {}) {
  const collected = collectDataPack({ dataDir, now, exclude });
  if (!collected.ok) return collected;
  const { manifest, items } = collected;
  const parts = [];
  for (const item of items) {
    tarAppend(parts, item.rel, item.data, item.mtimeMs);
  }
  tarAppend(parts, 'manifest.json', `${JSON.stringify(manifest, null, 2)}\n`, now);
  parts.push(Buffer.alloc(1024, 0));
  const gz = zlib.gzipSync(Buffer.concat(parts), { level: 6 });
  const outFile = out || path.join(dataDir, 'backups', `surfcore-data-pack-${new Date(now).toISOString().replace(/[-:T]/g, '').slice(0, 14)}.tar.gz`);
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, gz);
  return { ok: true, out: outFile, bytes: gz.length, files: manifest.counts.files, character: manifest.currentCharacter };
}

/**
 * 导出加密数据整包（AES-256 zip，WinZip AE-2）。文件名可用 .zip。
 */
export function exportDataPackZip({ dataDir, out = '', now = Date.now(), exclude = [], password = '' } = {}) {
  if (!password) return { ok: false, error: '缺少压缩包密码' };
  const collected = collectDataPack({ dataDir, now, exclude });
  if (!collected.ok) return collected;
  const { manifest, items } = collected;
  const entries = items.map((it) => ({ name: it.rel, data: it.data }));
  entries.push({ name: 'manifest.json', data: Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, 'utf8') });
  const zip = writeAesZip(entries, String(password), now);
  const outFile = out || path.join(dataDir, 'backups', `surfcore-data-pack-${new Date(now).toISOString().replace(/[-:T]/g, '').slice(0, 14)}.zip`);
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, zip);
  return { ok: true, out: outFile, bytes: zip.length, files: manifest.counts.files, character: manifest.currentCharacter };
}

function preserveConfigPaths(targetCfg, existingCfg, dataDir) {
  const out = targetCfg && typeof targetCfg === 'object' ? targetCfg : {};
  const ex = existingCfg && typeof existingCfg === 'object' ? existingCfg : {};
  const get = (obj, keys) => { let v = obj; for (const k of keys) { if (v == null) return undefined; v = v[k]; } return v; };
  const set = (obj, keys, value) => {
    let v = obj;
    for (let i = 0; i < keys.length - 1; i += 1) {
      if (!v[keys[i]] || typeof v[keys[i]] !== 'object') v[keys[i]] = {};
      v = v[keys[i]];
    }
    v[keys[keys.length - 1]] = value;
  };
  // 本机路径：目标机已有非空值就保留；否则把包里的旧机器路径改成目标机默认
  const pathFields = [
    ['qq', 'snowlumaHome'], ['qq', 'snowlumaLauncher'],
    ['advanced', 'socialV2', 'sing', 'root'], ['advanced', 'socialV2', 'sing', 'python'],
    ['advanced', 'socialV2', 'sing', 'script'], ['advanced', 'socialV2', 'sing', 'jobsDir'],
    ['voice', 'runtimeDir'],
  ];
  for (const keys of pathFields) {
    const ev = get(ex, keys);
    if (typeof ev === 'string' && ev.trim()) set(out, keys, ev);
  }
  // 唱歌数据目录：目标机没有就指向 <dataDir>/qq-ai-sing-data，并清掉旧的 jobsDir（留空由 root 推导）
  const sing = get(out, ['advanced', 'socialV2', 'sing']);
  if (sing && typeof sing === 'object') {
    if (!String(get(ex, ['advanced', 'socialV2', 'sing', 'root']) || '').trim()) sing.root = path.join(dataDir, 'qq-ai-sing-data');
    if (!get(ex, ['advanced', 'socialV2', 'sing', 'jobsDir']) && String(sing.jobsDir || '').trim()) sing.jobsDir = '';
  }
  // 包里的本机绝对路径（SnowLuma/qq-ai-sing）：目标机没有对应文件且目标配置为空 → 留空，等目标机配置
  for (const keys of [['qq', 'snowlumaHome'], ['qq', 'snowlumaLauncher'], ['advanced', 'socialV2', 'sing', 'python'], ['advanced', 'socialV2', 'sing', 'script']]) {
    const ev = get(ex, keys);
    if (typeof ev === 'string' && ev.trim()) continue;
    const pv = String(get(out, keys) || '').trim();
    if (pv && !fs.existsSync(pv)) set(out, keys, '');
  }
  // modelSync：目标机已配置过模型就保留目标机的
  const exSync = ex.modelSync;
  if (exSync && (String(exSync.provider || '').trim() || String(exSync.model || '').trim())) {
    out.modelSync = exSync;
  } else if (out.modelSync && typeof out.modelSync === 'object') {
    // 目标机没配过模型：包里的模型 ID 属于旧机器，清空，等目标机在设置里选
    out.modelSync = { ...out.modelSync, provider: '', model: '', mode: 'none', lastSyncAt: 0 };
  }
  return out;
}

/**
 * 导入数据整包。
 * @param {{dataDir: string, file?: string, now?: number, liveStateDb?: any}} opts
 * @returns {{ok: boolean, files?: number, bytes?: number, backup?: string, current?: {id: string, name: string}, keptCharacters?: string[], stateMerged?: boolean, error?: string}}
 */
export function importDataPack({ dataDir, file = '', now = Date.now(), liveStateDb = null, password = '' } = {}) {
  const f = String(file || '').trim();
  if (!f) return { ok: false, error: '缺少数据整包路径' };
  const src = path.isAbsolute(f) ? f : path.resolve(dataDir, f);
  if (!fs.existsSync(src)) return { ok: false, error: `找不到文件：${src}` };
  let entries;
  try {
    const fileBuf = fs.readFileSync(src);
    if (fileBuf.length >= 4 && fileBuf[0] === 0x50 && fileBuf[1] === 0x4b) {
      entries = decryptZip(fileBuf, password);
    } else {
      let raw;
      try { raw = zlib.gunzipSync(fileBuf); } catch { return { ok: false, error: '不是有效的数据整包文件（tar.gz / zip）' }; }
      entries = readTar(raw);
    }
  } catch (err) {
    return { ok: false, error: String(err?.message || err) };
  }
  const manifestBuf = entries['manifest.json'];
  if (!manifestBuf) return { ok: false, error: '数据整包里没有 manifest.json' };
  let manifest;
  try { manifest = JSON.parse(manifestBuf.toString('utf8')); } catch { return { ok: false, error: 'manifest.json 解析失败' }; }
  if (manifest?.format !== DATA_PACK_FORMAT) return { ok: false, error: '不是 SurfCore 数据整包（format 不匹配）' };
  const list = Array.isArray(manifest.files) ? manifest.files : [];
  if (!list.length) return { ok: false, error: '数据整包里没有文件' };
  const files = [];
  let totalBytes = 0;
  for (const item of list) {
    const rel = String(item?.path || '');
    if (!dataPackPathAllowed(rel)) return { ok: false, error: `包内路径不允许：${rel}` };
    const data = entries[rel];
    if (!data) return { ok: false, error: `包里缺文件：${rel}` };
    const sha = crypto.createHash('sha256').update(data).digest('hex');
    if (item.sha256 && sha !== item.sha256) return { ok: false, error: `文件校验失败：${rel}` };
    files.push({ rel, data });
    totalBytes += data.length;
  }
  const ts = new Date(now).toISOString().replace(/[-:T]/g, '').slice(0, 14);
  // 1) 备份会被覆盖的顶层条目（不备份凭据）
  const backupDir = path.join(dataDir, 'backups', `data-pack-backup-${ts}`);
  fs.mkdirSync(backupDir, { recursive: true });
  const tops = [...new Set(files.map((x) => x.rel.split('/')[0]))];
  const skipCred = (rel) => /^(secrets\.json|bili\/(credentials|owner-credentials)\.json|state\.db-(shm|wal))$/.test(rel);
  for (const top of tops) {
    const cur = path.join(dataDir, top);
    if (!fs.existsSync(cur)) continue;
    if (top === 'state.db' && liveStateDb?.exec) {
      try { liveStateDb.exec(`VACUUM INTO '${path.join(backupDir, 'state.db').replace(/'/g, "''")}'`); continue; } catch {}
    }
    copyTree(cur, path.join(backupDir, top), skipCred);
  }
  // 2) 写文件（config.json 单独处理；state.db 可在线合并）
  const existingCfg = readJsonFile(path.join(dataDir, 'config.json'), null);
  const existingIndex = readJsonFile(path.join(charactersDir(dataDir), 'index.json'), null);
  const packConfigBuf = entries['config.json'];
  let stateMerged = false;
  let tmpState = '';
  for (const item of files) {
    const dst = path.join(dataDir, ...item.rel.split('/'));
    if (item.rel === 'state.db' && liveStateDb?.exec) {
      tmpState = path.join(dataDir, `state.db.import-${process.pid}-${now}.tmp`);
      fs.writeFileSync(tmpState, item.data);
      continue;
    }
    if (item.rel === 'config.json') continue;
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.writeFileSync(dst, item.data);
  }
  if (packConfigBuf) {
    let packCfg;
    try { packCfg = JSON.parse(packConfigBuf.toString('utf8')); } catch { packCfg = null; }
    const merged = packCfg ? preserveConfigPaths(packCfg, existingCfg, dataDir) : existingCfg;
    if (merged) fs.writeFileSync(path.join(dataDir, 'config.json'), `${JSON.stringify(merged, null, 2)}\n`, 'utf8');
  }
  // 3) 在线合并 state.db（ATTACH 包内 DB，按表覆盖）
  if (tmpState) {
    try {
      const tables = ['messages', 'outbox', 'conversations', 'kv', 'events', 'usage_daily'];
      liveStateDb.exec(`ATTACH DATABASE '${tmpState.replace(/'/g, "''")}' AS pack`);
      liveStateDb.exec('BEGIN');
      for (const t of tables) {
        try {
          liveStateDb.exec(`DELETE FROM ${t}`);
          liveStateDb.exec(`INSERT INTO ${t} SELECT * FROM pack.${t}`);
        } catch {}
      }
      liveStateDb.exec('COMMIT');
      liveStateDb.exec('DETACH DATABASE pack');
      stateMerged = true;
    } catch {
      try { liveStateDb.exec('ROLLBACK'); } catch {}
      try { liveStateDb.exec('DETACH DATABASE pack'); } catch {}
      // 回退：留作待导入文件，下次启动前由 core 处理
      try { fs.renameSync(tmpState, path.join(dataDir, 'state.db.import-pending')); } catch {}
    } finally {
      try { if (fs.existsSync(tmpState)) fs.unlinkSync(tmpState); } catch {}
    }
  }
  // 4) 合并角色索引：保留目标机已有但包里没有的角色（如默认角色），当前角色切到包里的
  const base = charactersDir(dataDir);
  const packIndex = readJsonFile(path.join(base, 'index.json'), null);
  let index = packIndex && Array.isArray(packIndex.characters)
    ? packIndex
    : { version: 1, currentId: '', epoch: 0, characters: [] };
  const existingChars = Array.isArray(existingIndex?.characters) ? existingIndex.characters : [];
  const keptCharacters = [];
  for (const item of existingChars) {
    if (!item?.id || index.characters.some((c) => c.id === item.id)) continue;
    if (!fs.existsSync(path.join(base, item.id))) continue;
    index.characters.push(item);
    keptCharacters.push(item.id);
  }
  const packCurrent = readJsonFile(path.join(base, 'current.json'), null);
  const curId = String(packCurrent?.id || manifest?.currentCharacter?.id || index.currentId || '').trim();
  if (curId) {
    const charDir = characterDir(dataDir, curId);
    const name = String(packCurrent?.name || manifest?.currentCharacter?.name || index.characters.find((c) => c.id === curId)?.name || curId);
    const epoch = Math.max(Number(existingIndex?.epoch) || 0, Number(index.epoch) || 0) + 1;
    index.currentId = curId;
    index.epoch = epoch;
    fs.writeFileSync(path.join(base, 'current.json'), `${JSON.stringify({ version: 1, id: curId, name, epoch, dir: charDir, switchedAt: new Date(now).toISOString() }, null, 2)}\n`, 'utf8');
  }
  fs.mkdirSync(base, { recursive: true });
  fs.writeFileSync(path.join(base, 'index.json'), `${JSON.stringify(index, null, 2)}\n`, 'utf8');
  return {
    ok: true, files: files.length, bytes: totalBytes, backup: backupDir,
    current: curId ? { id: curId, name: String(packCurrent?.name || manifest?.currentCharacter?.name || curId) } : null,
    keptCharacters, stateMerged,
  };
}
