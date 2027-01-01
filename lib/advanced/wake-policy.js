/**
 * 唤醒“硬直接”策略：只有真正被点名的唤醒，才允许绕过每日唤醒配额/最小间隔。
 *
 * 背景（2026-10-31 一小时样本）：
 *   · question 触发把普通群聊里的“你…吗”当成在问 AI；
 *   · 这类 reason 被当成 direct，绕过 maxWakesPerDay；
 *   · 一个群一小时 75 次唤醒，65 次 question，只有 6 次发送。
 *
 * 因此：
 *   · @ / 名字 / 拍一拍 / 私聊 / 管理员：可绕过；
 *   · question 只作为普通唤醒，不享受 direct 绕过；
 *   · unread 里的严格 direct 只认 owner / 引用自己 / 真正 @ 或叫到名字，
 *     不用宽泛的“你+疑问”启发式。
 */
const HARD_DIRECT_REASONS = new Set(['atMention', 'nameMention', 'poke', 'private', 'admin']);

export function isHardDirectWakeReason(reason) {
  const base = String(reason ?? '').split(':')[0];
  return HARD_DIRECT_REASONS.has(base);
}

