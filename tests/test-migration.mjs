import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { preflightMigration, copyMigration } from '../lib/migration.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'surfcore-unified-migration-'));
try {
  const dshHome = path.join(tmp, 'dsh');
  const surfcoreRoot = path.join(tmp, 'surfcore');
  const profileDir = path.join(dshHome, 'profiles', 'desktop');
  fs.mkdirSync(path.join(surfcoreRoot, 'roles'), { recursive: true });
  fs.mkdirSync(path.join(surfcoreRoot, 'state', 'voice-packs', 'voice-local'), { recursive: true });
  fs.mkdirSync(path.join(dshHome, 'surfcore', 'memory'), { recursive: true });
  fs.mkdirSync(path.join(dshHome, 'storages'), { recursive: true });
  fs.mkdirSync(path.join(dshHome, 'dsh-pet-dshwe'), { recursive: true });
  fs.mkdirSync(path.join(profileDir, 'node_modules', 'dsh-memewiki', 'data'), { recursive: true });
  fs.writeFileSync(path.join(surfcoreRoot, 'roles', '白米.md'), '# 白米\n');
  fs.writeFileSync(path.join(surfcoreRoot, 'config.json'), '{"qq":{}}\n');
  fs.writeFileSync(path.join(dshHome, 'storages', 'mood_diary.json'), '{"entries":[]}\n');
  fs.writeFileSync(path.join(dshHome, 'dsh-pet-dshwe', 'main-config.jsonc'), '{}\n');
  fs.writeFileSync(path.join(profileDir, 'node_modules', 'dsh-memewiki', 'data', 'memes.db'), 'x');
  const report = preflightMigration({ dshHome, surfcoreRoot, profileDir });
  assert.equal(report.ok, true);
  assert.equal(report.dryRun, true);
  assert.ok(report.groups.some((g) => g.id === 'persona' && g.items.some((i) => i.exists && i.files === 1)));
  assert.ok(report.groups.some((g) => g.id === 'diary' && g.items[0].exists));
  assert.ok(report.groups.some((g) => g.id === 'knowledge' && g.items[0].exists));
  assert.ok(report.groups.some((g) => g.id === 'credentials' && g.sensitive));
  assert.ok(!JSON.stringify(report).includes('secret'), 'preflight must not include credential contents');
  const destDir = path.join(tmp, 'new-plugin-data');
  const manifest = copyMigration({ dshHome, surfcoreRoot, profileDir, destDir });
  assert.equal(manifest.dryRun, false);
  assert.ok(manifest.copied.some((x) => x.group === 'persona'));
  assert.ok(manifest.skipped.some((x) => x.group === 'credentials'));
  assert.ok(fs.existsSync(path.join(destDir, 'migration', 'diary', '日记内容')));
  assert.ok(!fs.existsSync(path.join(destDir, 'migration', 'credentials')));
  assert.ok(fs.existsSync(path.join(surfcoreRoot, 'config.json')), 'old data must remain untouched');
  console.log('migration preflight test OK');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
