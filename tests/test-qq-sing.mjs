import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { createQQSingService, cleanSong, publicCoverStatus, isSafeJobId, normalizeBiliVideoUrl, pruneArtifactCache } from '../lib/modules/qq-sing.js';

// qq-ai-sing 的 SurfCore 适配：--no-send 提交 + SnowLuma record 通道发成品。
// 这里用假 job 文件 / 假脚本验证 提交 → 跟踪 → tick 发 record → sent 的接线。

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'surfcore-unified-sing-'));
try {
  assert.equal(cleanSong('  我怀念的  孙燕姿\u0000 '), '我怀念的 孙燕姿');
  assert.equal(isSafeJobId('1228-041234-abcdef'), true);
  assert.equal(isSafeJobId('../evil'), false);
  assert.equal(publicCoverStatus({ id: 'j1', status: 'running', stage: 'rvc' }).statusHuman, '正在进行高质量处理');
  assert.equal(publicCoverStatus({ id: 'j1', status: 'done', send_ok: true }).sent, true);
  assert.equal(publicCoverStatus({ id: 'j1', status: 'failed', failure_type: 'SourceError' }).error, '未取得通过校验的无损音源，已暂停；不会改用低音质来源。');
  const nr = publicCoverStatus({ id: 'j1', status: 'failed', failure_type: 'NeedsReview', candidates: [{ title: 'x', artists: [{ name: 'y' }] }] });
  assert.equal(nr.candidates, undefined, 'NeedsReview must not expose candidate-selection list');
  assert.ok(/B站/.test(nr.error) && !/让用户确认|请确认/.test(nr.error), 'NeedsReview should go straight to B站 fallback');
  assert.equal(publicCoverStatus({ id: 'j1', status: 'queued', source_kind: 'bilibili' }).sourceKind, 'bilibili');
  assert.equal(normalizeBiliVideoUrl('BV1sZywBxEHd'), 'https://www.bilibili.com/video/BV1sZywBxEHd/?p=1');
  assert.equal(normalizeBiliVideoUrl('av170001'), 'https://www.bilibili.com/video/av170001/?p=1');
  assert.equal(normalizeBiliVideoUrl('https://www.bilibili.com/video/BV1sZywBxEHd/?p=2&vd_source=x'), 'https://www.bilibili.com/video/BV1sZywBxEHd/?p=2');
  assert.equal(normalizeBiliVideoUrl('https://m.bilibili.com/video/BV1sZywBxEHd'), 'https://www.bilibili.com/video/BV1sZywBxEHd/?p=1');
  assert.equal(normalizeBiliVideoUrl('b23.tv/abcDEF12'), 'https://b23.tv/abcDEF12');
  assert.throws(() => normalizeBiliVideoUrl('https://example.com/video/BV1sZywBxEHd'), /video_url 必须是/);
  assert.throws(() => normalizeBiliVideoUrl('BV1sZywBxEHd?p=0'), /video_url 必须是|分P/);

  const root = path.join(tmp, 'data');
  const jobsDir = path.join(root, 'jobs');
  fs.mkdirSync(jobsDir, { recursive: true });
  const kv = new Map();
  const outbox = new Map();
  let nextOutbox = 1;
  const fakeCore = {
    log: () => {},
    config: {
      advanced: {
        socialV2: {
          sing: {
            enabled: true, root, jobsDir,
            python: process.execPath,          // 用 node 跑假脚本
            script: path.join(tmp, 'fake-cover-job.mjs'),
            maxPerHourPerSession: 5, maxPerDayPerSession: 12, maxPerHourGlobal: 6, maxQueuedTotal: 5, gpuMinFreeMib: 0,
            volumeDb: 12,
          },
        },
      },
    },
    state: {
      kvGet: (k, f = null) => (kv.has(k) ? kv.get(k) : f),
      kvSet: (k, v) => { kv.set(k, JSON.parse(JSON.stringify(v))); },
      getOutbox: (id) => outbox.get(id) ?? null,
    },
  };
  const enqueued = [];
  const ctx = {
    coreRef: fakeCore,
    enqueueOutbox: (key, text, opts = {}) => {
      const id = nextOutbox++;
      const row = { id, key, kind: opts.kind || 'text', state: 'queued', text, file: opts.file || '', error: null };
      outbox.set(id, row);
      enqueued.push({ key, text, ...opts });
      return { id };
    },
    flushOutbox: async () => { for (const row of outbox.values()) if (row.state === 'queued') row.state = 'sent'; },
  };

  // 假 cover_job.py：把参数写成 job json，并打印 ok:true 的 JSON。
  fs.writeFileSync(path.join(tmp, 'fake-cover-job.mjs'), [
    "import fs from 'node:fs'; import path from 'node:path';",
    "const a = process.argv.slice(2); const g = (n) => a[a.indexOf(n) + 1];",
    "const jobs = path.join(process.env.SING_DATA_ROOT, 'jobs');",
    "const jobId = process.env.QQ_SING_TEST_JOB_ID || '1228-040000-abcdef';",
    "const earlyFail = process.env.QQ_SING_TEST_EARLY_FAIL || '';",
    "const job = { id: jobId, song: g('--song'), target: g('--target'), mode: g('--mode'), no_send: a.includes('--no-send'), status: earlyFail ? 'failed' : 'queued', created: Date.now() / 1000 };",
    "if (earlyFail === 'NeedsReview') { job.failure_type = 'NeedsReview'; }",
    "if (a.includes('--video-url')) { job.video_url = g('--video-url'); job.source_kind = 'bilibili'; }",
    "fs.writeFileSync(path.join(jobs, job.id + '.json'), JSON.stringify(job));",
    "console.log(JSON.stringify({ ok: true, job: job.id, queue_position: 1 }));",
  ].join('\n'), 'utf8');

  // 假运输脚本：按测试环境变量返回录音/文件、单片/切片，验证 qq-sing 的 enqueue 映射。
  fs.mkdirSync(path.join(tmp, 'tools'), { recursive: true });
  fs.writeFileSync(path.join(tmp, 'tools', 'make_transport_parts.py'), [
    "const fs = require('node:fs'); const path = require('node:path');",
    "const a = process.argv.slice(2);",
    "const outdir = a[1];",
    "const delivery = process.env.QQ_SING_TEST_DELIVERY || 'record';",
    "fs.mkdirSync(outdir, { recursive: true });",
    "const files = []; const count = 1;",
    "for (let i = 1; i <= count; i += 1) { const p = path.join(outdir, `part_${String(i).padStart(2, '0')}_320kbps.mp3`); fs.writeFileSync(p, 'mp3'); files.push(p); }",
    "const bi = a.indexOf('--voice-boost-db'); const boost = bi >= 0 ? Number(a[bi + 1]) : 0;",
    "console.log(JSON.stringify({ ok: true, delivery, durationSeconds: Number(process.env.QQ_SING_TEST_DURATION || 90), parts: files, loudness: { targetLufs: delivery === 'file' ? -14 : -13, injectBoostDb: boost } }));",
  ].join('\n'), 'utf8');

  const svc = createQQSingService(ctx);
  assert.equal(svc.cfgOf().maxPerHourPerSession, 5);
  assert.equal(svc.cfgOf().maxPerDayPerSession, 12);

  // 提交后秒失败（网易云结果不唯一）：错误直接抛回模型让它当场换源，不发群通知。
  const singCfg = fakeCore.config.advanced.socialV2.sing;
  singCfg.earlyFailWaitMs = 1500;
  process.env.QQ_SING_TEST_JOB_ID = '1228-035959-early1';
  process.env.QQ_SING_TEST_EARLY_FAIL = 'NeedsReview';
  await assert.rejects(() => svc.submit({ song: '新贵妃醉酒', target: 'group:100000002' }), /B站搜索|结果不唯一/);
  const earlyTrack = kv.get('qq:sing:track')['1228-035959-early1'];
  assert.ok(earlyTrack?.finishedAt && earlyTrack.failed === true, 'early failure must mark track finished so tick does not notify again');
  delete process.env.QQ_SING_TEST_JOB_ID;
  delete process.env.QQ_SING_TEST_EARLY_FAIL;
  singCfg.earlyFailWaitMs = 0;
  await svc.tick();
  assert.equal(enqueued.length, 0, 'early failure surfaced to model must not send a group notice');

  const submitted = await svc.submit({ song: '我怀念的 孙燕姿', mode: 'full', target: 'group:100000002', videoUrl: 'BV1ZM411B7YM' });
  assert.equal(submitted.ok, true);
  assert.equal(submitted.job, '1228-040000-abcdef');
  assert.equal(submitted.status, 'queued');
  assert.equal(submitted.sourceKind, 'bilibili');
  assert.equal(submitted.videoUrl, 'https://www.bilibili.com/video/BV1ZM411B7YM/?p=1');
  const firstJob = JSON.parse(fs.readFileSync(path.join(jobsDir, '1228-040000-abcdef.json'), 'utf8'));
  assert.equal(firstJob.source_kind, 'bilibili');
  assert.equal(firstJob.video_url, 'https://www.bilibili.com/video/BV1ZM411B7YM/?p=1');
  assert.equal(enqueued.length, 0, 'submitting must not send a record yet');
  await assert.rejects(() => svc.submit({ song: '晴天 周杰伦', target: 'group:100000002', videoUrl: 'https://example.com/x' }), /不排队|video_url/);

  // 已有歌在制作时不排队：连续/重复点歌都直接拒绝，由模型自然回复等这首唱完再来找
  const before = fs.readFileSync(path.join(jobsDir, '1228-040000-abcdef.json'), 'utf8');
  await assert.rejects(() => svc.submit({ song: '我怀念的 孙燕姿', mode: 'full', target: 'group:100000002' }), /不排队.*等我把这首唱完再来找我/);
  await assert.rejects(() => svc.submit({ song: '晴天 周杰伦', mode: 'full', target: 'group:100000002' }), /不排队.*等我把这首唱完再来找我/);
  assert.equal(fs.readFileSync(path.join(jobsDir, '1228-040000-abcdef.json'), 'utf8'), before, 'busy rejection must not touch the active job');

  // 别的会话查不到这个任务
  assert.throws(() => svc.status({ jobId: '1228-040000-abcdef', target: 'group:111111' }), /不是这个会话点的/);

  // job 完成 → tick → enqueue record 到原会话 → outbox sent → 再 tick 记 sentAt
  const jf = path.join(jobsDir, '1228-040000-abcdef.json');
  const job = JSON.parse(fs.readFileSync(jf, 'utf8'));
  const cover = path.join(tmp, 'cover.wav');
  fs.writeFileSync(cover, 'x');
  process.env.QQ_SING_TEST_DELIVERY = 'record';
  process.env.QQ_SING_TEST_DURATION = '90';
  job.status = 'done'; job.stage = 'quality_passed'; job.cover = cover; job.send_ok = false; job.no_send = true;
  fs.writeFileSync(jf, JSON.stringify(job));

  await svc.tick();
  assert.equal(enqueued.length, 1, 'tick should enqueue one record after job done');
  assert.equal(enqueued[0].kind, 'record');
  assert.match(enqueued[0].file, /part_01_320kbps\.mp3$/);
  assert.equal(enqueued[0].name, '');
  assert.equal(enqueued[0].key, 'group:100000002');

  const st = svc.status({ jobId: '1228-040000-abcdef', target: 'group:100000002' });
  assert.equal(st.sent, true, 'status should report sent after outbox sent');

  await svc.tick(); // no duplicate
  assert.equal(enqueued.length, 1, 'tick must not enqueue twice for the same job');

  // >=120s 的 auto/file job → enqueue QQ 文件，带歌名 .mp3
  const jidFile = '1228-040001-fileaa';
  const cover2 = path.join(tmp, 'cover2.wav');
  fs.writeFileSync(cover2, 'x');
  fs.writeFileSync(path.join(jobsDir, jidFile + '.json'), JSON.stringify({ id: jidFile, song: '文件歌', target: 'group:100000002', mode: 'full', status: 'done', cover: cover2, no_send: true, created: Date.now() / 1000 }));
  kv.set('qq:sing:track', { ...kv.get('qq:sing:track'), [jidFile]: { key: 'group:100000002', at: Date.now() } });
  process.env.QQ_SING_TEST_DELIVERY = 'file';
  process.env.QQ_SING_TEST_DURATION = '180';
  await svc.tick();
  assert.equal(enqueued.length, 2);
  assert.equal(enqueued[1].kind, 'file');
  assert.equal(enqueued[1].name, '文件歌.mp3');
  assert.match(enqueued[1].file, /part_01_320kbps\.mp3$/);

  // 显式 record 且 >=120s → 单条语音，不再切片；注入阶段叠加配置的唱歌音量
  const jidLong = '1228-040002-singlerecord';
  const cover3 = path.join(tmp, 'cover3.wav');
  fs.writeFileSync(cover3, 'x');
  fs.writeFileSync(path.join(jobsDir, jidLong + '.json'), JSON.stringify({ id: jidLong, song: '长歌', target: 'group:100000002', mode: 'full', status: 'done', cover: cover3, no_send: true, created: Date.now() / 1000 }));
  kv.set('qq:sing:track', { ...kv.get('qq:sing:track'), [jidLong]: { key: 'group:100000002', at: Date.now() } });
  process.env.QQ_SING_TEST_DELIVERY = 'record';
  process.env.QQ_SING_TEST_DURATION = '130';
  await svc.tick();
  assert.equal(enqueued.length, 3, 'long explicit record must stay a single voice message');
  assert.equal(enqueued[2].kind, 'record');
  assert.match(enqueued[2].file, /part_01_320kbps\.mp3$/);
  assert.equal(enqueued[2].name, '');
  const trackAfterLong = kv.get('qq:sing:track')[jidLong];
  assert.equal(trackAfterLong.transport.parts, 1);
  assert.equal(trackAfterLong.transport.loudness.injectBoostDb, 12);

  // auto 模式即使 >=120s 也仍然是单条语音，不会被自动切成文件
  const jidAutoLong = '1228-040004-autolong';
  const cover4 = path.join(tmp, 'cover4.wav');
  fs.writeFileSync(cover4, 'x');
  fs.writeFileSync(path.join(jobsDir, jidAutoLong + '.json'), JSON.stringify({ id: jidAutoLong, song: '自动长歌', target: 'group:100000002', mode: 'full', status: 'done', cover: cover4, no_send: true, created: Date.now() / 1000 }));
  kv.set('qq:sing:track', { ...kv.get('qq:sing:track'), [jidAutoLong]: { key: 'group:100000002', at: Date.now() } });
  process.env.QQ_SING_TEST_DELIVERY = 'auto';
  process.env.QQ_SING_TEST_DURATION = '300';
  await svc.tick();
  assert.equal(enqueued.length, 4);
  assert.equal(enqueued[3].kind, 'record');
  assert.equal(kv.get('qq:sing:track')[jidAutoLong].transport.parts, 1);

  // failed job → tick sends a text notice, no record
  const jid2 = '1228-040003-bbbbbb';
  fs.writeFileSync(path.join(jobsDir, jid2 + '.json'), JSON.stringify({ id: jid2, song: '某某', target: 'group:100000002', mode: 'full', status: 'failed', failure_type: 'SourceError', no_send: true, created: Date.now() / 1000 }));
  kv.set('qq:sing:track', { ...kv.get('qq:sing:track'), [jid2]: { key: 'group:100000002', at: Date.now() } });
  await svc.tick();
  assert.equal(enqueued.length, 5);
  assert.equal(enqueued[4].kind, undefined, 'failed notice is text');
  assert.equal(enqueued[4].text, '《某某》没做成：没拿到合格的无损音源');

  // 失败通知必须是给人看的话，不能把模型口径的“请先尝试B站搜索…”外发。
  const jid3 = '1228-040004-needsrev';
  fs.writeFileSync(path.join(jobsDir, jid3 + '.json'), JSON.stringify({ id: jid3, song: '新贵妃醉酒', target: 'group:100000002', mode: 'full', status: 'failed', failure_type: 'NeedsReview', no_send: true, created: Date.now() / 1000 }));
  kv.set('qq:sing:track', { ...kv.get('qq:sing:track'), [jid3]: { key: 'group:100000002', at: Date.now() } });
  await svc.tick();
  assert.equal(enqueued.length, 6);
  assert.match(enqueued[5].text, /网易云没找到确定的原版/);
  assert.ok(!enqueued[5].text.includes('请先尝试B站搜索'), 'model-facing hint must not leak to QQ');

  // 清理策略：已发送的 done 任务 runs 24h 后可删、json/track 7 天后删；不确定任务保留。
  const DAY = 24 * 3600 * 1000;
  const now = Date.now();
  const runDir = path.join(root, 'runs', '1228-040000-abcdef');
  fs.mkdirSync(runDir, { recursive: true });
  fs.writeFileSync(path.join(runDir, 'mix.wav'), Buffer.alloc(128));
  const uncertainId = '1228-040002-cccccc';
  fs.writeFileSync(path.join(jobsDir, uncertainId + '.json'), JSON.stringify({ id: uncertainId, song: '不确定', target: 'group:100000002', mode: 'full', status: 'failed', delivery_uncertain: true, finished: (now - 30 * DAY) / 1000, no_send: true }));
  const uncertainRun = path.join(root, 'runs', uncertainId);
  fs.mkdirSync(uncertainRun, { recursive: true });
  fs.writeFileSync(path.join(uncertainRun, 'x.bin'), 'x');
  const previewRun = path.join(root, 'runs', 'sing-preview-klee-1');
  fs.mkdirSync(previewRun, { recursive: true });
  fs.writeFileSync(path.join(previewRun, 'x.bin'), 'x');
  fs.utimesSync(previewRun, new Date(now - 30 * DAY), new Date(now - 30 * DAY));

  // 25h 后：只删 runs（已发送的 job + 过期 preview runs），json/track 仍在
  const c1 = svc.cleanup(now + 25 * 3600 * 1000);
  assert.ok(c1.removedRuns.includes('1228-040000-abcdef'), 'sent done run should be pruned after 24h');
  assert.ok(c1.removedRuns.includes('sing-preview-klee-1'), 'stale preview run should be pruned');
  assert.ok(!c1.removedRuns.includes(uncertainId), 'delivery_uncertain run must be kept');
  assert.equal(fs.existsSync(runDir), false);
  assert.equal(fs.existsSync(uncertainRun), true);
  assert.equal(fs.existsSync(path.join(jobsDir, '1228-040000-abcdef.json')), true, 'job json kept until 7d');
  assert.equal(c1.removedJobs.length, 0);
  assert.ok(kv.get('qq:sing:track')['1228-040000-abcdef'], 'track kept until 7d');

  // 8 天后：删过期 job json（不含不确定任务）和 track 记录
  const c2 = svc.cleanup(now + 8 * DAY);
  assert.ok(c2.removedJobs.includes('1228-040000-abcdef'));
  assert.ok(c2.removedJobs.includes('1228-040003-bbbbbb'));
  assert.ok(!c2.removedJobs.includes(uncertainId), 'uncertain job json must be kept');
  assert.equal(fs.existsSync(path.join(jobsDir, uncertainId + '.json')), true);
  assert.equal(fs.existsSync(path.join(jobsDir, '1228-040000-abcdef.json')), false);
  assert.ok(c2.removedTrack >= 2);
  assert.equal(kv.get('qq:sing:track')['1228-040000-abcdef'], undefined);
  assert.equal(kv.get('qq:sing:track')['1228-040001-bbbbbb'], undefined);

  // artifact_cache LRU
  const cacheDir = path.join(tmp, 'cache');
  const mk = (name, size, ageDays) => {
    const d = path.join(cacheDir, name);
    fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, 'f.bin'), Buffer.alloc(size));
    const t = new Date(now - ageDays * DAY);
    fs.utimesSync(d, t, t);
  };
  mk('old', 100, 30);
  mk('mid', 100, 20);
  mk('new', 50, 1);
  const pr = pruneArtifactCache(cacheDir, 120);
  assert.equal(pr.removed, 2);
  assert.equal(pr.freedBytes, 200);
  assert.equal(fs.existsSync(path.join(cacheDir, 'old')), false);
  assert.equal(fs.existsSync(path.join(cacheDir, 'mid')), false);
  assert.equal(fs.existsSync(path.join(cacheDir, 'new')), true);

  console.log('qq sing service OK');
} finally {
  try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); } catch {}
}
