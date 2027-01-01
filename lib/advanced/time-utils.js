/** 本地日期/安静时段等时间小工具（原 purpose-engine 里被引用的三个纯函数）。 */
export function localDateKey(at = Date.now()) {
  const d = new Date(at);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function clockText(hh, mm) {
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function parseClock(value, fallback = '08:00') {
  const pick = (raw) => {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(raw ?? '').trim());
    if (!m) return null;
    const hh = Number(m[1]);
    const mm = Number(m[2]);
    if (hh > 23 || mm > 59) return null;
    return { hh, mm };
  };
  const parsed = pick(value) ?? pick(fallback) ?? { hh: 8, mm: 0 };
  return { ...parsed, text: clockText(parsed.hh, parsed.mm) };
}

function minutesOfDay(at) {
  const d = new Date(at);
  return d.getHours() * 60 + d.getMinutes();
}

export function inQuietHours(now, config = {}) {
  const start = parseClock(config.quietStart, '23:30');
  const end = parseClock(config.quietEnd, '08:30');
  if (start.text === end.text) return false;
  const s = start.hh * 60 + start.mm;
  const e = end.hh * 60 + end.mm;
  const m = minutesOfDay(now);
  return s < e ? (m >= s && m < e) : (m >= s || m < e);
}
