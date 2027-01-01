// QQ 唱歌：额度判断（本会话小时 → 本会话每日 → 全局小时）。
import { quotaHour, quotaDay, quotaGlobal } from './errors.js';

const HOUR = 3600 * 1000;
const DAY = 24 * HOUR;
const createdAtMs = (job) => { const t = Number(job?.created); return Number.isFinite(t) ? t * 1000 : 0; };

export function quotaError(c, jobs, target, now = Date.now()) {
  const mine = jobs.filter((j) => String(j?.target ?? '') === target);
  const mineHour = mine.filter((j) => now - createdAtMs(j) < HOUR).length;
  const mineDay = mine.filter((j) => now - createdAtMs(j) < DAY).length;
  const globalHour = jobs.filter((j) => now - createdAtMs(j) < HOUR).length;
  if (c.maxPerHourPerSession > 0 && mineHour >= c.maxPerHourPerSession) return quotaHour(c.maxPerHourPerSession);
  if (!c.dailyUnlimitedTargets.has(target) && c.maxPerDayPerSession > 0 && mineDay >= c.maxPerDayPerSession) return quotaDay(c.maxPerDayPerSession);
  if (c.maxPerHourGlobal > 0 && globalHour >= c.maxPerHourGlobal) return quotaGlobal(c.maxPerHourGlobal);
  return null;
}
