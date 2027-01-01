import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createUnifiedCore } from '../lib/core.js';
import { normalizeConfig } from '../lib/config.js';
import { createMemoryModule } from '../lib/modules/memory.js';
import { createEmptyCard } from '../lib/advanced/memory-card.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'scu-smoke-'));
const out = [];
try {
  const dataDir = path.join(tmp, 'data');
  const charDir = path.join(dataDir, 'characters', 'char-smoke');
  fs.mkdirSync(path.join(charDir, 'memory'), { recursive: true });
  fs.mkdirSync(path.join(charDir, 'bili'), { recursive: true });
  fs.writeFileSync(path.join(dataDir, 'characters', 'index.json'), JSON.stringify({ currentId: 'char-smoke', characters: [{ id: 'char-smoke', name: '冒烟角色' }] }));
  fs.writeFileSync(path.join(dataDir, 'characters', 'current.json'), JSON.stringify({ id: 'char-smoke', name: '冒烟角色' }));
  fs.writeFileSync(path.join(charDir, 'persona.md'), '# 冒烟角色\n温柔');
  fs.writeFileSync(path.join(charDir, 'memory', 'memory-card.json'), JSON.stringify(createEmptyCard(Date.now())));
  fs.writeFileSync(path.join(charDir, 'bili', 'bili-memory.json'), JSON.stringify({
    entries: [{ id: 'smoke-bili-1', type: 'video', title: '冒烟纪录片', reason: '看完很安静', bvid: 'BV1smoke0001', date: '2026-12-30', at: '2026-12-30T04:00:00.000Z' }],
  }));
  const tools = new Map();
  const ctx = {
    tools: { get: (n) => tools.get(n), register: (t) => { tools.set(t.name, t); return () => tools.delete(t.name); } },
    get(name) { return this[name]; },
    on() { return () => {}; },
  };
  const core = createUnifiedCore({
    ctx,
    config: normalizeConfig({
      modules: { memory: { enabled: true } },
      advanced: { memoryCard: { enabled: true, review: { enabled: true, hour: 0 }, reflection: { enabled: true, intervalDays: 7 } } },
    }),
    dataDir,
    modules: [createMemoryModule()],
  });
  await core.start();
  try {
    const status = core.status();
    assert.equal(status.ok, true);
    assert.ok(status.modules.some((m) => m.id === 'memory' && m.state === 'ready'));
    const card = JSON.parse(fs.readFileSync(path.join(charDir, 'memory', 'memory-card.json'), 'utf8'));
    assert.ok((card.records || []).some((r) => String(r.source || '').startsWith('bili') && String(r.text || '').includes('冒烟纪录片')));
    assert.ok(Array.isArray(status.backgroundTasks) && status.backgroundTasks.some((t) => t.id === 'memory:review'));
    out.push('core start + module status OK');
    out.push('B站 memory -> memory card OK');
    out.push('background task diagnostics OK');
  } finally {
    await core.stop();
  }
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
console.log(out.join('\n'));
console.log('smoke test OK');
