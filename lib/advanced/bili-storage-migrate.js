/**
 * B站存储整合迁移（2026-12-31）：
 *   - state.db kv 的 `bili:*` 键 → bili/state/kv.json（旧 kv 保留镜像；按日期的旧计划键直接清掉，保留最近 keepDays 天）
 *   - bili-dynamics/ → bili/state/dynamics/；bili-share/ → bili/state/share/
 *   - secrets/bili-credentials.json（旧 importer 留的副本，代码不读）→ 归档到 backups/
 * 幂等；迁移前备份到 backups/bili-storage-migration-<ts>/。
 */
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { dataPath } from '../paths.js';

function dayKeyOf(ms) {
  const d = new Date(ms);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function isDatedBiliKey(k) {
  return /^schedule:\d{4}-\d{2}-\d{2}:(total|skip|\d{2}:\d{2}-\d{2}:\d{2})/.test(k)
    || /^dailyDynamic:plan:\d{4}-\d{2}-\d{2}$/.test(k)
    || /^shareDynamic:plan:\d{4}-\d{2}-\d{2}$/.test(k);
}
function dateOfKey(k) {
  const m = /(\d{4}-\d{2}-\d{2})/.exec(k);
  return m ? m[1] : '';
}

/**
 * @param {string} dataDir
 * @param {{dryRun?: boolean, now?: number, keepDays?: number}} opts
 */
export function migrateBiliStorage(dataDir, { dryRun = false, now = Date.now(), keepDays = 7 } = {}) {
  const report = { dataDir, dryRun, backupDir: '', kvMigrated: 0, kvPruned: 0, dirsMoved: [], secretsArchived: false, error: '' };
  const biliDir = dataPath(dataDir, 'bili');
  const stateRoot = path.join(biliDir, 'state');
  const kvFile = path.join(stateRoot, 'kv.json');
  const cutoffDay = dayKeyOf(now - Math.max(0, keepDays) * 86400000);

  let all = {};
  try {
    const j = JSON.parse(fs.readFileSync(kvFile, 'utf8'));
    if (j && typeof j === 'object' && !Array.isArray(j)) all = j;
  } catch {}

  // 读 state.db kv 的 bili:* 键
  const legacy = [];
  const dbFile = path.join(dataDir, 'state.db');
  if (fs.existsSync(dbFile)) {
    const db = new DatabaseSync(dbFile, { readOnly: true });
    try {
      for (const row of db.prepare("SELECT key, value FROM kv WHERE key LIKE 'bili:%'").all()) {
        const k = String(row.key).slice('bili:'.length);
        let v; try { v = JSON.parse(row.value); } catch { continue; }
        legacy.push({ key: k, value: v });
      }
    } finally { db.close(); }
  }

  const ts = new Date(now).toISOString().replace(/[-:T]/g, '').slice(0, 14);
  const backupDir = path.join(dataDir, 'backups', `bili-storage-migration-${ts}`);
  report.backupDir = backupDir;
  if (!dryRun) {
    fs.mkdirSync(backupDir, { recursive: true });
    fs.writeFileSync(path.join(backupDir, 'kv-backup.json'), `${JSON.stringify(Object.fromEntries(legacy.map((x) => [x.key, x.value])), null, 2)}\n`, 'utf8');
    for (const d of ['bili-dynamics', 'bili-share']) {
      const src = dataPath(dataDir, d);
      if (fs.existsSync(src)) fs.cpSync(src, path.join(backupDir, d), { recursive: true, force: true });
    }
  }

  // 1) kv → kv.json；按日期旧键清掉（kv 与文件里都清）
  const toDelete = [];
  for (const { key, value } of legacy) {
    if (isDatedBiliKey(key) && dateOfKey(key) < cutoffDay) { toDelete.push(key); report.kvPruned += 1; continue; }
    if (!Object.prototype.hasOwnProperty.call(all, key)) { all[key] = value; report.kvMigrated += 1; }
  }
  // kv.json 里已有的按日期旧键也清
  for (const key of Object.keys(all)) {
    if (isDatedBiliKey(key) && dateOfKey(key) < cutoffDay) { delete all[key]; report.kvPruned += 1; }
  }
  if (!dryRun) {
    if (report.kvMigrated > 0 || report.kvPruned > 0 || !fs.existsSync(kvFile)) {
      fs.mkdirSync(stateRoot, { recursive: true });
      const tmp = `${kvFile}.tmp-${process.pid}-${Date.now()}`;
      fs.writeFileSync(tmp, `${JSON.stringify(all, null, 2)}\n`, 'utf8');
      fs.renameSync(tmp, kvFile);
    }
    if (toDelete.length) {
      const db = new DatabaseSync(dbFile);
      try {
        const stmt = db.prepare('DELETE FROM kv WHERE key = ?');
        for (const k of toDelete) stmt.run(`bili:${k}`);
      } finally { db.close(); }
    }
  }

  // 2) 状态目录搬家
  for (const [oldName, newName] of [['bili-dynamics', 'dynamics'], ['bili-share', 'share']]) {
    const src = dataPath(dataDir, oldName);
    const dst = path.join(stateRoot, newName);
    if (!fs.existsSync(src)) continue;
    report.dirsMoved.push(`${oldName} → bili/state/${newName}`);
    if (dryRun) continue;
    fs.mkdirSync(dst, { recursive: true });
    for (const name of fs.readdirSync(src)) {
      const from = path.join(src, name);
      const to = path.join(dst, name);
      if (fs.existsSync(to)) continue; // 目标已有就保留目标
      fs.renameSync(from, to);
    }
    try { if (fs.readdirSync(src).length === 0) fs.rmdirSync(src); } catch {}
  }

  // 3) 旧凭据副本归档
  const legacyCred = dataPath(dataDir, 'secrets', 'bili-credentials.json');
  if (fs.existsSync(legacyCred)) {
    report.secretsArchived = true;
    if (!dryRun) {
      fs.mkdirSync(backupDir, { recursive: true });
      fs.copyFileSync(legacyCred, path.join(backupDir, 'bili-credentials.json'));
      fs.unlinkSync(legacyCred);
      try { if (fs.readdirSync(dataPath(dataDir, 'secrets')).length === 0) fs.rmdirSync(dataPath(dataDir, 'secrets')); } catch {}
    }
  }
  return report;
}
