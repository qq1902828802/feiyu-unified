// Dump the whole thread under our root comment: who said what, and how it nests.
const AID = process.argv[2]
const BVID = process.argv[3]
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
// ⚠️ 楼中楼一页只给 20 条：只读第 1 页会**静默漏报**（超过 20 条时看不见）→ 翻页取全
// 2026-11-24 修：以前写死 pn<=10（最多 200 条），但热评的楼中楼动辄两三千条，
//   自己刚发的回复在**最后一页**，于是 thread 看不见它、还被误判成"没发出去"。
//   现在一直翻到「不满一页 / 空页」为止；MAX_PAGES 只是防死循环的上限（默认 400 页 = 8000 条）。
const MAX_PAGES = Math.max(1, Number(process.env.SURFCORE_THREAD_MAX_PAGES) || 400)
async function fetchAll() {
  const all = []
  let root = null
  let total = 0
  for (let pn = 1; pn <= MAX_PAGES; pn += 1) {
    const r = await fetch(`https://api.bilibili.com/x/v2/reply/reply?type=1&oid=${AID}&root=${process.argv[4]}&pn=${pn}&ps=20`, {
      headers: { 'user-agent': UA, referer: `https://www.bilibili.com/video/${BVID}/`, 'accept-language': 'zh-CN,zh;q=0.9' },
    })
    const j = await r.json()
    if (j.code !== 0) return { code: j.code, message: j.message, data: { root, replies: all }, pages: pn - 1 }
    const rs = j.data?.replies ?? []
    root = root ?? j.data?.root
    // 2026-11-25 修：B站会把被折叠/删除的那条去掉，**一页常常只回 19 条**，
    //   旧代码「不满 20 条 = 到底了」于是把第 1 页当最后一页，自己的新回复永远看不到 ✗
    //   现在以 page.count / root.rcount 为准，翻满为止；实在没有总数就翻到空页。
    if (!total) total = Number(j.data?.page?.count ?? j.data?.root?.rcount ?? 0) || 0
    all.push(...rs)
    if (!rs.length) return { code: 0, data: { root, replies: all }, pages: pn }
    if (total && all.length >= total) return { code: 0, data: { root, replies: all }, pages: pn }
  }
  return { code: 0, data: { root, replies: all }, pages: MAX_PAGES, truncated: true }
}
const d = await fetchAll()
if (d.code !== 0) { console.log(`code=${d.code} message=${d.message}`); process.exit(0) }
const root = d.data?.root
console.log(`（翻页 ${d.pages} 页${d.truncated ? ' · 已达上限，可能还有更后面的' : ''}）`)
console.log('=== 线程根（顶层评论） ===')
console.log(`  ${root.member.uname} (mid ${root.member.mid})  rpid=${root.rpid}  rcount=${root.rcount}`)
console.log(`  ${root.content.message}`)
const members = root.content?.members ?? []
if (members.length) console.log(`  @到: ${members.map((m) => `${m.uname}(mid ${m.mid})`).join(', ')}`)
console.log('')
console.log(`=== 楼中楼（${(d.data?.replies ?? []).length} 条） ===`)
for (const c of d.data?.replies ?? []) {
  const isMine = c.member.mid === root.member.mid
  console.log(`  [${isMine ? '小号' : '主号'}] ${c.member.uname}  rpid=${c.rpid}  parent=${c.parent}  ${new Date(c.ctime * 1000).toLocaleTimeString('zh-CN')}`)
  console.log(`       ${c.content.message}`)
  const m2 = c.content?.members ?? []
  if (m2.length) console.log(`       @到: ${m2.map((x) => `${x.uname}(mid ${x.mid})`).join(', ')}`)
}
console.log('')
console.log(`线程链接: https://www.bilibili.com/video/${BVID}/#reply${root.rpid}`)
