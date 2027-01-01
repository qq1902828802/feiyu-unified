// P1-3 打包产物 fixture 测试（2027-01-01）：
// 用临时小数据目录跑 scripts/build-portable-package.mjs --skip-tests --skip-data-pack，
// 解压校验主包：manifest/文件齐全、plugin/src/identity-guard.js 在包内、state.db 空库且敏感串 0 命中、
// 凭据/本机文件不进包、产物级脱敏扫描 0 命中、release-check --verify-only 通过；
// 同时验证：默认拒绝脏工作树、含敏感串的 fixture 会被脱敏扫描拦住且不产出 zip。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { FORBIDDEN_RE, FORBIDDEN_SAMPLES } from '../scripts/lib/forbidden-rules.mjs';
import { assertCleanWorktree, dirtyEntries, findTar, inspectStateDb, tarList } from '../scripts/lib/package-checks.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const VERSION = pkg.version;
const buildScript = path.join(root, 'scripts', 'build-portable-package.mjs');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'surfcore-pkgtest-'));
const sha256 = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

function listFiles(dir) {
  const out = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, e.name);
      if (e.isDirectory()) walk(full);
      else if (e.isFile()) out.push(path.relative(dir, full).split(path.sep).join('/'));
    }
  };
  walk(dir);
  return out.sort();
}

