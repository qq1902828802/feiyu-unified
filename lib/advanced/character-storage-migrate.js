/**
 * 角色存储整合迁移（2026-12-31）：
 * 把散在 state.db kv / 数据根目录的「角色相关小件」搬进 characters/<id>/：
 *   state/light-memory.json  ← qq:memory:*
 *   state/summaries.json     ← qq:summary:*
 *   state/pet-chat.json      ← pet:chat:state
 *   alignment/*              ← 根目录 alignment.json / alignment-brief.md / memory/alignment-for-bili.md
 * 根目录旧 bili-memory.json：角色目录已有 bili/bili-memory.json 时归档到 backups/。
 *
 * 幂等：已有新文件/键就跳过；旧位置（kv / 根目录文件）保留不删（兼容回滚）。
 * 迁移前先把旧数据备份到 <dataDir>/backups/storage-migration-<ts>/。
 */
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { charactersDir, characterDir, dataPath } from '../paths.js';

function readJson(file, fallback = null) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}

function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(tmp, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  fs.renameSync(tmp, file);
}

function renderBriefs(links = []) {
  const qq = links.map((l) => `- ${l.label || '未命名'}：${l.qqName || ''}（QQ ${l.qq || ''}）↔ B站 ${l.biliName || ''}（mid ${l.bili || ''}）`).join('\n');
  const bili = links.map((l) => `- ${l.label || '未命名'}：QQ 昵称 ${l.qqName || ''}；B站 ${l.biliName || ''}（mid ${l.bili || ''}）`).join('\n');
  return { qq: qq ? `${qq}\n` : '', bili: bili ? `${bili}\n` : '' };
}

/**
 * @param {string} dataDir 数据目录（含 characters/ 与 state.db）
 * @param {{dryRun?: boolean, now?: number}} opts
 * @returns {object} 迁移报告
 */
