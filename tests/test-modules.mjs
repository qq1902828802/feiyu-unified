import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createUnifiedCore } from '../lib/core.js';
import { normalizeConfig } from '../lib/config.js';
import { createDiaryModule, normalizeDiary } from '../lib/modules/diary.js';
import { createMemoryModule } from '../lib/modules/memory.js';
import { createKnowledgeModule } from '../lib/modules/knowledge.js';
import { createPainterModule } from '../lib/modules/painter.js';
import { createVoiceModule } from '../lib/modules/voice.js';
import { buildQQPrompt } from '../lib/modules/qq.js';
import { createBiliModule } from '../lib/modules/bili.js';
import { createPetModule } from '../lib/modules/pet.js';
import { createApi } from '../lib/api.js';
import { createVoiceAsr } from '../lib/voice-asr.js';
import { DatabaseSync } from 'node:sqlite';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'surfcore-unified-modules-'));
try {
  const dataDir = path.join(tmp, 'data');
  fs.mkdirSync(path.join(dataDir, 'diary'), { recursive: true });
  fs.mkdirSync(path.join(dataDir, 'characters', 'char-test', 'memory'), { recursive: true });
  fs.mkdirSync(path.join(dataDir, 'roles'), { recursive: true });
  fs.writeFileSync(path.join(dataDir, 'diary', 'diary.json'), JSON.stringify({
    unit: { name: 'mood_diary', version: 1 },
    tables: { entries: {
      '2026-12-23': { date: '2026-12-23', text: '今天写日记', ts: 123, peak: { valence: 99 }, drivers: ['不该迁入'] },
      '2026-12-22': { date: '2026-12-22', text: '昨天写日记', ts: 122, low: { stress: 1 } },
    } },
  }));
  fs.writeFileSync(path.join(dataDir, 'characters', 'index.json'), JSON.stringify({ currentId: 'char-test', characters: [{ id: 'char-test', name: '测试角色' }] }));
  fs.writeFileSync(path.join(dataDir, 'characters', 'current.json'), JSON.stringify({ id: 'char-test', name: '测试角色' }));
  fs.writeFileSync(path.join(dataDir, 'characters', 'char-test', 'persona.md'), '# 测试人设\n温柔');
  fs.writeFileSync(path.join(dataDir, 'characters', 'char-test', 'memory', 'memory-card.json'), JSON.stringify({ records: [{ id: 'a' }, { id: 'b' }] }));
  fs.writeFileSync(path.join(dataDir, 'characters', 'char-test', 'memory', 'memory-card-prompt-qq.md'), '记住测试记忆');
  fs.writeFileSync(path.join(dataDir, 'roles', '白米.md'), '# 白米');
  fs.writeFileSync(path.join(dataDir, 'roles', '小咪.md'), '# 小咪');
  fs.writeFileSync(path.join(dataDir, 'bili.config.json'), JSON.stringify({ owner: { mid: '123' }, night: { windows: [] } }));
  fs.writeFileSync(path.join(dataDir, 'bili-memory.json'), JSON.stringify({ entries: [{ id: 'm1' }, { id: 'm2' }] }));
  fs.mkdirSync(path.join(dataDir, 'pet'), { recursive: true });
  fs.writeFileSync(path.join(dataDir, 'pet', 'main-config.jsonc'), JSON.stringify({ pets: [{ id: 'main', name: '蓝色大肥鱼', display: 'desktop' }], voiceEnabled: true }));
  fs.writeFileSync(path.join(dataDir, 'pet', 'memory.json'), '[]');
  fs.mkdirSync(path.join(dataDir, 'knowledge'), { recursive: true });
  const kb = new DatabaseSync(path.join(dataDir, 'knowledge', 'memes.db'));
  kb.exec("CREATE TABLE memes (title TEXT, slug TEXT, tags TEXT, usage TEXT, origin TEXT, other TEXT, summary TEXT, aliases TEXT)");
  kb.prepare('INSERT INTO memes VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run('测试梗', '测试梗', '测试', '用来测试', '测试来源', '', '测试摘要', '别称甲,别称乙');
  kb.close();

  const diary = normalizeDiary(JSON.parse(fs.readFileSync(path.join(dataDir, 'diary', 'diary.json'), 'utf8')));
  assert.deepEqual(Object.keys(diary[0]).sort(), ['date', 'text', 'ts']);
  assert.equal(diary.length, 2);
  assert.ok(!JSON.stringify(diary).includes('valence'));

  const tools = new Map();
  const fakeCtx = { tools: { get: (name) => tools.get(name), register: (tool) => { tools.set(tool.name, tool); return () => tools.delete(tool.name); } } };
  const core = createUnifiedCore({ ctx: fakeCtx, config: normalizeConfig({}), dataDir, modules: [createDiaryModule(), createMemoryModule(), createKnowledgeModule(), createBiliModule(), createPetModule()] });
  await core.start();
  // 工具注册已改为 core/started 后延迟分批注册（见 lib/advanced/deferred-tools.js）
  for (let i = 0; i < 200 && !tools.has('bili_video_info'); i += 1) await new Promise((r) => setTimeout(r, 20));
  assert.equal(core.diary.count(), 2);
  assert.equal(core.diary.get('2026-12-23').text, '今天写日记');
  assert.equal(core.memory.active().name, '测试角色');
  assert.equal(core.memory.memoryRecords(), 2);
  assert.match(core.memory.getPersonaText(), /温柔/);
  assert.match(core.memory.getMemoryPrompt(), /记住测试记忆/);
  // 按会话 / B站块读取 + 文件缓存（mtime/size 变化后重读）
  const groupsFile = path.join(dataDir, 'characters', 'char-test', 'memory', 'memory-card-prompt-qq-groups.json');
  fs.writeFileSync(groupsFile, JSON.stringify({ blocks: { 'private:1001': '按会话记忆块', bili: 'B站记忆块' } }));
  assert.equal(core.memory.getMemoryPrompt(6000, 'private:1001'), '按会话记忆块');
  assert.equal(core.memory.getMemoryPrompt(6000, 'bili'), 'B站记忆块');
  fs.writeFileSync(groupsFile, JSON.stringify({ blocks: { 'private:1001': '更新后的记忆块', bili: 'B站记忆块' } }));
  assert.equal(core.memory.getMemoryPrompt(6000, 'private:1001'), '更新后的记忆块');
  // 人格卡预设：保存、切换、备份、只读保护
  const charDir = path.join(dataDir, 'characters', 'char-test');
  fs.writeFileSync(path.join(charDir, 'persona.full.md'), '旧版人格卡内容');
  const oldPreset = core.memory.personaPreset({ action: 'save', name: '旧版', note: '老版本说明', readonly: true });
  assert.equal(oldPreset.ok, true, JSON.stringify(oldPreset));
  assert.equal(core.memory.personaData().activePresetId, oldPreset.id);
  assert.equal(core.memory.personaData().presets.find((p) => p.id === oldPreset.id).note, '老版本说明');
  fs.writeFileSync(path.join(charDir, 'persona.full.md'), '新版人格卡内容');
  const newPreset = core.memory.personaPreset({ action: 'save', name: '新版', note: '新版本说明' });
  assert.equal(newPreset.ok, true, JSON.stringify(newPreset));
  assert.equal(core.memory.personaPreset({ action: 'note', id: newPreset.id, note: '改过的说明' }).note, '改过的说明');
  assert.equal(core.memory.personaData().presets.find((p) => p.id === newPreset.id).note, '改过的说明');
  assert.equal(core.memory.personaPreset({ action: 'switch', id: oldPreset.id }).ok, true);
  assert.equal(fs.readFileSync(path.join(charDir, 'persona.full.md'), 'utf8'), '旧版人格卡内容');
  assert.equal(core.memory.personaPreset({ action: 'switch', id: newPreset.id }).ok, true);
  assert.equal(fs.readFileSync(path.join(charDir, 'persona.full.md'), 'utf8'), '新版人格卡内容');
  assert.ok(fs.readdirSync(path.join(charDir, 'persona-backups')).length > 0, 'switching presets should back up current persona');
  assert.equal(core.memory.personaPreset({ action: 'delete', id: oldPreset.id }).ok, false, 'readonly preset cannot be deleted');
  assert.equal(core.memory.personaPreset({ action: 'delete', id: newPreset.id }).ok, false, 'active preset cannot be deleted');
  assert.equal(core.memory.personaPreset({ action: 'switch', id: oldPreset.id }).ok, true);
  assert.equal(core.memory.personaPreset({ action: 'delete', id: newPreset.id }).ok, true);
  const beforeManual = core.memory.memoryRecords();
  const manualRecord = core.memory.add({ title: '手动记忆', text: '记住这一条', tags: ['manual'], importance: 60, pinned: true });
  assert.equal(core.memory.memoryRecords(), beforeManual + 1);
  assert.equal(manualRecord.manual, true);
  assert.equal(core.memory.listManual().length, 1);
  assert.equal(core.memory.remove(manualRecord.id), true);
  assert.equal(core.memory.memoryRecords(), beforeManual);
  const prompt = buildQQPrompt(core, '今天怎么样');
  assert.match(prompt, /角色人设/);
  assert.match(prompt, /长期记忆/);
  assert.match(prompt, /记住测试记忆/);
  assert.match(prompt, /今天怎么样/);
  assert.ok(!prompt.includes('今天写日记'), 'diary must not be injected into the chat prompt');
  const hinted = buildQQPrompt(core, '这是测试梗吗');
  assert.match(hinted, /梗百科参考/);
  assert.match(hinted, /测试摘要/);
  assert.equal(core.knowledge.count(), 1);
  assert.equal(core.knowledge.lookup('测试梗').title, '测试梗');
  assert.equal(core.knowledge.lookup('别称乙').title, '测试梗');
  assert.ok(tools.has('search_meme_wiki'), 'knowledge native tool should register when no old tool exists');
  assert.match(await tools.get('search_meme_wiki').execute({ query: '测试梗' }), /测试摘要/);
  assert.ok(tools.has('feedback_meme_wiki'), 'feedback tool should register when no old tool exists');
  assert.match(await tools.get('feedback_meme_wiki').execute({ title: '测试梗', addition: '补充', reason: '测试' }), /还没领凭证/);
  const st = core.status();
  assert.equal(st.modules.find((m) => m.id === 'diary').state, 'ready');
  assert.equal(st.modules.find((m) => m.id === 'memory').state, 'ready');
  assert.equal(st.modules.find((m) => m.id === 'knowledge').state, 'ready');
  assert.equal(st.modules.find((m) => m.id === 'bili').state, 'ready');
  assert.equal(core.bili.memoryEntries(), 2);
  assert.ok(tools.has('bili_read') && tools.has('bili_act'), 'B站 合并工具 should register when config exists');
  const biliReadEnum = tools.get('bili_read').parameters.properties.method.enum;
  assert.ok(biliReadEnum.includes('bili_video_info') && biliReadEnum.includes('bili_debrief'));
  assert.ok(biliReadEnum.includes('bili_search') && biliReadEnum.includes('bili_watch_history'));
  assert.ok(biliReadEnum.includes('bili_comment_digest') && biliReadEnum.includes('bili_likes'));
  assert.ok(biliReadEnum.includes('bili_quota') && biliReadEnum.includes('bili_session') && biliReadEnum.includes('bili_deps'));
  const biliActEnum = tools.get('bili_act').parameters.properties.method.enum;
  assert.ok(biliActEnum.includes('bili_share_dynamic') && biliActEnum.includes('bili_comment') && biliActEnum.includes('bili_dynamic'));
  await assert.rejects(() => tools.get('bili_read').execute({ method: 'bili_search', query: '' }, {}), /query 不能为空/);
  const rendered = tools.get('bili_read').output.render({ method: 'bili_debrief' }, { text: '摘要', images: [{ attachmentId: 'a', mediaType: 'image/png', bytes: 1, width: 1, height: 1 }] });
  assert.equal(rendered[0].type, 'text');
  assert.equal(rendered[1].type, 'image');
  await assert.rejects(() => tools.get('bili_read').execute({ method: 'bili_video_info', bvid: 'not a video' }, {}), /没找到视频号/);
  assert.equal(core.pet.pets().length, 1);
  assert.equal(core.pet.pets()[0].name, '蓝色大肥鱼');
  let extDisposed = false;
  const disposeExt = core.registerModule({ id: 'ext-test', title: '扩展测试', async init() { return () => { extDisposed = true; }; }, status() { return { state: 'ready' }; } });
  await new Promise((r) => setTimeout(r, 20));
  assert.ok(core.modules().some((m) => m.id === 'ext-test'), 'runtime module registration should work');
  disposeExt();
  assert.equal(extDisposed, true, 'module disposer should run on unregister');
  const added = core.diary.add({ date: '2026-12-24', text: '手动补写' });
  assert.equal(added.text, '手动补写');
  assert.equal(core.diary.count(), 3);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dataDir, 'diary', 'diary.json'), 'utf8')).entries.length, 3);
  assert.throws(() => core.diary.add({ date: 'bad', text: 'x' }), /YYYY-MM-DD/);
  assert.equal(core.diary.remove('2026-12-24'), true);
  assert.equal(core.diary.count(), 2);

  const api = createApi(core);
  const fakeRes = () => ({ statusCode: 200, headers: {}, body: '', setHeader(k, v) { this.headers[k] = v; }, end(v = '') { this.body += v; } });
  const listRes = fakeRes();
  await api.handle({ method: 'GET', url: '/dsh-surfcore-unified/api/diary?limit=10', headers: { host: '127.0.0.1:49741' }, socket: { remoteAddress: '127.0.0.1' } }, listRes);
  assert.equal(listRes.statusCode, 200);
  assert.equal(JSON.parse(listRes.body).count, 2);
  const addRes = fakeRes();
  await api.handle({ method: 'POST', url: '/dsh-surfcore-unified/api/diary', headers: { 'content-type': 'application/json', host: '127.0.0.1:49741' }, socket: { remoteAddress: '127.0.0.1' }, body: { date: '2026-12-25', text: '通过 API 写入' } }, addRes);
  assert.equal(addRes.statusCode, 200);
  assert.equal(core.diary.get('2026-12-25').text, '通过 API 写入');
  await core.stop();

  // Painter: skip when old tool exists, otherwise register vendored tools.
  const oldTools = new Map([['doubao_paint', { name: 'doubao_paint' }]]);
  const skipCore = createUnifiedCore({ ctx: { tools: { get: (name) => oldTools.get(name), register: () => () => {} } }, config: normalizeConfig({}), dataDir: path.join(tmp, 'painter-skip'), modules: [createPainterModule()] });
  await skipCore.start();
  assert.equal(skipCore.modules().find((m) => m.id === 'painter').status.delegated, true);
  await skipCore.stop();

  process.env.DSH_NODE = process.execPath;
  const newTools = new Map();
  const painterCtx = {
    tools: { get: (name) => newTools.get(name), register: (tool) => { newTools.set(tool.name, tool); return () => newTools.delete(tool.name); } },
    workingDirectory: { ensure: async () => tmp },
  };
  const painterCore = createUnifiedCore({ ctx: painterCtx, config: normalizeConfig({}), dataDir: path.join(tmp, 'painter-new'), modules: [createPainterModule()] });
  await painterCore.start();
  assert.equal(painterCore.modules().find((m) => m.id === 'painter').state, 'ready');
  assert.ok(newTools.has('doubao_paint') && newTools.has('doubao_ask'), 'painter tools should register after old plugin is gone');
  await painterCore.stop();

  // Voice: health probe + local TTS client through a fake HTTP transport.
  fs.mkdirSync(path.join(tmp, 'voice-data', 'voice'), { recursive: true });
  fs.writeFileSync(path.join(tmp, 'voice-data', 'voice', 'config.toml'), '[server]\nport = 8765\n[voice]\ndefault = "klee-gsv"\n');
  function tinyWav() {
    const samples = Buffer.alloc(4800 * 2); // 0.1s mono 24kHz 16-bit
    const h = Buffer.alloc(44);
    h.write('RIFF', 0); h.writeUInt32LE(36 + samples.length, 4); h.write('WAVE', 8); h.write('fmt ', 12);
    h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(24000, 24);
    h.writeUInt32LE(48000, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36);
    h.writeUInt32LE(samples.length, 40);
    return Buffer.concat([h, samples]);
  }
  const fakeFetch = async (url) => {
    if (String(url).endsWith('/v1/health')) return new Response(JSON.stringify({ ok: true, engines: [{ name: 'gsv', loaded: true, error: null }], queue: { queued: 0 } }), { status: 200, headers: { 'content-type': 'application/json' } });
    if (String(url).endsWith('/docs')) return new Response('<html>gsv docs</html>', { status: 200, headers: { 'content-type': 'text/html' } });
    if (String(url).endsWith('/v1/speak/file')) return new Response(tinyWav(), { status: 200, headers: { 'content-type': 'audio/wav', 'x-duration-ms': '100' } });
    return new Response('not found', { status: 404 });
  };
  const voiceCore = createUnifiedCore({ ctx: {}, config: normalizeConfig({}), dataDir: path.join(tmp, 'voice-data'), modules: [createVoiceModule({ fetchImpl: fakeFetch })] });
  await voiceCore.start();
  assert.equal(voiceCore.modules().find((m) => m.id === 'voice').state, 'ready');
  const audio = await voiceCore.voice.synthesize('你好');
  assert.ok(fs.existsSync(audio.path) && fs.statSync(audio.path).size > 44);
  assert.equal(voiceCore.voice.status().voice, 'klee-gsv');
  assert.equal(voiceCore.voice.status().runtimeReady, false);
  const stopResult = await voiceCore.voice.stopEngine();
  assert.equal(stopResult.skipped, true, 'must not stop an engine it did not start');
  await voiceCore.stop();

  const asr = createVoiceAsr({
    config: { enabled: true, engine: 'qq' },
    log: () => {},
    request: async (action) => action === 'get_record_text' ? { text: '识别出来的语音' } : {},
  });
  assert.equal(await asr.transcribe({ file: 'x' }, { messageId: 123 }), '识别出来的语音');

  // Diary generation through a dedicated preset and fake DSH session controller.
  const genData = path.join(tmp, 'diary-gen');
  fs.mkdirSync(path.join(genData, 'diary'), { recursive: true });
  const listeners = [];
  let createdSession = null;
  const sessionController = {
    async inspect() { throw new Error('not found'); },
    async create(params) { createdSession = params; },
    async prompt({ sessionId, content }) {
      const promptText = content?.[0]?.text || '';
      assert.match(promptText, /请写 2026-12-26 的日记/);
      setTimeout(() => {
        for (const fn of listeners) {
          fn({ id: sessionId }, { type: 'turn/start', data: { turn: 1 } });
          fn({ id: sessionId }, { type: 'assistant/message', data: { turn: 1, message: { content: [{ type: 'text', text: '今天写了新日记。' }] } } });
          fn({ id: sessionId }, { type: 'turn/end', data: { turn: 1 } });
        }
      }, 0);
    },
    async cancel() {},
  };
  const genCtx = { sessionController, on(name, fn) { if (name === 'session/event') listeners.push(fn); return () => {}; } };
  const genCore = createUnifiedCore({ ctx: genCtx, config: normalizeConfig({}), dataDir: genData, modules: [createDiaryModule()] });
  await genCore.start();
  const generated = await genCore.diary.generate({ date: '2026-12-26' });
  assert.equal(createdSession.agentPreset, 'surfcore-diary');
  assert.equal(generated.entry.text, '今天写了新日记。');
  assert.equal(genCore.diary.count(), 1);
  await genCore.stop();

  // Pet chat through the dedicated zero-tool preset.
  const petData = path.join(tmp, 'pet-chat');
  fs.mkdirSync(path.join(petData, 'pet'), { recursive: true });
  fs.writeFileSync(path.join(petData, 'pet', 'main-config.jsonc'), JSON.stringify({ pets: [{ id: 'main', name: '蓝色大肥鱼' }] }));
  const petListeners = [];
  let petCreated = null;
  const petController = {
    async inspect() { throw new Error('not found'); },
    async create(params) { petCreated = params; },
    async prompt({ sessionId }) {
      setTimeout(() => {
        for (const fn of petListeners) {
          fn({ id: sessionId }, { type: 'turn/start', data: { turn: 1 } });
          fn({ id: sessionId }, { type: 'assistant/message', data: { turn: 1, message: { content: [{ type: 'text', text: '我在这儿。' }] } } });
          fn({ id: sessionId }, { type: 'turn/end', data: { turn: 1 } });
        }
      }, 0);
    },
    async cancel() {},
  };
  const petCtx = { sessionController: petController, on(name, fn) { if (name === 'session/event') petListeners.push(fn); return () => {}; } };
  const petCore = createUnifiedCore({ ctx: petCtx, config: normalizeConfig({}), dataDir: petData, modules: [createPetModule()] });
  await petCore.start();
  assert.equal(petCore.modules().find((m) => m.id === 'pet').state, 'ready');
  assert.equal(await petCore.pet.chat('你好'), '我在这儿。');
  assert.equal(petCreated.agentPreset, 'surfcore-pet');
  await petCore.stop();

  // B站 basic scheduler: wake once in a window using the dedicated read-only preset.
  const schedData = path.join(tmp, 'bili-sched');
  fs.mkdirSync(schedData, { recursive: true });
  // 用当前时间附近的窗口，避免 23:59 那一分钟因窗口 00:00–23:59 不含 23:59 而误报。
  const nowMin = new Date().getHours() * 60 + new Date().getMinutes();
  const hhmm = (m) => `${String(Math.floor(((m % 1440) + 1440) % 1440 / 60)).padStart(2, '0')}:${String(((m % 1440) + 1440) % 1440 % 60).padStart(2, '0')}`;
  fs.writeFileSync(path.join(schedData, 'bili.config.json'), JSON.stringify({ owner: { mid: '123' }, night: { windows: [{ start: hhmm(nowMin - 1), end: hhmm(nowMin + 2), wakes: 1 }], minGapMin: 0 } }));
  const schedTools = new Map();
  let schedCreated = null;
  const schedPrompts = [];
  const schedCtx = {
    tools: { get: (n) => schedTools.get(n), register: (t) => { schedTools.set(t.name, t); return () => {}; } },
    sessionController: {
      async inspect() { throw new Error('not found'); },
      async create(params) { schedCreated = params; },
      async prompt({ content }) { schedPrompts.push(content?.[0]?.text || ''); return {}; },
      async cancel() {},
    },
  };
  const schedConfig = normalizeConfig({ bili: { scheduler: { enabled: true } }, modules: { bili: { enabled: true } } });
  const schedCore = createUnifiedCore({ ctx: schedCtx, config: schedConfig, dataDir: schedData, modules: [createBiliModule()] });
  await schedCore.start();
  assert.equal(await schedCore.bili.checkSchedule(), true, 'B站 scheduler should wake in an active window');
  assert.equal(schedCreated.agentPreset, 'surfcore-bili');
  assert.match(schedPrompts[0], /B站自主浏览时间/);
  assert.equal(await schedCore.bili.checkSchedule(), false, 'wakes limit should prevent duplicate wake');
  await schedCore.stop();
  console.log('diary/memory module tests OK');
} finally {
  try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); } catch {}
}
