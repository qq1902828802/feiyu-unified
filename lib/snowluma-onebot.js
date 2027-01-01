import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';

function normalizeHost(host) {
  const h = String(host || '').trim();
  if (!h || h === '0.0.0.0' || h === '::') return '127.0.0.1';
  return h;
}

function endpointUrl(protocol, server) {
  const host = normalizeHost(server?.host);
  const port = Number(server?.port) || 0;
  if (!port) return '';
  const p = String(server?.path || '/');
  return `${protocol}://${host}:${port}${p.startsWith('/') ? p : `/${p}`}`;
}

function tcpOpen(port, host = '127.0.0.1', timeoutMs = 350) {
  return new Promise((resolve) => {
    if (!port) { resolve(false); return; }
    const sock = net.connect({ host, port });
    let done = false;
    const finish = (ok) => {
      if (done) return;
      done = true;
      try { sock.destroy(); } catch {}
      resolve(ok);
    };
    sock.once('connect', () => finish(true));
    sock.once('error', () => finish(false));
    sock.setTimeout(timeoutMs, () => finish(false));
  });
}

async function loginInfo(candidate) {
  if (!candidate.httpUrl) return null;
  try {
    const url = `${candidate.httpUrl.replace(/\/+$/, '')}/get_login_info`;
    const headers = candidate.accessToken ? { Authorization: `Bearer ${candidate.accessToken}` } : {};
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(1500) });
    const body = await res.json().catch(() => ({}));
    if (res.ok && (body?.status === 'ok' || body?.retcode === 0) && body?.data?.user_id) return body.data;
  } catch {}
  return null;
}

export function listSnowLumaCandidates(core) {
  const cfg = core.config.qq ?? {};
  const home = String(cfg.snowlumaHome ?? '').trim();
  if (!home) return [];
  const dir = path.join(home, 'config');
  let files = [];
  try { files = fs.readdirSync(dir); } catch { return []; }
  const out = [];
  for (const file of files) {
    const m = /^onebot_(\d+)\.json$/i.exec(file);
    if (!m) continue;
    let data;
    try { data = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')); } catch { continue; }
    const networks = data?.networks ?? {};
    const wsServers = Array.isArray(networks.wsServers) ? networks.wsServers : [];
    const httpServers = Array.isArray(networks.httpServers) ? networks.httpServers : [];
    const ws = wsServers.find((s) => s && Number(s.port) > 0) ?? null;
    const http = httpServers.find((s) => s && Number(s.port) > 0) ?? null;
    if (!ws && !http) continue;
    const wsUrl = ws ? endpointUrl('ws', ws) : '';
    const httpUrl = http ? endpointUrl('http', http) : '';
    const accessToken = String(ws?.accessToken ?? http?.accessToken ?? '');
    out.push({
      uin: m[1],
      configFile: file,
      wsUrl,
      httpUrl,
      accessToken,
      wsPort: ws ? Number(ws.port) : 0,
      httpPort: http ? Number(http.port) : 0,
      active: Boolean((cfg.wsUrl && String(cfg.wsUrl).replace(/\/+$/, '') === wsUrl.replace(/\/+$/, '')) || (cfg.httpUrl && String(cfg.httpUrl).replace(/\/+$/, '') === httpUrl.replace(/\/+$/, ''))),
    });
  }
  return out.sort((a, b) => String(a.uin).localeCompare(String(b.uin)));
}

export async function getSnowLumaCandidates(core) {
  const candidates = listSnowLumaCandidates(core);
  for (const c of candidates) {
    c.wsOnline = await tcpOpen(c.wsPort);
    c.httpOnline = await tcpOpen(c.httpPort);
    const account = c.httpOnline ? await loginInfo(c) : null;
    c.loggedIn = Boolean(account);
    c.account = account ? { user_id: String(account.user_id ?? ''), nickname: String(account.nickname ?? '') } : null;
  }
  return candidates.map(({ accessToken, ...rest }) => ({ ...rest, hasToken: Boolean(accessToken) }));
}

export function findSnowLumaCandidate(core, uin) {
  return listSnowLumaCandidates(core).find((c) => String(c.uin) === String(uin)) ?? null;
}
