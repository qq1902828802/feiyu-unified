import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createDshAdapter } from '../adapters/dsh.js';
import { sendNotification } from '../advanced/notify.js';
import { promptStaticFingerprintFor, promptMemoryFingerprintFor, promptMemoryBlock, buildStaticPromptSections } from '../prompt-blocks.js';
import { createBackgroundScheduler } from '../background-scheduler.js';
import { recordTurnForRollover, contextTokensFromEvent } from '../rollover-support.js';
import { biliConfigPath, dataPath } from '../paths.js';
import { diaryFile, readDiary, writeDiary } from '../advanced/character-state.js';

function readJson(file) {
  let text = fs.readFileSync(file, 'utf8');
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  return JSON.parse(text);
}

/**
 * Convert both the old mood_diary store and a clean diary file to diary-only rows.
 * Only date/text/ts are kept: six-dimension mood state and tone data are intentionally dropped.
 */
export function normalizeDiary(raw) {
  let source = raw;
  if (source && typeof source === 'object' && source.tables?.entries) source = source.tables.entries;
  if (source && typeof source === 'object' && Array.isArray(source.entries)) source = source.entries;
  const rows = Array.isArray(source) ? source : (source && typeof source === 'object' ? Object.values(source) : []);
  return rows
    .filter((row) => row && typeof row === 'object' && typeof row.text === 'string' && row.text.trim())
    .map((row) => ({
      date: String(row.date ?? '').slice(0, 10),
      text: row.text,
      ts: Number(row.ts) || 0,
    }))
    .filter((row) => row.date)
    .sort((a, b) => b.date.localeCompare(a.date));
}

function localDayKey(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** 当天到达 diary.time 之后（含）且当天还没生成过，就视为到期；错过 HH:MM 也能当天补跑。 */
export function diaryScheduleDue(now, timeText, lastAutoDate) {
  const d = now instanceof Date ? now : new Date(now);
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(timeText ?? '').trim());
  if (!m) return false;
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  if (!Number.isInteger(hh) || hh < 0 || hh > 23 || !Number.isInteger(mm) || mm < 0 || mm > 59) return false;
  if (String(lastAutoDate ?? '') === localDayKey(d)) return false;
  return d.getHours() * 60 + d.getMinutes() >= hh * 60 + mm;
}