export function migrateCharacterStorage(dataDir, { dryRun = false, now = Date.now() } = {}) {
  const report = { dataDir, dryRun, characterId: '', backupDir: '', lightMemory: 0, summaries: 0, petChat: false, alignment: false, diary: false, petMemory: false, biliLegacyArchived: false, skipped: [] };
  const current = readJson(path.join(charactersDir(dataDir), 'current.json'), null);
  const id = current && current.id ? String(current.id) : '';
  report.characterId = id;
  if (!id) return { ...report, error: '没有当前角色（characters/current.json）' };
  const charDir = characterDir(dataDir, id);
  if (!fs.existsSync(charDir)) return { ...report, error: `角色目录不存在：${charDir}` };
  const stateDir = path.join(charDir, 'state');
  const alignDir = path.join(charDir, 'alignment');

  // 读 state.db kv（只读；旧 kv 不删）
  const kv = {};
  const dbFile = path.join(dataDir, 'state.db');
  if (fs.existsSync(dbFile)) {
    const db = new DatabaseSync(dbFile, { readOnly: true });
    try {
      for (const row of db.prepare('SELECT key, value FROM kv').all()) {
        const k = String(row.key ?? '');
        if (k.startsWith('qq:memory:') || k.startsWith('qq:summary:') || k === 'pet:chat:state') {
          try { kv[k] = JSON.parse(row.value); } catch {}
        }
      }
    } finally { db.close(); }
  }

  // 备份
  const ts = new Date(now).toISOString().replace(/[-:T]/g, '').slice(0, 14);
  const backupDir = path.join(dataDir, 'backups', `storage-migration-${ts}`);
  report.backupDir = backupDir;
  if (!dryRun) {
    fs.mkdirSync(backupDir, { recursive: true });
    for (const rel of ['alignment.json', 'alignment-brief.md', path.join('memory', 'alignment-for-bili.md'), 'bili-memory.json']) {
      const src = dataPath(dataDir, rel);
      if (fs.existsSync(src)) fs.copyFileSync(src, path.join(backupDir, rel.replace(/[\\/]/g, '__')));
    }
    for (const rel of [path.join('diary', 'diary.json'), path.join('pet', 'memory.json')]) {
      const src = dataPath(dataDir, rel);
      if (fs.existsSync(src)) fs.copyFileSync(src, path.join(backupDir, rel.replace(/[\\/]/g, '__')));
    }
    writeJson(path.join(backupDir, 'kv-backup.json'), kv);
  }

  // 1) light memory
  const lightFile = path.join(stateDir, 'light-memory.json');
  const lightAll = readJson(lightFile, null) && typeof readJson(lightFile, null) === 'object' ? readJson(lightFile, null) : {};
  for (const [k, v] of Object.entries(kv)) {
    if (!k.startsWith('qq:memory:')) continue;
    const convKey = k.slice('qq:memory:'.length);
    if (Object.prototype.hasOwnProperty.call(lightAll, convKey)) { report.skipped.push(`light:${convKey}`); continue; }
    lightAll[convKey] = v;
    report.lightMemory += 1;
  }
  if (!dryRun && report.lightMemory > 0) writeJson(lightFile, lightAll);

  // 2) summaries
  const sumFile = path.join(stateDir, 'summaries.json');
  const sumAll = readJson(sumFile, null) && typeof readJson(sumFile, null) === 'object' ? readJson(sumFile, null) : {};
  for (const [k, v] of Object.entries(kv)) {
    if (!k.startsWith('qq:summary:')) continue;
    const sid = k.slice('qq:summary:'.length);
    if (Object.prototype.hasOwnProperty.call(sumAll, sid)) { report.skipped.push(`summary:${sid}`); continue; }
    sumAll[sid] = v;
    report.summaries += 1;
  }
  if (!dryRun && report.summaries > 0) writeJson(sumFile, sumAll);

  // 3) pet chat state
  const petFile = path.join(stateDir, 'pet-chat.json');
  if (kv['pet:chat:state'] && !fs.existsSync(petFile)) {
    report.petChat = true;
    if (!dryRun) writeJson(petFile, kv['pet:chat:state']);
  } else if (kv['pet:chat:state']) report.skipped.push('pet-chat');

  // 4) alignment（根目录 → 角色目录）
  const rootAlign = dataPath(dataDir, 'alignment.json');
  const newAlign = path.join(alignDir, 'alignment.json');
  if (fs.existsSync(rootAlign) && !fs.existsSync(newAlign)) {
    const data = readJson(rootAlign, null);
    if (data && typeof data === 'object') {
      report.alignment = true;
      if (!dryRun) {
        fs.mkdirSync(alignDir, { recursive: true });
        fs.writeFileSync(newAlign, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
        const briefs = renderBriefs(Array.isArray(data.links) ? data.links : []);
        fs.writeFileSync(path.join(alignDir, 'alignment-brief.md'), briefs.qq, 'utf8');
        fs.writeFileSync(path.join(alignDir, 'alignment-for-bili.md'), briefs.bili, 'utf8');
      }
    }
  } else if (fs.existsSync(newAlign)) report.skipped.push('alignment');

  // 4b) 日记 / 桌宠对话记忆（根目录 → 角色目录；旧文件保留镜像）
  const diarySrc = dataPath(dataDir, 'diary', 'diary.json');
  const diaryDst = path.join(charDir, 'diary.json');
  if (fs.existsSync(diarySrc) && !fs.existsSync(diaryDst)) {
    report.diary = true;
    if (!dryRun) { const d = readJson(diarySrc, null); if (d) writeJson(diaryDst, d); }
  } else if (fs.existsSync(diaryDst)) report.skipped.push('diary');
  const petMemSrc = dataPath(dataDir, 'pet', 'memory.json');
  const petMemDst = path.join(charDir, 'pet', 'memory.json');
  if (fs.existsSync(petMemSrc) && !fs.existsSync(petMemDst)) {
    report.petMemory = true;
    if (!dryRun) { const d = readJson(petMemSrc, null); if (d) writeJson(petMemDst, d); }
  } else if (fs.existsSync(petMemDst)) report.skipped.push('pet-memory');

  // 5) 根目录旧 bili-memory.json（角色目录已有就不再用）
  const rootBili = dataPath(dataDir, 'bili-memory.json');
  const charBili = path.join(charDir, 'bili', 'bili-memory.json');
  if (fs.existsSync(rootBili) && fs.existsSync(charBili)) {
    report.biliLegacyArchived = true;
    if (!dryRun) {
      fs.mkdirSync(backupDir, { recursive: true });
      fs.copyFileSync(rootBili, path.join(backupDir, 'bili-memory.json'));
      fs.unlinkSync(rootBili);
    }
  }
  return report;
}
