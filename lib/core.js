import fs from 'node:fs';
import path from 'node:path';
import { createStateStore } from './state.js';
import { createEventBus } from './bus.js';
import { publicConfig } from './config.js';
import { stateDbPath } from './paths.js';
import { normalizeUsage, priceUsage, totalTokensOf } from './model-prices.js';
import { createPerfMonitor } from './advanced/perf-monitor.js';
import { backupStateDb } from './advanced/state-backup.js';

/** 设置页在线导入数据整包时，若 state.db 无法在线合并会留下 state.db.import-pending；
 *  下次启动（或重载插件）前用它替换旧 state.db，旧库先备份到 backups/。 */
function applyPendingStateImport(dataDir) {
  const pending = path.join(dataDir, 'state.db.import-pending');
  if (!fs.existsSync(pending)) return;
  const dbFile = stateDbPath(dataDir);
  try {
    if (fs.existsSync(dbFile)) {
      const ts = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
      const backup = path.join(dataDir, 'backups', `state-before-import-${ts}.db`);
      fs.mkdirSync(path.dirname(backup), { recursive: true });
      fs.copyFileSync(dbFile, backup);
    }
    for (const suffix of ['-wal', '-shm']) { try { fs.rmSync(dbFile + suffix, { force: true }); } catch {} }
    fs.renameSync(pending, dbFile);
  } catch {}
}

