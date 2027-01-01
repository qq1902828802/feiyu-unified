import { backgroundTasksAllowed } from './advanced/background-gate.js';

/** 统一后台任务调度：自动套用 peakOffload 闸门，任务异常只记日志。 */
export function createBackgroundScheduler({ core, log = () => {}, owner = '', maxConcurrent = 3 } = {}) {
  const tasks = new Map();
  let stopped = false;
  let runningCount = 0;

  function every(id, intervalMs, fn, { gate = true, timeoutMs = 0 } = {}) {
    const prev = tasks.get(id);
    if (prev) clearInterval(prev.timer);
    const ms = Math.max(1000, Number(intervalMs) || 60000);
    const task = {
      timer: null,
      intervalMs: ms,
      owner: String(owner || ''),
      gate: gate !== false,
      timeoutMs: Math.max(0, Number(timeoutMs) || 0),
      skipped: 0,
      timedOut: 0,
      running: false,
      lastRunAt: 0,
      lastDoneAt: 0,
      lastOkAt: 0,
      lastError: '',
      runs: 0,
    };
    task.timer = setInterval(async () => {
      if (stopped || task.running || (task.gate && !backgroundTasksAllowed(core?.config))) return;
      if (runningCount >= Math.max(1, Number(maxConcurrent) || 1)) {
        task.skipped += 1;
        return;
      }
      task.running = true;
      runningCount += 1;
      task.lastRunAt = Date.now();
      task.runs += 1;
      const t0 = Date.now();
      let timeoutTimer = null;
      try {
        const run = Promise.resolve().then(fn);
        if (task.timeoutMs > 0) {
          await Promise.race([
            run,
            new Promise((_, reject) => {
              timeoutTimer = setTimeout(() => {
                task.timedOut += 1;
                reject(new Error(`timeout after ${task.timeoutMs}ms`));
              }, task.timeoutMs);
              timeoutTimer.unref?.();
            }),
          ]);
        } else {
          await run;
        }
        task.lastOkAt = Date.now();
        task.lastError = '';
      } catch (error) {
        task.lastError = String(error?.message ?? error);
        log(`[background:${id}] ${task.lastError}`);
      }
      finally {
        if (timeoutTimer) clearTimeout(timeoutTimer);
        task.running = false;
        runningCount = Math.max(0, runningCount - 1);
        task.lastDoneAt = Date.now();
        try { core?.perf?.record?.(`bg:${id}`, Date.now() - t0); } catch {}
      }
    }, ms);
    task.timer.unref?.();
    tasks.set(id, task);
    return () => { clearInterval(task.timer); if (tasks.get(id) === task) tasks.delete(id); };
  }

  function stop() {
    stopped = true;
    for (const { timer } of tasks.values()) clearInterval(timer);
    tasks.clear();
  }

  function status() {
    return [...tasks.entries()].map(([id, task]) => ({
      id,
      owner: task.owner,
      gate: task.gate,
      timeoutMs: task.timeoutMs,
      skipped: task.skipped,
      timedOut: task.timedOut,
      intervalMs: task.intervalMs,
      running: task.running,
      runs: task.runs,
      lastRunAt: task.lastRunAt,
      lastDoneAt: task.lastDoneAt,
      lastOkAt: task.lastOkAt,
      lastError: task.lastError,
    }));
  }

  return { every, stop, ids: () => [...tasks.keys()], status };
}
