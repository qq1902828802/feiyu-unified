import assert from 'node:assert/strict';
import { createDeferredToolRegistrar } from '../lib/advanced/deferred-tools.js';

const registered = [];
const tools = {
  register(def) {
    registered.push(def.name);
    return () => {};
  },
};

let ready = false;
const r = createDeferredToolRegistrar({
  core: { ctx: { tools } },
  build: (sink) => {
    for (let i = 0; i < 5; i += 1) sink.push({ name: `t${i}` });
  },
  onReady: () => { ready = true; },
  budgetMs: 0,
});

// 立即（同步）不注册：先收集，等 setTimeout 后再分批
assert.equal(registered.length, 0, 'must not register synchronously');
assert.equal(r.count, 5);

await new Promise((res) => setTimeout(res, 300));
assert.equal(registered.length, 5, 'all tools registered after ticks');
assert.equal(ready, true, 'onReady fired');

// dispose 后不再注册
const r2 = createDeferredToolRegistrar({
  core: { ctx: { tools } },
  build: (sink) => sink.push({ name: 'late' }),
  budgetMs: 0,
});
r2.dispose();
await new Promise((res) => setTimeout(res, 30));
assert.ok(!registered.includes('late'), 'disposed registrar must not register');

console.log('deferred-tools tests OK');
