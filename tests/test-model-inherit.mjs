import assert from 'node:assert/strict';
import { createDshAdapter } from '../lib/adapters/dsh.js';
import { createSessionManager } from '../lib/session-manager.js';

// Fake DSH service exposing model selection projection + selectModel.
function makeServices() {
  const selections = new Map(); // sessionId -> selection
  const calls = [];
  const service = {
    inspect: async (sessionId) => ({ id: sessionId }),
    create: async ({ sessionId }) => ({ sessionId }),
    get: undefined,
    projections: async ({ sessionId }) => ({ kind: 'sequenced', values: { modelSelection: selections.get(sessionId) ?? null } }),
    selectModel: async (request) => { calls.push(request); selections.set(request.sessionId, { ...request }); return { selected: request }; },
  };
  if (service?.create) service.inspect = service.inspect.bind(service);
  return { service, selections, calls };
}

{
  const { service, selections, calls } = makeServices();
  const ctx = { get: (name) => (name === 'sessionController' ? service : undefined) };
  const dsh = createDshAdapter(ctx);
  selections.set('session-old', { lastUsed: { provider: 'magpie', model: 'workbuddy-ai/deepseek-v4.1-flash', reasoningEffort: 'max' } });
  const read = await dsh.getSessionModel('session-old');
  assert.deepEqual(read, { provider: 'magpie', model: 'workbuddy-ai/deepseek-v4.1-flash', reasoningEffort: 'max' });

  let stored = { sessionId: 'session-old', data: { pendingRollover: true } };
  const core = {
    config: { qq: {}, advanced: { socialV2: {} } }, dataDir: 'C:/tmp/surfcore-test', log: () => {}, ctx: {},
    state: { setConversation: (_key, value) => { stored = value; return value; } },
  };
  const sm = createSessionManager({ core, dsh, getPreset: () => 'surfcore-qq', recentMessages: () => [], getClosure: () => '', now: () => 123 });
  const next = await sm.completeRollover('group:100000002', stored);
  assert.notEqual(next.sessionId, 'session-old');
  const copied = selections.get(next.sessionId);
  assert.deepEqual(copied, { sessionId: next.sessionId, provider: 'magpie', model: 'workbuddy-ai/deepseek-v4.1-flash', reasoningEffort: 'max' }, 'new session must inherit provider/model/reasoningEffort from old session');
  assert.equal(calls.length, 1, 'selectModel called once for the new session');

  // Old session has pending selection not yet consumed: pending wins as "next" selection.
  const { service: s2, selections: sel2 } = makeServices();
  sel2.set('session-p', { lastUsed: { provider: 'magpie', model: 'workbuddy-ai/hy4flash-free', reasoningEffort: 'high' }, pending: { provider: 'magpie', model: 'group/never-stuck', reasoningEffort: 'low' } });
  const dsh2 = createDshAdapter({ get: (n) => (n === 'sessionController' ? s2 : undefined) });
  assert.deepEqual(await dsh2.getSessionModel('session-p'), { provider: 'magpie', model: 'group/never-stuck', reasoningEffort: 'low' });
  // projections 视图形态：next 优先于 lastUsed
  sel2.set('session-next', { lastUsed: { provider: 'magpie', model: 'old', reasoningEffort: 'high' }, next: { provider: 'magpie', model: 'new', reasoningEffort: 'low' } });
  assert.deepEqual(await dsh2.getSessionModel('session-next'), { provider: 'magpie', model: 'new', reasoningEffort: 'low' });

  // No modelSelection / service errors: inherit is skipped, rollover still succeeds.
  let stored3 = { sessionId: 'session-none', data: { pendingRollover: true } };
  const dsh3 = { ensureSession: async () => {}, getSessionModel: async () => { throw new Error('projection down'); }, selectModel: async () => { throw new Error('should not be called'); } };
  const core3 = { ...core, state: { setConversation: (_k, v) => { stored3 = v; return v; } } };
  const sm3 = createSessionManager({ core: core3, dsh: dsh3, getPreset: () => 'surfcore-qq', recentMessages: () => [], getClosure: () => '', now: () => 123 });
  const next3 = await sm3.completeRollover('private:1', stored3);
  assert.notEqual(next3.sessionId, 'session-none');
}

console.log('model inheritance on rollover OK');
