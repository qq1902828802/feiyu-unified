import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createEmptyCard, addMemoryRecord, mergeMemories } from '../lib/advanced/memory-card.js';
import { buildReviewPrompt, parseReviewOps, applyReviewOps } from '../lib/advanced/memory-review.js';
import { loadHighlights, resolveHighlightsPath } from '../lib/advanced/memory-highlights.js';
import { createUnifiedCore } from '../lib/core.js';
import { normalizeConfig } from '../lib/config.js';
import { createMemoryModule } from '../lib/modules/memory.js';

const now = Date.parse('2026-12-27T00:00:00Z');
const card = createEmptyCard(now);
const mk = (text, extra = {}) => addMemoryRecord(card, { text, source: 'qq-owner', isOwner: true, private: true, direct: true, conversationKey: 'private:1', createdAt: now, sourceId: `qqmsg:${Math.random()}`, ...extra }, {}, now).record;
const a = mk('圣诞老鱼戴红帽子');
const b = mk('圣诞老鱼戴红帽子画画');
const c = mk('大肥鱼 大肥鱼 我喜欢你');
c.pinned = true;
c.tier = 'high';

const prompt = buildReviewPrompt({ card, highlights: [], now });
assert.ok(prompt.includes(a.id), 'prompt lists candidate ids');
assert.ok(prompt.includes('"ops"'));

assert.deepEqual(parseReviewOps('```json\n{"ops":[]}\n```'), []);
assert.equal(parseReviewOps('no json here'), null);

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'scu-mem-review-'));
const hlFile = resolveHighlightsPath(tmpDir);
const ops = [
  { op: 'weight', id: a.id, delta: -5, reason: '闲聊' },
  { op: 'weight', id: c.id, delta: -5, reason: '不能降 pinned' },
  { op: 'tier', id: b.id, tier: 'low', reason: 'x' },
  { op: 'supersede', oldId: b.id, newId: a.id, reason: 'x' },
  { op: 'link', a: a.id, b: c.id, relation: 'related' },
  { op: 'highlight', title: '锚点', eventSummary: 's', coreIdea: '她是会记得我的', whyValuable: '关系的基础', refs: [a.id], class: 'common', weight: 80 },
  { op: 'highlight', title: '无来源', coreIdea: 'x', refs: [], class: 'common' },
  { op: 'bogus' },
];
const res = applyReviewOps(card, ops, { now, config: { weight: { maxAbs: 20, maxStep: 8 } }, highlightsFile: hlFile });
assert.ok(res.applied >= 4, JSON.stringify(res));
assert.ok(a.modelWeight < 0 && a.importance < 58, 'weight applied');
assert.equal(c.modelWeight, 0, 'pinned cannot be downweighted');
assert.equal(b.supersededBy, a.id, 'supersede applied');
assert.ok(Array.isArray(a.links) && a.links.some((l) => l.to === c.id), 'link applied');
const hl = loadHighlights(hlFile);
assert.equal(hl.highlights.length, 1, 'only valid highlight saved (refs gate)');
assert.equal(hl.highlights[0].coreIdea, '她是会记得我的');
const ref = applyReviewOps(card, [{ op: 'reflection', text: '测试反思记录', evidence: [a.id], confidence: 0.9 }], { now, config: {} });
assert.ok(ref.applied >= 1, JSON.stringify(ref));
const refRecord = card.records.find((r) => r.text === '测试反思记录');
assert.equal(refRecord?.kind, 'reflection', 'reflection record must keep kind');
assert.ok(refRecord?.evidence?.includes(a.id), 'reflection record must keep evidence');

// merge
const d = mk('另一条重复 圣诞老鱼');
const e = mk('另一条重复 圣诞老鱼2');
const mr = applyReviewOps(card, [{ op: 'merge', ids: [d.id, e.id], title: '合并测试' }], { now });
assert.ok(mr.applied >= 1, JSON.stringify(mr));
assert.ok(card.records.some((r) => String(r.title || '').includes('合并测试')));
fs.rmSync(tmpDir, { recursive: true, force: true });

