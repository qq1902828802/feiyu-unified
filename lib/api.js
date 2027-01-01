import { publicConfig, saveConfig } from './config.js';
import fs from 'node:fs';
import nodePath from 'node:path';
import { fileURLToPath } from 'node:url';
import { SETTINGS_TABS, LEGACY_NOT_MIGRATED, getSettingsSchema } from './settings-registry.js';
import { getModuleCards, checkModule, startModule, reloadModule, checkAll, startAll, restartAll } from './module-actions.js';
import { checkUpdates } from './updates.js';
import { sendNotification } from './advanced/notify.js';
import { getLogs } from './log-buffer.js';
import { alignmentSnapshot, addAlignment, removeAlignment, updateAlignment, importAlignments, scanAlignmentCandidates, confirmAlignmentCandidate, rejectAlignmentCandidate } from './advanced/alignment-store.js';
import { configureBiliQrLogin, startQrLogin, pollQrLogin, cancelQrLogin, readFishAccount, readOwnerAccount, verifyStoredCredentials } from './advanced/bili-qr-login.mjs';
import { getSnowLumaCandidates, findSnowLumaCandidate } from './snowluma-onebot.js';
import { getSnowLumaWebuiUrl } from './adapters/snowluma.js';
import { spawn, execFile } from 'node:child_process';
import { MODEL_SYNC_TARGETS, normalizeModelSync, syncSummary, applyModelSync, currentModelByTarget } from './model-sync.js';
import { normalizeRolloverConfig, qqRolloverLimit, pickContextTokens } from './advanced/session-rollover.js';
import { parseVolumeDb } from './audio-gain.js';
import { handleSingRoutes } from './api/sing-routes.js';
import { writeHandoff } from './handoff.js';
import { PLUGIN_ROOT } from './paths.js';
import { exportCharacter, exportCharacterText } from './advanced/character-export.js';
import { importCharacter } from './advanced/character-import.js';
import { importDataPack } from './advanced/data-pack.js';

import { isLoopbackRequest, isAllowedHost, isSameOrigin, sendJson, readJsonBody, stringList, hasPath, getPathValue, setPathValue, coerceSettingField, applySettingsPatch, applyBiliConfigPatch, transcribePetVoice, ADVANCED_FIELDS, BILI_CONFIG_FIELDS } from './api-helpers.js';

