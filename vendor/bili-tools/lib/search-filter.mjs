/** 按关键词过滤搜索结果：标题（去掉高亮标签后）或 UP 主包含任一词就剔除。 */
export function filterSearchResults(list, excludes = []) {
  const terms = (Array.isArray(excludes) ? excludes : [excludes])
    .map((x) => String(x ?? '').trim().toLowerCase())
    .filter(Boolean)
  const rows = Array.isArray(list) ? list : []
  if (!terms.length) return { kept: rows, removed: 0 }
  const hit = (text) => {
    const t = String(text ?? '').toLowerCase()
    return terms.some((term) => t.includes(term))
  }
  const kept = rows.filter((r) => !hit(String(r?.title ?? '').replace(/<[^>]+>/g, '')) && !hit(r?.author))
  return { kept, removed: rows.length - kept.length }
}
