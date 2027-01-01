import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { importLegacyData } from '../lib/importer.js';
import { loadConfig } from '../lib/config.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'surfcore-unified-import-'));
try {
  const dshHome = path.join(tmp, 'dsh');
  const surfcoreRoot = path.join(tmp, 'surfcore');
  const profileDir = path.join(dshHome, 'profiles', 'desktop');
  fs.mkdirSync(path.join(surfcoreRoot, 'roles'), { recursive: true });
  fs.mkdirSync(path.join(dshHome, 'surfcore', 'characters', 'char-test', 'memory'), { recursive: true });
  fs.mkdirSync(path.join(dshHome, 'storages'), { recursive: true });
  fs.mkdirSync(path.join(dshHome, 'dsh-pet-dshwe'), { recursive: true });
  fs.mkdirSync(path.join(dshHome, 'surfcore', 'bili'), { recursive: true });
  fs.mkdirSync(path.join(profileDir, 'node_modules', 'dsh-memewiki', 'data'), { recursive: true });
  fs.mkdirSync(path.join(surfcoreRoot, 'state', 'voice-packs', 'voice-local'), { recursive: true });
  fs.writeFileSync(path.join(surfcoreRoot, 'config.json'), JSON.stringify({
    allow: { private: ['1001'], groups: ['2001'] }, allowAllWhenEmpty: false, agentPreset: 'qq-chat',
    snowluma: { wsUrl: 'ws://127.0.0.1:3001', httpUrl: 'http://127.0.0.1:3000', accessToken: 'secret-token' },
    sendDelayMs: 500,
  }));
  fs.writeFileSync(path.join(dshHome, 'surfcore', 'config.json'), JSON.stringify({ platforms: { start: { qq: true, bili: true } } }));
  fs.writeFileSync(path.join(dshHome, 'surfcore', 'token-budget.json'), JSON.stringify({ limits: { total: { cny: 8 }, qq: { cny: null }, bili: { cny: null }, other: { cny: null } } }));
  fs.writeFileSync(path.join(dshHome, 'surfcore', 'characters', 'index.json'), JSON.stringify({ currentId: 'char-test', characters: [{ id: 'char-test', name: '测试' }] }));
  fs.writeFileSync(path.join(dshHome, 'surfcore', 'characters', 'current.json'), JSON.stringify({ id: 'char-test', name: '测试', dir: 'old/absolute/path' }));
  fs.writeFileSync(path.join(dshHome, 'surfcore', 'characters', 'char-test', 'persona.md'), '# 测试');
  fs.writeFileSync(path.join(dshHome, 'surfcore', 'characters', 'char-test', 'memory', 'memory-card.json'), JSON.stringify({ records: [1, 2] }));
  fs.writeFileSync(path.join(surfcoreRoot, 'roles', '白米.md'), '# 白米');
  fs.writeFileSync(path.join(dshHome, 'storages', 'mood_diary.json'), JSON.stringify({ tables: { entries: { '2026-12-23': { date: '2026-12-23', text: '日记正文', ts: 1, peak: { valence: 1 } } } } }));
  const kb = new DatabaseSync(path.join(profileDir, 'node_modules', 'dsh-memewiki', 'data', 'memes.db'));
  kb.exec('CREATE TABLE memes (title TEXT, slug TEXT, tags TEXT, usage TEXT, origin TEXT, other TEXT, summary TEXT, aliases TEXT)');
  kb.prepare('INSERT INTO memes VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run('梗', '梗', '', '', '', '', '', '');
  kb.close();
  fs.writeFileSync(path.join(dshHome, 'dsh-pet-dshwe', 'main-config.jsonc'), '{}\n');
  fs.writeFileSync(path.join(dshHome, 'dsh-pet-dshwe', 'memory.json'), '[]\n');
  fs.writeFileSync(path.join(dshHome, 'surfcore', 'bili.config.json'), '{}\n');
  fs.writeFileSync(path.join(surfcoreRoot, 'state', 'bili-memory.json'), JSON.stringify({ entries: [{ id: 'x' }] }));
  fs.writeFileSync(path.join(dshHome, 'surfcore', 'bili', 'credentials.json'), JSON.stringify({ sessdata: 'x' }));
  const voicePack = path.join(surfcoreRoot, 'state', 'voice-packs', 'voice-local');
  fs.writeFileSync(path.join(voicePack, 'config.toml'), `ffmpeg = "${path.join(voicePack, '.venv-gsv', 'ffmpeg.exe').replaceAll('\\', '/')}"\n`);

  const dataDir = path.join(tmp, 'newdata');
  const manifest = importLegacyData({ dshHome, surfcoreRoot, profileDir, dataDir, includeSensitive: true, includeRuntime: true });
  const cfg = loadConfig(dataDir);
  assert.equal(cfg.qq.accessToken, 'secret-token');
  assert.deepEqual(cfg.qq.allowPrivate, ['1001']);
  assert.deepEqual(cfg.qq.allowGroups, ['2001']);
  assert.equal(cfg.qq.agentPreset, 'surfcore-qq');
  assert.equal(cfg.budget.totalCny, 8);
  const pub = JSON.parse(fs.readFileSync(path.join(dataDir, 'config.json'), 'utf8'));
  assert.ok(!JSON.stringify(pub).includes('secret-token'), 'access token must not be written into public config');
  assert.ok(fs.existsSync(path.join(dataDir, 'secrets.json')));
  assert.ok(fs.existsSync(path.join(dataDir, 'secrets', 'bili-credentials.json')));
  assert.ok(fs.existsSync(path.join(dataDir, 'bili', 'credentials.json')));
  const diary = JSON.parse(fs.readFileSync(path.join(dataDir, 'diary', 'diary.json'), 'utf8'));
  assert.equal(diary.entries.length, 1);
  assert.deepEqual(Object.keys(diary.entries[0]).sort(), ['date', 'text', 'ts']);
  const cur = JSON.parse(fs.readFileSync(path.join(dataDir, 'characters', 'current.json'), 'utf8'));
  assert.ok(cur.dir.startsWith(dataDir));
  assert.ok(fs.existsSync(path.join(dataDir, 'knowledge', 'memes.db')));
  assert.ok(fs.existsSync(path.join(dataDir, 'pet', 'main-config.jsonc')));
  assert.ok(fs.existsSync(path.join(dataDir, 'bili-memory.json')));
  assert.ok(fs.existsSync(path.join(dataDir, 'voice', 'config.toml')));
  const runtimeConfig = fs.readFileSync(path.join(dataDir, 'runtime', 'voice-local', 'config.toml'), 'utf8');
  assert.ok(runtimeConfig.includes(path.join(dataDir, 'runtime', 'voice-local', '.venv-gsv').replaceAll('\\', '/')), 'voice runtime paths should be rewritten to the new data dir');
  assert.ok(!runtimeConfig.includes(voicePack.replaceAll('\\', '/')), 'old voice pack path should not remain in runtime config');
  assert.ok(manifest.copied.some((x) => x.kind === 'diary' && x.entries === 1));
  assert.ok(fs.existsSync(path.join(surfcoreRoot, 'config.json')), 'old data must remain untouched');
  console.log('legacy importer test OK');
} finally {
  try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); } catch {}
}
