// 复核一条评论到底有没有"公开"出去。三层：
//   [a] 视频页 HTML（服务端状态，匿名）
//   [b] reply/reply 匿名请求  ← 公开世界的视角
//   [c] reply/reply 带登录态  ← 自己的视角（对照用）
//
// 为什么要 [b] 和 [c] 对照：
//   B 站会对部分评论"假成功"——接口回 code=0、评论也确实进了库，
//   但公开接口查不到（俗称被阿瓦隆吞了，见 NOTES 8.5）。
//   只看匿名会误判成"没发出去"，只看登录态会误判成"发成功了"，两个一起看才有结论：
//     匿名✓ + 登录态✓ → 真公开
//     匿名✗ + 登录态✓ → 仅自己可见 / 审核中（state 通常不是 0）
//     匿名✗ + 登录态✗ → 真的不存在
//
// 用法: node comment-exists.mjs <rpid> <aid> [bvid] [--root <rootRpid>] [--type 1|11|17] [--referer <url>]
//   楼中楼（二级回复）请务必带 --root：它的 rpid 不是根，
//   reply/reply?root=<它> 必然 -404，旧版于是误判成「不存在」✗
//   动态底下的评论是 type=11/17，写死 type=1 也会查不到 ✗（2026-11-26 加 --type）
import { accountBili } from '../lib/state-paths.mjs'
import fs from 'node:fs'

const argv = process.argv.slice(2)
const opt = {}
const pos = []
for (let i = 0; i < argv.length; i += 1) {
  if (argv[i].startsWith('--')) {
    const v = argv[i + 1]
    if (v && !v.startsWith('--')) { opt[argv[i].slice(2)] = v; i += 1 } else opt[argv[i].slice(2)] = true
  } else pos.push(argv[i])
}
const RPID = pos[0]
const AID = pos[1]
const BVID = pos[2] && !String(pos[2]).startsWith('-') ? pos[2] : ''
const ROOT = typeof opt.root === 'string' ? opt.root : ''
const TYPE = ['11', '17'].includes(String(opt.type)) ? String(opt.type) : '1'
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
const REF = BVID ? `https://www.bilibili.com/video/${BVID}/`
  : (typeof opt.referer === 'string' ? opt.referer : 'https://www.bilibili.com/')

if (!RPID || !AID) {
  console.error('用法: node comment-exists.mjs <rpid> <aid> [bvid] [--root <rootRpid>] [--type 1|11|17] [--referer <url>]')
  process.exit(2)
}

const ANON = { 'user-agent': UA, referer: REF }
let AUTH = ANON
try {
  const cred = JSON.parse(fs.readFileSync(accountBili('credentials.json'), 'utf8'))
  AUTH = { ...ANON, cookie: `SESSDATA=${cred.sessdata}; bili_jct=${cred.bili_jct}; buvid3=${cred.buvid3}` }
} catch {}

const MAX_PAGES = Math.max(1, Number(process.env.SURFCORE_THREAD_MAX_PAGES) || 400)
const api = `https://api.bilibili.com/x/v2/reply/reply?type=${TYPE}&oid=${AID}`

/**
 * 在某个 root 的楼中楼里翻页找 rpid。
 * 2026-11-26：判据改成按 page.count 翻满 —— B站折叠一条会让一页只回 19 条，
 *   「不满 20 条就算末页」会把第 1 页当最后一页，自己的新回复永远看不到 ✗
 */
async function findInRoot(headers, root, target, maxPages = MAX_PAGES) {
  let total = 0
  for (let pn = 1; pn <= maxPages; pn += 1) {
    const r = await fetch(`${api}&root=${root}&ps=20&pn=${pn}`, { headers })
    const j = await r.json()
    if (j.code !== 0) return { code: j.code, message: j.message, pn }
    const list = j.data?.replies ?? []
    const hit = list.find((x) => String(x.rpid) === String(target))
    if (hit) return { pn, hit, total }
    if (!total) total = Number(j.data?.page?.count ?? j.data?.root?.rcount ?? 0) || 0
    if (!list.length) return { pn, miss: true, total }
    if (total && pn * 20 >= total) return { pn, miss: true, total }
  }
  return { pn: maxPages, miss: true, total, truncated: true }
}

// ── [a] 视频页 HTML ────────────────────────────────────────────
if (BVID) {
  try {
    const a = await fetch(`https://www.bilibili.com/video/${BVID}/`, {
      headers: { ...ANON, 'accept-language': 'zh-CN,zh;q=0.9' },
    })
    const html = await a.text()
    console.log(`[a] 视频页 HTTP ${a.status}，${html.length} 字节；包含 rpid: ${html.includes(RPID) ? '是' : '否'}`)
  } catch (e) {
    console.log(`[a] 视频页取不到：${e.message}`)
  }
} else {
  console.log('[a] 没给 bvid，跳过视频页检查')
}

