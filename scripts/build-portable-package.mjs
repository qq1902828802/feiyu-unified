/**
 * 组装 SurfCore 一体版成品（2027-01-01）：
 *   --out 目录（默认 dist/portable-release）放：
 *     SurfCore一体版-主包-v0.1.0.zip            （plugin + 主包数据模板 + weights + qq-ai-sing + overlays + docs/recipes + 预览 + manifest）
 *     SurfCore一体版-数据整包（白米）-v0.1.0.tar.gz
 *     安装.bat / 安装.ps1 / 导入数据整包.bat / 导入数据整包.ps1 / 卸载.ps1
 *     插件介绍.txt / 使用说明.txt / 内容清单.txt
 *   安装程序/导入程序都在压缩包外面，自带解压流程。
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { normalizeConfig } from '../lib/config.js';
import { exportDataPackZip } from '../lib/advanced/data-pack.js';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
function opt(name, def = '') {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : def;
}
const VERSION = '0.1.0';
const out = path.resolve(opt('--out', path.join(repoRoot, 'dist', 'portable-release')));
const dataDir = path.resolve(opt('--data', path.join(process.env.USERPROFILE || process.env.HOME || '', '.dsh', 'surfcore-unified')));
const singRuntime = path.resolve(opt('--sing-runtime', 'D:/sing-runtime'));
const qqSing = path.resolve(opt('--qq-sing', path.join(repoRoot, '..', 'qq-ai-sing')));
const dataPassword = opt('--data-password', process.env.SURFCORE_DATA_PASSWORD || '');
const packaging = path.join(repoRoot, 'packaging');
const now = Date.now();
const log = (msg) => console.log(`[build] ${msg}`);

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

rm(out);
fs.mkdirSync(out, { recursive: true });
log(`out = ${out}`);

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
    for (const name of ['index.js', 'client.js', 'qq-tool-restrict.js', 'package.json', 'cordis.patch.yml', 'icon.svg', 'README.md']) {
      copyFile(path.join(repoRoot, name), path.join(dst, name));
    }
    for (const name of ['lib', 'vendor', 'locale', 'docs', 'tests', 'eval', 'scripts']) {
      copyDir(path.join(repoRoot, name), path.join(dst, name), skip);
    }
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
    // 清理过的 state.db：去掉记忆镜像与失效 DSH 会话引用，保留聊天/出站/用量/唤醒状态
    const liveDb = path.join(dataDir, 'state.db');
    const tmpDb = path.join(dst, 'state.db');
    if (fs.existsSync(liveDb)) {
      const live = new DatabaseSync(liveDb);
      try { live.exec(`VACUUM INTO '${tmpDb.replace(/'/g, "''")}'`); } finally { live.close(); }
      const db = new DatabaseSync(tmpDb);
      try {
        db.exec(`DELETE FROM kv WHERE key LIKE 'qq:memory:%' OR key LIKE 'qq:summary:%'
          OR key IN ('pet:chat:state','diary:session:state','memory:reviewSessionId','bili:dailySessionId')`);
        db.exec('DELETE FROM conversations');
        db.exec('VACUUM');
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
      if (rel === 'pipeline/secrets/netease_cookies.json') return false;
      if (rel === 'pipeline/config.local.json') return false;
      if (/\.(pyc|pyo|log)$/.test(rel)) return false;
      return true;
    };
    copyDir(qqSing, dst, skip);
    log(`qq-ai-sing: ${listFiles(dst).length} files`);
  }

  // 5) overlays + docs/recipes + 预览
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
  }

  // 7) 主包 zip
  {
    const zipName = `SurfCore一体版-主包-v${VERSION}.zip`;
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

if (!dataPassword) throw new Error('缺少数据整包密码：请用 --data-password 或环境变量 SURFCORE_DATA_PASSWORD 指定');

// 8) 数据整包（白米，加密 zip）：不带 knowledge / sing-previews / state.db（这三样在主包）
{
  const packOut = path.join(out, '大肥鱼白米数据包.zip');
  const r = exportDataPackZip({ dataDir, out: packOut, exclude: ['knowledge', 'sing-previews', 'state.db'], now, password: dataPassword });
  if (!r.ok) throw new Error(`data pack export failed: ${r.error}`);
  log(`数据整包: ${path.basename(packOut)} (${r.files} files, ${(r.bytes / 1024 / 1024).toFixed(1)} MB, encrypted, current=${r.character?.id})`);
}

// 9) 外面的安装/导入/卸载程序 + 三份 txt
{
  for (const name of ['安装.ps1', '安装.bat', '导入数据整包.ps1', '导入数据整包.bat', '卸载.ps1']) {
    copyFile(path.join(packaging, name), path.join(out, name));
  }
  for (const name of ['插件介绍.txt', '使用说明.txt', '内容清单.txt']) {
    copyFile(path.join(packaging, 'docs', name), path.join(out, name));
  }
}

log('done');
