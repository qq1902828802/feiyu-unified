import assert from 'node:assert/strict';
import { createSessionManager } from '../lib/session-manager.js';

// 自动 rollover（completeRollover）成功后必须归档旧 session（与手动换会话一致）。
const oldSession = 'session-old-0000';
let stored = { sessionId: oldSession, data: { pendingRollover: true, pendingHandoff: 'x' } };
const archived = [];
const core = {
  config: { qq: {}, advanced: { socialV2: {} } },
  dataDir: 'C:/tmp/surfcore-test',
  log: () => {},
  ctx: { workspaceController: { archiveSession: async ({ sessionId }) => { archived.push(String(sessionId)); return {}; } } },
  state: { setConversation: (_key, value) => { stored = value; return value; } },
};
const dsh = { ensureSession: async () => {} };
const sm = createSessionManager({ core, dsh, getPreset: () => 'surfcore-qq', recentMessages: () => [], getClosure: () => '', now: () => 123 });
const next = await sm.completeRollover('private:1', stored);
assert.notEqual(next.sessionId, oldSession, 'auto rollover should create a new session');
assert.deepEqual(archived, [oldSession], 'auto rollover should archive the old session');
assert.equal(next.archivedOld, true);
assert.equal(next.data.pendingRollover, false);

// 归档失败不能影响换会话本身
let stored2 = { sessionId: 'session-old-2', data: { pendingRollover: true, pendingHandoff: 'HANDOFF' } };
const core2 = { ...core, ctx: { workspaceController: { archiveSession: async () => { throw new Error('boom'); } } }, state: { setConversation: (_key, value) => { stored2 = value; return value; } } };
const sm2 = createSessionManager({ core: core2, dsh, getPreset: () => 'surfcore-qq', recentMessages: () => [], getClosure: () => '', now: () => 123 });
const next2 = await sm2.completeRollover('private:2', stored2);
assert.notEqual(next2.sessionId, 'session-old-2');
assert.equal(next2.archivedOld, false);
assert.equal(next2.data.pendingArchiveSessionId, 'session-old-2', 'failed archive should be remembered for retry');

// 换会话本身失败：清掉 pendingRollover 和交接块，避免交接被注入旧会话。
let stored3 = { sessionId: 'session-old-3', data: { pendingRollover: true, pendingHandoff: 'HANDOFF' } };
const core3 = {
  ...core,
  state: { getConversation: () => stored3, setConversation: (_key, value) => { stored3 = value; return value; } },
};
const sm3 = createSessionManager({ core: core3, dsh: { async ensureSession() { throw new Error('no session'); } }, getPreset: () => 'surfcore-qq', recentMessages: () => [], getClosure: () => '', now: () => 123 });
const next3 = await sm3.completeRollover('private:3', stored3);
assert.equal(next3.sessionId, 'session-old-3');
assert.equal(next3.data.pendingRollover, false);
assert.equal(next3.data.pendingHandoff, '', 'failed rollover must drop the handoff block');

// 并发调用只建一个新会话、只归档一次。
let stored4 = { sessionId: 'session-old-4', data: { pendingRollover: true, pendingHandoff: 'x' } };
let ensureCalls = 0;
let releaseEnsure;
const ensureGate = new Promise((resolve) => { releaseEnsure = resolve; });
const archived4 = [];
const core4 = {
  ...core,
  ctx: { workspaceController: { archiveSession: async ({ sessionId }) => { archived4.push(String(sessionId)); return {}; } } },
  state: {
    getConversation: () => stored4,
    setConversation: (_key, value) => { stored4 = value; return value; },
    listConversations: () => [{ key: 'private:4' }],
  },
};
const dsh4 = { async ensureSession() { ensureCalls += 1; await ensureGate; } };
const sm4 = createSessionManager({ core: core4, dsh: dsh4, getPreset: () => 'surfcore-qq', recentMessages: () => [], getClosure: () => '', now: () => 123 });
const p1 = sm4.completeRollover('private:4', stored4);
const p2 = sm4.completeRollover('private:4', stored4);
releaseEnsure();
const [r1, r2] = await Promise.all([p1, p2]);
assert.equal(ensureCalls, 1, 'concurrent rollover must create only one session');
assert.equal(r1.sessionId, r2.sessionId);
assert.deepEqual(archived4, ['session-old-4'], 'old session must be archived once');

// 归档失败后可通过 retryPendingArchives 补偿。
let stored5 = { sessionId: 'session-old-5', data: { pendingRollover: true } };
let archiveOk5 = false;
const archived5 = [];
const core5 = {
  ...core,
  ctx: { workspaceController: { archiveSession: async ({ sessionId }) => { if (!archiveOk5) throw new Error('busy'); archived5.push(String(sessionId)); return {}; } } },
  state: {
    getConversation: () => stored5,
    setConversation: (_key, value) => { stored5 = value; return value; },
    listConversations: () => [{ key: 'private:5' }],
  },
};
const sm5 = createSessionManager({ core: core5, dsh, getPreset: () => 'surfcore-qq', recentMessages: () => [], getClosure: () => '', now: () => 123 });
const next5 = await sm5.completeRollover('private:5', stored5);
assert.equal(next5.archivedOld, false);
archiveOk5 = true;
await sm5.retryPendingArchives();
assert.deepEqual(archived5, ['session-old-5'], 'retry should archive the pending old session');
assert.equal(stored5.data.pendingArchiveSessionId, '', 'pending archive marker should clear after success');

console.log('session-manager rollover archive test OK');
