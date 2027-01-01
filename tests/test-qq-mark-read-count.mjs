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

// Regression: 调过 qq_mark_read / qq_close_conversation 的轮次以前不计数（pending 被提前删掉 → turn/end 提前 return
// → queueRollover 不跑 → turnsSinceRoll 漏计）。现在仍应计数，且不能兜底把 final 文本再发一遍。
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'surfcore-unified-markread-'));
try {
  const dataDir = path.join(tmp, 'data');
  const config = normalizeConfig({
    qq: { allowPrivate: ['1001'], allowGroups: ['2001'], agentPreset: '', autoReplyFallback: true },
  });
  const fakeSnow = {
    sent: [], started: false,
    async start() { this.started = true; return true; },
    stop() { this.started = false; },
    status() { return { connected: this.started }; },
    async sendPrivate(userId, text) { this.sent.push({ kind: 'private', userId, text }); return { message_id: 501 }; },
    async sendGroup(groupId, text) { this.sent.push({ kind: 'group', groupId, text }); return { message_id: 502 }; },
    async sendPrivateRecord() { return { message_id: 601 }; },
    async sendGroupRecord() { return { message_id: 602 }; },
    async sendPrivatePoke() { return {}; },
    async sendGroupPoke() { return {}; },
  };
  const coreEventListeners = [];
  const fakeDsh = {
    sessionId: '', prompts: [], handler: null,
    async ensureSession({ sessionId }) { this.sessionId = sessionId; return sessionId; },
    async prompt(sessionId, text) { this.prompts.push({ sessionId, text }); return { accepted: true }; },
    onSessionEvent(fn) { this.handler = fn; return () => { this.handler = null; }; },
    emit(session, event) { this.handler?.(session, event); for (const fn of coreEventListeners) fn(session, event); },
  };
  const qq = createQQModule({ snowlumaAdapter: fakeSnow, dshAdapter: fakeDsh });
  const tools = new Map();
  const fakeCtx = {
    tools: { register(tool) { tools.set(tool.name, tool); return () => tools.delete(tool.name); } },
    on(name, fn) { if (name === 'session/event') { coreEventListeners.push(fn); return () => {}; } return () => {}; },
    workspaceController: { archiveSession: async () => ({}) },
  };
  const core = createUnifiedCore({ ctx: fakeCtx, config, dataDir, modules: [qq] });
  await core.start();
  assert.ok(await waitFor(() => tools.has('qq_mark_read')), 'qq_mark_read tool should be registered');

  const event = {
    post_type: 'message', message_type: 'private', self_id: 999, user_id: 1001, message_id: 900,
    message: [{ type: 'text', data: { text: '你好' } }], time: 1,
  };
  qq._testing.onSnowEvent(event);
  assert.ok(await waitFor(() => fakeDsh.prompts.length === 1), 'message should be delivered');
  const conv0 = core.state.getConversation('private:1001');
  assert.equal(conv0.data.turnsSinceRoll, undefined, 'fresh conversation has no turn count yet');

  // Turn 1: assistant calls qq_mark_read then ends the turn.
  fakeDsh.emit({ id: fakeDsh.sessionId }, { type: 'turn/start', data: { turn: 1 } });
  fakeDsh.emit({ id: fakeDsh.sessionId }, { type: 'assistant/message', data: { turn: 1, message: { content: [{ type: 'text', text: '\u200b' }] } } });
  await tools.get('qq_mark_read').execute({}, { agent: { id: fakeDsh.sessionId } });
  fakeDsh.emit({ id: fakeDsh.sessionId }, { type: 'turn/end', data: { turn: 1 } });
  await sleep(50);

  const conv1 = core.state.getConversation('private:1001');
  assert.equal(conv1.data.turnsSinceRoll, 1, 'qq_mark_read turn must still increment turnsSinceRoll');
  assert.equal(fakeSnow.sent.length, 0, 'marked-read turn must not fall back to sending the final text');
  assert.equal(core.state.listInbox('done').length, 1, 'inbox row should be done after mark_read');

  // Turn 2: qq_close_conversation also must count.
  qq._testing.onSnowEvent({ ...event, message_id: 901, message: [{ type: 'text', data: { text: '下次聊' } }] });
  assert.ok(await waitFor(() => fakeDsh.prompts.length === 2), 'second message should be delivered');
  fakeDsh.emit({ id: fakeDsh.sessionId }, { type: 'turn/start', data: { turn: 2 } });
  fakeDsh.emit({ id: fakeDsh.sessionId }, { type: 'assistant/message', data: { turn: 2, message: { content: [{ type: 'text', text: '\u200b' }] } } });
  await tools.get('qq_close_conversation').execute({ summary: '聊完' }, { agent: { id: fakeDsh.sessionId } });
  fakeDsh.emit({ id: fakeDsh.sessionId }, { type: 'turn/end', data: { turn: 2 } });
  await sleep(50);

  const conv2 = core.state.getConversation('private:1001');
  assert.equal(conv2.data.turnsSinceRoll, 2, 'qq_close_conversation turn must also increment turnsSinceRoll');
  assert.equal(fakeSnow.sent.length, 0, 'close-conversation turn must not fall back to sending');

  // A normal turn (no mark_read) still counts and still uses the fallback.
  qq._testing.onSnowEvent({ ...event, message_id: 902, message: [{ type: 'text', data: { text: '在吗' } }] });
  assert.ok(await waitFor(() => fakeDsh.prompts.length === 3), 'third message should be delivered');
  fakeDsh.emit({ id: fakeDsh.sessionId }, { type: 'turn/start', data: { turn: 3 } });
  fakeDsh.emit({ id: fakeDsh.sessionId }, { type: 'assistant/message', data: { turn: 3, message: { content: [{ type: 'text', text: '在的' }] } } });
  fakeDsh.emit({ id: fakeDsh.sessionId }, { type: 'turn/end', data: { turn: 3 } });
  await sleep(50);
  assert.equal(core.state.getConversation('private:1001').data.turnsSinceRoll, 3, 'normal turn counts too');
  assert.equal(fakeSnow.sent.length, 1, 'normal turn still falls back to sending');

  // Turn 4: 设置唤醒状态（qq_set_wake_config diving）算“有动作”，不应累计 noActionCount。
  const advKey = 'qq:adv:private:1001';
  const adv0 = core.state.kvGet(advKey, {}) || {};
  adv0.triggers = { keywords: ['等这个词'] };
  core.state.kvSet(advKey, adv0);
  qq._testing.onSnowEvent({ ...event, message_id: 903, message: [{ type: 'text', data: { text: '安静' } }] });
  assert.ok(await waitFor(() => fakeDsh.prompts.length === 4), 'fourth message should be delivered');
  fakeDsh.emit({ id: fakeDsh.sessionId }, { type: 'turn/start', data: { turn: 4 } });
  await tools.get('qq_control').execute({ method: 'qq_set_wake_config', mode: 'diving' }, { agent: { id: fakeDsh.sessionId } });
  fakeDsh.emit({ id: fakeDsh.sessionId }, { type: 'turn/end', data: { turn: 4 } });
  await sleep(50);
  const adv1 = core.state.kvGet(advKey, {});
  assert.equal(adv1.noActionCount || 0, 0, 'set wake config turn should not count as no-action');
  assert.deepEqual(adv1.triggers, { keywords: ['等这个词'] }, 'triggers must be preserved');

  await core.stop();
  console.log('qq mark_read / close_conversation turn counting OK');
} finally {
  try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); } catch {}
}
