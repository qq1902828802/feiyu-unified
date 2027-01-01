import assert from 'node:assert/strict';
import { createQQTools } from '../lib/modules/qq-tools.js';
import { evaluateWakeGate } from '../lib/advanced/qq-gate.js';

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

// 2) 唤醒闸门分类：diving/spam 只决定一次；sleep/cooldown/rate 才可重试。
{
  const makeCore = (wake = {}, state = {}) => ({
    config: {
      qq: { ownerQQ: '10001' },
      advanced: { socialV2: { enabled: true, wake: { defaultMode: 'diving', recommendedQuestion: false, recommendedProbability: 0, ...wake }, tokenGuard: { enabled: false }, fishGuard: { enabled: false } } },
    },
    state: {
      kvGet: (key, fallback) => (key.startsWith('qq:adv:') ? state : fallback),
      kvSet: () => {}, listInboxByKey: () => [],
    },
  });
  const diving = evaluateWakeGate(makeCore(), 'group:20001', {}, { text: '普通群聊消息' });
  assert.equal(diving.wake, false);
  assert.equal(diving.reason, 'diving');
  assert.equal(diving.retryable, false, 'untriggered diving messages must not be retried every 15s');

  const sleeping = evaluateWakeGate(makeCore({ defaultMode: 'active' }, { mode: 'diving', sleepUntil: 9999999999999 }), 'group:20001', {}, { text: '叫醒前' }, { now: 1000 });
  assert.equal(sleeping.wake, false);
  assert.equal(sleeping.retryable, true, 'sleeping again until sleepUntil is still a timed retry');

  const atSelf = evaluateWakeGate(makeCore(), 'group:20001', {}, { text: '@机器人', atSelf: true });
  assert.equal(atSelf.wake, true);

  const speakerTrigger = evaluateWakeGate(makeCore({}, { mode: 'diving', triggers: { speakerIds: ['20002'] } }), 'group:20001', {}, { text: '普通消息', raw: { user_id: '20002' } });
  assert.equal(speakerTrigger.wake, true, 'triggers.speakerIds should wake the conversation');
  const keywordTrigger = evaluateWakeGate(makeCore({}, { mode: 'diving', triggers: { keywords: ['鲸鱼'] } }), 'group:20001', {}, { text: '今天看到鲸鱼了', raw: { user_id: '20003' } });
  assert.equal(keywordTrigger.wake, true, 'triggers.keywords should wake the conversation');

  const p1 = evaluateWakeGate(makeCore({ recommendedProbability: 0.5 }), 'group:20001', { id: 77 }, { text: '概率测试消息', raw: { user_id: '20003' } });
  const p2 = evaluateWakeGate(makeCore({ recommendedProbability: 0.5 }), 'group:20001', { id: 77 }, { text: '概率测试消息', raw: { user_id: '20003' } });
  assert.equal(p1.wake, p2.wake, 'probability decision must be stable across retries of the same message');
}

console.log('qq gate & mark_read behavior OK');
