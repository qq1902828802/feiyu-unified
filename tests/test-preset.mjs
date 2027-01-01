import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { apply } from '../qq-tool-restrict.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const patch = fs.readFileSync(path.join(root, 'cordis.patch.yml'), 'utf8');
assert.ok(patch.includes('id: surfcore-qq'), 'new preset id missing');
assert.ok(patch.includes('id: surfcore-diary'), 'diary preset id missing');
assert.ok(patch.includes('id: surfcore-pet'), 'pet preset id missing');
assert.ok(patch.includes('id: surfcore-bili'), 'bili preset id missing');
assert.ok(patch.includes('id: surfcore-bili-growth'), 'bili growth preset id missing');
assert.ok(patch.includes('bili_growth_note'), 'bili growth tool must be allowed in bili preset');
assert.ok(patch.includes('allowed: []'), 'diary preset must expose zero tools');
assert.ok(patch.includes('id: preset-surfcore-qq'), 'new preset loader row missing');
assert.ok(patch.includes("name: '@local/surfcore-unified/qq-tool-restrict'"), 'new tool restriction plugin missing');
assert.ok(!patch.includes('qq-chat-v2'), 'new preset must not reference old qq-chat-v2 id');

let restricted = null;
let guard = null;
let cleaned = false;
const fakeTools = {
  getAll: () => [{ name: 'qq_send_message' }, { name: 'qq_reply_and_finish' }, { name: 'ask_user_question' }, { name: 'mcp__web-search-safe__web_search' }, { name: 'pwsh' }],
  restrict: (filter) => { restricted = filter; return () => {}; },
  guard: (fn) => { guard = fn; return () => {}; },
};
const fakeCtx = { tools: fakeTools, effect: (fn) => { const cleanup = fn(); cleanup(); cleaned = true; } };
apply(fakeCtx);
assert.ok(restricted && restricted.allow.includes('qq_send_message'));
assert.ok(restricted && restricted.allow.includes('mcp__web-search-safe__web_search'));
assert.ok(!restricted.allow.includes('pwsh'));
assert.equal(guard({ name: 'qq_send_message' }), undefined);
assert.match(String(guard({ name: 'pwsh' })), /不在 SurfCore QQ 允许范围/);
assert.equal(cleaned, true);

let zeroDenied = null;
apply({
  tools: {
    getAll: () => [{ name: 'pwsh' }, { name: 'read' }],
    restrict: (filter) => { zeroDenied = filter; return () => {}; },
    guard: () => () => {},
  },
  effect: (fn) => fn()(),
}, { allowed: [] });
assert.deepEqual(zeroDenied.deny.sort(), ['pwsh', 'read']);
console.log('preset contract test OK');