function todayKey(now = Date.now()) {
  const d = new Date(now);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Unified host core. It is intentionally just an in-process coordinator:
 * no HTTP bridge, no lock file, no child daemon.
 */
export function createUnifiedCore({ ctx, config, dataDir, log = () => {}, modules = [] }) {
  const bus = createEventBus();
  applyPendingStateImport(dataDir);
  const state = createStateStore(stateDbPath(dataDir));
  const registered = [];
  const byId = new Map();
  let started = false;
  let booted = false;
  let stopping = false;
  let stateBackupTimer = null;
  let lastCounts = null;
  let lastBudget = null;
  let usageOff = null;
  const seenUsage = new Map();
  let usagePruneAt = 0;

  function usageScope(sessionId, conv) {
    if (conv) return 'qq';
    const sid = String(sessionId ?? '');
    if (sid.startsWith('session-bili-')) return 'bili';
    if (sid.startsWith('session-pet-') || sid.startsWith('session-diary-') || sid.startsWith('session-memory-review-')) return 'other';
    return '';
  }

  function ingestUsage(session, event) {
    if (!event || (event.type !== 'assistant/message' && event.type !== 'assistant/attempt')) return;
    if (!session?.id) return;
    const conv = state.getConversationBySession(session?.id);
    const scope = usageScope(session.id, conv);
    if (!scope) return; // 不是 SurfCore 管理的会话（如 DSH 主对话），不计入插件预算
    let usage = event.data?.usage;
    if (!usage && Array.isArray(event.data?.stream)) {
      for (let i = event.data.stream.length - 1; i >= 0; i -= 1) {
        if (event.data.stream[i]?.usage !== undefined) { usage = event.data.stream[i].usage; break; }
      }
    }
    if (!usage) return;
    const key = `${session.id}|${event.data?.turn ?? ''}|${event.data?.step ?? ''}|${event.seq ?? ''}`;
    if (seenUsage.has(key)) return;
    const nowMs = Date.now();
    seenUsage.set(key, nowMs);
    const buckets = normalizeUsage(usage);
    const tokens = totalTokensOf(buckets);
    if (!tokens) return;
    const at = Number(event.time) || Date.now();
    const model = String(event.data?.model ?? usage?.model ?? '');
    const priced = priceUsage(buckets, { model, at });
    const day = todayKey(at);
    const cost = Number(priced.cost?.total) || 0;
    core.budget.record(scope, { cost, tokens, day });
    if (conv) {
      try {
        const usageKey = `qq:usage:${day}:${conv.key}`;
        const prev = state.kvGet(usageKey, { cost: 0, tokens: 0 });
        state.kvSet(usageKey, { cost: Number(prev.cost || 0) + cost, tokens: Number(prev.tokens || 0) + tokens });
      } catch {}
    }
    state.appendEvent('usage/recorded', { sessionId: session.id, scope, tokens, cost, model, estimated: priced.rates?.estimated === true });
    // 清理去重集合与 events 表，避免长跑无限增长。
    if (seenUsage.size > 2000 || nowMs - usagePruneAt > 3600000) {
      usagePruneAt = nowMs;
      const cutoff = nowMs - 2 * 24 * 3600000;
      for (const [k, t] of seenUsage) if (t < cutoff) seenUsage.delete(k);
      try { state.pruneEvents(nowMs - 7 * 24 * 3600000); } catch {}
    }
  }

  const core = {
    ctx,
    config,
    dataDir,
    log,
    bus,
    state,
    version: '0.1.0',
    // 首次启动期间为 false（模块用 core/started 等所有模块就绪后再注册工具）；
    // 启动完成后为 true，热重载的模块据此直接继续注册。
    isStarted: () => booted,
    services: {
      get: (name) => {
        try { return ctx?.[name] ?? ctx?.get?.(name); } catch { return undefined; }
      },
    },
    background: { status: () => [] },
    budget: {
      today: () => todayKey(),
      usage(scope = 'total', day = todayKey()) {
        // 2026-12-31：budget.enabled=false 只表示不启用额度拦截；用量仍要记账（QQ 每日 45 元花费上限要用）。
        const rows = state.usageForDay(day);
        const wanted = scope === 'total' ? rows : rows.filter((row) => row.scope === scope);
        return wanted.reduce((acc, row) => ({ cost: acc.cost + Number(row.cost || 0), tokens: acc.tokens + Number(row.tokens || 0) }), { cost: 0, tokens: 0 });
      },
      record(scope, { cost = 0, tokens = 0, day = todayKey() } = {}) {
        state.recordUsage(day, scope, cost, tokens);
      },
      status(day = todayKey()) {
        const cfg = core.config.budget || {};
        if (cfg.enabled === false) {
          // 额度拦截关闭，但用量照实显示（记账仍在跑）
          const qq0 = core.budget.usage('qq', day);
          const bili0 = core.budget.usage('bili', day);
          const other0 = core.budget.usage('other', day);
          const total0 = { cost: qq0.cost + bili0.cost + other0.cost, tokens: qq0.tokens + bili0.tokens + other0.tokens };
          const none = { total: null, qq: null, bili: null, other: null };
          return { day, currency: 'CNY', enabled: false, usage: { total: total0, qq: qq0, bili: bili0, other: other0 }, limits: { ...none }, tokenLimits: { ...none }, ratios: { ...none }, tokenRatios: { ...none }, blocked: { total: false, qq: false, bili: false, other: false } };
        }
        const qq = core.budget.usage('qq', day);
        const bili = core.budget.usage('bili', day);
        const other = core.budget.usage('other', day);
        const total = { cost: qq.cost + bili.cost + other.cost, tokens: qq.tokens + bili.tokens + other.tokens };
        const ratio = (used, limit) => (Number(limit) > 0 ? used / Number(limit) : null);
        const limits = { total: cfg.totalCny ?? null, qq: cfg.qqCny ?? null, bili: cfg.biliCny ?? null, other: cfg.otherCny ?? null };
        const tokenLimits = { total: cfg.totalTokens ?? null, qq: cfg.qqTokens ?? null, bili: cfg.biliTokens ?? null, other: cfg.otherTokens ?? null };
        const over = (used, limit) => Number(limit) > 0 && used >= Number(limit);
        const blocked = {
          total: over(total.cost, limits.total) || over(total.tokens, tokenLimits.total),
          qq: over(qq.cost, limits.qq) || over(total.cost, limits.total) || over(qq.tokens, tokenLimits.qq) || over(total.tokens, tokenLimits.total),
          bili: over(bili.cost, limits.bili) || over(total.cost, limits.total) || over(bili.tokens, tokenLimits.bili) || over(total.tokens, tokenLimits.total),
          other: over(other.cost, limits.other) || over(total.cost, limits.total) || over(other.tokens, tokenLimits.other) || over(total.tokens, tokenLimits.total),
        };
        return { day, currency: 'CNY', enabled: true, usage: { total, qq, bili, other }, limits, tokenLimits, ratios: { total: ratio(total.cost, limits.total), qq: ratio(qq.cost, limits.qq), bili: ratio(bili.cost, limits.bili), other: ratio(other.cost, limits.other) }, tokenRatios: { total: ratio(total.tokens, tokenLimits.total), qq: ratio(qq.tokens, tokenLimits.qq), bili: ratio(bili.tokens, tokenLimits.bili), other: ratio(other.tokens, tokenLimits.other) }, blocked };
      },
    },
  };

  function moduleView(entry) {
    const detail = typeof entry.status === 'function' ? entry.status(core) : entry.status ?? null;
    return {
      id: entry.id,
      title: entry.title,
      description: entry.description ?? '',
      enabled: entry.enabled !== false,
      external: entry.external === true,
      state: entry.state === 'disabled' ? 'disabled' : (detail?.state ?? entry.state),
      error: detail?.error ?? entry.error ?? null,
      settings: entry.settings ?? [],
      status: detail,
    };
  }

  core.modules = () => registered.map(moduleView);
  core.getModule = (id) => byId.get(id) ?? null;

  core.registerModule = (module) => {
    if (!module || typeof module.id !== 'string' || !module.id) throw new Error('module.id is required');
    if (byId.has(module.id)) throw new Error(`module already registered: ${module.id}`);
    const entry = {
      ...module,
      enabled: module.enabled !== false,
      state: 'registered',
      error: null,
      _disposers: [],
    };
    registered.push(entry);
    byId.set(entry.id, entry);
    if (started) void initializeModule(entry);
    return () => {
      try { entry._disposers.splice(0).reverse().forEach((fn) => { try { fn(); } catch {} }); } catch {}
      registered.splice(registered.indexOf(entry), 1);
      byId.delete(entry.id);
    };
  };

  core.reloadModule = async (id) => {
    const entry = byId.get(id);
    if (!entry) throw new Error(`unknown module: ${id}`);
    if (!started) throw new Error('core is not started');
    for (const fn of entry._disposers.splice(0).reverse()) {
      try { await fn(); } catch (error) { core.log(`[module:${id}] reload dispose failed: ${String(error?.message ?? error)}`); }
    }
    entry.error = null;
    await initializeModule(entry);
    return { id, state: entry.state, error: entry.error };
  };

  async function initializeModule(entry) {
    if (entry.enabled === false || core.config.modules?.[entry.id]?.enabled === false) {
      entry.state = 'disabled';
      return;
    }
    entry.state = 'starting';
    const t0 = Date.now();
    try {
      if (typeof entry.init === 'function') {
        const dispose = await entry.init(core, entry);
        if (typeof dispose === 'function') entry._disposers.push(dispose);
        else if (Array.isArray(dispose)) entry._disposers.push(...dispose.filter((x) => typeof x === 'function'));
      }
      entry.state = 'ready';
      core.log(`[module:${entry.id}] init ${Date.now() - t0}ms`);
    } catch (error) {
      entry.state = 'error';
      entry.error = String(error?.message ?? error);
      core.log(`[module:${entry.id}] init failed: ${entry.error}`);
    }
  }

  /** P2-3：每日 VACUUM INTO 备份 state.db（保留 7 天）；启动时补一次，之后每 6 小时检查。 */
  const runStateBackup = () => {
    try {
      const result = backupStateDb({ dataDir, keepDays: 7 });
      if (result.ok && !result.skipped) core.log(`[state] 已备份 state.db → ${result.file}（${result.bytes} bytes）`);
      if (result.removed?.length) core.log(`[state] 已清理旧备份：${result.removed.join(', ')}`);
    } catch (error) {
      core.log(`[state] state.db 备份失败：${String(error?.message ?? error)}`);
    }
  };

  core.start = async () => {
    if (started) return core.status();
    started = true;
    for (const entry of registered) await initializeModule(entry);
    booted = true;
    core.log(`[core] started; modules=${registered.length}; dataDir=${dataDir}`);
    bus.emit('core/started', { modules: registered.map((m) => m.id) });
    try { core.perf.start(); } catch {}
    runStateBackup();
    stateBackupTimer = setInterval(runStateBackup, 6 * 3600 * 1000);
    stateBackupTimer.unref?.();
    return core.status();
  };

  core.stop = async () => {
    if (!started || stopping) return;
    stopping = true;
    try { lastCounts = state.counts(); } catch {}
    try { lastBudget = core.budget.status(); } catch {}
    for (const entry of [...registered].reverse()) {
      entry.state = 'stopping';
      for (const fn of entry._disposers.splice(0).reverse()) {
        try { await fn(); } catch (error) { core.log(`[module:${entry.id}] dispose failed: ${String(error?.message ?? error)}`); }
      }
      if (entry.enabled !== false) entry.state = 'disabled';
    }
    bus.dispose();
    if (stateBackupTimer) { clearInterval(stateBackupTimer); stateBackupTimer = null; }
    try { core.perf.stop(); } catch {}
    try { usageOff?.(); } catch {}
    usageOff = null;
    state.close();
    started = false;
    core.log('[core] stopped');
  };

  core.perf = createPerfMonitor({ log: (m) => core.log(m) });
  core.status = () => ({
    ok: true,
    version: core.version,
    started,
    dataDir,
    moduleCount: registered.length,
    modules: core.modules(),
    config: publicConfig(config),
    counts: state.closed ? (lastCounts ?? {}) : state.counts(),
    budget: state.closed ? (lastBudget ?? {}) : core.budget.status(),
    backgroundTasks: [...registered.flatMap((entry) => {
      const detail = entry.state === 'ready' && typeof entry.status === 'function'
        ? (() => { try { return entry.status(core); } catch { return null; } })()
        : null;
      return Array.isArray(detail?.backgroundTasks) ? detail.backgroundTasks : [];
    })],
    ...(core.bili?.config ? { biliConfig: core.bili.config() } : {}),
    at: Date.now(),
  });

  for (const module of modules) core.registerModule(module);
  if (typeof ctx?.on === 'function') {
    try {
      usageOff = ctx.on('session/event', (session, event) => {
        try { ingestUsage(session, event); } catch (error) { core.log(`[usage] ingest failed: ${String(error?.message ?? error)}`); }
      });
    } catch (error) {
      core.log(`[usage] listener registration failed: ${String(error?.message ?? error)}`);
    }
  }
  return core;
}
