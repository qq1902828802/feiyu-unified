/**
 * 数据目录清扫（2026-12-31）：把散在根目录/模块目录的 `.bak` 旧备份归档到 backups/old-baks/；
 * 旧凭据副本（secrets/bili-credentials.json，代码不读）归档；清理 TTS/桌宠语音缓存（纯缓存，可重建）。
 * 幂等；不删有用数据；只归档不删除（缓存除外）。
 */
import fs from 'node:fs';
import path from 'node:path';

export function cleanupLeftovers(dataDir, { dryRun = false, clearVoiceCache = true } = {}) {
  const report = { dataDir, dryRun, archived: [], cleared: [], freedBytes: 0 };
  const archiveDir = path.join(dataDir, 'backups', 'old-baks');
  const moveToArchive = (src, name) => {
    if (!fs.existsSync(src)) return;
    const dst = path.join(archiveDir, name || path.basename(src));
    if (fs.existsSync(dst)) return; // 同名已归档过：跳过（幂等）
    report.archived.push(name || path.basename(src));
    if (dryRun) return;
    fs.mkdirSync(archiveDir, { recursive: true });
    fs.renameSync(src, dst);
  };
  let names = [];
  try { names = fs.readdirSync(dataDir); } catch { return report; }
  // 根目录 .bak 文件（config.json.bak-*、bili.config.json.bak-*、stickers.json.bak-* 等）
  for (const name of names) {
    const f = path.join(dataDir, name);
    try { if (fs.statSync(f).isFile() && /\.bak/.test(name)) moveToArchive(f, name); } catch {}
  }
  // pet 配置 .bak
  const petDir = path.join(dataDir, 'pet');
  try {
    for (const name of fs.readdirSync(petDir)) {
      if (/\.bak/.test(name)) moveToArchive(path.join(petDir, name), `pet__${name}`);
    }
  } catch {}
  // 旧凭据副本（secrets/bili-credentials.json：旧 importer 拷的，代码不读）
  const legacyCred = path.join(dataDir, 'secrets', 'bili-credentials.json');
  if (fs.existsSync(legacyCred)) {
    moveToArchive(legacyCred, 'secrets__bili-credentials.json');
    if (!dryRun) {
      try { if (fs.readdirSync(path.join(dataDir, 'secrets')).length === 0) fs.rmdirSync(path.join(dataDir, 'secrets')); } catch {}
    }
  }
  // 语音缓存（纯缓存，可重建）
  if (clearVoiceCache) {
    for (const rel of [['voice', 'cache'], ['pet', 'voice-cache']]) {
      const dir = path.join(dataDir, ...rel);
      if (!fs.existsSync(dir)) continue;
      let files = 0;
      let bytes = 0;
      let entries = [];
      try { entries = fs.readdirSync(dir); } catch {}
      for (const name of entries) {
        const f = path.join(dir, name);
        try {
          const st = fs.statSync(f);
          if (!st.isFile()) continue;
          files += 1;
          bytes += st.size;
          if (!dryRun) fs.unlinkSync(f);
        } catch {}
      }
      if (files > 0) report.cleared.push({ dir: rel.join('/'), files, bytes });
      report.freedBytes += bytes;
    }
  }
  return report;
}
