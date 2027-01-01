/**
 * 交接文档生成（供 scripts/handoff.mjs CLI 与 Host API /api/session/handoff 共用）。
 * 只读仓库/本机数据/DSH 会话日志，生成 markdown 到桌面；不改代码、不提交、不发布。
 * 不读取 secrets.json、bili 凭据、accessToken、cookie。
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function optArg(name, def = '', argv = process.argv) {
  const i = argv.indexOf(name);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : def;
}

function git(args) {
  try { return execFileSync('git', args, { cwd: repoRoot, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return ''; }
}
export function readJsonFile(file, fallback = null) {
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
export function stamp(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
}
export function humanTime(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
function oneLine(text, max = 300) {
  const s = String(text ?? '').replace(/\s+/g, ' ').trim();
  return s.length > max ? `${s.slice(0, max)}…` : s;
}
function safeName(text, max = 24) {
  const s = String(text ?? '').replace(/[\\/:*?"<>|\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim();
  return s.slice(0, max).replace(/[. ]+$/g, '') || '';
}
function defaultDataDir() {
  return path.resolve(process.env.SURFCORE_UNIFIED_DATA_DIR || path.join(os.homedir(), '.dsh', 'surfcore-unified'));
}
function defaultOutDir() {
  return path.join(os.homedir(), 'Desktop', 'surfcore-handoff');
}

/** 解析一个 DSH 会话日志（~/.dsh/sessions/<workspace>/<sessionId>/session.v4.jsonl[.zstd]）。 */
export function readSessionDigest(sessionId, { sessionsRoot = path.join(os.homedir(), '.dsh', 'sessions') } = {}) {
  const sid = String(sessionId ?? '').trim();
  if (!sid) return { ok: false, error: '缺少 sessionId' };
  let file = '';
  try {
    for (const d of fs.readdirSync(sessionsRoot, { withFileTypes: true })) {
      if (!d.isDirectory()) continue;
      const dir = path.join(sessionsRoot, d.name, sid);
      for (const name of ['session.v4.jsonl.zstd', 'session.v4.jsonl', 'session.v3.jsonl.zstd', 'session.jsonl.zstd', 'session.jsonl']) {
        const f = path.join(dir, name);
        if (fs.existsSync(f)) { file = f; break; }
      }
      if (file) break;
    }
  } catch {}
  if (!file) return { ok: false, error: '找不到该会话的日志文件（可能已被清理）', sessionId: sid };
  let text;
  try {
    const raw = fs.readFileSync(file);
    text = /\.zstd$/i.test(file) ? zlib.zstdDecompressSync(raw).toString('utf8') : raw.toString('utf8');
  } catch (error) {
    return { ok: false, error: `读取会话日志失败：${String(error?.message ?? error)}`, sessionId: sid, logPath: file };
  }
  let header = null;
  let title = '';
  let userCount = 0;
  let assistantCount = 0;
  let toolCount = 0;
  let turnCount = 0;
  const userMessages = [];
  const assistantMessages = [];
  const toolCalls = [];
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    let o;
    try { o = JSON.parse(line); } catch { continue; }
    if (o.type === 'session' && !header) { header = o; continue; }
    if (o.type === 'session/title' && o.data?.title) { title = String(o.data.title); continue; }
    if (o.type === 'turn/end') { turnCount += 1; continue; }
    if (o.type === 'user/message') {
      if (String(o.data?.source?.kind ?? 'user') !== 'user') continue;
      const blocks = Array.isArray(o.data?.content) ? o.data.content : [];
      const body = blocks.filter((b) => b?.type === 'text').map((b) => String(b.text ?? '')).join('\n').trim();
      if (!body || body.startsWith('<system-reminder>')) continue;
      userCount += 1;
      userMessages.push({ time: Number(o.time) || 0, text: body });
      if (userMessages.length > 12) userMessages.shift();
      continue;
    }
    if (o.type === 'assistant/message') {
      const blocks = Array.isArray(o.data?.message?.content) ? o.data.message.content : [];
      const body = blocks.filter((b) => b?.type === 'text').map((b) => String(b.text ?? '')).join('\n').trim();
      if (body) {
        assistantCount += 1;
        assistantMessages.push({ time: Number(o.time) || 0, text: body });
        if (assistantMessages.length > 8) assistantMessages.shift();
      }
      continue;
    }
    if (o.type === 'tool/call') {
      toolCount += 1;
      toolCalls.push(String(o.data?.name ?? '?'));
      if (toolCalls.length > 24) toolCalls.shift();
    }
  }
  return {
    ok: true,
    sessionId: sid,
    title: title || '',
    cwd: String(header?.cwd || ''),
    createdAt: Number(header?.createdAt) || 0,
    agentPreset: String(header?.agentPreset || ''),
    logPath: file,
    counts: { turns: turnCount, userMessages: userCount, assistantMessages: assistantCount, toolCalls: toolCount },
    userMessages,
    assistantMessages,
    toolCalls,
  };
}

