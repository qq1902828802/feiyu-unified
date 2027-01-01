import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { DatabaseSync } from 'node:sqlite';

import { readLightMemory, writeLightMemory, readSummary, writeSummary, readPetChatState, writePetChatState, readDiary, writeDiary, readPetMemory, writePetMemory } from '../lib/advanced/character-state.js';
import { readAlignment, addAlignment, alignmentBriefFile } from '../lib/advanced/alignment-store.js';
import { migrateCharacterStorage } from '../lib/advanced/character-storage-migrate.js';
import { exportCharacter, exportCharacterText } from '../lib/advanced/character-export.js';
import { importCharacter } from '../lib/advanced/character-import.js';

// 角色存储整合（2026-12-31）：新位置读写 + 旧位置 fallback + 迁移幂等 + 导出 tar.gz

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'surfcore-charstate-'));
try {
  const dataDir = path.join(tmp, 'data');
  fs.mkdirSync(path.join(dataDir, 'characters', 'char-test'), { recursive: true });
  fs.writeFileSync(path.join(dataDir, 'characters', 'current.json'), JSON.stringify({ version: 1, id: 'char-test', name: '测试鱼' }));
  fs.writeFileSync(path.join(dataDir, 'characters', 'char-test', 'character.json'), JSON.stringify({ name: '测试鱼' }));
  fs.writeFileSync(path.join(dataDir, 'characters', 'char-test', 'persona.md'), '# 人格\n测试\n');
  const kv = new Map();
  const core = { dataDir, state: { kvGet: (k, d) => (kv.has(k) ? kv.get(k) : d), kvSet: (k, v) => kv.set(k, v) } };

  // 1) 轻量记忆：kv 旧位置 fallback → 写新文件 + 镜像 kv → 新文件优先
  kv.set('qq:memory:group:1', { activeTopic: '旧话题' });
  assert.deepEqual(readLightMemory(core, 'group:1'), { activeTopic: '旧话题' });
  writeLightMemory(core, 'group:1', { activeTopic: '新话题' });
  assert.ok(fs.existsSync(path.join(dataDir, 'characters', 'char-test', 'state', 'light-memory.json')));
  assert.deepEqual(readLightMemory(core, 'group:1'), { activeTopic: '新话题' });
  kv.set('qq:memory:group:1', { activeTopic: 'kv 旧值' });
  assert.deepEqual(readLightMemory(core, 'group:1'), { activeTopic: '新话题' }, 'state file must win over kv');

  // 2) 收尾摘要
  kv.set('qq:summary:s1', { summary: '旧摘要' });
  assert.deepEqual(readSummary(core, 's1'), { summary: '旧摘要' });
  writeSummary(core, 's1', { summary: '新摘要' });
  assert.deepEqual(readSummary(core, 's1'), { summary: '新摘要' });
  assert.equal(kv.get('qq:summary:s1').summary, '新摘要');

  // 3) 桌宠对话状态
  kv.set('pet:chat:state', { sessionId: 's-old' });
  assert.equal(readPetChatState(core).sessionId, 's-old');
  writePetChatState(core, { sessionId: 's-new' });
  assert.equal(readPetChatState(core).sessionId, 's-new');
  assert.equal(kv.get('pet:chat:state').sessionId, 's-new');

  // 3b) 日记 / 桌宠记忆：旧位置 fallback → 写角色目录 + 镜像旧位置
  fs.mkdirSync(path.join(dataDir, 'diary'), { recursive: true });
  fs.writeFileSync(path.join(dataDir, 'diary', 'diary.json'), JSON.stringify({ version: 1, entries: [{ date: '2026-12-30', text: '旧日记' }] }));
  assert.equal(readDiary(core).entries.length, 1);
  writeDiary(core, { version: 1, entries: [{ date: '2026-12-31', text: '新日记' }] });
  assert.ok(fs.existsSync(path.join(dataDir, 'characters', 'char-test', 'diary.json')));
  assert.equal(readDiary(core).entries[0].text, '新日记');
  assert.equal(JSON.parse(fs.readFileSync(path.join(dataDir, 'diary', 'diary.json'), 'utf8')).entries[0].text, '新日记', 'legacy diary mirror updated');
  fs.mkdirSync(path.join(dataDir, 'pet'), { recursive: true });
  fs.writeFileSync(path.join(dataDir, 'pet', 'memory.json'), JSON.stringify({ main: { messages: [] } }));
  assert.ok(readPetMemory(core).main);
  writePetMemory(core, { main: { messages: [{ role: 'user', content: 'hi' }] } });
  assert.ok(fs.existsSync(path.join(dataDir, 'characters', 'char-test', 'pet', 'memory.json')));
  assert.equal(readPetMemory(core).main.messages.length, 1);

  // 4) 身份对齐：旧根目录 fallback → 写角色目录 + briefs + 镜像旧根目录
  fs.writeFileSync(path.join(dataDir, 'alignment.json'), JSON.stringify({ version: 1, links: [{ id: 'al_1', label: '主人', qq: '10001', qqName: '主', bili: '20002', biliName: 'B' }] }));
  assert.equal(readAlignment(core).links.length, 1);
  assert.equal(alignmentBriefFile(core, 'qq'), path.join(dataDir, 'alignment-brief.md'), 'no new brief yet → legacy path');
  addAlignment(core, { label: '朋友', qq: '12345', bili: '67890' });
  const alignNew = path.join(dataDir, 'characters', 'char-test', 'alignment', 'alignment.json');
  assert.ok(fs.existsSync(alignNew), 'new alignment file written');
  assert.equal(readAlignment(core).links.length, 2);
  assert.equal(alignmentBriefFile(core, 'qq'), path.join(dataDir, 'characters', 'char-test', 'alignment', 'alignment-brief.md'));
  assert.ok(fs.existsSync(path.join(dataDir, 'characters', 'char-test', 'alignment', 'alignment-for-bili.md')));
  assert.ok(fs.existsSync(path.join(dataDir, 'alignment-brief.md')), 'legacy brief mirror kept');
  fs.unlinkSync(path.join(dataDir, 'alignment.json'));
  assert.equal(readAlignment(core).links.length, 2, 'still reads new file after legacy removed');

  // 5) 迁移：幂等
  const d2 = path.join(tmp, 'mig');
  fs.mkdirSync(path.join(d2, 'characters', 'char-test', 'bili'), { recursive: true });
  fs.writeFileSync(path.join(d2, 'characters', 'current.json'), JSON.stringify({ id: 'char-test' }));
  fs.writeFileSync(path.join(d2, 'characters', 'char-test', 'character.json'), JSON.stringify({ name: '测试鱼' }));
  fs.writeFileSync(path.join(d2, 'characters', 'char-test', 'persona.md'), '# 人格\n测试\n');
  fs.writeFileSync(path.join(d2, 'characters', 'char-test', 'bili', 'bili-memory.json'), JSON.stringify({ entries: [] }));
  fs.writeFileSync(path.join(d2, 'bili-memory.json'), JSON.stringify({ entries: [] }));
  fs.mkdirSync(path.join(d2, 'diary'), { recursive: true });
  fs.writeFileSync(path.join(d2, 'diary', 'diary.json'), JSON.stringify({ version: 1, entries: [{ date: '2026-12-30', text: '旧日记' }] }));
  fs.mkdirSync(path.join(d2, 'pet'), { recursive: true });
  fs.writeFileSync(path.join(d2, 'pet', 'memory.json'), JSON.stringify({ main: { messages: [] } }));
  fs.writeFileSync(path.join(d2, 'alignment.json'), JSON.stringify({ version: 1, links: [{ id: 'al_1', label: '主人', qq: '10001', qqName: '主', bili: '20002', biliName: 'B' }] }));
  const db = new DatabaseSync(path.join(d2, 'state.db'));
  db.exec('CREATE TABLE kv (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
  db.prepare('INSERT INTO kv (key, value) VALUES (?, ?)').run('qq:memory:group:9', JSON.stringify({ activeTopic: '旧话题' }));
  db.prepare('INSERT INTO kv (key, value) VALUES (?, ?)').run('qq:summary:sess-1', JSON.stringify({ summary: '旧摘要', nextOpening: '' }));
  db.prepare('INSERT INTO kv (key, value) VALUES (?, ?)').run('pet:chat:state', JSON.stringify({ sessionId: 'pet-s' }));
  db.close();
  const r1 = migrateCharacterStorage(d2);
  assert.equal(r1.characterId, 'char-test');
  assert.equal(r1.lightMemory, 1);
  assert.equal(r1.summaries, 1);
  assert.equal(r1.petChat, true);
  assert.equal(r1.alignment, true);
  assert.equal(r1.diary, true);
  assert.equal(r1.petMemory, true);
  assert.equal(r1.biliLegacyArchived, true);
  assert.ok(!fs.existsSync(path.join(d2, 'bili-memory.json')), 'legacy root bili-memory archived');
  assert.ok(fs.existsSync(path.join(r1.backupDir, 'kv-backup.json')));
  assert.ok(fs.existsSync(path.join(d2, 'characters', 'char-test', 'state', 'light-memory.json')));
  assert.ok(fs.existsSync(path.join(d2, 'characters', 'char-test', 'state', 'summaries.json')));
  assert.ok(fs.existsSync(path.join(d2, 'characters', 'char-test', 'state', 'pet-chat.json')));
  assert.ok(fs.existsSync(path.join(d2, 'characters', 'char-test', 'alignment', 'alignment.json')));
  assert.ok(fs.existsSync(path.join(d2, 'characters', 'char-test', 'diary.json')));
  assert.ok(fs.existsSync(path.join(d2, 'characters', 'char-test', 'pet', 'memory.json')));
  const r2 = migrateCharacterStorage(d2);
  assert.equal(r2.lightMemory, 0);
  assert.equal(r2.summaries, 0);
  assert.equal(r2.petChat, false);
  assert.equal(r2.alignment, false);
  assert.equal(r2.biliLegacyArchived, false);
  assert.ok(r2.skipped.some((x) => x === 'light:group:9'));
  assert.ok(r2.skipped.some((x) => x === 'summary:sess-1'));
  assert.ok(r2.skipped.some((x) => x === 'pet-chat'));
  assert.ok(r2.skipped.some((x) => x === 'alignment'));
  assert.ok(r2.skipped.some((x) => x === 'diary'));
  assert.ok(r2.skipped.some((x) => x === 'pet-memory'));
  assert.equal(r2.diary, false);
  assert.equal(r2.petMemory, false);

  // 6) 导出 tar.gz：manifest + README + 角色文件
  const exp = exportCharacter({ dataDir: d2, out: path.join(d2, 'out.tar.gz') });
  assert.ok(exp.ok, JSON.stringify(exp));
  assert.ok(fs.existsSync(exp.out));
  const raw = zlib.gunzipSync(fs.readFileSync(exp.out));
  const entries = {};
  let off = 0;
  while (off + 512 <= raw.length) {
    const name = raw.slice(off, off + 100).toString('utf8').replace(/\0.*$/, '');
    if (!name) break;
    const size = parseInt(raw.slice(off + 124, off + 136).toString('utf8').replace(/\0.*$/, '').trim() || '0', 8);
    entries[name] = raw.slice(off + 512, off + 512 + size);
    off += 512 + Math.ceil(size / 512) * 512;
  }
  assert.ok(entries['manifest.json'], 'manifest included');
  const manifest = JSON.parse(entries['manifest.json'].toString('utf8'));
  assert.equal(manifest.format, 'surfcore-character-bundle');
  assert.equal(manifest.character.id, 'char-test');
  assert.ok(manifest.files.some((f) => f.path.includes('characters/char-test/state/light-memory.json')));
  assert.ok(manifest.files.some((f) => f.path.includes('characters/char-test/alignment/alignment.json')));
  assert.ok(manifest.files.some((f) => f.path.includes('characters/char-test/bili/bili-memory.json')));
  assert.ok(entries['README.md'].toString('utf8').includes('恢复步骤'));

  // 7) 文字版导出
  const txt = exportCharacterText({ dataDir: d2, out: path.join(d2, 'text.md') });
  assert.ok(txt.ok, JSON.stringify(txt));
  const md = fs.readFileSync(txt.out, 'utf8');
  assert.ok(md.includes('人格与记忆（文字版）'));
  assert.ok(md.includes('测试鱼'));

  // 8) API：POST /api/character/export（bundle + text）
  const { Readable } = await import('node:stream');
  const { createApi } = await import('../lib/api.js');
  const { normalizeConfig } = await import('../lib/config.js');
  const api = createApi({ dataDir: d2, config: normalizeConfig({}), ctx: { get: () => undefined }, log: () => {} });
  const fakeRes = () => ({ statusCode: 200, headers: {}, body: '', setHeader(k, v) { this.headers[k] = v; }, end(v = '') { this.body += v; } });
  const request = async (body, apiPath = '/dsh-surfcore-unified/api/character/export') => {
    const req = Readable.from([JSON.stringify(body)]);
    Object.assign(req, { method: 'POST', url: apiPath, headers: { host: '127.0.0.1:49741', 'content-type': 'application/json' }, socket: { remoteAddress: '127.0.0.1' } });
    const res = fakeRes();
    await api.handle(req, res);
    return { status: res.statusCode, body: JSON.parse(res.body || '{}') };
  };
  const expDir = path.join(d2, 'exports');
  const rText = await request({ format: 'text', dir: expDir });
  assert.equal(rText.status, 200, JSON.stringify(rText.body));
  assert.ok(rText.body.ok && fs.existsSync(rText.body.out));
  assert.ok(rText.body.out.startsWith(expDir));
  const rBundle = await request({ format: 'bundle', dir: expDir, skipBackups: true });
  assert.equal(rBundle.status, 200, JSON.stringify(rBundle.body));
  assert.ok(rBundle.body.ok && fs.existsSync(rBundle.body.out));
  assert.ok(rBundle.body.out.endsWith('.tar.gz'));

  // 9) 载入角色包：导出 → 新目录导入 → 覆盖备份 → asNewId → setCurrent
  const d3 = path.join(tmp, 'load');
  fs.mkdirSync(d3, { recursive: true });
  const imp1 = importCharacter({ dataDir: d3, file: exp.out });
  assert.ok(imp1.ok, JSON.stringify(imp1));
  assert.equal(imp1.id, 'char-test');
  assert.ok(imp1.files >= 4);
  assert.equal(imp1.backup, '');
  assert.ok(fs.existsSync(path.join(d3, 'characters', 'char-test', 'state', 'light-memory.json')));
  assert.ok(fs.existsSync(path.join(d3, 'characters', 'char-test', 'alignment', 'alignment.json')));
  assert.ok(fs.existsSync(path.join(d3, 'characters', 'index.json')));
  const imp2 = importCharacter({ dataDir: d3, file: exp.out });
  assert.ok(imp2.ok && imp2.backup && fs.existsSync(imp2.backup), 'existing character dir must be backed up before overwrite');
  const imp3 = importCharacter({ dataDir: d3, file: exp.out, asNewId: 'char-copy', setCurrent: true });
  assert.ok(imp3.ok, JSON.stringify(imp3));
  assert.equal(imp3.id, 'char-copy');
  assert.ok(fs.existsSync(path.join(d3, 'characters', 'char-copy', 'persona.md')));
  assert.equal(JSON.parse(fs.readFileSync(path.join(d3, 'characters', 'current.json'), 'utf8')).id, 'char-copy');
  assert.ok(JSON.parse(fs.readFileSync(path.join(d3, 'characters', 'index.json'), 'utf8')).characters.some((c) => c.id === 'char-copy'));

  // 10) 坏包：路径穿越 / 坏 sha 拒绝
  const badManifest = { format: 'surfcore-character-bundle', version: 1, character: { id: 'char-test', name: 'x' }, files: [{ path: 'characters/char-test/../evil.txt', size: 1, sha256: '' }] };
  const badTar = (() => {
    const parts = [];
    const data = Buffer.from(JSON.stringify(badManifest));
    const head = Buffer.alloc(512, 0);
    Buffer.from('manifest.json').copy(head, 0);
    Buffer.from('0000644 ').copy(head, 100);
    Buffer.from('0000000 ').copy(head, 108);
    Buffer.from('0000000 ').copy(head, 116);
    Buffer.from(data.length.toString(8).padStart(11, '0') + ' ').copy(head, 124);
    Buffer.from('00000000000 ').copy(head, 136);
    head.fill(0x20, 148, 156); head[156] = 0x30;
    Buffer.from('ustar ').copy(head, 257); Buffer.from('00').copy(head, 263);
    let sum = 0; for (let i = 0; i < 512; i += 1) sum += head[i];
    Buffer.from(sum.toString(8).padStart(6, '0') + '  ').copy(head, 148);
    parts.push(head, data, Buffer.alloc((512 - (data.length % 512)) % 512, 0), Buffer.alloc(1024, 0));
    return Buffer.concat(parts);
  })();
  const badFile = path.join(tmp, 'bad.tar.gz');
  fs.writeFileSync(badFile, zlib.gzipSync(badTar));
  const impBad = importCharacter({ dataDir: d3, file: badFile });
  assert.equal(impBad.ok, false);
  assert.ok(/路径不合法/.test(String(impBad.error || '')), impBad.error);

  // 11) API：POST /api/character/import
  const rImp = await request({ file: exp.out, asNewId: 'char-api' }, '/dsh-surfcore-unified/api/character/import');
  assert.equal(rImp.status, 200, JSON.stringify(rImp.body));
  assert.ok(rImp.body.ok && rImp.body.id === 'char-api');
  assert.ok(fs.existsSync(path.join(d2, 'characters', 'char-api', 'persona.md')));
  console.log('character storage consolidation test OK');
} finally {
  try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); } catch {}
}
