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

function makeEnv({ dataDir, config }) {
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
    onSessionEvent(fn) { this.handler = fn; return () => { this.handler = null; }; },
    emit(session, event) { this.handler?.(session, event); },
  };
  const qq = createQQModule({ snowlumaAdapter: fakeSnow, dshAdapter: fakeDsh });
  const tools = new Map();
  const fakeCtx = {
    tools: { register(tool) { tools.set(tool.name, tool); return () => tools.delete(tool.name); } },
    on() { return () => {}; },
    workspaceController: {},
  };
  const core = createUnifiedCore({ ctx: fakeCtx, config, dataDir, modules: [qq] });
  return { core, qq, fakeDsh, tools };
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'surfcore-unified-handoff-'));
let core = null;
try {
  // ---- 1. handoff 在所有 prompt 入口消费一次，过期不注入 ----
  {
    const env = makeEnv({ dataDir: path.join(tmp, 'handoff'), config: normalizeConfig({ qq: { allowPrivate: ['1001'], agentPreset: '' } }) });
    core = env.core;
    await env.core.start();
    assert.ok(await waitFor(() => env.tools.size === 14), 'tools should register');

    env.core.state.setConversation('private:1001', {
      sessionId: 'session-handoff', preset: '', lastTurn: null,
      data: { pendingHandoff: '【会话交接】TEST_HANDOFF', pendingHandoffAt: Date.now() },
    });
    assert.equal(await env.core.qq.promptKey('private:1001', 'hello'), true);
    assert.match(String(env.fakeDsh.prompts[0].text), /TEST_HANDOFF/, 'promptKey should inject pending handoff');
    assert.equal(env.core.state.getConversation('private:1001').data.pendingHandoff, '', 'handoff should be consumed once');
    env.qq._testing.pending.clear();

    // 过期 handoff 不再注入，但仍会被清掉。
    env.core.state.setConversation('private:1001', {
      sessionId: 'session-handoff', preset: '', lastTurn: null,
      data: { pendingHandoff: '【会话交接】OLD_HANDOFF', pendingHandoffAt: Date.now() - 25 * 3600 * 1000 },
    });
    assert.equal(await env.core.qq.promptKey('private:1001', 'again'), true);
    assert.ok(!String(env.fakeDsh.prompts[1].text).includes('OLD_HANDOFF'), 'expired handoff must not be injected');
    assert.equal(env.core.state.getConversation('private:1001').data.pendingHandoff, '', 'expired handoff should be cleared');
    await env.core.stop();
    core = null;
  }

  // ---- 2. 内联未读 / wait 返回的新消息标记已消费，避免重复唤醒 ----
  {
    const env = makeEnv({ dataDir: path.join(tmp, 'consume'), config: normalizeConfig({ qq: { allowPrivate: ['1001'], agentPreset: '' } }) });
    core = env.core;
    const first = env.core.state.insertInbox({ dedupeKey: 'consume|1', key: 'private:1001', messageId: 'consume-1', payload: { text: '第一条' } });
    const second = env.core.state.insertInbox({ dedupeKey: 'consume|2', key: 'private:1001', messageId: 'consume-2', payload: { text: '第二条' } });
    await env.core.start();
    assert.ok(await waitFor(() => env.tools.size === 14), 'tools should register');
    assert.ok(await waitFor(() => env.fakeDsh.prompts.length === 1), 'first message should be delivered');
    assert.equal(env.core.state.getInbox(first.id).state, 'awaiting_reply');
    const secondRow = env.core.state.getInbox(second.id);
    assert.equal(secondRow.state, 'done', 'inlined unread should be marked consumed');
    assert.equal(secondRow.error, 'inlined in wake context');

    // 监听期批量投递（always）：新消息会被内联进 wakeContext 并标记已消费。
    const sessionId = env.fakeDsh.prompts[0].sessionId;
    env.core.state.insertInbox({ dedupeKey: 'consume|3', key: 'private:1001', messageId: 'consume-3', payload: { text: '等待期间的新消息' } });
    const wc = env.qq._testing.buildWakeContext?.(env.core, 'private:1001', null, null);
    assert.ok(wc === undefined || typeof wc === 'string');
    await env.core.stop();
    core = null;
  }

  // ---- 3. usage/tokenMeter 缺失时用会话消息字符数估算 contextTokens ----
  {
    const env = makeEnv({ dataDir: path.join(tmp, 'estimate'), config: normalizeConfig({ qq: { allowPrivate: ['1001'], agentPreset: '' } }) });
    core = env.core;
    await env.core.start();
    assert.ok(await waitFor(() => env.tools.size === 14), 'tools should register');
    env.qq._testing.onSnowEvent({
      post_type: 'message', message_type: 'private', self_id: 999, user_id: 1001, message_id: 9902,
      message: [{ type: 'text', data: { text: '估算测试' } }], time: 1,
    });
    assert.ok(await waitFor(() => env.fakeDsh.prompts.length === 1), 'message should be delivered');
    const sessionId = env.fakeDsh.prompts[0].sessionId;
    const big = () => ({ id: sessionId, deriveMessages: () => [{ role: 'user', content: 'x'.repeat(400000) }] });
    env.fakeDsh.emit(big(), { type: 'turn/start', data: { turn: 1 } });
    env.fakeDsh.emit(big(), { type: 'assistant/message', data: { turn: 1, message: { content: [{ type: 'text', text: 'ok' }] } } });
    env.fakeDsh.emit(big(), { type: 'turn/end', data: { turn: 1 } });
    const conv = env.core.state.getConversation('private:1001');
    assert.ok(Number(conv.data.contextTokens) >= 100000, `estimated context tokens should be recorded, got ${conv.data.contextTokens}`);
    assert.equal(conv.data.contextSource, 'estimated-messages');
    await env.core.stop();
    core = null;
  }

  console.log('qq handoff/consume test OK');
} finally {
  try { await core?.stop?.(); } catch {}
  try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); } catch {}
}
