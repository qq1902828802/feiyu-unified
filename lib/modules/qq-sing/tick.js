// QQ 唱歌：15 秒轮询，把 done/failed job 变成 QQ 发送，并维护 track 状态。
// 所有 track 修改在 await 后重新读取（store.mutateRecord），避免覆盖 submit/cleanup 的写入。
import fs from 'node:fs';
import { publicCoverStatus } from './status.js';

// 发到 QQ 的失败通知必须是人话；publicCoverStatus().error 是给模型看的指令，不能直接外发。
export function userFailureText(job, ps) {
  const type = String(job?.failure_type || '');
  if (type === 'NeedsReview') return '网易云没找到确定的原版，换个歌名/歌手或给个 B站链接再试试吧';
  if (type === 'BilibiliSourceError') return 'B站那个视频的音源没通过检查（链接/分P/访问限制）';
  if (type === 'SourceError') return '没拿到合格的无损音源';
  if (type === 'DeliveryHeld') return '成品交付检查没通过，先扣着了';
  if (job?.stage === 'queue_expired') return '排队超时了，这次没做成';
  if (job?.queue_blocked === true) return '队列卡住待核实，这次没做成';
  if (ps?.deliveryUncertain) return '发送结果待核实';
  return '制作没完成';
}

export function createTickFlow({ ctx, cfgOf, log, store, transportParts, maybeCleanup, fileNameFor }) {
  let ticking = false;

  async function tick() {
    if (ticking) return;
    const c = cfgOf();
    if (!c.enabled) return;
    ticking = true;
    try {
      const t = store.loadTrack();
      for (const jobId of Object.keys(t)) {
        const rec0 = t[jobId];
        if (!rec0 || rec0.finishedAt) continue;
        const job = store.readJob(c.jobsDir, jobId);
        if (!job) continue;
        const st = String(job.status ?? '');

        if (st === 'done') {
          const rec = store.loadTrack()[jobId];
          if (!rec || rec.finishedAt) continue;
          const ids = Array.isArray(rec.outboxIds) && rec.outboxIds.length ? rec.outboxIds : (rec.outboxId ? [rec.outboxId] : []);
          if (ids.length) {
            const rows = ids.map((id) => ctx.coreRef?.state?.getOutbox?.(id));
            if (rows.every((r) => r?.state === 'sent')) {
              store.mutateRecord(jobId, (r) => { r.sentAt = Date.now(); r.finishedAt = Date.now(); r.sendFailed = false; });
            } else if (rows.some((r) => r?.state === 'failed')) {
              const failedRow = rows.find((r) => r?.state === 'failed');
              store.mutateRecord(jobId, (r) => { r.sendFailed = true; r.finishedAt = Date.now(); });
              log(`[qq-sing] 发送失败 job=${jobId}: ${failedRow?.error ?? ''}`);
            }
            continue;
          }
          // 工程修复：交付状态不确定 / 队列被冻结的任务绝不自动重发。
          if (job.delivery_uncertain === true || job.queue_blocked === true) continue;
          const file = String(job.cover ?? '');
          if (!file || !fs.existsSync(file)) continue;
          let transport;
          try { transport = await transportParts(jobId, file); }
          catch (error) { log(`[qq-sing] 运输转换失败 job=${jobId}: ${String(error?.message ?? error)}`); continue; }
          const fresh = store.loadTrack()[jobId];
          if (!fresh || fresh.finishedAt) continue;
          const parts = transport.parts;
          const kind = transport.delivery;
          const outIds = [];
          for (let i = 0; i < parts.length; i += 1) {
            const res = ctx.enqueueOutbox(fresh.key, '', {
              kind, file: parts[i],
              name: kind === 'file' ? fileNameFor(job.song, i, parts.length) : '',
              idempotencyKey: i === 0 ? `qq-sing|${jobId}|cover` : `qq-sing|${jobId}|cover|${i}`,
              inboxId: null,
            });
            if (res?.id) outIds.push(res.id);
          }
          store.mutateRecord(jobId, (r) => {
            r.outboxId = outIds[0] ?? null;
            r.outboxIds = outIds;
            r.delivery = kind;
            r.transport = {
              delivery: kind, parts: parts.length,
              durationSeconds: transport.durationSeconds, loudness: transport.loudness,
              voiceFormat: transport.voiceFormat ?? null,
            };
          });
          log(`[qq-sing] job ${jobId} done → 发成品到 ${fresh.key}（${kind === 'file' ? 'QQ 文件' : `语音，注入音量 ${c.volumeDb >= 0 ? '+' : ''}${c.volumeDb}dB`}，${parts.length} 个 320kbps mp3）`);
          await ctx.flushOutbox();
          if (outIds.length) {
            const rows = outIds.map((id) => ctx.coreRef?.state?.getOutbox?.(id));
            if (rows.every((r) => r?.state === 'sent')) store.mutateRecord(jobId, (r) => { r.sentAt = Date.now(); r.finishedAt = Date.now(); });
            else if (rows.some((r) => r?.state === 'failed')) store.mutateRecord(jobId, (r) => { r.sendFailed = true; r.finishedAt = Date.now(); });
          }
        } else if (st === 'failed') {
          const rec = store.loadTrack()[jobId];
          if (!rec || rec.finishedAt) continue;
          const ps = publicCoverStatus(job);
          ctx.enqueueOutbox(rec.key, `《${job.song || ''}》没做成：${userFailureText(job, ps)}`, {
            idempotencyKey: `qq-sing|${jobId}|fail`, inboxId: null,
          });
          store.mutateRecord(jobId, (r) => { r.finishedAt = Date.now(); r.failed = true; });
          await ctx.flushOutbox();
        }
      }
      maybeCleanup();
    } catch (error) {
      log(`[qq-sing] tick failed: ${String(error?.message ?? error)}`);
    } finally { ticking = false; }
  }

  return tick;
}
