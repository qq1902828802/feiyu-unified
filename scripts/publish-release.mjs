/**
 * 发布脚本：读取 build-portable-package.mjs 生成的 release-manifest.json，
 * 在 GitHub 创建/更新 Release（tag v<版本>），并上传三个附件（同名旧附件先删后传）。
 *
 * 用法：
 *   node scripts/publish-release.mjs --dir D:\下载\_release --version 0.1.1
 *   可选：--repo owner/name  --notes <release-notes.md>  --dry-run
 *
 * 凭据：环境变量 GH_TOKEN / GITHUB_TOKEN；没有则用 `git credential fill` 从本机 Git 凭据取。
 * 前提：release-manifest.json 里的 commit 已 push 到 GitHub（脚本会检查）。
 */
import fs from 'node:fs';
import path from 'node:path';
import https from 'node:https';
import { fileURLToPath } from 'node:url';
import { execFileSync, spawnSync } from 'node:child_process';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
function opt(name, def = '') {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : def;
}
const flag = (name) => process.argv.includes(name);
const log = (msg) => console.log(`[publish] ${msg}`);

const dir = path.resolve(opt('--dir', path.join(repoRoot, 'dist', 'release')));
const manifestFile = path.join(dir, 'release-manifest.json');
if (!fs.existsSync(manifestFile)) throw new Error(`找不到 ${manifestFile}（先运行 build-portable-package.mjs）`);
const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
const version = String(opt('--version', manifest.version || '')).trim();
if (!version) throw new Error('缺少版本号');
const tag = `v${version}`;
const repo = String(opt('--repo', manifest.repo || '')).trim();
if (!repo) throw new Error('缺少 GitHub 仓库（release-manifest.json 的 repo 或 --repo owner/name）');
const commit = String(manifest.commit || '').trim();
const assets = (Array.isArray(manifest.assets) ? manifest.assets : []).filter((a) => a && a.name);
if (!assets.length) throw new Error('release-manifest.json 里没有附件');

function getToken() {
  for (const k of ['GH_TOKEN', 'GITHUB_TOKEN']) if (process.env[k]) return process.env[k].trim();
  try {
    const r = spawnSync('git', ['credential', 'fill'], { input: 'protocol=https\nhost=github.com\n\n', encoding: 'utf8' });
    const m = String(r.stdout || '').match(/^password=(.+)$/m);
    if (m) return m[1].trim();
  } catch {}
  return '';
}
const token = getToken();
if (!token && !flag('--dry-run')) throw new Error('没有 GitHub token（设置 GH_TOKEN 或确保 git credential 可用）');

async function api(method, url, body) {
  let lastErr;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    try {
      const res = await fetch(`https://api.github.com${url}`, {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          'User-Agent': 'surfcore-release',
          Accept: 'application/vnd.github+json',
          'Content-Type': 'application/json',
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const text = await res.text();
      let data;
      try { data = text ? JSON.parse(text) : {}; } catch { data = text; }
      if (!res.ok) {
        const err = new Error(`${method} ${url} -> ${res.status} ${String(text).slice(0, 300)}`);
        err.status = res.status;
        if (res.status === 404 || res.status === 422) throw err;
        throw err;
      }
      return data;
    } catch (e) {
      lastErr = e;
      if (e.status === 404 || e.status === 422) throw e;
      await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
    }
  }
  throw lastErr;
}

function uploadAsset(file, name) {
  return new Promise((resolve, reject) => {
    const size = fs.statSync(file).size;
    const req = https.request({
      host: 'uploads.github.com',
      method: 'POST',
      path: `/repos/${repo}/releases/${releaseId}/assets?name=${encodeURIComponent(name)}`,
      headers: {
        Authorization: `Bearer ${token}`,
        'User-Agent': 'surfcore-release',
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/zip',
        'Content-Length': size,
      },
    }, (res) => {
      let data = '';
      res.on('data', (c) => { data += c; });
      res.on('end', () => {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          try { resolve(JSON.parse(data)); } catch { resolve({ raw: data }); }
        } else {
          reject(new Error(`上传 ${name} 失败：HTTP ${res.statusCode} ${data.slice(0, 300)}`));
        }
      });
    });
    req.on('error', reject);
    fs.createReadStream(file).pipe(req);
  });
}

