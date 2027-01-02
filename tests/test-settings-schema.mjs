import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { normalizeConfig } from '../lib/config.js';
import { SETTINGS_TABS, SETTINGS_FIELDS, LEGACY_NOT_MIGRATED } from '../lib/settings-schema.js';
import { createApi } from '../lib/api.js';

function fakeRes() {
  return { statusCode: 200, headers: {}, body: '', setHeader(k, v) { this.headers[k] = v; }, end(v = '') { this.body += v; } };
}

async function request(api, method, url, body) {
  const req = body === undefined ? {} : Readable.from([JSON.stringify(body)]);
  Object.assign(req, {
    method,
    url,
    headers: { host: '127.0.0.1:49741', ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
    socket: { remoteAddress: '127.0.0.1' },
  });
  const res = fakeRes();
  await api.handle(req, res);
  return { status: res.statusCode, body: JSON.parse(res.body || '{}') };
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'surfcore-unified-settings-'));
try {
  assert.equal(SETTINGS_TABS.length, 14);
  assert.deepEqual(SETTINGS_TABS.map((t) => t.id), ['overview', 'model', 'characters', 'qq', 'voice', 'pet', 'bili', 'tokens', 'watch', 'memory', 'all-params', 'diag', 'diary', 'doubao']);
  assert.equal(SETTINGS_FIELDS.length, 400, 'settings schema should keep all currently-effective settings');
  assert.equal(new Set(SETTINGS_FIELDS.map((f) => f.path)).size, SETTINGS_FIELDS.length, 'settings paths must be unique');
  const doubaoField = SETTINGS_FIELDS.find((f) => f.path === 'advanced.doubaoChat.enabled');
  assert.ok(SETTINGS_FIELDS.some((f) => f.path === 'advanced.doubaoChat.memoryAsPrivate'), 'doubao memoryAsPrivate setting should exist');
  assert.ok(SETTINGS_FIELDS.some((f) => f.path === 'advanced.memoryCard.sharing.ownerPrivateReadsDoubao'), 'ownerPrivateReadsDoubao setting should exist');
  assert.ok(doubaoField && /QQ 聊天共用/.test(doubaoField.hint), '豆包闲聊 switch should explain shared QQ chat rules');
  for (const p of ['advanced.socialV2.context.rolloverContextRatio', 'advanced.socialV2.context.rolloverContextMaxTokens']) {
    assert.ok(SETTINGS_FIELDS.some((f) => f.path === p), `qq rollover standard setting should exist: ${p}`);
  }
  for (const p of ['advanced.socialV2.pendingTimeoutMs', 'advanced.socialV2.recoveryMaxAgeMs']) {
    assert.ok(SETTINGS_FIELDS.some((f) => f.path === p), `qq recovery setting should exist: ${p}`);
  }
  assert.equal(normalizeConfig({ qq: { sendDelayMs: 300 } }).qq.sendDelayMs, undefined, 'obsolete sendDelayMs should be dropped');
  const migrated = normalizeConfig({
    advanced: {
      socialV2: { proactive: { enabled: true, idleThresholdMs: 123456, probability: 0.4, checkIntervalMinMs: 1, checkIntervalMaxMs: 2 } },
      purpose: { enabled: true, dailyMax: 4, gapMinMs: 5, gapMaxMs: 6, initialDelayMinMs: 7, quietStart: '01:00', quietEnd: '08:00', ownerUin: '123' },
    },
  });
  assert.equal(migrated.advanced.boredom.enabled, true);
  assert.equal(migrated.advanced.boredom.idleThresholdMs, 123456);
  assert.equal(migrated.advanced.boredom.probability, 0.4);
  assert.equal(migrated.advanced.boredom.quietStart, '01:00');
  assert.equal(migrated.advanced.boredom.quietEnd, '08:00');
  assert.equal(migrated.advanced.socialV2.proactive.checkIntervalMinMs, undefined);
  assert.equal(migrated.advanced.socialV2.proactive.idleThresholdMs, undefined);
  assert.equal(migrated.advanced.socialV2.proactive.probability, undefined);
  assert.equal(migrated.advanced.purpose.dailyMax, undefined);
  assert.equal(migrated.advanced.purpose.ownerUin, undefined);
  assert.equal(migrated.advanced.purpose.enabled, true);
  assert.ok(SETTINGS_FIELDS.some((f) => f.path === 'qq.accessToken' && f.secret));
  assert.ok(SETTINGS_FIELDS.some((f) => f.path === 'biliConfig.night.windows' && f.type === 'json'));
  for (const p of ['biliConfig.dynamics.enabled', 'biliConfig.dynamics.windowStart', 'biliConfig.dynamics.windowEnd', 'biliConfig.dynamics.minPerDay', 'biliConfig.dynamics.maxPerDay', 'advanced.biliBridge.share.randomDaily']) {
    assert.ok(SETTINGS_FIELDS.some((f) => f.path === p), `bili interact setting should exist: ${p}`);
  }
  assert.equal(SETTINGS_FIELDS.some((f) => f.path.includes('dynamics.kinds')), false, 'old four-kind dynamics settings should be removed');
  assert.equal(SETTINGS_FIELDS.find((f) => f.path === 'biliConfig.interact.enabled').label, '允许 B站互动');
  for (const p of ['advanced.memoryCard.layers.coreImportance', 'advanced.memoryCard.layers.coreCooldownDays', 'advanced.memoryCard.layers.budgets.core', 'advanced.memoryCard.tierHighMin', 'advanced.memoryCard.tierMidMin', 'advanced.memoryCard.decayPenaltyRate', 'advanced.memoryCard.links.enabled', 'advanced.memoryCard.highlights.enabled', 'advanced.memoryCard.review.enabled', 'advanced.memoryCard.weight.maxAbs']) {
    assert.ok(SETTINGS_FIELDS.some((f) => f.path === p), `memory revamp setting should exist: ${p}`);
  }
  for (const p of ['memory.mode', 'advanced.memoryCard.sharing', 'advanced.memoryCard.includeQqInBili', 'advanced.memoryCard.injectMaxChars.bili', 'advanced.memoryCard.layers.enabled', 'advanced.memoryCard.layers.petBudget']) {
    assert.equal(SETTINGS_FIELDS.some((f) => f.path === p), false, `obsolete memory setting should be removed: ${p}`);
  }
  assert.ok(SETTINGS_FIELDS.some((f) => f.path === 'qq.workspacePath'));
  for (const invalid of ['qq.sendDelayMs']) {
    assert.ok(!SETTINGS_FIELDS.some((f) => f.path === invalid), `invalid setting should be removed: ${invalid}`);
  }
  for (const restored of ['biliConfig.diary.enabled', 'biliConfig.diary.push', 'biliConfig.notify.type', 'biliConfig.notify.url', 'biliConfig.notify.template', 'biliConfig.notify.cmd', 'biliConfig.notify.args', 'biliConfig.share.via']) {
    assert.ok(SETTINGS_FIELDS.some((f) => f.path === restored), `restored setting should exist: ${restored}`);
  }
  for (const restored of ['budget.biliCny', 'budget.otherCny', 'budget.totalTokens', 'budget.qqTokens', 'budget.biliTokens', 'budget.otherTokens']) {
    assert.ok(SETTINGS_FIELDS.some((f) => f.path === restored), `budget setting should exist: ${restored}`);
  }
  for (const restored of ['advanced.socialV2.conservative.ownerWake', 'advanced.socialV2.free.judgeWindowMs', 'advanced.socialV2.conservative.fishGuard.enabled', 'advanced.socialV2.history.enabled', 'advanced.purpose.enabled', 'advanced.vectorMemory.enabled', 'advanced.alignment.enabled', 'biliConfig.night.skipChance', 'biliConfig.limits.daily', 'biliConfig.preferences.like', 'advanced.biliBridge.share.enabled', 'advanced.updates.enabled']) {
    assert.ok(SETTINGS_FIELDS.some((f) => f.path === restored), `restored setting should exist: ${restored}`);
  }
  assert.ok(SETTINGS_FIELDS.some((f) => f.path === 'advanced.socialV2.conversation.perGroup'), 'per-group reply mode setting should exist');
  assert.ok(SETTINGS_FIELDS.some((f) => f.path === 'advanced.socialV2.free.keywords'), 'free mode keywords setting should exist');
  assert.ok(SETTINGS_FIELDS.some((f) => f.path === 'advanced.socialV2.conservative.keywords'), 'conservative mode keywords setting should exist');
  const convModeField = SETTINGS_FIELDS.find((f) => f.path === 'advanced.socialV2.conversation.mode');
  assert.ok(convModeField?.options?.some(([v]) => v === 'silent'), 'silent reply mode should be an option of conversation.mode');
  assert.ok(!SETTINGS_FIELDS.some((f) => f.path.startsWith('advanced.socialV2.wake.') && f.path !== 'advanced.socialV2.wake.backlogMaxSessions'), 'old shared wake fields should be gone');
  assert.ok(!SETTINGS_FIELDS.some((f) => f.path.startsWith('advanced.socialV2.tokenGuard.')), 'old shared tokenGuard fields should be gone');
  assert.ok(SETTINGS_TABS.find((t) => t.id === 'qq').advanced.length > 0, 'module tab should have advanced groups');
  assert.ok(LEGACY_NOT_MIGRATED.length >= 3);

  fs.writeFileSync(path.join(tmp, 'bili.config.json'), JSON.stringify({ night: { skipChance: 0.1, windows: [] } }));
  const core = {
    dataDir: tmp,
    config: normalizeConfig({ qq: { allowPrivate: ['1'], agentPreset: 'surfcore-qq' }, budget: { totalCny: 8 } }),
    ctx: { get: () => undefined },
    log: () => {},
    bili: {
      calls: 0,
      reloadConfig() { this.calls += 1; },
      config() { return JSON.parse(fs.readFileSync(path.join(tmp, 'bili.config.json'), 'utf8')); },
    },
  };
  const api = createApi(core);

  const schemaRes = await request(api, 'GET', '/dsh-surfcore-unified/api/settings/schema');
  assert.equal(schemaRes.status, 200);
  assert.equal(schemaRes.body.tabs.length, 14);

  const saveRes = await request(api, 'POST', '/dsh-surfcore-unified/api/settings', {
    qq: { agentPreset: 'test-preset' },
    budget: { totalCny: '' },
    biliConfig: { night: { windows: '[{"start":"00:00","end":"01:00","wakes":1}]' } },
  });
  assert.equal(saveRes.status, 200, JSON.stringify(saveRes.body));
  assert.equal(core.config.qq.agentPreset, 'test-preset');
  assert.equal(core.config.budget.totalCny, null);
  const bili = JSON.parse(fs.readFileSync(path.join(tmp, 'bili.config.json'), 'utf8'));
  assert.equal(bili.night.windows.length, 1);
  assert.ok(core.bili.calls >= 1, 'bili config should reload after save');
  const saved = JSON.parse(fs.readFileSync(path.join(tmp, 'config.json'), 'utf8'));
  assert.equal(saved.qq.agentPreset, 'test-preset');
  assert.equal(saved.biliConfig, undefined, 'biliConfig must not leak into config.json');

  const advRes = await request(api, 'POST', '/dsh-surfcore-unified/api/settings', {
    advanced: {
      socialV2: {
        conservative: { probability: '0.2', maxWakesPerDay: '123', ownerWake: false },
        free: { judgeMaxPerWindow: '7', keywords: ['白米', '鲸鱼'] },
        conversation: { mode: 'free', perGroup: { 123456789: 'conservative' } },
        pendingTimeoutMs: 1800000, recoveryMaxAgeMs: 43200000,
      },
      purpose: { enabled: true },
      boredom: { enabled: true, dailyMax: '8', idleThresholdMs: 600000 },
      vectorMemory: { enabled: true, topK: '6' },
      biliBridge: { share: { enabled: true, times: ['19:00'] } },
    },
    biliConfig: { night: { skipChance: '0.25', maxVideos: '4' }, limits: { daily: '40' }, preferences: { like: ['x', 'y'] } },
  });
  assert.equal(advRes.status, 200, JSON.stringify(advRes.body));
  assert.equal(core.config.advanced.socialV2.conservative.probability, 0.2);
  assert.equal(core.config.advanced.socialV2.conservative.maxWakesPerDay, 123);
  assert.equal(core.config.advanced.socialV2.conservative.ownerWake, false);
  assert.equal(core.config.advanced.socialV2.free.judgeMaxPerWindow, 7);
  assert.deepEqual(core.config.advanced.socialV2.free.keywords, ['白米', '鲸鱼']);
  assert.equal(core.config.advanced.socialV2.conversation.mode, 'free');
  assert.deepEqual(core.config.advanced.socialV2.conversation.perGroup, { 123456789: 'conservative' });
  assert.equal(core.config.advanced.socialV2.pendingTimeoutMs, 1800000);
  assert.equal(core.config.advanced.socialV2.recoveryMaxAgeMs, 43200000);
  assert.equal(core.config.advanced.purpose.dailyMax, undefined, 'removed purpose.dailyMax should be dropped');
  assert.equal(core.config.advanced.boredom.enabled, true);
  assert.equal(core.config.advanced.boredom.dailyMax, 8);
  assert.equal(core.config.advanced.boredom.idleThresholdMs, 600000);
  assert.equal(core.config.advanced.vectorMemory.topK, 6);
  assert.deepEqual(core.config.advanced.biliBridge.share.times, ['19:00']);
  assert.ok(advRes.body.reloadRequired, 'restart field purpose.enabled should require reload');
  const bili2 = JSON.parse(fs.readFileSync(path.join(tmp, 'bili.config.json'), 'utf8'));
  assert.equal(bili2.night.skipChance, 0.25);
  assert.equal(bili2.night.maxVideos, 4);
  assert.equal(bili2.limits.daily, 40);
  assert.deepEqual(bili2.preferences.like, ['x', 'y']);

  const badAdv = await request(api, 'POST', '/dsh-surfcore-unified/api/settings', { advanced: { socialV2: { conservative: { probability: 2 } } } });
  assert.equal(badAdv.status, 400);
  const badGroup = await request(api, 'POST', '/dsh-surfcore-unified/api/settings', { advanced: { socialV2: { conversation: { perGroup: { abc: 'free' } } } } });
  assert.equal(badGroup.status, 400, 'perGroup with a non-numeric group id must be rejected');
  const badGroupMode = await request(api, 'POST', '/dsh-surfcore-unified/api/settings', { advanced: { socialV2: { conversation: { perGroup: { 12345: 'weird' } } } } });
  assert.equal(badGroupMode.status, 400, 'perGroup with an unknown mode must be rejected');
  const silentGroup = await request(api, 'POST', '/dsh-surfcore-unified/api/settings', { advanced: { socialV2: { conversation: { perGroup: { 12345: 'silent' } } } } });
  assert.equal(silentGroup.status, 200, 'perGroup should accept silent mode');
  assert.equal(core.config.advanced.socialV2.conversation.perGroup['12345'], 'silent');

  // 连接配置变化时自动重连（即使有进行中的 QQ 轮次）；普通设置不重连。
  let loadedWs = core.config.qq.wsUrl;
  const reloaded = [];
  core.qq = { needsReconnect: () => core.config.qq.wsUrl !== loadedWs, status: () => ({ pending: 5, connected: true }) };
  core.reloadModule = async (id) => { loadedWs = core.config.qq.wsUrl; reloaded.push(id); return { id, state: 'ready' }; };
  const connRes = await request(api, 'POST', '/dsh-surfcore-unified/api/settings', { qq: { wsUrl: 'ws://127.0.0.1:3999' } });
  assert.equal(connRes.status, 200);
  assert.ok(connRes.body.reloadRequired, 'connection setting change should require reconnect');
  assert.equal(connRes.body.reconnectRequired, true);
  assert.equal(connRes.body.reconnected, true, 'QQ should auto reconnect when connection settings change');
  assert.deepEqual(reloaded, ['qq']);
  const connSame = await request(api, 'POST', '/dsh-surfcore-unified/api/settings', { qq: { wsUrl: 'ws://127.0.0.1:3999' } });
  assert.equal(connSame.body.reloadRequired, false, 'unchanged connection setting should not require reload');
  assert.equal(connSame.body.reconnectRequired, false);
  assert.equal(connSame.body.reconnected, false);
  const ordinary = await request(api, 'POST', '/dsh-surfcore-unified/api/settings', { qq: { ownerQQ: '123456' } });
  assert.equal(ordinary.body.reconnected, false, 'ordinary setting must not reconnect QQ');
  assert.deepEqual(reloaded, ['qq'], 'ordinary setting must not reload QQ');

  // 需要重载的普通设置：保存后自动重载对应模块
  core.qq.status = () => ({ pending: 0, connected: true });
  const restartRes = await request(api, 'POST', '/dsh-surfcore-unified/api/settings', { advanced: { purpose: { enabled: false } } });
  assert.equal(restartRes.status, 200);
  assert.ok(restartRes.body.reloaded.includes('qq'), 'restart setting should auto reload qq');
  assert.equal(restartRes.body.reloadRequired, false, 'auto reloaded setting should not require manual reload');
  assert.deepEqual(reloaded, ['qq', 'qq']);

  // 重连失败时不误报成功
  loadedWs = core.config.qq.wsUrl;
  core.qq = { needsReconnect: () => core.config.qq.wsUrl !== loadedWs, status: () => ({ pending: 0, connected: false }) };
  const failRes = await request(api, 'POST', '/dsh-surfcore-unified/api/settings', { qq: { wsUrl: 'ws://127.0.0.1:4000' } });
  assert.equal(failRes.status, 200);
  assert.equal(failRes.body.reconnectRequired, true);
  assert.equal(failRes.body.reconnected, false, 'failed reconnect must not report success');
  assert.ok(failRes.body.reloadRequired, 'failed reconnect should keep reloadRequired');

  // Host / Origin 边界：非本机 Host 或跨端口 Origin 的写请求必须被拒。
  const badHostReq = Readable.from([JSON.stringify({})]);
  Object.assign(badHostReq, { method: 'POST', url: '/dsh-surfcore-unified/api/settings', headers: { host: 'evil.example:49741', 'content-type': 'application/json' }, socket: { remoteAddress: '127.0.0.1' } });
  const badHostRes = fakeRes();
  await api.handle(badHostReq, badHostRes);
  assert.equal(badHostRes.statusCode, 403, 'foreign Host must be rejected');
  const badOriginReq = Readable.from([JSON.stringify({})]);
  Object.assign(badOriginReq, { method: 'POST', url: '/dsh-surfcore-unified/api/settings', headers: { host: '127.0.0.1:49741', origin: 'http://127.0.0.1:9999', 'content-type': 'application/json' }, socket: { remoteAddress: '127.0.0.1' } });
  const badOriginRes = fakeRes();
  await api.handle(badOriginReq, badOriginRes);
  assert.equal(badOriginRes.statusCode, 403, 'cross-port localhost Origin must be rejected');

  const bad = await request(api, 'POST', '/dsh-surfcore-unified/api/settings', { biliConfig: { night: { windows: 'not-json' } } });
  assert.equal(bad.status, 400);
  console.log('settings schema test OK');
} finally {
  try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); } catch {}
}
