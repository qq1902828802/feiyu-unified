// QQ 唱歌配置解析：唯一入口。默认值/裁剪范围与旧 cfgOf 完全一致，
// 唯一有意修正：volumeDb 走 clampVolumeDb（保留 0.5 dB 步进，不再 Math.round 成整数）。
import path from 'node:path';
import { clampVolumeDb } from '../../audio-gain.js';
import { normalizeSingSourcePreference } from './prompt.js';

function num(value, fallback, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

export function normalizeSingConfig(s = {}) {
  const src = s && typeof s === 'object' ? s : {};
  const root = String(src.root ?? '').replace(/[\\/]+$/, '');
  return {
    enabled: src.enabled !== false,
    root,
    rootMissing: !root,
    python: String(src.python ?? '').trim(),
    script: String(src.script ?? '').trim(),
    jobsDir: String(src.jobsDir ?? '').trim() || (root ? path.join(root, 'jobs') : ''),
    maxPerHourPerSession: num(src.maxPerHourPerSession, 5, 0, 50),
    maxPerDayPerSession: num(src.maxPerDayPerSession, 12, 0, 200),
    dailyUnlimitedTargets: new Set((Array.isArray(src.dailyUnlimitedTargets) ? src.dailyUnlimitedTargets : [])
      .map((t) => String(t ?? '').trim())
      .filter((t) => /^(group|private):[1-9]\d{4,19}$/.test(t))),
    maxPerHourGlobal: num(src.maxPerHourGlobal, 6, 0, 100),
    maxQueuedTotal: num(src.maxQueuedTotal, 5, 1, 5),
    etaChorusSec: num(src.etaChorusSec, 300, 10, 3600),
    etaFullSec: num(src.etaFullSec, 1500, 10, 7200),
    sendAs: ['auto', 'file', 'record'].includes(String(src.sendAs ?? '').trim().toLowerCase())
      ? String(src.sendAs).trim().toLowerCase() : 'auto',
    sourcePreference: normalizeSingSourcePreference(src.sourcePreference),
    volumeDb: clampVolumeDb(src.volumeDb),
    gpuMinFreeMib: num(src.gpuMinFreeMib, 5500, 0, 100000),
    // 提交后观察窗：秒失败（选源失败等）直接把错误抛回模型，让它当场换源兜底。
    earlyFailWaitMs: num(src.earlyFailWaitMs, 15000, 0, 60000),
    runsRetentionHours: num(src.runsRetentionHours, 24, 1, 24 * 90),
    jobsRetentionDays: num(src.jobsRetentionDays, 7, 1, 365),
    trackRetentionDays: num(src.trackRetentionDays, 7, 1, 365),
    cacheMaxMb: num(src.cacheMaxMb, 2048, 100, 1024 * 100),
  };
}
