/**
 * 发布自检（一条命令）：打包（可选跳过）→ 产物校验 → 脱敏复核 → 打印 checklist。
 *
 * 用法：
 *   node scripts/release-check.mjs --out D:\下载\_release --version 0.1.1 \
 *     --data C:\Users\你\.dsh\surfcore-unified --sing-runtime D:\sing-runtime --qq-sing C:\Users\你\qq-ai-sing
 *   node scripts/release-check.mjs --verify-only --out D:\下载\_release --version 0.1.1
 *
 * 退出码 0 = 可发布；非 0 = 有问题（会打印原因）。
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { execFileSync, spawnSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { FORBIDDEN_RE } from './lib/forbidden-rules.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
function opt(name, def = '') { const i = argv.indexOf(name); return i >= 0 && argv[i + 1] ? argv[i + 1] : def; }
const flag = (name) => argv.includes(name);
const log = (msg) => console.log(`[release-check] ${msg}`);

const out = path.resolve(opt('--out', path.join(repoRoot, 'dist', 'release')));
const version = String(opt('--version', '')).trim();
const checks = [];
const pass = (name, detail = '') => { checks.push({ name, ok: true, detail }); log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`); };
const fail = (name, detail = '') => { checks.push({ name, ok: false, detail }); log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`); };

function sha256(file) { return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'); }
function tar() {
  for (const bin of ['tar.exe', 'tar']) {
    try { execFileSync(bin, ['--version'], { stdio: 'ignore' }); return bin; } catch { /* next */ }
  }
  throw new Error('找不到 tar 命令');
}
function tarList(zip) {
  const bin = tar();
  const r = spawnSync(bin, ['-tf', zip], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) throw new Error(`无法列出 ${path.basename(zip)}：${String(r.stderr || '').slice(0, 300)}`);
  return String(r.stdout || '').split(/\r?\n/).filter(Boolean);
}

// ---- 1) 打包（除非 --verify-only）----
if (!flag('--verify-only')) {
  const owned = new Set(['--out', '--version', '--data', '--sing-runtime', '--qq-sing', '--data-password']);
  const passthrough = [];
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--verify-only') continue;
    if (owned.has(a)) { i += 1; continue; }
    passthrough.push(a);
  }
  const buildArgs = [path.join(repoRoot, 'scripts', 'build-portable-package.mjs'), '--out', out, ...(version ? ['--version', version] : []), ...passthrough];
  log(`运行打包：node scripts/build-portable-package.mjs ${buildArgs.slice(1).join(' ')}`);
  const r = spawnSync(process.execPath, buildArgs, { cwd: repoRoot, stdio: 'inherit' });
  if (r.status !== 0) { fail('打包', `exit=${r.status}`); finish(); }
  pass('打包');
}

function finish() {
  const failed = checks.filter((c) => !c.ok);
  log(`检查项：${checks.length - failed.length}/${checks.length} 通过`);
  if (failed.length) { log(`不可发布：${failed.map((f) => f.name).join('、')}`); process.exit(1); }
  log('可发布：全部检查通过');
  process.exit(0);
}

// ---- 2) release-manifest.json ----
const manifestFile = path.join(out, 'release-manifest.json');
if (!fs.existsSync(manifestFile)) { fail('release-manifest.json 存在'); finish(); }
const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
const ver = version || manifest.version;
if (manifest.version === ver) pass('manifest.version', ver); else fail('manifest.version', `${manifest.version} != ${ver}`);
if (manifest.tag === `v${ver}`) pass('manifest.tag', manifest.tag); else fail('manifest.tag', manifest.tag);
if (/^[0-9a-f]{40}$/.test(String(manifest.commit || ''))) pass('manifest.commit', String(manifest.commit).slice(0, 10)); else fail('manifest.commit', String(manifest.commit || ''));

// ---- 3) 附件大小 / sha256 ----
for (const a of manifest.assets || []) {
  const f = path.join(out, a.name);
  if (!fs.existsSync(f)) { fail(`附件存在：${a.name}`); continue; }
  const size = fs.statSync(f).size;
  const hash = sha256(f);
  if (size !== a.size) fail(`附件大小：${a.name}`, `${size} != ${a.size}`);
  else if (hash !== a.sha256) fail(`附件 sha256：${a.name}`);
  else pass(`附件：${a.name}`, `${(size / 1024 / 1024).toFixed(2)} MB`);
}

