/**
 * SurfCore 一体版通用打包脚本（2027-01-01 方案）
 *
 * 产物（--out 目录）：
 *   SurfCore-main-v<版本>.zip        主包（插件 + 模板 + 权重 + qq-ai-sing + overlays + 配方 + 安装/导入/卸载脚本 + 三份文档）
 *   SurfCore-baimi-data-pack.zip     白米数据整包（AES-256 加密；可用 --skip-data-pack 跳过）
 *   SurfCore-docs-v<版本>.zip        文档（使用说明 / 插件介绍 / 内容清单，UTF-8 文件名）
 *   release-manifest.json            版本、tag、commit、附件大小 + sha256（发布脚本读取）
 *
 * 用法：
 *   $env:SURFCORE_DATA_PASSWORD='数据包密码'
 *   node scripts/build-portable-package.mjs --out D:\下载\_release --version 0.1.1 \
 *     --data C:\Users\你\.dsh\surfcore-unified --sing-runtime D:\sing-runtime --qq-sing ..\qq-ai-sing
 *
 * 选项：
 *   --version <x.y.z>     默认读 package.json 的 version；指定后会同步写入 package.json
 *   --out <dir>           默认 <repo>/dist/release
 *   --data <dir>          本机数据目录（模板 state.db / knowledge / sing-previews / 音色权重来源）
 *   --sing-runtime <dir>  默认 D:/sing-runtime
 *   --qq-sing <dir>       默认 <repo>/../qq-ai-sing
 *   --data-password <pwd> 或环境变量 SURFCORE_DATA_PASSWORD（打数据包必填）
 *   --skip-data-pack      不生成数据包
 *   --skip-tests          跳过插件测试
 *   --skip-sanitize-check 跳过脱敏检查（不推荐）
 *   --allow-dirty         允许工作树有未提交改动（默认拒绝，防止未测改动混进发布包）
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { execFileSync, spawnSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { normalizeConfig } from '../lib/config.js';
import { exportDataPackZip } from '../lib/advanced/data-pack.js';
import { FORBIDDEN_RE } from './lib/forbidden-rules.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
function opt(name, def = '') {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : def;
}
function flag(name) { return process.argv.includes(name); }
const log = (msg) => console.log(`[build] ${msg}`);

const packaging = path.join(repoRoot, 'packaging');
const now = Date.now();
const out = path.resolve(opt('--out', path.join(repoRoot, 'dist', 'release')));
const dataDir = path.resolve(opt('--data', path.join(process.env.USERPROFILE || process.env.HOME || '', '.dsh', 'surfcore-unified')));
const singRuntime = path.resolve(opt('--sing-runtime', 'D:/sing-runtime'));
const qqSing = path.resolve(opt('--qq-sing', path.join(repoRoot, '..', 'qq-ai-sing')));
const dataPassword = opt('--data-password', process.env.SURFCORE_DATA_PASSWORD || '');

// ---- 干净工作树检查（默认拒绝未提交改动，--allow-dirty 放行）----
{
  let dirty = [];
  try {
    dirty = execFileSync('git', ['status', '--porcelain'], { cwd: repoRoot, encoding: 'utf8' }).split(/\r?\n/).filter(Boolean);
  } catch { /* 非 git 目录不拦 */ }
  if (dirty.length && !flag('--allow-dirty')) {
    throw new Error(`工作树有未提交改动，拒绝打包（先提交，或加 --allow-dirty 临时放行）：\n  ${dirty.slice(0, 20).join('\n  ')}${dirty.length > 20 ? `\n  …共 ${dirty.length} 项` : ''}`);
  }
  if (dirty.length) log(`WARN: 工作树有 ${dirty.length} 项未提交改动（--allow-dirty），它们会进入发布包`);
}