// regression: mergeMemories 必须用传入 config 的 maxRecords，不能回退默认 600 把卡裁掉
const big = createEmptyCard(now);
for (let i = 0; i < 700; i += 1) big.records.push({ id: `mem_x${i}`, text: `t${i}`, title: `t${i}`, importance: 50, tier: 'mid', clarity: 'clear', tags: [], createdAt: new Date(now).toISOString(), lastSeenAt: new Date(now).toISOString() });
const mres = mergeMemories(big, ['mem_x0', 'mem_x1'], { title: 'm', pinned: false, now, config: { maxRecords: 2000 } });
assert.ok(mres.ok);
assert.equal(big.records.length, 699, 'merge must not trim records using default maxRecords=600');

// merge 之后 links 不能悬空：指向被合并记录的 link 应映射到合并事件
const lc = createEmptyCard(now);
const lr1 = addMemoryRecord(lc, { text: 'link merge a', source: 'qq-owner', isOwner: true, private: true, direct: true, conversationKey: 'private:1', createdAt: now }, {}, now).record;
const lr2 = addMemoryRecord(lc, { text: 'link merge b', source: 'qq-owner', isOwner: true, private: true, direct: true, conversationKey: 'private:1', createdAt: now }, {}, now).record;
const lr3 = addMemoryRecord(lc, { text: 'link merge c', source: 'qq-owner', isOwner: true, private: true, direct: true, conversationKey: 'private:1', createdAt: now }, {}, now).record;
lr3.links = [{ to: lr1.id, relation: 'related', weight: 1, by: 'auto' }, { to: lr2.id, relation: 'related', weight: 1, by: 'auto' }];
const mr2 = mergeMemories(lc, [lr1.id, lr2.id], { title: 'merge links', pinned: false, now, config: { maxRecords: 2000 } });
assert.ok(mr2.ok);
const l3 = lc.records.find((r) => r.id === lr3.id);
assert.ok(l3.links.every((l) => lc.records.some((r) => r.id === l.to)), 'no dangling links after merge');
assert.ok(l3.links.some((l) => l.to === mr2.event.id), 'links remapped to merged event');

