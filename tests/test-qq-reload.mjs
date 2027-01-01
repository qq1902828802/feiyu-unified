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

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'surfcore-unified-reload-'));
let core = null;
try {
  const dataDir = path.join(tmp, 'data');
  const config = normalizeConfig({ qq: { allowPrivate: ['1001'], agentPreset: '' } });
  const fakeSnow = {
    started: false,
    async start() { this.started = true; return true; },
    stop() { this.started = false; },
    status() { return { connected: this.started }; },
    async sendPrivate() { return { message_id: 1 }; },
    async sendGroup() { return { message_id: 2 }; },
  };
  const fakeDsh = {
    prompts: [],
    async ensureSession({ sessionId }) { return sessionId; },
    async prompt(sessionId, text) { this.prompts.push({ sessionId, text }); return { accepted: true }; },
    onSessionEvent() { return () => {}; },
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
  assert.equal(core.isStarted(), true);
  assert.equal(core.qq.needsReconnect(), false);
  const savedWsUrl = core.config.qq.wsUrl;
  core.config.qq.wsUrl = 'ws://127.0.0.1:3999';
  assert.equal(core.qq.needsReconnect(), true, 'connection config change should be detected');
  core.config.qq.wsUrl = savedWsUrl;
  assert.equal(core.qq.needsReconnect(), false);
  assert.ok(await waitFor(() => tools.size === 14), 'initial start should register 14 QQ tools');

  // Regression: QQ module hot reload (connect-qq / start / restart-all) must re-register tools.
  const reloaded = await core.reloadModule('qq');
  assert.equal(reloaded.state, 'ready');
  assert.ok(await waitFor(() => tools.size === 14), 'QQ tools must come back after reloadModule');

  qq._testing.onSnowEvent({
    post_type: 'message', message_type: 'private', self_id: 999, user_id: 1001, message_id: 7001,
    message: [{ type: 'text', data: { text: '重载后还能收到吗' } }], time: 1,
  });
  assert.ok(await waitFor(() => fakeDsh.prompts.length === 1), 'message after reload must be delivered');
  assert.match(String(fakeDsh.prompts[0].text), /重载后还能收到吗/);

  // 重载时进行中的消息按默认流程放回队列，重连后重新投递（不新增特殊逻辑）。
  assert.equal(core.state.listInbox('awaiting_reply').length, 1);
  await core.reloadModule('qq');
  assert.ok(await waitFor(() => fakeDsh.prompts.length === 2), 'in-flight message should be requeued and redelivered');
  assert.match(String(fakeDsh.prompts[1].text), /重载后还能收到吗/);
  console.log('qq reload test OK');
} finally {
  try { await core?.stop?.(); } catch {}
  try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); } catch {}
}
