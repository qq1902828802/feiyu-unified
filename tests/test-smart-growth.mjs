import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createUnifiedCore } from '../lib/core.js';
import { normalizeConfig } from '../lib/config.js';
import { createMemoryModule } from '../lib/modules/memory.js';
import { createEmptyCard, addMemoryRecord } from '../lib/advanced/memory-card.js';
import { buildReviewPrompt, parseReviewOps, applyReviewOps } from '../lib/advanced/memory-review.js';
import { buildQQPrompt } from '../lib/prompt-blocks.js';

const now = Date.parse('2026-12-30T04:00:00Z');

// 1. 复核 prompt 反思模式 + 低置信过滤
const card = createEmptyCard(now);
const mk = (text, extra = {}) => addMemoryRecord(card, { text, source: 'qq-owner', isOwner: true, private: true, direct: true, conversationKey: 'private:1', createdAt: now, sourceId: `qqmsg:${Math.random()}`, ...extra }, {}, now).record;
const a = mk('主人最近喜欢被叫白米');
const prompt = buildReviewPrompt({ card, highlights: [], now, reflection: true, extraContext: '[日记 2026-12-30] 今天和主人聊了白米', windowDays: 7 });
assert.ok(prompt.includes('"op":"reflection"'), 'reflection mode prompt must document reflection op');
assert.ok(prompt.includes('"op":"lesson"'), 'reflection mode prompt must document lesson op');
assert.ok(prompt.includes('"op":"growth"'), 'reflection mode prompt must document growth op');
assert.ok(prompt.includes('今天和主人聊了白米'), 'extra context should be included');
const ops = parseReviewOps('{"ops":[{"op":"reflection","text":"低置信","evidence":[],"confidence":0.2}]}');
assert.equal(ops.length, 1);
const low = applyReviewOps(card, ops, { now, config: {} });
assert.equal(low.applied, 0, 'low-confidence reflection must be skipped');