// 每日复核换新 session，并归档上一段（同一 session 一直累积会把旧复核判断带进上下文）。
const sessionDir = fs.mkdtempSync(path.join(os.tmpdir(), 'scu-mem-review-session-'));
const RealDate = Date;
try {
  const dataDir = path.join(sessionDir, 'data');
  fs.mkdirSync(path.join(dataDir, 'characters', 'char-test', 'memory'), { recursive: true });
  fs.writeFileSync(path.join(dataDir, 'characters', 'index.json'), JSON.stringify({ currentId: 'char-test', characters: [{ id: 'char-test', name: '测试角色' }] }));
  fs.writeFileSync(path.join(dataDir, 'characters', 'current.json'), JSON.stringify({ id: 'char-test', name: '测试角色' }));
  fs.writeFileSync(path.join(dataDir, 'characters', 'char-test', 'persona.md'), '# 测试人设\n温柔');
  fs.writeFileSync(path.join(dataDir, 'characters', 'char-test', 'memory', 'memory-card.json'), JSON.stringify(createEmptyCard(now)));

  const listeners = new Set();
  const sessions = new Set(['session-memory-review']);
  const created = [];
  const archived = [];
  const sessionController = {
    async inspect(sessionId) { if (!sessions.has(sessionId)) throw new Error('not found'); return { id: sessionId }; },
    async create(params) { sessions.add(params.sessionId); created.push(params.sessionId); return {}; },
    async prompt({ sessionId }) {
      setTimeout(() => {
        for (const fn of listeners) {
          fn({ id: sessionId }, { type: 'turn/start', data: {} });
          fn({ id: sessionId }, { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: '{"ops":[]}' }] } } });
          fn({ id: sessionId }, { type: 'turn/end', data: {} });
        }
      }, 0);
    },
    async cancel() {},
  };
  const ctx = {
    sessionController,
    workspaceController: { archiveSession: async ({ sessionId }) => { archived.push(sessionId); return {}; } },
    get(name) { return this[name]; },
    on(name, fn) { if (name !== 'session/event') return () => {}; listeners.add(fn); return () => listeners.delete(fn); },
  };
  const cfg = normalizeConfig({});
  const reviewCore = createUnifiedCore({ ctx, config: cfg, dataDir, modules: [createMemoryModule()] });
  await reviewCore.start();
  reviewCore.config.advanced.memoryCard = { enabled: true, review: { enabled: true, hour: 0 } };

  const setNow = (iso) => {
    const fixed = new RealDate(iso).getTime();
    class FakeDate extends RealDate {
      constructor(...args) { super(...(args.length ? args : [fixed])); }
      static now() { return fixed; }
    }
    globalThis.Date = FakeDate;
  };
  const localDay = (iso) => { const d = new RealDate(iso); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

  setNow('2026-12-29T05:00:00');
  await reviewCore.memory.runMemoryReview();
  assert.deepEqual(created, ['session-memory-review-2026-12-29'], 'review must use a fresh daily session id');
  assert.deepEqual(archived, ['session-memory-review'], 'legacy fixed session is archived after the first daily review');
  assert.equal(reviewCore.state.kvGet('memory:reviewSessionId'), 'session-memory-review-2026-12-29');
  assert.equal(reviewCore.state.kvGet('memory:lastReviewDate'), localDay('2026-12-29T05:00:00'));

  await reviewCore.memory.runMemoryReview();
  assert.equal(created.length, 1, 'same-day retry reuses the same review session');
  assert.deepEqual(archived, ['session-memory-review'], 'current review session is not archived');

  setNow('2026-12-30T05:00:00');
  await reviewCore.memory.runMemoryReview();
  assert.deepEqual(created, ['session-memory-review-2026-12-29', 'session-memory-review-2026-12-30']);
  assert.deepEqual(archived, ['session-memory-review', 'session-memory-review-2026-12-29'], 'previous daily session is archived');
  assert.equal(reviewCore.state.kvGet('memory:reviewSessionId'), 'session-memory-review-2026-12-30');
  const doubaoRecord = reviewCore.memory.addDoubaoChat({ summary: '和豆包聊了今天看到的猫', transcript: '猫猫', at: Date.now() });
  assert.equal(doubaoRecord?.source, 'doubao', 'doubao chat should enter the memory card with source=doubao');
  assert.equal(doubaoRecord?.platform, 'qq', 'doubao chat memory should be treated as QQ (platform=qq)');
  assert.equal(doubaoRecord?.scope, 'qq', 'doubao chat memory scope should be qq');
  assert.equal(doubaoRecord?.private, true, 'doubao chat memory should be private');
  assert.equal(doubaoRecord?.conversationKey, 'doubao:chat', 'doubao chat memory keeps its own conversationKey');
  assert.ok(reviewCore.memory.memoryRecords() > 0, 'doubao chat memory record should be stored');
  reviewCore.config.advanced.doubaoChat = { memoryAsPrivate: false };
  const oldDoubao = reviewCore.memory.addDoubaoChat({ summary: '旧行为豆包记录', transcript: '旧', at: Date.now() + 1 });
  assert.equal(oldDoubao?.platform, 'doubao', 'memoryAsPrivate=false keeps old platform=doubao');
  assert.equal(oldDoubao?.scope, 'shared', 'memoryAsPrivate=false keeps old shared scope');
  assert.equal(oldDoubao?.private, false, 'memoryAsPrivate=false keeps old non-private record');
  await reviewCore.stop();
} finally {
  globalThis.Date = RealDate;
  fs.rmSync(sessionDir, { recursive: true, force: true });
}

console.log('memory review tests OK');