function runBuild(args) {
  return spawnSync(process.execPath, [buildScript, ...args], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
}

// ---- fixture：小数据目录 + 假权重 + 假 qq-ai-sing ----
const dataDir = path.join(tmp, 'data');
const singRuntime = path.join(tmp, 'sing-runtime');
const qqSing = path.join(tmp, 'qq-ai-sing');
const outDir = path.join(tmp, 'out');

const qqNum = FORBIDDEN_SAMPLES.find((s) => /^\d{6,}$/.test(s));
const userName = FORBIDDEN_SAMPLES.find((s) => /^[A-Za-z][A-Za-z0-9_-]+$/.test(s));
const nickName = FORBIDDEN_SAMPLES.find((s) => /^[^\x00-\x7F]+$/.test(s));
assert.ok(qqNum && userName && nickName, '脱敏规则样例应包含 QQ 号 / 用户名 / 中文昵称');

try {
  fs.mkdirSync(path.join(dataDir, 'knowledge'), { recursive: true });
  fs.mkdirSync(path.join(dataDir, 'sing-previews'), { recursive: true });
  fs.writeFileSync(path.join(dataDir, 'knowledge', 'sample.txt'), 'fixture knowledge\n');
  fs.writeFileSync(path.join(dataDir, 'sing-previews', 'sample.txt'), 'fixture sing preview\n');

  // 假权重：build 依赖 --sing-runtime 的 klee 权重 + dataDir/runtime/voice-runtime/models/unified-voice-v3
  fs.mkdirSync(path.join(singRuntime, 'RVC', 'assets', 'weights'), { recursive: true });
  fs.mkdirSync(path.join(singRuntime, 'RVC', 'logs', 'klee_full'), { recursive: true });
  fs.writeFileSync(path.join(singRuntime, 'RVC', 'assets', 'weights', 'klee_full.pth'), Buffer.from('fixture-klee-pth'));
  fs.writeFileSync(path.join(singRuntime, 'RVC', 'logs', 'klee_full', 'added_IVF6549_Flat_nprobe_1_klee_full_v2.index'), Buffer.from('fixture-klee-index'));
  const gsvModels = path.join(dataDir, 'runtime', 'voice-runtime', 'models', 'unified-voice-v3');
  fs.mkdirSync(gsvModels, { recursive: true });
  fs.writeFileSync(path.join(gsvModels, 'unified-voice-v3-e10.ckpt'), Buffer.from('fixture-gsv-ckpt'));
  fs.writeFileSync(path.join(gsvModels, 'unified-voice-v3_e8_s520.pth'), Buffer.from('fixture-gsv-pth'));

  // state.db：6 张运行时表都放含敏感串的行（QQ 号/用户名/昵称），打包必须清空且敏感串 0 命中
  {
    const db = new DatabaseSync(path.join(dataDir, 'state.db'));
    try {
      db.exec(`
        CREATE TABLE messages (
          id INTEGER PRIMARY KEY AUTOINCREMENT, dedupe_key TEXT NOT NULL UNIQUE, key TEXT NOT NULL,
          message_id TEXT, payload TEXT, state TEXT NOT NULL DEFAULT 'received', attempts INTEGER NOT NULL DEFAULT 0,
          error TEXT, next_at INTEGER, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
        );
        CREATE TABLE outbox (
          id INTEGER PRIMARY KEY AUTOINCREMENT, idempotency_key TEXT NOT NULL UNIQUE, key TEXT NOT NULL,
          kind TEXT NOT NULL, payload TEXT, state TEXT NOT NULL DEFAULT 'queued', attempts INTEGER NOT NULL DEFAULT 0,
          error TEXT, external_id TEXT, next_at INTEGER, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
        );
        CREATE TABLE events (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, type TEXT NOT NULL, data TEXT);
        CREATE TABLE conversations (key TEXT PRIMARY KEY, session_id TEXT, preset TEXT, last_turn INTEGER, data TEXT, updated_at INTEGER NOT NULL);
        CREATE TABLE kv (key TEXT PRIMARY KEY, value TEXT, updated_at INTEGER NOT NULL);
        CREATE TABLE usage_daily (day TEXT NOT NULL, scope TEXT NOT NULL, cost REAL NOT NULL DEFAULT 0, tokens INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (day, scope));
      `);
      const ins = (sql, ...vals) => db.prepare(sql).run(...vals);
      ins('INSERT INTO messages (dedupe_key, key, message_id, payload, state, created_at, updated_at) VALUES (?,?,?,?,?,?,?)',
        'd1', `private:${qqNum}`, 'm1', JSON.stringify({ text: `聊天记录 ${nickName}`, uin: qqNum }), 'done', 1, 1);
      ins('INSERT INTO messages (dedupe_key, key, payload, state, created_at, updated_at) VALUES (?,?,?,?,?,?)',
        'd2', 'group:safe', JSON.stringify({ text: '无敏感内容' }), 'done', 2, 2);
      ins('INSERT INTO outbox (idempotency_key, key, kind, payload, state, created_at, updated_at) VALUES (?,?,?,?,?,?,?)',
        'o1', `private:${qqNum}`, 'text', JSON.stringify({ text: `出站 ${nickName}` }), 'sent', 1, 1);
      ins('INSERT INTO outbox (idempotency_key, key, kind, payload, state, created_at, updated_at) VALUES (?,?,?,?,?,?,?)',
        'o2', 'group:safe', 'text', JSON.stringify({ text: '普通出站' }), 'queued', 2, 2);
      ins('INSERT INTO events (at, type, data) VALUES (?,?,?)', 1, 'message', JSON.stringify({ uin: qqNum, user: userName }));
      ins('INSERT INTO conversations (key, session_id, preset, last_turn, data, updated_at) VALUES (?,?,?,?,?,?)',
        `private:${qqNum}`, `session-${qqNum}`, 'standard', 1, JSON.stringify({ owner: userName }), 1);
      ins('INSERT INTO kv (key, value, updated_at) VALUES (?,?,?)', `qq:memory:${qqNum}`, JSON.stringify({ activeTopic: `${nickName} 的话题`, owner: userName }), 1);
      ins('INSERT INTO kv (key, value, updated_at) VALUES (?,?,?)', 'safe:key', JSON.stringify({ ok: true }), 1);
      ins('INSERT INTO usage_daily (day, scope, cost, tokens) VALUES (?,?,?,?)', '2027-01-01', `qq:${qqNum}`, 1.5, 100);
    } finally {
      db.close();
    }
    const before = inspectStateDb(path.join(dataDir, 'state.db'));
    assert.equal(before.tables.length, 6, 'fixture state.db 应有 6 张运行时表');
    assert.ok(before.rows > 0 && before.sensitiveHits > 0, 'fixture state.db 打包前应含敏感串');
  }

  // 假 qq-ai-sing：正常代码进包；凭据/本地配置/缓存/音频/.git 不进包（即使里面含敏感串）
  fs.mkdirSync(path.join(qqSing, 'pipeline', 'secrets'), { recursive: true });
  fs.mkdirSync(path.join(qqSing, 'pipeline', '__pycache__'), { recursive: true });
  fs.mkdirSync(path.join(qqSing, 'pipeline', 'jobs'), { recursive: true });
  fs.mkdirSync(path.join(qqSing, 'audio'), { recursive: true });
  fs.mkdirSync(path.join(qqSing, '.git'), { recursive: true });
  fs.writeFileSync(path.join(qqSing, 'pipeline', 'run.py'), 'print("fixture")\n');
  fs.writeFileSync(path.join(qqSing, 'README.md'), '# fixture qq-ai-sing\n');
  fs.writeFileSync(path.join(qqSing, 'pipeline', 'secrets', 'leak.txt'), `${qqNum} ${userName} ${nickName}\n`);
  fs.writeFileSync(path.join(qqSing, 'pipeline', 'config.local.json'), JSON.stringify({ qq: qqNum, user: userName }));
  fs.writeFileSync(path.join(qqSing, 'pipeline', '__pycache__', 'x.pyc'), qqNum);
  fs.writeFileSync(path.join(qqSing, 'pipeline', 'jobs', 'job.txt'), qqNum);
  fs.writeFileSync(path.join(qqSing, 'audio', 'leak.wav'), qqNum);
  fs.writeFileSync(path.join(qqSing, '.git', 'config'), `owner = ${userName}`);

  // ---- 1) 正常打包（--allow-dirty：测试目录本身未提交时也能跑；默认拒绝逻辑见下方单独验证）----
  const buildArgs = ['--out', outDir, '--data', dataDir, '--sing-runtime', singRuntime, '--qq-sing', qqSing, '--skip-tests', '--skip-data-pack', '--allow-dirty'];
  const r1 = runBuild(buildArgs);
  assert.equal(r1.status, 0, `打包失败（exit=${r1.status}）：\n${r1.stdout}\n${r1.stderr}`);

  const mainZip = path.join(outDir, `SurfCore-main-v${VERSION}.zip`);
  const docsZip = path.join(outDir, `SurfCore-docs-v${VERSION}.zip`);
  assert.ok(fs.existsSync(mainZip), '应生成主包 zip');
  assert.ok(fs.existsSync(docsZip), '应生成文档包 zip');
  assert.equal(fs.existsSync(path.join(outDir, 'SurfCore-baimi-data-pack.zip')), false, '--skip-data-pack 不应生成数据包');

  // release-manifest：版本/tag/commit/附件大小+sha256
  const releaseManifest = JSON.parse(fs.readFileSync(path.join(outDir, 'release-manifest.json'), 'utf8'));
  assert.equal(releaseManifest.format, 'surfcore-release-bundle');
  assert.equal(releaseManifest.version, VERSION);
  assert.equal(releaseManifest.tag, `v${VERSION}`);
  assert.match(String(releaseManifest.commit), /^[0-9a-f]{40}$/);
  assert.deepEqual(
    (releaseManifest.assets || []).map((a) => a.name).sort(),
    [`SurfCore-docs-v${VERSION}.zip`, `SurfCore-main-v${VERSION}.zip`].sort(),
  );
  for (const a of releaseManifest.assets) {
    const f = path.join(outDir, a.name);
    assert.equal(fs.statSync(f).size, a.size, `${a.name} 大小应与 manifest 一致`);
    assert.equal(sha256(f), a.sha256, `${a.name} sha256 应与 manifest 一致`);
  }

  // 文档包 3 个文件
  assert.equal(tarList(docsZip).length, 3, '文档包应有 3 个文件');

  // 解压主包（用与 build/release-check 相同的 tar）
  const extract = path.join(tmp, 'extract');
  fs.mkdirSync(extract, { recursive: true });
  const x = spawnSync(findTar(), ['-xf', mainZip, '-C', extract], { encoding: 'utf8' });
  assert.equal(x.status, 0, `解压主包失败：${String(x.stderr || '').slice(0, 500)}`);

  // 2) manifest 校验：verify-package 通过 + 解压文件集合与 manifest.files 完全一致
  const vp = spawnSync(process.execPath, [path.join(root, 'scripts', 'verify-package.mjs'), extract], { encoding: 'utf8' });
  assert.equal(vp.status, 0, `verify-package 失败：${vp.stdout} ${vp.stderr}`);
  assert.equal(JSON.parse(vp.stdout.trim()).ok, true);
  const mainManifest = JSON.parse(fs.readFileSync(path.join(extract, 'manifest.json'), 'utf8'));
  assert.equal(mainManifest.format, 'surfcore-main-pack');
  assert.equal(mainManifest.version, VERSION);
  assert.equal(mainManifest.counts.files, mainManifest.files.length);
  const actualFiles = listFiles(extract).filter((rel) => rel !== 'manifest.json');
  assert.deepEqual(actualFiles, mainManifest.files.map((f) => f.path).sort(), '解压文件集合应与 manifest.files 完全一致（文件齐全）');

  // 关键文件齐全（含验收要求的 plugin/src/identity-guard.js）
  const required = [
    'manifest.json',
    'plugin/package.json',
    'plugin/index.js',
    'plugin/client.js',
    'plugin/src/identity-guard.js',
    'plugin/scripts/lib/forbidden-rules.mjs',
    '主包数据模板/state.db',
    '主包数据模板/config.json',
    '主包数据模板/characters/index.json',
    '主包数据模板/characters/current.json',
    '主包数据模板/characters/char-default/character.json',
    '主包数据模板/characters/char-default/persona.md',
    '主包数据模板/knowledge/sample.txt',
    '主包数据模板/sing-previews/sample.txt',
    'weights/sing/klee_full.pth',
    'weights/sing/klee_full/added_IVF6549_Flat_nprobe_1_klee_full_v2.index',
    'weights/gsv/unified-voice-v3-e10.ckpt',
    'weights/gsv/unified-voice-v3_e8_s520.pth',
    'qq-ai-sing/pipeline/run.py',
    'qq-ai-sing/README.md',
    'overlays/voice/gsv.bat',
    'overlays/voice/config.toml',
    'docs/recipes/语音运行时.txt',
    '安装.bat',
    '导入数据整包.bat',
    '卸载.bat',
    '使用说明.txt',
    '插件介绍.txt',
    '内容清单.txt',
    '默认角色（大肥鱼）-预览.txt',
  ];
  for (const rel of required) assert.ok(fs.existsSync(path.join(extract, rel)), `主包缺少 ${rel}`);

  // 不应进包的本机/凭据/缓存文件
  const excluded = [
    'qq-ai-sing/pipeline/secrets/leak.txt',
    'qq-ai-sing/pipeline/config.local.json',
    'qq-ai-sing/pipeline/__pycache__/x.pyc',
    'qq-ai-sing/pipeline/jobs/job.txt',
    'qq-ai-sing/audio/leak.wav',
    'qq-ai-sing/.git/config',
    'plugin/eval/reports',
  ];
  for (const rel of excluded) assert.equal(fs.existsSync(path.join(extract, rel)), false, `${rel} 不应进入主包`);

  // 3) 模板 state.db：6 张表全 0 行、敏感串 0 命中
  const dbInfo = inspectStateDb(path.join(extract, '主包数据模板', 'state.db'));
  assert.deepEqual(
    dbInfo.tables.slice().sort(),
    ['conversations', 'events', 'kv', 'messages', 'outbox', 'usage_daily'],
    '模板 state.db 表结构应保留 6 张运行时表',
  );
  assert.equal(dbInfo.rows, 0, `模板 state.db 应为空库，实际：${JSON.stringify(dbInfo.counts)}`);
  assert.equal(dbInfo.sensitiveHits, 0, '模板 state.db 敏感串应 0 命中');

  // 4) 产物级脱敏扫描：解压后的文本文件不能命中敏感串（规则文件自身除外）
  {
    const binaryExt = /\.(pth|ckpt|onnx|wav|mp3|flac|ogg|zip|gz|rar|7z|exe|dll|so|pyd|png|jpg|jpeg|webp|gif|ico|bin|pt|safetensors|npy|npz|ttf|otf|woff2?)$/i;
    const hits = [];
    for (const rel of listFiles(extract)) {
      if (rel === 'plugin/scripts/lib/forbidden-rules.mjs') continue;
      if (binaryExt.test(rel)) continue;
      const full = path.join(extract, rel);
      if (fs.statSync(full).size > 8 * 1024 * 1024) continue;
      const buf = fs.readFileSync(full);
      if (buf.includes(0)) continue;
      if (FORBIDDEN_RE.test(buf.toString('utf8'))) hits.push(rel);
    }
    assert.deepEqual(hits, [], `主包产物含敏感串：${hits.join(', ')}`);
  }

  // 5) release-check --verify-only 对同一份 fixture 产物应通过
  const rc = spawnSync(process.execPath, [path.join(root, 'scripts', 'release-check.mjs'), '--verify-only', '--out', outDir, '--version', VERSION], {
    encoding: 'utf8', maxBuffer: 16 * 1024 * 1024,
  });
  assert.equal(rc.status, 0, `release-check --verify-only 失败：\n${rc.stdout}\n${rc.stderr}`);
  assert.match(rc.stdout, /可发布：全部检查通过/);

  // 6) 负例：fixture 里放一个含敏感串的普通文件 → 产物脱敏扫描必须拦住且不产出 zip
  const leakFile = path.join(dataDir, 'knowledge', 'leak.txt');
  fs.writeFileSync(leakFile, `敏感内容：${FORBIDDEN_SAMPLES.join(' / ')}\n`);
  const badOut = path.join(tmp, 'out-leak');
  let r2;
  try {
    r2 = runBuild(['--out', badOut, '--data', dataDir, '--sing-runtime', singRuntime, '--qq-sing', qqSing, '--skip-tests', '--skip-data-pack', '--allow-dirty']);
  } finally {
    fs.rmSync(leakFile, { force: true });
  }
  assert.notEqual(r2.status, 0, '含敏感串的 fixture 应被脱敏扫描拦住');
  assert.match(`${r2.stdout}\n${r2.stderr}`, /脱敏检查失败/, `应提示脱敏检查失败：\n${r2.stdout}\n${r2.stderr}`);
  assert.equal(fs.existsSync(path.join(badOut, `SurfCore-main-v${VERSION}.zip`)), false, '脱敏失败不应产出主包 zip');

  // 7) 默认拒绝脏工作树：守卫函数用临时 git 仓库验证（不依赖本仓库当前状态）
  {
    const gitRepo = path.join(tmp, 'gitrepo');
    fs.mkdirSync(gitRepo);
    const git = (args) => execFileSync('git', args, { cwd: gitRepo, encoding: 'utf8' });
    git(['init', '-q']);
    git(['config', 'user.email', 'test@example.invalid']);
    git(['config', 'user.name', 'test']);
    fs.writeFileSync(path.join(gitRepo, 'a.txt'), 'v1\n');
    git(['add', 'a.txt']);
    git(['-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'init']);
    assert.deepEqual(dirtyEntries(gitRepo), [], '干净的临时仓库不应有脏条目');
    fs.writeFileSync(path.join(gitRepo, 'a.txt'), 'v2\n');
    assert.throws(() => assertCleanWorktree(gitRepo), /拒绝打包/, '脏工作树默认应拒绝打包');
    assert.equal(assertCleanWorktree(gitRepo, { allowDirty: true }).length, 1, '--allow-dirty 应放行并返回脏条目');
    fs.writeFileSync(path.join(gitRepo, 'untracked.txt'), 'x\n');
    assert.equal(assertCleanWorktree(gitRepo, { allowDirty: true }).length, 2, '未跟踪文件也应算脏');
  }

  // 真实仓库当前若是脏的，再验证一次 build 默认（不带 --allow-dirty）直接拒绝
  if (dirtyEntries(root).length) {
    const r3 = runBuild(['--out', path.join(tmp, 'out-dirty'), '--data', dataDir, '--sing-runtime', singRuntime, '--qq-sing', qqSing, '--skip-tests', '--skip-data-pack']);
    assert.notEqual(r3.status, 0, '真实仓库脏时默认应拒绝打包');
    assert.match(`${r3.stdout}\n${r3.stderr}`, /工作树有未提交改动，拒绝打包/);
    assert.equal(fs.existsSync(path.join(tmp, 'out-dirty')), false, '拒绝打包时不应创建输出目录');
  } else {
    console.log('工作树干净：真实仓库脏工作树拒绝用例跳过（守卫函数已在临时 git 仓库验证）');
  }

  console.log(`package artifact OK: ${VERSION}, main=${(fs.statSync(mainZip).size / 1024 / 1024).toFixed(1)}MB, files=${mainManifest.files.length}`);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
