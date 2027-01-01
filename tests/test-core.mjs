import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';

import { createUnifiedCore } from '../lib/core.js';
import { normalizeConfig, publicConfig, loadConfig } from '../lib/config.js';
import { createApi } from '../lib/api.js';
import { createQQModule } from '../lib/modules/qq.js';
import { createQQSingModule } from '../lib/modules/qq-sing/index.js';
import { textOfMessage } from '../lib/modules/qq.js';
import { buildImageBlocks } from '../lib/modules/qq.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(fn, timeout = 3000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if (await fn()) return true;
    await sleep(20);
  }
  return false;
}

function fakeRes() {
  return {
    statusCode: 200,
    headers: {},
    body: '',
    setHeader(k, v) { this.headers[k] = v; },
    end(v = '') { this.body += v; },
  };
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'surfcore-unified-test-'));
try {
  assert.match(textOfMessage({ message: [{ type: 'image', data: { url: 'https://example.com/a.jpg' } }, { type: 'text', data: { text: '看图' } }] }), /\[图片 https:\/\/example.com\/a.jpg\]/);
  assert.equal(textOfMessage({ message: [{ type: 'record', data: {} }] }), '[语音消息]');
  const imageBlocks = await buildImageBlocks({ ctx: { get: (name) => name === 'attachments' ? { saveImage: async ({ data, mediaType, name }) => ({ attachmentId: 'att-test', mediaType, bytes: data.length, width: 1, height: 1, name }) } : undefined } }, ['data:image/png;base64,iVBORw0KGgo=']);
  assert.equal(imageBlocks.length, 1);
  assert.equal(imageBlocks[0].type, 'image');
  assert.equal(imageBlocks[0].attachment.mediaType, 'image/png');
  const dataDir = path.join(tmp, 'data');
  const config = normalizeConfig({
    qq: {
      allowPrivate: ['1001'],
      allowGroups: ['2001'],
      agentPreset: '',
      autoReplyFallback: true,
    },
  });

  const fakeSnow = {
    sent: [],
    recordSent: [],
    pokeSent: [],
    started: false,
    async start() { this.started = true; return true; },
    stop() { this.started = false; },
    status() { return { connected: this.started }; },
    async sendPrivate(userId, text, replyTo = null) { this.sent.push({ kind: 'private', userId, text, ...(replyTo ? { replyTo: String(replyTo) } : {}) }); return { message_id: 501 }; },
    async sendGroup(groupId, text, replyTo = null) { this.sent.push({ kind: 'group', groupId, text, ...(replyTo ? { replyTo: String(replyTo) } : {}) }); return { message_id: 502 }; },
    async sendPrivateRecord(userId, file) { this.recordSent.push({ kind: 'private', userId, file }); return { message_id: 601 }; },
    async sendGroupRecord(groupId, file) { this.recordSent.push({ kind: 'group', groupId, file }); return { message_id: 602 }; },
    async sendPrivatePoke(userId) { this.pokeSent.push({ kind: 'private', userId }); return {}; },
    async sendGroupPoke(groupId, userId) { this.pokeSent.push({ kind: 'group', groupId, userId }); return {}; },
  };
  const fakeDsh = {
    sessionId: '',
    prompts: [],
    handler: null,
    async ensureSession({ sessionId }) { this.sessionId = sessionId; return sessionId; },
    async prompt(sessionId, text) { this.prompts.push({ sessionId, text }); return { accepted: true }; },
    onSessionEvent(fn) { this.handler = fn; return () => { this.handler = null; }; },
    emit(session, event) { this.handler?.(session, event); for (const fn of coreEventListeners) fn(session, event); },
  };
  const coreEventListeners = [];
  const archivedSessions = [];
  const qq = createQQModule({ snowlumaAdapter: fakeSnow, dshAdapter: fakeDsh });
  const tools = new Map();
  let guardFn = null;
  const fakeCtx = {
    tools: {
      register(tool) { tools.set(tool.name, tool); return () => tools.delete(tool.name); },
      guard(fn) { guardFn = fn; return () => { if (guardFn === fn) guardFn = null; }; },
    },
    on(name, fn) { if (name === 'session/event') { coreEventListeners.push(fn); return () => {}; } return () => {}; },
    workspaceController: { archiveSession: async ({ sessionId }) => { archivedSessions.push(String(sessionId)); return {}; } },
  };
  const core = createUnifiedCore({ ctx: fakeCtx, config, dataDir, modules: [qq, createQQSingModule()] });
  await core.start();
  assert.equal(core.status().started, true);
  assert.equal(core.status().modules.find((m) => m.id === 'qq').state, 'ready');

  // Duplicate SnowLuma events must not create two inbox rows.
  const event = {
    post_type: 'message', message_type: 'private', self_id: 999, user_id: 1001, message_id: 123,
    message: [{ type: 'text', data: { text: '你好' } }], time: 1,
  };
  qq._testing.onSnowEvent(event);
  qq._testing.onSnowEvent(event);
  await waitFor(() => fakeDsh.prompts.length === 1);
  assert.equal(core.state.counts().inbox, 1, 'same message should be deduped');
  assert.equal(fakeDsh.prompts.length, 1);
  assert.match(fakeDsh.prompts[0].text, /你好/);
  assert.ok(fakeDsh.sessionId.startsWith('session-'));

  // Simulate a DSH turn and fallback reply through the unified outbox.
  fakeDsh.emit({ id: fakeDsh.sessionId }, { type: 'turn/start', data: { turn: 1 } });
  fakeDsh.emit({ id: fakeDsh.sessionId }, { type: 'assistant/message', data: { turn: 1, message: { content: [{ type: 'text', text: '收到' }] }, usage: { inputTokens: 1000, cacheReadTokens: 2000, outputTokens: 500 } } });
  fakeDsh.emit({ id: fakeDsh.sessionId }, { type: 'turn/end', data: { turn: 1 } });
  const sentOk = await waitFor(() => fakeSnow.sent.length === 1);
  if (!sentOk) console.log('DEBUG reply not sent', JSON.stringify({ counts: core.state.counts(), queued: core.state.listOutbox('queued'), sent: fakeSnow.sent, inbox: core.state.listInbox('awaiting_reply') }));
  assert.ok(sentOk, 'reply should be sent');
  assert.deepEqual(fakeSnow.sent[0], { kind: 'private', userId: '1001', text: '收到' });
  assert.equal(core.state.counts().queuedOutbox, 0);
  assert.equal(core.state.counts().receivedInbox, 0);
  assert.equal(core.budget.usage('qq').tokens, 3500, 'DSH usage should be accumulated into the unified QQ budget');
  assert.ok(core.budget.usage('qq').cost > 0, 'usage should have an estimated CNY cost');
  assert.ok(tools.has('qq_send_message') && tools.has('qq_reply_and_finish'), 'native QQ tools should be registered');
  assert.equal([...tools.keys()].filter((n) => n.startsWith('qq_')).length, 14, 'QQ 工具 = 10 个高频原名 + 4 个 method 合集（qq_sing / qq_sing_status 并进 qq_control 的 method）');
  assert.ok((tools.get('qq_control').parameters.properties.method.enum ?? []).includes('qq_sing'), 'qq_sing 应作为 qq_control 的 method 可见');
  assert.ok(tools.has('qq_read') && tools.has('qq_mark_read') && tools.has('qq_close_conversation'), 'reserved2 compatibility tools should be registered');
  assert.ok(tools.has('qq_control'), 'qq_control merged tool should be registered');
  await tools.get('qq_control').execute({ method: 'qq_send_poke' }, { agent: { id: fakeDsh.sessionId } });
  assert.equal(fakeSnow.pokeSent[0].userId, '1001');
  assert.ok(tools.has('qq_get_context_snapshot') && tools.has('qq_read'), 'context tools should be registered');
  const snapshot = await tools.get('qq_get_context_snapshot').execute({}, { agent: { id: fakeDsh.sessionId } });
  assert.match(snapshot, /你好/);
  assert.match(await tools.get('qq_read').execute({ method: 'qq_get_active_members' }, { agent: { id: fakeDsh.sessionId } }), /1001/);
  assert.ok(tools.has('qq_memory'), 'light QQ memory tools should be registered');
  await tools.get('qq_memory').execute({ method: 'qq_memory_append', category: 'activeTopic', content: '测试话题' }, { agent: { id: fakeDsh.sessionId } });
  const lightPrompt = await tools.get('qq_read').execute({ method: 'qq_get_prompt' }, { agent: { id: fakeDsh.sessionId } });
  assert.match(lightPrompt, /测试话题/);
  assert.match(await tools.get('qq_memory').execute({ method: 'qq_memory_query' }, { agent: { id: fakeDsh.sessionId } }), /测试话题/);
  await tools.get('qq_memory').execute({ method: 'qq_memory_clear' }, { agent: { id: fakeDsh.sessionId } });
  assert.match(await tools.get('qq_read').execute({ method: 'qq_get_prompt' }, { agent: { id: fakeDsh.sessionId } }), /QQ 消息/);

  // Native tool path: model sends via qq_reply_and_finish, and turn/end must not send a duplicate fallback.
  qq._testing.onSnowEvent({ ...event, message_id: 125, message: [{ type: 'text', data: { text: '工具回复测试' } }] });
  await waitFor(() => fakeDsh.prompts.length === 2);
  fakeDsh.emit({ id: fakeDsh.sessionId }, { type: 'turn/start', data: { turn: 2 } });
  const toolResult = await tools.get('qq_reply_and_finish').execute(
    { messages: '工具回复' },
    { agent: { id: fakeDsh.sessionId }, concludeTurn() { this.concluded = true; } },
  );
  assert.match(String(toolResult), /已提交/);
  assert.ok(await waitFor(() => fakeSnow.sent.length === 2), 'tool reply should be sent');
  assert.equal(fakeSnow.sent[1].text, '工具回复');
  fakeDsh.emit({ id: fakeDsh.sessionId }, { type: 'turn/end', data: { turn: 2 } });
  await sleep(60);
  assert.equal(fakeSnow.sent.length, 2, 'tool send + turn/end must not double send');

  // Same-session messages must be serialized: the second message waits for the first turn to finish.
  qq._testing.onSnowEvent({ ...event, message_id: 126, message: [{ type: 'text', data: { text: '第一条排队' } }] });
  await waitFor(() => fakeDsh.prompts.length === 3);
  qq._testing.onSnowEvent({ ...event, message_id: 127, message: [{ type: 'text', data: { text: '第二条排队' } }] });
  await sleep(120);
  assert.equal(fakeDsh.prompts.length, 3, 'second same-session message must wait');
  fakeDsh.emit({ id: fakeDsh.sessionId }, { type: 'turn/start', data: { turn: 3 } });
  fakeDsh.emit({ id: fakeDsh.sessionId }, { type: 'assistant/message', data: { turn: 3, message: { content: [{ type: 'text', text: '第一条回复' }] } } });
  fakeDsh.emit({ id: fakeDsh.sessionId }, { type: 'turn/end', data: { turn: 3 } });
  assert.ok(await waitFor(() => fakeDsh.prompts.length === 4), 'queued second message should be delivered after first turn ends');
  assert.match(fakeDsh.prompts[3].text, /第二条排队/);
  fakeDsh.emit({ id: fakeDsh.sessionId }, { type: 'turn/start', data: { turn: 4 } });
  fakeDsh.emit({ id: fakeDsh.sessionId }, { type: 'assistant/message', data: { turn: 4, message: { content: [{ type: 'text', text: '第二条回复' }] } } });
  fakeDsh.emit({ id: fakeDsh.sessionId }, { type: 'turn/end', data: { turn: 4 } });
  await waitFor(() => fakeSnow.sent.length === 4);

  // QQ voice tool: synthesize locally, send a record segment through the outbox, no text fallback duplicate.
  core.voice = { synthesize: async (text) => ({ path: 'C:/tmp/surfcore-unified-voice.wav', durationMs: 1500, text }) };
  assert.ok(tools.has('qq_send_voice'), 'voice tool should be registered');
  qq._testing.onSnowEvent({ ...event, message_id: 128, message: [{ type: 'text', data: { text: '发条语音' } }] });
  await waitFor(() => fakeDsh.prompts.length === 5);
  fakeDsh.emit({ id: fakeDsh.sessionId }, { type: 'turn/start', data: { turn: 5 } });
  const voiceResult = await tools.get('qq_send_voice').execute({ text: '语音测试' }, { agent: { id: fakeDsh.sessionId } });
  assert.match(String(voiceResult), /已提交语音发送/);
  assert.ok(await waitFor(() => fakeSnow.recordSent.length === 1), 'voice record should be sent');
  assert.equal(fakeSnow.recordSent[0].file, 'C:/tmp/surfcore-unified-voice.wav');
  assert.equal(fakeSnow.sent.length, 4, 'voice send must not also send a text fallback');
  fakeDsh.emit({ id: fakeDsh.sessionId }, { type: 'turn/end', data: { turn: 5 } });
  await sleep(60);
  assert.equal(fakeSnow.recordSent.length, 1);
  // qq_send_voice：voxd 503 → 重启 voxd 一次后重试（限一次），仍失败才抛错
  let synthCalls = 0; const voiceOps = [];
  core.voice = {
    canSend: () => ({ ok: true }),
    recordSend: () => {},
    status: () => ({ gsv: { ready: true } }),
    stopEngine: async () => { voiceOps.push('stop'); },
    startEngine: async () => { voiceOps.push('start'); },
    synthesize: async (text) => {
      synthCalls += 1;
      if (synthCalls === 1) throw new Error('TTS 服务返回 503：busy');
      return { path: 'C:/tmp/surfcore-unified-voice.wav', durationMs: 1500, text };
    },
  };
  const retryResult = await tools.get('qq_send_voice').execute({ text: '重试语音' }, { agent: { id: fakeDsh.sessionId } });
  assert.match(String(retryResult), /已提交语音发送/);
  assert.equal(synthCalls, 2, 'voxd 503 should retry synthesize once');
  assert.deepEqual(voiceOps, ['stop', 'start'], 'retry should restart voxd once (GSV kept)');
  assert.ok(await waitFor(() => fakeSnow.recordSent.length === 2), 'retried voice should be sent');
  const inboxBeforeDisallowed = core.state.counts().inbox;

  // Non-allowlisted private chat is ignored.
  qq._testing.onSnowEvent({ ...event, user_id: 1002, message_id: 124 });
  await sleep(50);
  assert.equal(core.state.counts().inbox, inboxBeforeDisallowed);

  // HTTP overview is loopback-only and returns the unified status.
  const api = createApi(core);
  const res = fakeRes();
  await api.handle({ method: 'GET', url: '/dsh-surfcore-unified/api/overview', headers: { host: '127.0.0.1:52971' }, socket: { remoteAddress: '127.0.0.1' } }, res);
  assert.equal(res.statusCode, 200);
  const overview = JSON.parse(res.body);
  assert.equal(overview.ok, true);
  assert.equal(overview.modules[0].id, 'qq');
  const denied = fakeRes();
  await api.handle({ method: 'GET', url: '/dsh-surfcore-unified/api/overview', headers: {}, socket: { remoteAddress: '10.0.0.2' } }, denied);
  assert.equal(denied.statusCode, 403);

  // Settings save: local same-origin JSON only, token stays secret, invalid patch rejected.
  const settingsReq = Readable.from([JSON.stringify({
    qq: { allowGroups: ['2001', '3001'], accessToken: 'new-secret-token' },
    budget: { totalCny: 12 },
    modules: { diary: { enabled: false } },
    voice: { autoStart: true, asr: { engine: 'local' } },
    diary: { autoGenerate: true, time: '07:30', pushToQQ: true },
  })]);
  Object.assign(settingsReq, {
    method: 'POST', url: '/dsh-surfcore-unified/api/settings',
    headers: { 'content-type': 'application/json', host: '127.0.0.1:52971' },
    socket: { remoteAddress: '127.0.0.1' },
  });
  const settingsRes = fakeRes();
  await api.handle(settingsReq, settingsRes);
  assert.equal(settingsRes.statusCode, 200);
  const saved = JSON.parse(settingsRes.body);
  assert.equal(saved.ok, true);
  assert.deepEqual(saved.config.qq.allowGroups, ['2001', '3001']);
  assert.equal(saved.config.qq.accessToken, '********');
  assert.equal(saved.config.budget.totalCny, 12);
  assert.equal(saved.config.voice.autoStart, true);
  assert.equal(saved.config.voice.asr.engine, 'local');
  assert.equal(saved.config.diary.autoGenerate, true);
  assert.equal(saved.config.diary.time, '07:30');
  assert.equal(saved.reloadRequired, true);
  assert.equal(loadConfig(dataDir).qq.accessToken, 'new-secret-token');
  const badReq = Readable.from([JSON.stringify({ qq: { wsUrl: 'http://bad' } })]);
  Object.assign(badReq, { method: 'POST', url: '/dsh-surfcore-unified/api/settings', headers: { 'content-type': 'application/json', host: '127.0.0.1:52971' }, socket: { remoteAddress: '127.0.0.1' } });
  const badRes = fakeRes();
  await api.handle(badReq, badRes);
  assert.equal(badRes.statusCode, 400);

  // Reply quoting: replyToMessageId is carried through the outbox to the SnowLuma adapter.
  const promptsBeforeQuote = fakeDsh.prompts.length;
  const sentBeforeQuote = fakeSnow.sent.length;
  qq._testing.onSnowEvent({ ...event, message_id: 131, message: [{ type: 'text', data: { text: '引用测试' } }] });
  await waitFor(() => fakeDsh.prompts.length === promptsBeforeQuote + 1);
  fakeDsh.emit({ id: fakeDsh.sessionId }, { type: 'turn/start', data: { turn: 6 } });
  const quoteResult = await tools.get('qq_send_message').execute({ message: '带引用', replyToMessageId: 123 }, { agent: { id: fakeDsh.sessionId } });
  assert.match(String(quoteResult), /已提交/);
  await waitFor(() => fakeSnow.sent.length === sentBeforeQuote + 1);
  assert.equal(fakeSnow.sent[fakeSnow.sent.length - 1].replyTo, '123');
  fakeDsh.emit({ id: fakeDsh.sessionId }, { type: 'turn/end', data: { turn: 6 } });

  // Manual rollover: QQ tab button API creates a new session, keeps a handoff, archives the old one.
  const convBeforeReset = core.state.getConversation('private:1001');
  const oldSessionId = convBeforeReset.sessionId;
  const sessionsRes = fakeRes();
  await api.handle({ method: 'GET', url: '/dsh-surfcore-unified/api/qq/conversations', headers: { host: '127.0.0.1:52971' }, socket: { remoteAddress: '127.0.0.1' } }, sessionsRes);
  assert.equal(sessionsRes.statusCode, 200);
  const sessionsBody = JSON.parse(sessionsRes.body);
  assert.equal(sessionsBody.ok, true);
  assert.ok(sessionsBody.conversations.some((c) => c.key === 'private:1001' && c.sessionId === oldSessionId));
  const resetReq = Readable.from([JSON.stringify({ key: 'private:1001' })]);
  Object.assign(resetReq, { method: 'POST', url: '/dsh-surfcore-unified/api/qq/session/reset', headers: { 'content-type': 'application/json', host: '127.0.0.1:52971' }, socket: { remoteAddress: '127.0.0.1' } });
  const resetRes = fakeRes();
  await api.handle(resetReq, resetRes);
  assert.equal(resetRes.statusCode, 200);
  const resetBody = JSON.parse(resetRes.body);
  assert.equal(resetBody.ok, true);
  const convAfterReset = core.state.getConversation('private:1001');
  assert.notEqual(convAfterReset.sessionId, oldSessionId, 'manual rollover should create a new session');
  assert.equal(convAfterReset.data.turnsSinceRoll, 0);
  assert.equal(convAfterReset.data.contextTokens, 0);
  assert.equal(convAfterReset.data.pendingRollover, false);
  assert.equal(convAfterReset.data.injectSessionId, '');
  assert.ok(convAfterReset.data.pendingHandoff.includes('会话交接'), 'manual rollover should keep a handoff block');
  assert.deepEqual(archivedSessions, [oldSessionId], 'old session should be archived');

  // Budget enforcement: once QQ usage exceeds its daily limit, new messages are deferred, not prompted.
  core.budget.record('qq', { cost: 1000, tokens: 0, day: core.budget.today() });
  const promptsBeforeBlocked = fakeDsh.prompts.length;
  qq._testing.onSnowEvent({ ...event, message_id: 130, message: [{ type: 'text', data: { text: '预算测试' } }] });
  await sleep(150);
  assert.equal(fakeDsh.prompts.length, promptsBeforeBlocked, 'blocked budget must not prompt the model');
  assert.ok(core.state.listInbox('received').some((row) => JSON.parse(row.payload || '{}').text === '预算测试'), 'message should be deferred to next day');
  // 清掉预算测试写入的假用量，避免影响后面的豆包闲聊用例（豆包闲聊同样受 QQ 预算约束）。
  core.state.db.prepare('DELETE FROM usage_daily').run();

  // Public config never exposes the QQ access token.
  const masked = publicConfig({ ...config, qq: { ...config.qq, accessToken: 'secret-token' } });
  assert.equal(masked.qq.accessToken, '********');
  assert.equal(masked.qq.accessTokenSet, true);

  // 自动搭话闸门：最近两条不能都是鱼发的；对方说完、鱼回一条后仍可主动。
  const gateKey = 'private:9999';
  const addGateIn = (at) => core.state.db.prepare(
    'INSERT INTO messages (dedupe_key, key, message_id, payload, state, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
  ).run(`gate-in-${at}`, gateKey, String(at), '{}', 'done', at, at);
  const addGateOut = (at) => core.state.db.prepare(
    "INSERT INTO outbox (idempotency_key, key, kind, payload, state, created_at, updated_at) VALUES (?, ?, 'text', '{}', 'sent', ?, ?)",
  ).run(`gate-out-${at}`, gateKey, at, at);
  addGateIn(1000);
  assert.equal(qq._testing.autoTalkState(gateKey).allowed, true, 'one inbound message is allowed');
  addGateOut(2000);
  assert.equal(qq._testing.autoTalkState(gateKey).allowed, true, 'inbound then one outbound message is allowed');
  addGateOut(3000);
  assert.equal(qq._testing.autoTalkState(gateKey).allowed, false, 'two outbound messages in a row are blocked');
  addGateIn(4000);
  assert.equal(qq._testing.autoTalkState(gateKey).allowed, true, 'a new inbound message reopens the gate');

  // 豆包闲聊：共用 QQ 主动搭话设置，独立 session；不再有单独的 2 小时冷却。
  core.config.advanced.doubaoChat = { enabled: true };
  core.config.advanced.socialV2 = {
    ...(core.config.advanced.socialV2 || {}),
    inject: { ...(core.config.advanced.socialV2?.inject || {}), mode: 'incremental' },
    proactive: { enabled: true, checkIntervalMinMs: 900000, checkIntervalMaxMs: 1800000, idleThresholdMs: 1, probability: 1 },
    cost: { ...(core.config.advanced.socialV2?.cost || {}), peakOffload: false },
  };
  assert.equal(await qq._testing.doubaoChatTick(), true, '豆包闲聊 should use the shared QQ proactive settings');
  const doubaoConv = core.state.getConversation('doubao:chat');
  assert.ok(doubaoConv?.sessionId, '豆包闲聊 has its own conversation session');
  assert.notEqual(doubaoConv.sessionId, core.state.getConversation('private:1001')?.sessionId, '豆包闲聊 must not reuse the owner private session');
  assert.equal(fakeDsh.prompts.at(-1).sessionId, doubaoConv.sessionId);
  assert.match(fakeDsh.prompts.at(-1).text, /【豆包闲聊】/);
  assert.match(fakeDsh.prompts.at(-1).text, /【本次话题】/);
  assert.match(fakeDsh.prompts.at(-1).text, /【画画】/, 'first doubao chat round should be full injection');
  const dsid = doubaoConv.sessionId;
  assert.equal(core.state.getConversation('doubao:chat')?.data?.injectSessionId, dsid, 'doubao chat should record injectSessionId after prompt');
  assert.ok(core.state.getConversation('doubao:chat')?.data?.injectStaticHash, 'doubao chat should record injectStaticHash');
  assert.equal(guardFn?.({ agent: { id: dsid }, name: 'qq_memory_append' }), undefined, 'doubao chat guard should allow qq_memory_append');
  assert.equal(guardFn?.({ agent: { id: dsid }, name: 'qq_memory' }), undefined, 'doubao chat guard should allow merged qq_memory tool');
  assert.match(String(guardFn?.({ agent: { id: dsid }, name: 'qq_send_message' }) || ''), /豆包闲聊/, 'doubao chat guard should still block qq_send_message');
  const memTool = tools.get('qq_memory');
  assert.ok(memTool, 'qq_memory tool should be registered');
  await memTool.execute({ method: 'qq_memory_append', category: 'activeTopic', content: '和豆包聊了猫' }, { agent: { id: dsid } });
  assert.ok(JSON.stringify(qq._testing.getLightMemory(dsid)).includes('和豆包聊了猫'), 'doubao chat light memory should be writable under doubao:chat');
  fakeDsh.emit({ id: dsid }, { type: 'turn/start', data: { turn: 1 } });
  fakeDsh.emit({ id: dsid }, { type: 'tool/call', data: { name: 'doubao_ask', callId: 'doubao_ask_1', arguments: JSON.stringify({ question: '在吗' }) } });
  assert.equal(qq._testing.doubaoChatPending.get(dsid).rounds, 0, 'tool/call alone must not count a round');
  fakeDsh.emit({ id: dsid }, { type: 'tool/result', data: { message: { toolCallId: 'doubao_ask_1', isError: false, content: [{ type: 'text', text: '在呀' }] } } });
  assert.equal(qq._testing.doubaoChatPending.get(dsid).rounds, 1, 'a successful doubao_ask result counts one round');
  fakeDsh.emit({ id: dsid }, { type: 'tool/call', data: { name: 'qq_close_conversation', callId: 'close_1', arguments: JSON.stringify({ summary: '和豆包聊了在不在' }) } });
  fakeDsh.emit({ id: dsid }, { type: 'turn/end', data: { turn: 1 } });
  assert.equal(qq._testing.doubaoChatPending.size, 0);
  assert.equal(Number(core.state.kvGet('qq:doubaoChat:nextAt', 0)) || 0, 0, 'no separate 2h cooldown');
  const doubaoMsgs = core.state.db.prepare("SELECT payload, state FROM messages WHERE key = 'doubao:chat' ORDER BY id").all();
  assert.equal(doubaoMsgs.length, 2, 'doubao chat Q/A should be written to messages (key doubao:chat)');
  assert.ok(doubaoMsgs.every((r) => r.state === 'done'), 'doubao chat messages must be state=done (not picked up by QQ inbox)');
  assert.match(doubaoMsgs[0].payload, /在吗/);
  assert.match(doubaoMsgs[1].payload, /在呀/);
  // 第二轮：应为增量注入（不再带【画画】等静态规则）
  assert.equal(await qq._testing.doubaoChatTick(), true, 'second doubao chat round should start');
  const secondPrompt = fakeDsh.prompts.at(-1).text;
  assert.match(secondPrompt, /【增量注入】/, 'second doubao chat round should use incremental injection');
  assert.ok(!secondPrompt.includes('【画画】'), 'second doubao chat round should not repeat full static rules');
  assert.ok(secondPrompt.includes('【豆包闲聊】') && secondPrompt.includes('qq_memory_append'), 'doubao chat instructions/memory rule should still be present');
  fakeDsh.emit({ id: dsid }, { type: 'turn/end', data: { turn: 2 } });
  qq._testing.doubaoChatPending.clear();

  await core.stop();
  assert.equal(core.status().started, false);
  assert.equal(core.state.closed, true, 'state database must be closed on stop');
  console.log('core/state/qq/api tests OK');
} finally {
  try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); } catch {}
}
