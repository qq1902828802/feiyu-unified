// QQ 唱歌：对外错误文案集中在这里。文案就是契约，改字等于改行为。
export const ERR = {
  targetInvalid: '点歌目标必须是当前 QQ 会话',
  disabled: '点歌功能已关闭（advanced.socialV2.sing.enabled=false）',
  rootMissing: '点歌功能未配置：advanced.socialV2.sing.root 为空',
  songEmpty: '歌名不能为空：请给我一个具体歌名（可以带歌手）',
  videoTooLong: 'video_url 太长',
  videoInvalid: 'video_url 必须是 B站视频的 BV 号、av 号、视频链接或 b23.tv 短链',
  videoPageInvalid: 'video_url 里的分P参数 p 无效',
  modeInvalid: 'mode 只能是 full（整首，默认）或 chorus（只唱第一段）',
  transposeInvalid: 'transpose 只能是 auto 或 -12..12 的整数（半音数）',
  runtimeUnavailable: '翻唱运行时不可用，请管理员检查安装配置',
  scriptUnavailable: '翻唱处理入口不可用，请管理员检查安装配置',
  busyActive: '现在还有一首歌在唱（制作中），这次不排队、不提交新任务。请用符合当前语气的自然说法回复对方：等我把这首唱完再来找我（或意思相近的话）；不要承诺新歌已经在做。',
  gpuBusy: '显卡被占用，暂时唱不了',
  submitTimeout: '提交结果不确定（30 秒未返回）；后台可能已创建任务，请核对任务记录，禁止自动重提',
  submitSpawn: '启动翻唱任务失败，请管理员检查本机运行环境',
  submitIdentity: '无法确认新点歌任务的身份；请管理员核对后台记录，禁止自动重提',
  submitConcurrent: '正在提交上一首点歌，请稍后查看进度，不要重复提交',
  jobIdInvalid: 'job id 格式不对',
  jobOtherSession: '这个任务不是这个会话点的，看不了',
  convNotQQ: '当前会话不是 QQ 会话',
};

export const quotaHour = (n) => `这个会话一小时最多点 ${n} 首，等会儿再来点吧`;
export const quotaDay = (n) => `这个会话今天已经点满 ${n} 首了，明天再唱`;
export const quotaGlobal = (n) => `现在唱歌太频繁了（一小时上限 ${n} 首），过会儿再点`;
export const queueFull = (n) => `点歌队列已满（制作中和等待共 ${n} 首），请稍后再点；未提交新任务`;
export const submitExit = (code) => `提交翻唱任务未确认成功（exit ${code}）；请管理员核对后台记录，不要自动重提`;
export const jobNotFound = (id) => `找不到这个任务：${id}`;
export const voiceUnknown = (id) => `未知唱歌音色: ${id}`;
export const voiceNotReady = (label) => `${label} 还没训好（模型或索引不存在）`;
export const previewMissing = (label) => `${label} 的试听还没生成`;
export const previewVolumeFailed = (message) => `试听音量处理失败: ${message}`;
export const transportFailed = (code, detail) => `transport parts failed (exit ${code}): ${detail}`;
export const transportTimeout = (ms) => `transport parts timed out after ${Math.round(ms / 1000)}s`;
