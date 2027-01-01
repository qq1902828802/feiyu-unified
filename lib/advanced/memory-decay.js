import { normalizeMemoryCardConfig, timeOf, DAY_MS, todayKey, CLARITY_ORDER, iso, renderMemoryCard, clamp } from './memory-card.js';

export function ownerImportant(record, cfg) {
  return record.tags.includes('owner') && record.importance >= cfg.minOwnerImportance;
}

/** 这条记忆“按人类规律”现在该有多清楚。 */
export function targetClarity(record, config = {}, now = Date.now()) {
  const cfg = normalizeMemoryCardConfig(config);
  if (record.pinned) return 'vivid';
  const ageDays = Math.max(0, (now - timeOf(record.createdAt, now)) / DAY_MS);
  const sinceSeenDays = Math.max(0, (now - timeOf(record.lastSeenAt, now)) / DAY_MS);
  // 「最初」是独立于「重要」的保护：标记为最初的记忆不会被彻底遗忘，最差保持清楚。
  const protectedInitial = record.isInitial === true;
  if (ageDays > cfg.forgetAfterDays && record.importance < 50 && !ownerImportant(record, cfg) && !protectedInitial) {
    return 'forgotten';
  }
  let retention = Number(record.importance) || 0;
  retention += Math.min(12, (Number(record.recallCount) || 0) * 2);
  if (ageDays <= cfg.recentDays) retention += 18;
  if (sinceSeenDays <= 2) retention += 8;
  const penaltyRate = ownerImportant(record, cfg) || protectedInitial ? 0.12 : (Number(cfg.decayPenaltyRate) || 0.35);
  retention -= Math.min(80, Math.max(0, ageDays - cfg.fuzzyAfterDays) * penaltyRate);
  if (ownerImportant(record, cfg) || protectedInitial) retention = Math.max(retention, 55);
  if (ageDays <= cfg.recentDays) retention = Math.max(retention, 50);
  if (retention >= 68) return 'vivid';
  if (retention >= 46) return 'clear';
  if (retention >= 24) return 'fuzzy';
  if (retention >= 12) return 'trace';
  return 'forgotten';
}

/**
 * 每日遗忘整理：每条记忆最多向目标清晰度移动一格。
 * 返回是否有变化。一次只降一档，保证「渐渐模糊」而不是一次性消失。
 */
export function applyDailyDecay(card, config = {}, now = Date.now(), { force = false, steps = 1 } = {}) {
  const cfg = normalizeMemoryCardConfig(config);
  const today = todayKey(now);
  if (!force && card.lastDecayDate === today) return false;
  const passes = Math.max(1, Math.min(30, Math.round(Number(steps)) || 1));
  let changed = false;
  for (let pass = 0; pass < passes; pass += 1) {
    let passChanged = false;
    const keep = [];
    for (const record of card.records) {
      const current = CLARITY_ORDER.includes(record.clarity) ? record.clarity : 'clear';
      const currentIndex = CLARITY_ORDER.indexOf(current);
      const target = targetClarity(record, cfg, now);
      const targetIndex = CLARITY_ORDER.indexOf(target);
      if (targetIndex > currentIndex) {
        const next = CLARITY_ORDER[currentIndex + 1];
        if (next === 'forgotten') {
          // 2026-12-08：不再硬删，改为落到 faded 并停住（默认不参与常规注入）。
          if (current === 'faded') { keep.push(record); continue; }
          record.clarity = 'faded';
          record.fadedAt = iso(now);
          card.stats.faded = (Number(card.stats.faded) || 0) + 1;
          passChanged = true;
          keep.push(record);
          continue;
        }
        record.clarity = next;
        if (next === 'faded') {
          record.fadedAt = iso(now);
          card.stats.faded = (Number(card.stats.faded) || 0) + 1;
        }
        record.decaySteps = (Number(record.decaySteps) || 0) + 1;
        passChanged = true;
      } else if (targetIndex < currentIndex) {
        // 最近被重新提到 / 重要记忆：一天恢复一档。
        record.clarity = CLARITY_ORDER[currentIndex - 1];
        passChanged = true;
      }
      keep.push(record);
    }
    card.records = keep;
    if (!passChanged) break;
    changed = true;
  }
  card.lastDecayDate = today;
  if (changed) {
    card.stats.decayed = (Number(card.stats.decayed) || 0) + 1;
    card.stats.lastDecayAt = iso(now);
    card.updatedAt = iso(now);
  }
  return changed;
}

/** 两次维护之间隔了几天（用于「DSH 关了一周」的补跑；最多 30 天）。 */
export function decayDaysBetween(fromDate, now = Date.now()) {
  if (!fromDate) return 1;
  const from = Date.parse(`${String(fromDate)}T00:00:00`);
  if (!Number.isFinite(from)) return 1;
  const days = Math.floor((now - from) / DAY_MS);
  return Math.max(1, Math.min(30, days));
}

export function needsDailyDecay(card, config = {}, now = Date.now()) {
  const cfg = normalizeMemoryCardConfig(config);
  if (card.lastDecayDate === todayKey(now)) return false;
  const hour = new Date(now).getHours();
  return hour >= cfg.dailyHour;
}

export function stepDown(record) {
  const index = CLARITY_ORDER.indexOf(record.clarity);
  if (index < 0) { record.clarity = 'clear'; return false; }
  const next = CLARITY_ORDER[index + 1];
  if (!next || next === 'forgotten') return false;
  record.clarity = next;
  record.decaySteps = (Number(record.decaySteps) || 0) + 1;
  return true;
}

/**
 * 压缩：按「不重要 → 老 → 已经模糊」的顺序一档一档降级，直到回到目标容量。
 * 永远不会动 pinned / 主人重要记忆。
 */
export function compactMemoryCard(card, config = {}, { targetRatio = 0.85, now = Date.now() } = {}) {
  const cfg = normalizeMemoryCardConfig(config);
  const currentChars = renderMemoryCard(card, { config: cfg, full: true, now }).length;
  const baseChars = cfg.maxChars > 0 ? cfg.maxChars : (cfg.warnChars > 0 ? cfg.warnChars : currentChars);
  const targetChars = Math.max(400, Math.floor(baseChars * clamp(targetRatio, 0.3, 0.95)));
  let guard = 0;
  let steps = 0;
  while (guard++ < 5000) {
    const chars = renderMemoryCard(card, { config: cfg, full: true, now }).length;
    if (chars <= targetChars) break;
    const candidates = card.records.filter((record) => !record.pinned
      && !record.isInitial
      && !(record.tags.includes('owner') && record.importance >= cfg.minOwnerImportance));
    if (!candidates.length) break;
    candidates.sort((a, b) => {
      const importance = (Number(a.importance) || 0) - (Number(b.importance) || 0);
      if (importance) return importance;
      const age = timeOf(a.createdAt, 0) - timeOf(b.createdAt, 0);
      if (age) return age;
      return CLARITY_ORDER.indexOf(a.clarity) - CLARITY_ORDER.indexOf(b.clarity);
    });
    const victim = candidates[0];
    if (victim.clarity === 'trace') {
      card.records = card.records.filter((record) => record.id !== victim.id);
      card.stats.forgotten = (Number(card.stats.forgotten) || 0) + 1;
      steps += 1;
      continue;
    }
    if (!stepDown(victim)) break;
    steps += 1;
  }
  if (steps) {
    card.stats.compacted = (Number(card.stats.compacted) || 0) + 1;
    card.stats.lastCompactionAt = iso(now);
    card.updatedAt = iso(now);
  }
  return steps;
}