function defaultBody() {
  const lines = [
    `## 大肥鱼插件整合包 v${version}`,
    '',
    '基于 SurfCore 架构的非官方个人整合 DSH 插件：QQ、QQ 唱歌、记忆、日记、梗百科、桌宠、语音、B站、绘图。',
    '',
    '### 附件',
  ];
  for (const a of assets) {
    if (/^SurfCore-main-/.test(a.name)) lines.push(`- \`${a.name}\`（主包；含安装/导入/卸载脚本和三份文档）`);
    else if (/^SurfCore-baimi-data-pack/.test(a.name)) lines.push(`- \`${a.name}\`（白米数据整包，可选；AES-256 加密，导入时输入密码）`);
    else if (/^SurfCore-docs-/.test(a.name)) lines.push(`- \`${a.name}\`（使用说明 / 插件介绍 / 内容清单）`);
    else lines.push(`- \`${a.name}\``);
  }
  lines.push(
    '',
    '### 安装',
    '1. 下载主包 zip，解压到任意目录（建议 `%USERPROFILE%\\.dsh\\surfcore-unified-app`）；',
    '2. 右键解压目录里的 `安装.bat` → 以管理员身份运行；',
    '3. 重启 DSH；',
    '4. 如需白米数据：把数据包 zip 放同目录，运行 `导入数据整包.bat`（会要求输入密码），或 设置 → 角色 → 导入数据整包；',
    '5. 设置 → 概览 → 一键检查；详细说明见 `使用说明.txt`。',
    '',
    '### 说明',
    '- 数据整包为加密文件，含个人角色/记忆/日记等，请勿二次分发或公开密码。',
    '- 本包仅供个人学习、研究与交流使用，禁止任何商业用途；第三方插件/工具/模型版权归原作者所有。',
  );
  return lines.join('\n');
}

const notesFile = opt('--notes', '');
const body = notesFile ? fs.readFileSync(notesFile, 'utf8') : defaultBody();

log(`repo=${repo} tag=${tag} commit=${commit || '(未记录)'} dir=${dir}`);
for (const a of assets) log(`asset: ${a.name} (${(a.size / 1024 / 1024).toFixed(2)} MB)`);
if (flag('--dry-run')) {
  log('dry-run：未调用 GitHub API、未上传');
  process.exit(0);
}

// 确认 commit 已在远端
if (commit) {
  try { await api('GET', `/repos/${repo}/git/commits/${commit}`); }
  catch (e) {
    throw new Error(`远端找不到 commit ${commit}（先 git push 再发布）：${e.message}`);
  }
} else {
  throw new Error('release-manifest.json 缺少 commit（先提交并 push 代码）');
}

// tag：不存在则创建；存在则强制指向本次 commit
try {
  await api('PATCH', `/repos/${repo}/git/refs/tags/${tag}`, { sha: commit, force: true });
  log(`tag ${tag} 已更新 -> ${commit}`);
} catch (e) {
  if (e.status === 404 || e.status === 422) {
    await api('POST', `/repos/${repo}/git/refs`, { ref: `refs/tags/${tag}`, sha: commit });
    log(`tag ${tag} 已创建 -> ${commit}`);
  } else throw e;
}

// release：存在则更新 body，不存在则创建
let release;
try {
  release = await api('GET', `/repos/${repo}/releases/tags/${tag}`);
  release = await api('PATCH', `/repos/${repo}/releases/${release.id}`, { name: `v${version} — 大肥鱼插件整合包（SurfCore 一体版）`, body });
  log(`release ${tag} 已存在，已更新说明（id=${release.id}）`);
} catch (e) {
  if (e.status !== 404) throw e;
  release = await api('POST', `/repos/${repo}/releases`, {
    tag_name: tag,
    target_commitish: commit,
    name: `v${version} — 大肥鱼插件整合包（SurfCore 一体版）`,
    body,
    draft: false,
    prerelease: false,
  });
  log(`release ${tag} 已创建（id=${release.id}）`);
}

const releaseId = release.id;
// 同名旧附件先删
const existing = await api('GET', `/repos/${repo}/releases/${releaseId}/assets?per_page=100`);
for (const old of existing) {
  if (assets.some((a) => a.name === old.name)) {
    await api('DELETE', `/repos/${repo}/releases/assets/${old.id}`);
    log(`删除旧附件 ${old.name}`);
  }
}
// 上传
for (const a of assets) {
  const file = path.join(dir, a.name);
  if (!fs.existsSync(file)) throw new Error(`找不到附件文件：${file}`);
  const r = await uploadAsset(file, a.name);
  log(`已上传 ${a.name} (id=${r.id}, ${(Number(r.size || 0) / 1024 / 1024).toFixed(2)} MB)`);
}
log(`完成：https://github.com/${repo}/releases/tag/${tag}`);
