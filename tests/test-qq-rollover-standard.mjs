import assert from 'node:assert/strict';
import { normalizeRolloverConfig, shouldRollSession, qqRolloverLimit, qqRolloverDecision, shouldRollQQSession, pickContextTokens } from '../lib/advanced/session-rollover.js';
import { createSessionManager } from '../lib/session-manager.js';

// QQ 会话交接标准（模型无关）：min(模型窗口 × 80%, 400000) + 40 轮兜底。
const cfg = normalizeRolloverConfig({
  rolloverEnabled: true,
  rolloverContextRatio: 0.8,
  rolloverContextMaxTokens: 400000,
  rolloverTurns: 40,
  rolloverMinTurns: 3,
});
assert.equal(cfg.contextRatio, 0.8);
assert.equal(cfg.contextMaxTokens, 400000);

// 窗口占比 + 绝对上限：窗口是 DSH 动态给的，不写死模型。
assert.equal(qqRolloverLimit(128000, cfg), 102400);
assert.equal(qqRolloverLimit(1000000, cfg), 400000);
assert.equal(qqRolloverLimit(0, cfg), 0);
assert.equal(qqRolloverLimit(undefined, cfg), 0);

// 没配新字段时也用默认 0.8 / 400000。
const defaults = normalizeRolloverConfig({ rolloverEnabled: true });
assert.equal(defaults.contextRatio, 0.8);
assert.equal(defaults.contextMaxTokens, 400000);
assert.equal(qqRolloverLimit(128000, defaults), 102400);

// 判定：到线才换，差 1 不换。
assert.equal(shouldRollQQSession({ contextTokens: 102399, contextWindow: 128000, turns: 3, config: cfg }), false);
assert.equal(shouldRollQQSession({ contextTokens: 102400, contextWindow: 128000, turns: 3, config: cfg }), true);
assert.equal(qqRolloverDecision({ contextTokens: 102400, contextWindow: 128000, turns: 3, config: cfg }).reason, 'tokens');
assert.equal(qqRolloverDecision({ contextTokens: 102400, contextWindow: 128000, turns: 3, config: cfg }).limit, 102400);

// 最少轮数（防刚换完又换）。
assert.equal(shouldRollQQSession({ contextTokens: 102400, contextWindow: 128000, turns: 2, config: cfg }), false);

// 窗口未知 → 不走 token 线，只走轮数。
assert.equal(shouldRollQQSession({ contextTokens: 900000, contextWindow: 0, turns: 3, config: cfg }), false);

// 轮数兜底。
assert.equal(shouldRollQQSession({ contextTokens: 0, contextWindow: 0, turns: 40, config: cfg }), true);
assert.equal(qqRolloverDecision({ contextTokens: 0, contextWindow: 0, turns: 40, config: cfg }).reason, 'turns');
assert.equal(shouldRollQQSession({ contextTokens: 0, contextWindow: 128000, turns: 39, config: cfg }), false);

// 关闭后怎么都不换。
assert.equal(shouldRollQQSession({ contextTokens: 999999, contextWindow: 128000, turns: 100, config: { ...cfg, enabled: false } }), false);

// 旧的 shouldRollSession 语义不变（diary/pet 走这条）。
const legacyCfg = normalizeRolloverConfig({ rolloverEnabled: true, rolloverContextTokens: 1000, rolloverTurns: 2, rolloverMinTurns: 2 });
assert.equal(shouldRollSession({ contextTokens: 1000, turns: 2, config: legacyCfg }), true);
assert.equal(shouldRollSession({ contextTokens: 999, turns: 1, config: legacyCfg }), false);
assert.equal(shouldRollSession({ contextTokens: 1000, turns: 2, config: cfg }), false, 'shouldRollSession should ignore QQ ratio fields');

// 取数：measure().totalTokens 优先；compaction 后旧的 pressureTokens 不能当当前上下文。
assert.deepEqual(
  pickContextTokens({ pressureTokens: 199099, contextWindow: 128000 }, { totalTokens: 34616, baseline: { kind: 'estimated' } }),
  { tokens: 34616, source: 'measured' },
  'measure().totalTokens wins over stale pressureTokens after compaction',
);
assert.deepEqual(pickContextTokens({ projectedTokens: 5000 }, null), { tokens: 5000, source: 'projected' });
assert.deepEqual(pickContextTokens({ pressureTokens: 199099, contextWindow: 128000 }, null), { tokens: 0, source: '' }, 'stale pressureTokens alone must not trigger rollover');

