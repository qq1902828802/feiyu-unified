import { isPeakAt } from '../model-prices.js';

/**
 * 峰时顺延后台任务：按 DeepSeek 优惠时段判定（北京时间周一至周五 9–12、14–18 为高峰，
 * 周末与法定节假日全天空闲），高峰时段不跑后台任务（用户主动消息不受影响）。
 */
export function peakOffloadActive(config, now = Date.now()) {
  if (config?.advanced?.socialV2?.cost?.peakOffload !== true) return false;
  const ms = now instanceof Date ? now.getTime() : Number(now) || Date.now();
  return isPeakAt(ms);
}

export function backgroundTasksAllowed(config, now = Date.now()) {
  if (config?.advanced?.socialV2?.engine?.mode === 'machine') return false;
  return !peakOffloadActive(config, now);
}
