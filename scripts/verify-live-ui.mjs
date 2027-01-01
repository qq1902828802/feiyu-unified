// Development-only live UI check against the running DSH. Not loaded at plugin runtime.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { discoverDshBaseUrl, discoverDshSessionCookie } from './lib/dsh-dev.mjs';

const base = await discoverDshBaseUrl();
const cookie = discoverDshSessionCookie(base);
const outDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'eval', 'reports');
fs.mkdirSync(outDir, { recursive: true });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'scu-ui-'));
const port = 9365;
const edge = spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', [
  '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', `--remote-debugging-port=${port}`,
  `--user-data-dir=${tmp}`, '--window-size=1440,1100', 'about:blank',
], { stdio: 'ignore', windowsHide: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ws;
try {
  let target;
  for (let i = 0; i < 60; i += 1) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      target = list.find((x) => x.type === 'page');
      if (target) break;
    } catch {}
    await sleep(200);
  }
  if (!target) throw new Error('Headless Edge not ready');
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.addEventListener('open', resolve, { once: true }); ws.addEventListener('error', reject, { once: true }); });
  let seq = 0;
  const pending = new Map();
  ws.addEventListener('message', (event) => {
    const m = JSON.parse(String(event.data));
    if (m.id) {
      const p = pending.get(m.id); pending.delete(m.id);
      if (p) m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result);
    }
  });
  const cdp = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; pending.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params })); });
  const js = async (expression) => {
    const r = await cdp('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result?.value;
  };
  await cdp('Page.enable'); await cdp('Runtime.enable'); await cdp('Network.enable');
  const [name, ...rest] = cookie.split('=');
  await cdp('Network.setCookie', { name, value: rest.join('='), domain: '127.0.0.1', path: '/' });
  await cdp('Page.navigate', { url: base });
  for (let i = 0; i < 60; i += 1) { await sleep(300); if (await js("Boolean(document.querySelector('[aria-label=\"账号菜单\"]'))")) break; }
  const pt = await js(`(() => { const b=[...document.querySelectorAll('button')].find(x=>x.innerText.trim()==='继续'); if(!b) return null; b.scrollIntoView({block:'center'}); const r=b.getBoundingClientRect(); return {x:r.x+r.width/2,y:r.y+r.height/2}; })()`);
  if (pt) {
    await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: pt.x, y: pt.y }); await sleep(80);
    await cdp('Input.dispatchMouseEvent', { type: 'mousePressed', x: pt.x, y: pt.y, button: 'left', clickCount: 1 }); await sleep(80);
    await cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', x: pt.x, y: pt.y, button: 'left', clickCount: 1 });
    await sleep(400);
  }
  await js("document.querySelector('[aria-label=\"账号菜单\"]')?.click()");
  await sleep(500);
  await js(`(() => { const l=[...document.querySelectorAll('*')].find(e=>e.children.length===0&&(e.textContent||'').trim()==='设置'); const btn=l?.closest('button,[role="menuitem"],a')||l?.parentElement; btn?.click(); })()`);
  await sleep(700);
  const clicked = await js(`(() => { const nav=[...document.querySelectorAll('button')].find(e=>(e.innerText||'').trim()==='通用设置'); const c=nav?.parentElement??document.body; const target=[...c.querySelectorAll('button,a,[role="button"],[role="tab"]')].find(e=>(e.innerText||'').trim()==='SurfCore 一体版'); target?.click(); return Boolean(target); })()`);
  console.log('settings section clicked', clicked);
  await sleep(1800);
  const info = await js(`(() => { const app=document.querySelector('.scu-app'); if(!app) return {ok:false,body:document.body.innerText.slice(0,800)}; return {ok:true,title:app.querySelector('.scu-title')?.innerText,tabs:[...app.querySelectorAll('.scu-tab')].map(x=>x.innerText),text:app.innerText.slice(0,600)}; })()`);
  console.log(JSON.stringify(info, null, 2));
  const overviewInfo = await js(`(() => { const app=document.querySelector('.scu-app'); const buttons=[...app.querySelectorAll('button')].map(b=>b.innerText.trim()); return {buttons:buttons.slice(0,18), moduleCards:[...app.querySelectorAll('.scu-card .scu-pill')].map(x=>x.parentElement.innerText.slice(0,70)), externalBadges:[...app.querySelectorAll('.scu-badge')].filter(b=>b.innerText.includes('外部运行')).length, fieldCount:app.querySelectorAll('.scu-field').length, hasAllParams:app.innerText.includes('全部参数'), hasLegacy:app.innerText.includes('未迁入旧设置'), hasGlobalSettings:app.innerText.includes('全局设置')}; })()`);
  console.log('overview', JSON.stringify(overviewInfo));
  await js(`(() => { const b=[...document.querySelectorAll('.scu-btn.primary')].find(x=>x.innerText.includes('保存配置')); b?.scrollIntoView({block:'center'}); return Boolean(b); })()`);
  await sleep(300);
  const shot = await cdp('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(outDir, 'ui-verify-overview.png'), Buffer.from(shot.data, 'base64'));
  const checkResult = await js(`(async()=>{ const b=[...document.querySelectorAll('button')].find(x=>x.innerText.trim()==='一键检查全部'); if(!b) return null; b.click(); for(let i=0;i<30;i++){ await new Promise(r=>setTimeout(r,300)); if(document.querySelector('.scu-app').innerText.includes('检查完成')) break; } const app=document.querySelector('.scu-app'); return {done:app.innerText.includes('检查完成'), text:app.innerText.match(/检查完成[^\\n]*/)?.[0] || app.innerText.slice(0,200)}; })()`);
  console.log('check all ui', JSON.stringify(checkResult));
  const shotChecked = await cdp('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(outDir, 'ui-verify-overview-checked.png'), Buffer.from(shotChecked.data, 'base64'));

  for (const label of ['概览', '模型', '角色', 'QQ', '语音', '桌宠', 'B站', 'Token 额度', '观看历史', '记忆', '全部参数', '诊断', '日记', '豆包']) {
    await js(`(() => { const b=[...document.querySelectorAll('.scu-tab')].find(x=>x.innerText.trim()===${JSON.stringify(label)}); b?.click(); return Boolean(b); })()`);
    await sleep(500);
    const report = await js(`(() => { const app=document.querySelector('.scu-app'); return {label:${JSON.stringify(label)}, fields:[...app.querySelectorAll('.scu-field-label')].map(x=>x.innerText).slice(0,10), fieldCount:app.querySelectorAll('.scu-field').length, hasAdvanced:app.innerText.includes('高级设置'), hasLegacy:app.innerText.includes('未迁入旧设置'), hasModuleCard:app.querySelectorAll('.scu-card .scu-pill').length>0, text:app.innerText.slice(0,140)}; })()`);
    console.log('tab', JSON.stringify(report));
    if (label === '语音') {
      const s = await cdp('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(outDir, 'ui-verify-voice.png'), Buffer.from(s.data, 'base64'));
    }
  }
  await js(`(() => { const b=[...document.querySelectorAll('.scu-tab')].find(x=>x.innerText.trim()==='QQ'); b?.click(); return Boolean(b); })()`);
  await sleep(300);
  await js(`(() => { const b=[...document.querySelectorAll('button')].find(x=>x.innerText.trim()==='展开高级设置'); b?.click(); return Boolean(b); })()`);
  await sleep(300);
  const advancedReport = await js(`(() => { const app=document.querySelector('.scu-app'); return {fields:[...app.querySelectorAll('.scu-field-label')].map(x=>x.innerText).slice(0,30), text:app.innerText.slice(-900)}; })()`);
  console.log('qq advanced', JSON.stringify(advancedReport));
  const shotQq = await cdp('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(outDir, 'ui-verify-qq.png'), Buffer.from(shotQq.data, 'base64'));
} finally {
  try { ws?.close(); } catch {}
  edge.kill();
  await sleep(300);
}