// 接线：session-manager.queueRollover 用新判定，并把窗口/来源写进会话数据。
function makeManager(stateRef) {
  const core = {
    config: {
      advanced: {
        socialV2: {
          context: {
            rolloverEnabled: true, rolloverContextRatio: 0.8, rolloverContextMaxTokens: 400000,
            rolloverTurns: 40, rolloverMinTurns: 3, rolloverSummary: true, rolloverKeepRecent: 4, rolloverSummaryMaxChars: 500,
          },
        },
      },
    },
    dataDir: 'C:/tmp/surfcore-test',
    log: () => {},
    ctx: {},
    state: {
      getConversation: () => stateRef.value,
      setConversation: (_key, value) => { stateRef.value = value; return value; },
    },
  };
  return createSessionManager({
    core,
    dsh: { ensureSession: async () => {} },
    getPreset: () => 'surfcore-qq',
    recentMessages: () => [{ who: 'A', text: '刚才在聊什么' }],
    getClosure: () => '',
    now: () => 123456,
  });
}

const stateRef = { value: { sessionId: 'session-a', data: { turnsSinceRoll: 2 } } };
const sm = makeManager(stateRef);
sm.queueRollover({ id: 'session-a' }, { key: 'group:1', contextTokens: 102399, contextWindow: 128000, contextSource: 'projected', contextAt: 111 }, 5);
assert.equal(stateRef.value.data.pendingRollover, undefined);
assert.equal(stateRef.value.data.contextWindow, 128000);
assert.equal(stateRef.value.data.contextSource, 'projected');
assert.equal(stateRef.value.data.turnsSinceRoll, 3);

sm.queueRollover({ id: 'session-a' }, { key: 'group:1', contextTokens: 102400, contextWindow: 128000, contextSource: 'projected', contextAt: 222 }, 6);
assert.equal(stateRef.value.data.pendingRollover, true);
assert.equal(stateRef.value.data.rolloverReason, 'tokens');
assert.equal(stateRef.value.data.rolloverLimit, 102400);
assert.equal(stateRef.value.data.rolloverContextWindow, 128000);
assert.ok(String(stateRef.value.data.pendingHandoff).includes('会话交接'));

// 轮数兜底走 session-manager 也成立（窗口未知时）。
const stateRef2 = { value: { sessionId: 'session-b', data: { turnsSinceRoll: 39 } } };
const sm2 = makeManager(stateRef2);
sm2.queueRollover({ id: 'session-b' }, { key: 'private:2', contextTokens: 0, contextWindow: 0, contextSource: '' }, 7);
assert.equal(stateRef2.value.data.pendingRollover, true);
assert.equal(stateRef2.value.data.rolloverReason, 'turns');

// completeRollover 后 contextTokens/来源/时间清零。
const archived = [];
const stateRef3 = { value: { sessionId: 'session-old', data: { pendingRollover: true, pendingHandoff: 'x', contextTokens: 102400, contextWindow: 128000, contextSource: 'projected', contextAt: 5, turnsSinceRoll: 5 } } };
const core3 = {
  config: { qq: {}, advanced: { socialV2: {} } }, dataDir: 'C:/tmp/surfcore-test', log: () => {},
  ctx: { workspaceController: { archiveSession: async ({ sessionId }) => { archived.push(sessionId); return {}; } } },
  state: { setConversation: (_k, v) => { stateRef3.value = v; return v; } },
};
const sm3 = createSessionManager({ core: core3, dsh: { ensureSession: async () => {} }, getPreset: () => 'surfcore-qq', recentMessages: () => [], getClosure: () => '', now: () => 123 });
const next = await sm3.completeRollover('group:1', stateRef3.value);
assert.notEqual(next.sessionId, 'session-old');
assert.equal(next.data.contextTokens, 0);
assert.equal(next.data.contextSource, '');
assert.equal(next.data.contextAt, 0);
assert.equal(next.data.turnsSinceRoll, 0);
assert.equal(next.data.contextWindow, 128000, 'window survives the rollover (next turn re-reads it)');
assert.deepEqual(archived, ['session-old']);

console.log('qq rollover standard test OK');