// ── 楼中楼复核（带 --root 时走这条）──────────────────────────
if (ROOT && String(ROOT) !== String(RPID)) {
  const got = await findInRoot(AUTH, ROOT, RPID)
  if (got.code) {
    console.log(`\n[b] 翻页中途 code=${got.code}（第 ${got.pn} 页）—— 结论存疑，过会儿再查`)
    process.exit(0)
  }
  if (got.hit) {
    console.log(`\n[b] 楼中楼第 ${got.pn} 页找到 ✓  state=${got.hit.state}（0=正常公开；17=仅自己可见/审核中）`)
    console.log(`    作者 ${got.hit.member?.uname} (mid ${got.hit.mid})`)
    console.log(`    正文 ${String(got.hit.content?.message ?? '').slice(0, 80)}`)
    console.log(`    父级 root=${ROOT}`)
  } else {
    console.log(`\n[b] 翻了 ${got.pn} 页都没有 rpid=${RPID} → 这条回复真的不在（或已被删 / 被吞）`)
  }

  const anon = got.hit ? await findInRoot(ANON, ROOT, RPID, got.pn) : { miss: true }
  console.log(`\n[匿名] ${anon.hit ? `可见 ✓ state=${anon.hit.state}` : '看不到（可能是缓存/风控；隔几分钟再查）'}`)
  if (!got.hit) process.exit(0)
  const ok = got.hit.state === 0 && !!anon.hit
  console.log(`\n=== 结论：${
    ok ? '✅ 真公开（登录态 + 匿名都能看到）'
      : got.hit.state !== 0 ? '⚠️ 被吞（state≠0：仅自己可见/审核中）'
        : '❓ 登录态可见、匿名暂不可见（隔几分钟再查）'
  } ===`)
  process.exit(0)
}

// ── [b] 顶层评论：reply/reply?root=<rpid> ──────────────────────
const bres = await fetch(`${api}&root=${ROOT || RPID}&pn=1&ps=20`, { headers: ANON })
const bd = await bres.json()
console.log(`\n[b] reply/reply HTTP ${bres.status} code=${bd.code} message=${bd.message}`)
const bRoot = bd.code === 0 ? bd.data?.root : null
if (bRoot) {
  console.log(`    根评论存在 ✓  ${bRoot.member?.uname}: ${String(bRoot.content?.message ?? '').slice(0, 90)}`)
  console.log(`    rpid=${bRoot.rpid}  state=${bRoot.state}  ctime=${new Date(bRoot.ctime * 1000).toLocaleString('zh-CN')}`)
} else {
  console.log('    （这条不是顶层评论，接口不会回根 —— 楼中楼请带 --root）')
}

// ── [d] 主列表里找（匿名，按时间倒序翻前几页）──────────────────
let foundInMain = null
try {
  for (let pn = 1; pn <= 3 && !foundInMain; pn += 1) {
    const r = await fetch(`https://api.bilibili.com/x/v2/reply?type=${TYPE}&oid=${AID}&pn=${pn}&ps=20&sort=2`, { headers: ANON })
    const rd = await r.json()
    const list = rd.data?.replies ?? []
    if (!list.length) break
    const hit = list.find((x) => String(x.rpid) === String(RPID))
    if (hit) foundInMain = hit
  }
} catch (e) {
  console.log(`\n[d] 跳过：${e.message}`)
}
if (foundInMain) {
  console.log(`\n[d] 主列表里找到 ✓  state=${foundInMain.state}  like=${foundInMain.like}`)
  console.log(`\n=== 结论：✅ 真公开（主列表匿名可见）===`)
  process.exit(0)
}

// ── [c] 带登录态的对照 ────────────────────────────────────────
let cRoot = null
try {
  const c = await fetch(`${api}&root=${ROOT || RPID}&pn=1&ps=20`, { headers: AUTH })
  const cd = await c.json()
  cRoot = cd.code === 0 ? cd.data?.root : null
  if (cRoot) {
    console.log(`\n[c] 带登录态可见 ✓  state=${cRoot.state}（0=正常公开；17=仅自己可见/审核中）`)
  } else {
    console.log('\n[c] 登录态也查不到')
  }
} catch (e) {
  console.log(`\n[c] 跳过：${e.message}`)
}

const verdict = (bRoot || cRoot)
  ? (bRoot && String(bRoot.state) === '0' ? '✅ 真公开：匿名和登录态都能看到'
    : (bRoot || cRoot)?.state === 0 ? '❓ 只在一侧可见，隔几分钟再查'
      : '⚠️ 仅自己可见 / 审核中：登录态能看到、匿名看不到（被"假成功"吞了）')
  : '❌ 不存在：两种身份都查不到；如果是楼中楼，请带 --root <它挂的那条> 再查'
console.log(`\n=== 结论：${verdict} ===`)