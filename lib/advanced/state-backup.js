// state.db 每日备份：VACUUM INTO backups/state/state-YYYYMMDD.db，保留 keepDays 天。
// 只读备份，不影响正在运行的 state.db；同一天重复调用会跳过。
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

function dayStamp(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}${m}${d}`;
}

export function stateBackupDir(dataDir) {
  return path.join(String(dataDir || ''), 'backups', 'state');
}

export function backupStateDb({ dataDir, keepDays = 7, now = new Date() } = {}) {
  const src = path.join(String(dataDir || ''), 'state.db');
  if (!dataDir || !fs.existsSync(src)) return { ok: false, skipped: true, error: 'state.db 不存在' };
  const dir = stateBackupDir(dataDir);
  fs.mkdirSync(dir, { recursive: true });
  const stamp = dayStamp(now);
  const dest = path.join(dir, `state-${stamp}.db`);
  if (fs.existsSync(dest)) return { ok: true, skipped: true, file: dest, reason: '今日已备份' };
  const db = new DatabaseSync(src);
  try {
    db.exec(`VACUUM INTO '${dest.replaceAll("'", "''")}'`);
  } finally {
    try { db.close(); } catch {}
  }
  const bytes = fs.statSync(dest).size;
  // 清理超过 keepDays 的旧备份
  const removed = [];
  const keep = Math.max(1, Number(keepDays) || 7);
  const cutoff = new Date(now.getFullYear(), now.getMonth(), now.getDate() - keep + 1);
  for (const name of fs.readdirSync(dir)) {
    const m = /^state-(\d{4})(\d{2})(\d{2})\.db$/.exec(name);
    if (!m) continue;
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    if (d < cutoff) {
      try { fs.rmSync(path.join(dir, name), { force: true }); removed.push(name); } catch {}
    }
  }
  return { ok: true, skipped: false, file: dest, bytes, removed };
}
