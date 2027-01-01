import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { readBiliKv, writeBiliKv, deleteBiliKv, biliStateFile, biliStateSubdir } from '../lib/advanced/bili-state.js';
import { migrateBiliStorage } from '../lib/advanced/bili-storage-migrate.js';
import { cleanupLeftovers } from '../lib/advanced/storage-cleanup.js';

// B站存储整合 + 数据目录清扫（2026-12-31）

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'surfcore-bilistate-'));
try {
  // 1) bili-state 包装：kv fallback → 写新文件 + 镜像 → 新文件优先
  const dataDir = path.join(tmp, 'data');
  fs.mkdirSync(dataDir, { recursive: true });
  const kv = new Map();
  const core = { dataDir, state: { kvGet: (k, d) => (kv.has(k) ? kv.get(k) : d), kvSet: (k, v) => kv.set(k, v) } };
  kv.set('bili:listen:comment:lastRun', 111);
  assert.equal(readBiliKv(core, 'listen:comment:lastRun', 0), 111);
  assert.equal(readBiliKv(core, 'bili:listen:comment:lastRun', 0), 111);
  writeBiliKv(core, 'listen:comment:lastRun', 222);
  assert.ok(fs.existsSync(biliStateFile(dataDir)));
  assert.equal(kv.get('bili:listen:comment:lastRun'), 222, 'kv mirror updated');
  assert.equal(readBiliKv(core, 'listen:comment:lastRun', 0), 222);
  kv.set('bili:listen:comment:lastRun', 333);
  assert.equal(readBiliKv(core, 'listen:comment:lastRun', 0), 222, 'file must win over kv');
  deleteBiliKv(core, 'listen:comment:lastRun');
  assert.equal(JSON.parse(fs.readFileSync(biliStateFile(dataDir), 'utf8'))['listen:comment:lastRun'], undefined);

  // 2) 子目录 fallback：旧目录还在、新目录没有 → 旧；新目录存在 → 新
  fs.mkdirSync(path.join(dataDir, 'bili-dynamics'), { recursive: true });
  assert.equal(biliStateSubdir(dataDir, 'dynamics'), path.join(dataDir, 'bili-dynamics'));
  fs.mkdirSync(path.join(dataDir, 'bili', 'state', 'dynamics'), { recursive: true });
  assert.equal(biliStateSubdir(dataDir, 'dynamics'), path.join(dataDir, 'bili', 'state', 'dynamics'));

  // 3) B站迁移：kv → kv.json（旧日期键清掉）+ 目录搬家 + 旧凭据归档；幂等
  const d2 = path.join(tmp, 'mig');
  fs.mkdirSync(path.join(d2, 'bili-dynamics'), { recursive: true });
  fs.mkdirSync(path.join(d2, 'bili-share'), { recursive: true });
  fs.mkdirSync(path.join(d2, 'secrets'), { recursive: true });
  fs.writeFileSync(path.join(d2, 'bili-dynamics', 'bili-dynamics-state.json'), JSON.stringify({ last: 1 }));
  fs.writeFileSync(path.join(d2, 'bili-share', 'bili-share-state.json'), JSON.stringify({ lastSlot: '19:00' }));
  fs.writeFileSync(path.join(d2, 'secrets', 'bili-credentials.json'), JSON.stringify({ SESSDATA: 'old' }));
  const db = new DatabaseSync(path.join(d2, 'state.db'));
  db.exec('CREATE TABLE kv (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
  const ins = db.prepare('INSERT INTO kv (key, value) VALUES (?, ?)');
  ins.run('bili:schedule:2026-12-20:total', JSON.stringify(3));
  ins.run('bili:schedule:2026-12-30:total', JSON.stringify(2));
  ins.run('bili:dailyDynamic:plan:2026-12-20', JSON.stringify({ cycleKey: '2026-12-20' }));
  ins.run('bili:shareDynamic:plan:2026-12-30', JSON.stringify({ date: '2026-12-30' }));
  ins.run('bili:share:used', JSON.stringify([{ id: 'x', at: 1 }]));
  ins.run('bili:dailySessionId', JSON.stringify('session-bili-2026-12-31'));
  ins.run('qq:memory:group:1', JSON.stringify({ activeTopic: 'keep' }));
  db.close();
  const now = new Date('2026-12-31T12:00:00+08:00').getTime();
  const r1 = migrateBiliStorage(d2, { now, keepDays: 7 });
  assert.equal(r1.kvMigrated, 4, JSON.stringify(r1));
  assert.equal(r1.kvPruned, 2, JSON.stringify(r1));
  assert.equal(r1.dirsMoved.length, 2);
  assert.equal(r1.secretsArchived, true);
  const kvFile = JSON.parse(fs.readFileSync(path.join(d2, 'bili', 'state', 'kv.json'), 'utf8'));
  assert.equal(kvFile['share:used'][0].id, 'x');
  assert.equal(kvFile['dailySessionId'], 'session-bili-2026-12-31');
  assert.equal(kvFile['schedule:2026-12-30:total'], 2);
  assert.equal(kvFile['schedule:2026-12-20:total'], undefined);
  assert.equal(kvFile['dailyDynamic:plan:2026-12-20'], undefined);
  assert.ok(fs.existsSync(path.join(d2, 'bili', 'state', 'dynamics', 'bili-dynamics-state.json')));
  assert.ok(fs.existsSync(path.join(d2, 'bili', 'state', 'share', 'bili-share-state.json')));
  assert.ok(!fs.existsSync(path.join(d2, 'bili-dynamics')));
  assert.ok(!fs.existsSync(path.join(d2, 'bili-share')));
  assert.ok(!fs.existsSync(path.join(d2, 'secrets', 'bili-credentials.json')));
  assert.ok(fs.existsSync(path.join(r1.backupDir, 'kv-backup.json')));
  // 旧日期键已从 state.db 删除，新键仍在（镜像）
  const db2 = new DatabaseSync(path.join(d2, 'state.db'), { readOnly: true });
  assert.equal(db2.prepare('SELECT COUNT(*) as c FROM kv WHERE key = ?').get('bili:schedule:2026-12-20:total').c, 0);
  assert.equal(db2.prepare('SELECT COUNT(*) as c FROM kv WHERE key = ?').get('bili:share:used').c, 1);
  db2.close();
  const r2 = migrateBiliStorage(d2, { now, keepDays: 7 });
  assert.equal(r2.kvMigrated, 0);
  assert.equal(r2.kvPruned, 0);
  assert.equal(r2.dirsMoved.length, 0);
  assert.equal(r2.secretsArchived, false);

  // 4) 清扫：根 .bak / pet .bak / secrets 旧凭据 归档 + 语音缓存清理；幂等
  const d3 = path.join(tmp, 'clean');
  fs.mkdirSync(path.join(d3, 'pet', 'voice-cache'), { recursive: true });
  fs.mkdirSync(path.join(d3, 'voice', 'cache'), { recursive: true });
  fs.mkdirSync(path.join(d3, 'secrets'), { recursive: true });
  fs.writeFileSync(path.join(d3, 'config.json'), '{}');
  fs.writeFileSync(path.join(d3, 'config.json.bak-before-x'), '{}');
  fs.writeFileSync(path.join(d3, 'stickers.json.bak-1'), '{}');
  fs.writeFileSync(path.join(d3, 'pet', 'main-config.jsonc.bak-1'), '{}');
  fs.writeFileSync(path.join(d3, 'pet', 'main-config.jsonc'), '{}');
  fs.writeFileSync(path.join(d3, 'secrets', 'bili-credentials.json'), '{}');
  fs.writeFileSync(path.join(d3, 'voice', 'cache', 'a.wav'), Buffer.alloc(1000));
  fs.writeFileSync(path.join(d3, 'pet', 'voice-cache', 'b.mp3'), Buffer.alloc(2000));
  const c1 = cleanupLeftovers(d3);
  assert.deepEqual(c1.archived.sort(), ['config.json.bak-before-x', 'pet__main-config.jsonc.bak-1', 'secrets__bili-credentials.json', 'stickers.json.bak-1'].sort());
  assert.equal(c1.cleared.length, 2);
  assert.equal(c1.freedBytes, 3000);
  assert.ok(fs.existsSync(path.join(d3, 'backups', 'old-baks', 'config.json.bak-before-x')));
  assert.ok(fs.existsSync(path.join(d3, 'config.json')));
  assert.ok(!fs.existsSync(path.join(d3, 'config.json.bak-before-x')));
  assert.ok(!fs.existsSync(path.join(d3, 'secrets')));
  assert.equal(fs.readdirSync(path.join(d3, 'voice', 'cache')).length, 0);
  assert.equal(fs.readdirSync(path.join(d3, 'pet', 'voice-cache')).length, 0);
  const c2 = cleanupLeftovers(d3);
  assert.equal(c2.archived.length, 0);
  assert.equal(c2.cleared.length, 0);

  console.log('bili storage + cleanup test OK');
} finally {
  try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); } catch {}
}
