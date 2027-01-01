import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { createUnifiedCore } from '../lib/core.js';
import { normalizeConfig } from '../lib/config.js';
import { createQQModule, buildProbabilitySegment } from '../lib/modules/qq.js';
import { buildQQPrompt } from '../lib/prompt-blocks.js';
import { findSettingField } from '../lib/settings-schema.js';

// 保守模式「概率搭话」：概率随机叫醒时看最近 4–6 句群聊窗口（含自己），
// 用这段窗口替换【未读消息】大块；提示词加【随机搭话】，插不上话可以 qq_mark_read 不接。

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(fn, timeout = 3000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if (await fn()) return true;
    await sleep(20);
  }
  return false;
}

// ---- 1. 设置：默认 6，clamp 4..6，schema 字段 ----
{
  const def = normalizeConfig({});
  assert.equal(def.advanced.socialV2.conservative.probabilityContextCount, 6, 'probabilityContextCount default is 6');
  const pccOf = (v) => normalizeConfig({ advanced: { socialV2: { conservative: { probabilityContextCount: v } } } })
    .advanced.socialV2.conservative.probabilityContextCount;
  assert.equal(pccOf(1), 4, 'below 4 clamps to 4');
  assert.equal(pccOf(0), 4, '0 clamps to 4');
  assert.equal(pccOf(-3), 4, 'negative clamps to 4');
  assert.equal(pccOf(99), 6, 'above 6 clamps to 6');
  assert.equal(pccOf(4), 4);
  assert.equal(pccOf(5), 5);
  assert.equal(pccOf(6), 6);
  assert.equal(pccOf('abc'), 6, 'invalid value falls back to default 6');
  assert.equal(pccOf(''), 6, 'empty value falls back to default 6');

  const field = findSettingField('advanced.socialV2.conservative.probabilityContextCount');
  assert.ok(field, 'schema has conservative.probabilityContextCount');
  assert.equal(field.type, 'number');
  assert.equal(field.min, 4);
  assert.equal(field.max, 6);
  assert.equal(field.step, 1);
  assert.equal(field.hidden, true, 'hidden field rendered by the conservative settings card');
}

