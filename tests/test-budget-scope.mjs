import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { createUnifiedCore } from '../lib/core.js';
import { normalizeConfig } from '../lib/config.js';
import { evaluateWakeBudget } from '../lib/advanced/token-guard.js';
import { evaluateWakeGate } from '../lib/advanced/qq-gate.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'surfcore-unified-budget-'));
try {
  const listeners = [];
  const ctx = { on(name, fn) { if (name === 'session/event') { listeners.push(fn); return () => {}; } return () => {}; } };
  const core = createUnifiedCore({ ctx, config: normalizeConfig({ budget: { totalCny: null } }), dataDir: path.join(tmp, 'data'), modules: [] });
  await core.start();
  core.state.setConversation('private:1', { sessionId: 'session-qq-1', preset: '', data: {} });

  let seq = 0;
  const emit = (sessionId, usage) => {
    seq += 1;
    for (const fn of listeners) fn({ id: sessionId }, { type: 'assistant/message', seq, time: Date.now(), data: { turn: 1, step: 1, model: 'deepseek-flash', usage } });
  };
  emit('session-bili-2026-12-30', { inputTokens: 1000000 });
  assert.ok(core.budget.usage('bili').tokens >= 1000000, 'bili session usage must go to bili scope');
  assert.equal(core.budget.usage('qq').tokens, 0, 'bili usage must not be counted as qq');
  emit('session-qq-1', { inputTokens: 1000000 });
  assert.ok(core.budget.usage('qq').tokens >= 1000000, 'qq conversation usage must go to qq scope');
  emit('session-pet-abc', { inputTokens: 1000000 });
  assert.ok(core.budget.usage('other').tokens >= 1000000, 'pet/diary/review usage must go to other scope');
  const otherBefore = core.budget.usage('other').tokens;
  emit('session-not-managed', { inputTokens: 1000000 });
  assert.equal(core.budget.usage('other').tokens, otherBefore, 'unmanaged DSH sessions must not count toward plugin budget');

  core.config.budget.biliCny = 0.01;
  assert.equal(core.budget.status().blocked.bili, true, 'bili budget should block once exceeded');
  core.config.budget.biliCny = null;
  assert.equal(core.budget.status().blocked.bili, false);

  // events 表可裁剪
  core.state.appendEvent('test/old', {}, 1000);
  core.state.appendEvent('test/new', {}, Date.now());
  core.state.pruneEvents(Date.now() - 60000);
  const oldCount = core.state.db.prepare("SELECT COUNT(*) AS n FROM events WHERE type = 'test/old'").get().n;
  assert.equal(oldCount, 0, 'pruneEvents should delete old rows');

  // 私聊不再绕过每日唤醒配额；maxDailyCostCNY 通过 cost 生效
  const now = Date.now();
  const wakeTimes = Array.from({ length: 30 }, (_, i) => now - 1000 - i * 1000);
  const privateBudget = evaluateWakeBudget({
    key: 'private:1', wakeTimes, budgetTimes: wakeTimes, reason: 'private', now, direct: true,
    guard: { privateMaxWakesPerDay: 10, directBypassDay: true },
  });
  assert.equal(privateBudget.blocked, true, 'private chat must respect privateMaxWakesPerDay');
  assert.equal(privateBudget.reason, 'day');
  const costBudget = evaluateWakeBudget({ key: 'group:1', wakeTimes: [], budgetTimes: [], reason: 'question', now, guard: { maxDailyCostCNY: 8 }, cost: 9 });
  assert.equal(costBudget.blocked, true);
  assert.equal(costBudget.reason, 'cost');

  // qq-gate 把当日 QQ 花费传给 tokenGuard
  const gateCore = {
    config: { qq: { ownerQQ: '1' }, advanced: { socialV2: { enabled: true, wake: { defaultMode: 'active' }, tokenGuard: { enabled: true, maxDailyCostCNY: 8, maxWakesPerDay: 100 } } } },
    state: { kvGet: () => ({ mode: 'active' }), listInboxByKey: () => [] },
    budget: { usage: () => ({ cost: 9, tokens: 0 }) },
  };
  const gate = evaluateWakeGate(gateCore, 'group:1', { id: 1 }, { text: 'hi', raw: { user_id: '2' } });
  assert.equal(gate.wake, false);
  assert.equal(gate.reason, 'tokenGuard:cost');

  // 每会话每日花费上限：私聊同样生效
  const perSessionCore = {
    ...gateCore,
    config: {
      ...gateCore.config,
      budget: { enabled: true },
      advanced: {
        socialV2: {
          ...gateCore.config.advanced.socialV2,
          tokenGuard: { enabled: true, maxDailyCostCNY: 0, maxWakesPerDay: 100, perGroupEnabled: true, perGroupDailyCostCNY: 1 },
        },
      },
    },
    state: {
      kvGet: (k) => (String(k).startsWith('qq:usage:') ? { cost: 5 } : { mode: 'active' }),
      listInboxByKey: () => [],
    },
  };
  const privateGate = evaluateWakeGate(perSessionCore, 'private:1', { id: 2 }, { text: 'hi', raw: { user_id: '1' } });
  assert.equal(privateGate.wake, false, 'private chat must respect per-session daily cost');
  assert.equal(privateGate.reason, 'tokenGuard:groupCost');

  // 花费统计与预算限制总开关：关闭后仍记账（QQ 每日 45 元花费上限要用），只是不拦截额度
  const qqBefore = core.budget.usage('qq');
  core.config.budget.enabled = false;
  core.budget.record('qq', { cost: 99, tokens: 999 });
  emit('session-qq-1', { inputTokens: 123456 });
  assert.ok(core.budget.usage('qq').cost >= qqBefore.cost + 99, 'disabled budget still records usage for cost tracking');
  assert.ok(core.budget.usage('qq').tokens >= qqBefore.tokens + 999);
  assert.equal(core.budget.status().enabled, false);
  assert.equal(core.budget.status().blocked.bili, false);
  core.config.budget.enabled = true;
  core.budget.record('qq', { cost: 1, tokens: 10 });
  assert.ok(core.budget.usage('qq').cost >= qqBefore.cost + 100, 'enabled budget records again');

  await core.stop();
  console.log('budget scope test OK');
} finally {
  try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); } catch {}
}