/** 探测 DSH 健康（CLI 用；Host 内部调用时传 includeHealth=false）。 */
async function probeHealth() {
  try {
    const mod = await import('../scripts/lib/dsh-dev.mjs');
    const base = await mod.discoverDshBaseUrl();
    if (!base) return '（未探测：DSH 未运行或端口不可达）';
    const cookie = mod.discoverDshSessionCookie(base);
    const res = await fetch(`${base}/dsh-surfcore-unified/api/health`, { headers: cookie ? { cookie } : {}, signal: AbortSignal.timeout(4000) });
    if (!res.ok) return `${base}（HTTP ${res.status}）`;
    const h = await res.json();
    const mods = Array.isArray(h?.modules) ? h.modules.map((m) => `${m.id}:${m.state}`).join(' / ') : '';
    return `${base}（ok=${h?.ok}；${mods || '无模块信息'}）`;
  } catch (e) {
    return `（探测失败：${String(e?.message || e)}）`;
  }
}

/** 生成交接 markdown 文本。 */
export async function buildHandoffMarkdown({
  sessionId = '',
  displayTitle = '',
  todo = '',
  note = '',
  dataDir = '',
  sessionsRoot = '',
  includeHealth = true,
  now = new Date(),
} = {}) {
  const dataDirAbs = path.resolve(dataDir || defaultDataDir());
  const pkg = readJsonFile(path.join(repoRoot, 'package.json'), {});
  const head = git(['rev-parse', 'HEAD']);
  const branch = git(['branch', '--show-current']);
  const status = git(['status', '--short']);
  const remote = git(['remote', 'get-url', 'origin']);
  const tag = git(['describe', '--tags', '--always']).split('\n')[0];
  const commits = git(['log', '--oneline', '-8']).split('\n').filter(Boolean);

  const charsDir = path.join(dataDirAbs, 'characters');
  const cur = readJsonFile(path.join(charsDir, 'current.json'), null);
  const charId = String(cur?.id || '');
  const charName = String(cur?.name || '');
  const card = charId ? readJsonFile(path.join(charsDir, charId, 'memory', 'memory-card.json'), null) : null;
  const diary = charId ? readJsonFile(path.join(charsDir, charId, 'diary.json'), null) : null;
  const cfg = readJsonFile(path.join(dataDirAbs, 'config.json'), {});
  const singScript = String(at(cfg, ['advanced', 'socialV2', 'sing', 'script'], '') || '');
  const singCfgFile = singScript ? path.join(path.dirname(singScript), 'config.local.json') : path.join(dataDirAbs, 'qq-ai-sing', 'pipeline', 'config.local.json');
  const singLocal = readJsonFile(singCfgFile, {});

  let healthLine = '';
  if (includeHealth) healthLine = await probeHealth();

  let recentProgress = '';
  try {
    const text = fs.readFileSync(path.join(repoRoot, 'docs', 'PROGRESS.md'), 'utf8');
    const parts = text.split(/^## /m).map((s) => s.trim()).filter(Boolean);
    recentProgress = parts.slice(-2).map((s) => `## ${s.slice(0, 2500)}`).join('\n\n');
  } catch {}

  let evalLine = '（未找到 eval/reports 报告）';
  try {
    const repDir = path.join(repoRoot, 'eval', 'reports');
    const files = fs.readdirSync(repDir).filter((f) => /^behavior-.*\.md$/.test(f))
      .map((f) => ({ f, m: fs.statSync(path.join(repDir, f)).mtimeMs })).sort((a, b) => b.m - a.m);
    if (files.length) evalLine = `${files[0].f}（${humanTime(new Date(files[0].m))}）`;
  } catch {}

  const digest = sessionId ? readSessionDigest(sessionId, sessionsRoot ? { sessionsRoot } : undefined) : null;
  const title = String(digest?.ok ? (digest.title || displayTitle || sessionId) : (displayTitle || sessionId || ''));
  const modules = at(cfg, ['modules'], {});
  const moduleLine = Object.entries(modules).map(([k, v]) => `${k}:${v?.enabled === false ? 'off' : 'on'}`).join(' / ');

  const lines = [];
  lines.push(`# ${sessionId ? 'SurfCore 会话交接' : 'SurfCore 一体版交接'}（${humanTime(now)}）`);
  lines.push('');
  if (sessionId) {
    lines.push('## 交接的会话');
    lines.push(`- 会话 ID：\`${sessionId}\``);
    lines.push(`- 标题：${title || '（无标题）'}`);
    if (digest?.ok) {
      lines.push(`- 工作目录：\`${digest.cwd || '（未知）'}\``);
      lines.push(`- 创建时间：${digest.createdAt ? humanTime(new Date(digest.createdAt)) : '（未知）'}；预设：${digest.agentPreset || '（未知）'}`);
      lines.push(`- 会话日志：\`${digest.logPath}\``);
      lines.push(`- 统计：轮次 ${digest.counts.turns} / 用户消息 ${digest.counts.userMessages} / 助手回复 ${digest.counts.assistantMessages} / 工具调用 ${digest.counts.toolCalls}`);
      lines.push('');
      lines.push('### 最近用户消息');
      if (digest.userMessages.length) {
        for (const m of digest.userMessages) lines.push(`- ${m.time ? humanTime(new Date(m.time)) : '—'}：${oneLine(m.text, 300)}`);
      } else lines.push('- （无）');
      lines.push('');
      lines.push('### 最近助手回复');
      if (digest.assistantMessages.length) {
        for (const m of digest.assistantMessages) lines.push(`- ${m.time ? humanTime(new Date(m.time)) : '—'}：${oneLine(m.text, 500)}`);
      } else lines.push('- （无）');
      lines.push('');
      lines.push('### 最近工具调用');
      lines.push(digest.toolCalls.length ? `- ${digest.toolCalls.join('、')}` : '- （无）');
    } else {
      lines.push(`- 会话日志：${digest?.error || '未找到'}${digest?.logPath ? `（\`${digest.logPath}\`）` : ''}`);
    }
    lines.push('');
  }

  lines.push('## 当前状态');
  lines.push(`- 工作目录：\`${repoRoot}\``);
  lines.push(`- 分支 / HEAD：\`${branch || '?'}\` / \`${head || '?'}\`（tag/describe：${tag || '—'}）`);
  lines.push(`- 工作区：${status ? `有未提交改动：\n\`\`\`\n${status}\n\`\`\`` : '干净'}`);
  lines.push(`- 远程：${remote || '（未配置）'}`);
  lines.push(`- 插件版本：${pkg.name || '?'} @ ${pkg.version || '?'}`);
  lines.push(`- 数据目录：\`${dataDirAbs}\``);
  if (healthLine) lines.push(`- DSH：${healthLine}`);
  lines.push(`- 当前角色：${charName || '?'}（${charId || '?'}）`);
  lines.push(`- 记忆卡：${Array.isArray(card?.records) ? card.records.length : 0} 条；日记：${Array.isArray(diary?.entries) ? diary.entries.length : diary?.entries ? '有' : 0} 篇`);
  lines.push(`- 唱歌音色：${singLocal?.voiceId || '?'}；语音运行时：${at(cfg, ['voice', 'runtimeDir'], '') || '(空)'}`);
  lines.push(`- 最近评测报告：${evalLine}`);
  lines.push(`- 最近提交：\n${commits.map((c) => `  - ${c}`).join('\n') || '  - （无）'}`);
  lines.push('');

  lines.push('## 关键配置（脱敏摘要）');
  lines.push(`- 会话模式：conversation.mode=${at(cfg, ['advanced', 'socialV2', 'conversation', 'mode'], '?')}；注入模式：inject.mode=${at(cfg, ['advanced', 'socialV2', 'inject', 'mode'], '?')}`);
  lines.push(`- 豆包闲聊：enabled=${at(cfg, ['advanced', 'doubaoChat', 'enabled'], '?')}；memoryAsPrivate=${at(cfg, ['advanced', 'doubaoChat', 'memoryAsPrivate'], '?')}（默认 true）`);
  lines.push(`- 记忆：ownerPrivateReadsDoubao=${at(cfg, ['advanced', 'memoryCard', 'sharing', 'ownerPrivateReadsDoubao'], '?')}（默认 true）；向量记忆 enabled=${at(cfg, ['advanced', 'vectorMemory', 'enabled'], '?')}`);
  lines.push(`- 语音：asr.device=${at(cfg, ['voice', 'asr', 'device'], '?')}；默认音色=${at(cfg, ['voice', 'defaultVoice'], '?')}`);
  lines.push(`- 模块开关：${moduleLine || '（无）'}`);
  lines.push('- 凭据：只在本机数据目录（secrets.json / bili 凭据），本交接文档不包含任何 token/cookie。');
  lines.push('');

  lines.push('## 本轮完成（docs/PROGRESS.md 末尾）');
  lines.push(recentProgress || '（未读取到 PROGRESS）');
  lines.push('');

  lines.push('## 待办 / 下一步');
  const todoText = todo || (sessionId
    ? `从该会话继续：先读本交接文档和「最近用户消息 / 助手回复」；需要完整上下文时在 DSH 里打开该会话（Session ID 见上）。只交接，不自动继续任务。`
    : '（未指定；见 docs/PROGRESS.md 末尾与 docs/PLAN-*.md）');
  lines.push(todoText);
  if (note) { lines.push('', '## 补充说明', note); }
  lines.push('');
  lines.push('## 常用验证 / 操作');
  lines.push('```powershell');
  lines.push(`cd "${repoRoot}"`);
  lines.push('node tests/run-all.mjs        # 插件测试');
  lines.push('node eval/run-behavior.mjs    # 行为评测');
  lines.push('node scripts/smoke-test.mjs   # 本地冒烟');
  lines.push('node scripts/real-smoke.mjs --base http://127.0.0.1:<DSH端口> --data "<数据目录>"');
  lines.push('```');
  lines.push('- 改 Host 侧代码后：`plugin_manager set_plugin include:surfcore-unified false→true`（或重启 DSH）；改 `client.js` 后刷新页面。');
  lines.push('- 查 DSH 端口 / Cookie 调 API：`scripts/lib/dsh-dev.mjs` 的 `discoverDshBaseUrl()` / `discoverDshSessionCookie()`。');
  lines.push('- 打包发布方案：`docs/RELEASE.md`；`scripts/build-portable-package.mjs` + `scripts/publish-release.mjs`。');
  lines.push('');
  lines.push('## 注意事项');
  lines.push('- 数据包密码、QQ/B站凭据不要写进仓库/文档/Release；本交接文档不含凭据。');
  lines.push('- 仓库已公开（GitHub：qq1902828802/feiyu-unified）；Release v0.1.0 附件：主包 / 数据包（加密）/ 文档。');
  lines.push('- 数据整包/主包附件在本机的保存位置以实际为准（不随仓库分发；数据包为加密 zip）。');
  lines.push('- 远程已改 SSH 443（`ssh://git@ssh.github.com:443/qq1902828802/feiyu-unified.git`），本机已配 deploy key。');
  lines.push('');

  const fileName = `HANDOFF-${stamp(now)}${sessionId ? `-${safeName(title, 20) || safeName(sessionId, 20)}` : ''}.md`;
  return {
    markdown: lines.join('\n'),
    fileName,
    session: digest ? {
      ok: digest.ok === true,
      sessionId: digest.sessionId || sessionId,
      title,
      cwd: digest.cwd || '',
      logPath: digest.logPath || '',
      counts: digest.counts || null,
      error: digest.ok ? '' : (digest.error || ''),
    } : null,
  };
}

/** 写入交接文档；默认 桌面\surfcore-handoff\HANDOFF-<时间>[-标题].md。 */
export async function writeHandoff(opts = {}) {
  const now = opts.now instanceof Date ? opts.now : new Date();
  const built = await buildHandoffMarkdown({ ...opts, now });
  const out = path.resolve(opts.out || path.join(defaultOutDir(), built.fileName));
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, built.markdown, 'utf8');
  return { ok: true, path: out, fileName: path.basename(out), session: built.session };
}

export const HANDOFF_REPO_ROOT = repoRoot;
