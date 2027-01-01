import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { createUnifiedCore } from '../lib/core.js';
import { normalizeConfig } from '../lib/config.js';
import * as qqModule from '../lib/modules/qq.js';
import { createQQModule } from '../lib/modules/qq.js';
import { buildQQPrompt } from '../lib/prompt-blocks.js';
import { findSettingField } from '../lib/settings-schema.js';
import conservativeMode from '../lib/advanced/reply-modes/conservative.js';

// 保守模式「概率搭话」：按用户要求，4–6 句的【这段群聊】窗口已删除，概率唤醒改回原来的
// buildWakeContext（【最近消息】+【未读消息】块）；【随机搭话】提示词（能接就接，插不上话 qq_mark_read）保留。

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(fn, timeout = 3000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if (await fn()) return true;
    await sleep(20);
  }
  return false;
}

// ---- 1. 窗口功能已删除：设置 / 默认值 / 导出 ----
{
  assert.equal(findSettingField('advanced.socialV2.conservative.probabilityContextCount'), null, 'probabilityContextCount setting removed');
  assert.equal('probabilityContextCount' in conservativeMode.defaults, false, 'probabilityContextCount default removed');
  assert.equal(typeof qqModule.buildProbabilitySegment, 'undefined', 'buildProbabilitySegment window builder removed');
  const cfg = normalizeConfig({});
  assert.equal(cfg.advanced.socialV2.conservative.probabilityContextCount, undefined);
}

// ---- 2. 提示词【随机搭话】（只在 probability 唤醒时；不再提「最近 N 句」） ----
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
    conversationKey: 'group:1', wakeReason: 'probability',
    wakeContext: '【唤醒上下文】\n【未读消息】\n- 群友A：m1',
  });
  assert.ok(prob.includes('【随机搭话】'), 'probability wake prompt has 随机搭话');
  assert.ok(prob.includes('15%'), 'probability percent comes from conservative.probability');
  assert.ok(prob.includes('qq_mark_read'), 'prompt tells the model it may skip with qq_mark_read');
  assert.ok(prob.includes('qq_close_conversation'), 'prompt mentions qq_close_conversation');
  assert.ok(prob.includes('【安静收尾】'), 'existing 安静收尾 is kept');
  assert.ok(!prob.includes('【这段群聊'), 'no window block reference in prompt');
  assert.ok(!/最近\s*\d+\s*句/.test(prob), 'no 最近 N 句 wording in prompt');

  const at = buildQQPrompt(core, 'hello', { conversationKey: 'group:1', wakeReason: 'atMention' });
  assert.ok(!at.includes('【随机搭话】'), 'non-probability wake has no 随机搭话');
  const hist = buildQQPrompt(core, 'hello', { conversationKey: 'group:1', wakeReason: 'history' });
  assert.ok(!hist.includes('【随机搭话】'), 'history wake has no 随机搭话');
  const plain = buildQQPrompt(core, 'hello', { conversationKey: 'group:1' });
  assert.ok(!plain.includes('【随机搭话】'), 'default prompt has no 随机搭话');

  const pct25 = buildQQPrompt(promptCore({ probability: 0.25 }), 'hello', { conversationKey: 'group:1', wakeReason: 'probability' });
  assert.ok(pct25.includes('25%'), 'percent is dynamic (25%)');

  const freeCore = promptCore({}, 'free');
  const freeProb = buildQQPrompt(freeCore, 'hello', { conversationKey: 'group:1', wakeReason: 'probability' });
  assert.ok(!freeProb.includes('【随机搭话】'), 'free mode prompt unchanged');
}

// ---- 3. 集成：概率唤醒走回原 buildWakeContext（【未读消息】块）→ 内联未读标 done → qq_mark_read 不接不发送 ----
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
        conservative: { probability: 1, fishGuard: { enabled: false }, tokenGuardEnabled: false },
      },
    },
  });
  const c = createUnifiedCore({ ctx: fakeCtx, config, dataDir: path.join(tmp, 'prob'), modules: [qq] });
  core = c;
  await c.start();
  assert.ok(await waitFor(() => tools.has('qq_read')), 'tools should register');

  const key = 'group:2001';
  const base = Date.now() - 120000;
  for (let i = 1; i <= 3; i += 1) {
    const r = c.state.insertInbox({
      dedupeKey: `prob-hist-${i}`, key, messageId: `prob-hist-${i}`,
      payload: { text: `h${i}`, senderName: '群友A', receivedAt: base + i * 1000 }, at: base + i * 1000,
    });
    c.state.updateInbox(r.id, { state: 'done', attempts: 0 });
  }
  // 一条未读（nextAt 在很远以后，不会先被 drain 处理）→ 应出现在【未读消息】里
  const unread = c.state.insertInbox({
    dedupeKey: 'prob-unread', key, messageId: 'prob-unread',
    payload: { text: '未读的一条', senderName: '群友B', receivedAt: base + 4000 }, at: base + 4000,
  });
  c.state.updateInbox(unread.id, { state: 'received', attempts: 0, nextAt: Date.now() + 3600000 });
  // 机器人自己说过的话（outbox，state=sent）→ 属于【最近消息】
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
  assert.ok(prompt.includes('【未读消息】'), 'probability wake is back to the original 未读消息 block');
  assert.ok(prompt.includes('未读的一条'), '未读消息 lists the unread message');
  assert.ok(prompt.includes('【最近消息】'), 'original wake context includes 最近消息 too');
  assert.ok(prompt.includes('- 我：我自己说过的'), '最近消息 includes self message');
  assert.ok(!prompt.includes('【这段群聊'), 'the deleted 这段群聊 window is gone');
  assert.ok(prompt.includes('触发的那条消息'), 'current message is still delivered');

  // 内联的未读（wakeMeta.inlinedIds）→ 投递后标 done；触发消息 awaiting_reply
  assert.equal(c.state.getInbox(unread.id).state, 'done', 'inlined unread is marked done after delivery');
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

console.log('qq probability prompt (reverted to 未读消息 block) test OK');
