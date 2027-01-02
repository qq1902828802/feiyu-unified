import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { createStateStore } from '../lib/state.js';
import { normalizeConfig } from '../lib/config.js';
import { boredomLastActivity, boredomReady, boredomConfig } from '../lib/modules/qq-boredom.js';

// 静默 / 保守回复模式不参与无聊机制：它们的消息、出站、会话更新不计入 15 分钟空闲判断。
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'surfcore-unified-boredom-scope-'));
try {
  const state = createStateStore(path.join(tmp, 'state.db'));
  const config = normalizeConfig({
    qq: { ownerQQ: '10001' },
    advanced: {
      socialV2: { conversation: { mode: 'free', perGroup: { 20002: 'conservative', 20003: 'silent' } } },
      boredom: { enabled: true, idleThresholdMs: 900000, dailyMax: 14, probability: 1, weights: { proactive: 100, purpose: 0, doubao: 0 }, quietStart: '00:00', quietEnd: '00:01' },
    },
  });
  const coreRef = { config, state, budget: { usage: () => ({ cost: 0 }) } };
  const now = Date.now();
  const old = now - 3600000;
  const cfg = boredomConfig(coreRef);

  // 1) free 群的近期活动照常算活动 → 空闲不足，不无聊
  state.insertInbox({ dedupeKey: 'free-recent', key: 'group:20001', payload: { text: 'free 群刚聊' }, at: now - 1000 });
  assert.equal(boredomLastActivity(coreRef, {}), now - 1000);
  let ready = boredomReady({ coreRef, state: {}, cfg, nowMs: now });
  assert.equal(ready.ok, false);
  assert.equal(ready.why, 'idle');

  // 2) 保守 / 静默群的近期消息、出站、会话更新都不计入空闲判断
  state.insertInbox({ dedupeKey: 'cons-recent', key: 'group:20002', payload: { text: '保守群刚聊' }, at: now - 500 });
  state.insertInbox({ dedupeKey: 'silent-recent', key: 'group:20003', payload: { text: '静默群刚聊' }, at: now - 400 });
  const consOut = state.enqueueOutbox({ idempotencyKey: 'cons-out', key: 'group:20002', kind: 'text', payload: { text: '保守群出站' }, at: now - 300 });
  state.updateOutbox(consOut.id, { state: 'sent', at: now - 300 });
  const silentOut = state.enqueueOutbox({ idempotencyKey: 'silent-out', key: 'group:20003', kind: 'text', payload: { text: '静默群出站' }, at: now - 200 });
  state.updateOutbox(silentOut.id, { state: 'sent', at: now - 200 });
  state.setConversation('group:20002', { sessionId: 's-cons', updatedAt: now - 100 });
  state.setConversation('group:20003', { sessionId: 's-silent', updatedAt: now - 50 });

  // 把 free 群的消息改成很久以前 → 只看 free 群的话已经空闲够久
  state.db.prepare('UPDATE messages SET created_at = ?, updated_at = ? WHERE dedupe_key = ?').run(old, old, 'free-recent');
  assert.equal(boredomLastActivity(coreRef, {}), old, 'conservative/silent activity must not refresh the idle clock');
  ready = boredomReady({ coreRef, state: {}, cfg, nowMs: now });
  assert.equal(ready.ok, true, 'boredom should be ready when only conservative/silent groups were recently active');

  // 3) 模式切回 free 后同一批活动重新计入
  config.advanced.socialV2.conversation.perGroup['20002'] = 'free';
  assert.equal(boredomLastActivity(coreRef, {}), now - 100, 'free-mode activity counts again after mode switch');
  ready = boredomReady({ coreRef, state: {}, cfg, nowMs: now });
  assert.equal(ready.ok, false);
  assert.equal(ready.why, 'idle');
  config.advanced.socialV2.conversation.perGroup['20002'] = 'conservative';

  // 4) qq:proactive:lastAt / qq:doubaoChat:lastAt 照常计入（不属于群回复模式）
  state.kvSet('qq:proactive:lastAt', now - 10);
  assert.equal(boredomLastActivity(coreRef, {}), now - 10);
  state.kvSet('qq:proactive:lastAt', 0);
  state.kvSet('qq:doubaoChat:lastAt', now - 20);
  assert.equal(boredomLastActivity(coreRef, {}), now - 20);
  state.kvSet('qq:doubaoChat:lastAt', 0);
  assert.equal(boredomLastActivity(coreRef, {}), old);

  // 5) state.lastAt 也照常计入
  assert.equal(boredomLastActivity(coreRef, { lastAt: now - 5 }), now - 5);

  state.close();
  console.log('qq boredom scope test OK');
} finally {
  try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); } catch {}
}
