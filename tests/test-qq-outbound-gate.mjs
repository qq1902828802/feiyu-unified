import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { createUnifiedCore } from '../lib/core.js';
import { normalizeConfig } from '../lib/config.js';
import { createQQModule } from '../lib/modules/qq.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(fn, timeout = 3000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if (await fn()) return true;
    await sleep(20);
  }
  return false;
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'surfcore-unified-gate-'));
let core = null;
try {
  const dataDir = path.join(tmp, 'data');
  const config = normalizeConfig({
    qq: { allowPrivate: ['1001'], agentPreset: '' },
    advanced: { socialV2: { tokenGuard: { maxOutboundPerTurn: 1 } } },
  });
  const fakeSnow = {
    started: false, sent: [], pokeSent: [],
    async start() { this.started = true; return true; },
    stop() { this.started = false; },
    status() { return { connected: this.started }; },
    async sendPrivate(userId, text) { this.sent.push({ userId, text }); return { message_id: 1 }; },
    async sendGroup() { return { message_id: 2 }; },
    async sendPrivatePoke(userId) { this.pokeSent.push({ userId }); return {}; },
    async sendGroupPoke() { return {}; },
  };
  const fakeDsh = {
    prompts: [],
    async ensureSession({ sessionId }) { return sessionId; },
    async prompt(sessionId, text) { this.prompts.push({ sessionId, text }); return { accepted: true }; },
    onSessionEvent(fn) { this.handler = fn; return () => { this.handler = null; }; },
  };
  const qq = createQQModule({ snowlumaAdapter: fakeSnow, dshAdapter: fakeDsh });
  const tools = new Map();
  const fakeCtx = {
    tools: { register(tool) { tools.set(tool.name, tool); return () => tools.delete(tool.name); } },
    on() { return () => {}; },
    workspaceController: {},
  };
  core = createUnifiedCore({ ctx: fakeCtx, config, dataDir, modules: [qq] });
  await core.start();
  assert.ok(await waitFor(() => tools.size === 14), 'QQ tools should register');

  qq._testing.onSnowEvent({
    post_type: 'message', message_type: 'private', self_id: 999, user_id: 1001, message_id: 8001,
    message: [{ type: 'text', data: { text: '在吗' } }], time: 1,
  });
  assert.ok(await waitFor(() => fakeDsh.prompts.length === 1), 'message should be delivered');
  fakeDsh.handler?.({ id: fakeDsh.prompts[0].sessionId }, { type: 'turn/start', data: { turn: 1 } });
  const exec = { agent: { id: fakeDsh.prompts[0].sessionId } };

  // 文本工具占满本轮 1 条额度。
  await tools.get('qq_send_message').execute({ message: '第一条' }, exec);
  assert.ok(await waitFor(() => fakeSnow.sent.length === 1), 'first send should go out');

  // 拍一拍同样走统一闸门，应被拦下，而不是绕过去。
  await assert.rejects(
    () => tools.get('qq_control').execute({ method: 'qq_send_poke' }, exec),
    /本次醒来最多发 1 条/,
  );
  assert.equal(fakeSnow.pokeSent.length, 0, 'poke must be blocked by the shared outbound gate');
  console.log('qq outbound gate test OK');
} finally {
  try { await core?.stop?.(); } catch {}
  try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); } catch {}
}
