import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { resolveMemoryCardPaths, maintainMemoryCard, memoryCardStatus, normalizeMemoryCardConfig, tierForImportance, recallFullMemory, addMemoryRecord } from '../advanced/memory-card.js';
import { resolveVectorMemoryPaths, loadVectorRecords, lexicalScore, vectorRecordVisible } from '../advanced/vector-memory.js';
import { vectorMemoryStatus, maintainVectorMemory, vectorRecall } from '../advanced/vector-memory-runtime.js';
import { resolveHighlightsPath, loadHighlights, renderHighlightsPrompt } from '../advanced/memory-highlights.js';
import { createBackgroundScheduler } from '../background-scheduler.js';
import { createDshAdapter } from '../adapters/dsh.js';
import { buildReviewPrompt, parseReviewOps, applyReviewOps } from '../advanced/memory-review.js';
import { createMemoryExtras } from './memory-extras.js';
import { characterBiliMemoryPath, charactersDir, characterDir, characterMemoryDir, dataPath } from '../paths.js';
import { getConfig, getModuleConfig } from '../config-access.js';
import { alignmentBriefFile } from '../advanced/alignment-store.js';

function readJson(file) {
  let text = fs.readFileSync(file, 'utf8');
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  return JSON.parse(text);
}

function readJsonOptional(file) {
  try { return fs.existsSync(file) ? readJson(file) : null; } catch { return null; }
}

