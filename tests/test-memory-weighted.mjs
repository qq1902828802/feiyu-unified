import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  resolveMemoryCardPaths, createEmptyCard, addMemoryRecord, maintainMemoryCard,
} from '../lib/advanced/memory-card.js';
import { buildQQPrompt, buildStaticPromptSections } from '../lib/prompt-blocks.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'surfcore-unified-memory-weighted-'));
try {
  const memoryDir = path.join(tmp, 'memory');
  fs.mkdirSync(memoryDir, { recursive: true });
  const paths = resolveMemoryCardPaths(memoryDir);
  const now = Date.parse('2026-12-30T02:00:00Z');
  const card = createEmptyCard(now);
  addMemoryRecord(card, {
    text: '私聊秘密：主人今天有点累', source: 'qq-owner', isOwner: true, private: true, direct: true, importance: 70,
    conversationKey: 'private:1001', platform: 'qq', createdAt: now, sourceId: 'qqmsg:1',
  }, {}, now);
  addMemoryRecord(card, {
    text: '群里的事：群友在聊游戏', source: 'qq-group', conversationKey: 'group:2002', platform: 'qq', importance: 70,
    createdAt: now, sourceId: 'qqmsg:2',
  }, {}, now);
  addMemoryRecord(card, {
    text: '桌宠的事：在桌面撒娇', source: 'pet', conversationKey: 'pet', platform: 'pet', scope: 'pet', importance: 70,
    createdAt: now, sourceId: 'pet:1',
  }, {}, now);
  addMemoryRecord(card, {
    text: 'B站的事：看了个游戏视频', source: 'bili', platform: 'bili', scope: 'bili', conversationKey: '', importance: 70,
    createdAt: now, sourceId: 'bili:1',
  }, {}, now);
  for (const record of card.records) {
    record.importance = 70;
    record.tier = 'high';
    record.clarity = 'vivid';
  }
  fs.writeFileSync(paths.json, JSON.stringify(card));

  maintainMemoryCard({
    paths,
    config: { enabled: true, layers: { enabled: true } },
    now,
    runtimeSharing: { ownerPrivateKey: 'private:1001' },
  });

  const groupsFile = path.join(memoryDir, 'memory-card-prompt-qq-groups.json');
  const groups = JSON.parse(fs.readFileSync(groupsFile, 'utf8'));
  const ownerBlock = String(groups.blocks?.['private:1001'] ?? '');
  const groupBlock = String(groups.blocks?.['group:2002'] ?? '');
  const biliBlock = String(groups.blocks?.bili ?? '');

  assert.match(ownerBlock, /私聊秘密/, 'owner private block has its own memory');
  assert.match(ownerBlock, /桌宠的事/, 'owner private block shares pet memory');
  assert.match(ownerBlock, /其他端的记忆/, 'owner private block has low-weight supplement');
  assert.match(ownerBlock, /群里的事/, 'owner private supplement includes other QQ conversations');

  assert.match(groupBlock, /群里的事/, 'group block has its own memory');
  assert.match(groupBlock, /其他端的记忆/, 'group block has supplement');
  assert.match(groupBlock, /\[私\]/, 'supplement has source tag');
  assert.ok(!groupBlock.includes('桌宠的事'), 'pet memory must not leak into group block');

  assert.match(biliBlock, /B站的事/, 'bili block has bili memory');
  assert.ok(!biliBlock.includes('私聊秘密'), 'bili block must not include private memory');
  assert.ok(!biliBlock.includes('桌宠的事'), 'bili block must not include pet memory');
  assert.ok(!fs.existsSync(path.join(memoryDir, 'memory-card-prompt-pet.md')), 'pet-specific memory file should no longer be generated');

  // prompt-blocks：按会话 key 取记忆；桌宠自动映射到主人私聊块
  const calls = [];
  const fakeCore = {
    config: { qq: { ownerQQ: '1001' } },
    memory: {
      getPersonaText: () => '',
      getMemoryPrompt: (maxChars, key) => {
        calls.push(key);
        if (key === 'private:1001') return '按会话记忆块';
        if (key === 'bili') return 'B站块';
        return '全局记忆块';
      },
      getHighlightsPrompt: () => '',
      getAlignmentText: () => '',
      getVectorRecall: () => '',
    },
  };
  const qqPrompt = buildQQPrompt(fakeCore, '你好', { conversationKey: 'private:1001' });
  assert.match(qqPrompt, /按会话记忆块/);
  assert.ok(!qqPrompt.includes('全局记忆块'));
  assert.match(qqPrompt, /不要主动提来源/);
  calls.length = 0;
  const petSections = buildStaticPromptSections(fakeCore, 'pet').join('\n');
  assert.match(petSections, /按会话记忆块/, 'pet should use owner private block');
  assert.ok(calls.includes('private:1001'));
  const biliPrompt = buildQQPrompt(fakeCore, '你好', { conversationKey: 'bili' });
  assert.match(biliPrompt, /B站块/);
  assert.ok(!biliPrompt.includes('全局记忆块'));
  console.log('memory weighted tests OK');
} finally {
  try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); } catch {}
}
