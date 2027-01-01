// Development-only helpers for probing the running DSH desktop app.
// Extracted from the old SurfCore tree so dev scripts no longer import the archived checkout.
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash, createHmac } from 'node:crypto';

function listeningLoopbackPorts() {
  let out = '';
  try { out = execSync('netstat -ano -p TCP', { encoding: 'utf8', windowsHide: true }); } catch { return []; }
  const rows = [];
  for (const line of out.split(/\r?\n/)) {
    if (!line.includes('LISTENING')) continue;
    const cols = line.trim().split(/\s+/);
    const local = cols[1] ?? '';
    const pid = cols[4] ?? '';
    if (!/^127\.0\.0\.1:\d+$/.test(local)) continue;
    rows.push({ port: Number(local.split(':').pop()), pid });
  }
  return rows;
}

function processNames() {
  const map = new Map();
  try {
    const out = execSync('tasklist /fo csv /nh', { encoding: 'utf8', windowsHide: true });
    for (const line of out.split(/\r?\n/)) {
      const m = line.match(/^"([^"]+)","(\d+)"/);
      if (m) map.set(m[2], m[1]);
    }
  } catch { /* 拿不到进程名就只按端口探测 */ }
  return map;
}

async function probeDshBaseUrl(baseUrl, timeoutMs = 2000) {
  const base = String(baseUrl ?? '').trim().replace(/\/+$/, '');
  if (!base) return false;
  const probe = async (p, readJson = false) => {
    try {
      const res = await fetch(`${base}${p}`, { method: 'GET', signal: AbortSignal.timeout(timeoutMs) });
      if (res.status === 401) {
        const body = await res.text().catch(() => '');
        return /dsh web authentication required|^\s*unauthorized\s*$/i.test(String(body).trim());
      }
      if (res.status !== 200) { await res.body?.cancel?.(); return false; }
      if (readJson) {
        const body = await res.json().catch(() => null);
        return Boolean(body && typeof body === 'object' && ('modelConnection' in body || 'latestEventCursor' in body || 'sessions' in body));
      }
      const server = String(res.headers.get('server') ?? '');
      const body = await res.text().catch(() => '');
      return /dsh/i.test(server) || /dsh web authentication required/i.test(body);
    } catch { return false; }
  };
  if (await probe('/api/status', true)) return true;
  return probe('/', false);
}

/** 找到当前正在运行的 DSH Web 地址（优先 DSH_WEB_URL，其次按进程/端口探测）。 */
export async function discoverDshBaseUrl() {
  const fromEnv = String(process.env.DSH_WEB_URL || '').trim().replace(/\/+$/, '');
  if (fromEnv) return fromEnv;
  if (process.platform !== 'win32') return null;
  const names = processNames();
  const candidates = listeningLoopbackPorts()
    .filter(({ pid }) => /harness|dsh/i.test(names.get(pid) ?? ''))
    .map(({ port }) => port)
    .filter((port, i, all) => all.indexOf(port) === i);
  for (const port of candidates) {
    if (await probeDshBaseUrl(`http://127.0.0.1:${port}`)) return `http://127.0.0.1:${port}`;
  }
  return null;
}

function readBrowserSessionSecret() {
  const home = process.env.DSH_HOME || path.join(os.homedir(), '.dsh');
  const text = fs.readFileSync(path.join(home, '.credentials.yaml'), 'utf8');
  const lines = text.split(/\r?\n/);
  const idx = lines.findIndex((l) => l.trim() === 'client-connection/browser-session:');
  if (idx < 0) return null;
  let kind = '';
  let version = '';
  let secret = '';
  for (let i = idx + 1; i < lines.length && i < idx + 12; i += 1) {
    const line = lines[i];
    if (/^\S/.test(line)) break;
    const m = line.match(/^\s*(\w+):\s*(.+?)\s*$/);
    if (!m) continue;
    if (m[1] === 'kind') kind = m[2];
    if (m[1] === 'version') version = m[2];
    if (m[1] === 'secret') secret = m[2];
  }
  if (kind !== 'grant' || version !== '1' || !/^[A-Za-z0-9_-]+$/.test(secret)) return null;
  const decoded = Buffer.from(secret.replaceAll('-', '+').replaceAll('_', '/'), 'base64');
  return decoded.byteLength === 32 ? decoded : null;
}

const b64url = (buffer) => Buffer.from(buffer).toString('base64')
  .replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');

/** 用 DSH 持久化的浏览器会话密钥为本机 DSH 铸造一个会话 Cookie（不落盘、不联网）。 */
export function discoverDshSessionCookie(baseUrl, { lifetimeMs = 60 * 60 * 1000 } = {}) {
  try {
    const secret = readBrowserSessionSecret();
    if (!secret) return '';
    const authority = new URL(String(baseUrl)).host;
    const issuedAt = Date.now();
    const expiresAt = issuedAt + lifetimeMs;
    const body = b64url(Buffer.from(JSON.stringify({ version: 1, authority, issuedAt, expiresAt }), 'utf8'));
    const signature = b64url(createHmac('sha256', secret).update(body).digest());
    const name = `dsh-auth-${b64url(createHash('sha256').update(authority).digest())}`;
    return `${name}=v1.${body}.${signature}`;
  } catch {
    return '';
  }
}
