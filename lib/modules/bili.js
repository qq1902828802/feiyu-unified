import fs from 'node:fs';
import path from 'node:path';
import { registerBiliTools, runBili } from './bili-tools.js';
import { createDshAdapter } from '../adapters/dsh.js';
import { createBiliShareScheduler } from '../advanced/bili-share-scheduler.js';
import { backgroundTasksAllowed } from '../advanced/background-gate.js';
import { createBackgroundScheduler } from '../background-scheduler.js';
import { createBiliDynamicsSync } from '../advanced/bili-dynamics.js';
import { createDeferredToolRegistrar } from '../advanced/deferred-tools.js';
import { resolveBiliMemoryPath, biliConfigPath, currentCharacterPath, dataPath } from '../paths.js';
import { getConfig, getModuleConfig, getBiliConfig } from '../config-access.js';
import { readBiliKv, writeBiliKv, biliStateSubdir } from '../advanced/bili-state.js';

function readJson(file, fallback = null) {
  try {
    let text = fs.readFileSync(file, 'utf8');
    if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
    return JSON.parse(text);
  } catch { return fallback; }
}

export function createBiliModule() {
  let config = null;
  let memory = null;
  let error = null;
  let toolDisposers = [];
  let toolReg = null;
  let toolsOff = null;
  let dsh = null;
  let schedulerBusy = false;
  let shareScheduler = null;
  let dynamicsSync = null;
  let listenerTimer = null;
  let listenerBusy = false;
  let interactBusy = false;
  let background = null;

  function minuteOf(hhmm) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm ?? '').trim());
    return m ? Number(m[1]) * 60 + Number(m[2]) : NaN;
  }
  function inWindow(nowMin, start, end) {
    const s = minuteOf(start), e = minuteOf(end);
    if (!Number.isFinite(s) || !Number.isFinite(e)) return false;
    return s <= e ? (nowMin >= s && nowMin < e) : (nowMin >= s || nowMin < e);
  }
  function dayKey(d = new Date()) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
  function biliMemoryBlock(core) {
    let mem = '';
    let growth = '';
    try { mem = String(core.memory?.getMemoryPrompt?.(1500, 'bili') || '').trim(); } catch {}
    try { growth = String(core.memory?.getBiliGrowthContext?.(5, 600) || '').trim(); } catch {}
    return [mem, growth ? `【B站见闻】\n${growth}` : ''].filter(Boolean).join('\n\n');
  }

  function activeBiliMemoryFile(core) {
    try {
      const current = readJson(currentCharacterPath(core.dataDir), null);
      const id = String(core.memory?.active?.()?.id || current?.id || '').trim();
      return resolveBiliMemoryPath(core.dataDir, id);
    } catch {}
    return dataPath(core.dataDir, 'bili-memory.json');
  }

  function randInt(min, max) { return Math.floor(Math.random() * (max - min + 1)) + min; }

  /** 每日动态的随机时间窗口（支持跨午夜）：返回 { cycleKey, startMs, endMs } 或 null。 */
  function dailyDynamicWindow(now, dynamics) {
    const startMin = minuteOf(dynamics?.windowStart ?? '18:00');
    const endMin = minuteOf(dynamics?.windowEnd ?? '07:00');
    if (!Number.isFinite(startMin) || !Number.isFinite(endMin) || startMin === endMin) return null;
    const nowMin = now.getHours() * 60 + now.getMinutes();
    const at = (base, min) => { const d = new Date(base); d.setHours(Math.floor(min / 60), min % 60, 0, 0); return d; };
    let start, end;
    if (startMin < endMin) {
      if (nowMin < startMin || nowMin >= endMin) return null;
      start = at(now, startMin); end = at(now, endMin);
    } else if (nowMin >= startMin) {
      start = at(now, startMin); end = at(now, endMin); end.setDate(end.getDate() + 1);
    } else if (nowMin < endMin) {
      end = at(now, endMin); start = at(now, startMin); start.setDate(start.getDate() - 1);
    } else return null;
    return { cycleKey: dayKey(start), startMs: start.getTime(), endMs: end.getTime() };
  }

  function ensureDailyDynamicPlan(core, win, dynamics) {
    const key = `bili:dailyDynamic:plan:${win.cycleKey}`;
    const existing = readBiliKv(core, key, null);
    if (existing && existing.cycleKey === win.cycleKey && Array.isArray(existing.times)) return { key, plan: existing };
    const min = Math.max(1, Math.min(10, Math.round(Number(dynamics?.minPerDay) || 1)));
    const max = Math.max(min, Math.min(10, Math.round(Number(dynamics?.maxPerDay) || 3)));
    const count = randInt(min, max);
    const times = Array.from({ length: count }, () => Math.floor(win.startMs + Math.random() * (win.endMs - win.startMs))).sort((a, b) => a - b);
    const plan = { cycleKey: win.cycleKey, count, times, sent: 0 };
    writeBiliKv(core, key, plan);
    return { key, plan };
  }

  function ensureShareDynamicPlan(core, now) {
    const dk = dayKey(now);
    const key = `bili:shareDynamic:plan:${dk}`;
    const existing = readBiliKv(core, key, null);
    if (existing && existing.date === dk) return { key, plan: existing };
    const end = new Date(now); end.setHours(23, 59, 0, 0);
    const from = now.getTime() + 60000;
    const at = Math.floor(from + Math.random() * Math.max(0, end.getTime() - from));
    const plan = { date: dk, at, sent: false };
    writeBiliKv(core, key, plan);
    return { key, plan };
  }

  function createShareMemory(core) {
    const usedKey = 'bili:share:used';
    function entries() {
      const m = readJson(activeBiliMemoryFile(core), null);
      return Array.isArray(m?.entries) ? m.entries : [];
    }
    return {
      pickShareCard({ slotIndex = 0, dateKey = '' } = {}) {
        const used = Array.isArray(readBiliKv(core, usedKey, [])) ? readBiliKv(core, usedKey, []) : [];
        const fresh = entries().filter((e) => e && e.shareable === true && (e.url || e.bvid || e.title) && !used.some((u) => u.id === e.id));
        if (!fresh.length) return null;
        return fresh[(Number(slotIndex) + String(dateKey).length) % fresh.length];
      },
      recordShare(id, slotKey) {
        const used = Array.isArray(readBiliKv(core, usedKey, [])) ? readBiliKv(core, usedKey, []) : [];
        const cutoff = Date.now() - 6 * 86400000;
        used.push({ id, slotKey, at: Date.now() });
        writeBiliKv(core, usedKey, used.filter((u) => Number(u.at) >= cutoff));
      },
      refresh: async () => {},
    };
  }

  // 每天用 session-bili-YYYY-MM-DD；第一次用到新一天时，把上一段按日会话归档。
  async function ensureDailySession(core, now) {
    const sessionId = `session-bili-${dayKey(now)}`;
    await dsh.ensureSession({
      sessionId,
      workspacePath: dataPath(core.dataDir, 'agents', 'bili'),
      workspaceTitle: 'B站生物钟',
      agentPreset: 'surfcore-bili',
    });
    let prev = String(readBiliKv(core, 'bili:dailySessionId', '') || '');
    if (!prev) {
      const yesterday = new Date(now);
      yesterday.setDate(yesterday.getDate() - 1);
      prev = `session-bili-${dayKey(yesterday)}`;
    }
    if (prev !== sessionId) {
      try {
        const wc = core.ctx?.workspaceController ?? core.ctx?.get?.('workspaceController');
        if (wc?.archiveSession) {
          await wc.archiveSession({ sessionId: prev });
          core.log(`[bili] archived old daily session ${prev}`);
        }
      } catch (err) {
        core.log(`[bili] archive old daily session failed ${prev}: ${String(err?.message ?? err)}`);
      }
    }
    writeBiliKv(core, 'bili:dailySessionId', sessionId);
    return sessionId;
  }

  async function checkSchedule(core) {
    if (schedulerBusy || !dsh || !config || getBiliConfig(core, 'scheduler.enabled') !== true) return false;
    if (!backgroundTasksAllowed(core.config)) return false;
    if (core.config?.budget?.enabled !== false && core.budget?.status?.().blocked?.bili) return false;
    const now = new Date();
    const nowMin = now.getHours() * 60 + now.getMinutes();
    const windows = Array.isArray(config.night?.windows) ? config.night.windows : [];
    const minGap = Math.max(0, Number(config.night?.minGapMin) || 0) * 60000;
    const maxWakesPerDay = Math.max(0, Number(config.night?.maxWakesPerDay) || 0);
    const skipChance = Math.min(1, Math.max(0, Number(config.night?.skipChance) || 0));
    const maxVideos = Math.max(1, Number(config.night?.maxVideos) || 3);
    const dayTotalKey = `bili:schedule:${dayKey(now)}:total`;
    const dayTotal = Number(readBiliKv(core, dayTotalKey, 0)) || 0;
    if (maxWakesPerDay > 0 && dayTotal >= maxWakesPerDay) return false;
    const lastAt = Number(readBiliKv(core, 'bili:schedule:lastAt', 0)) || 0;
    if (minGap && Date.now() - lastAt < minGap) return false;
    for (const win of windows) {
      if (!inWindow(nowMin, win.start, win.end)) continue;
      const key = `bili:schedule:${dayKey(now)}:${win.start}-${win.end}`;
      const used = Number(readBiliKv(core, key, 0)) || 0;
      const maxWakes = Math.max(1, Number(win.wakes) || 1);
      if (used >= maxWakes) continue;
      const skipKey = `bili:schedule:${dayKey(now)}:${win.start}-${win.end}:skip`;
      if (skipChance > 0 && !readBiliKv(core, skipKey, false) && Math.random() < skipChance) {
        writeBiliKv(core, skipKey, true);
        writeBiliKv(core, key, used + 1);
        core.log(`[bili] skipped window ${win.start}-${win.end} by skipChance`);
        continue;
      }
      schedulerBusy = true;
      try {
        const sessionId = await ensureDailySession(core, now);
        const alignment = core.memory?.getAlignmentText?.('bili', 4000) || '';
        const mem = biliMemoryBlock(core);
        const taHint = readBiliKv(core, 'bili:commentPauseDay', '') === dayKey(now)
          ? '（今天评论已因 state=17 暂停，不要发评论）'
          : '看到想接的热评可以顺手用 bili_act（method=bili_comment）搭话（带 root/parent 和 ta），不用特意用完额度；其余浏览用只读工具。';
        await dsh.prompt(sessionId, `${alignment ? `【身份对齐】\n${alignment}\n\n` : ''}${mem ? `【长期记忆】\n${mem}\n\n` : ''}现在是 B站自主浏览时间（${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}）。请结合角色人设与长期记忆，用可用的 B站工具看看感兴趣的内容（本轮最多初筛 ${maxVideos} 条），并用一句话记录你看到了什么。看完后调用 bili_growth_note 记录 1～2 条见闻/成长卡（theme 选审美/情感/生活/价值观/表达，text 写自己的感触或想法，带上 bvid/title/up）；只记感受/观点，不记教程或专业知识；没有感触就不记。${taHint}`);
        writeBiliKv(core, key, used + 1);
        writeBiliKv(core, dayTotalKey, dayTotal + 1);
        writeBiliKv(core, 'bili:schedule:lastAt', Date.now());
        core.log(`[bili] scheduler woke window ${win.start}-${win.end}`);
        return true;
      } catch (err) {
        core.log(`[bili] scheduler wake failed: ${String(err?.message ?? err)}`);
        return false;
      } finally {
        schedulerBusy = false;
      }
    }
    return false;
  }

  async function promptBiliListener(core, kind, text) {
    try {
      if (kind === '评论回复' && readBiliKv(core, 'bili:commentPauseDay', '') === dayKey(new Date())) {
        core.log('[bili] listener skip: comment paused today (state=17)');
        return;
      }
      const sessionId = 'session-bili-listen';
        await dsh.ensureSession({ sessionId, workspacePath: dataPath(core.dataDir, 'agents', 'bili'), workspaceTitle: 'B站监听', agentPreset: 'surfcore-bili' });
      let prompt;
      if (kind === '评论回复') {
        const replyDaily = Math.max(1, Number(config?.limits?.replyDaily) || 10);
        prompt = [
          '【有人找你】B站有人回复 / @ 你了：',
          String(text ?? '').slice(0, 6000),
          '',
          '按规则处理（直接做，不用等我说话）：',
          '1) 先用 bili_read（method=bili_comment_digest，hours 24）把积压的一起看',
          '2) 只回「一两句能答清的提问 + 轻互动」，一条收住；吵架 / 要隐私 / 要你代表主人承诺 → 不回',
          `3) 主人和其他人都回：用 bili_act（method=bili_comment）带 root / parent + auto（不要带 ta），每天最多 ${replyDaily} 条`,
          '4) 这一批处理完就停',
        ].join('\n');
      } else {
        prompt = `【B站${kind}监听】收到新的${kind}内容，请判断是否需要回应，并调用相应 B站工具。\n${String(text ?? '').slice(0, 6000)}`;
      }
      const mem = biliMemoryBlock(core);
      await dsh.prompt(sessionId, `${mem ? `【长期记忆】\n${mem}\n\n` : ''}${prompt}`);
      core.log(`[bili] listener ${kind} delivered`);
    } catch (err) { core.log(`[bili] listener deliver failed: ${String(err?.message ?? err)}`); }
  }

  async function listenerTick(core) {
    if (listenerBusy || !config || !dsh) return;
    if (!backgroundTasksAllowed(core.config)) return;
    if (core.config?.budget?.enabled !== false && core.budget?.status?.().blocked?.bili) return;
    if (config.interact?.enabled !== true) return;
    const l = config.listen ?? {};
    const now = Date.now();
    listenerBusy = true;
    try {
      if (l.comment === true) {
        const last = Number(readBiliKv(core, 'bili:listen:comment:lastRun', 0)) || 0;
        const interval = Math.max(60, Number(l.commentIntervalSec) || 300) * 1000;
        if (now - last >= interval) {
          writeBiliKv(core, 'bili:listen:comment:lastRun', now);
          const since = Number(readBiliKv(core, 'bili:listen:comment:since', Math.floor((now - interval) / 1000))) || Math.floor((now - interval) / 1000);
          const r = await runBili(core, ['comment-await', '--minutes', '1', '--interval', '60', '--quiet', '--since', String(since)]);
          writeBiliKv(core, 'bili:listen:comment:since', Math.floor(Date.now() / 1000));
          if (String(r.out ?? '').includes('COMMENT_HIT')) await promptBiliListener(core, '评论回复', r.out);
        }
      }
      if (l.dm === true) {
        const last = Number(readBiliKv(core, 'bili:listen:dm:lastRun', 0)) || 0;
        if (now - last >= 300000) {
          writeBiliKv(core, 'bili:listen:dm:lastRun', now);
          const cli = ['dm-await', '--once', '--json'];
          if (l.dmScope !== 'owner') cli.push('--any');
          const r = await runBili(core, cli);
          const out = String(r.out ?? '');
          if (out.includes('DM_HIT') || /"hit"\s*:\s*true/.test(out)) await promptBiliListener(core, '私信', out);
        }
      }
      if (l.live === true && l.liveRoom) {
        const last = Number(readBiliKv(core, 'bili:listen:live:lastRun', 0)) || 0;
        if (now - last >= 60000) {
          writeBiliKv(core, 'bili:listen:live:lastRun', now);
          const r = await runBili(core, ['danmaku-await', '--room', String(l.liveRoom), '--timeout', '60']);
          if (String(r.out ?? '').includes('AWAIT_HIT')) await promptBiliListener(core, '直播弹幕', r.out);
        }
      }
    } catch (err) {
      core.log(`[bili] listener tick failed: ${String(err?.message ?? err)}`);
    } finally {
      listenerBusy = false;
    }
  }

  async function interactTick(core, now = new Date()) {
    if (interactBusy || !dsh || !config) return false;
    if (!backgroundTasksAllowed(core.config)) return false;
    if (core.config?.budget?.enabled !== false && core.budget?.status?.().blocked?.bili) return false;
    if (config.interact?.enabled !== true) return false;
    interactBusy = true;
    try {
      const nowMs = now.getTime();

      // 每日动态：18:00–07:00 随机 1–3 条，普通文字动态（自由发挥，不分四类）。
      if (config.dynamics?.enabled === true) {
        const win = dailyDynamicWindow(now, config.dynamics);
        if (win) {
          const { key, plan } = ensureDailyDynamicPlan(core, win, config.dynamics);
          if (plan.sent < plan.count && nowMs >= plan.times[plan.sent]) {
            const sessionId = await ensureDailySession(core, now);
            const alignment = core.memory?.getAlignmentText?.('bili', 4000) || '';
            const mem = biliMemoryBlock(core);
            await dsh.prompt(sessionId, `${alignment ? `【身份对齐】\n${alignment}\n\n` : ''}${mem ? `【长期记忆】\n${mem}\n\n` : ''}【每日动态】今天第 ${plan.sent + 1}/${plan.count} 条 —— 现在是随机挑的发布点。用 bili_act（method=bili_dynamic）发一条普通文字动态（action: post，先 confirm=false dry，再 confirm=true）；内容自由发挥，不分类别，不要 Markdown。`);
            plan.sent += 1;
            writeBiliKv(core, key, plan);
            core.log(`[bili] daily dynamic prompt ${plan.sent}/${plan.count}`);
            return true;
          }
        }
      }

      // B站动态分享：每天 1 条，随机时间。
      if (config.share?.enabled === true) {
        const { key, plan } = ensureShareDynamicPlan(core, now);
        if (!plan.sent && nowMs >= plan.at) {
          const sessionId = await ensureDailySession(core, now);
          const alignment = core.memory?.getAlignmentText?.('bili', 4000) || '';
          const mem = biliMemoryBlock(core);
          await dsh.prompt(sessionId, `${alignment ? `【身份对齐】\n${alignment}\n\n` : ''}${mem ? `【长期记忆】\n${mem}\n\n` : ''}【动态分享】每天 1 条随机时间的 B站动态分享 —— 用 bili_act（method=bili_share_dynamic）把一条你觉得值得分享的视频发到自己的 B站动态（先 dry 再 go，1 条即可）。`);
          plan.sent = true;
          writeBiliKv(core, key, plan);
          core.log('[bili] share dynamic prompt');
          return true;
        }
      }
    } catch (err) {
      core.log(`[bili] interact tick failed: ${String(err?.message ?? err)}`);
    } finally {
      interactBusy = false;
    }
    return false;
  }
  return {
    id: 'bili',
    title: 'B站',
    description: 'B站工具、作息、分享和记忆刷新。',
    settings: [
      { key: 'modules.bili.enabled', label: '启用 B站', kind: 'switch' },
      { key: 'bili.scheduler.enabled', label: '启用 B站作息调度（只读浏览）', kind: 'switch' },
    ],
    async init(core) {
      if (getModuleConfig(core, 'bili').enabled === false) return () => {};
      const __biliT0 = Date.now();
      const __biliMark = (label) => core.log(`[bili] init ${label} ${Date.now() - __biliT0}ms`);
      try {
        config = readJson(biliConfigPath(core.dataDir), null);
        memory = readJson(activeBiliMemoryFile(core), null);
        error = null;
      } catch (err) {
        config = null;
        memory = null;
        error = String(err?.message ?? err);
        core.log(`[bili] load failed: ${error}`);
      }
      __biliMark('load');
      core.bili = {
        config: () => config,
        reloadConfig: () => { config = readJson(biliConfigPath(core.dataDir), null); return config; },
        memory: () => memory,
        memoryEntries: () => (Array.isArray(memory?.entries) ? memory.entries.length : 0),
        tools: () => toolDisposers.length,
      };
      if (config) {
        try {
          const startDeferredTools = () => {
            if (toolReg) return;
            toolReg = createDeferredToolRegistrar({
              core,
              build: (sink) => registerBiliTools(core, sink),
              log: (m) => core.log(m),
            });
          };
          if (core.isStarted?.() === true) startDeferredTools();
          else if (typeof core.bus?.on === 'function') {
            const onCoreStarted = () => {
              try { toolsOff?.(); } catch {}
              toolsOff = null;
              startDeferredTools();
            };
            toolsOff = core.bus.on('core/started', onCoreStarted);
          } else startDeferredTools();
        } catch (err) { core.log(`[bili] tool registration failed: ${String(err?.message ?? err)}`); }
      }
      __biliMark('tools');
      dsh = createDshAdapter(core.ctx, { log: core.log });
      // Always run the timer while the module is enabled; checkSchedule itself
      // re-reads core.config.bili.scheduler.enabled, so toggling the setting
      // takes effect without a full plugin reload.
      background = createBackgroundScheduler({ core, log: core.log, owner: 'bili' });
      background.every('bili:scheduler', 10 * 60 * 1000, () => checkSchedule(core), { timeoutMs: 30 * 60 * 1000 });
      background.every('bili:listener', 10 * 60 * 1000, () => listenerTick(core), { timeoutMs: 10 * 60 * 1000 });
      background.every('bili:interact', 10 * 60 * 1000, () => interactTick(core), { timeoutMs: 10 * 60 * 1000 });
      core.bili.checkSchedule = () => checkSchedule(core);
      core.bili.interactTick = (now) => interactTick(core, now);
      try {
      const bridge = getConfig(core, 'advanced.biliBridge');
        const sc = bridge?.share;
        const groups = (Array.isArray(sc?.groups) ? sc.groups : []).map(String).filter(Boolean);
        if (bridge?.enabled !== false && sc?.enabled === true && groups.length && core.qq?.promptKey) {
          shareScheduler = createBiliShareScheduler({
            stateDir: biliStateSubdir(core.dataDir, 'share'),
            log: core.log,
            deliverPrompt: async (key, text) => {
              const ok = await core.qq.promptKey(key, text);
              if (!ok) throw new Error('QQ 会话正忙');
            },
            groups,
            memory: createShareMemory(core),
            isReady: () => Boolean(core.qq?.status?.().connected),
            times: Array.isArray(sc.times) ? sc.times : ['19:00'],
            randomDaily: sc.randomDaily === true,
            gapMs: Math.max(0, Number(sc.gapMs) || 4000),
      getMode: () => 'chat',
      getVia: () => String(config?.share?.via || 'dynamic'),
        isEnabled: () => getModuleConfig(core, 'bili').enabled !== false,
            sendCard: sc.card === false ? null : (key, card) => {
              const url = card.url || (card.bvid ? `https://www.bilibili.com/video/${card.bvid}` : '');
              core.qq.sendText(key, `【B站】${card.title ?? ''}${url ? `\n${url}` : ''}`);
              return true;
            },
          });
          shareScheduler.start();
          core.bili.shareScheduler = shareScheduler;
          core.bili.shareStatus = () => shareScheduler?.status?.() ?? null;
        }
      } catch (err) {
        core.log(`[bili] share scheduler init failed: ${String(err?.message ?? err)}`);
      }
      __biliMark('share');
      try {
        const bridge = getConfig(core, 'advanced.biliBridge');
        const dy = bridge?.dynamics;
        const allowGroups = getConfig(core, 'qq.allowGroups', []);
        const groups = (Array.isArray(dy?.groups) && dy.groups.length ? dy.groups : (Array.isArray(allowGroups) ? allowGroups : [])).map(String).filter(Boolean);
        if (bridge?.enabled !== false && dy?.enabled === true && groups.length) {
          dynamicsSync = createBiliDynamicsSync({
            stateDir: biliStateSubdir(core.dataDir, 'dynamics'),
            log: core.log,
            sendToQQ: async (key, text) => core.qq?.sendText?.(key, text),
            groups,
            isReady: () => Boolean(core.qq?.status?.().connected),
            intervalMs: Math.max(60000, Number(dy.pollIntervalMs) || 180000),
            selfName: config?.self?.name ?? '',
            dataDir: core.dataDir,
          });
          dynamicsSync.start();
          core.bili.dynamicsSync = dynamicsSync;
        }
      } catch (err) {
        core.log(`[bili] dynamics sync init failed: ${String(err?.message ?? err)}`);
      }
      __biliMark('dynamics');
      return () => {
        if (background) background.stop();
        background = null;
        if (listenerTimer) clearInterval(listenerTimer);
        listenerTimer = null;
        try { shareScheduler?.stop?.(); } catch {}
        shareScheduler = null;
        try { dynamicsSync?.stop?.(); } catch {}
        dynamicsSync = null;
        try { toolsOff?.(); } catch {}
        toolsOff = null;
        try { toolReg?.dispose?.(); } catch {}
        toolReg = null;
        for (const dispose of toolDisposers.splice(0).reverse()) { try { dispose?.(); } catch {} }
        core.bili = null;
      };
    },
    status(core) {
      if (getModuleConfig(core, 'bili').enabled === false) return { state: 'disabled' };
      if (error) return { state: 'error', error };
      if (!config) return { state: 'pending', detail: '尚未导入 B站配置。' };
      return {
        state: 'ready',
        ownerMid: config.owner?.mid ?? null,
        memoryEntries: Array.isArray(memory?.entries) ? memory.entries.length : 0,
        tools: toolReg?.count ?? 0,
        scheduler: getBiliConfig(core, 'scheduler.enabled') === true,
        backgroundTasks: background?.status?.() ?? [],
        detail: '已加载 B站配置和记忆；只读浏览 + 互动调度（每日动态 / 分享 / 回复）已接入。',
      };
    },
  };
}