// ---- 版本号（默认 package.json；--version 指定时同步写回 package.json）----
const pkgFile = path.join(repoRoot, 'package.json');
const pkg = JSON.parse(fs.readFileSync(pkgFile, 'utf8'));
let VERSION = String(opt('--version', pkg.version || '0.1.0')).trim();
if (!/^\d+\.\d+\.\d+([.-][0-9A-Za-z.-]+)?$/.test(VERSION)) throw new Error(`版本号不合法：${VERSION}`);
if (VERSION !== pkg.version) {
  pkg.version = VERSION;
  fs.writeFileSync(pkgFile, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8');
  log(`package.json version -> ${VERSION}`);
  log('WARN: package.json 已被修改；manifest.commit 记录的是当前 HEAD（不含这次改动），发布前请先提交版本号');
}

// ---- 脱敏检查 ----
if (!flag('--skip-sanitize-check')) {
  const list = (args) => { try { return execFileSync('git', args, { cwd: repoRoot, maxBuffer: 64 * 1024 * 1024 }).toString('utf8').split('\0').filter(Boolean); } catch { return []; } };
  const tracked = [...new Set([...list(['ls-files', '-z']), ...list(['ls-files', '-z', '--others', '--exclude-standard'])])];
  const hits = [];
  for (const rel of tracked) {
    if (rel === 'scripts/build-portable-package.mjs' || rel === 'scripts/lib/forbidden-rules.mjs') continue; // 检查器/规则文件自身含规则字面量
    let buf;
    try { buf = fs.readFileSync(path.join(repoRoot, rel)); } catch { continue; }
    if (buf.includes(0)) continue;
    const text = buf.toString('utf8');
    if (FORBIDDEN_RE.test(text)) hits.push(rel);
  }
  if (hits.length) throw new Error(`脱敏检查失败，以下文件含敏感内容：\n  ${hits.join('\n  ')}`);
  log('脱敏检查通过');
}

// ---- 测试 ----
if (!flag('--skip-tests')) {
  log('运行插件测试…');
  const r = spawnSync(process.execPath, [path.join(repoRoot, 'tests', 'run-all.mjs')], { cwd: repoRoot, stdio: 'inherit' });
  if (r.status !== 0) throw new Error(`插件测试失败（exit=${r.status}），已中止打包`);
  log('插件测试通过');
}

function rm(p) { fs.rmSync(p, { recursive: true, force: true }); }
function copyDir(src, dst, filter = null) {
  fs.mkdirSync(dst, { recursive: true });
  const opts = { recursive: true, force: true };
  if (typeof filter === 'function') opts.filter = filter;
  fs.cpSync(src, dst, opts);
}
function copyFile(src, dst) {
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.copyFileSync(src, dst);
}
function listFiles(root) {
  const outList = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) walk(full);
      else if (e.isFile()) outList.push({ full, rel: path.relative(root, full).split(path.sep).join('/') });
    }
  };
  walk(root);
  return outList;
}
function sha256File(file) { return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'); }

// ---- 小 zip 写入器（UTF-8 文件名，deflate；用于 docs zip）----
let crcTable = null;
function crc32(buf) {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n += 1) {
      let c = n;
      for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) crc = crcTable[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}
function writeZip(entries, outFile) {
  const parts = [];
  const central = [];
  let offset = 0;
  for (const { name, data } of entries) {
    const nameBuf = Buffer.from(name, 'utf8');
    const raw = Buffer.isBuffer(data) ? data : Buffer.from(data);
    const deflated = zlib.deflateRawSync(raw, { level: 6 });
    const crc = crc32(raw);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6); // UTF-8 文件名
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(deflated.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    parts.push(local, nameBuf, deflated);
    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(20, 4);
    cd.writeUInt16LE(20, 6);
    cd.writeUInt16LE(0x0800, 8);
    cd.writeUInt16LE(8, 10);
    cd.writeUInt32LE(crc, 16);
    cd.writeUInt32LE(deflated.length, 20);
    cd.writeUInt32LE(raw.length, 24);
    cd.writeUInt16LE(nameBuf.length, 28);
    cd.writeUInt32LE(offset, 42);
    central.push(cd, nameBuf);
    offset += 30 + nameBuf.length + deflated.length;
  }
  const cdBuf = Buffer.concat(central);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, Buffer.concat([...parts, cdBuf, eocd]));
}