// ---- 2. 窗口构造 ----
function inboxRow(id, text, at, state = 'done', senderName = '群友A') {
  return { id, state, created_at: at, payload: JSON.stringify({ text, senderName, receivedAt: at }) };
}
function outboxRow(id, text, at) {
  return { id, state: 'sent', created_at: at, payload: JSON.stringify({ text }) };
}
function windowCore({ inbox = [], outbox = [], cons = {}, context = {} } = {}) {
  return {
    config: normalizeConfig({ advanced: { socialV2: { conservative: { probability: 0.15, fishGuard: { enabled: false }, tokenGuardEnabled: false, ...cons }, context } } }),
    state: {
      listInboxByKey: () => inbox,
      listOutboxByKey: () => outbox,
    },
  };
}
{
  const ten = Array.from({ length: 10 }, (_, i) => inboxRow(i + 1, `m${String(i + 1).padStart(2, '0')}`, 1000 + i * 1000));
  const meta = {};
  const block = buildProbabilitySegment(windowCore({ inbox: ten }), 'group:1', null, null, meta);
  assert.ok(block.startsWith('【这段群聊（最近 6 句）】'), 'default window header uses actual count 6');
  for (let i = 5; i <= 10; i += 1) assert.ok(block.includes(`m${String(i).padStart(2, '0')}`), `window includes latest m${i}`);
  for (let i = 1; i <= 4; i += 1) assert.ok(!block.includes(`m${String(i).padStart(2, '0')}`), `window drops older m${i}`);
  assert.equal(meta.segmentCount, 6);
  assert.equal(block.split('\n').length, 7, 'header + 6 lines');

  const c1 = buildProbabilitySegment(windowCore({ inbox: ten }), 'group:1', null, 1);
  assert.ok(c1.startsWith('【这段群聊（最近 4 句）】'), 'count 1 clamps to 4');
  assert.ok(c1.includes('m07') && c1.includes('m10') && !c1.includes('m06'));
  const c99 = buildProbabilitySegment(windowCore({ inbox: ten }), 'group:1', null, 99);
  assert.ok(c99.startsWith('【这段群聊（最近 6 句）】'), 'count 99 clamps to 6');
  const c5 = buildProbabilitySegment(windowCore({ inbox: ten }), 'group:1', null, 5);
  assert.ok(c5.startsWith('【这段群聊（最近 5 句）】'), 'count 5 respected');
  assert.ok(c5.includes('m06') && !c5.includes('m05'));

  // 设置里的值也走 clamp
  const set1 = buildProbabilitySegment(windowCore({ inbox: ten, cons: { probabilityContextCount: 1 } }), 'group:1');
  assert.ok(set1.startsWith('【这段群聊（最近 4 句）】'), 'setting 1 clamps to 4');
  const set99 = buildProbabilitySegment(windowCore({ inbox: ten, cons: { probabilityContextCount: 99 } }), 'group:1');
  assert.ok(set99.startsWith('【这段群聊（最近 6 句）】'), 'setting 99 clamps to 6');

  // 不足 N 条：有多少给多少
  const two = buildProbabilitySegment(windowCore({ inbox: ten.slice(0, 2) }), 'group:1');
  assert.ok(two.startsWith('【这段群聊（最近 2 句）】'));
  assert.ok(two.includes('m01') && two.includes('m02'));

  // 窗口含机器人自己说过的话（outbox），按时间排序
  const mixed = buildProbabilitySegment(windowCore({
    inbox: [inboxRow(1, 'm1', 1000), inboxRow(2, 'm2', 2000), inboxRow(3, 'm3', 3000), inboxRow(4, 'm4', 4000)],
    outbox: [outboxRow(1, '我自己说的', 2500)],
  }), 'group:1');
  assert.ok(mixed.includes('- 我：我自己说的'), 'window includes self message labeled 我');
  assert.ok(mixed.startsWith('【这段群聊（最近 5 句）】'), '4 inbox + 1 self = 5 lines');
  const mixed4 = buildProbabilitySegment(windowCore({
    inbox: [inboxRow(1, 'm1', 1000), inboxRow(2, 'm2', 2000), inboxRow(3, 'm3', 3000), inboxRow(4, 'm4', 4000)],
    outbox: [outboxRow(1, '我自己说的', 2500)],
  }), 'group:1', null, 4);
  assert.ok(mixed4.includes('- 我：我自己说的'), 'self message survives in last-4 window');
  assert.ok(!mixed4.includes('m1\n') && !mixed4.includes('- 群友A：m1'));

  // 窗口里状态还是 received 的 inbox 行 → inlinedIds（不含窗口外/已 done/processing）
  const rows = [
    inboxRow(1, 'old', 1000, 'received'),
    inboxRow(2, 'm2', 2000, 'received'),
    inboxRow(3, 'm3', 3000, 'done'),
    inboxRow(4, 'm4', 4000, 'received'),
    inboxRow(5, 'm5', 5000, 'received'),
    inboxRow(6, 'm6', 6000, 'received'),
    inboxRow(7, 'current', 7000, 'processing'),
  ];
  const wm = {};
  buildProbabilitySegment(windowCore({ inbox: rows }), 'group:1', rows[6], null, wm);
  assert.deepEqual(wm.inlinedIds, [2, 4, 5, 6], 'only received rows inside the window are inlined');
  assert.equal(wm.segmentCount, 6);

  // 单条截断 300 字；总字符上限复用 wakeMaxChars
  const longBlock = buildProbabilitySegment(windowCore({ inbox: [inboxRow(1, 'x'.repeat(500), 1000)] }), 'group:1');
  assert.ok(longBlock.includes(`${'x'.repeat(300)}…`), 'single message clipped to 300 chars');
  assert.ok(!longBlock.includes('x'.repeat(301)));
  const capped = buildProbabilitySegment(windowCore({
    inbox: Array.from({ length: 6 }, (_, i) => inboxRow(i + 1, `${i}${'y'.repeat(200)}`, 1000 + i * 1000)),
    context: { wakeMaxChars: 200 },
  }), 'group:1');
  assert.ok(capped.length <= 200, `total chars capped by wakeMaxChars (got ${capped.length})`);

  // 触发消息不在 inbox 快照里时也要补进窗口
  const missingCurrent = { id: 42, state: 'processing', created_at: 9999, payload: JSON.stringify({ text: '触发消息', senderName: '群友B', receivedAt: 9999 }) };
  const withCurrent = buildProbabilitySegment(windowCore({ inbox: [inboxRow(1, 'm1', 1000)] }), 'group:1', missingCurrent);
  assert.ok(withCurrent.includes('触发消息'), 'current row is always included');
}