export function createMemoryModule() {
  let active = null;
  let characters = [];
  let memoryRecords = 0;
  let roleFiles = 0;
  let error = null;
  let activeDir = '';
  let maintainTimer = null;
  let vectorMaintainTimer = null;
  let background = null;
  const GROWTH_DAY_MS = 24 * 60 * 60 * 1000;
  const maintainInfo = { intervalMs: 24 * 60 * 60 * 1000, lastRunAt: 0, lastError: '' };
  const vectorInfo = { intervalMs: 60 * 60 * 1000, lastRunAt: 0, lastError: '' };
  const textCache = new Map();

  function readTextCached(file) {
    try {
      const st = fs.statSync(file);
      const hit = textCache.get(file);
      if (hit && hit.mtimeMs === st.mtimeMs && hit.size === st.size) return hit.text;
      const text = fs.readFileSync(file, 'utf8');
      textCache.set(file, { mtimeMs: st.mtimeMs, size: st.size, text });
      return text;
    } catch { return ''; }
  }

  function readJsonCached(file) {
    const text = readTextCached(file);
    if (!text) return null;
    try {
      const clean = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
      return JSON.parse(clean);
    } catch { return null; }
  }

  function cardPath() { return activeDir ? path.join(activeDir, 'memory', 'memory-card.json') : ''; }
  function writeCard(card) {
    const file = cardPath();
    if (!file) throw new Error('当前没有激活角色');
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, `${JSON.stringify(card)}\n`, 'utf8');
    fs.renameSync(tmp, file);
    memoryRecords = Array.isArray(card?.records) ? card.records.length : 0;
  }

  return {
    id: 'memory',
    title: '人物与记忆',
    description: '角色、人格分层、记忆卡、对齐；统一由本插件管理。',
    settings: [
      { key: 'modules.memory.enabled', label: '启用人物与记忆', kind: 'switch' },
    ],
    async init(core) {
    if (getModuleConfig(core, 'memory').enabled === false) return () => {};
      try {
        const base = charactersDir(core.dataDir);
        const index = readJsonOptional(path.join(base, 'index.json'));
        const current = readJsonOptional(path.join(base, 'current.json'));
        characters = Array.isArray(index?.characters) ? index.characters : [];
        const activeId = String(current?.id ?? index?.currentId ?? '').trim();
        active = characters.find((item) => item.id === activeId) ?? (activeId ? { id: activeId, name: current?.name ?? activeId } : null);
        activeDir = active ? path.join(base, active.id) : '';
        const card = activeDir ? readJsonOptional(path.join(activeDir, 'memory', 'memory-card.json')) : null;
        memoryRecords = Array.isArray(card?.records) ? card.records.length : 0;
        const rolesDir = dataPath(core.dataDir, 'roles');
        roleFiles = fs.existsSync(rolesDir) ? fs.readdirSync(rolesDir).filter((name) => name.endsWith('.md')).length : 0;
        error = null;
      } catch (err) {
        active = null;
        characters = [];
        memoryRecords = 0;
        roleFiles = 0;
        error = String(err?.message ?? err);
        core.log(`[memory] load failed: ${error}`);
      }
      let reviewRunning = false;
      function maintainCard() {
        if (!activeDir || getConfig(core, 'advanced.memoryCard.enabled') !== true) return;
        // review 会持有一份旧 card 并在模型返回后写回；期间跳过维护，避免覆盖 review 结果。
        if (reviewRunning) return;
        try {
          const paths = resolveMemoryCardPaths(path.join(activeDir, 'memory'));
          let lines = [];
          let biliEntries = [];
          const ownerQQ = String(getConfig(core, 'qq.ownerQQ', '')).trim();
          try {
            const rows = core.state.db.prepare('SELECT id, key, payload, created_at FROM messages ORDER BY id DESC LIMIT 1000').all().reverse();
            lines = rows.map((row) => {
              let p = {};
              try { p = JSON.parse(row.payload || '{}'); } catch {}
              const isDoubao = String(row.key || '') === 'doubao:chat';
              const uid = String(p?.raw?.user_id ?? '');
              return JSON.stringify({
                text: p.text || '',
                senderId: isDoubao ? String(p.senderId || (p.isSelf ? 'doubao-self' : 'doubao')) : uid,
                sender: p.senderName || (isDoubao ? (p.isSelf ? '白米' : '豆包') : uid),
                messageId: row.id,
                isOwner: isDoubao ? false : Boolean(ownerQQ && uid === ownerQQ),
                isSelf: isDoubao ? p.isSelf === true : false,
                private: isDoubao ? true : String(row.key || '').startsWith('private:'),
                kind: isDoubao ? 'doubao' : String(row.key || '').split(':')[0],
                direct: isDoubao ? true : Boolean(p.atSelf || p.replyToSelf),
                conversationKey: row.key,
                at: p.receivedAt || row.created_at,
                platform: isDoubao ? 'doubao' : 'qq',
              });
            }).filter(Boolean);
          } catch {}
          try {
            const biliRaw = readJsonOptional(active ? characterBiliMemoryPath(core.dataDir, active.id) : path.join(activeDir, 'bili', 'bili-memory.json'));
            if (Array.isArray(biliRaw?.entries)) biliEntries = biliRaw.entries;
          } catch {}
          maintainMemoryCard({
            paths,
            config: getConfig(core, 'advanced.memoryCard'),
            inboxLines: lines,
            biliEntries,
            now: Date.now(),
            fullPaths: paths,
            runtimeSharing: { ownerPrivateKey: ownerQQ ? `private:${ownerQQ}` : '' },
          });
          const card = readJsonOptional(cardPath());
          memoryRecords = Array.isArray(card?.records) ? card.records.length : memoryRecords;
          lastMaintainAt = Date.now();
          maintainInfo.lastRunAt = lastMaintainAt;
          maintainInfo.lastError = '';
        } catch (err) {
          maintainInfo.lastError = String(err?.message ?? err);
          core.log(`[memory] card maintenance failed: ${String(err?.message ?? err)}`);
        }
      }
      let lastMaintainAt = 0;
      function lastMaintenanceAt() {
        try { return Date.parse(readJsonOptional(cardPath())?.lastMaintenanceAt || '') || 0; } catch { return 0; }
      }
      function maintainIntervalMs() {
        const hours = Math.max(1, Math.min(168, Number(getConfig(core, 'advanced.memoryCard.maintainIntervalHours')) || 24));
        maintainInfo.intervalMs = hours * 60 * 60 * 1000;
        return maintainInfo.intervalMs;
      }
      function scheduleNextMaintain() {
        if (maintainTimer) clearTimeout(maintainTimer);
        const last = lastMaintenanceAt();
        const delay = last ? Math.max(60000, last + maintainIntervalMs() - Date.now()) : 60000;
        maintainTimer = setTimeout(() => {
          try { maintainCard(); } finally { scheduleNextMaintain(); }
        }, delay);
        maintainTimer.unref?.();
      }
      function maintainNow({ force = false } = {}) {
        if (!force && Date.now() - lastMaintainAt < 5 * 60 * 1000) return false;
        maintainCard();
        scheduleNextMaintain();
        return true;
      }
      background = createBackgroundScheduler({ core, log: core.log, owner: 'memory' });
      const extras = createMemoryExtras({
        getActiveDir: () => activeDir,
        readJsonOptional,
        getCore: () => core,
      });
      if (getConfig(core, 'advanced.memoryCard.enabled') === true) {
        const __m0 = Date.now();
        lastMaintainAt = lastMaintenanceAt();
        if (!lastMaintainAt || Date.now() - lastMaintainAt >= maintainIntervalMs()) maintainCard();
        core.perf?.record?.('memory.maintainCard(init)', Date.now() - __m0);
        scheduleNextMaintain();
      }
      if (getConfig(core, 'advanced.vectorMemory.enabled') === true) {
        const vectorIntervalMs = 60 * 60 * 1000;
        const lastVectorAt = Number(core.state.kvGet('memory:lastVectorMaintainAt', 0)) || 0;
        let runVectorMaintain;
        let vectorRunning = false;
        const scheduleVectorMaintain = () => {
          if (vectorMaintainTimer) clearTimeout(vectorMaintainTimer);
          const last = Number(core.state.kvGet('memory:lastVectorMaintainAt', 0)) || 0;
          const delay = last ? Math.max(60000, last + vectorIntervalMs - Date.now()) : 60000;
          vectorMaintainTimer = setTimeout(() => runVectorMaintain(), delay);
          vectorMaintainTimer.unref?.();
        };
        runVectorMaintain = () => {
          if (vectorRunning) return;
          vectorRunning = true;
          let timeoutTimer = null;
          const timeout = new Promise((_, reject) => {
            timeoutTimer = setTimeout(() => reject(new Error('vector maintenance timeout')), 10 * 60 * 1000);
            timeoutTimer.unref?.();
          });
          void Promise.race([maintainVectorMemory(core, activeDir), timeout])
            .then(() => {
              vectorInfo.lastRunAt = Date.now();
              vectorInfo.lastError = '';
              try { core.state.kvSet('memory:lastVectorMaintainAt', vectorInfo.lastRunAt); } catch {}
            })
            .catch((error) => {
              vectorInfo.lastError = String(error?.message ?? error);
              core.log(`[memory] vector maintenance failed: ${vectorInfo.lastError}`);
            })
            .finally(() => {
              if (timeoutTimer) clearTimeout(timeoutTimer);
              vectorRunning = false;
              scheduleVectorMaintain();
            });
        };
        if (!lastVectorAt || Date.now() - lastVectorAt >= vectorIntervalMs) runVectorMaintain();
        else scheduleVectorMaintain();
      }


      // 每日记忆 review：模型输出 JSON ops（weight/tier/supersede/link/merge/highlight），规则校验后应用
      let reviewDsh = null;
      let reviewOff = null;
      let reviewWaiting = null;
      let reviewSessionId = '';
      const reviewDateKey = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
      function onReviewSessionEvent(session, event) {
        if (!reviewWaiting || session?.id !== reviewSessionId) return;
        if (event?.type === 'turn/start') { reviewWaiting.text = ''; return; }
        if (event?.type === 'assistant/message') {
          for (const block of event.data?.message?.content ?? []) if (block?.type === 'text' && typeof block.text === 'string') reviewWaiting.text += block.text;
          return;
        }
        if (event?.type === 'turn/end') {
          clearTimeout(reviewWaiting.timer);
          const w = reviewWaiting; reviewWaiting = null; w.resolve(w.text.trim());
        }
      }
      async function runMemoryReview({ timeoutMs = 180000, forceReflection = false } = {}) {
        if (!activeDir) throw new Error('没有激活角色');
        if (reviewRunning) throw new Error('记忆 review 正在进行');
        reviewRunning = true;
        try {
          if (!reviewDsh) { reviewDsh = createDshAdapter(core.ctx, { log: core.log }); reviewOff = reviewDsh.onSessionEvent(onReviewSessionEvent); }
          const day = reviewDateKey();
          reviewSessionId = `session-memory-review-${day}`;
          const card = readJsonOptional(cardPath());
          const hlFile = resolveHighlightsPath(path.join(activeDir, 'memory'));
          const highlights = loadHighlights(hlFile).highlights;
          const mc = getConfig(core, 'advanced.memoryCard', {});
          const reflectionCfg = mc.reflection || {};
          const reflectionEnabled = reflectionCfg.enabled !== false;
          const intervalDays = Math.max(1, Number(reflectionCfg.intervalDays) || 7);
          const lastReflection = String(core.state.kvGet('memory:lastReflectionDate', '') || '');
          const reflectionDue = reflectionEnabled && (forceReflection || !lastReflection || (Date.now() - (Date.parse(lastReflection) || 0) >= intervalDays * GROWTH_DAY_MS));
          let extraContext = '';
          if (reflectionDue) {
            try {
              const diaryRows = typeof core.diary?.list === 'function' ? core.diary.list(7) : [];
              const diaryText = (Array.isArray(diaryRows) ? diaryRows : []).slice(0, 7).map((e) => `[日记 ${e.date || ''}] ${String(e.text || '').slice(0, 200)}`).join('\n');
              const biliText = extras.getBiliGrowthContext(10, 1200);
              extraContext = [diaryText, biliText ? `【B站见闻卡】\n${biliText}` : ''].filter(Boolean).join('\n');
            } catch {}
          }
          const prompt = buildReviewPrompt({ card, highlights, now: Date.now(), reflection: reflectionDue, extraContext, windowDays: reflectionDue ? 7 : 3 });
        await reviewDsh.ensureSession({ sessionId: reviewSessionId, workspacePath: dataPath(core.dataDir, 'agents', 'memory-review'), workspaceTitle: '记忆复核', agentPreset: 'surfcore-memory-review' });
          const text = await new Promise((resolve, reject) => {
            const timer = setTimeout(() => { reviewWaiting = null; reject(new Error('记忆 review 超时')); }, Math.max(5000, Number(timeoutMs) || 180000));
            reviewWaiting = { text: '', resolve, reject, timer };
            reviewDsh.prompt(reviewSessionId, prompt).catch((err) => { clearTimeout(timer); reviewWaiting = null; reject(err); });
          });
          const ops = parseReviewOps(text);
          if (!ops) throw new Error('review 输出不是 JSON ops');
          const growthOps = ops.filter((op) => op?.op === 'growth');
          const normalOps = ops.filter((op) => op?.op !== 'growth');
          const applied = applyReviewOps(card, normalOps, { now: Date.now(), config: getConfig(core, 'advanced.memoryCard'), highlightsFile: hlFile });
          const validEvidence = new Set([
            ...(Array.isArray(card?.records) ? card.records.map((r) => r.id) : []),
            ...extras.readBiliGrowth().items.map((item) => item.id),
          ]);
          const growthApplied = reflectionDue ? extras.applyGrowthOps(growthOps, Date.now(), validEvidence) : { applied: 0, skipped: growthOps.length };
          writeCard(card);
          core.state.kvSet('memory:lastReviewDate', day);
          if (reflectionDue) core.state.kvSet('memory:lastReflectionDate', day);
          const prevReviewSessionId = String(core.state.kvGet('memory:reviewSessionId', 'session-memory-review') || '');
          if (prevReviewSessionId && prevReviewSessionId !== reviewSessionId) {
            try {
              const wc = core.ctx?.workspaceController ?? core.ctx?.get?.('workspaceController');
              if (wc?.archiveSession) {
                await wc.archiveSession({ sessionId: prevReviewSessionId });
                core.log(`[memory] review archived old session ${prevReviewSessionId}`);
              }
            } catch (error) {
              core.log(`[memory] review archive old failed ${prevReviewSessionId}: ${String(error?.message ?? error)}`);
            }
          }
          core.state.kvSet('memory:reviewSessionId', reviewSessionId);
          core.log(`[memory] review: ops=${ops.length} applied=${applied.applied} skipped=${applied.skipped} reflection=${reflectionDue ? 1 : 0} growth=${growthApplied.applied}/${growthOps.length}`);
          return { ok: true, ops: ops.length, reflection: reflectionDue, growth: growthApplied, ...applied };
        } finally {
          reviewRunning = false;
        }
      }
      function maybeRunMemoryReview() {
          const mc = getConfig(core, 'advanced.memoryCard', {});
        if (mc.enabled !== true || mc.review?.enabled === false) return;
        const hour = new Date().getHours();
        if (hour < (Number(mc.review?.hour) || 4)) return;
        if (core.state.kvGet('memory:lastReviewDate', '') === reviewDateKey()) return;
        if (reviewRunning) return;
        if (core.config?.budget?.enabled !== false && core.budget?.status?.().blocked?.other) return;
        void runMemoryReview().catch((err) => core.log(`[memory] review failed: ${String(err?.message ?? err)}`));
      }
        if (getConfig(core, 'advanced.memoryCard.enabled') === true) {
      background.every('memory:review', 10 * 60 * 1000, maybeRunMemoryReview, { timeoutMs: 5 * 60 * 1000 });
      }

      const characterRoot = () => charactersDir(core.dataDir);
      const personaRead = (rel) => { try { return fs.readFileSync(path.join(activeDir, rel), 'utf8'); } catch { return ''; } };
      const PERSONA_PRESET_FILES = [
        'persona.full.md', 'persona.md', 'persona.tone.md', 'persona.daily.md',
        'persona.scenes/qq-group.md', 'persona.scenes/qq-private.md', 'persona.scenes/bili.md', 'persona.scenes/pet.md',
      ];
      const personaPresetRoot = () => path.join(activeDir, 'persona-presets');
      const personaPresetIndexFile = () => path.join(personaPresetRoot(), 'index.json');
      function readPersonaPresetIndex() {
        const raw = readJsonOptional(personaPresetIndexFile());
        const presets = Array.isArray(raw?.presets) ? raw.presets.filter((p) => p && p.id && p.name).map((p) => ({
          id: String(p.id),
          name: String(p.name),
          note: String(p.note || ''),
          readonly: p.readonly === true,
          createdAt: String(p.createdAt || ''),
          updatedAt: String(p.updatedAt || p.createdAt || ''),
          files: Array.isArray(p.files) ? p.files.filter((f) => PERSONA_PRESET_FILES.includes(String(f))) : [],
          chars: Number(p.chars) || 0,
        })) : [];
        return { version: 1, activeId: String(raw?.activeId || ''), presets };
      }
      function writePersonaPresetIndex(index) {
        fs.mkdirSync(personaPresetRoot(), { recursive: true });
        const file = personaPresetIndexFile();
        const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
        fs.writeFileSync(tmp, `${JSON.stringify(index, null, 2)}\n`, 'utf8');
        fs.renameSync(tmp, file);
      }
      function personaPresetSummaries(index) {
        return index.presets.map((p) => ({
          id: p.id, name: p.name, note: String(p.note || ''), active: p.id === index.activeId, readonly: p.readonly === true,
          createdAt: p.createdAt, updatedAt: p.updatedAt, chars: p.chars,
        }));
      }
      function backupActivePersonaFiles(tag = 'preset') {
        try {
          const dir = path.join(activeDir, 'persona-backups');
          fs.mkdirSync(dir, { recursive: true });
          const stamp = Date.now();
          for (const rel of PERSONA_PRESET_FILES) {
            const src = path.join(activeDir, rel);
            if (!fs.existsSync(src)) continue;
            fs.copyFileSync(src, path.join(dir, `${stamp}-${tag}-${rel.replace(/[\\/]/g, '_')}`));
          }
        } catch {}
      }
      function personaPresetAction(body = {}) {
        if (!active) return { ok: false, error: '当前没有激活角色' };
        const action = String(body.action || 'list');
        const index = readPersonaPresetIndex();
        const result = () => ({ ok: true, activePresetId: index.activeId, presets: personaPresetSummaries(index) });
        if (action === 'list') return result();
        if (action === 'save') {
          const name = String(body.name || '').trim().slice(0, 80);
          if (!name) return { ok: false, error: '预设名不能为空' };
          if (index.presets.some((p) => p.name === name)) return { ok: false, error: '预设名已存在' };
          const id = `p-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`;
          const dir = path.join(personaPresetRoot(), id);
          fs.mkdirSync(dir, { recursive: true });
          const files = [];
          for (const rel of PERSONA_PRESET_FILES) {
            const src = path.join(activeDir, rel);
            if (!fs.existsSync(src)) continue;
            const dest = path.join(dir, rel);
            fs.mkdirSync(path.dirname(dest), { recursive: true });
            fs.copyFileSync(src, dest);
            files.push(rel);
          }
          const full = personaRead('persona.full.md') || personaRead('persona.md');
          const nowIso = new Date().toISOString();
          index.presets.push({
            id, name, note: String(body.note ?? '').trim().slice(0, 200), readonly: body.readonly === true, createdAt: nowIso, updatedAt: nowIso,
            files, chars: full.length,
          });
          index.activeId = id;
          writePersonaPresetIndex(index);
          return { ...result(), id, name };
        }
        if (action === 'switch') {
          const id = String(body.id || '');
          const preset = index.presets.find((p) => p.id === id);
          if (!preset) return { ok: false, error: '预设不存在' };
          if (id === index.activeId) return { ...result(), id, name: preset.name };
          backupActivePersonaFiles(`preset-${index.activeId || 'none'}`);
          const dir = path.join(personaPresetRoot(), id);
          const fileSet = new Set(Array.isArray(preset.files) ? preset.files : []);
          for (const rel of PERSONA_PRESET_FILES) {
            const target = path.join(activeDir, rel);
            const src = path.join(dir, rel);
            if (fileSet.has(rel) && fs.existsSync(src)) {
              fs.mkdirSync(path.dirname(target), { recursive: true });
              fs.copyFileSync(src, target);
            } else if (fs.existsSync(target)) {
              try { fs.unlinkSync(target); } catch {}
            }
          }
          index.activeId = id;
          writePersonaPresetIndex(index);
          return { ...result(), id, name: preset.name };
        }
        if (action === 'delete') {
          const id = String(body.id || '');
          const preset = index.presets.find((p) => p.id === id);
          if (!preset) return { ok: false, error: '预设不存在' };
          if (preset.readonly === true) return { ok: false, error: '原始预设不可删除' };
          if (id === index.activeId) return { ok: false, error: '当前使用中的预设不能删除，请先切换到其他预设' };
          try { fs.rmSync(path.join(personaPresetRoot(), id), { recursive: true, force: true }); } catch {}
          index.presets = index.presets.filter((p) => p.id !== id);
          writePersonaPresetIndex(index);
          return result();
        }
        if (action === 'note') {
          const id = String(body.id || index.activeId || '');
          const preset = index.presets.find((p) => p.id === id);
          if (!preset) return { ok: false, error: '预设不存在' };
          preset.note = String(body.note ?? '').trim().slice(0, 200);
          preset.updatedAt = new Date().toISOString();
          writePersonaPresetIndex(index);
          return { ...result(), id: preset.id, name: preset.name, note: preset.note };
        }
        return { ok: false, error: '未知预设操作' };
      }
      function snapshotsFor(id) {
        const root = path.join(characterRoot(), String(id || ''), 'snapshots');
        try {
          return fs.readdirSync(root, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => {
            let meta = {};
            try { meta = JSON.parse(fs.readFileSync(path.join(root, e.name, 'snapshot.json'), 'utf8')); } catch {}
            return { slot: e.name, reason: meta.reason || '', createdAt: meta.createdAt || '' };
          }).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
        } catch { return []; }
      }
      function charactersInfo() {
        const index = readJsonOptional(path.join(characterRoot(), 'index.json')) ?? {};
        return {
          ok: true,
          current: active ? { id: active.id, name: active.name, epoch: Number(index.epoch) || 1 } : null,
          characters: characters.map((item) => ({
            id: item.id, name: item.name, current: item.id === active?.id,
            personaChars: (() => { try { return fs.statSync(path.join(characterRoot(), item.id, 'persona.full.md')).size; } catch { return 0; } })(),
            updatedAt: item.updatedAt || '',
          })),
          snapshots: active ? snapshotsFor(active.id) : [],
        };
      }
      function switchCharacter(id) {
        const indexFile = path.join(characterRoot(), 'index.json');
        const index = readJsonOptional(indexFile);
        if (!index || !Array.isArray(index.characters)) return { ok: false, error: '角色索引不存在' };
        const item = index.characters.find((c) => c.id === id);
        if (!item) return { ok: false, error: '角色不存在' };
        const epoch = (Number(index.epoch) || 0) + 1;
        fs.writeFileSync(indexFile, `${JSON.stringify({ ...index, currentId: id, epoch })}\n`, 'utf8');
        fs.writeFileSync(path.join(characterRoot(), 'current.json'), `${JSON.stringify({ version: 1, id, name: item.name, epoch, dir: path.join(characterRoot(), id), switchedAt: new Date().toISOString() })}\n`, 'utf8');
        active = item; activeDir = path.join(characterRoot(), id); characters = index.characters;
        const card = readJsonOptional(cardPath());
        memoryRecords = Array.isArray(card?.records) ? card.records.length : 0;
        return { ok: true, current: { id, name: item.name, epoch } };
      }
      function personaData() {
        if (!active) return { ok: false, error: '当前没有激活角色' };
        const sceneLabels = { 'qq-group': 'QQ 群聊', 'qq-private': 'QQ 私聊', bili: 'B站', pet: '桌宠' };
        const layers = {
          core: { path: path.join(activeDir, 'persona.md'), text: personaRead('persona.md') },
          full: { path: path.join(activeDir, 'persona.full.md'), text: personaRead('persona.full.md') },
          tone: { path: path.join(activeDir, 'persona.tone.md'), text: personaRead('persona.tone.md') },
          daily: { path: path.join(activeDir, 'persona.daily.md'), text: personaRead('persona.daily.md') },
          scenes: {},
        };
        for (const [id, label] of Object.entries(sceneLabels)) layers.scenes[id] = { label, path: path.join(activeDir, 'persona.scenes', `${id}.md`), text: personaRead(path.join('persona.scenes', `${id}.md`)) };
        const presetIndex = readPersonaPresetIndex();
        return {
          ok: true, path: layers.core.path, text: layers.core.text, layers, sceneLabels,
          presets: personaPresetSummaries(presetIndex), activePresetId: presetIndex.activeId,
          note: '人格卡分层：persona.md 是核心；persona.tone.md 是语气；persona.daily.md 是日常；persona.scenes/* 是场景。',
        };
      }
      function personaSave(body = {}) {
        if (!active) return { ok: false, error: '当前没有激活角色' };
        const layer = String(body.layer || 'core');
        const scene = String(body.scene || '');
        const text = String(body.text ?? '');
        const map = { core: 'persona.md', full: 'persona.full.md', tone: 'persona.tone.md', daily: 'persona.daily.md' };
        let rel = map[layer];
        if (layer === 'scene') {
          if (!['qq-group', 'qq-private', 'bili', 'pet'].includes(scene)) return { ok: false, error: '未知场景' };
          rel = path.join('persona.scenes', `${scene}.md`);
        }
        if (!rel) return { ok: false, error: '未知人格层' };
        if ((layer === 'core' || layer === 'full') && text.length < 50) return { ok: false, error: '人格卡太短（至少 50 字）' };
        if (text.length > 64 * 1024) return { ok: false, error: '人格内容超过 64KB' };
        const target = path.join(activeDir, rel);
        fs.mkdirSync(path.dirname(target), { recursive: true });
        try { if (fs.existsSync(target)) { const backupDir = path.join(activeDir, 'persona-backups'); fs.mkdirSync(backupDir, { recursive: true }); fs.copyFileSync(target, path.join(backupDir, `${Date.now()}-${path.basename(rel)}`)); } } catch {}
        fs.writeFileSync(target, text.endsWith('\n') ? text : `${text}\n`, 'utf8');
        try {
          const presetIndex = readPersonaPresetIndex();
          const preset = presetIndex.presets.find((p) => p.id === presetIndex.activeId);
          if (preset && preset.readonly !== true) {
            const relPosix = rel.split(path.sep).join('/');
            const dest = path.join(personaPresetRoot(), preset.id, relPosix);
            fs.mkdirSync(path.dirname(dest), { recursive: true });
            fs.copyFileSync(target, dest);
            preset.updatedAt = new Date().toISOString();
            preset.files = [...new Set([...(preset.files || []), relPosix])];
            preset.chars = (personaRead('persona.full.md') || personaRead('persona.md')).length;
            writePersonaPresetIndex(presetIndex);
          }
        } catch {}
        return { ok: true, layer, scene: layer === 'scene' ? scene : '', chars: text.length, path: target };
      }
      function createCharacter(body = {}) {
        const name = String(body.name ?? '').trim();
        if (!name) return { ok: false, error: '角色名不能为空' };
        const base = characterRoot();
        const id = `char-${crypto.randomBytes(4).toString('hex')}`;
        const dir = path.join(base, id);
        fs.mkdirSync(path.join(dir, 'memory'), { recursive: true });
        const nowIso = new Date().toISOString();
        const record = { version: 1, id, name, createdAt: nowIso, updatedAt: nowIso, source: 'manual', persona: 'persona.md', memory: 'memory', bili: 'bili', personaMeta: { name }, lastLoadedAt: nowIso };
        fs.writeFileSync(path.join(dir, 'character.json'), `${JSON.stringify(record)}\n`, 'utf8');
        fs.writeFileSync(path.join(dir, 'persona.md'), String(body.personaText || `# ${name}\n\n`), 'utf8');
        fs.writeFileSync(path.join(dir, 'memory', 'memory-card.json'), `${JSON.stringify({ version: 1, records: [] })}\n`, 'utf8');
        const indexFile = path.join(base, 'index.json');
        const index = readJsonOptional(indexFile) ?? { version: 1, epoch: 0, characters: [] };
        index.characters = Array.isArray(index.characters) ? index.characters : [];
        index.characters.push(record);
        fs.writeFileSync(indexFile, `${JSON.stringify(index)}\n`, 'utf8');
        if (body.load === true) switchCharacter(id);
        return { ok: true, id, name };
      }
      function snapshotCharacter(body = {}) {
        if (!active) return { ok: false, error: '当前没有激活角色' };
        const slot = String(body.slot || '').trim() || `manual-${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}`;
        if (!/^[A-Za-z0-9_.-]+$/.test(slot)) return { ok: false, error: '存档名非法' };
        const target = path.join(activeDir, 'snapshots', slot);
        if (fs.existsSync(target)) return { ok: false, error: '存档已存在' };
        fs.mkdirSync(target, { recursive: true });
        fs.cpSync(activeDir, target, { recursive: true, filter: (src) => {
          const rel = path.relative(activeDir, src);
          if (!rel) return true;
          if (rel === 'snapshots' || rel.startsWith(`snapshots${path.sep}`)) return false;
          if (rel === 'persona-backups' || rel.startsWith(`persona-backups${path.sep}`)) return false;
          if (rel.startsWith('vector-backup-')) return false;
          return true;
        } });
        fs.writeFileSync(path.join(target, 'snapshot.json'), `${JSON.stringify({ version: 1, characterId: active.id, slot, reason: String(body.reason || 'manual'), createdAt: new Date().toISOString(), fullMemoryMode: 'copy' })}\n`, 'utf8');
        return { ok: true, slot, snapshots: snapshotsFor(active.id) };
      }
      function restoreSnapshot(slot) {
        if (!active) return { ok: false, error: '当前没有激活角色' };
        const source = path.join(activeDir, 'snapshots', String(slot || ''));
        if (!String(slot || '') || !fs.existsSync(source)) return { ok: false, error: '存档不存在' };
        const pre = snapshotCharacter({ reason: 'before-restore' });
        if (!pre.ok) return pre;
        fs.cpSync(source, activeDir, { recursive: true, force: true, filter: (src) => {
          const rel = path.relative(source, src);
          if (rel === 'snapshot.json') return false;
          if (rel === 'snapshots' || rel.startsWith(`snapshots${path.sep}`)) return false;
          return true;
        } });
        const card = readJsonOptional(cardPath());
        memoryRecords = Array.isArray(card?.records) ? card.records.length : 0;
        return { ok: true, restored: String(slot), backup: pre.slot };
      }
      function deleteCharacter(id) {
        const targetId = String(id || '');
        if (!targetId) return { ok: false, error: '需要角色 id' };
        if (targetId === active?.id) return { ok: false, error: '不能删除当前角色，请先切换' };
        const indexFile = path.join(characterRoot(), 'index.json');
        const index = readJsonOptional(indexFile);
        if (!index || !Array.isArray(index.characters)) return { ok: false, error: '角色索引不存在' };
        if (!index.characters.some((c) => c.id === targetId)) return { ok: false, error: '角色不存在' };
        const dir = path.join(characterRoot(), targetId);
        if (fs.existsSync(dir)) {
          const trash = path.join(characterRoot(), '.deleted');
          fs.mkdirSync(trash, { recursive: true });
          fs.renameSync(dir, path.join(trash, `${targetId}-${Date.now()}`));
        }
        index.characters = index.characters.filter((c) => c.id !== targetId);
        fs.writeFileSync(indexFile, `${JSON.stringify(index)}\n`, 'utf8');
        characters = index.characters;
        return { ok: true, id: targetId };
      }
      function watchHistory(limit = 500) {
        if (!activeDir) return [];
        try {
          const file = path.join(activeDir, 'bili', 'watch-history.jsonl');
          const lines = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).slice(-Math.max(1, Math.min(2000, Number(limit) || 500)));
          return lines.map((line) => { try { return JSON.parse(line); } catch { return null; } }).filter(Boolean).reverse();
        } catch { return []; }
      }

      core.memory = {
        active: () => active,
        characters: () => characters,
        memoryRecords: () => memoryRecords,
        getPersonaText: (maxChars = 20000) => {
          if (!active) return '';
        const root = characterDir(core.dataDir, active.id);
          const read = (rel) => readTextCached(path.join(root, rel));
        const limit = Math.min(maxChars, Number(getConfig(core, 'role.maxInjectChars')) || 20000);
        if (getConfig(core, 'persona.mode') === 'split') {
            const parts = [read('persona.md'), read('persona.tone.md'), read('persona.daily.md'), read('persona.scenes/qq-group.md'), read('persona.scenes/qq-private.md')].map((s) => s.trim()).filter(Boolean);
            return parts.join('\n\n').slice(0, limit);
          }
          const full = read('persona.full.md') || read('persona.md');
          return full.slice(0, limit);
        },
        getMemoryPrompt: (maxChars = 6000, key = '') => {
          if (!active) return '';
        const dir = characterMemoryDir(core.dataDir, active.id);
          const groups = readJsonCached(path.join(dir, 'memory-card-prompt-qq-groups.json'));
          const block = key ? groups?.blocks?.[key] : '';
          if (typeof block === 'string' && block.trim()) return block.slice(0, maxChars);
          if (key === 'bili') {
            const bili = readTextCached(path.join(dir, 'memory-card-prompt-bili.md'));
            if (bili.trim()) return bili.slice(0, maxChars);
            return '';
          }
          return readTextCached(path.join(dir, 'memory-card-prompt-qq.md')).slice(0, maxChars);
        },
        retrieveMemories: ({ query = '', key = '', platform = 'qq', maxChars = 600, limit = 4 } = {}) => {
          if (!activeDir) return '';
          const q = String(query ?? '').trim();
          const card = readJsonOptional(cardPath());
          const records = (Array.isArray(card?.records) ? card.records : []).filter((r) => !r.supersededBy);
          if (!records.length) return '';
          const keyStr = String(key || '');
          const nowMs = Date.now();
          const scored = [];
          for (const r of records) {
            const isBili = r.platform === 'bili' || String(r.source || '').includes('bili') || r.conversationKey === 'bili';
            if (platform === 'bili') {
              if (!isBili) continue;
            } else if (isBili) {
              continue;
            }
            const hay = `${r.title || ''} ${r.text || ''} ${(r.tags || []).join(' ')} ${r.speaker || ''}`;
            const qScore = q ? lexicalScore(q, hay) : 0;
            if (q && qScore <= 0) continue;
            const convKey = String(r.conversationKey || '');
            let affinity = 0.2;
            if (convKey && convKey === keyStr) affinity = 1;
            else if (!convKey) affinity = 0.7;
            else if (platform === 'pet' && convKey.startsWith('private:')) affinity = 0.6;
            else if (platform === 'qq' && convKey.startsWith('private:')) affinity = 0.25;
            const importance = Math.max(0, Math.min(100, Number(r.importance) || 50)) / 100;
            const ageDays = Math.max(0, (nowMs - (Date.parse(r.lastSeenAt || r.createdAt || '') || nowMs)) / GROWTH_DAY_MS);
            const recency = Math.max(0, 1 - ageDays / 90);
            const score = (q ? qScore : 0.5) + affinity * 0.4 + importance * 0.3 + recency * 0.2;
            scored.push({ r, score });
          }
          // B站见闻/成长卡是公开视频内容，可作为共享资料被 QQ/B站检索；不含私密观看记录。
          try {
            const growth = extras.readBiliGrowth();
            for (const item of growth.items) {
              const hay = `${item.theme || ''} ${item.text || ''} ${item.title || ''} ${item.up || ''}`;
              const qScore = q ? lexicalScore(q, hay) : 0;
              if (q && qScore <= 0) continue;
              const ageDays = Math.max(0, (nowMs - (Date.parse(item.updatedAt || item.createdAt || '') || nowMs)) / GROWTH_DAY_MS);
              const recency = Math.max(0, 1 - ageDays / 180);
              const score = (q ? qScore : 0.4) + 0.45 + (Number(item.confidence) || 0.7) * 0.3 + recency * 0.2;
              scored.push({
                r: {
                  title: `B站见闻（${item.theme || '生活'}）`,
                  text: `${item.text}${item.title || item.up || item.bvid ? `（来源：${[item.title, item.up, item.bvid].filter(Boolean).join(' / ')}）` : ''}`,
                },
                score,
              });
            }
          } catch {}
          scored.sort((a, b) => b.score - a.score);
          const top = scored.slice(0, Math.max(1, Math.min(8, Number(limit) || 4)));
          return top.map(({ r }) => {
            const title = String(r.title || '').trim();
            const text = String(r.text || '').replace(/\s+/g, ' ').trim();
            return `- ${title ? `${title}：` : ''}${text}`;
          }).join('\n').slice(0, Math.max(0, Number(maxChars) || 600));
        },
        getGrowthPrompt: (maxChars = 400) => extras.getGrowthPrompt(maxChars),
        maintainNow,
        growthData: () => extras.growthData(),
        growthReset: () => extras.growthReset(),
        getMoodPrompt: (maxChars = 100) => extras.getMoodPrompt(maxChars),
        moodData: () => extras.moodData(),
        moodReset: () => extras.moodReset(),
        observeMood: (input) => extras.observeMood(input),
        setMood: (input) => extras.setMood(input),
        addBiliGrowth: (input) => extras.addBiliGrowth(input),
        getBiliGrowthContext: (limit, maxChars) => extras.getBiliGrowthContext(limit, maxChars),
        biliGrowthData: () => extras.biliGrowthData(),
        biliGrowthReset: () => extras.biliGrowthReset(),
        getHighlightsPrompt: (maxChars = 800) => {
          if (!activeDir) return '';
          try {
            const file = resolveHighlightsPath(path.join(activeDir, 'memory'));
            const st = fs.statSync(file);
            const cacheKey = `highlights:${file}:${maxChars}`;
            const hit = textCache.get(cacheKey);
            if (hit && hit.mtimeMs === st.mtimeMs && hit.size === st.size) return hit.text;
            const text = renderHighlightsPrompt(loadHighlights(file).highlights, { budget: maxChars });
            textCache.set(cacheKey, { mtimeMs: st.mtimeMs, size: st.size, text });
            return text;
          } catch { return ''; }
        },
        getAlignmentText: (platform = 'qq', maxChars = 4000) => {
          try {
        const ac = getConfig(core, 'advanced.alignment');
            if (ac?.enabled === false) return '';
            if (platform === 'bili' && ac?.injectInBili === false) return '';
            if (platform !== 'bili' && ac?.injectInQQ === false) return '';
            const file = alignmentBriefFile(core, platform === 'bili' ? 'bili' : 'qq');
            return readTextCached(file).trim().slice(0, maxChars);
          } catch { return ''; }
        },
        getVectorRecall: (query = '', platform = 'qq', maxChars = 600, key = '') => {
        const cfg = getConfig(core, 'advanced.vectorMemory');
          if (cfg?.enabled !== true || !activeDir) return '';
          const q = String(query ?? '').trim();
          if (!q) return '';
          try {
            const paths = resolveVectorMemoryPaths(path.join(activeDir, 'memory'));
            const records = loadVectorRecords(paths, { maxRecords: Number(cfg.maxRecords) || 5000 });
            const ownerQQ = String(getConfig(core, 'qq.ownerQQ', '')).trim();
            const ownerPrivateReadsDoubao = getConfig(core, 'advanced.memoryCard.sharing.ownerPrivateReadsDoubao') !== false;
            const hits = records.map((r) => ({ ...r, score: lexicalScore(q, `${r.title ?? ''} ${r.text ?? ''}`) }))
              .filter((r) => r.score > 0 && (!platform || !r.platform || r.platform === platform))
              .filter((r) => vectorRecordVisible(r, { platform, conversationKey: key, ownerPrivateKey: ownerQQ ? `private:${ownerQQ}` : '', ownerPrivateReadsDoubao }))
              .sort((a, b) => b.score - a.score).slice(0, Math.max(1, Number(cfg.topK) || 4));
            return hits.map((r) => `- ${String(r.title || r.text || '').slice(0, 120)}`).join('\n').slice(0, maxChars);
          } catch { return ''; }
        },
        vectorStatus: () => vectorMemoryStatus(core, activeDir),
        vectorMaintain: async (opts = {}) => {
          const result = await maintainVectorMemory(core, activeDir, opts);
          try { core.state.kvSet('memory:lastVectorMaintainAt', Date.now()); } catch {}
          return result;
        },
        vectorRecallAsync: (query = '', platform = 'qq', maxChars = 600, key = '') => vectorRecall(core, activeDir, query, platform, maxChars, key),
        memorySearch: (query = '', opts = {}) => {
          if (!activeDir) return { ok: true, hits: [] };
          const q = String(query ?? '').trim();
          const limit = Math.max(1, Math.min(20, Number(opts?.limit) || 8));
          const includeLow = opts?.includeLow === true;
          const card = readJsonOptional(cardPath());
          const records = Array.isArray(card?.records) ? card.records : [];
        const cfg = normalizeMemoryCardConfig(getConfig(core, 'advanced.memoryCard'));
          const tierOf = (r) => (['high', 'mid', 'low'].includes(r.tier) ? r.tier : tierForImportance(r.importance, cfg));
          const scored = [];
          for (const r of records) {
            if (r.supersededBy) continue;
            if (!includeLow && tierOf(r) === 'low') continue;
            const score = q ? lexicalScore(q, `${r.title} ${r.text} ${r.speaker} ${(r.tags || []).join(' ')}`) : 1;
            if (q && score <= 0) continue;
            scored.push({ r, score });
          }
          scored.sort((a, b) => (b.score - a.score) || ((Date.parse(b.r.createdAt || '') || 0) - (Date.parse(a.r.createdAt || '') || 0)));
          const hits = scored.slice(0, limit).map(({ r, score }) => ({
            id: r.id, title: r.title, text: String(r.text || '').slice(0, 200), createdAt: r.createdAt,
            importance: r.importance, clarity: r.clarity, tier: tierOf(r), score: Math.round(score * 100) / 100,
            hasSource: Boolean(r.sourceId),
          }));
          if (q) {
            try {
              const paths = resolveMemoryCardPaths(path.join(activeDir, 'memory'));
              const known = new Set(hits.map((h) => h.id));
              for (const r of recallFullMemory(paths, q, { limit: Math.min(20, limit * 2) })) {
                if (known.has(r.id)) continue;
                known.add(r.id);
                if (hits.length >= limit) break;
                hits.push({ id: r.id, title: r.title, text: String(r.text || '').slice(0, 200), createdAt: r.createdAt, importance: r.importance, clarity: r.clarity, tier: tierOf(r), score: 0, archived: true, hasSource: Boolean(r.sourceId) });
              }
            } catch {}
          }
          try {
            if (hits.length) {
              const nowIso = new Date().toISOString();
              const byId = new Map(records.map((r) => [r.id, r]));
              for (const h of hits) {
                const rec = byId.get(h.id);
                if (rec) { rec.lastSeenAt = nowIso; rec.recallCount = Math.min(999, (Number(rec.recallCount) || 0) + 1); }
              }
              if (card) writeCard(card);
            }
          } catch {}
          return { ok: true, query: q, hits };
        },
        memoryGet: (id = '') => {
          const want = String(id ?? '').trim();
          if (!want) return { ok: false, error: '缺少 id' };
          const card = readJsonOptional(cardPath());
          const rec = (Array.isArray(card?.records) ? card.records : []).find((r) => r.id === want);
          if (!rec) return { ok: false, error: '没有这条记忆（可能已进全量档或已删除）' };
          let original = null;
          try {
            const sid = String(rec.sourceId || '');
            if (sid.startsWith('qqmsg:') && core.state?.db) {
              const mid = Number(sid.slice(6));
              if (Number.isFinite(mid)) {
                const row = core.state.db.prepare('SELECT id, key, payload, created_at FROM messages WHERE id = ?').get(mid);
                if (row) {
                  let p = {};
                  try { p = JSON.parse(row.payload || '{}'); } catch {}
                  original = { table: 'messages', id: row.id, key: row.key, text: String(p.text || '').slice(0, 2000), createdAt: row.created_at };
                }
              }
            }
          } catch {}
          return { ok: true, record: rec, original };
        },
        runMemoryReview: (opts = {}) => runMemoryReview(opts),
        charactersInfo,
        switchCharacter,
        personaData,
        personaSave,
        personaPreset: personaPresetAction,
        createCharacter,
        snapshotCharacter,
        restoreSnapshot,
        deleteCharacter,
        watchHistory,
        listManual: (limit = 100) => {
          const card = readJsonOptional(cardPath());
          const rows = (Array.isArray(card?.records) ? card.records : [])
            .filter((record) => record?.manual === true || record?.source === 'manual');
          return rows.slice(-Math.max(1, Math.min(500, Number(limit) || 100)));
        },
        add: ({ title = '', text = '', tags = [], importance = 50, pinned = false } = {}) => {
          const body = String(text ?? '').trim();
          if (!body) throw new Error('记忆内容不能为空');
          const card = readJsonOptional(cardPath());
          if (!card) throw new Error('当前没有可用的记忆卡');
          const now = new Date().toISOString();
          const record = {
            id: `mem_${crypto.randomBytes(8).toString('hex')}`,
            source: 'manual',
            sourceId: '',
            platform: 'manual',
            scope: 'global',
            kind: 'manual',
            title: String(title || body.slice(0, 40)).trim(),
            text: body,
            detail: '',
            tags: Array.isArray(tags) ? tags.map(String).filter(Boolean).slice(0, 20) : ['manual'],
            importance: Math.max(0, Math.min(100, Number(importance) || 50)),
            importanceReasons: ['管理员手动记录'],
            emotional: 0,
            pinned: Boolean(pinned),
            anchor: Boolean(pinned),
            clarity: 'clear',
            createdAt: now,
            lastSeenAt: now,
            decaySteps: 0,
            recallCount: 0,
            speaker: '',
            groupId: '',
            groupName: '',
            private: false,
            manual: true,
            sensitive: false,
            isSelf: false,
            mergedFrom: [],
          };
          card.records = Array.isArray(card.records) ? card.records : [];
          card.records.push(record);
          card.updatedAt = now;
          writeCard(card);
          memoryRecords = card.records.length;
          return record;
        },
        addDoubaoChat: ({ summary = '', transcript = '', at = Date.now() } = {}) => {
          const body = String(summary || transcript || '').trim();
          if (!body) return null;
          const card = readJsonOptional(cardPath());
          if (!card) return null;
          const ts = Number(at) || Date.now();
          const text = body.slice(0, 600);
          const asPrivate = getConfig(core, 'advanced.doubaoChat.memoryAsPrivate') !== false;
          const result = addMemoryRecord(card, {
            source: 'doubao',
            sourceId: `doubao:${ts}`,
            platform: asPrivate ? 'qq' : 'doubao',
            scope: asPrivate ? 'qq' : 'shared',
            text,
            title: `[豆包] 和豆包聊天：${text.slice(0, 30)}`,
            speaker: '豆包',
            conversationKey: 'doubao:chat',
            private: asPrivate,
            isPrivate: asPrivate,
            manualImportance: asPrivate ? 50 : undefined,
            createdAt: ts,
            lastSeenAt: ts,
            tags: asPrivate ? ['doubao', 'chat', 'qq'] : ['doubao', 'chat'],
        }, getConfig(core, 'advanced.memoryCard'), ts);
          if (result?.record) {
            writeCard(card);
            memoryRecords = Array.isArray(card.records) ? card.records.length : memoryRecords;
          }
          return result?.record ?? null;
        },
        remove: (id) => {
          const card = readJsonOptional(cardPath());
          if (!card || !Array.isArray(card.records)) return false;
          const next = card.records.filter((record) => !(record.id === String(id) && (record.manual === true || record.source === 'manual')));
          if (next.length === card.records.length) return false;
          card.records = next;
          card.updatedAt = new Date().toISOString();
          writeCard(card);
          memoryRecords = next.length;
          return true;
        },
      };
      return () => {
        try { if (maintainTimer) clearTimeout(maintainTimer); } catch {}
        maintainTimer = null;
        try { if (vectorMaintainTimer) clearTimeout(vectorMaintainTimer); } catch {}
        vectorMaintainTimer = null;
        try { if (reviewWaiting) clearTimeout(reviewWaiting.timer); } catch {}
        reviewWaiting = null;
        try { if (typeof reviewOff === 'function') reviewOff(); } catch {}
        if (background) background.stop();
        background = null;
        core.memory = null;
      };
    },
    status(core) {
      if (getModuleConfig(core, 'memory').enabled === false) return { state: 'disabled' };
      if (error) return { state: 'error', error };
      if (!active) return { state: 'pending', detail: '尚未导入角色与记忆数据。' };
      return {
        state: 'ready',
        activeCharacter: { id: active.id, name: active.name },
        characters: characters.length,
        memoryRecords,
        roleFiles,
        backgroundTasks: [
          ...(background?.status?.() ?? []),
          { id: 'memory:maintain', owner: 'memory', intervalMs: maintainInfo.intervalMs, running: false, runs: maintainInfo.lastRunAt ? 1 : 0, lastRunAt: maintainInfo.lastRunAt, lastDoneAt: maintainInfo.lastRunAt, lastOkAt: maintainInfo.lastError ? 0 : maintainInfo.lastRunAt, lastError: maintainInfo.lastError },
          { id: 'memory:vector', owner: 'memory', intervalMs: vectorInfo.intervalMs, running: false, runs: vectorInfo.lastRunAt ? 1 : 0, lastRunAt: vectorInfo.lastRunAt, lastDoneAt: vectorInfo.lastRunAt, lastOkAt: vectorInfo.lastError ? 0 : vectorInfo.lastRunAt, lastError: vectorInfo.lastError },
        ],
        detail: '已加载当前角色与记忆卡；支持人设/记忆注入和手动记忆。',
      };
    },
  };
}
