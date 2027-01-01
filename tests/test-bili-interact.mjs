import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createUnifiedCore } from '../lib/core.js';
import { normalizeConfig } from '../lib/config.js';
import { createBiliModule } from '../lib/modules/bili.js';
import { readBiliKv, writeBiliKv } from '../lib/advanced/bili-state.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'surfcore-unified-bili-interact-'));
try {
  const dataDir = path.join(tmp, 'data');
  fs.mkdirSync(dataDir, { recursive: true });
  fs.writeFileSync(path.join(dataDir, 'bili.config.json'), JSON.stringify({
    owner: { mid: '123' },
    interact: { enabled: true },
    limits: { replyDaily: 10 },
    dynamics: { enabled: true, windowStart: '18:00', windowEnd: '07:00', minPerDay: 1, maxPerDay: 3 },
    share: { enabled: true },
  }));
  fs.writeFileSync(path.join(dataDir, 'bili-memory.json'), JSON.stringify({ entries: [] }));

  const tools = new Map();
  const prompts = [];
  const archived = [];
  const sessionController = {
    inspect: async () => { throw new Error('not found'); },
    create: async () => ({}),
    prompt: async (p) => { prompts.push(p); return { accepted: true }; },
  };
  const fakeCtx = {
    tools: { get: (n) => tools.get(n), register: (t) => { tools.set(t.name, t); return () => tools.delete(t.name); } },
    workspaceController: { archiveSession: async ({ sessionId }) => { archived.push(sessionId); return {}; } },
    get: (n) => (n === 'sessionController' ? sessionController : undefined),
  };
  const core = createUnifiedCore({ ctx: fakeCtx, config: normalizeConfig({}), dataDir, modules: [createBiliModule()] });
  await core.start();
  // 工具注册已改为 core/started 后延迟分批注册（见 lib/advanced/deferred-tools.js）
  for (let i = 0; i < 200 && !tools.has('bili_act'); i += 1) await new Promise((r) => setTimeout(r, 20));

  // bili_comment 新参数
  const props = tools.get('bili_act').parameters.properties;
  for (const k of ['root', 'parent', 'ta', 'auto', 'oncePerPerson']) assert.ok(props[k], `bili_comment should have ${k}`);

  // 每日动态：手工放一个已到点的 plan
  const now = new Date(2026, 11, 28, 18, 30, 0);
  const nowMs = now.getTime();
  writeBiliKv(core, 'bili:dailyDynamic:plan:2026-12-28', { cycleKey: '2026-12-28', count: 2, times: [nowMs - 1000, nowMs + 3600000], sent: 0 });
  prompts.length = 0;
  await core.bili.interactTick(now);
  assert.ok(prompts.some((p) => String(p.content?.[0]?.text ?? '').includes('【每日动态】')), 'daily dynamic prompt sent');
  assert.equal(readBiliKv(core, 'bili:dailyDynamic:plan:2026-12-28').sent, 1);
  assert.equal(readBiliKv(core, 'bili:dailySessionId'), 'session-bili-2026-12-28');
  assert.deepEqual(archived, ['session-bili-2026-12-27'], 'first daily review bootstraps by archiving the previous day');
  prompts.length = 0;
  await core.bili.interactTick(now);
  assert.equal(prompts.length, 0, 'next daily dynamic not due yet');
  writeBiliKv(core, 'bili:dailyDynamic:plan:2026-12-28', { cycleKey: '2026-12-28', count: 2, times: [nowMs - 2000, nowMs - 1000], sent: 1 });
  await core.bili.interactTick(now);
  assert.ok(prompts.some((p) => String(p.content?.[0]?.text ?? '').includes('第 2/2 条')));

  // B站动态分享
  prompts.length = 0;
  writeBiliKv(core, 'bili:shareDynamic:plan:2026-12-28', { date: '2026-12-28', at: nowMs - 1000, sent: false });
  await core.bili.interactTick(now);
  assert.ok(prompts.some((p) => String(p.content?.[0]?.text ?? '').includes('【动态分享】')));
  assert.equal(readBiliKv(core, 'bili:shareDynamic:plan:2026-12-28').sent, true);
  assert.deepEqual(archived, ['session-bili-2026-12-27'], 'same-day prompts do not archive the current session');

  // 换到新的一天：新 session 开始时归档上一天的 session
  const nextDay = new Date(2026, 11, 29, 0, 30, 0);
  const nextMs = nextDay.getTime();
  writeBiliKv(core, 'bili:shareDynamic:plan:2026-12-29', { date: '2026-12-29', at: nextMs - 1000, sent: false });
  prompts.length = 0;
  await core.bili.interactTick(nextDay);
  assert.ok(prompts.some((p) => p.sessionId === 'session-bili-2026-12-29'), 'new day uses a new daily session');
  assert.deepEqual(archived, ['session-bili-2026-12-27', 'session-bili-2026-12-28'], 'previous day session is archived');
  assert.equal(readBiliKv(core, 'bili:dailySessionId'), 'session-bili-2026-12-29');

  // state=17 当天暂停：bili_comment 直接拒绝
  const d = new Date();
  writeBiliKv(core, 'bili:commentPauseDay', `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
  await assert.rejects(() => tools.get('bili_act').execute({ method: 'bili_comment', bvid: 'BV1xx411c7mD', message: 'hi' }, {}), /state=17/);

  await core.stop();
  console.log('bili interact test OK');
} finally {
  try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {}
}
