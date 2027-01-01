// Development-only probe of the running DSH browser client's ModuleLoader API.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { discoverDshBaseUrl, discoverDshSessionCookie } from './lib/dsh-dev.mjs';

const base = await discoverDshBaseUrl();
const cookie = discoverDshSessionCookie(base);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'scu-loader-'));
const port = 9366;
const edge = spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', [
  '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', `--remote-debugging-port=${port}`,
  `--user-data-dir=${tmp}`, '--window-size=1200,800', 'about:blank',
], { stdio: 'ignore', windowsHide: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ws;
try {
  let target;
  for (let i = 0; i < 60; i += 1) {
    try { const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); target = list.find((x) => x.type === 'page'); if (target) break; } catch {}
    await sleep(200);
  }
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.addEventListener('open', resolve, { once: true }); ws.addEventListener('error', reject, { once: true }); });
  let seq = 0; const pending = new Map();
  ws.addEventListener('message', (event) => { const m = JSON.parse(String(event.data)); if (m.id) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p?.reject(new Error(JSON.stringify(m.error))) : p?.resolve(m.result); } });
  const cdp = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; pending.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params })); });
  const js = async (expression) => { const r = await cdp('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result?.value; };
  await cdp('Page.enable'); await cdp('Runtime.enable'); await cdp('Network.enable');
  const [name, ...rest] = cookie.split('=');
  await cdp('Network.setCookie', { name, value: rest.join('='), domain: '127.0.0.1', path: '/' });
  await cdp('Page.navigate', { url: base });
  for (let i = 0; i < 60; i += 1) { await sleep(300); if (await js("Boolean(document.querySelector('[aria-label=\\\"账号菜单\\\"]'))")) break; }
  console.log(JSON.stringify(await js(`(() => { const m=window.__ModuleLoader__; return {type:typeof m, keys:Object.keys(m), proto:Object.getOwnPropertyNames(Object.getPrototypeOf(m)), load:typeof m.load}; })()`), null, 2));
  console.log(JSON.stringify(await js(`(() => { const m=window.__ModuleLoader__; return {load:String(m.load).slice(0,2000), create:String(m.create).slice(0,2000), pending:Array.isArray(m.pendingQueue)?m.pendingQueue.length:null, mode:m.mode}; })()`), null, 2));
  await js(`(() => { window.__scuProbe = { called: false, applied: false }; window.__ModuleLoader__.load({ id: 'scu-loader-probe', factory(require) { window.__scuProbe.called = true; return { apply() { window.__scuProbe.applied = true; } }; } }); return true; })()`);
  await sleep(800);
  console.log('probe after late load', JSON.stringify(await js('window.__scuProbe')));
} finally { try { ws?.close(); } catch {} edge.kill(); await sleep(300); }