// 2. 完整 memory 模块：复核产出反思/经验/成长，检索与成长注入
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'scu-smart-growth-'));
const RealDate = Date;
try {
  const dataDir = path.join(tmp, 'data');
  fs.mkdirSync(path.join(dataDir, 'characters', 'char-test', 'memory'), { recursive: true });
  fs.writeFileSync(path.join(dataDir, 'characters', 'index.json'), JSON.stringify({ currentId: 'char-test', characters: [{ id: 'char-test', name: '测试角色' }] }));
  fs.writeFileSync(path.join(dataDir, 'characters', 'current.json'), JSON.stringify({ id: 'char-test', name: '测试角色' }));
  fs.writeFileSync(path.join(dataDir, 'characters', 'char-test', 'persona.md'), '# 测试人设\n温柔');
  fs.writeFileSync(path.join(dataDir, 'characters', 'char-test', 'memory', 'memory-card.json'), JSON.stringify(card));

  const listeners = new Set();
  const sessions = new Set();
  const sessionController = {
    async inspect(sessionId) { if (!sessions.has(sessionId)) throw new Error('not found'); return { id: sessionId }; },
    async create(params) { sessions.add(params.sessionId); return {}; },
    async prompt() {
      const reply = JSON.stringify({ ops: [
        { op: 'reflection', text: '主人最近喜欢被叫白米', evidence: [a.id], confidence: 0.9 },
        { op: 'lesson', text: '这个群不喜欢长消息', scene: 'qq-group', evidence: [a.id], confidence: 0.85 },
        { op: 'growth', field: 'preferences', text: '喜欢短句', evidence: [a.id], confidence: 0.8 },
        { op: 'growth', field: 'habits', text: '晚上更活跃', evidence: [a.id], confidence: 0.8 },
        { op: 'growth', field: 'phase', text: '最近更安静', confidence: 0.8 },
      ] });
      setTimeout(() => {
        for (const fn of listeners) {
          fn({ id: 'session-memory-review-2026-12-30' }, { type: 'turn/start', data: {} });
          fn({ id: 'session-memory-review-2026-12-30' }, { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: reply }] } } });
          fn({ id: 'session-memory-review-2026-12-30' }, { type: 'turn/end', data: {} });
        }
      }, 0);
    },
    async cancel() {},
  };
  const ctx = {
    sessionController,
    workspaceController: { archiveSession: async () => ({}) },
    get(name) { return this[name]; },
    on(name, fn) { if (name !== 'session/event') return () => {}; listeners.add(fn); return () => listeners.delete(fn); },
  };
  const fixed = new RealDate('2026-12-30T05:00:00').getTime();
  class FakeDate extends RealDate {
    constructor(...args) { super(...(args.length ? args : [fixed])); }
    static now() { return fixed; }
  }
  globalThis.Date = FakeDate;
  const core = createUnifiedCore({ ctx, config: normalizeConfig({ advanced: { memoryCard: { enabled: true, review: { enabled: true, hour: 0 } } } }), dataDir, modules: [createMemoryModule()] });
  await core.start();
  try {
    const res = await core.memory.runMemoryReview();
    assert.equal(res.ok, true, JSON.stringify(res));
    assert.equal(res.reflection, true, 'first review should run reflection when no lastReflectionDate');
    assert.ok(res.applied >= 2, 'reflection and lesson should be applied');
    const records = core.memory.memoryRecords();
    assert.ok(records >= 3, 'records should include reflection/lesson');
    const data = core.memory.growthData();
    assert.ok(data.growth.preferences.some((x) => x.text === '喜欢短句'));
    assert.ok(data.growth.habits.some((x) => x.text === '晚上更活跃'));
    assert.ok(!data.growth.phase?.text, 'growth ops per review capped at 2');
    const gp = core.memory.getGrowthPrompt();
    assert.ok(gp.includes('喜欢短句') && gp.includes('晚上更活跃'));

    // 检索：qq 能召回相关记忆，bili 不混入 qq 记录
    const qqHits = core.memory.retrieveMemories({ query: '白米', key: 'private:1', platform: 'qq' });
    assert.ok(qqHits.includes('白米'), 'qq retrieval should include matching record');
    const biliHits = core.memory.retrieveMemories({ query: '白米', key: 'bili', platform: 'bili' });
    assert.ok(!biliHits.includes('主人最近喜欢被叫白米'), 'bili retrieval must not leak qq memory');

    // 短期情绪：独立状态、提示词注入、重置
    assert.equal(core.memory.setMood({ mood: 'happy', intensity: 0.8, reason: '被夸了' }).ok, true);
    assert.ok(core.memory.getMoodPrompt().includes('开心'));
    assert.equal(core.memory.moodData().mood.mood, 'happy');
    assert.equal(core.memory.moodReset().ok, true);
    assert.equal(core.memory.getMoodPrompt(), '');

    // B站见闻卡：独立存储、可检索、可重置
    const bg = core.memory.addBiliGrowth({ text: '看了一个讲老人和猫的纪录片，觉得陪伴很安静', theme: '情感', title: '纪录片', up: '测试UP', bvid: 'BV1test00001' });
    assert.equal(bg.ok, true, JSON.stringify(bg));
    assert.ok(core.memory.getBiliGrowthContext().includes('陪伴很安静'));
    assert.ok(core.memory.retrieveMemories({ query: '陪伴', key: 'private:1', platform: 'qq' }).includes('陪伴很安静'), 'QQ retrieval should include public bili growth cards');
    assert.equal(core.memory.biliGrowthReset().ok, true);
    assert.equal(core.memory.biliGrowthData().items.length, 0);

    // prompt 注入相关记忆 + 成长档案
    const promptCore = {
      config: { advanced: { socialV2: { wait: { mode: 'bridge' }, inject: { mode: 'incremental' } } } },
      memory: {
        getPersonaText: () => 'PERSONA', getMemoryPrompt: () => 'MEMORY', getHighlightsPrompt: () => '',
        getAlignmentText: () => '', getVectorRecall: () => '', retrieveMemories: () => '- 相关记忆内容', getGrowthPrompt: () => '偏好：喜欢短句',
      },
      knowledge: { prefetch: () => [] },
    };
    const p = buildQQPrompt(promptCore, '你好');
    assert.ok(p.includes('【相关记忆】') && p.includes('相关记忆内容'));
    assert.ok(p.includes('【成长档案】') && p.includes('喜欢短句'));

    // 成长重置
    assert.equal(core.memory.growthReset().ok, true);
    assert.equal(core.memory.growthData().growth.preferences.length, 0);
  } finally {
    await core.stop();
  }
} finally {
  globalThis.Date = RealDate;
  fs.rmSync(tmp, { recursive: true, force: true });
}

console.log('smart growth tests OK');
