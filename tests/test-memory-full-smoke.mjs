// 冒烟：拆分 memory-card-full.js 后容易漏 import（refreshInitialState 等）。
// 这条测试走一遍 maintainMemoryCard + full archive 路径，防回归。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  createEmptyCard, addMemoryRecord, resolveMemoryCardPaths, maintainMemoryCard,
  fullMemoryCardStatus, readAllFullRecords, saveMemoryCardOutputs,
} from '../lib/advanced/memory-card.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'surfcore-unified-full-smoke-'));
try {
  const paths = resolveMemoryCardPaths(tmp);
  const now = Date.now();
  const card = createEmptyCard(now);
  addMemoryRecord(card, { text: '测试记忆 圣诞老鱼', source: 'qq-owner', isOwner: true, private: true, direct: true, conversationKey: 'private:1', createdAt: now }, {}, now);
  fs.writeFileSync(paths.json, JSON.stringify(card), 'utf8');

  const r = maintainMemoryCard({ paths, config: {}, inboxLines: [], now, fullPaths: paths });
  assert.ok(r && typeof r === 'object', 'maintainMemoryCard should return');
  assert.ok(fs.existsSync(paths.json));

  const st = fullMemoryCardStatus(paths, {}, now);
  assert.ok(st && typeof st === 'object');
  const all = readAllFullRecords(paths);
  assert.ok(Array.isArray(all), 'readAllFullRecords should return an array');
  saveMemoryCardOutputs(paths, card, {}, now, {});
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
console.log('memory full archive smoke OK');
