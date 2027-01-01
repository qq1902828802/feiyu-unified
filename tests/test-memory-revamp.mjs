import assert from 'node:assert/strict';
import {
  tierForImportance, ingestInboxLines, createEmptyCard, addMemoryRecord, buildMemoryLinks, applyWeightDecay,
} from '../lib/advanced/memory-card.js';
import { selectLayers, renderLayers } from '../lib/advanced/memory-select.js';
import { normalizeHighlight, renderHighlightsPrompt } from '../lib/advanced/memory-highlights.js';

// tier 阈值
assert.equal(tierForImportance(58, { tierHighMin: 55, tierMidMin: 30 }), 'high');
assert.equal(tierForImportance(40, { tierHighMin: 55, tierMidMin: 30 }), 'mid');
assert.equal(tierForImportance(20, { tierHighMin: 55, tierMidMin: 30 }), 'low');

// ingest：messageId → sourceId
const card = createEmptyCard(Date.now());
const now = Date.parse('2026-12-26T12:00:00Z');
ingestInboxLines(card, [JSON.stringify({ text: '今天画了圣诞老鱼', senderId: '1', sender: '主人', isOwner: true, private: true, kind: 'private', conversationKey: 'private:1', at: now, platform: 'qq', messageId: 257 })], {}, now);
const rec = card.records.find((r) => r.text === '今天画了圣诞老鱼');
assert.ok(rec, 'record ingested');
assert.equal(rec.sourceId, 'qqmsg:257');
assert.ok(['high', 'mid', 'low'].includes(rec.tier));

// tier 过滤：high 注入，mid 只进选读列表，low 不注入
const mk = (id, tier, text, createdAt) => ({ id, text, title: text, tier, importance: tier === 'high' ? 70 : tier === 'mid' ? 40 : 10, clarity: 'clear', createdAt: new Date(createdAt).toISOString(), lastSeenAt: new Date(createdAt).toISOString(), tags: [], platform: 'qq' });
const records = [
  mk('mem_high', 'high', '高价值记忆 圣诞老鱼', now),
  mk('mem_mid', 'mid', '中等价值 画了鲸鱼', now - 1000),
  mk('mem_low', 'low', '低价值 在吗', now - 2000),
];
const sel = selectLayers(records, { platform: 'qq', query: '圣诞老鱼', now, budgets: { total: 2600 } });
const direct = JSON.stringify(['anchor', 'core', 'recent', 'topic', 'random', 'faded'].map((k) => sel.layers[k]));
assert.ok(direct.includes('高价值记忆'), 'high tier injected');
assert.ok(direct.includes('中等价值') === false, 'mid tier not in direct-injection layers');
assert.ok(JSON.stringify(sel.layers.readlist).includes('mem_mid'), 'mid tier appears in readlist (title only)');
assert.ok(direct.includes('低价值') === false && !JSON.stringify(sel.layers.readlist).includes('mem_low'), 'low tier not injected');
const rendered = renderLayers(sel.layers, { budget: 2600 });
assert.ok(rendered.includes('【记忆 · 选读】'), 'readlist layer rendered');

// 精选块：没有 refs 的不收（认知门灌）；渲染只放 coreIdea + whyValuable
assert.equal(normalizeHighlight({ coreIdea: '没有来源', refs: [] }), null);
const hl = normalizeHighlight({ id: 'hl_test', coreIdea: '她是会记得我的', whyValuable: '这是关系的基础', eventSummary: '不要进注入', refs: ['mem_high'], class: 'common', weight: 80 });
assert.ok(hl);
const hp = renderHighlightsPrompt([hl]);
assert.ok(hp.includes('她是会记得我的'));
assert.ok(hp.includes('这是关系的基础'));
assert.ok(!hp.includes('不要进注入'), 'eventSummary should not be rendered in 概述');

// 联想块：相似文本建双向 links
const lc = createEmptyCard(now);
addMemoryRecord(lc, { text: '圣诞老鱼戴红帽子', source: 'qq-owner', isOwner: true, private: true, direct: true, conversationKey: 'private:1', createdAt: now, sourceId: 'qqmsg:1' }, {}, now);
addMemoryRecord(lc, { text: '圣诞老鱼戴红帽子画画', source: 'qq-owner', isOwner: true, private: true, direct: true, conversationKey: 'private:1', createdAt: now + 1000, sourceId: 'qqmsg:2' }, {}, now);
assert.ok(buildMemoryLinks(lc, {}, now + 2000) > 0);
assert.ok(lc.records[0].links.length > 0 && lc.records[1].links.length > 0, 'links are bidirectional');

// 权重回落
const wr = { id: 'mem_w', importance: 70, modelWeight: 6, weightSetAt: new Date(now).toISOString(), createdAt: new Date(now).toISOString() };
const wc = { records: [wr] };
assert.ok(applyWeightDecay(wc, { weight: { maxAbs: 20, maxStep: 8, decayAfterDays: 14, decayPerDay: 1 } }, now + 16 * 86400000) > 0);
assert.ok(wr.modelWeight < 6, 'modelWeight decays after grace period');

console.log('memory revamp tests OK');
