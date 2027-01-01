import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { biliConfigPath } from '../paths.js';

function readNotifyConfig(core) {
  try {
    const cfg = core.bili?.config?.();
    if (cfg?.notify) return cfg.notify;
  } catch {}
  try { return JSON.parse(fs.readFileSync(biliConfigPath(core.dataDir), 'utf8')).notify ?? {}; } catch { return {}; }
}

/** 按 bili.config.notify 配置发通知：none / qq / webhook / command / desktop。 */
export async function sendNotification(core, text, { title = '通知' } = {}) {
  const n = readNotifyConfig(core);
  const type = String(n.type || 'none');
  const body = String(text ?? '').trim();
  if (!body) return { ok: false, error: '消息为空' };
  if (type === 'none') return { ok: false, skipped: true, error: '未配置推送方式' };
  if (type === 'qq') {
    const owner = String(core.config?.qq?.ownerQQ || '');
    if (!owner) return { ok: false, error: '未配置主人 QQ' };
    const ok = core.qq?.sendText?.(`private:${owner}`, body);
    return { ok: Boolean(ok), type };
  }
  if (type === 'webhook') {
    if (!String(n.url || '').trim()) return { ok: false, error: 'Webhook 地址为空' };
    const md = n.template === 'markdown';
    const payload = md ? { msgtype: 'markdown', markdown: { title, text: `${title}\n${body}` }, title, text: body, format: 'markdown' } : { msgtype: 'text', text: { content: `${title}\n${body}` }, title, text: body, format: 'text' };
    try {
      const res = await fetch(String(n.url), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload), signal: AbortSignal.timeout(15000) });
      return { ok: res.ok, type, status: res.status, error: res.ok ? '' : `HTTP ${res.status}` };
    } catch (error) { return { ok: false, type, error: String(error?.message ?? error) }; }
  }
  if (type === 'command') {
    if (!String(n.cmd || '').trim()) return { ok: false, error: '自定义命令为空' };
    const args = [...(Array.isArray(n.args) ? n.args : []).map(String), body];
    const r = spawnSync(String(n.cmd), args, { timeout: 30000, windowsHide: true, encoding: 'utf8' });
    return { ok: r.status === 0, type, status: r.status, error: r.error ? String(r.error.message ?? r.error) : (r.stderr || '') };
  }
  if (type === 'desktop') {
    const q = (s) => String(s).replace(/'/g, "''");
    const ps = `Add-Type -AssemblyName System.Windows.Forms; $n=New-Object System.Windows.Forms.NotifyIcon; $n.Icon=[System.Drawing.SystemIcons]::Information; $n.Visible=$true; $n.ShowBalloonTip(5000,'${q(title)}','${q(body)}',[System.Windows.Forms.ToolTipIcon]::Info); Start-Sleep -Seconds 6; $n.Dispose()`;
    const r = spawnSync('powershell.exe', ['-NoProfile', '-Command', ps], { timeout: 20000, windowsHide: true, encoding: 'utf8' });
    return { ok: r.status === 0, type, status: r.status, error: r.error ? String(r.error.message ?? r.error) : '' };
  }
  return { ok: false, error: `未知推送方式：${type}` };
}
