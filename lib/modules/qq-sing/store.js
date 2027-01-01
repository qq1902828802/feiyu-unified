// QQ 唱歌：job/track 文件存储。所有 track 写入都走 mutateRecord（重新读取再改），
// 避免 tick 在 await 期间把 submit/cleanup 写入的 KV 覆盖（lost update）。
import fs from 'node:fs';
import path from 'node:path';
import { isSafeJobId } from './parse.js';

export const TRACK_KEY = 'qq:sing:track';
const MAX_SCAN_JOBS = 300;

export function createStore({ core }) {
  function kv() { return core()?.state; }

  function loadTrack() {
    try {
      const t = kv()?.kvGet?.(TRACK_KEY, {});
      return t && typeof t === 'object' && !Array.isArray(t) ? t : {};
    } catch { return {}; }
  }

  function saveTrack(t) {
    try { kv()?.kvSet?.(TRACK_KEY, t); } catch {}
  }

  function trackJob(jobId, key) {
    const t = loadTrack();
    if (!t[jobId]) t[jobId] = { key, at: Date.now() };
    saveTrack(t);
  }

  /** 读取-修改-写回一条 track 记录（同步，await 之后调用时总是拿到最新 KV）。 */
  function mutateRecord(jobId, mutate) {
    const t = loadTrack();
    const rec = t[jobId];
    if (!rec || typeof rec !== 'object') return null;
    if (mutate(rec, t) === false) return null;
    saveTrack(t);
    return rec;
  }

  function recentJobs(jobsDir) {
    let names = [];
    try { names = fs.readdirSync(jobsDir).filter((n) => n.endsWith('.json')); } catch { return []; }
    const rows = [];
    for (const name of names) {
      const file = path.join(jobsDir, name);
      try { rows.push({ file, mtime: fs.statSync(file).mtimeMs }); } catch {}
    }
    rows.sort((a, b) => b.mtime - a.mtime);
    const out = [];
    for (const row of rows.slice(0, MAX_SCAN_JOBS)) {
      try { out.push(JSON.parse(fs.readFileSync(row.file, 'utf8'))); } catch {}
    }
    return out;
  }

  function readJob(jobsDir, id) {
    if (!isSafeJobId(id)) return null;
    try { return JSON.parse(fs.readFileSync(path.join(jobsDir, `${id}.json`), 'utf8')); } catch { return null; }
  }

  return { loadTrack, saveTrack, trackJob, mutateRecord, recentJobs, readJob };
}
