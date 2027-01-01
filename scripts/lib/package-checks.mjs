/**
 * 打包 / 发布自检 / 产物测试共用的校验函数：
 *   - 干净工作树检查（build-portable-package.mjs 默认拒绝脏工作树）
 *   - state.db 空库与敏感串扫描（build、release-check、tests/test-package-artifact.mjs）
 *   - tar 查找 / 列 zip 目录（release-check、测试解压）
 * 抽到这里是为了让测试直接复用与发布完全一致的校验逻辑，避免两边规则漂移。
 */
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { FORBIDDEN_RE } from './forbidden-rules.mjs';

/** git status --porcelain 的条目列表；非 git 目录返回 []（不拦）。 */
export function dirtyEntries(repoRoot) {
  try {
    return execFileSync('git', ['status', '--porcelain'], { cwd: repoRoot, encoding: 'utf8' }).split(/\r?\n/).filter(Boolean);
  } catch {
    return [];
  }
}

/** 默认拒绝脏工作树（allowDirty=true 放行）；返回脏条目列表供调用方打印 WARN。 */
export function assertCleanWorktree(repoRoot, { allowDirty = false } = {}) {
  const dirty = dirtyEntries(repoRoot);
  if (dirty.length && !allowDirty) {
    throw new Error(`工作树有未提交改动，拒绝打包（先提交，或加 --allow-dirty 临时放行）：\n  ${dirty.slice(0, 20).join('\n  ')}${dirty.length > 20 ? `\n  …共 ${dirty.length} 项` : ''}`);
  }
  return dirty;
}

/** state.db 里的用户表（排除 sqlite_ 内部表）。 */
export function listUserTables(db) {
  return db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all().map((r) => r.name);
}

/** 扫描指定表的所有文本列，返回命中 FORBIDDEN_RE 的单元格数。 */
export function scanDbForForbidden(db, tables, forbiddenRe = FORBIDDEN_RE) {
  let hits = 0;
  for (const t of tables) {
    const cols = db.prepare(`PRAGMA table_info("${t}")`).all()
      .filter((c) => /CHAR|TEXT|CLOB/i.test(String(c.type)) || c.type === '')
      .map((c) => c.name);
    if (!cols.length) continue;
    for (const row of db.prepare(`SELECT ${cols.map((c) => `"${c}"`).join(',')} FROM "${t}"`).all()) {
      for (const c of cols) if (forbiddenRe.test(String(row[c] ?? ''))) hits += 1;
    }
  }
  return hits;
}

/** 只读检查一个 state.db：表清单、各表行数、总行数、敏感串命中数。 */
export function inspectStateDb(dbFile, { forbiddenRe = FORBIDDEN_RE } = {}) {
  const db = new DatabaseSync(dbFile, { readOnly: true });
  try {
    const tables = listUserTables(db);
    const counts = {};
    for (const t of tables) counts[t] = db.prepare(`SELECT COUNT(*) c FROM "${t}"`).get().c;
    const rows = Object.values(counts).reduce((a, b) => a + b, 0);
    const sensitiveHits = scanDbForForbidden(db, tables, forbiddenRe);
    return { tables, counts, rows, sensitiveHits };
  } finally {
    db.close();
  }
}

/** 找到可用的 tar（Windows 为 tar.exe，其他平台为 tar）。 */
export function findTar() {
  for (const bin of ['tar.exe', 'tar']) {
    try { execFileSync(bin, ['--version'], { stdio: 'ignore' }); return bin; } catch { /* next */ }
  }
  throw new Error('找不到 tar 命令');
}

/** 列出 zip 内条目。 */
export function tarList(zip) {
  const bin = findTar();
  const r = spawnSync(bin, ['-tf', zip], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) throw new Error(`无法列出 ${path.basename(zip)}：${String(r.stderr || '').slice(0, 300)}`);
  return String(r.stdout || '').split(/\r?\n/).filter(Boolean);
}