export function createApi(core) {
  try { configureBiliQrLogin(core); } catch {}
  let evalRunning = false;
  async function handle(req, res) {
    if (!isLoopbackRequest(req)) { sendJson(res, 403, { ok: false, error: '只接受本机回环访问' }); return; }
    if (!isAllowedHost(req)) { sendJson(res, 403, { ok: false, error: 'Host 头不是本机地址' }); return; }
    if (req.method !== 'GET' && !isSameOrigin(req)) { sendJson(res, 403, { ok: false, error: '跨站请求被拒绝' }); return; }
    if (req.method !== 'GET' && !String(req.headers['content-type'] ?? '').toLowerCase().includes('application/json')) {
      sendJson(res, 415, { ok: false, error: '写操作必须是 application/json' });
      return;
    }
    try {
      const conn = core.ctx?.get?.('connection') ?? core.ctx?.connection;
      if (conn && typeof conn.requestRejection === 'function') {
        const code = conn.requestRejection(req);
        if (code !== undefined && code !== null && code !== false) {
          res.statusCode = typeof code === 'number' ? code : 403;
          res.end();
          return;
        }
      }
      const url = new URL(req.url || '/', 'http://127.0.0.1');
      const path = url.pathname;
      if (req.method === 'GET' && (path === '/dsh-surfcore-unified/api/overview' || path === '/dsh-surfcore-unified/api')) {
        let moduleCards = [];
        try { moduleCards = await getModuleCards(core); } catch {}
        sendJson(res, 200, { ok: true, ...core.status(), moduleCards });
        return;
      }
      if (req.method === 'GET' && path === '/dsh-surfcore-unified/api/health') {
        const status = core.status();
        sendJson(res, 200, { ok: true, started: status.started, modules: status.modules.map((m) => ({ id: m.id, state: m.state, error: m.error })) });
        return;
      }
      if (req.method === 'GET' && path === '/dsh-surfcore-unified/api/updates/check') {
        try { sendJson(res, 200, await checkUpdates(core)); }
        catch (error) { sendJson(res, 500, { ok: false, error: String(error?.message ?? error) }); }
        return;
      }
      if (req.method === 'GET' && path === '/dsh-surfcore-unified/api/config') {
        sendJson(res, 200, { ok: true, config: publicConfig(core.config) });
        return;
      }
      if (req.method === 'GET' && path === '/dsh-surfcore-unified/api/model-sync') {
        let models = {};
        try { models = await currentModelByTarget(core); } catch {}
        sendJson(res, 200, { ok: true, modelSync: normalizeModelSync(core.config?.modelSync), targets: syncSummary(core), models });
        return;
      }
      if (req.method === 'GET' && path === '/dsh-surfcore-unified/api/models') {
        try {
          let llm = null;
          try { llm = core.ctx?.get?.('llm') ?? core.ctx?.llm ?? null; } catch { llm = core.ctx?.llm ?? null; }
          let providers = [];
          if (llm?.listProviders) providers = await llm.listProviders();
          if (!Array.isArray(providers)) providers = [];
          providers = providers.map((p) => ({ id: String(p?.id ?? p?.provider ?? ''), name: String(p?.name ?? p?.displayName ?? p?.label ?? p?.id ?? '') })).filter((p) => p.id);
          const models = {};
          for (const p of providers) {
            try {
              const list = llm?.listModels ? await llm.listModels(p.id) : [];
              models[p.id] = (Array.isArray(list) ? list : []).map((m) => ({ id: String(m?.id ?? ''), name: String(m?.name ?? m?.id ?? '') })).filter((m) => m.id);
            } catch { models[p.id] = []; }
          }
          const current = normalizeModelSync(core.config?.modelSync);
          if (current.provider && !providers.some((p) => p.id === current.provider)) providers.push({ id: current.provider, name: current.provider });
          if (current.provider && current.model && !(models[current.provider] || []).some((m) => m.id === current.model)) models[current.provider] = [{ id: current.model, name: current.model }, ...(models[current.provider] || [])];
          sendJson(res, 200, { ok: true, providers, models });
        } catch (error) { sendJson(res, 200, { ok: true, providers: [], models: {}, error: String(error?.message ?? error) }); }
        return;
      }
      if (req.method === 'POST' && path === '/dsh-surfcore-unified/api/model-sync') {
        let body;
        try { body = await readJsonBody(req); } catch (error) { sendJson(res, 400, { ok: false, error: String(error?.message ?? error) }); return; }
        const action = String(body?.action || 'sync');
        const provider = String(body?.provider ?? '').trim();
        const model = String(body?.model ?? '').trim();
        if (['sync', 'all', 'partial'].includes(action) && (!provider || !model)) { sendJson(res, 400, { ok: false, error: '请选择 provider 和 model' }); return; }
        const cur = normalizeModelSync(core.config?.modelSync);
        const targets = { ...cur.targets };
        if (action === 'all') for (const t of MODEL_SYNC_TARGETS) targets[t.id] = true;
        else if (action === 'partial') {
          const picked = Array.isArray(body?.targets) ? body.targets : [];
          for (const t of MODEL_SYNC_TARGETS) targets[t.id] = picked.includes(t.id);
        }
        const next = normalizeModelSync({
          provider: action === 'sync' ? (provider || cur.provider) : (provider || cur.provider),
          model: action === 'sync' ? (model || cur.model) : (model || cur.model),
          mode: action === 'all' ? 'all' : (action === 'partial' ? 'partial' : cur.mode),
          targets: action === 'all' || action === 'partial' ? targets : cur.targets,
          lastSyncAt: action === 'all' || action === 'partial' ? Date.now() : cur.lastSyncAt,
        });
        core.config.modelSync = next;
        saveConfig(core.dataDir, core.config);
        let apply = null;
        if (action === 'all' || action === 'partial') {
          try { apply = await applyModelSync(core, { provider: next.provider, model: next.model, targets: next.targets }); }
          catch (error) { apply = { applied: [], failed: [{ sessionId: '', error: String(error?.message ?? error) }] }; }
        }
        let models = {};
        try { models = await currentModelByTarget(core); } catch {}
        sendJson(res, 200, { ok: true, modelSync: next, targets: syncSummary(core), apply, models });
        return;
      }
      if (req.method === 'GET' && path === '/dsh-surfcore-unified/api/settings/schema') {
        sendJson(res, 200, getSettingsSchema());
        return;
      }
      if (req.method === 'GET' && path === '/dsh-surfcore-unified/api/settings/values') {
        sendJson(res, 200, { ok: true, config: publicConfig(core.config), biliConfig: core.bili?.config?.() ?? null });
        return;
      }
      if (req.method === 'GET' && path === '/dsh-surfcore-unified/api/modules/status') {
        sendJson(res, 200, { ok: true, modules: await getModuleCards(core) });
        return;
      }
      if (req.method === 'GET' && path === '/dsh-surfcore-unified/api/migration/check') {
        const files = [
          ['角色', 'characters/current.json'],
          ['日记', 'diary/diary.json'],
          ['梗百科', 'knowledge/memes.db'],
          ['桌宠', 'pet/main-config.jsonc'],
          ['语音运行时', 'runtime/voice-local/run.bat'],
          ['B站配置', 'bili.config.json'],
        ];
        const checks = files.map(([name, rel]) => ({ name, ok: fs.existsSync(nodePath.join(core.dataDir, rel)), path: rel }));
        const manifestPath = nodePath.join(core.dataDir, 'migration-manifest.json');
        sendJson(res, 200, { ok: true, manifestExists: fs.existsSync(manifestPath), checks });
        return;
      }
      if (req.method === 'POST' && path === '/dsh-surfcore-unified/api/modules/check-all') {
        sendJson(res, 200, { ok: true, results: await checkAll(core) });
        return;
      }
      if (req.method === 'POST' && path === '/dsh-surfcore-unified/api/modules/start-all') {
        sendJson(res, 200, { ok: true, results: await startAll(core) });
        return;
      }
      if (req.method === 'POST' && path === '/dsh-surfcore-unified/api/modules/restart-all') {
        sendJson(res, 200, { ok: true, ...(await restartAll(core)) });
        return;
      }
      if (req.method === 'GET' && path === '/dsh-surfcore-unified/api/qq/conversations') {
        try {
          const rows = core.state.db.prepare('SELECT key, session_id, preset, last_turn, data, updated_at FROM conversations ORDER BY updated_at DESC').all();
          const rolloverCfg = normalizeRolloverConfig(core.config?.advanced?.socialV2?.context ?? {});
          const conversations = rows
            .filter((r) => /^(private|group):/.test(String(r.key ?? '')))
            .map((r) => {
              let d = {};
              try { d = JSON.parse(r.data || '{}'); } catch {}
              const contextWindow = Number(d.contextWindow) || 0;
              return {
                key: String(r.key),
                sessionId: String(r.session_id || ''),
                preset: String(r.preset || ''),
                lastTurn: Number(r.last_turn) || 0,
                turnsSinceRoll: Number(d.turnsSinceRoll) || 0,
                contextTokens: Number(d.contextTokens) || 0,
                contextWindow,
                contextLimit: qqRolloverLimit(contextWindow, rolloverCfg),
                contextSource: String(d.contextSource || ''),
                contextAt: Number(d.contextAt) || 0,
                rolloverReason: String(d.rolloverReason || ''),
                pendingRollover: d.pendingRollover === true,
                pendingHandoff: Boolean(d.pendingHandoff),
                lastReplyAt: Number(d.lastReplyAt) || 0,
                updatedAt: Number(r.updated_at) || 0,
              };
            });
          sendJson(res, 200, { ok: true, conversations });
        } catch (error) {
          sendJson(res, 500, { ok: false, error: String(error?.message ?? error) });
        }
        return;
      }
      if (req.method === 'GET' && path === '/dsh-surfcore-unified/api/qq/context-probe') {
        // 诊断：直接读 DSH tokenMeter（与 queueRollover 同一数据源），确认窗口/压力数字。
        try {
          const meter = core.ctx?.get?.('tokenMeter') ?? core.ctx?.tokenMeter ?? null;
          const sessionsSvc = core.ctx?.get?.('sessions') ?? core.ctx?.sessions ?? null;
          const rolloverCfg = normalizeRolloverConfig(core.config?.advanced?.socialV2?.context ?? {});
          const rows = core.state.db.prepare('SELECT key, session_id, data FROM conversations').all()
            .filter((r) => /^(private|group):/.test(String(r.key ?? '')));
          const probe = rows.map((r) => {
            const sid = String(r.session_id || '');
            const session = sid ? sessionsSvc?.get?.(sid) : null;
            let pressure = null;
            let measure = null;
            let meterError = '';
            try { if (session && meter?.contextPressure) pressure = meter.contextPressure(session) ?? null; } catch (error) { meterError = String(error?.message ?? error); }
            try { if (session && meter?.measure) measure = meter.measure(session) ?? null; } catch (error) { meterError = meterError || String(error?.message ?? error); }
            const picked = pickContextTokens(pressure, measure);
            const contextWindow = Number(pressure?.contextWindow) || 0;
            return {
              key: String(r.key),
              sessionId: sid,
              live: Boolean(session),
              contextWindow,
              contextLimit: qqRolloverLimit(contextWindow, rolloverCfg),
              pressureTokens: Number(pressure?.pressureTokens) || 0,
              projectedTokens: Number(pressure?.projectedTokens) || 0,
              measuredTokens: Number(measure?.totalTokens) || 0,
              pickedTokens: picked.tokens,
              pickedSource: picked.source,
              surfaceTokens: Number(measure?.surfaceTokens) || 0,
              surfaceDeltaTokens: Number(measure?.surfaceDeltaTokens) || 0,
              baseline: measure?.baseline?.kind ?? '',
              pressureRaw: pressure,
              error: meterError,
            };
          });
          sendJson(res, 200, { ok: true, probe });
        } catch (error) {
          sendJson(res, 500, { ok: false, error: String(error?.message ?? error) });
        }
        return;
      }
      if (req.method === 'POST' && path === '/dsh-surfcore-unified/api/session/handoff') {
        let body;
        try { body = await readJsonBody(req); } catch { body = {}; }
        const sessionId = String(body?.sessionId ?? '').trim();
        if (!sessionId) { sendJson(res, 400, { ok: false, error: '缺少 sessionId' }); return; }
        try {
          const result = await writeHandoff({
            sessionId,
            displayTitle: String(body?.displayTitle ?? '').trim(),
            dataDir: core.dataDir,
            includeHealth: false,
          });
          sendJson(res, 200, { ok: true, path: result.path, fileName: result.fileName, session: result.session });
        } catch (error) {
          sendJson(res, 500, { ok: false, error: String(error?.message ?? error) });
        }
        return;
      }
      if (req.method === 'POST' && path === '/dsh-surfcore-unified/api/qq/session/reset') {
        let body;
        try { body = await readJsonBody(req); } catch { body = {}; }
        const key = String(body?.key ?? '').trim();
        if (!key) { sendJson(res, 400, { ok: false, error: '缺少 key', hint: '先刷新会话列表再点换会话' }); return; }
        try {
          if (typeof core.qq?.manualRollover !== 'function') {
            sendJson(res, 503, { ok: false, error: 'QQ 模块未启用' });
            return;
          }
          const result = await core.qq.manualRollover(key);
          sendJson(res, result?.ok ? 200 : 400, result ?? { ok: false, error: '换会话失败' });
        } catch (error) {
          sendJson(res, 500, { ok: false, error: String(error?.message ?? error) });
        }
        return;
      }
      if (req.method === 'POST' && path === '/dsh-surfcore-unified/api/qq/session/archive') {
        let body;
        try { body = await readJsonBody(req); } catch { body = {}; }
        const sessionId = String(body?.sessionId ?? '').trim();
        if (!sessionId) { sendJson(res, 400, { ok: false, error: '缺少 sessionId' }); return; }
        try {
          let owned = null;
          try { owned = core.state.db.prepare('SELECT key FROM conversations WHERE session_id = ?').get(sessionId) ?? null; } catch {}
          if (!owned || !/^(private|group):/.test(String(owned.key ?? ''))) {
            sendJson(res, 404, { ok: false, error: '该会话不属于 SurfCore 管理的 QQ 会话' });
            return;
          }
          const wc = core.ctx?.workspaceController;
          if (!wc?.archiveSession) { sendJson(res, 503, { ok: false, error: '归档接口不可用' }); return; }
          await wc.archiveSession({ sessionId });
          sendJson(res, 200, { ok: true, sessionId });
        } catch (error) {
          sendJson(res, 500, { ok: false, error: String(error?.message ?? error) });
        }
        return;
      }
      const moduleAction = /^\/dsh-surfcore-unified\/api\/modules\/([^/]+)\/(check|start|reload)$/.exec(path);
      if (moduleAction && req.method === 'POST') {
        const id = decodeURIComponent(moduleAction[1]);
        try {
          const result = moduleAction[2] === 'check' ? await checkModule(core, id)
            : moduleAction[2] === 'start' ? await startModule(core, id)
              : await reloadModule(core, id);
          sendJson(res, 200, result);
        } catch (error) {
          sendJson(res, 500, { ok: false, id, error: String(error?.message ?? error) });
        }
        return;
      }
      if (req.method === 'GET' && path === '/dsh-surfcore-unified/api/diary') {
        if (!core.diary) { sendJson(res, 404, { ok: false, error: '日记模块未启用' }); return; }
        const limit = Math.max(1, Math.min(500, Number(url.searchParams.get('limit')) || 100));
        sendJson(res, 200, { ok: true, entries: core.diary.list(limit), count: core.diary.count() });
        return;
      }
      if (req.method === 'POST' && path === '/dsh-surfcore-unified/api/diary') {
        if (!core.diary) { sendJson(res, 404, { ok: false, error: '日记模块未启用' }); return; }
        let body;
        try { body = await readJsonBody(req); } catch (error) { sendJson(res, 400, { ok: false, error: String(error?.message ?? error) }); return; }
        try {
          const entry = core.diary.add(body);
          sendJson(res, 200, { ok: true, entry, count: core.diary.count() });
        } catch (error) { sendJson(res, 400, { ok: false, error: String(error?.message ?? error) }); }
        return;
      }
      if (req.method === 'POST' && path === '/dsh-surfcore-unified/api/diary/delete') {
        if (!core.diary) { sendJson(res, 404, { ok: false, error: '日记模块未启用' }); return; }
        let body;
        try { body = await readJsonBody(req); } catch (error) { sendJson(res, 400, { ok: false, error: String(error?.message ?? error) }); return; }
        const removed = core.diary.remove(String(body?.date ?? ''));
        sendJson(res, 200, { ok: true, removed, count: core.diary.count() });
        return;
      }
      if (req.method === 'POST' && path === '/dsh-surfcore-unified/api/diary/generate') {
        if (!core.diary?.generate) { sendJson(res, 404, { ok: false, error: '日记模块未启用' }); return; }
        let body;
        try { body = await readJsonBody(req); } catch (error) { sendJson(res, 400, { ok: false, error: String(error?.message ?? error) }); return; }
        try {
          const push = body?.push === undefined ? core.config.diary?.pushToQQ === true : body.push === true;
          const result = await core.diary.generate({ date: body?.date || '', push, timeoutMs: body?.timeoutMs });
          sendJson(res, 200, { ok: true, entry: result.entry, pushed: result.pushed, count: core.diary.count() });
        } catch (error) { sendJson(res, 500, { ok: false, error: String(error?.message ?? error) }); }
        return;
      }
      if (req.method === 'POST' && path === '/dsh-surfcore-unified/api/pet/chat') {
        if (!core.pet?.chat) { sendJson(res, 404, { ok: false, error: '桌宠模块未启用' }); return; }
        let body;
        try { body = await readJsonBody(req, 16 * 1024 * 1024); } catch (error) { sendJson(res, 400, { ok: false, error: String(error?.message ?? error) }); return; }
        try {
          const img = body?.image && typeof body.image === 'object' && body.image.data
            ? { data: String(body.image.data), mediaType: String(body.image.mediaType || 'image/jpeg') }
            : null;
          const reply = await core.pet.chat(String(body?.text ?? ''), img);
          sendJson(res, 200, { ok: true, reply });
        } catch (error) { sendJson(res, 500, { ok: false, error: String(error?.message ?? error) }); }
        return;
      }
      if (req.method === 'POST' && path === '/dsh-surfcore-unified/api/pet/voice/transcribe') {
        let body;
        try { body = await readJsonBody(req, 16 * 1024 * 1024); } catch (error) { sendJson(res, 400, { ok: false, error: String(error?.message ?? error) }); return; }
        try {
          const result = await transcribePetVoice(core, body);
          sendJson(res, 200, { ok: true, text: result.text, ms: result.ms });
        } catch (error) {
          sendJson(res, 500, { ok: false, error: String(error?.message ?? error) });
        }
        return;
      }
      if (req.method === 'POST' && path === '/dsh-surfcore-unified/api/pet/voice-test') {
        if (!core.pet?.voiceTest) { sendJson(res, 404, { ok: false, error: '桌宠模块未启用' }); return; }
        let body;
        try { body = await readJsonBody(req); } catch { body = {}; }
        sendJson(res, 200, await core.pet.voiceTest(String(body?.text || '测试桌宠语音')));
        return;
      }
      if (req.method === 'GET' && path === '/dsh-surfcore-unified/api/pet/client-debug') {
        const msg = String(new URL(req.url || '/', 'http://127.0.0.1').searchParams.get('msg') ?? '').slice(0, 500);
        core.log(`[pet-client] ${msg}`);
        sendJson(res, 200, { ok: true });
        return;
      }
      if (req.method === 'POST' && path === '/dsh-surfcore-unified/api/pet/whisper-test') {
        let body; try { body = await readJsonBody(req); } catch { body = {}; }
        try {
          const petSvc = core.ctx?.get?.('petApiDshwe');
          if (petSvc?.debug?.whisper) {
            const sleeping = petSvc.debug.sleeping ? petSvc.debug.sleeping(String(body?.pet || 'main')) : null;
            const result = await petSvc.debug.whisper(String(body?.pet || 'main'), body?.image ? String(body.image) : undefined);
            sendJson(res, 200, { ok: result?.ok === true, sleeping, result });
            return;
          }
          const host = String(req.headers.host || '127.0.0.1:57199');
          const origin = `http://${host}`;
          let authUrl = origin;
          try { const conn = core.ctx?.get?.('connection'); if (conn?.authenticatedUrl) authUrl = conn.authenticatedUrl(origin); } catch {}
          const token = new URL(authUrl).searchParams.get('token') || '';
          const target = new URL('/dsh-pet-dshwe-7340/whisper', origin);
          target.searchParams.set('pet', String(body?.pet || 'main'));
          target.searchParams.set('surface', 'web');
          if (body?.image) target.searchParams.set('image', String(body.image));
          if (token) target.searchParams.set('token', token);
          const r = await fetch(target, { method: 'POST', headers: { Origin: origin, Referer: `${origin}/` }, signal: AbortSignal.timeout(60000) });
          const text = await r.text();
          sendJson(res, 200, { ok: r.ok, http: r.status, response: text.slice(0, 2000), hasToken: Boolean(token) });
        } catch (error) { sendJson(res, 500, { ok: false, error: String(error?.message ?? error) }); }
        return;
      }
      if (req.method === 'GET' && path === '/dsh-surfcore-unified/api/bili/accounts') {
        const cfg = core.bili?.config?.() ?? {};
        sendJson(res, 200, { ok: true, fish: readFishAccount(), owner: readOwnerAccount(), expected: { self: cfg.self ?? null, owner: cfg.owner ?? null } });
        return;
      }
      if (req.method === 'POST' && path === '/dsh-surfcore-unified/api/bili/qr/start') {
        let body; try { body = await readJsonBody(req); } catch { body = {}; }
        const target = body?.target === 'fish' ? 'fish' : 'owner';
        const cfg = core.bili?.config?.() ?? {};
        const expected = target === 'owner' ? (cfg.owner ?? {}) : (cfg.self ?? {});
        try {
          const result = await startQrLogin({ target, expectedMid: String(expected.mid ?? ''), expectedName: String(expected.name ?? ''), allowSameAsOwner: body?.allowSameAsOwner === true });
          sendJson(res, 200, { ok: true, ...result });
        } catch (error) {
          sendJson(res, 503, { ok: false, code: 'bili.qr-start-failed', error: String(error?.message ?? error), hint: '确认本机有 Edge 后重试' });
        }
        return;
      }
      if (req.method === 'GET' && path === '/dsh-surfcore-unified/api/bili/qr/poll') {
        const id = String(new URL(req.url || '/', 'http://127.0.0.1').searchParams.get('id') ?? '').trim();
        if (!/^qr_[0-9a-f-]{36}$/i.test(id)) { sendJson(res, 400, { ok: false, error: 'id 不合法' }); return; }
        try { sendJson(res, 200, await pollQrLogin(id)); } catch (error) { sendJson(res, 500, { ok: false, error: String(error?.message ?? error) }); }
        return;
      }
      if (req.method === 'POST' && path === '/dsh-surfcore-unified/api/bili/qr/cancel') {
        let body; try { body = await readJsonBody(req); } catch { body = {}; }
        try { cancelQrLogin(String(body?.id ?? '')); sendJson(res, 200, { ok: true }); } catch (error) { sendJson(res, 500, { ok: false, error: String(error?.message ?? error) }); }
        return;
      }
      if (req.method === 'POST' && path === '/dsh-surfcore-unified/api/bili/account/verify') {
        let body; try { body = await readJsonBody(req); } catch { body = {}; }
        const target = body?.target === 'fish' ? 'fish' : 'owner';
        try { const result = await verifyStoredCredentials(target); sendJson(res, 200, { target, ...result }); }
        catch (error) { sendJson(res, 500, { ok: false, code: 'bili.verify-failed', error: String(error?.message ?? error) }); }
        return;
      }
      if (req.method === 'GET' && path === '/dsh-surfcore-unified/api/snowluma/qq-candidates') {
        try {
          const candidates = await getSnowLumaCandidates(core);
          const qq = core.qq?.status?.() ?? {};
          sendJson(res, 200, { ok: true, candidates, current: { connected: Boolean(qq.connected), lastError: qq.lastError || null } });
        } catch (error) { sendJson(res, 500, { ok: false, error: String(error?.message ?? error) }); }
        return;
      }
      if (req.method === 'POST' && path === '/dsh-surfcore-unified/api/snowluma/connect-qq') {
        let body; try { body = await readJsonBody(req); } catch { body = {}; }
        const uin = String(body?.uin ?? '').trim();
        if (!/^\d{4,15}$/.test(uin)) { sendJson(res, 400, { ok: false, error: 'QQ 号不合法' }); return; }
        const candidates = await getSnowLumaCandidates(core);
        const view = candidates.find((c) => c.uin === uin);
        if (!view) { sendJson(res, 404, { ok: false, error: '找不到该 QQ 的 SnowLuma 配置' }); return; }
        if (!view.wsOnline) { sendJson(res, 400, { ok: false, error: '该 QQ 的 OneBot WS 未监听（QQ 未加载/未登录）' }); return; }
        const raw = findSnowLumaCandidate(core, uin);
        if (!raw?.wsUrl) { sendJson(res, 400, { ok: false, error: '该 QQ 没有可用的 WebSocket 配置' }); return; }
        const previous = { wsUrl: core.config.qq.wsUrl, httpUrl: core.config.qq.httpUrl, accessToken: core.config.qq.accessToken };
        core.config.qq.wsUrl = raw.wsUrl;
        if (raw.httpUrl) core.config.qq.httpUrl = raw.httpUrl;
        core.config.qq.accessToken = raw.accessToken;
        saveConfig(core.dataDir, core.config);
        try {
          await reloadModule(core, 'qq');
          let connected = false;
          for (let i = 0; i < 30; i += 1) {
            await new Promise((r) => setTimeout(r, 500));
            connected = Boolean(core.qq?.status?.().connected);
            if (connected) break;
          }
          let account = null;
          if (connected && view.httpOnline) {
            try {
              const url = `${String(raw.httpUrl || view.httpUrl).replace(/\/+$/, '')}/get_login_info`;
              const headers = raw.accessToken ? { Authorization: `Bearer ${raw.accessToken}` } : {};
              const rr = await fetch(url, { headers, signal: AbortSignal.timeout(2000) });
              const bb = await rr.json().catch(() => ({}));
              if (rr.ok && (bb?.status === 'ok' || bb?.retcode === 0) && bb?.data?.user_id) account = bb.data;
            } catch {}
          }
          if (!connected) throw new Error('已切换 QQ 配置，但 OneBot 连接未建立');
          if (account && String(account.user_id) !== uin) throw new Error(`连接到的 QQ ${account.user_id} 与所选 ${uin} 不一致`);
          sendJson(res, 200, { ok: true, uin, connected: true, account: account ? { user_id: String(account.user_id ?? ''), nickname: String(account.nickname ?? '') } : null });
        } catch (error) {
          core.config.qq.wsUrl = previous.wsUrl;
          core.config.qq.httpUrl = previous.httpUrl;
          core.config.qq.accessToken = previous.accessToken;
          saveConfig(core.dataDir, core.config);
          try { await reloadModule(core, 'qq'); } catch {}
          sendJson(res, 400, { ok: false, error: String(error?.message ?? error) });
        }
        return;
      }
      if (req.method === 'POST' && path === '/dsh-surfcore-unified/api/snowluma/open-webui') {
        try {
          const url = getSnowLumaWebuiUrl(core.config.qq ?? {});
          const parsed = new URL(url);
          const host = String(parsed.hostname || '').toLowerCase();
          if (!['127.0.0.1', 'localhost', '::1', '[::1]'].includes(host)) { sendJson(res, 400, { ok: false, error: 'WebUI 地址不是本机回环地址' }); return; }
          try { await fetch(url, { signal: AbortSignal.timeout(1500) }); }
          catch { sendJson(res, 400, { ok: false, error: 'SnowLuma WebUI 未运行（5099 无响应）' }); return; }
          const child = spawn(process.env.ComSpec || 'cmd.exe', ['/d', '/c', 'start', '""', `"${url}"`], { detached: true, stdio: 'ignore', windowsHide: true, windowsVerbatimArguments: true });
          child.unref?.();
          sendJson(res, 200, { ok: true, url });
        } catch (error) { sendJson(res, 400, { ok: false, error: String(error?.message ?? error) }); }
        return;
      }
      if (req.method === 'GET' && path === '/dsh-surfcore-unified/api/memory') {
        if (!core.memory) { sendJson(res, 404, { ok: false, error: '记忆模块未启用' }); return; }
        sendJson(res, 200, { ok: true, active: core.memory.active(), memoryRecords: core.memory.memoryRecords(), manual: core.memory.listManual(100) });
        return;
      }
      if (req.method === 'POST' && path === '/dsh-surfcore-unified/api/memory/review') {
        if (!core.memory?.runMemoryReview) { sendJson(res, 404, { ok: false, error: '记忆模块未启用' }); return; }
        try {
          const result = await core.memory.runMemoryReview();
          sendJson(res, 200, result);
        } catch (error) { sendJson(res, 500, { ok: false, error: String(error?.message ?? error) }); }
        return;
      }
      if (req.method === 'POST' && path === '/dsh-surfcore-unified/api/memory/add') {
        if (!core.memory?.add) { sendJson(res, 404, { ok: false, error: '记忆模块未启用' }); return; }
        let body;
        try { body = await readJsonBody(req); } catch (error) { sendJson(res, 400, { ok: false, error: String(error?.message ?? error) }); return; }
        try {
          const record = core.memory.add(body ?? {});
          sendJson(res, 200, { ok: true, record, memoryRecords: core.memory.memoryRecords() });
        } catch (error) { sendJson(res, 400, { ok: false, error: String(error?.message ?? error) }); }
        return;
      }
      if (req.method === 'POST' && path === '/dsh-surfcore-unified/api/memory/remove') {
        if (!core.memory?.remove) { sendJson(res, 404, { ok: false, error: '记忆模块未启用' }); return; }
        let body;
        try { body = await readJsonBody(req); } catch (error) { sendJson(res, 400, { ok: false, error: String(error?.message ?? error) }); return; }
        const removed = core.memory.remove(String(body?.id ?? ''));
        sendJson(res, 200, { ok: true, removed, memoryRecords: core.memory.memoryRecords() });
        return;
      }
      if (req.method === 'GET' && path === '/dsh-surfcore-unified/api/vector-memory') {
        if (!core.memory?.vectorStatus) { sendJson(res, 404, { ok: false, error: '记忆模块未启用' }); return; }
        sendJson(res, 200, core.memory.vectorStatus());
        return;
      }
      if (req.method === 'POST' && path === '/dsh-surfcore-unified/api/vector-memory') {
        if (!core.memory?.vectorMaintain) { sendJson(res, 404, { ok: false, error: '记忆模块未启用' }); return; }
        let body;
        try { body = await readJsonBody(req); } catch (error) { sendJson(res, 400, { ok: false, error: String(error?.message ?? error) }); return; }
        const action = String(body?.action ?? 'maintain');
        if (action !== 'maintain' && action !== 'rebuild') { sendJson(res, 400, { ok: false, error: '不支持的向量记忆操作' }); return; }
        try {
          const result = await core.memory.vectorMaintain({ forceRebuild: action === 'rebuild' });
          sendJson(res, result.ok ? 200 : 500, result);
        } catch (error) { sendJson(res, 500, { ok: false, error: String(error?.message ?? error) }); }
        return;
      }
      if (req.method === 'GET' && path === '/dsh-surfcore-unified/api/characters') {
        if (!core.memory?.charactersInfo) { sendJson(res, 404, { ok: false, error: '记忆模块未启用' }); return; }
        sendJson(res, 200, core.memory.charactersInfo());
        return;
      }
      if (req.method === 'POST' && path === '/dsh-surfcore-unified/api/characters') {
        if (!core.memory?.switchCharacter) { sendJson(res, 404, { ok: false, error: '记忆模块未启用' }); return; }
        let body;
        try { body = await readJsonBody(req); } catch (error) { sendJson(res, 400, { ok: false, error: String(error?.message ?? error) }); return; }
        try {
          const action = String(body?.action ?? '');
          if (action === 'load') { const result = core.memory.switchCharacter(String(body?.id ?? '')); sendJson(res, result.ok ? 200 : 400, result); return; }
          if (action === 'create') { const result = core.memory.createCharacter(body ?? {}); sendJson(res, result.ok ? 200 : 400, result); return; }
          if (action === 'snapshot') { const result = core.memory.snapshotCharacter(body ?? {}); sendJson(res, result.ok ? 200 : 400, result); return; }
          if (action === 'restore') { const result = core.memory.restoreSnapshot(String(body?.slot ?? '')); sendJson(res, result.ok ? 200 : 400, result); return; }
          if (action === 'delete') { const result = core.memory.deleteCharacter(String(body?.id ?? '')); sendJson(res, result.ok ? 200 : 400, result); return; }
          sendJson(res, 400, { ok: false, error: '未知角色操作' });
        } catch (error) { sendJson(res, 500, { ok: false, error: String(error?.message ?? error) }); }
        return;
      }
      if (req.method === 'POST' && path === '/dsh-surfcore-unified/api/character/export') {
        let body;
        try { body = await readJsonBody(req); } catch (error) { sendJson(res, 400, { ok: false, error: String(error?.message ?? error) }); return; }
        try {
          const format = String(body?.format ?? 'bundle').trim().toLowerCase() === 'text' ? 'text' : 'bundle';
          const rawDir = String(body?.dir ?? '').trim();
          const dir = rawDir ? (nodePath.isAbsolute(rawDir) ? rawDir : nodePath.resolve(core.dataDir, rawDir)) : '';
          const out = String(body?.out ?? '').trim() || '';
          const opts = { dataDir: core.dataDir, out, dir, skipBackups: body?.skipBackups === true };
          const result = format === 'text' ? exportCharacterText(opts) : exportCharacter(opts);
          sendJson(res, result.ok ? 200 : 400, result);
        } catch (error) { sendJson(res, 500, { ok: false, error: String(error?.message ?? error) }); }
        return;
      }
      if (req.method === 'POST' && path === '/dsh-surfcore-unified/api/character/import') {
        let body;
        try { body = await readJsonBody(req); } catch (error) { sendJson(res, 400, { ok: false, error: String(error?.message ?? error) }); return; }
        try {
          const result = importCharacter({ dataDir: core.dataDir, file: String(body?.file ?? ''), asNewId: String(body?.asNewId ?? ''), setCurrent: body?.setCurrent === true });
          if (result.ok) { try { await reloadModule(core, 'memory'); } catch {} }
          sendJson(res, result.ok ? 200 : 400, result);
        } catch (error) { sendJson(res, 500, { ok: false, error: String(error?.message ?? error) }); }
        return;
      }
      if (req.method === 'POST' && path === '/dsh-surfcore-unified/api/data-pack/import') {
        let body;
        try { body = await readJsonBody(req); } catch (error) { sendJson(res, 400, { ok: false, error: String(error?.message ?? error) }); return; }
        try {
          const result = importDataPack({
            dataDir: core.dataDir,
            file: String(body?.file ?? ''),
            liveStateDb: core.state?.db ?? null,
            password: String(body?.password ?? ''),
          });
          if (result.ok) {
            try { await reloadModule(core, 'memory'); } catch {}
          }
          sendJson(res, result.ok ? 200 : 400, result);
        } catch (error) { sendJson(res, 500, { ok: false, error: String(error?.message ?? error) }); }
        return;
      }
      if (req.method === 'GET' && path === '/dsh-surfcore-unified/api/persona') {
        if (!core.memory?.personaData) { sendJson(res, 404, { ok: false, error: '记忆模块未启用' }); return; }
        sendJson(res, 200, core.memory.personaData());
        return;
      }
      if (req.method === 'GET' && path === '/dsh-surfcore-unified/api/watch-history') {
        if (!core.memory?.watchHistory) { sendJson(res, 404, { ok: false, error: '记忆模块未启用' }); return; }
        sendJson(res, 200, { ok: true, entries: core.memory.watchHistory(500) });
        return;
      }
      if (req.method === 'POST' && path === '/dsh-surfcore-unified/api/notify/test') {
        let body = {};
        try { body = await readJsonBody(req); } catch (error) { sendJson(res, 400, { ok: false, error: String(error?.message ?? error) }); return; }
        try {
          const result = await sendNotification(core, String(body?.text || '这是一条测试通知 ✓'), { title: String(body?.title || 'SurfCore 通知测试') });
          sendJson(res, result.ok ? 200 : 400, result);
        } catch (error) { sendJson(res, 500, { ok: false, error: String(error?.message ?? error) }); }
        return;
      }
      if (req.method === 'GET' && path === '/dsh-surfcore-unified/api/diagnostics/logs') {
        const url = new URL(req.url || '/', 'http://127.0.0.1');
        sendJson(res, 200, { ok: true, lines: getLogs(Number(url.searchParams.get('lines')) || 200) });
        return;
      }
      if (req.method === 'GET' && path === '/dsh-surfcore-unified/api/eval/report') {
        const dir = nodePath.join(PLUGIN_ROOT, 'eval', 'reports');
        let markdown = '';
        let summary = null;
        try { markdown = fs.readFileSync(nodePath.join(dir, 'latest.md'), 'utf8'); } catch {}
        try {
          const j = JSON.parse(fs.readFileSync(nodePath.join(dir, 'latest.json'), 'utf8'));
          summary = { at: j.at || '', total: Number(j.total) || 0, passed: Number(j.passed) || 0, failed: Number(j.failed) || 0, elapsedMs: Number(j.elapsedMs) || 0, git: j.git || '' };
        } catch {}
        sendJson(res, 200, { ok: true, exists: Boolean(markdown), markdown, summary });
        return;
      }
      if (req.method === 'GET' && path === '/dsh-surfcore-unified/api/vendor') {
        let markdown = '';
        try { markdown = fs.readFileSync(nodePath.join(PLUGIN_ROOT, 'docs', 'VENDOR.md'), 'utf8'); } catch {}
        res.writeHead(200, { 'content-type': 'text/markdown; charset=utf-8', 'cache-control': 'no-store' });
        res.end(markdown || '# vendor 清单\n\n文档缺失');
        return;
      }
      if (req.method === 'POST' && path === '/dsh-surfcore-unified/api/eval/run') {
        if (evalRunning) { sendJson(res, 409, { ok: false, error: '评测正在运行，请稍等' }); return; }
        evalRunning = true;
        const script = nodePath.join(PLUGIN_ROOT, 'eval', 'run-behavior.mjs');
        execFile(process.execPath, [script], { cwd: PLUGIN_ROOT, timeout: 120000, maxBuffer: 8 * 1024 * 1024, windowsHide: true }, (error, stdout, stderr) => {
          evalRunning = false;
          const code = Number(error?.code) || 0;
          let summary = null;
          try {
            const j = JSON.parse(fs.readFileSync(nodePath.join(PLUGIN_ROOT, 'eval', 'reports', 'latest.json'), 'utf8'));
            summary = { at: j.at || '', total: Number(j.total) || 0, passed: Number(j.passed) || 0, failed: Number(j.failed) || 0, elapsedMs: Number(j.elapsedMs) || 0, git: j.git || '' };
          } catch {}
          sendJson(res, 200, {
            ok: !error,
            code,
            summary,
            output: String(stdout || '').slice(-4000),
            stderr: String(stderr || error?.message || '').slice(-2000),
          });
        });
        return;
      }
      if (req.method === 'GET' && path === '/dsh-surfcore-unified/api/perf') {
        sendJson(res, 200, { ok: true, ...(core.perf?.stats?.() ?? {}) });
        return;
      }
      if (req.method === 'GET' && path === '/dsh-surfcore-unified/api/align') {
        sendJson(res, 200, alignmentSnapshot(core));
        return;
      }
      if (req.method === 'POST' && path === '/dsh-surfcore-unified/api/align') {
        let body;
        try { body = await readJsonBody(req); } catch (error) { sendJson(res, 400, { ok: false, error: String(error?.message ?? error) }); return; }
        try {
          if (body?.action === 'add') { const record = addAlignment(core, body?.link ?? {}); sendJson(res, 200, { ok: true, record, ...alignmentSnapshot(core) }); return; }
          if (body?.action === 'delete') { const removed = removeAlignment(core, body?.id); sendJson(res, removed ? 200 : 404, { ok: removed, ...alignmentSnapshot(core) }); return; }
          if (body?.action === 'update') { const record = updateAlignment(core, body?.id, body?.patch ?? {}); sendJson(res, record ? 200 : 404, { ok: Boolean(record), record, ...alignmentSnapshot(core) }); return; }
          if (body?.action === 'import') { const result = importAlignments(core, body?.payload ?? [], { merge: body?.merge !== false }); sendJson(res, 200, { ok: true, ...result, ...alignmentSnapshot(core) }); return; }
          if (body?.action === 'scan') { const result = scanAlignmentCandidates(core); sendJson(res, 200, { ok: true, ...result, ...alignmentSnapshot(core) }); return; }
          if (body?.action === 'confirmCandidate') { const record = confirmAlignmentCandidate(core, body?.id); sendJson(res, 200, { ok: true, record, ...alignmentSnapshot(core) }); return; }
          if (body?.action === 'rejectCandidate') { const removed = rejectAlignmentCandidate(core, body?.id); sendJson(res, removed ? 200 : 404, { ok: removed, ...alignmentSnapshot(core) }); return; }
          sendJson(res, 400, { ok: false, error: '未知对齐操作' });
        } catch (error) { sendJson(res, 400, { ok: false, error: String(error?.message ?? error) }); }
        return;
      }
      if (req.method === 'GET' && path === '/dsh-surfcore-unified/api/voice/voices') {
        if (!core.voice?.listVoices) { sendJson(res, 404, { ok: false, error: '语音模块未启用' }); return; }
        try {
          const result = await core.voice.listVoices();
          sendJson(res, 200, { ...(result || {}), volumeDb: core.voice.volumeDb?.() ?? 0 });
        } catch (error) { sendJson(res, 500, { ok: false, error: String(error?.message ?? error) }); }
        return;
      }
      if (req.method === 'POST' && path === '/dsh-surfcore-unified/api/voice/preview') {
        if (!core.voice?.synthesize) { sendJson(res, 404, { ok: false, error: '语音模块未启用' }); return; }
        let body;
        try { body = await readJsonBody(req); } catch (error) { sendJson(res, 400, { ok: false, error: String(error?.message ?? error) }); return; }
        try {
          const text = String(body?.text || '你好啊，我是小鲸鱼白米。').slice(0, 80);
          const voice = String(body?.voice || '').trim();
          const audio = await core.voice.synthesize(text, { voice, raw: true });
          const buf = fs.readFileSync(audio.path);
          sendJson(res, 200, { ok: true, voice, text, bytes: buf.length, durationMs: audio.durationMs ?? 0, audio: buf.toString('base64') });
        } catch (error) { sendJson(res, 500, { ok: false, error: String(error?.message ?? error) }); }
        return;
      }
      if (req.method === 'POST' && path === '/dsh-surfcore-unified/api/voice/volume') {
        let body;
        try { body = await readJsonBody(req); } catch (error) { sendJson(res, 400, { ok: false, error: String(error?.message ?? error) }); return; }
        const db = parseVolumeDb(body?.volumeDb);
        if (!Number.isFinite(db)) { sendJson(res, 400, { ok: false, error: 'volumeDb 需在 -12 ~ 12 之间（步进 0.5 dB）' }); return; }
        core.config.advanced ??= {};
        core.config.advanced.socialV2 ??= {};
        core.config.advanced.socialV2.voice ??= {};
        core.config.advanced.socialV2.voice.volumeDb = db;
        saveConfig(core.dataDir, core.config);
        sendJson(res, 200, { ok: true, volumeDb: db });
        return;
      }
      if (await handleSingRoutes({ req, res, path, core, sendJson, readJsonBody })) return;
      if (req.method === 'GET' && path === '/dsh-surfcore-unified/api/voice/packs') {
        const packs = core.voice?.packs?.();
        if (!packs?.list) { sendJson(res, 404, { ok: false, error: '语音包管理器未就绪' }); return; }
        try { sendJson(res, 200, await packs.list()); }
        catch (error) { sendJson(res, 500, { ok: false, error: String(error?.message ?? error) }); }
        return;
      }
      if (req.method === 'POST' && path === '/dsh-surfcore-unified/api/voice/packs') {
        const packs = core.voice?.packs?.();
        if (!packs) { sendJson(res, 404, { ok: false, error: '语音包管理器未就绪' }); return; }
        let body;
        try { body = await readJsonBody(req); } catch (error) { sendJson(res, 400, { ok: false, error: String(error?.message ?? error) }); return; }
        const action = String(body?.action || '');
        const id = String(body?.id || '');
        try {
          if (action === 'install') { const r = await packs.install(id, { force: body?.force === true, mirror: String(body?.mirror || '') }); sendJson(res, 200, r ?? { ok: true }); return; }
          if (action === 'start') { const r = await packs.start(id); sendJson(res, 200, r ?? { ok: true }); return; }
          if (action === 'stop') { const r = await packs.stop(id); sendJson(res, 200, r ?? { ok: true }); return; }
          if (action === 'activate') { const r = await packs.activate(id); sendJson(res, 200, r ?? { ok: true }); return; }
          if (action === 'remove') { const r = await packs.remove(id); sendJson(res, 200, r ?? { ok: true }); return; }
          if (action === 'cancelInstall') { const r = await packs.cancelInstall(id); sendJson(res, 200, r ?? { ok: true }); return; }
          if (action === 'inspectImport') { const r = await packs.inspectImport(id, String(body?.sourceDir || '')); sendJson(res, 200, r ?? { ok: true }); return; }
          if (action === 'startImport') { const r = await packs.startImport(id, { sourceDir: String(body?.sourceDir || ''), allowUnverified: body?.allowUnverified === true }); sendJson(res, 200, r ?? { ok: true }); return; }
          if (action === 'cancelImport') { const r = await packs.cancelImport(id); sendJson(res, 200, r ?? { ok: true }); return; }
          if (action === 'deleteImportSource') { const r = await packs.deleteImportSource(id, String(body?.sourceDir || '')); sendJson(res, 200, r ?? { ok: true }); return; }
          if (action === 'deleteImportBackup') { const r = await packs.deleteImportBackup(id, String(body?.backupDir || '')); sendJson(res, 200, r ?? { ok: true }); return; }
          if (action === 'test') { const r = await packs.test(id); sendJson(res, r?.ok === false ? 400 : 200, r ?? { ok: true }); return; }
          sendJson(res, 400, { ok: false, error: '未知语音包操作' });
        } catch (error) { sendJson(res, 400, { ok: false, error: String(error?.message ?? error) }); }
        return;
      }
      if (req.method === 'POST' && path === '/dsh-surfcore-unified/api/persona') {
        if (!core.memory?.personaSave) { sendJson(res, 404, { ok: false, error: '记忆模块未启用' }); return; }
        let body;
        try { body = await readJsonBody(req); } catch (error) { sendJson(res, 400, { ok: false, error: String(error?.message ?? error) }); return; }
        try {
          const result = core.memory.personaSave(body ?? {});
          sendJson(res, result.ok ? 200 : 400, result);
        } catch (error) { sendJson(res, 500, { ok: false, error: String(error?.message ?? error) }); }
        return;
      }
      if (req.method === 'GET' && path === '/dsh-surfcore-unified/api/knowledge/feedback') {
        if (!core.knowledge?.feedbackStatus) { sendJson(res, 404, { ok: false, error: '梗百科模块未启用' }); return; }
        sendJson(res, 200, { ok: true, status: core.knowledge.feedbackStatus() });
        return;
      }
      if (req.method === 'POST' && path === '/dsh-surfcore-unified/api/knowledge/feedback/claim') {
        if (!core.knowledge?.claimFeedback) { sendJson(res, 404, { ok: false, error: '梗百科模块未启用' }); return; }
        let body;
        try { body = await readJsonBody(req); } catch (error) { sendJson(res, 400, { ok: false, error: String(error?.message ?? error) }); return; }
        try {
          const result = await core.knowledge.claimFeedback({
            contact: body?.contact ?? core.config.knowledge?.feedbackContact ?? '',
            nickname: body?.nickname ?? core.config.knowledge?.feedbackNickname ?? '',
          });
          sendJson(res, result.ok ? 200 : 400, result);
        } catch (error) { sendJson(res, 500, { ok: false, error: String(error?.message ?? error) }); }
        return;
      }
      if (req.method === 'POST' && path === '/dsh-surfcore-unified/api/settings') {
        let body;
        try { body = await readJsonBody(req); } catch (error) { sendJson(res, 400, { ok: false, error: String(error?.message ?? error) }); return; }
        try {
          const { biliConfig: biliPatch, ...configPatch } = body ?? {};
          const { config, reloadRequired, reloadModules = [] } = applySettingsPatch(core.config, configPatch);
          if (biliPatch !== undefined) applyBiliConfigPatch(core, biliPatch);
          saveConfig(core.dataDir, config);
          for (const key of Object.keys(core.config)) delete core.config[key];
          Object.assign(core.config, config);
          // 只有 QQ 连接配置相对上次连接确实变化时才重连（不受进行中的 QQ 轮次影响）。
          let reconnectRequired = false;
          let reconnected = false;
          try {
            const qqEnabled = core.config.modules?.qq?.enabled !== false && core.config.qq?.enabled !== false;
            reconnectRequired = qqEnabled && core.qq?.needsReconnect?.() === true && typeof core.reloadModule === 'function';
            if (reconnectRequired) {
              await core.reloadModule('qq');
              // 确认真的连上再报成功；最多等 2 秒。
              const deadline = Date.now() + 2000;
              while (Date.now() < deadline) {
                if (core.qq?.status?.().connected === true) { reconnected = true; break; }
                await new Promise((resolve) => setTimeout(resolve, 100));
              }
            }
          } catch (error) {
            core.log?.(`[api] qq auto reconnect failed: ${String(error?.message ?? error)}`);
          }
          // 需要重载的模块在无进行中任务时自动重载；QQ 有进行中轮次时保留提示。
          const reloaded = [];
          const reloadIds = [...new Set(Array.isArray(reloadModules) ? reloadModules : [])];
          for (const id of reloadIds) {
            if (id === 'qq' && reconnected) { reloaded.push(id); continue; }
            if (id === 'qq' && reconnectRequired) continue;
            if (id === 'qq' && (core.qq?.status?.().pending ?? 0) > 0) continue;
            if (typeof core.reloadModule !== 'function') continue;
            try {
              await core.reloadModule(id);
              reloaded.push(id);
            } catch (error) {
              core.log?.(`[api] auto reload ${id} failed: ${String(error?.message ?? error)}`);
            }
          }
          const remainingReload = reloadRequired && !(reloadIds.length && reloadIds.every((id) => reloaded.includes(id)));
          sendJson(res, 200, { ok: true, config: publicConfig(core.config), biliConfig: core.bili?.config?.() ?? null, reloadRequired: remainingReload, reloaded, reconnectRequired, reconnected });
        } catch (error) {
          sendJson(res, 400, { ok: false, error: String(error?.message ?? error) });
        }
        return;
      }
      if (req.method === 'POST' && path === '/dsh-surfcore-unified/api/persona/preset') {
        if (!core.memory?.personaPreset) { sendJson(res, 404, { ok: false, error: '记忆模块未启用' }); return; }
        let body;
        try { body = await readJsonBody(req); } catch (error) { sendJson(res, 400, { ok: false, error: String(error?.message ?? error) }); return; }
        try {
          const result = core.memory.personaPreset(body ?? {});
          sendJson(res, result.ok ? 200 : 400, result);
        } catch (error) { sendJson(res, 500, { ok: false, error: String(error?.message ?? error) }); }
        return;
      }
      if (req.method === 'GET' && path === '/dsh-surfcore-unified/api/growth') {
        if (!core.memory?.growthData) { sendJson(res, 404, { ok: false, error: '记忆模块未启用' }); return; }
        sendJson(res, 200, core.memory.growthData());
        return;
      }
      if (req.method === 'POST' && path === '/dsh-surfcore-unified/api/growth/reset') {
        if (!core.memory?.growthReset) { sendJson(res, 404, { ok: false, error: '记忆模块未启用' }); return; }
        try {
          const result = core.memory.growthReset();
          sendJson(res, result.ok ? 200 : 400, result);
        } catch (error) { sendJson(res, 500, { ok: false, error: String(error?.message ?? error) }); }
        return;
      }
      if (req.method === 'GET' && path === '/dsh-surfcore-unified/api/mood') {
        if (!core.memory?.moodData) { sendJson(res, 404, { ok: false, error: '记忆模块未启用' }); return; }
        sendJson(res, 200, core.memory.moodData());
        return;
      }
      if (req.method === 'POST' && path === '/dsh-surfcore-unified/api/mood/reset') {
        if (!core.memory?.moodReset) { sendJson(res, 404, { ok: false, error: '记忆模块未启用' }); return; }
        try {
          const result = core.memory.moodReset();
          sendJson(res, result.ok ? 200 : 400, result);
        } catch (error) { sendJson(res, 500, { ok: false, error: String(error?.message ?? error) }); }
        return;
      }
      if (req.method === 'GET' && path === '/dsh-surfcore-unified/api/bili-growth') {
        if (!core.memory?.biliGrowthData) { sendJson(res, 404, { ok: false, error: '记忆模块未启用' }); return; }
        sendJson(res, 200, core.memory.biliGrowthData());
        return;
      }
      if (req.method === 'POST' && path === '/dsh-surfcore-unified/api/bili-growth/reset') {
        if (!core.memory?.biliGrowthReset) { sendJson(res, 404, { ok: false, error: '记忆模块未启用' }); return; }
        try {
          const result = core.memory.biliGrowthReset();
          sendJson(res, result.ok ? 200 : 400, result);
        } catch (error) { sendJson(res, 500, { ok: false, error: String(error?.message ?? error) }); }
        return;
      }
      sendJson(res, 404, { ok: false, error: '未知接口' });
    } catch (error) {
      core.log?.(`[api] error: ${String(error?.message ?? error)}`);
      try { sendJson(res, 500, { ok: false, error: String(error?.message ?? error) }); } catch {}
    }
  }
  return { handle };
}

