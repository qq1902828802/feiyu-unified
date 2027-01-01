/**
 * 运行时性能观测：
 * - 事件循环 lag：每 intervalMs 用 setInterval 的实际延迟量 drift，>= lagThresholdMs 记日志
 * - 具名耗时：record(name, ms)，保留 n/avg/max/last/recent，>= lagThresholdMs 也记日志
 */
export function createPerfMonitor({ log = () => {}, lagThresholdMs = 100, intervalMs = 5000 } = {}) {
  const samples = new Map();
  const longTasks = [];
  const lag = { count: 0, max: 0, last: 0, recent: [] };
  let last = Date.now();
  let timer = null;

  function record(name, ms) {
    const v = Math.max(0, Math.round(Number(ms) || 0));
    let s = samples.get(name);
    if (!s) { s = { n: 0, total: 0, max: 0, last: 0, recent: [] }; samples.set(name, s); }
    s.n += 1; s.total += v; s.last = v; if (v > s.max) s.max = v;
    s.recent.push(v); if (s.recent.length > 20) s.recent.shift();
    if (v >= lagThresholdMs) {
      longTasks.push({ at: new Date().toISOString(), name, ms: v });
      if (longTasks.length > 30) longTasks.shift();
      log(`[perf] ${name} ${v}ms`);
    }
    return v;
  }

  function start() {
    if (timer) return;
    last = Date.now();
    timer = setInterval(() => {
      const now = Date.now();
      const drift = now - last - intervalMs;
      last = now;
      if (drift >= lagThresholdMs) {
        lag.count += 1; lag.last = drift; if (drift > lag.max) lag.max = drift;
        lag.recent.push(Math.round(drift)); if (lag.recent.length > 20) lag.recent.shift();
        log(`[perf] event loop lag ${Math.round(drift)}ms`);
      }
    }, intervalMs);
    timer.unref?.();
  }

  function stop() {
    if (timer) clearInterval(timer);
    timer = null;
  }

  function stats() {
    const out = {};
    for (const [name, s] of samples) out[name] = { n: s.n, avg: Math.round(s.total / Math.max(1, s.n)), max: s.max, last: s.last, recent: s.recent };
    return { at: new Date().toISOString(), samples: out, lag, longTasks: longTasks.slice(-20) };
  }

  return { record, start, stop, stats };
}
