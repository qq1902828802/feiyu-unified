/**
 * 一键交接脚本：只生成交接文档，不继续任务、不改代码、不提交、不发布。
 *
 * 用法：
 *   node scripts/handoff.mjs [--todo "下一步待办"] [--note "补充说明"] [--out <文件>] [--desktop]
 *
 * 默认输出：桌面\surfcore-handoff\HANDOFF-<YYYYMMDD-HHmm>.md（不写进仓库，避免把本机路径带进公开仓库）
 * 内容：仓库/提交状态、DSH 模块健康、当前角色/数据概况、最近完成（PROGRESS 末尾）、待办、关键配置（脱敏）、常用命令、注意事项。
 * 不读取/不输出 secrets.json、bili 凭据、accessToken、cookie 等凭据内容。
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { discoverDshBaseUrl, discoverDshSessionCookie } from './lib/dsh-dev.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
function opt(name, def = '') {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : def;
}
const flag = (name) => process.argv.includes(name);
const log = (msg) => console.log(`[handoff] ${msg}`);

function git(args) {
  try { return execFileSync('git', args, { cwd: repoRoot, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return ''; }
}
function readJson(file, fallback = null) {
  try {
    let text = fs.readFileSync(file, 'utf8');
    if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
    return JSON.parse(text);
  } catch { return fallback; }
}
function at(obj, keys, fallback = undefined) {
  let v = obj;
  for (const k of keys) { if (v == null || typeof v !== 'object') return fallback; v = v[k]; }
  return v === undefined ? fallback : v;
}
function stamp(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
}
function humanTime(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

const now = new Date();
const dataDir = path.resolve(process.env.SURFCORE_UNIFIED_DATA_DIR || path.join(os.homedir(), '.dsh', 'surfcore-unified'));
const pkg = readJson(path.join(repoRoot, 'package.json'), {});
const head = git(['rev-parse', 'HEAD']);
const branch = git(['branch', '--show-current']);
const status = git(['status', '--short']);
const remote = git(['remote', 'get-url', 'origin']);
const tag = git(['describe', '--tags', '--always']).split('\n')[0];
const commits = git(['log', '--oneline', '-8']).split('\n').filter(Boolean);

// 数据概况
const charsDir = path.join(dataDir, 'characters');
const cur = readJson(path.join(charsDir, 'current.json'), null);
const charId = String(cur?.id || '');
const charName = String(cur?.name || '');
const card = charId ? readJson(path.join(charsDir, charId, 'memory', 'memory-card.json'), null) : null;
const diary = charId ? readJson(path.join(charsDir, charId, 'diary.json'), null) : null;
const cfg = readJson(path.join(dataDir, 'config.json'), {});
const singScript = String(at(cfg, ['advanced', 'socialV2', 'sing', 'script'], '') || '');
const singCfgFile = singScript
  ? path.join(path.dirname(singScript), 'config.local.json')
  : path.join(dataDir, 'qq-ai-sing', 'pipeline', 'config.local.json');
const singLocal = readJson(singCfgFile, {});

// DSH 健康
let healthLine = '（未探测：DSH 未运行或端口不可达）';
try {
  const base = await discoverDshBaseUrl();
  if (base) {
    const cookie = discoverDshSessionCookie(base);
    const res = await fetch(`${base}/dsh-surfcore-unified/api/health`, { headers: cookie ? { cookie } : {}, signal: AbortSignal.timeout(4000) });
    if (res.ok) {
      const h = await res.json();
      const mods = Array.isArray(h?.modules) ? h.modules.map((m) => `${m.id}:${m.state}`).join(' / ') : '';
      healthLine = `${base}（ok=${h?.ok}；${mods || '无模块信息'}）`;
    } else {
      healthLine = `${base}（HTTP ${res.status}）`;
    }
  }
} catch (e) {
  healthLine = `（探测失败：${String(e?.message || e)}）`;
}

// PROGRESS 最近几节
let recentProgress = '';
try {
  const text = fs.readFileSync(path.join(repoRoot, 'docs', 'PROGRESS.md'), 'utf8');
  const parts = text.split(/^## /m).map((s) => s.trim()).filter(Boolean);
  recentProgress = parts.slice(-2).map((s) => `## ${s.slice(0, 2500)}`).join('\n\n');
} catch {}

// 最近评测报告
let evalLine = '（未找到 eval/reports 报告）';
try {
  const repDir = path.join(repoRoot, 'eval', 'reports');
  const files = fs.readdirSync(repDir).filter((f) => /^behavior-.*\.md$/.test(f)).map((f) => ({ f, m: fs.statSync(path.join(repDir, f)).mtimeMs })).sort((a, b) => b.m - a.m);
  if (files.length) evalLine = `${files[0].f}（${humanTime(new Date(files[0].m))}）`;
} catch {}

const todo = opt('--todo', '（未指定；见 docs/PROGRESS.md 末尾与 docs/PLAN-*.md）');
const note = opt('--note', '');

const modules = at(cfg, ['modules'], {});
const moduleLine = Object.entries(modules).map(([k, v]) => `${k}:${v?.enabled === false ? 'off' : 'on'}`).join(' / ');

const lines = [
  `# SurfCore 一体版交接（${humanTime(now)}）`,
  '',
  '## 当前状态',
  `- 工作目录：\`${repoRoot}\``,
  `- 分支 / HEAD：\`${branch || '?'}\` / \`${head || '?'}\`（tag/describe：${tag || '—'}）`,
  `- 工作区：${status ? `有未提交改动：\n\`\`\`\n${status}\n\`\`\`` : '干净'}`,
  `- 远程：${remote || '（未配置）'}`,
  `- 插件版本：${pkg.name || '?'} @ ${pkg.version || '?'}`,
  `- 数据目录：\`${dataDir}\``,
  `- DSH：${healthLine}`,
  `- 当前角色：${charName || '?'}（${charId || '?'}）`,
  `- 记忆卡：${Array.isArray(card?.records) ? card.records.length : 0} 条；日记：${Array.isArray(diary?.entries) ? diary.entries.length : diary?.entries ? '有' : 0} 篇`,
  `- 唱歌音色：${singLocal?.voiceId || '?'}；语音运行时：${at(cfg, ['voice', 'runtimeDir'], '') || '(空)'}`,
  `- 最近评测报告：${evalLine}`,
  `- 最近提交：\n${commits.map((c) => `  - ${c}`).join('\n') || '  - （无）'}`,
  '',
  '## 关键配置（脱敏摘要）',
  `- 会话模式：conversation.mode=${at(cfg, ['advanced', 'socialV2', 'conversation', 'mode'], '?')}；注入模式：inject.mode=${at(cfg, ['advanced', 'socialV2', 'inject', 'mode'], '?')}`,
  `- 豆包闲聊：enabled=${at(cfg, ['advanced', 'doubaoChat', 'enabled'], '?')}；memoryAsPrivate=${at(cfg, ['advanced', 'doubaoChat', 'memoryAsPrivate'], '?')}（默认 true）`,
  `- 记忆：ownerPrivateReadsDoubao=${at(cfg, ['advanced', 'memoryCard', 'sharing', 'ownerPrivateReadsDoubao'], '?')}（默认 true）；向量记忆 enabled=${at(cfg, ['advanced', 'vectorMemory', 'enabled'], '?')}`,
  `- 语音：asr.device=${at(cfg, ['voice', 'asr', 'device'], '?')}；默认音色=${at(cfg, ['voice', 'defaultVoice'], '?')}`,
  `- 模块开关：${moduleLine || '（无）'}`,
  '- 凭据：只在本机数据目录（secrets.json / bili 凭据），本交接文档不包含任何 token/cookie。',
  '',
  '## 本轮完成（docs/PROGRESS.md 末尾）',
  recentProgress || '（未读取到 PROGRESS）',
  '',
  '## 待办 / 下一步',
  todo,
  ...(note ? ['', '## 补充说明', note] : []),
  '',
  '## 常用验证 / 操作',
  '```powershell',
  `cd "${repoRoot}"`,
  'node tests/run-all.mjs        # 插件测试',
  'node eval/run-behavior.mjs    # 行为评测',
  'node scripts/smoke-test.mjs   # 本地冒烟',
  'node scripts/real-smoke.mjs --base http://127.0.0.1:<DSH端口> --data "<数据目录>"',
  '```',
  '- 改 Host 侧代码后：`plugin_manager set_plugin include:surfcore-unified false→true`（或重启 DSH）；改 `client.js` 后刷新页面。',
  '- 查 DSH 端口 / Cookie 调 API：`scripts/lib/dsh-dev.mjs` 的 `discoverDshBaseUrl()` / `discoverDshSessionCookie()`。',
  '- 打包发布方案：`docs/RELEASE.md`；`scripts/build-portable-package.mjs` + `scripts/publish-release.mjs`。',
  '',
  '## 注意事项',
  '- 数据包密码、QQ/B站凭据不要写进仓库/文档/Release；本交接文档不含凭据。',
  '- 仓库已公开（GitHub：qq1902828802/feiyu-unified）；Release v0.1.0 附件：主包 / 数据包（加密）/ 文档。',
  '- 数据整包/主包附件在本机的保存位置以实际为准（不随仓库分发；数据包为加密 zip）。',
  '- 远程已改 SSH 443（`ssh://git@ssh.github.com:443/qq1902828802/feiyu-unified.git`），本机已配 deploy key。',
  '',
];

const out = path.resolve(opt('--out', path.join(os.homedir(), 'Desktop', 'surfcore-handoff', `HANDOFF-${stamp(now)}.md`)));
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, lines.join('\n'), 'utf8');
log(`交接文档已生成：${out}`);
log('（只生成文档，未改代码、未提交、未发布、未继续任务）');
if (flag('--desktop') && !out.toLowerCase().includes(`${path.sep}desktop${path.sep}`)) {
  const dst = path.join(os.homedir(), 'Desktop', path.basename(out));
  try { fs.copyFileSync(out, dst); log(`已复制到桌面：${dst}`); } catch {}
}