// ---- 3. 提示词【随机搭话】（只在 probability 唤醒时） ----
function promptCore(cons = {}, mode = 'conservative') {
  const config = normalizeConfig({
    advanced: { socialV2: { conversation: { mode }, conservative: { probability: 0.15, ...cons } } },
  });
  return {
    config,
    memory: {
      getPersonaText: () => 'PERSONA_TEXT',
      getMemoryPrompt: () => '',
      getAlignmentText: () => '',
      getVectorRecall: () => '',
    },
    knowledge: { prefetch: () => [] },
  };
}
{
  const core = promptCore();
  const prob = buildQQPrompt(core, 'hello', {
    conversationKey: 'group:1', wakeReason: 'probability', probabilitySegmentCount: 6,
    wakeContext: '【这段群聊（最近 6 句）】\n- 群友A：m1',
  });
  assert.ok(prob.includes('【随机搭话】'), 'probability wake prompt has 随机搭话');
  assert.ok(prob.includes('15%'), 'probability percent comes from conservative.probability');
  assert.ok(prob.includes('最近 6 句'), 'prompt mentions the window size');
  assert.ok(prob.includes('qq_mark_read'), 'prompt tells the model it may skip with qq_mark_read');
  assert.ok(prob.includes('qq_close_conversation'), 'prompt mentions qq_close_conversation');
  assert.ok(prob.includes('【安静收尾】'), 'existing 安静收尾 is kept');

  const at = buildQQPrompt(core, 'hello', { conversationKey: 'group:1', wakeReason: 'atMention' });
  assert.ok(!at.includes('【随机搭话】'), 'non-probability wake has no 随机搭话');
  const hist = buildQQPrompt(core, 'hello', { conversationKey: 'group:1', wakeReason: 'history' });
  assert.ok(!hist.includes('【随机搭话】'), 'history wake has no 随机搭话');
  const plain = buildQQPrompt(core, 'hello', { conversationKey: 'group:1' });
  assert.ok(!plain.includes('【随机搭话】'), 'default prompt has no 随机搭话');

  const pct25 = buildQQPrompt(promptCore({ probability: 0.25 }), 'hello', { conversationKey: 'group:1', wakeReason: 'probability', probabilitySegmentCount: 4 });
  assert.ok(pct25.includes('25%'), 'percent is dynamic (25%)');
  assert.ok(pct25.includes('最近 4 句'));

  const actual2 = buildQQPrompt(core, 'hello', { conversationKey: 'group:1', wakeReason: 'probability', probabilitySegmentCount: 2 });
  assert.ok(actual2.includes('最近 2 句'), 'actual window count is used when fewer than 4 messages exist');

  const freeCore = promptCore({}, 'free');
  const freeProb = buildQQPrompt(freeCore, 'hello', { conversationKey: 'group:1', wakeReason: 'probability' });
  assert.ok(!freeProb.includes('【随机搭话】'), 'free mode prompt unchanged');
}

