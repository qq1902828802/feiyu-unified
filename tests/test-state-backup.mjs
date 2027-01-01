// P2-3 state.db 每日备份：VACUUM INTO、同日跳过、保留 N 天清理、缺失不报错；core 启动时调用。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { backupStateDb, stateBackupDir } from '../lib/advanced/state-backup.js';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'surfcore-unified-state-backup-'));
try {
  const dataDir = path.join(tmp, 'data');
  fs.mkdirSync(dataDir, { recursive: true });
  const db = new DatabaseSync(path.join(dataDir, 'state.db'));
  db.exec("CREATE TABLE kv (k TEXT PRIMARY KEY, v TEXT); INSERT INTO kv VALUES ('hello', 'world');");
  db.close();

  const now = new Date(2027, 0, 1, 12, 0, 0);
  const r1 = backupStateDb({ dataDir, keepDays: 7, now });
  assert.equal(r1.ok, true);
  assert.equal(r1.skipped, false);
  assert.equal(r1.file, path.join(stateBackupDir(dataDir), 'state-20270101.db'));
  assert.ok(fs.existsSync(r1.file), 'backup file should exist');
  const b = new DatabaseSync(r1.file);
  const row = b.prepare('SELECT v FROM kv WHERE k = ?').get('hello');
  b.close();
  assert.equal(row?.v, 'world', 'backup should contain the table data');

  const r2 = backupStateDb({ dataDir, keepDays: 7, now });
  assert.equal(r2.skipped, true, 'same day backup should be skipped');

  // 旧备份清理：保留最近 keepDays 天
  const dir = stateBackupDir(dataDir);
  fs.writeFileSync(path.join(dir, 'state-20261220.db'), 'old');
  fs.writeFileSync(path.join(dir, 'state-20261226.db'), 'old');
  const r3 = backupStateDb({ dataDir, keepDays: 7, now: new Date(2027, 0, 2, 12, 0, 0) });
  assert.equal(r3.ok, true);
  assert.ok(r3.removed.includes('state-20261220.db'), 'old backup should be pruned');
  assert.ok(r3.removed.includes('state-20261226.db'), 'backup older than keepDays should be pruned');
  assert.ok(fs.existsSync(path.join(dir, 'state-20270101.db')), 'recent backup should be kept');
  assert.ok(fs.existsSync(path.join(dir, 'state-20270102.db')), 'new backup should exist');

  const r4 = backupStateDb({ dataDir: path.join(tmp, 'empty'), keepDays: 7, now });
  assert.equal(r4.ok, false);
  assert.equal(r4.skipped, true);

  // 契约：core 启动/定时调用备份；npm scripts 提供 verify / backup:state / verify:patches
  const coreText = fs.readFileSync(path.join(root, 'lib', 'core.js'), 'utf8');
  assert.ok(coreText.includes('backupStateDb') && coreText.includes('runStateBackup'), 'core should schedule state.db backups');
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.ok(pkg.scripts.verify, 'package.json should expose npm run verify');
  assert.ok(pkg.scripts['backup:state'], 'package.json should expose npm run backup:state');
  assert.ok(pkg.scripts['verify:patches'], 'package.json should expose npm run verify:patches');

  console.log('state backup OK: VACUUM INTO, skip same day, prune old, core hook');
} finally {
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
}