export function createDiaryModule() {
  let entries = [];
  let sourcePath = null;
  let error = null;
  let dsh = null;
  let offSession = null;
  let generating = false;
  let coreRef = null;
  let background = null;
  const waiting = new Map();
  let diaryState = null;
  const DIARY_STATE_KEY = 'diary:session:state';

  function blankDiaryState() {
    return { sessionId: '', turnsSinceRoll: 0, contextTokens: 0, pendingRollover: false, injectSessionId: '', injectStaticHash: '' };
  }

  function loadDiaryState() {
    try {
      const raw = coreRef?.state?.kvGet?.(DIARY_STATE_KEY, null);
      if (raw && typeof raw === 'object') return { ...blankDiaryState(), ...raw };
    } catch {}
    return blankDiaryState();
  }

  function saveDiaryState(next) {
    diaryState = { ...blankDiaryState(), ...(next || {}) };
    try { coreRef?.state?.kvSet?.(DIARY_STATE_KEY, diaryState); } catch {}
  }

  function todayLocal() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function onSessionEvent(session, event) {
    const pending = waiting.get(session?.id);
    if (!pending) return;
    if (event?.type === 'turn/start') { pending.text = ''; pending.contextTokens = 0; return; }
    if (event?.type === 'assistant/message') {
      for (const block of event.data?.message?.content ?? []) {
        if (block?.type === 'text' && typeof block.text === 'string') pending.text += block.text;
      }
      const ct = contextTokensFromEvent(event);
      if (ct) pending.contextTokens = ct;
      return;
    }
    if (event?.type === 'turn/end') {
      clearTimeout(pending.timer);
      waiting.delete(session.id);
      try {
        const st = diaryState || loadDiaryState();
        const next = recordTurnForRollover(coreRef, st, pending.contextTokens || 0, { handoff: false });
        saveDiaryState(next);
      } catch (e) {
        coreRef?.log?.(`[diary] rollover track failed: ${String(e?.message ?? e)}`);
      }
      pending.resolve(pending.text.trim());
    }
  }

  async function ensureDiarySession() {
    let st = diaryState || loadDiaryState();
    const base = {
      workspacePath: dataPath(coreRef.dataDir, 'agents', 'diary'),
      workspaceTitle: 'SurfCore 日记',
      agentPreset: 'surfcore-diary',
    };
    if (!st.sessionId) {
      const sid = `session-diary-${crypto.randomUUID()}`;
      await dsh.ensureSession({ sessionId: sid, ...base });
      st = { ...blankDiaryState(), ...st, sessionId: sid };
      saveDiaryState(st);
      return st;
    }
    if (st.pendingRollover) {
      const old = st.sessionId;
      const sid = `session-diary-${crypto.randomUUID()}`;
      await dsh.ensureSession({ sessionId: sid, ...base });
      st = { ...st, sessionId: sid, turnsSinceRoll: 0, contextTokens: 0, pendingRollover: false, injectSessionId: '', injectStaticHash: '' };
      saveDiaryState(st);
      try {
        const wc = coreRef.ctx?.workspaceController;
        if (wc?.archiveSession) await wc.archiveSession({ sessionId: old });
      } catch (e) { coreRef.log(`[diary] rollover archive old failed: ${String(e?.message ?? e)}`); }
      coreRef.log(`[diary] rollover ${old} -> ${sid}`);
      return st;
    }
    await dsh.ensureSession({ sessionId: st.sessionId, ...base });
    return st;
  }

  async function archiveOldDiarySessions() {
    try {
      const ctrl = coreRef?.ctx?.get?.('sessionController') ?? coreRef?.ctx?.sessionController;
      const wc = coreRef?.ctx?.get?.('workspaceController') ?? coreRef?.ctx?.workspaceController;
      if (!ctrl?.list || !wc?.archiveSession) return;
      const current = String((diaryState || loadDiaryState())?.sessionId || '');
      if (!current) return;
      const value = await ctrl.list({}, AbortSignal.timeout(5000));
      const items = Array.isArray(value?.items) ? value.items : [];
      let archived = 0;
      for (const it of items) {
        const sid = String(it?.sessionId ?? it?.id ?? it?.session?.id ?? '');
        if (!sid || sid === current || !sid.startsWith('session-diary-')) continue;
        try {
          await wc.archiveSession({ sessionId: sid });
          archived += 1;
        } catch {}
      }
      if (archived) coreRef.log(`[diary] archived ${archived} old diary session(s)`);
    } catch {}
  }

  function scheduleCheck() {
    if (!coreRef || !coreRef.config?.diary?.autoGenerate || generating) return;
    const now = new Date();
    const day = todayLocal();
    const lastAutoDate = coreRef.state.kvGet('diary:lastAutoDate');
    if (!diaryScheduleDue(now, coreRef.config.diary.time, lastAutoDate)) return;
    const lastAttemptAt = Number(coreRef.state.kvGet('diary:lastAutoAttemptAt', 0)) || 0;
    if (Date.now() - lastAttemptAt < 5 * 60 * 1000) return;
    coreRef.state.kvSet('diary:lastAutoAttemptAt', Date.now());
    generate({ date: day, push: coreRef.config.diary.pushToQQ === true })
      .then(() => coreRef.state.kvSet('diary:lastAutoDate', day))
      .catch((err) => coreRef?.log(`[diary] auto generate failed: ${String(err?.message ?? err)}`));
  }

  function biliDiaryPushEnabled() {
    try {
      const cfg = coreRef?.bili?.config?.();
      if (cfg?.diary) return cfg.diary.push !== false;
    } catch {}
    try { return JSON.parse(fs.readFileSync(biliConfigPath(coreRef.dataDir), 'utf8'))?.diary?.push !== false; } catch { return true; }
  }

  async function generate({ date = '', timeoutMs = 60000, push = false } = {}) {
    if (!dsh) throw new Error('日记模块尚未初始化');
    if (generating) throw new Error('已有日记生成任务进行中');
    const day = String(date || todayLocal()).trim();
    if (!validDate(day)) throw new Error('date 必须是 YYYY-MM-DD');
    if (coreRef.config?.budget?.enabled !== false && coreRef.budget?.status?.().blocked?.other) throw new Error('其他预算已用完（可在设置里调高或留空）');
    generating = true;
    try {
      const st0 = await ensureDiarySession();
      const sessionId = st0.sessionId;
      const fingerprint = promptStaticFingerprintFor(coreRef, 'diary');
      const incremental = coreRef.config?.advanced?.socialV2?.inject?.mode === 'incremental'
        && st0.injectSessionId === sessionId && st0.injectStaticHash === fingerprint;
      const memorySig = promptMemoryFingerprintFor(coreRef, 'diary');
      const memoryBlock = promptMemoryBlock(coreRef, 'diary');
      const memoryRefresh = incremental && memoryBlock.trim() && st0.injectMemoryHash !== memorySig ? memoryBlock : '';
      const context = [];
      context.push(...buildStaticPromptSections(coreRef, 'diary', { incremental, memoryRefresh }));
      context.push(`请写 ${day} 的日记。只输出日记正文，不要标题、不要 Markdown。`);
      const prompt = context.join('\n\n');
      const text = await new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          waiting.delete(sessionId);
          try { coreRef.ctx?.sessionController?.cancel?.({ sessionId }); } catch {}
          reject(new Error('日记生成超时'));
        }, Math.max(5000, Number(timeoutMs) || 60000));
        waiting.set(sessionId, { text: '', contextTokens: 0, resolve, reject, timer });
        dsh.prompt(sessionId, prompt).catch((err) => {
          clearTimeout(timer);
          waiting.delete(sessionId);
          reject(err);
        });
      });
      const entry = coreRef.diary.add({ date: day, text });
      const cur = diaryState || loadDiaryState();
      saveDiaryState({ ...cur, injectSessionId: sessionId, injectStaticHash: fingerprint, injectMemoryHash: memorySig });
      let pushed = false;
      const owner = String(coreRef.config?.qq?.ownerQQ || '').trim();
      if (push && owner && coreRef.qq?.sendText) {
          coreRef.qq.sendText(`private:${owner}`, text, { idempotencyKey: `diary|${day}` });
        coreRef.qq.flushOutbox?.();
        pushed = true;
      }
      let notified = false;
      if (biliDiaryPushEnabled()) {
        try {
          const n = await sendNotification(coreRef, text, { title: `日记 · ${day}` });
          notified = n.ok === true;
        } catch {}
      }
      return { entry, pushed, notified };
    } finally {
      generating = false;
    }
  }
  function persist() {
    try { writeDiary(coreRef, { version: 1, entries }); } catch {}
  }
  function validDate(date) {
    return /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(Date.parse(`${date}T00:00:00`));
  }
  return {
    id: 'diary',
    title: '日记',
    description: '只保留日记：每日日记、手动补写、历史浏览、统一 QQ 推送。不包含情绪状态机和语气注入。',
    settings: [
      { key: 'modules.diary.enabled', label: '启用日记', kind: 'switch' },
      { key: 'diary.autoGenerate', label: '每日自动生成日记', kind: 'switch' },
      { key: 'diary.time', label: '生成时间（HH:MM）', kind: 'text' },
      { key: 'diary.pushToQQ', label: '生成后推送给主人 QQ', kind: 'switch' },
    ],
    async init(core) {
      if (core.config.modules?.diary?.enabled === false) return () => {};
      sourcePath = diaryFile(core);
      coreRef = core;
      diaryState = loadDiaryState();
      dsh = createDshAdapter(core.ctx, { log: core.log });
      offSession = dsh.onSessionEvent(onSessionEvent);
      void archiveOldDiarySessions();
      try {
        const loaded = readDiary(core);
        entries = loaded ? normalizeDiary(loaded) : [];
        error = null;
      } catch (err) {
        entries = [];
        error = String(err?.message ?? err);
        core.log(`[diary] load failed: ${error}`);
      }
      core.diary = {
        list: (limit = 100) => entries.slice(0, Math.max(1, Math.min(500, Number(limit) || 100))),
        get: (date) => entries.find((entry) => entry.date === date) ?? null,
        count: () => entries.length,
        source: sourcePath,
        add: ({ date, text } = {}) => {
          const day = String(date || '').trim();
          const body = String(text ?? '').trim();
          if (!validDate(day)) throw new Error('date 必须是 YYYY-MM-DD');
          if (!body) throw new Error('日记内容不能为空');
          entries = [{ date: day, text: body, ts: Date.now() }, ...entries.filter((entry) => entry.date !== day)]
            .sort((a, b) => b.date.localeCompare(a.date));
          persist();
          return entries.find((entry) => entry.date === day);
        },
        remove: (date) => {
          const before = entries.length;
          entries = entries.filter((entry) => entry.date !== String(date));
          if (entries.length !== before) persist();
          return entries.length !== before;
        },
        generate,
      };
      background = createBackgroundScheduler({ core, log: core.log, owner: 'diary' });
      background.every('diary:auto', 30 * 60 * 1000, scheduleCheck, { gate: false, timeoutMs: 2 * 60 * 1000 });
      return () => {
        offSession?.();
        offSession = null;
        if (background) background.stop();
        background = null;
        for (const pending of waiting.values()) clearTimeout(pending.timer);
        waiting.clear();
        coreRef = null;
        core.diary = null;
      };
    },
    status(core) {
      if (core.config.modules?.diary?.enabled === false) return { state: 'disabled', entries: 0 };
      if (error) return { state: 'error', entries: 0, error };
      return {
        state: entries.length ? 'ready' : 'pending',
        entries: entries.length,
        latestDate: entries[0]?.date ?? null,
        source: sourcePath,
        backgroundTasks: background?.status?.() ?? [],
        detail: entries.length ? '已加载日记内容；支持手动补写、自动生成和可选 QQ 推送。' : '尚未导入日记数据。',
      };
    },
  };
}