// ---- 4. 集成：概率唤醒走窗口 → 其它 received 标 done → qq_mark_read 不接不发送 ----
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'surfcore-unified-probability-'));
let core = null;
try {
  const fakeSnow = {
    started: false, sent: [],
    async start() { this.started = true; return true; },
    stop() { this.started = false; },
    status() { return { connected: this.started }; },
    async sendGroup(...args) { this.sent.push(args); return { message_id: 2 }; },
  };
  const fakeDsh = {
    prompts: [], handler: null,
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
  const config = normalizeConfig({
    qq: { allowGroups: ['2001'], agentPreset: '' },
    advanced: {
      socialV2: {
        enabled: true,
        conversation: { mode: 'conservative' },
        conservative: { probability: 1, probabilityContextCount: 6, fishGuard: { enabled: false }, tokenGuardEnabled: false },
      },
    },
  });
  const c = createUnifiedCore({ ctx: fakeCtx, config, dataDir: path.join(tmp, 'prob'), modules: [qq] });
  core = c;
  await c.start();
  assert.ok(await waitFor(() => tools.has('qq_read')), 'tools should register');

  const key = 'group:2001';
  const base = Date.now() - 120000;
  const hist = [];
  for (let i = 1; i <= 3; i += 1) {
    const r = c.state.insertInbox({
      dedupeKey: `prob-hist-${i}`, key, messageId: `prob-hist-${i}`,
      payload: { text: `h${i}`, senderName: '群友A', receivedAt: base + i * 1000 }, at: base + i * 1000,
    });
    c.state.updateInbox(r.id, { state: 'done', attempts: 0 });
    hist.push(r.id);
  }
  // 窗口内还有一条 received（nextAt 在很远以后，不会先被 drain 处理）
  const inWindow = c.state.insertInbox({
    dedupeKey: 'prob-hist-4', key, messageId: 'prob-hist-4',
    payload: { text: 'h4', senderName: '群友B', receivedAt: base + 4000 }, at: base + 4000,
  });
  c.state.updateInbox(inWindow.id, { state: 'received', attempts: 0, nextAt: Date.now() + 3600000 });
  // 窗口外（更早）的 received：不应被标 done
  const oldRow = c.state.insertInbox({
    dedupeKey: 'prob-old', key, messageId: 'prob-old',
    payload: { text: 'old-out-of-window', senderName: '群友A', receivedAt: base - 5000 }, at: base - 5000,
  });
  c.state.updateInbox(oldRow.id, { state: 'received', attempts: 0, nextAt: Date.now() + 3600000 });
  // 机器人自己说过的话（outbox，state=sent）
  const selfOut = c.state.enqueueOutbox({ idempotencyKey: 'prob-self', key, kind: 'text', payload: { text: '我自己说过的' }, at: base + 5000 });
  c.state.updateOutbox(selfOut.id, { state: 'sent', attempts: 0, externalId: 'ext-1' });

  const groupEvent = (messageId, text) => ({
    post_type: 'message', message_type: 'group', self_id: 999, user_id: 1001, group_id: 2001, message_id: messageId,
    message: [{ type: 'text', data: { text } }], time: 1, sender: { nickname: '群友C' },
  });
  qq._testing.onSnowEvent(groupEvent(9500, '触发的那条消息'));
  assert.ok(await waitFor(() => fakeDsh.prompts.length === 1, 2000), 'probability wake should deliver prompt');
  const prompt = String(fakeDsh.prompts[0].text);
  const sessionId = fakeDsh.prompts[0].sessionId;

  assert.ok(prompt.includes('【随机搭话】'), 'probability prompt has 随机搭话');
  assert.ok(prompt.includes('100%'), 'probability 1 → 100% in prompt');
  assert.ok(prompt.includes('【这段群聊（最近 6 句）】'), 'probability prompt has the 4–6 message window');
  assert.ok(prompt.includes('- 我：我自己说过的'), 'window includes self message');
  assert.ok(prompt.includes('h4') && prompt.includes('触发的那条消息'), 'window includes history and trigger message');
  assert.ok(!prompt.includes('old-out-of-window'), 'messages older than the window are not shown');
  assert.ok(!prompt.includes('【未读消息】'), 'probability wake replaces the old 未读消息 block');

  // 窗口内 received → done；窗口外 received 保持；触发消息 awaiting_reply
  assert.equal(c.state.getInbox(inWindow.id).state, 'done', 'in-window received is marked done after delivery');
  assert.equal(c.state.getInbox(oldRow.id).state, 'received', 'out-of-window received is left alone');
  const triggerRow = c.state.listInboxByKey(key, 1)[0];
  assert.equal(triggerRow.state, 'awaiting_reply', 'trigger message awaits reply');

  // 模型选择不接：qq_mark_read → 本轮结束、不发送
  const out = await tools.get('qq_mark_read').execute({}, { agent: { id: sessionId }, concludeTurn() {} });
  assert.equal(out, '已确认已读');
  assert.equal(c.state.getInbox(triggerRow.id).state, 'done', 'qq_mark_read marks trigger message done');
  fakeDsh.emit({ id: sessionId }, { type: 'turn/end', data: { turn: 1 } });
  await sleep(150);
  assert.equal(fakeDsh.prompts.length, 1, 'qq_mark_read does not trigger another prompt');
  assert.equal(fakeSnow.sent.length, 0, 'qq_mark_read sends nothing');
  assert.equal(c.state.listOutbox('queued', 100).filter((o) => o.key === key).length, 0, 'no outbox message queued');

  await c.stop();
  core = null;
} finally {
  try { await core?.stop?.(); } catch {}
  try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); } catch {}
}

console.log('qq probability wake segment test OK');
