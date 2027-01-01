import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { createQQSingService, createQQSingModule, SING_VOICES } from '../lib/modules/qq-sing/index.js';
import * as shim from '../lib/modules/qq-sing.js';
import { normalizeSingConfig } from '../lib/modules/qq-sing/config.js';
import { buildQQSingToolDefs } from '../lib/modules/qq-sing/tools.js';
import { mergeQQToolDefs } from '../lib/modules/qq-tools.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'surfcore-unified-sing-refactor-'));
try {
  // 旧 import 路径仍可用
  assert.equal(shim.createQQSingService, createQQSingService);
  assert.equal(shim.SING_VOICES, SING_VOICES);
  assert.equal(typeof shim.cleanSong, 'function');
  assert.equal(typeof shim.publicCoverStatus, 'function');

  // volumeDb 0.5 步进修复
  assert.equal(normalizeSingConfig({ volumeDb: 6.5 }).volumeDb, 6.5);
  assert.equal(normalizeSingConfig({ volumeDb: -12.5 }).volumeDb, -12);
  assert.equal(normalizeSingConfig({}).volumeDb, 0);

  // 独立模块元信息 + 无 QQ 时 init 不抛错
  const mod = createQQSingModule();
  assert.equal(mod.id, 'qq-sing');
  assert.equal(typeof mod.init, 'function');
  assert.ok(Array.isArray(mod.settings) && mod.settings.some((s) => String(s.key).includes('socialV2.sing')));
  await mod.init({}); // QQ 模块未初始化时静默跳过

  // tool brief 进入 qq_control 的合并描述（不再被 120 字截断）
  const defs = buildQQSingToolDefs({ sing: { submit() {}, status() {} }, coreRef: {} });
  assert.equal(defs.length, 2);
  assert.ok(defs[0].brief.includes('翻唱'));
  const merged = mergeQQToolDefs(defs).find((d) => d.name === 'qq_control');
  assert.ok(merged.description.includes('向当前 QQ 会话提交一首 AI 翻唱'));
  assert.ok(merged.parameters.properties.method.enum.includes('qq_sing'));
  assert.ok(merged.parameters.properties.method.enum.includes('qq_sing_status'));

  // delivery_uncertain 的 done job：tick 不再自动发送
  const root = path.join(tmp, 'data');
  const jobsDir = path.join(root, 'jobs');
  fs.mkdirSync(jobsDir, { recursive: true });
  const jobId = '1228-050000-abcdef';
  const cover = path.join(tmp, 'cover.wav');
  fs.writeFileSync(cover, 'x');
  fs.writeFileSync(path.join(jobsDir, jobId + '.json'), JSON.stringify({
    id: jobId, song: '测试歌', target: 'group:100000002', mode: 'full', status: 'done',
    cover, delivery_uncertain: true, no_send: true, created: Date.now() / 1000,
  }));
  const kv = new Map([['qq:sing:track', { [jobId]: { key: 'group:100000002', at: Date.now() } }]]);
  const fakeCore = {
    log: () => {},
    dataDir: tmp,
    config: { advanced: { socialV2: { sing: {
      enabled: true, root, jobsDir, python: process.execPath, script: path.join(tmp, 'no-script.py'),
      gpuMinFreeMib: 0, volumeDb: 12,
    } } } },
    state: {
      kvGet: (k, f = null) => (kv.has(k) ? kv.get(k) : f),
      kvSet: (k, v) => { kv.set(k, JSON.parse(JSON.stringify(v))); },
      getOutbox: () => null,
    },
  };
  let enqueued = 0;
  const svc = createQQSingService({
    coreRef: fakeCore,
    enqueueOutbox: () => { enqueued += 1; return { id: 1 }; },
    flushOutbox: async () => {},
  });
  await svc.tick();
  assert.equal(enqueued, 0, 'delivery_uncertain must not be auto-sent');
  assert.ok(!kv.get('qq:sing:track')[jobId].finishedAt, 'uncertain track must stay for manual review');

  // 并发锁按 target 隔离：A 会话提交中不挡 B 会话
  const fakeScript = path.join(tmp, 'slow-submit.mjs');
  fs.writeFileSync(fakeScript, "setTimeout(() => {}, 200);\n", 'utf8');
  const core2 = {
    log: () => {}, dataDir: tmp,
    config: { advanced: { socialV2: { sing: {
      enabled: true, root, jobsDir: path.join(root, 'jobs2'), python: process.execPath, script: fakeScript,
      gpuMinFreeMib: 0, maxPerHourPerSession: 5, maxPerDayPerSession: 12, maxPerHourGlobal: 100,
    } } } },
    state: { kvGet: () => ({}), kvSet: () => {}, getOutbox: () => null },
  };
  fs.mkdirSync(core2.config.advanced.socialV2.sing.jobsDir, { recursive: true });
  const svc2 = createQQSingService({ coreRef: core2, enqueueOutbox: () => null, flushOutbox: async () => {} });
  const [ra, rb] = await Promise.allSettled([
    svc2.submit({ song: '甲', target: 'group:111111' }),
    svc2.submit({ song: '乙', target: 'group:222222' }),
  ]);
  assert.equal(ra.status, 'rejected');
  assert.equal(rb.status, 'rejected');
  assert.ok(!String(ra.reason.message).includes('正在提交上一首点歌'));
  assert.ok(!String(rb.reason.message).includes('正在提交上一首点歌'));

  console.log('qq sing refactor OK');
} finally {
  try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); } catch {}
}