// ---- 4) 主包内容复核 ----
const mainName = (manifest.assets || []).map((a) => a.name).find((n) => /^SurfCore-main-v/.test(n));
if (!mainName) fail('主包附件存在');
else {
  const mainZip = path.join(out, mainName);
  try {
    const entries = tarList(mainZip);
    const hasManifest = entries.includes('manifest.json');
    const hasStateDb = entries.some((e) => /(^|\/)state\.db$/.test(e)); // tar 列中文名可能编码不一致，按文件名判断
    const hasSrc = entries.some((e) => /^plugin\/src\/identity-guard\.js$/.test(e));
    const hasPluginPkg = entries.includes('plugin/package.json');
    if (hasManifest && hasStateDb && hasPluginPkg) pass('主包条目完整', `${entries.length} 个条目`);
    else fail('主包条目完整', `manifest=${hasManifest} state.db=${hasStateDb} plugin/package.json=${hasPluginPkg}`);
    if (hasSrc) pass('主包含 plugin/src/identity-guard.js'); else fail('主包含 plugin/src/identity-guard.js');
    // 解压 state.db / plugin package.json 复核
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'scu-releasecheck-'));
    try {
      const r = spawnSync(tar(), ['-xf', mainZip, '-C', tmp, 'plugin/package.json', '*state.db'], { encoding: 'utf8' });
      if (r.status !== 0) throw new Error(String(r.stderr || '').slice(0, 300));
      const pkgFile = path.join(tmp, 'plugin', 'package.json');
      const pkgVer = fs.existsSync(pkgFile) ? JSON.parse(fs.readFileSync(pkgFile, 'utf8')).version : '';
      if (pkgVer === ver) pass('主包 plugin 版本', pkgVer); else fail('主包 plugin 版本', pkgVer || '缺失');
      const dbFile = path.join(tmp, '主包数据模板', 'state.db');
      if (!fs.existsSync(dbFile)) fail('主包模板 state.db 存在');
      else {
        const db = new DatabaseSync(dbFile, { readOnly: true });
        try {
          const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all().map((x) => x.name);
          const counts = {};
          for (const t of tables) counts[t] = db.prepare(`SELECT COUNT(*) c FROM "${t}"`).get().c;
          const rows = Object.values(counts).reduce((a, b) => a + b, 0);
          if (rows === 0) pass('主包模板 state.db 为空库', `${tables.length} 张表全 0 行`);
          else fail('主包模板 state.db 为空库', JSON.stringify(counts));
          let hits = 0;
          for (const t of tables) {
            const cols = db.prepare(`PRAGMA table_info("${t}")`).all().filter((c) => /CHAR|TEXT|CLOB/i.test(String(c.type)) || c.type === '').map((c) => c.name);
            if (!cols.length) continue;
            for (const row of db.prepare(`SELECT ${cols.map((c) => `"${c}"`).join(',')} FROM "${t}"`).all()) {
            for (const c of cols) if (FORBIDDEN_RE.test(String(row[c] ?? ''))) hits += 1;
            }
          }
          if (hits === 0) pass('主包 state.db 敏感串 0 命中'); else fail('主包 state.db 敏感串', `${hits} 处`);
        } finally { db.close(); }
      }
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  } catch (e) {
    fail('主包检查', String(e?.message || e));
  }
}

// ---- 5) 文档包条目 ----
const docsName = (manifest.assets || []).map((a) => a.name).find((n) => /^SurfCore-docs-v/.test(n));
if (docsName) {
  try {
    const entries = tarList(path.join(out, docsName));
    if (entries.length === 3) pass('文档包条目', entries.length + ' 个'); else fail('文档包条目', entries.length + ' 个（应为 3）');
  } catch (e) { fail('文档包检查', String(e?.message || e)); }
}

// ---- 6) 数据包存在（加密内容不在这里解密；发布前用 import 脚本单独验证）----
const packName = (manifest.assets || []).map((a) => a.name).find((n) => /^SurfCore-baimi-data-pack/.test(n));
if (packName) pass('数据整包附件', packName); else log('提示：本次未生成数据整包（--skip-data-pack）');

finish();