export function registerApi(ctx, core) {
  const api = createApi(core);
  const dispose = ctx.webServer.register({
    kind: 'prefix',
    path: '/dsh-surfcore-unified/api',
    auth: 'required',
    handler: api.handle,
  });
  let petDispose = null;
  try {
    const petClient = fileURLToPath(new URL('../vendor/dshpet-dshwe/pet-client-esm.js', import.meta.url));
    petDispose = ctx.webServer.register({
      kind: 'exact',
      path: '/dsh-surfcore-unified/pet-client.js',
      auth: 'anonymous',
      handler(req, res) {
        if (req.method !== 'GET') { res.statusCode = 405; res.end(); return; }
        try {
          res.statusCode = 200;
          res.setHeader('content-type', 'text/javascript; charset=utf-8');
          res.setHeader('cache-control', 'no-store');
          res.end(fs.readFileSync(petClient));
        } catch (error) {
          res.statusCode = 404; res.end(String(error?.message ?? error));
        }
      },
    });
  } catch (error) {
    core.log?.(`[api] pet client route failed: ${String(error?.message ?? error)}`);
  }
  // 桌宠语音输入由 Electron helper 主进程直接调用（没有 DSH 登录 Cookie）。
  // 只把这两个 POST 接口以 exact 路由匿名暴露（exact 优先于 /api 前缀的 required）；
  // api.handle 内部仍做回环 / Host / Origin / JSON 校验。
  let petVoiceDisposes = [];
  try {
    for (const petPath of ['/dsh-surfcore-unified/api/pet/chat', '/dsh-surfcore-unified/api/pet/voice/transcribe']) {
      petVoiceDisposes.push(ctx.webServer.register({
        kind: 'exact',
        path: petPath,
        auth: 'anonymous',
        handler: api.handle,
      }));
    }
  } catch (error) {
    core.log?.(`[api] pet voice route failed: ${String(error?.message ?? error)}`);
  }
  return {
    api,
    dispose() {
      try { dispose?.(); } catch {}
      try { petDispose?.(); } catch {}
      for (const d of petVoiceDisposes) { try { d?.(); } catch {} }
      petVoiceDisposes = [];
    },
  };
}
