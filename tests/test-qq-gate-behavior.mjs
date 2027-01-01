import assert from 'node:assert/strict';
import { createQQTools } from '../lib/modules/qq-tools.js';
import { evaluateWakeGate } from '../lib/advanced/reply-modes/index.js';
import { normalizeConfig } from '../lib/config.js';

// 1) qq_mark_read 静默收尾：不再继续生成“（不插话）”，并且仍标记 markedRead。
{
  const registered = new Map();
  const core = {
    ctx: { tools: { register(def) { registered.set(def.name, def); return () => {}; } } },
    state: {
      getInbox: () => ({ state: 'received', attempts: 0 }),
      updateInbox: () => {},
    },
  };
  const entry = { key: 'group:1', inboxId: 7, markedRead: false };
  const ctx = {
    coreRef: core,
    pending: new Map([['s1', entry]]),
    status: {}, allowed: () => true, enqueueOutbox: () => null, flushOutbox: async () => {},
    drainInbox: async () => {}, sendFromSession: () => {}, sendVoiceFromSession: () => {},
    downloadRefImagesFromMessage: async () => {}, sendImagesFromSession: async () => {},
    contextForSession: () => null, contextLimits: () => ({}), inboxView: () => null,
    getLightMemory: () => null, setLightMemory: () => {},
  };
  createQQTools(ctx).registerNativeTools(core, null);
  let concluded = 0;
  const out = await registered.get('qq_mark_read').execute({}, { agent: { id: 's1' }, concludeTurn() { concluded += 1; } });
  assert.equal(out, '已确认已读');
  assert.equal(entry.markedRead, true, 'entry must still be marked read for turn counting');
  assert.equal(concluded, 1, 'qq_mark_read must conclude the turn to skip the wasted follow-up step');
}

// 2) 保守回复模式闸门：规则唤醒（@ / 主人 / 概率），关键词、提问、triggers 不再唤醒。
{
  const makeCore = (over = {}) => ({
    config: normalizeConfig({ qq: { ownerQQ: '10001' }, advanced: { socialV2: { conservative: { probability: 0, fishGuard: { enabled: false }, tokenGuardEnabled: false, ...over } } } }),
    state: { kvGet: () => null, kvSet: () => {}, listInboxByKey: () => [] },
  });
  const diving = evaluateWakeGate(makeCore(), 'group:20001', {}, { text: '普通群聊消息' });
  assert.equal(diving.wake, false);
  assert.equal(diving.reason, 'diving');
  assert.equal(diving.retryable, false, 'untriggered diving messages must not be retried every 15s');

  const atSelf = evaluateWakeGate(makeCore(), 'group:20001', {}, { text: '@机器人', atSelf: true });
  assert.equal(atSelf.wake, true);

  const owner = evaluateWakeGate(makeCore(), 'group:20001', {}, { text: '普通消息', raw: { user_id: '10001' } });
  assert.equal(owner.wake, true, 'owner speaks wakes conservative mode');
  assert.equal(owner.reason, 'owner');
  const ownerOff = evaluateWakeGate(makeCore({ ownerWake: false }), 'group:20001', {}, { text: '普通消息', raw: { user_id: '10001' } });
  assert.equal(ownerOff.wake, false, 'ownerWake=false turns off the owner trigger');

  // 关键词 / 提问不再唤醒保守模式
  assert.equal(evaluateWakeGate(makeCore(), 'group:20001', {}, { text: '白米在吗？' }).wake, false);

  const p1 = evaluateWakeGate(makeCore({ probability: 0.5 }), 'group:20001', { id: 77 }, { text: '概率测试消息', raw: { user_id: '20003' } });
  const p2 = evaluateWakeGate(makeCore({ probability: 0.5 }), 'group:20001', { id: 77 }, { text: '概率测试消息', raw: { user_id: '20003' } });
  assert.equal(p1.wake, p2.wake, 'probability decision must be stable across retries of the same message');

  // 自由回复模式：普通群消息 → 判断轮
  const freeCore = { config: normalizeConfig({ qq: { ownerQQ: '10001' }, advanced: { socialV2: { conversation: { mode: 'free' }, free: { fishGuard: { enabled: false } } } } }), state: { kvGet: () => null, kvSet: () => {}, listInboxByKey: () => [] } };
  const judge = evaluateWakeGate(freeCore, 'group:20001', {}, { text: '普通聊天' });
  assert.equal(judge.wake, true);
  assert.equal(judge.reason, 'judge');
}

console.log('qq gate & mark_read behavior OK');
