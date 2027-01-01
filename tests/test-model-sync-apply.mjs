import assert from 'node:assert/strict';
import { applyModelSync, MODEL_SYNC_TARGETS, currentModelByTarget } from '../lib/model-sync.js';

const allTargets = Object.fromEntries(MODEL_SYNC_TARGETS.map((t) => [t.id, true]));
const calls = [];
const core = {
  config: { modelSync: { provider: 'magpie', model: 'group/never-stuck', mode: 'all', targets: allTargets } },
  state: {
    listConversations: () => [{ key: 'private:1', sessionId: 's-private' }, { key: 'group:2', sessionId: 's-group' }],
    kvGet: (k) => (k === 'pet:chat:state' ? { sessionId: 's-pet' } : (k === 'diary:session:state' ? { sessionId: 'session-diary-1' } : null)),
  },
  ctx: {
    get: (name) => (name === 'sessionController' ? {
      selectModel: async (r) => { calls.push(r); },
      list: async () => ({ items: [{ sessionId: 'session-diary-1' }] }),
    } : undefined),
  },
};

// 全部同步：一次调用里立即把统一模型写入所有目标会话（热加载）
const res = await applyModelSync(core, { provider: 'magpie', model: 'group/never-stuck', targets: allTargets });
assert.ok(calls.some((c) => c.sessionId === 's-private'));
assert.ok(calls.some((c) => c.sessionId === 's-group'));
assert.ok(calls.some((c) => c.sessionId === 's-pet'));
assert.ok(calls.some((c) => c.sessionId === 'session-diary-1'));
assert.ok(calls.every((c) => c.provider === 'magpie' && c.model === 'group/never-stuck'));
assert.equal(res.failed.length, 0);

// 部分同步：只写入勾选的 diary 目标
calls.length = 0;
const partial = { diary: true };
await applyModelSync(core, { provider: 'doubao', model: '9', targets: partial });
assert.equal(calls.length, 1);
assert.equal(calls[0].sessionId, 'session-diary-1');
assert.equal(calls[0].provider, 'doubao');

// 单个会话 selectModel 失败不影响其他会话
calls.length = 0;
const core2 = {
  ...core,
  ctx: { get: () => ({ selectModel: async (r) => { calls.push(r); if (r.sessionId === 's-private') throw new Error('boom'); } }) },
};
const res2 = await applyModelSync(core2, { provider: 'magpie', model: 'x', targets: { 'qq-private': true, 'qq-group': true } });
assert.equal(res2.failed.length, 1);
assert.ok(res2.applied.some((a) => a.sessionId === 's-group'));

// 新增目标：豆包闲聊 + 记忆复核
calls.length = 0;
const core3 = {
  ...core,
  state: {
    listConversations: () => [],
    kvGet: (k) => (k === 'memory:reviewSessionId' ? 's-review' : null),
    getConversation: (k) => (k === 'doubao:chat' ? { sessionId: 's-doubao' } : null),
  },
  ctx: { get: () => ({ selectModel: async (r) => { calls.push(r); } }) },
};
const res3 = await applyModelSync(core3, { provider: 'p', model: 'm', targets: { 'doubao-chat': true, 'memory-review': true } });
assert.equal(res3.failed.length, 0);
assert.ok(calls.some((c) => c.sessionId === 's-doubao'));
assert.ok(calls.some((c) => c.sessionId === 's-review'));
const core4 = {
  ...core3,
  ctx: {
    get: () => ({
      projections: async ({ sessionId }) => ({
        kind: 'sequenced',
        values: { modelSelection: { lastUsed: { provider: 'old', model: 'old' }, next: { provider: 'p', model: sessionId === 's-doubao' ? 'dm' : 'rm' } } },
      }),
    }),
  },
};
const models = await currentModelByTarget(core4);
assert.match(models['doubao-chat'].text, /p\/dm/);
assert.match(models['memory-review'].text, /p\/rm/);

// 日记只认当前会话，旧日记会话不参与显示/同步
calls.length = 0;
const diaryCore = {
  ...core,
  state: {
    listConversations: () => [],
    kvGet: (k) => (k === 'diary:session:state' ? { sessionId: 'session-diary-current' } : null),
  },
  ctx: {
    get: () => ({
      selectModel: async (r) => { calls.push(r); },
      list: async () => ({ items: [{ sessionId: 'session-diary-current' }, { sessionId: 'session-diary-old' }] }),
      projections: async ({ sessionId }) => ({
        kind: 'sequenced',
        values: { modelSelection: { lastUsed: { provider: 'p', model: sessionId === 'session-diary-current' ? 'cur' : 'old' } } },
      }),
    }),
  },
};
await applyModelSync(diaryCore, { provider: 'p', model: 'm', targets: { diary: true } });
assert.equal(calls.length, 1);
assert.equal(calls[0].sessionId, 'session-diary-current');
const diaryModels = await currentModelByTarget(diaryCore);
assert.equal(diaryModels.diary.models.length, 1);
assert.match(diaryModels.diary.text, /p\/cur/);

console.log('model-sync apply test OK');