rm(out);
fs.mkdirSync(out, { recursive: true });
log(`out = ${out}`);
log(`version = ${VERSION}`);

const stage = fs.mkdtempSync(path.join(os.tmpdir(), 'surfcore-mainpack-'));
try {
  // 1) 插件 bundle
  {
    const dst = path.join(stage, 'plugin');
    const skip = (src) => {
      const rel = path.relative(repoRoot, src).split(path.sep).join('/');
      if (!rel) return true;
      if (/(^|\/)(\.git|eval\/reports|dist)(\/|$)/.test(rel)) return false;
      if (/\.(log|tmp)$/.test(rel) || /\.bak-/.test(rel)) return false;
      return true;
    };
    fs.mkdirSync(dst, { recursive: true });
    // 文件集合从 package.json 的 files 清单派生（+ 测试/评测/脚本），不再手写目录白名单，避免漏目录
    const pluginEntries = new Set([...(Array.isArray(pkg.files) ? pkg.files : []), 'package.json', 'tests', 'eval', 'scripts']);
    for (const name of pluginEntries) {
      const srcPath = path.join(repoRoot, name);
      if (!fs.existsSync(srcPath)) { log(`WARN: 插件文件条目不存在：${name}`); continue; }
      if (fs.statSync(srcPath).isDirectory()) copyDir(srcPath, path.join(dst, name), skip);
      else copyFile(srcPath, path.join(dst, name));
    }
    // 确保插件 package.json 版本与本次发布一致
    const pluginPkgFile = path.join(dst, 'package.json');
    const pluginPkg = JSON.parse(fs.readFileSync(pluginPkgFile, 'utf8'));
    pluginPkg.version = VERSION;
    fs.writeFileSync(pluginPkgFile, `${JSON.stringify(pluginPkg, null, 2)}\n`, 'utf8');
    log(`plugin: ${listFiles(dst).length} files`);
  }

  // 2) 主包数据模板
  {
    const dst = path.join(stage, '主包数据模板');
    const charSrc = path.join(packaging, 'default-character');
    const charDst = path.join(dst, 'characters', 'char-default');
    copyDir(charSrc, charDst);
    const charInfo = JSON.parse(fs.readFileSync(path.join(charDst, 'character.json'), 'utf8'));
    const iso = new Date(now).toISOString();
    const index = {
      version: 1, currentId: 'char-default', epoch: 1,
      characters: [{
        version: 1, id: 'char-default', name: charInfo.name || '大肥鱼',
        createdAt: charInfo.createdAt || iso, updatedAt: charInfo.updatedAt || iso,
        source: 'builtin-default', persona: 'persona.md', memory: 'memory', bili: 'bili',
        personaMeta: charInfo.personaMeta || { name: charInfo.name || '大肥鱼' },
        lastLoadedAt: iso,
      }],
    };
    fs.writeFileSync(path.join(dst, 'characters', 'index.json'), `${JSON.stringify(index, null, 2)}\n`, 'utf8');
    fs.writeFileSync(path.join(dst, 'characters', 'current.json'), `${JSON.stringify({ version: 1, id: 'char-default', name: charInfo.name || '大肥鱼', epoch: 1, dir: '', switchedAt: iso }, null, 2)}\n`, 'utf8');
    fs.writeFileSync(path.join(dst, 'config.json'), `${JSON.stringify(normalizeConfig({}), null, 2)}\n`, 'utf8');
    for (const name of ['knowledge', 'sing-previews']) {
      const src = path.join(dataDir, name);
      if (fs.existsSync(src)) copyDir(src, path.join(dst, name));
      else log(`WARN: missing ${src}`);
    }
    // 清理过的 state.db：主包公开分发，清空运行时表只留空表结构（不能带本机聊天/出站/事件/用量/含 QQ 号的 kv）
    const liveDb = path.join(dataDir, 'state.db');
    const tmpDb = path.join(dst, 'state.db');
    if (fs.existsSync(liveDb)) {
      const live = new DatabaseSync(liveDb);
      try { live.exec(`VACUUM INTO '${tmpDb.replace(/'/g, "''")}'`); } finally { live.close(); }
      const db = new DatabaseSync(tmpDb);
      try {
        const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all().map((r) => r.name);
        for (const t of ['messages', 'outbox', 'events', 'conversations', 'kv', 'usage_daily']) {
          if (tables.includes(t)) db.exec(`DELETE FROM "${t}"`);
        }
        db.exec('VACUUM');
        // 复核：清空后的模板里不能再出现敏感串（QQ 号/本机用户名/昵称等）
        let hits = 0;
        for (const t of tables) {
          const cols = db.prepare(`PRAGMA table_info("${t}")`).all()
            .filter((c) => /CHAR|TEXT|CLOB/i.test(String(c.type)) || c.type === '')
            .map((c) => c.name);
          if (!cols.length) continue;
          for (const row of db.prepare(`SELECT ${cols.map((c) => `"${c}"`).join(',')} FROM "${t}"`).all()) {
            for (const c of cols) if (FORBIDDEN_RE.test(String(row[c] ?? ''))) hits += 1;
          }
        }
        if (hits) throw new Error(`主包 state.db 脱敏检查失败：还有 ${hits} 处敏感内容`);
        log(`state.db 模板已清空（${tables.join(' / ')}），敏感串检查 0 命中`);
      } finally { db.close(); }
    } else {
      log('WARN: live state.db missing; template will let plugin create it');
    }
    log(`主包数据模板: ${listFiles(dst).length} files, ${(listFiles(dst).reduce((a, f) => a + fs.statSync(f.full).size, 0) / 1024 / 1024).toFixed(1)} MB`);
  }

  // 3) 当前音色权重
  {
    const dst = path.join(stage, 'weights');
    copyFile(path.join(singRuntime, 'RVC', 'assets', 'weights', 'klee_full.pth'), path.join(dst, 'sing', 'klee_full.pth'));
    copyFile(path.join(singRuntime, 'RVC', 'logs', 'klee_full', 'added_IVF6549_Flat_nprobe_1_klee_full_v2.index'), path.join(dst, 'sing', 'klee_full', 'added_IVF6549_Flat_nprobe_1_klee_full_v2.index'));
    const gsv = path.join(dataDir, 'runtime', 'voice-runtime', 'models', 'unified-voice-v3');
    copyFile(path.join(gsv, 'unified-voice-v3-e10.ckpt'), path.join(dst, 'gsv', 'unified-voice-v3-e10.ckpt'));
    copyFile(path.join(gsv, 'unified-voice-v3_e8_s520.pth'), path.join(dst, 'gsv', 'unified-voice-v3_e8_s520.pth'));
    log(`weights: ${(listFiles(dst).reduce((a, f) => a + fs.statSync(f.full).size, 0) / 1024 / 1024).toFixed(1)} MB`);
  }

  // 4) qq-ai-sing 代码（不含 .git / 凭据 / 缓存 / 本机 config.local.json）
  {
    const dst = path.join(stage, 'qq-ai-sing');
    const skip = (src) => {
      const rel = path.relative(qqSing, src).split(path.sep).join('/');
      if (!rel) return true;
      if (/(^|\/)(\.git|__pycache__|node_modules|jobs|runs|artifact_cache|sources_lossless|audio|\.venv|venv)(\/|$)/.test(rel)) return false;
      if (/^pipeline\/secrets(\/|$)/.test(rel)) return false; // 凭据与本地路径说明都不进包
      if (rel === 'pipeline/config.local.json') return false;
      if (/\.(pyc|pyo|log)$/.test(rel)) return false;
      return true;
    };
    copyDir(qqSing, dst, skip);
    log(`qq-ai-sing: ${listFiles(dst).length} files`);
  }

  // 5) overlays + docs/recipes + 安装/导入/卸载脚本 + 三份文档 + 预览
  {
    copyDir(path.join(packaging, 'overlays'), path.join(stage, 'overlays'));
    copyDir(path.join(packaging, 'recipes'), path.join(stage, 'docs', 'recipes'));
    for (const name of ['安装.bat', '安装.ps1', '导入数据整包.bat', '导入数据整包.ps1', '卸载.bat', '卸载.ps1']) {
      copyFile(path.join(packaging, name), path.join(stage, name));
    }
    for (const name of ['插件介绍.txt', '使用说明.txt', '内容清单.txt']) {
      copyFile(path.join(packaging, 'docs', name), path.join(stage, name));
    }
    const d = path.join(packaging, 'default-character');
    const parts = [
      'SurfCore 一体版 — 主包默认角色模板「大肥鱼」人设卡预览',
      '========================================================',
      '注意：这只是默认模板，具体角色卡请用户在「设置 → 角色」里自行修改/完善。',
      '',
      '【角色元数据 character.json】', fs.readFileSync(path.join(d, 'character.json'), 'utf8'),
      '【核心 persona.md】', fs.readFileSync(path.join(d, 'persona.md'), 'utf8'),
      '【语气 persona.tone.md】', fs.readFileSync(path.join(d, 'persona.tone.md'), 'utf8'),
      '【日常与边界 persona.daily.md】', fs.readFileSync(path.join(d, 'persona.daily.md'), 'utf8'),
      '【场景 persona.scenes】',
    ];
    for (const f of fs.readdirSync(path.join(d, 'persona.scenes')).sort()) {
      parts.push(`--- ${f} ---`, fs.readFileSync(path.join(d, 'persona.scenes', f), 'utf8'));
    }
    parts.push('【记忆】主包默认角色不带任何记忆：memory-card.json records=[]，其余记忆文件为空。');
    fs.writeFileSync(path.join(stage, '默认角色（大肥鱼）-预览.txt'), parts.join('\r\n'), 'utf8');
  }

  // 6) 主包 manifest.json
  {
    // 产物级脱敏扫描：解压前的 stage 里所有文本文件（含 state.db 之外的文件）都不能含敏感串
    {
      const binaryExt = /\.(pth|ckpt|onnx|wav|mp3|flac|ogg|zip|gz|rar|7z|exe|dll|so|pyd|png|jpg|jpeg|webp|gif|ico|bin|pt|safetensors|npy|npz|ttf|otf|woff2?)$/i;
      const hits = [];
      for (const f of listFiles(stage)) {
        if (f.rel === 'manifest.json') continue;
        if (f.rel === 'plugin/scripts/lib/forbidden-rules.mjs') continue; // 脱敏规则文件自身含规则字面量
        const st = fs.statSync(f.full);
        if (st.size > 8 * 1024 * 1024) continue;
        if (binaryExt.test(f.rel)) continue;
        let buf; try { buf = fs.readFileSync(f.full); } catch { continue; }
        if (buf.includes(0)) continue;
        if (FORBIDDEN_RE.test(buf.toString('utf8'))) hits.push(f.rel);
      }
      if (hits.length) throw new Error(`主包产物脱敏检查失败，以下文件含敏感内容：\n  ${hits.slice(0, 20).join('\n  ')}`);
      log('主包产物脱敏扫描通过（文本文件 0 命中）');
    }
    const files = listFiles(stage).filter((f) => f.rel !== 'manifest.json').sort((a, b) => a.rel.localeCompare(b.rel));
    const manifest = { format: 'surfcore-main-pack', version: VERSION, createdAt: new Date(now).toISOString(), files: [] };
    let total = 0;
    for (const f of files) {
      const data = fs.readFileSync(f.full);
      total += data.length;
      manifest.files.push({ path: f.rel, size: data.length, sha256: crypto.createHash('sha256').update(data).digest('hex') });
    }
    manifest.counts = { files: files.length, bytes: total };
    fs.writeFileSync(path.join(stage, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
    log(`主包 manifest: ${files.length} files, total ${(total / 1024 / 1024).toFixed(1)} MB`);
    // 打包前先用 verify-package 校验 manifest（文件齐全 + 大小/sha256 一致）
    const v = spawnSync(process.execPath, [path.join(repoRoot, 'scripts', 'verify-package.mjs'), stage], { encoding: 'utf8' });
    if (v.status !== 0) throw new Error(`主包 manifest 校验失败：${String(v.stdout || v.stderr || '').slice(0, 500)}`);
    log('主包 manifest 校验通过');
  }

  // 7) 主包 zip
  {
    const zipName = `SurfCore-main-v${VERSION}.zip`;
    const zipPath = path.join(out, zipName);
    const entries = fs.readdirSync(stage).sort();
    try {
      execFileSync('tar.exe', ['-a', '-c', '-f', zipPath, '-C', stage, ...entries], { stdio: 'pipe' });
    } catch (e) {
      throw new Error(`创建主包 zip 失败：${String(e?.stderr || e?.message || e)}`);
    }
    log(`主包 zip: ${zipName} (${(fs.statSync(zipPath).size / 1024 / 1024).toFixed(1)} MB)`);
  }
} finally {
  rm(stage);
}

// 8) 数据整包（白米，加密 zip）：不带 knowledge / sing-previews / state.db（这三样在主包）
if (!flag('--skip-data-pack')) {
  if (!dataPassword) throw new Error('缺少数据整包密码：请用 --data-password 或环境变量 SURFCORE_DATA_PASSWORD 指定（或 --skip-data-pack）');
  const packOut = path.join(out, 'SurfCore-baimi-data-pack.zip');
  const r = exportDataPackZip({ dataDir, out: packOut, exclude: ['knowledge', 'sing-previews', 'state.db'], now, password: dataPassword });
  if (!r.ok) throw new Error(`data pack export failed: ${r.error}`);
  log(`数据整包: ${path.basename(packOut)} (${r.files} files, ${(r.bytes / 1024 / 1024).toFixed(1)} MB, encrypted, current=${r.character?.id})`);
} else {
  log('跳过数据整包（--skip-data-pack）');
}

// 9) 文档 zip（UTF-8 文件名）
{
  const docsOut = path.join(out, `SurfCore-docs-v${VERSION}.zip`);
  const entries = ['使用说明.txt', '插件介绍.txt', '内容清单.txt'].map((name) => ({ name, data: fs.readFileSync(path.join(packaging, 'docs', name)) }));
  writeZip(entries, docsOut);
  log(`文档 zip: ${path.basename(docsOut)} (${(fs.statSync(docsOut).size / 1024).toFixed(1)} KB)`);
}

// 10) release-manifest.json（给发布脚本用）
{
  const repo = (() => {
    try {
      const url = execFileSync('git', ['remote', 'get-url', 'origin'], { cwd: repoRoot, encoding: 'utf8' }).trim();
      const m = url.match(/github\.com(?::\d+)?[:/]([^/]+)\/([^/]+?)(?:\.git)?$/);
      return m ? `${m[1]}/${m[2]}` : '';
    } catch { return ''; }
  })();
  const commit = (() => { try { return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repoRoot, encoding: 'utf8' }).trim(); } catch { return ''; } })();
  const assets = fs.readdirSync(out).filter((n) => /^SurfCore-.*\.zip$/.test(n)).sort().map((name) => {
    const file = path.join(out, name);
    return { name, size: fs.statSync(file).size, sha256: sha256File(file) };
  });
  const manifest = {
    format: 'surfcore-release-bundle',
    version: VERSION,
    tag: `v${VERSION}`,
    repo,
    commit,
    createdAt: new Date(now).toISOString(),
    assets,
  };
  fs.writeFileSync(path.join(out, 'release-manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  log(`release-manifest.json: ${assets.map((a) => `${a.name} (${(a.size / 1024 / 1024).toFixed(1)} MB)`).join(', ')}`);
}

log('done');
log(`下一步上传：node scripts/publish-release.mjs --dir "${out}" --version ${VERSION}`);
