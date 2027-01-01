import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

import { exportDataPack, exportDataPackZip, importDataPack, dataPackPathAllowed, DATA_PACK_FORMAT } from '../lib/advanced/data-pack.js';

// 数据整包（2027-01-01）：导出裁剪（不含凭据/runtime/缓存）+ 导入（备份/合并角色/保留凭据与路径/state.db 合并/拒绝非法包）

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'surfcore-datapack-'));
try {
  const dataDir = path.join(tmp, 'data');
  fs.mkdirSync(path.join(dataDir, 'characters', 'char-test', 'memory'), { recursive: true });
  fs.mkdirSync(path.join(dataDir, 'characters', 'char-test', 'bili'), { recursive: true });
  fs.mkdirSync(path.join(dataDir, 'bili'), { recursive: true });
  fs.mkdirSync(path.join(dataDir, 'voice'), { recursive: true });
  fs.mkdirSync(path.join(dataDir, 'knowledge'), { recursive: true });
  fs.mkdirSync(path.join(dataDir, 'sing-previews'), { recursive: true });
  fs.mkdirSync(path.join(dataDir, 'runtime', 'voice-runtime'), { recursive: true });
  fs.mkdirSync(path.join(dataDir, 'agents'), { recursive: true });
  fs.mkdirSync(path.join(dataDir, 'backups'), { recursive: true });
  fs.writeFileSync(path.join(dataDir, 'characters', 'current.json'), JSON.stringify({ version: 1, id: 'char-test', name: '测试鱼', epoch: 2, dir: 'C:/old/char-test' }));
  fs.writeFileSync(path.join(dataDir, 'characters', 'index.json'), JSON.stringify({ version: 1, currentId: 'char-test', epoch: 2, characters: [{ id: 'char-test', name: '测试鱼' }] }));
  fs.writeFileSync(path.join(dataDir, 'characters', 'char-test', 'character.json'), JSON.stringify({ name: '测试鱼' }));
  fs.writeFileSync(path.join(dataDir, 'characters', 'char-test', 'persona.md'), '# 测试人设\n');
  fs.writeFileSync(path.join(dataDir, 'characters', 'char-test', 'memory', 'memory-card.json'), JSON.stringify({ version: 1, records: [{ id: 'r1', text: '记忆一条' }] }));
  fs.writeFileSync(path.join(dataDir, 'characters', 'char-test', 'memory', 'memory-card.json.bak-old'), 'backup');
  fs.writeFileSync(path.join(dataDir, 'characters', 'char-test', 'bili', 'bili-memory.json'), '{"entries":[]}');
  fs.writeFileSync(path.join(dataDir, 'config.json'), JSON.stringify({
    qq: { snowlumaHome: 'C:/old/SnowLuma', snowlumaLauncher: 'C:/old/SnowLuma/node.exe' },
    modelSync: { provider: 'old-provider', model: 'old-model', mode: 'all' },
    advanced: { socialV2: { sing: { root: 'D:/old-sing-data', python: 'C:/old/python.exe', script: 'C:/old/cover_job.py', jobsDir: 'D:/old-sing-data/jobs' } } },
    voice: { runtimeDir: 'runtime/voice-runtime' },
  }, null, 2));
  fs.writeFileSync(path.join(dataDir, 'bili.config.json'), '{"owner":123}');
  fs.writeFileSync(path.join(dataDir, 'bili', 'state.json'), '{}');
  fs.writeFileSync(path.join(dataDir, 'bili', 'credentials.json'), '{"sessdata":"secret-old"}');
  fs.writeFileSync(path.join(dataDir, 'bili', 'owner-credentials.json'), '{"sessdata":"owner-old"}');
  fs.writeFileSync(path.join(dataDir, 'secrets.json'), '{"qq":{"accessToken":"token-old"}}');
  fs.writeFileSync(path.join(dataDir, 'voice', 'config.toml'), 'port = 8765\n');
  fs.writeFileSync(path.join(dataDir, 'voice', 'cache.wav'), 'wav-cache');
  fs.writeFileSync(path.join(dataDir, 'knowledge', 'memes.db'), 'memes');
  fs.writeFileSync(path.join(dataDir, 'sing-previews', 'klee_full.wav'), 'wav-preview');
  fs.writeFileSync(path.join(dataDir, 'runtime', 'voice-runtime', 'run.bat'), 'runtime');
  fs.writeFileSync(path.join(dataDir, 'agents', 'doubao.png'), 'png');
  fs.writeFileSync(path.join(dataDir, 'backups', 'old.tar.gz'), 'old');
  fs.writeFileSync(path.join(dataDir, 'debug.log'), 'log');
  // state.db
  const db = new DatabaseSync(path.join(dataDir, 'state.db'));
  db.exec(`CREATE TABLE messages (id INTEGER PRIMARY KEY AUTOINCREMENT, dedupe_key TEXT, key TEXT, payload TEXT);
    CREATE TABLE kv (key TEXT PRIMARY KEY, value TEXT); CREATE TABLE conversations (key TEXT PRIMARY KEY, session_id TEXT);`);
  db.prepare('INSERT INTO messages (dedupe_key, key, payload) VALUES (?,?,?)').run('d1', 'private:1', '{"text":"你好"}');
  db.prepare('INSERT INTO kv (key, value) VALUES (?,?)').run('qq:memory:private:1', '{"activeTopic":"旧话题"}');
  db.prepare('INSERT INTO conversations (key, session_id) VALUES (?,?)').run('private:1', 'session-old');
  db.close();

  // 路径白名单
  assert.equal(dataPackPathAllowed('characters/char-test/persona.md'), true);
  assert.equal(dataPackPathAllowed('knowledge/memes.db'), true);
  assert.equal(dataPackPathAllowed('secrets.json'), false);
  assert.equal(dataPackPathAllowed('bili/credentials.json'), false);
  assert.equal(dataPackPathAllowed('bili/owner-credentials.json'), false);
  assert.equal(dataPackPathAllowed('voice/cache.wav'), false);
  assert.equal(dataPackPathAllowed('voice/config.toml'), true);
  assert.equal(dataPackPathAllowed('runtime/voice-runtime/run.bat'), false);
  assert.equal(dataPackPathAllowed('../escape.txt'), false);
  assert.equal(dataPackPathAllowed('characters/../secrets.json'), false);
  assert.equal(dataPackPathAllowed('C:/Windows/system32/x'), false);
  assert.equal(dataPackPathAllowed('characters\\char-test\\persona.md'), false);

  // 1) 导出：凭据/runtime/agents/backups/voice 缓存/log 不进包；记忆备份进包
  const outFile = path.join(tmp, 'pack.tar.gz');
  const exp = exportDataPack({ dataDir, out: outFile });
  assert.equal(exp.ok, true, exp.error);
  assert.equal(exp.character.id, 'char-test');
  const entries = (() => {
    const raw = zlib.gunzipSync(fs.readFileSync(outFile));
    const map = {};
    let off = 0;
    while (off + 512 <= raw.length) {
      const name = raw.slice(off, off + 100).toString('utf8').replace(/\0.*$/, '');
      if (!name) break;
      const size = parseInt(raw.slice(off + 124, off + 136).toString('utf8').replace(/\0.*$/, '').trim() || '0', 8);
      map[name] = raw.slice(off + 512, off + 512 + size);
      off += 512 + Math.ceil(size / 512) * 512;
    }
    return map;
  })();
  const manifest = JSON.parse(entries['manifest.json'].toString('utf8'));
  assert.equal(manifest.format, DATA_PACK_FORMAT);
  const paths = manifest.files.map((f) => f.path);
  assert.ok(paths.includes('characters/char-test/persona.md'));
  assert.ok(paths.includes('characters/char-test/memory/memory-card.json.bak-old'));
  assert.ok(paths.includes('knowledge/memes.db'));
  assert.ok(paths.includes('sing-previews/klee_full.wav'));
  assert.ok(paths.includes('state.db'));
  assert.ok(paths.includes('voice/config.toml'));
  for (const forbidden of ['secrets.json', 'bili/credentials.json', 'bili/owner-credentials.json', 'voice/cache.wav', 'runtime/voice-runtime/run.bat', 'agents/doubao.png', 'backups/old.tar.gz', 'debug.log']) {
    assert.equal(paths.includes(forbidden), false, `${forbidden} must not be exported`);
  }

  // 2) 导入到另一个数据目录（目标机）：已有默认角色 + 目标路径 + 自己的凭据
  const target = path.join(tmp, 'target');
  fs.mkdirSync(path.join(target, 'characters', 'char-default'), { recursive: true });
  fs.writeFileSync(path.join(target, 'characters', 'char-default', 'persona.md'), '# 默认角色\n');
  fs.writeFileSync(path.join(target, 'characters', 'index.json'), JSON.stringify({ version: 1, currentId: 'char-default', epoch: 5, characters: [{ id: 'char-default', name: '大肥鱼' }] }));
  fs.writeFileSync(path.join(target, 'characters', 'current.json'), JSON.stringify({ version: 1, id: 'char-default', name: '大肥鱼', epoch: 5 }));
  fs.writeFileSync(path.join(target, 'config.json'), JSON.stringify({
    qq: { snowlumaHome: 'D:/target/SnowLuma', snowlumaLauncher: '' },
    modelSync: { provider: 'target-provider', model: 'target-model', mode: 'all' },
    advanced: { socialV2: { sing: { root: '', python: '', script: '', jobsDir: '' } } },
    voice: { runtimeDir: '' },
  }, null, 2));
  fs.writeFileSync(path.join(target, 'secrets.json'), '{"qq":{"accessToken":"target-token"}}');
  fs.mkdirSync(path.join(target, 'bili'), { recursive: true });
  fs.writeFileSync(path.join(target, 'bili', 'credentials.json'), '{"sessdata":"target-cookie"}');
  fs.writeFileSync(path.join(target, 'bili', 'owner-credentials.json'), '{"sessdata":"target-owner"}');
  const oldState = new DatabaseSync(path.join(target, 'state.db'));
  oldState.exec('CREATE TABLE messages (id INTEGER PRIMARY KEY AUTOINCREMENT, dedupe_key TEXT, key TEXT, payload TEXT); CREATE TABLE kv (key TEXT PRIMARY KEY, value TEXT); CREATE TABLE conversations (key TEXT PRIMARY KEY, session_id TEXT);');
  oldState.prepare('INSERT INTO messages (dedupe_key, key, payload) VALUES (?,?,?)').run('old1', 'private:9', '{"text":"旧消息"}');
  oldState.close();

  const res = importDataPack({ dataDir: target, file: outFile });
  assert.equal(res.ok, true, res.error);
  assert.equal(res.current.id, 'char-test');
  assert.ok(res.keptCharacters.includes('char-default'), 'default character kept in index');
  // 文件恢复
  assert.equal(fs.readFileSync(path.join(target, 'characters', 'char-test', 'persona.md'), 'utf8'), '# 测试人设\n');
  assert.ok(fs.existsSync(path.join(target, 'characters', 'char-test', 'memory', 'memory-card.json.bak-old')));
  assert.ok(fs.existsSync(path.join(target, 'knowledge', 'memes.db')));
  assert.ok(fs.existsSync(path.join(target, 'sing-previews', 'klee_full.wav')));
  // 默认角色保留 + 当前角色切到包里角色 + dir 改写
  const index = JSON.parse(fs.readFileSync(path.join(target, 'characters', 'index.json'), 'utf8'));
  assert.equal(index.currentId, 'char-test');
  assert.ok(index.characters.some((c) => c.id === 'char-default'));
  assert.ok(index.characters.some((c) => c.id === 'char-test'));
  const cur = JSON.parse(fs.readFileSync(path.join(target, 'characters', 'current.json'), 'utf8'));
  assert.equal(cur.id, 'char-test');
  assert.equal(cur.dir, path.join(target, 'characters', 'char-test'));
  assert.equal(index.epoch, 6);
  // 凭据不覆盖
  assert.equal(fs.readFileSync(path.join(target, 'secrets.json'), 'utf8'), '{"qq":{"accessToken":"target-token"}}');
  assert.equal(fs.readFileSync(path.join(target, 'bili', 'credentials.json'), 'utf8'), '{"sessdata":"target-cookie"}');
  assert.equal(fs.readFileSync(path.join(target, 'bili', 'owner-credentials.json'), 'utf8'), '{"sessdata":"target-owner"}');
  // config：目标机已有路径/modelSync 保留；空路径用目标默认；旧机器 script/python 清空
  const cfg = JSON.parse(fs.readFileSync(path.join(target, 'config.json'), 'utf8'));
  assert.equal(cfg.qq.snowlumaHome, 'D:/target/SnowLuma');
  assert.equal(cfg.modelSync.provider, 'target-provider');
  assert.equal(cfg.advanced.socialV2.sing.root, path.join(target, 'qq-ai-sing-data'));
  assert.equal(cfg.advanced.socialV2.sing.jobsDir, '');
  assert.equal(cfg.advanced.socialV2.sing.python, '');
  assert.equal(cfg.advanced.socialV2.sing.script, '');
  assert.equal(cfg.voice.runtimeDir, 'runtime/voice-runtime');
  // 备份存在
  assert.ok(res.backup && fs.existsSync(res.backup));
  // state.db 替换（离线）
  const st = new DatabaseSync(path.join(target, 'state.db'), { readOnly: true });
  assert.equal(st.prepare('SELECT COUNT(*) c FROM messages').get().c, 1);
  assert.equal(st.prepare('SELECT payload FROM messages').get().payload, '{"text":"你好"}');
  assert.equal(st.prepare('SELECT value FROM kv WHERE key = ?').get('qq:memory:private:1').value, '{"activeTopic":"旧话题"}');
  st.close();

  // 3) 在线合并 state.db（liveStateDb）
  const live = new DatabaseSync(path.join(target, 'state.db'));
  live.prepare('DELETE FROM messages').run();
  live.prepare('INSERT INTO messages (dedupe_key, key, payload) VALUES (?,?,?)').run('live1', 'private:2', '{"text":"live"}');
  const res2 = importDataPack({ dataDir: target, file: outFile, liveStateDb: live });
  assert.equal(res2.ok, true, res2.error);
  assert.equal(res2.stateMerged, true);
  assert.equal(live.prepare('SELECT COUNT(*) c FROM messages').get().c, 1);
  assert.equal(live.prepare('SELECT payload FROM messages').get().payload, '{"text":"你好"}');
  live.close();

  // 4) 非法包：format 不对 / 含凭据路径 / 路径穿越 / sha 不对
  const mkTar = (files) => {
    const parts = [];
    for (const [name, content] of Object.entries(files)) {
      const data = Buffer.from(content);
      const h = Buffer.alloc(512, 0);
      Buffer.from(name, 'utf8').copy(h, 0, 0, Math.min(100, Buffer.byteLength(name)));
      Buffer.from('0000644', 'utf8').copy(h, 100);
      Buffer.from('0000000', 'utf8').copy(h, 108);
      Buffer.from('0000000', 'utf8').copy(h, 116);
      Buffer.from(data.length.toString(8).padStart(11, '0'), 'utf8').copy(h, 124);
      Buffer.from('00000000000', 'utf8').copy(h, 136);
      h.fill(0x20, 148, 156);
      h[156] = 0x30;
      Buffer.from('ustar', 'utf8').copy(h, 257);
      let sum = 0; for (let i = 0; i < 512; i += 1) sum += h[i];
      Buffer.from(sum.toString(8).padStart(6, '0') + '\0 ', 'utf8').copy(h, 148);
      parts.push(h, data, Buffer.alloc((512 - (data.length % 512)) % 512, 0));
    }
    parts.push(Buffer.alloc(1024, 0));
    return zlib.gzipSync(Buffer.concat(parts));
  };
  const sha = (s) => crypto.createHash('sha256').update(Buffer.from(s)).digest('hex');
  const badFile = path.join(tmp, 'bad.tar.gz');
  // format 不对
  fs.writeFileSync(badFile, mkTar({ 'manifest.json': JSON.stringify({ format: 'other', files: [] }) }));
  assert.equal(importDataPack({ dataDir: target, file: badFile }).ok, false);
  // 含凭据路径
  const credManifest = { format: DATA_PACK_FORMAT, version: 1, files: [{ path: 'secrets.json', sha256: sha('{}'), size: 2 }] };
  fs.writeFileSync(badFile, mkTar({ 'manifest.json': JSON.stringify(credManifest), 'secrets.json': '{}' }));
  assert.match(importDataPack({ dataDir: target, file: badFile }).error, /不允许/);
  // 路径穿越
  const travManifest = { format: DATA_PACK_FORMAT, version: 1, files: [{ path: 'characters/../../evil.txt', sha256: sha('x'), size: 1 }] };
  fs.writeFileSync(badFile, mkTar({ 'manifest.json': JSON.stringify(travManifest), 'characters/../../evil.txt': 'x' }));
  assert.equal(importDataPack({ dataDir: target, file: badFile }).ok, false);
  // sha 不对
  const shaManifest = { format: DATA_PACK_FORMAT, version: 1, files: [{ path: 'config.json', sha256: '0'.repeat(64), size: 2 }] };
  fs.writeFileSync(badFile, mkTar({ 'manifest.json': JSON.stringify(shaManifest), 'config.json': '{}' }));
  assert.match(importDataPack({ dataDir: target, file: badFile }).error, /校验失败/);
  // 找不到文件
  assert.equal(importDataPack({ dataDir: target, file: path.join(tmp, 'nope.tar.gz') }).ok, false);

  // 5) 目标机没有 modelSync 时：包里的旧模型配置应被清空（模型连接属于目标机）
  const fresh = path.join(tmp, 'fresh');
  fs.mkdirSync(path.join(fresh, 'characters'), { recursive: true });
  fs.writeFileSync(path.join(fresh, 'config.json'), JSON.stringify({ modelSync: { provider: '', model: '', mode: 'none' } }));
  const res3 = importDataPack({ dataDir: fresh, file: outFile });
  assert.equal(res3.ok, true, res3.error);
  const freshCfg = JSON.parse(fs.readFileSync(path.join(fresh, 'config.json'), 'utf8'));
  assert.equal(freshCfg.modelSync.provider, '');
  assert.equal(freshCfg.modelSync.model, '');
  assert.equal(freshCfg.modelSync.mode, 'none');

  // 6) 加密 zip（AES-256）导出/导入：无密码/错密码拒绝，正确密码导入成功
  const zipFile = path.join(tmp, 'pack.zip');
  const expZip = exportDataPackZip({ dataDir, out: zipFile, password: '100000001' });
  assert.equal(expZip.ok, true, expZip.error);
  assert.equal(fs.readFileSync(zipFile).subarray(0, 2).toString('latin1'), 'PK');
  const target2 = path.join(tmp, 'target2');
  fs.mkdirSync(path.join(target2, 'characters'), { recursive: true });
  assert.match(importDataPack({ dataDir: target2, file: zipFile }).error, /加密|密码/);
  assert.match(importDataPack({ dataDir: target2, file: zipFile, password: 'wrong' }).error, /密码错误/);
  const rz = importDataPack({ dataDir: target2, file: zipFile, password: '100000001' });
  assert.equal(rz.ok, true, rz.error);
  assert.equal(rz.current.id, 'char-test');
  assert.equal(fs.readFileSync(path.join(target2, 'characters', 'char-test', 'persona.md'), 'utf8'), '# 测试人设\n');
  assert.ok(fs.existsSync(path.join(target2, 'characters', 'char-test', 'memory', 'memory-card.json.bak-old')));
  // 缺密码导出拒绝
  assert.equal(exportDataPackZip({ dataDir, out: path.join(tmp, 'nopwd.zip'), password: '' }).ok, false);

  console.log('data-pack tests passed');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
