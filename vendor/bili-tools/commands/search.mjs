// 搜索 B 站视频（带浏览器态 cookie，支持排除词）。用法: node search.mjs <关键词> [页码] [--exclude=词]
import { accountBili } from '../lib/state-paths.mjs'
import { filterSearchResults } from '../lib/search-filter.mjs'
import fs from 'node:fs'
import crypto from 'node:crypto'

const argv = process.argv.slice(2)
const kw = argv[0]
const page = Number(argv[1] ?? 1)
const excludes = []
for (let i = 2; i < argv.length; i += 1) {
  const a = argv[i]
  if (a === '--exclude' && argv[i + 1]) { excludes.push(argv[++i]); continue }
  if (a.startsWith('--exclude=')) { for (const t of a.slice('--exclude='.length).split(',')) if (t.trim()) excludes.push(t.trim()) }
}
if (!kw) { console.error('用法: node search.mjs <关键词> [页码] [--exclude=词]'); process.exit(2) }

const cred = JSON.parse(fs.readFileSync(accountBili('credentials.json'), 'utf8'))
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
const baseHeaders = { 'user-agent': UA, accept: 'application/json, text/plain, */*', 'accept-language': 'zh-CN,zh;q=0.9,en;q=0.8' }

// 匿名搜索风控主要看 cookie 是否像真实浏览器：补 buvid3/buvid4/b_nut/b_lsid/_uuid。
let buvid3 = String(cred.buvid3 ?? '')
let buvid4 = ''
try {
  const spi = await (await fetch('https://api.bilibili.com/x/frontend/finger/spi', {
    headers: { ...baseHeaders, referer: 'https://www.bilibili.com/', origin: 'https://www.bilibili.com' },
  })).json()
  if (spi?.data?.b_3) buvid3 = String(spi.data.b_3)
  if (spi?.data?.b_4) buvid4 = String(spi.data.b_4)
} catch {}
const now = Math.floor(Date.now() / 1000)
const bLsid = `${Math.floor(Math.random() * 0xffffffff).toString(16).toUpperCase().padStart(8, '0')}_${now.toString(16).toUpperCase()}`
const uuid = `${crypto.randomUUID().toUpperCase()}${Math.floor(Math.random() * 90000 + 10000)}infoc`
const cookie = [
  cred.sessdata ? `SESSDATA=${cred.sessdata}` : '',
  cred.bili_jct ? `bili_jct=${cred.bili_jct}` : '',
  buvid3 ? `buvid3=${buvid3}` : '',
  buvid4 ? `buvid4=${buvid4}` : '',
  `b_nut=${now}`,
  `b_lsid=${bLsid}`,
  `_uuid=${uuid}`,
].filter(Boolean).join('; ')
const H = { ...baseHeaders, referer: 'https://search.bilibili.com/', origin: 'https://search.bilibili.com', cookie }
const jget = async (u) => {
  const r = await fetch(u, { headers: H })
  return r.json()
}

// 优先免签 search/type（实测带完整 cookie 可用）；返回空（v_voucher 风控）时回退 WBI search/all/v2。
let d = await jget(`https://api.bilibili.com/x/web-interface/search/type?${new URLSearchParams({ search_type: 'video', keyword: kw, page: String(page) })}`)
let list = Array.isArray(d?.data?.result) ? d.data.result : []
if (!list.length) {
  try {
    const MIXIN_TAB = [46,47,18,2,53,8,23,32,15,50,10,31,58,3,45,35,27,43,5,49,33,9,42,19,29,28,14,39,12,38,41,13,37,48,7,16,24,55,40,61,26,17,0,1,60,51,30,4,22,25,54,21,56,59,6,63,57,62,11,36,20,34,44,52]
    const keyOf = (u) => u.slice(u.lastIndexOf('/') + 1, u.lastIndexOf('.'))
    const nav = await jget('https://api.bilibili.com/x/web-interface/nav')
    const raw = keyOf(nav.data?.wbi_img?.img_url ?? '') + keyOf(nav.data?.wbi_img?.sub_url ?? '')
    if (raw.length >= 64) {
      const mixin = MIXIN_TAB.map((i) => raw[i]).join('').slice(0, 32)
      const clean = (v) => String(v).replace(/[!'()*]/g, '')
      const wbi = (params) => {
        const wts = Math.round(Date.now() / 1000)
        const q = Object.keys({ ...params, wts }).sort()
          .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(clean(k === 'wts' ? wts : params[k]))}`).join('&')
        return `${q}&w_rid=${crypto.createHash('md5').update(q + mixin).digest('hex')}`
      }
      const w = await jget(`https://api.bilibili.com/x/web-interface/wbi/search/all/v2?${wbi({ keyword: kw, page, web_location: 1430654 })}`)
      const vg = (w?.data?.result ?? []).find((g) => g?.result_type === 'video')
      if (Array.isArray(vg?.data) && vg.data.length) { d = w; list = vg.data }
    }
  } catch {}
}

const { kept, removed } = filterSearchResults(list, excludes)
const exLabel = [...new Set(excludes.map((x) => String(x).trim()).filter(Boolean))].join('/')
console.log(`搜索「${kw}」 page=${page}  code=${d?.code} ${d?.message ?? ''}  结果数=${kept.length}${removed ? `（已过滤 ${removed} 条含 ${exLabel} 的结果）` : ''}`)
if (d?.code !== 0 || !kept.length) {
  const keys = Object.keys(d?.data ?? {}).join(', ') || '(空)'
  console.log(`data 的字段: ${keys}`)
  if (!list.length) console.log(JSON.stringify(d).slice(0, 400))
  else if (removed) console.log(`本页 ${list.length} 条结果全部命中排除词 ${exLabel}；可翻下一页或换关键词。`)
  process.exit(0)
}
for (const [i, r] of kept.entries()) {
  const title = String(r.title ?? '').replace(/<[^>]+>/g, '')
  console.log(`\n[${i + 1}] ${title}`)
  console.log(`    BV=${r.bvid}  UP=${r.author}  播放=${r.play}  弹幕=${r.video_review}  时长=${r.duration}  日期=${new Date((r.pubdate ?? 0) * 1000).toLocaleDateString('zh-CN')}`)
  if (r.description) console.log(`    简介: ${String(r.description).replace(/<[^>]+>/g, '').slice(0, 120)}`)
  if (r.tag) console.log(`    标签: ${String(r.tag).replace(/<[^>]+>/g, '').slice(0, 100)}`)
}
