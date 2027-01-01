import assert from 'node:assert/strict';
import { evaluateWakeGate, advState, markWake, recordClosure } from '../lib/advanced/reply-modes/index.js';
import { normalizeConfig } from '../lib/config.js';
import { normalizeQqFishGuard } from '../lib/advanced/fish-guard.js';
import { normalizeMemoryCardConfig } from '../lib/advanced/memory-card.js';
import { buildWakeContext, buildQQPrompt } from '../lib/modules/qq.js';
import { normalizeRolloverConfig, shouldRollSession, buildHandoffBlock } from '../lib/advanced/session-rollover.js';
import { peakOffloadActive, backgroundTasksAllowed } from '../lib/advanced/background-gate.js';

function makeCore(advanced = {}) {
  const kv = new Map();
  return {
    config: normalizeConfig({ qq: { ownerQQ: '10001' }, advanced }),
    state: {
      kvGet(k, d) { return kv.has(k) ? kv.get(k) : d; },
      kvSet(k, v) { kv.set(k, v); return v; },
      listInboxByKey() { return []; },
    },
  };
}

const core = makeCore({ socialV2: { conservative: { probability: 0, fishGuard: { enabled: false }, tokenGuardEnabled: false } } });
assert.equal(core.config.advanced.socialV2.conversation.mode, 'conservative', 'default reply mode is conservative');
const privateGate = evaluateWakeGate(core, 'private:10001', {}, { text: '你好' });
assert.equal(privateGate.wake, true);
assert.equal(privateGate.reason, 'private');

const groupQuiet = evaluateWakeGate(core, 'group:20001', {}, { text: '普通群聊消息' });
assert.equal(groupQuiet.wake, false);
assert.equal(groupQuiet.reason, 'diving');

const groupAt = evaluateWakeGate(core, 'group:20001', {}, { text: '@机器人 你好', atSelf: true });
assert.equal(groupAt.wake, true);
assert.equal(groupAt.reason, 'atMention');

const atOffCore = makeCore({ socialV2: { conservative: { probability: 0, fishGuard: { enabled: false }, tokenGuardEnabled: false, atMention: false } } });
const atOff = evaluateWakeGate(atOffCore, 'group:20001', {}, { text: '@机器人 你好', atSelf: true });
assert.equal(atOff.wake, false);

const rateCore = makeCore({ socialV2: { conservative: { probability: 0, fishGuard: { enabled: false }, tokenGuardEnabled: false, maxWakePerMinute: 1, maxWakePerHour: 0 } } });
markWake(rateCore, 'group:20001', 'atMention', 1500);
const rateBlocked = evaluateWakeGate(rateCore, 'group:20001', {}, { text: '白米', atSelf: true }, { now: 2000 });
assert.equal(rateBlocked.wake, false);
assert.equal(rateBlocked.reason, 'wakeRateMinute');

const groupKeyword = evaluateWakeGate(core, 'group:20001', {}, { text: '白米在吗' });
assert.equal(groupKeyword.wake, false, 'conservative mode no longer wakes on keywords / questions');

assert.equal(normalizeQqFishGuard({}).enabled, false, 'QQ fish guard defaults to off');
const defaultCore = makeCore();
assert.equal(defaultCore.config.advanced.socialV2.conservative.fishGuard.enabled, true, 'conservative fish guard is on by default');
assert.equal(defaultCore.config.advanced.socialV2.free.fishGuard.enabled, false, 'free fish guard is off by default');

markWake(core, 'private:10001', 'private', 1000);
assert.equal(advState(core, 'private:10001').wakeTimes.length, 1);
recordClosure(core, 'private:10001', { summary: '测试收尾', nextOpening: '下次继续', at: 1000 });
assert.equal(advState(core, 'private:10001').closure.summary, '测试收尾');

const closureCore = makeCore({ socialV2: { conservative: { probability: 0, fishGuard: { enabled: false }, tokenGuardEnabled: false, closureMaxSummaryChars: 20, closureMaxNextOpeningChars: 10 } } });
recordClosure(closureCore, 'private:10001', { summary: '1234567890123456789012345', nextOpening: '123456789012345', at: 1000 });
const closed = advState(closureCore, 'private:10001').closure;
assert.equal(closed.summary.length, 20);
assert.equal(closed.nextOpening.length, 10);

const mc = normalizeMemoryCardConfig({ enabled: true, warnChars: 1000 });
assert.equal(mc.enabled, true);

const wakeRows = [
  { id: 2, state: 'received', created_at: 2000, payload: JSON.stringify({ text: '最新未读', senderName: 'B' }) },
  { id: 1, state: 'received', created_at: 1000, payload: JSON.stringify({ text: '旧未读', senderName: 'A' }) },
];
const wakeCore = {
  config: { advanced: { socialV2: { context: { contextWindow: 14, inlineWakeMessages: true, wakeFoldOld: true, wakeMessageLimit: 1, wakeRecentLimit: 0, wakeMaxChars: 6000 } } } },
  state: { listInboxByKey() { return wakeRows; }, listOutbox() { return []; } },
};
const wakeBlock = buildWakeContext(wakeCore, 'group:1', { id: 3 });
assert.ok(wakeBlock.includes('最新未读'));
assert.ok(!wakeBlock.includes('旧未读'));
assert.ok(wakeBlock.includes('更早的未读已折叠'));
const inlineOff = buildWakeContext({ ...wakeCore, config: { advanced: { socialV2: { context: { ...wakeCore.config.advanced.socialV2.context, inlineWakeMessages: false } } } } }, 'group:1', { id: 3 });
assert.ok(inlineOff.includes('未内联正文'));
const mentionRows = [
  { id: 4, state: 'received', created_at: 3000, payload: JSON.stringify({ text: '@100000001 唱首歌', senderName: '群主', atSelf: true }) },
];
const mentionWake = buildWakeContext({ ...wakeCore, state: { listInboxByKey() { return mentionRows; }, listOutbox() { return []; } } }, 'group:1', { id: 9 });
assert.ok(mentionWake.includes('群主（@了你）：@100000001 唱首歌'));

