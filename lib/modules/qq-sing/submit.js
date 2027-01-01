// QQ 唱歌：提交链路（校验 → 额度 → GPU → spawn cover_job.py submit → 核对 job → track）。
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { ERR, queueFull, submitExit } from './errors.js';
import { cleanSong, normalizeBiliVideoUrl, normalizeMode, normalizeTranspose, isSafeJobId, parseSubmitStdout } from './parse.js';
import { publicCoverStatus } from './status.js';
import { quotaError } from './quota.js';

const SUBMIT_TIMEOUT_MS = 30000;

export function createSubmitter({ cfgOf, store, log, gpuFreeMib, unloadEmbedding }) {
  const submittingTargets = new Set();

  function runSubmit(c, args, song, target, mode, videoUrl = '') {
    return new Promise((resolve, reject) => {
      let child;
      try {
        child = spawn(c.python, args, {
          cwd: c.root,
          windowsHide: true,
          stdio: ['ignore', 'pipe', 'pipe'],
          env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1', SING_DATA_ROOT: c.root },
        });
      } catch { reject(new Error(ERR.submitSpawn)); return; }

      let stdout = '';
      let stderr = '';
      child.stdout?.on('data', (d) => { stdout += d.toString('utf8'); });
      child.stderr?.on('data', (d) => { stderr += d.toString('utf8'); });

      const timer = setTimeout(() => {
        try { child.kill(); } catch {}
        reject(new Error(ERR.submitTimeout));
      }, SUBMIT_TIMEOUT_MS);
      timer.unref?.();

      child.on('error', () => { clearTimeout(timer); reject(new Error(ERR.submitSpawn)); });

      child.on('exit', (code) => {
        clearTimeout(timer);
        if (code !== 0) { reject(new Error(submitExit(code))); return; }
        const parsed = parseSubmitStdout(stdout);
        if (parsed) {
          const job = store.readJob(c.jobsDir, parsed.job);
          const sourceOk = !videoUrl || (job?.source_kind === 'bilibili' && job?.video_url === videoUrl);
          if (job && job.target === target && job.song === song && job.mode === mode && job.no_send === true && sourceOk) {
            resolve({ job: parsed.job, queuePosition: parsed.queuePosition });
            return;
          }
        }
        reject(new Error(ERR.submitIdentity));
      });
    });
  }

  async function submitOnce({ song, mode = 'full', target, transpose = 'auto', videoUrl, video_url, segment }) {
    if (!/^(group|private):[1-9]\d{4,19}$/.test(String(target ?? ''))) throw new Error(ERR.targetInvalid);
    const c = cfgOf();
    if (!c.enabled) throw new Error(ERR.disabled);
    if (c.rootMissing) throw new Error(ERR.rootMissing);
    const wanted = cleanSong(song);
    if (!wanted) throw new Error(ERR.songEmpty);
    const rawVideo = videoUrl ?? video_url ?? '';
    const biliUrl = String(rawVideo ?? '').trim() ? normalizeBiliVideoUrl(rawVideo) : '';
    const m = normalizeMode(mode);
    const tp = normalizeTranspose(transpose);
    if (!c.python || !fs.existsSync(c.python)) throw new Error(ERR.runtimeUnavailable);
    if (!c.script || !fs.existsSync(c.script)) throw new Error(ERR.scriptUnavailable);

    const jobs = store.recentJobs(c.jobsDir);
    const active = jobs.filter((j) => j?.status === 'queued' || j?.status === 'running');
    if (active.length > 0) throw new Error(ERR.busyActive);
    const quota = quotaError(c, jobs, target);
    if (quota) throw new Error(quota);
    // maxQueuedTotal 在旧顺序下不可达（active.length>0 已抛），保留语义：有活跃任务就不排队。
    if (active.length >= c.maxQueuedTotal) throw new Error(queueFull(c.maxQueuedTotal));
    // 唱歌前先卸掉本机 ollama 的向量记忆模型（空闲也占 ~0.7GB），给 UVR/RVC 腾显存；失败忽略。
    try { await unloadEmbedding?.(); } catch {}
    await new Promise((resolve) => setTimeout(resolve, 200));
    const freeMib = gpuFreeMib();
    if (freeMib !== null && freeMib < c.gpuMinFreeMib) throw new Error(ERR.gpuBusy);

    const rawSeg = String(segment ?? '').trim();
    let seg = '';
    if (rawSeg) {
      if (!/^\d+(\.\d+)?-\d+(\.\d+)?$/.test(rawSeg)) throw new Error('segment 格式应为 "起-止" 秒，例如 89.0-132.0');
      if (m !== 'chorus') throw new Error('segment 只能和 mode=chorus 一起用');
      seg = rawSeg;
    }
    const args = [c.script, 'submit', '--song', wanted, '--target', target, '--mode', m, '--no-send'];
    if (tp !== 'auto') args.push('--transpose', String(tp));
    if (biliUrl) args.push('--video-url', biliUrl);
    if (seg) args.push('--segment', seg);
    const started = Date.now();
    const result = await runSubmit(c, args, wanted, target, m, biliUrl);
    store.trackJob(result.job, target);
    log(`[qq-sing] 提交 ${target} 《${wanted}》 mode=${m}${tp !== 'auto' ? ` transpose=${tp}` : ''}${seg ? ` segment=${seg}` : ''}${biliUrl ? ` source=bilibili ${biliUrl}` : ''} → job=${result.job ?? '?'} (${Date.now() - started}ms)`);
    // 早期失败观察窗：选源阶段失败通常几秒内出现（网易云结果不唯一 / 源校验失败）。
    // 直接把错误抛回模型（同一回合里就能换源兜底），并标记 track 已结束避免 tick 再发通知。
    const waitMs = Number(c.earlyFailWaitMs) || 0;
    let earlyJob = result.job ? store.readJob(c.jobsDir, result.job) : null;
    if (result.job && waitMs > 0) {
      const deadline = Date.now() + waitMs;
      while (earlyJob && (earlyJob.status === 'queued' || earlyJob.status === 'running') && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 500));
        earlyJob = store.readJob(c.jobsDir, result.job);
      }
    }
    if (result.job && earlyJob?.status === 'failed') {
      const ps = publicCoverStatus(earlyJob);
      store.mutateRecord(result.job, (r) => { r.finishedAt = Date.now(); r.failed = true; });
      log(`[qq-sing] 早期失败 ${target} 《${wanted}》 job=${result.job}: ${ps.error || ps.statusHuman}`);
      throw new Error(ps.error || ps.statusHuman || '点歌任务未完成');
    }
    const job = earlyJob || (result.job ? store.readJob(c.jobsDir, result.job) : null) || { id: result.job, song: wanted, mode: m, status: 'queued' };
    return {
      ok: true,
      job: result.job ?? null,
      song: wanted, mode: m, target,
      sourceKind: biliUrl ? 'bilibili' : 'netease',
      ...(biliUrl ? { videoUrl: biliUrl } : {}),
      ...(tp !== 'auto' ? { transpose: tp } : {}),
      queuePosition: result.queuePosition ?? null,
      ...publicCoverStatus(job),
      note: '已提交（不代表制作完成）。用 qq_sing_status 查进度；只有 sent=true 才能说已送达。',
    };
  }

  async function submit(input) {
    // 修复：原全局 submitting 锁会让另一个会话也被挡；改成按 target 的 in-flight 锁。
    const target = String(input?.target ?? '');
    if (submittingTargets.has(target)) throw new Error(ERR.submitConcurrent);
    submittingTargets.add(target);
    try { return await submitOnce(input); } finally { submittingTargets.delete(target); }
  }

  return { submit, submitOnce, runSubmit };
}
