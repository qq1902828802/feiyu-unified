import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  createEmptyCard, addMemoryRecord, normalizeMemoryCardConfig, resolveMemoryCardPaths,
  saveMemoryCardOutputs, ingestInboxLines,
} from '../lib/advanced/memory-card.js';
import { recordsFromInboxLines, vectorRecordVisible } from '../lib/advanced/vector-memory.js';

// 豆包闲聊 = 特殊 QQ 私聊（2027-01-01）：记忆卡/向量/可见性

const now = Date.parse('2027-01-01T00:00:00Z');
const card = createEmptyCard(now);
const cfg = normalizeMemoryCardConfig({});
const lines = [
  JSON.stringify({ text: '在吗', senderId: 'doubao-self', sender: '白米', messageId: 1, isOwner: false, isSelf: true, private: true, kind: 'doubao', direct: true, conversationKey: 'doubao:chat', at: now, platform: 'doubao' }),
  JSON.stringify({ text: '在呀，今天想聊什么', senderId: 'doubao', sender: '豆包', messageId: 2, isOwner: false, isSelf: false, private: true, kind: 'doubao', direct: true, conversationKey: 'doubao:chat', at: now + 1, platform: 'doubao' }),
];
const res = ingestInboxLines(card, lines, cfg, now);
assert.equal(res.added, 2, 'doubao Q/A should be ingested into memory card');
const recs = card.records.filter((r) => r.source === 'doubao');
assert.equal(recs.length, 2);
for (const r of recs) {
  assert.equal(r.platform, 'qq', 'doubao record platform should normalize to qq');
  assert.equal(r.scope, 'qq', 'doubao record scope should be qq');
  assert.equal(r.private, true, 'doubao record should be private');
  assert.equal(r.conversationKey, 'doubao:chat');
  assert.ok(r.tags.includes('doubao') && r.tags.includes('chat') && r.tags.includes('qq'));
}
const selfRec = recs.find((r) => r.isSelf === true);
const answerRec = recs.find((r) => r.isSelf !== true);
assert.equal(selfRec?.speaker, '白米');
assert.equal(answerRec?.speaker, '豆包');
assert.match(answerRec?.title || '', /和豆包聊天/);

// 主人私聊 + 群聊记录
addMemoryRecord(card, { source: 'qq-owner', isOwner: true, private: true, scope: 'qq', platform: 'qq', conversationKey: 'private:1001', text: '主人私聊里的秘密', direct: true, createdAt: now, sourceId: 'qqmsg:owner1' }, cfg, now);
addMemoryRecord(card, { source: 'qq-group', scope: 'qq', platform: 'qq', conversationKey: 'group:2001', text: '群里聊的事', direct: false, createdAt: now, sourceId: 'qqmsg:g1' }, cfg, now);

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'scu-doubao-private-'));
try {
  const paths = resolveMemoryCardPaths(path.join(tmp, 'memory'));
  const saved = saveMemoryCardOutputs(paths, card, cfg, now, { ownerPrivateKey: 'private:1001' });
  const groups = JSON.parse(fs.readFileSync(saved.promptQqGroups, 'utf8'));
  const ownerBlock = groups.blocks['private:1001'] || '';
  assert.ok(ownerBlock.includes('[豆包]'), 'owner private block should include doubao records with [豆包] prefix');
  assert.ok(ownerBlock.includes('今天想聊什么'), 'owner private block should include doubao answer');
  assert.ok((groups.blocks['doubao:chat'] || '').includes('今天想聊什么'), 'doubao chat block should include its own records');
  const groupBlock = groups.blocks['group:2001'] || '';
  assert.ok(!groupBlock.includes('今天想聊什么'), 'group block must not include doubao records');
  assert.ok(!groupBlock.includes('[豆包]'), 'group block must not include [豆包]');

  const cfgOff = normalizeMemoryCardConfig({ sharing: { ownerPrivateReadsDoubao: false } });
  const saved2 = saveMemoryCardOutputs(paths, card, cfgOff, now, { ownerPrivateKey: 'private:1001' });
  const groups2 = JSON.parse(fs.readFileSync(saved2.promptQqGroups, 'utf8'));
  assert.ok(!(groups2.blocks['private:1001'] || '').includes('今天想聊什么'), 'ownerPrivateReadsDoubao=false should hide doubao records from owner private block');
  assert.ok((groups2.blocks['doubao:chat'] || '').includes('今天想聊什么'), 'doubao chat block still sees its own records');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

// 向量记忆
const vrecs = recordsFromInboxLines(lines, { now });
assert.equal(vrecs.length, 2);
const vAnswer = vrecs.find((r) => r.isSelf !== true);
assert.equal(vAnswer?.source, 'doubao');
assert.equal(vAnswer?.platform, 'qq');
assert.equal(vAnswer?.scope, 'qq');
assert.equal(vAnswer?.private, true);
assert.equal(vAnswer?.conversationKey, 'doubao:chat');
assert.equal(vAnswer?.importance, 50);
assert.ok(vAnswer?.tags.includes('doubao'));
const vis = (entry, opts) => vectorRecordVisible(entry, { platform: 'qq', ownerPrivateKey: 'private:1001', ...opts });
assert.equal(vis(vAnswer, { conversationKey: 'doubao:chat' }), true, 'doubao chat sees doubao records');
assert.equal(vis(vAnswer, { conversationKey: 'private:1001' }), true, 'owner private sees doubao records by default');
assert.equal(vis(vAnswer, { conversationKey: 'private:1001', ownerPrivateReadsDoubao: false }), false, 'owner private switch off hides doubao');
assert.equal(vis(vAnswer, { conversationKey: 'group:2001' }), false, 'groups never see doubao records');
assert.equal(vis(vAnswer, { conversationKey: 'private:9999' }), false, 'other private chats never see doubao records');
const ownerVec = recordsFromInboxLines([JSON.stringify({ text: '主人私聊内容', senderId: '1001', sender: '主人', isOwner: true, private: true, kind: 'private', conversationKey: 'private:1001', platform: 'qq', at: now })], { now })[0];
assert.equal(vis(ownerVec, { conversationKey: 'private:1001' }), true);
assert.equal(vis(ownerVec, { conversationKey: 'group:2001' }), false, 'groups must not see owner private vector records');
assert.equal(vis(ownerVec, { conversationKey: 'doubao:chat' }), false, 'doubao chat must not see owner private vector records');

console.log('doubao chat private tests OK');