const roCfg = normalizeRolloverConfig({ rolloverEnabled: true, rolloverContextTokens: 1000, rolloverTurns: 2, rolloverMinTurns: 2 });
assert.equal(shouldRollSession({ contextTokens: 999, turns: 1, config: roCfg }), false);
assert.equal(shouldRollSession({ contextTokens: 1000, turns: 2, config: roCfg }), true);
assert.equal(shouldRollSession({ contextTokens: 5000, turns: 2, config: { ...roCfg, enabled: false } }), false);
const handoff = buildHandoffBlock({ recent: [{ who: 'A', text: '刚才在聊什么' }], closure: '测试收尾', config: roCfg });
assert.ok(handoff.includes('会话交接'));

const peakCfg = { advanced: { socialV2: { cost: { peakOffload: true } } } };
const bjTime = (y, m, d, h) => Date.UTC(y, m - 1, d, h - 8, 0); // 北京时间 → UTC 毫秒
assert.equal(peakOffloadActive(peakCfg, bjTime(2026, 12, 28, 10)), true); // 周一 10:00 高峰
assert.equal(peakOffloadActive(peakCfg, bjTime(2026, 12, 28, 13)), false); // 午间空闲
assert.equal(peakOffloadActive(peakCfg, bjTime(2026, 12, 26, 10)), false); // 周六全天空闲
assert.equal(peakOffloadActive(peakCfg, bjTime(2026, 1, 1, 10)), false); // 法定节假日晚空闲
assert.equal(peakOffloadActive({ advanced: { socialV2: { cost: { peakOffload: false } } } }, bjTime(2026, 12, 28, 10)), false);
assert.equal(backgroundTasksAllowed(peakCfg, bjTime(2026, 12, 28, 15)), false);
assert.equal(backgroundTasksAllowed({ advanced: { socialV2: { engine: { mode: 'machine' }, cost: { peakOffload: false } } } }), false);

const promptCore = {
  config: { memory: { mode: 'narrative' }, advanced: { socialV2: { inject: { mode: 'incremental' } } } },
  memory: { getPersonaText: () => 'PERSONA_TEXT', getMemoryPrompt: () => 'MEMORY_TEXT', getAlignmentText: () => 'ALIGN_TEXT', getVectorRecall: () => '' },
  knowledge: { prefetch: () => [] },
};
const conservativePrompt = buildQQPrompt(promptCore, 'hello', { conversationKey: 'group:1' });
assert.ok(conservativePrompt.includes('【安静收尾】'));
assert.ok(!conservativePrompt.includes('【活跃期】'), 'conservative mode has no active-phase hint');
assert.ok(!conservativePrompt.includes('【潜水 / 唤醒建议】'), 'wake hint is gone');
assert.ok(!conservativePrompt.includes('qq_wait_for_messages'), 'wait tool is gone');
assert.ok(!conservativePrompt.includes('【等待方式】'));
assert.ok(conservativePrompt.includes('PERSONA_TEXT'));
const freePromptCore = { ...promptCore, config: { ...promptCore.config, advanced: { ...promptCore.config.advanced, socialV2: { ...promptCore.config.advanced.socialV2, conversation: { mode: 'free' } } } } };
const freePrompt = buildQQPrompt(freePromptCore, 'hello', { conversationKey: 'group:1', batch: true, mustReply: false });
assert.ok(freePrompt.includes('【群聊消息】'));
assert.ok(freePrompt.includes('qq_mark_read'));
assert.ok(!freePrompt.includes('【活跃期】'), 'free mode has no active-phase hint');
const freeMust = buildQQPrompt(freePromptCore, 'hello', { conversationKey: 'group:1', batch: true, mustReply: true });
assert.ok(freeMust.includes('请回复消息'));
const privateFree = buildQQPrompt(freePromptCore, 'hello', { conversationKey: 'private:1001' });
assert.ok(privateFree.includes('私聊每条消息都会叫醒你'));
assert.ok(!privateFree.includes('【群聊消息】'));
const incrementalPrompt = buildQQPrompt(promptCore, 'hello', { incremental: true });
assert.ok(incrementalPrompt.includes('【增量注入】'));
assert.ok(!incrementalPrompt.includes('PERSONA_TEXT'));
const mentionPrompt = buildQQPrompt(promptCore, '@100000001 唱一首大肥鱼的let me go', { selfIdentity: { userId: '100000001', nickname: '测试机器人' }, atSelf: true });
assert.ok(mentionPrompt.includes('你的 QQ 号是 100000001'));
assert.ok(mentionPrompt.includes('QQ 昵称「测试机器人」'));
assert.ok(mentionPrompt.includes('【QQ 消息｜@了你】'));
console.log('advanced gate/memory config test OK');
