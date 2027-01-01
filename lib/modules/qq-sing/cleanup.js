// QQ 唱歌：清理（runs / jobs / track / artifact_cache）。保留原清理策略与保护条件。
import fs from 'node:fs';
import path from 'node:path';
import { isSafeJobId } from './parse.js';

const HOUR = 3600 * 1000;
const DAY = 24 * HOUR;
const CLEANUP_INTERVAL_MS = HOUR;

function dirBytes(dir) {
  let total = 0;
  try {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const q = path.join(dir, e.name);
      total += e.isDirectory() ? dirBytes(q) : fs.statSync(q).size;
    }
  } catch {}
  return total;
}

/** 按 LRU（目录 mtime）清理 artifact_cache，直到总大小不超过 maxBytes。 */
export function pruneArtifactCache(cacheDir, maxBytes) {
  const out = { removed: 0, freedBytes: 0 };
  if (!(maxBytes > 0)) return out;
  let entries = [];
  try {
    entries = fs.readdirSync(cacheDir, { withFileTypes: true })
      .filter((e) => e.isDirectory())
      .map((e) => {
        const p = path.join(cacheDir, e.name);
        try { return { p, mtime: fs.statSync(p).mtimeMs, size: dirBytes(p) }; } catch { return null; }
      })
      .filter(Boolean);
  } catch { return out; }
  let total = entries.reduce((s, e) => s + e.size, 0);
  if (total <= maxBytes) return out;
  entries.sort((a, b) => a.mtime - b.mtime);
  for (const e of entries) {
    if (total <= maxBytes) break;
    try {
      fs.rmSync(e.p, { recursive: true, force: true, maxRetries: 3 });
      out.removed += 1;
      out.freedBytes += e.size;
      total -= e.size;
    } catch {}
  }
  return out;
}

export function createCleanup({ cfgOf, store, log }) {
  let lastCleanupAt = 0;

  function cleanupOnce(now = Date.now()) {
    const c = cfgOf();
    const summary = { removedRuns: [], removedJobs: [], removedTrack: 0, cacheRemoved: 0, cacheFreedBytes: 0 };
    if (!c.root || !fs.existsSync(c.root)) return summary;
    const jobsDir = c.jobsDir;
    const runsRoot = path.resolve(c.root, 'runs');
    const cacheDir = path.join(c.root, 'artifact_cache');
    const runsCut = now - c.runsRetentionHours * HOUR;
    const jobsCut = now - c.jobsRetentionDays * DAY;
    const trackCut = now - c.trackRetentionDays * DAY;

    const jobs = new Map();
    try {
      for (const name of fs.readdirSync(jobsDir).filter((n) => n.endsWith('.json'))) {
        const file = path.join(jobsDir, name);
        try {
          const job = JSON.parse(fs.readFileSync(file, 'utf8'));
          const id = String(job?.id ?? '');
          if (id && isSafeJobId(id) && `${id}.json` === name) jobs.set(id, { job, file });
        } catch {}
      }
    } catch {}
    let hasActive = false;
    for (const { job } of jobs.values()) if (job.status === 'queued' || job.status === 'running') { hasActive = true; break; }

    const track = store.loadTrack();
    let trackDirty = false;
    const recOf = (id) => (track[id] && typeof track[id] === 'object' ? track[id] : null);
    const safeToClear = (job) => {
      const st = String(job?.status ?? '');
      if (st !== 'done' && st !== 'failed') return false;
      if (job.delivery_uncertain === true || job.queue_blocked === true) return false;
      const rec = recOf(String(job.id));
      if (rec?.sendFailed) return false;
      if (st === 'done' && rec && !rec.sentAt && !rec.failed) return false;
      return true;
    };
    const settledAtMs = ({ job, file }) => {
      const f = Number(job?.finished);
      if (Number.isFinite(f) && f > 0) return f * 1000;
      try { return fs.statSync(file).mtimeMs; } catch { return 0; }
    };

    // 1. 中间产物 runs/<jobId>
    try {
      for (const e of fs.readdirSync(runsRoot, { withFileTypes: true })) {
        if (!e.isDirectory()) continue;
        const name = e.name;
        const dir = path.resolve(runsRoot, name);
        if (path.dirname(dir) !== runsRoot) continue;
        let eligible = false;
        const entry = jobs.get(name);
        if (entry) {
          if (safeToClear(entry.job) && settledAtMs(entry) <= runsCut) eligible = true;
        } else if (/^(?:sing-preview-|test-)/.test(name)) {
          try { if (fs.statSync(dir).mtimeMs <= runsCut) eligible = true; } catch {}
        }
        if (!eligible) continue;
        try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }); summary.removedRuns.push(name); } catch {}
      }
    } catch {}

    // 2. 过期的 job json + 伴随日志/锁文件
    for (const [id, entry] of jobs) {
      if (!safeToClear(entry.job) || settledAtMs(entry) > jobsCut) continue;
      if (recOf(id)?.sendFailed) continue;
      try {
        fs.rmSync(entry.file, { force: true });
        summary.removedJobs.push(id);
      } catch { continue; }
      try {
        for (const n of fs.readdirSync(jobsDir)) {
          if (n.startsWith(`${id}.`) && n !== `${id}.json`) {
            try { fs.rmSync(path.join(jobsDir, n), { force: true }); } catch {}
          }
        }
      } catch {}
    }

    // 3. 过期的 track 记录（已终结；sendFailed 保留）
    for (const [id, rec] of Object.entries(track)) {
      if (!rec || typeof rec !== 'object') { delete track[id]; trackDirty = true; summary.removedTrack += 1; continue; }
      if (rec.sendFailed) continue;
      const when = Number(rec.finishedAt) || Number(rec.at) || 0;
      if (!when || when > trackCut) continue;
      const terminal = Number(rec.finishedAt) > 0 || rec.failed === true;
      if (!terminal && jobs.has(id)) continue;
      delete track[id];
      trackDirty = true;
      summary.removedTrack += 1;
    }
    if (trackDirty) store.saveTrack(track);

    // 4. artifact_cache 超上限按 LRU 淘汰（有活跃任务时先不动）
    if (!hasActive) {
      const pr = pruneArtifactCache(cacheDir, c.cacheMaxMb * 1024 * 1024);
      summary.cacheRemoved = pr.removed;
      summary.cacheFreedBytes = pr.freedBytes;
    }
    return summary;
  }

  function maybeCleanup(now = Date.now()) {
    if (now - lastCleanupAt < CLEANUP_INTERVAL_MS) return null;
    lastCleanupAt = now;
    try {
      const r = cleanupOnce(now);
      const removed = r.removedRuns.length + r.removedJobs.length + r.removedTrack + r.cacheRemoved;
      if (removed) log(`[qq-sing] 清理：runs=${r.removedRuns.length} jobs=${r.removedJobs.length} track=${r.removedTrack} cache=${r.cacheRemoved}（${Math.round(r.cacheFreedBytes / 1048576)}MB）`);
      return r;
    } catch (error) {
      log(`[qq-sing] 清理失败: ${String(error?.message ?? error)}`);
      return null;
    }
  }

  return { cleanupOnce, maybeCleanup };
}
