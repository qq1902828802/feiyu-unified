import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const BASE = 'https://cnmeme.wiki/api/v1/integrations';

function feedbackFile(dataDir) { return path.join(dataDir, 'knowledge', 'memewiki-feedback.json'); }

export function readFeedback(dataDir) {
  try {
    const raw = JSON.parse(fs.readFileSync(feedbackFile(dataDir), 'utf8'));
    if (raw && typeof raw === 'object') {
      return {
        token: String(raw.token ?? raw.凭证?.token ?? ''),
        expiresAt: String(raw.expiresAt ?? raw.凭证?.expires_at ?? ''),
        instanceId: String(raw.instanceId ?? raw.实例id ?? ''),
        records: Array.isArray(raw.records) ? raw.records : (Array.isArray(raw.提交记录) ? raw.提交记录 : []),
      };
    }
  } catch {}
  return { token: '', expiresAt: '', instanceId: '', records: [] };
}

function writeFeedback(dataDir, data) {
  const file = feedbackFile(dataDir);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 });
}

async function request(pathname, options = {}) {
  const res = await fetch(BASE + pathname, {
    ...options,
    headers: { 'user-agent': 'SurfCoreUnified/0.1.0', ...(options.headers ?? {}) },
    signal: AbortSignal.timeout(20000),
  });
  let data = null;
  try { data = await res.json(); } catch {}
  return { status: res.status, data };
}

function errorText(r) {
  const d = r?.data;
  if (d?.detail) return Array.isArray(d.detail) ? d.detail.map((x) => x.msg || JSON.stringify(x)).join('；') : String(d.detail);
  if (d?.error) return String(d.error);
  return `HTTP ${r?.status ?? '?'}`;
}

export function feedbackStatus(dataDir) {
  const f = readFeedback(dataDir);
  return { connected: Boolean(f.token), expiresAt: f.expiresAt || null, records: f.records.slice(0, 10) };
}

export async function claimFeedbackToken(dataDir, { contact = '', nickname = '' } = {}) {
  const c = String(contact ?? '').trim();
  if (!c) return { ok: false, error: '先填联系方式（只用于领凭证，不公开）' };
  const f = readFeedback(dataDir);
  if (!f.instanceId) f.instanceId = `dsh-${Math.random().toString(36).slice(2, 10)}`;
  const r = await request('/clients', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      platform: 'dsh', client_id: f.instanceId, name: String(nickname || 'SurfCore').trim().slice(0, 100),
      contact: c.slice(0, 200), plugin_name: 'surfcore-unified', plugin_version: '0.1.0', homepage: '',
    }),
  });
  if (r.status !== 201 || !r.data?.token) return { ok: false, error: '领凭证失败：' + errorText(r) };
  f.token = r.data.token;
  f.expiresAt = r.data.expires_at ?? '';
  writeFeedback(dataDir, f);
  return { ok: true, expiresAt: f.expiresAt || '' };
}

async function fetchEntryDetail(slug) {
  try {
    const res = await fetch(`https://cnmeme.wiki/api/v1/public/memes/${encodeURIComponent(slug)}`, {
      headers: { 'user-agent': 'SurfCoreUnified/0.1.0' }, signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data?.item ?? data;
  } catch { return null; }
}

function decode(s) {
  return String(s ?? '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
}
function inline(t) {
  let s = String(t ?? '');
  s = s.replace(/<strong[^>]*>([\s\S]*?)<\/strong>/gi, '**$1**').replace(/<b[^>]*>([\s\S]*?)<\/b>/gi, '**$1**');
  s = s.replace(/<em[^>]*>([\s\S]*?)<\/em>/gi, '*$1*').replace(/<a[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, '[$2]($1)');
  s = s.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '');
  return decode(s).trim();
}
function htmlToMarkdown(html) {
  let s = String(html ?? '');
  s = s.replace(/<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/gi, (_m, n, t) => '\n' + '#'.repeat(Number(n)) + ' ' + inline(t) + '\n\n');
  s = s.replace(/<blockquote[^>]*>([\s\S]*?)<\/blockquote>/gi, (_m, t) => '\n> ' + inline(t).replace(/\n/g, '\n> ') + '\n\n');
  s = s.replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, (_m, t) => '- ' + inline(t) + '\n');
  s = s.replace(/<\/?(ul|ol)[^>]*>/gi, '\n').replace(/<p[^>]*>([\s\S]*?)<\/p>/gi, (_m, t) => inline(t) + '\n\n').replace(/<[^>]+>/g, '');
  return decode(s).replace(/\n{3,}/g, '\n\n').trim();
}
function appendSection(body, name, content) {
  const heading = `## ${name}`;
  const lines = String(body ?? '').split('\n');
  const start = lines.findIndex((line) => line.trim() === heading);
  if (start === -1) return `${String(body ?? '').trim() ? `${String(body).trim()}\n\n` : ''}${heading}\n\n${String(content).trim()}\n`;
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i += 1) if (/^#{1,2}\s/.test(lines[i])) { end = i; break; }
  const before = lines.slice(0, end).join('\n').replace(/\n+$/, '');
  const after = lines.slice(end).join('\n').replace(/^\n+/, '');
  return `${before}\n\n${String(content).trim()}${after ? `\n\n${after}` : '\n'}`;
}

export async function submitFeedback(dataDir, args = {}) {
  const f = readFeedback(dataDir);
  if (!f.token) return { ok: false, error: '还没领凭证：先在设置页连接梗维基' };
  const title = String(args.title ?? '').trim();
  const reason = String(args.reason ?? '').trim();
  const addition = String(args.addition ?? '').trim();
  if (!title) return { ok: false, error: '缺梗名（title）' };
  if (!reason) return { ok: false, error: '缺理由（reason）' };
  if (!addition) return { ok: false, error: '缺要加的内容（addition）' };
  let db;
  try { db = new DatabaseSync(path.join(dataDir, 'knowledge', 'memes.db'), { readOnly: true }); } catch { return { ok: false, error: '词库打不开' }; }
  let row;
  try { row = db.prepare('SELECT * FROM memes WHERE title = ?').get(title); } finally { db.close(); }
  if (!row) return { ok: false, error: `词库里没有「${title}」（标题要跟词库完全一致）` };
  const slug = String(row.slug ?? '').trim();
  if (!slug) return { ok: false, error: '这条词条没有 slug，提交不了' };
  const detail = await fetchEntryDetail(slug);
  if (!detail?.content_html) return { ok: false, error: '拉不到梗维基上的原文，没法在原文上追加' };
  const newBody = appendSection(htmlToMarkdown(detail.content_html), String(args.section || '用法').trim() || '用法', addition);
  const r = await request('/entry-requests', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${f.token}`, 'idempotency-key': `surfcore-unified-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}` },
    body: JSON.stringify({ kind: 'edit', entry_slug: slug, changes: { content_md: newBody.slice(0, 20000) }, reason: reason.slice(0, 2000) }),
  });
  if (r.status !== 202 || !r.data) {
    if (r.status === 401) { f.token = ''; writeFeedback(dataDir, f); return { ok: false, error: '凭证失效，请重新连接梗维基' }; }
    return { ok: false, error: '提交失败：' + errorText(r) };
  }
  const record = { at: new Date().toISOString(), title, slug, requestId: r.data.request_id ?? '', status: r.data.status ?? '' };
  f.records = [record, ...f.records].slice(0, 50);
  writeFeedback(dataDir, f);
  return { ok: true, requestId: record.requestId, status: record.status };
}
