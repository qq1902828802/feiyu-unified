// QQ 唱歌：对外状态投影（给模型看的 JSON 字段/文案）。
// publicCoverStatus 只依赖 job 对象，不碰文件系统。
export function publicCoverStatus(job) {
  const status = String(job?.status ?? 'unknown');
  const uncertain = job.delivery_uncertain === true;
  const hold = job.quality_hold === true;
  const stage = /^[a-z_]{1,50}$/.test(String(job.stage ?? '')) ? job.stage : undefined;
  const out = {
    job: job.id, song: job.song || '', mode: job.mode, status, stage,
    sourceKind: job.source_kind === 'bilibili' ? 'bilibili' : 'netease',
    sent: job.send_ok === true,
    noSend: job.no_send === true,
    cacheHit: job.cache_hit === true,
    qualityHold: hold, deliveryUncertain: uncertain,
    retryProhibited: uncertain || job.retry_prohibited === true,
    statusHuman: uncertain ? '发送结果待核实，禁止重发' : hold ? '质量检查暂停，需管理员复核'
      : ({ queued: '排队中', running: '正在进行高质量处理', done: '制作完成', failed: '处理未完成' }[status] || '状态待核实'),
  };
  if (uncertain) out.error = '发送可能已受理或已发出，尚未回读确认；请管理员核对当前会话，禁止自动重发。';
  else if (job.failure_type === 'NeedsReview') {
    out.error = '网易云没选到可用的无损版本（歧义/无版权/无可用音源）；直接走B站搜索兜底（用 bili_search 选视频后带 video_url 重调 qq_sing）。';
  }
  else if (job.failure_type === 'BilibiliSourceError') out.error = '指定B站视频的访问、完整音轨或解码检查未通过；未继续制作，请检查链接、分P或视频访问限制。';
  else if (job.failure_type === 'SourceError') out.error = '未取得通过校验的无损音源，已暂停；不会改用低音质来源。';
  else if (job.failure_type === 'DeliveryHeld') out.error = '成品交付检查未通过，已保留母带；请管理员检查，勿自动重发。';
  else if (stage === 'queue_expired') out.error = '排队等待已达到上限，尚未启动制作或发送；请稍后重新点歌。';
  else if (job.queue_blocked === true) out.error = '监督进程清理结果待核实，队列已暂停；请管理员检查，禁止自动重放任务。';
  else if (status === 'failed') out.error = '高质量任务未完成；请管理员查看本地诊断，不要自动重提。';
  else if (status === 'done' && job.send_ok !== true) out.error = job.no_send === true ? '仅制作测试，没有请求发送。' : '成品已生成，但尚未确认发送成功。';
  if (job.selfcheck && Array.isArray(job.selfcheck.issues) && job.selfcheck.issues.length) {
    out.selfcheck = { passed: job.selfcheck.passed !== false, issues: job.selfcheck.issues.slice(0, 5).map((x) => ({ kind: x.kind, line: x.line, time: x.time, detail: x.detail })) };
  }
  if (job.cache_hit === true && status !== 'failed') out.statusHuman = '已复用校验通过的完整成品，等待发送确认';
  if (job.send_ok === true) out.statusHuman = '已发送并回读确认';
  return out;
}

/**
 * status 工具对外返回：publicCoverStatus + track 记录覆盖 + queued 的排队位置。
 * allJobs 只在 job.status==='queued' 时需要（调用方传 recentJobs 的结果）。
 */
export function buildStatusView(job, rec, allJobs = null) {
  const out = publicCoverStatus(job);
  if (rec?.sentAt) { out.sent = true; out.statusHuman = '已发送'; delete out.error; }
  if (job.status === 'queued') {
    const all = (allJobs ?? []).filter((j) => j?.status === 'queued' || j?.status === 'running');
    const queued = all.filter((j) => j.status === 'queued');
    out.queuePosition = queued.findIndex((j) => j.id === job.id) + 1 || null;
    out.runningCount = all.filter((j) => j.status === 'running').length;
  }
  if (rec?.sendFailed) {
    out.sent = false;
    out.statusHuman = '成品已生成，但发送失败';
    out.error = '成品已生成但发送未成功；请管理员检查，勿自动重发。';
  }
  return out;
}
