// 当天"评分账"（2026-10-21 加，为「每天一条动态」服务）
//
// 为什么单独一个文件：分享只看第一名且过没过线；动态要的是**当天评分最高的那条**，
//   哪怕它没到分享阈值（13）—— 所以得把每次打分都记下来，而不是只记发出去的。
//
// 数据：~/.dsh/surfcore/bili/scores.json
//   { "2026-10-21": [ { bv, score, reason, title, at } ] }
// 同一天同一个 BV 重复打分 → 取**最高分**（不重复堆条目 ✓）
import { accountBili, biliState, biliStateDir } from './state-paths.mjs'
import { readWatchHistory } from './watch-history.mjs'
import fs from 'node:fs'
import path from 'node:path'

const HOME = process.env.USERPROFILE || process.env.HOME || '.'
export const FILE = biliState('scores.json')
export const today = () => new Date().toLocaleDateString('sv-SE')

/**
 * 这条 BV 到底怎么看的：'full'（真抽帧深读）/ 'meta'（只读文字）/ ''（没记录）。
 *
 * 为什么要记进评分（2026-11-28）：scheduler 第 3 步本来就用 `debrief --no-frames`
 * 浅筛全部候选，第 4.9 步才要求「深读过的每条记分」。但 score 工具完全不查观看记录，
 * 于是「只看标题和简介」的也能打 14 分，混进当天最高分去发动态 —— 评分卡里
 * 「信息密度/表达质量」这两项根本没依据。记下 mode 就能事后分清哪条是真的看过。
 */
export function watchModeOf(bv) {
  try {
    const list = readWatchHistory({ limit: 200 })?.items
      ?? readWatchHistory({ limit: 200 }) ?? []
    const hits = (Array.isArray(list) ? list : []).filter((x) => x && x.bvid === bv)
    if (!hits.length) return ''
    // 有任意一次真深读就算 full（同一 BV 可能先浅后深）
    if (hits.some((x) => x.mode === 'full' || x.mode === 'frames')) return 'full'
    return 'meta'
  } catch {
    return ''
  }
}

export function loadScores() {
  try { return JSON.parse(fs.readFileSync(FILE, 'utf8')) } catch { return {} }
}

export function saveScores(all) {
  try {
    fs.mkdirSync(path.dirname(FILE), { recursive: true })
    fs.writeFileSync(FILE, JSON.stringify(all, null, 2) + '\n')
  } catch {}
}

/** 记一次打分（同 BV 同日取最高）。mode 记下这条是真深读还是只读了文字。 */
export function recordScore({ bv, score, reason = '', title = '', mode }) {
  const all = loadScores()
  const day = today()
  const list = Array.isArray(all[day]) ? all[day] : []
  const watchMode = mode ?? watchModeOf(bv)
  const prev = list.find((x) => x.bv === bv)
  if (prev) {
    if (Number(score) > Number(prev.score ?? 0)) {
      Object.assign(prev, { score: Number(score), reason, at: new Date().toISOString(), mode: watchMode || prev.mode || '' })
    } else if (!prev.mode && watchMode) {
      prev.mode = watchMode   // 后来补了深读：即使分数没涨也把证据补上
    }
  } else {
    list.push({
      bv,
      score: Number(score),
      reason: String(reason ?? '').slice(0, 120),
      title: String(title ?? '').slice(0, 120),
      at: new Date().toISOString(),
      mode: watchMode || '',
    })
  }
  all[day] = list
  // 只留最近 14 天，别把文件养大
  const keep = Object.keys(all).sort().slice(-14)
  const trimmed = {}
  for (const k of keep) trimmed[k] = all[k]
  saveScores(trimmed)
  return trimmed[day]
}

/** 今天的全部评分（按分数从高到低） */
export function todayScores() {
  const list = loadScores()[today()]
  return Array.isArray(list) ? [...list].sort((a, b) => Number(b.score) - Number(a.score)) : []
}

/**
 * 今天评分最高的那条（没有就 null）。
 *
 * 优先挑**真深读过**的（2026-11-28）：动态里那句「今天评分最高的视频」要能站得住，
 * 而只读了标题就打的 18 分和一个真看完的 15 分不是一个东西。只有当天完全没有
 * 深读记录时才退回全表，免得因此发不出动态。
 */
export function bestToday() {
  const list = todayScores()
  if (!list.length) return null
  const deep = list.filter((x) => x.mode === 'full')
  return (deep.length ? deep : list)[0] ?? null
}
