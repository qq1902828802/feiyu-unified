import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createUnifiedCore } from '../lib/core.js';
import { normalizeConfig } from '../lib/config.js';
import { createMemoryModule } from '../lib/modules/memory.js';
import { createEmptyCard } from '../lib/advanced/memory-card.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'scu-bili-memory-'));
try {
  const dataDir = path.join(tmp, 'data');
  const charDir = path.join(dataDir, 'characters', 'char-test');
  fs.mkdirSync(path.join(charDir, 'memory'), { recursive: true });
  fs.mkdirSync(path.join(charDir, 'bili'), { recursive: true });
  fs.writeFileSync(path.join(dataDir, 'characters', 'index.json'), JSON.stringify({ currentId: 'char-test', characters: [{ id: 'char-test', name: '测试角色' }] }));
  fs.writeFileSync(path.join(dataDir, 'characters', 'current.json'), JSON.stringify({ id: 'char-test', name: '测试角色' }));
  fs.writeFileSync(path.join(charDir, 'persona.md'), '# 测试人设\n温柔');
  fs.writeFileSync(path.join(charDir, 'memory', 'memory-card.json'), JSON.stringify(createEmptyCard(Date.now())));
  fs.writeFileSync(path.join(charDir, 'bili', 'bili-memory.json'), JSON.stringify({
    entries: [{
      id: 'bili-test-1', type: 'video', title: '测试纪录片', reason: '看完觉得很安静', bvid: 'BV1test00001',
      date: '2026-12-30', at: '2026-12-30T04:00:00.000Z',
    }],
  }));
  const tools = new Map();
  const ctx = { tools: { get: (name) => tools.get(name), register: (tool) => { tools.set(tool.name, tool); return () => tools.delete(tool.name); } } };
  const core = createUnifiedCore({ ctx, config: normalizeConfig({ advanced: { memoryCard: { enabled: true } } }), dataDir, modules: [createMemoryModule()] });
  await core.start();
  try {
    const card = JSON.parse(fs.readFileSync(path.join(charDir, 'memory', 'memory-card.json'), 'utf8'));
    const biliRecords = (card.records || []).filter((r) => String(r.source || '').startsWith('bili'));
    assert.ok(biliRecords.length > 0, 'character bili-memory entries should be ingested into memory card');
    assert.ok(biliRecords.some((r) => String(r.text || '').includes('测试纪录片')), 'ingested B站 record should contain title');
  } finally {
    await core.stop();
  }
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

console.log('bili memory path test OK');
