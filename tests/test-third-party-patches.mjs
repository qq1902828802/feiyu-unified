// P2-2 第三方补丁校验：补丁在 → ok；升级后被覆盖 → 报 patch-missing；未安装 → not-installed。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checkPatches, defaultProfileDir } from '../scripts/check-third-party-patches.mjs';
import { THIRD_PARTY_PATCHES } from '../scripts/lib/third-party-patches.mjs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'surfcore-unified-patches-'));
try {
  assert.ok(Array.isArray(THIRD_PARTY_PATCHES) && THIRD_PARTY_PATCHES.length >= 1, 'patch list should be non-empty');
  const patch = THIRD_PARTY_PATCHES[0];
  const pkgDir = path.join(tmp, 'profile', 'node_modules', patch.package);
  fs.mkdirSync(pkgDir, { recursive: true });
  fs.writeFileSync(path.join(pkgDir, 'package.json'), JSON.stringify({ name: patch.package, version: '0.12.6' }));
  const patched = `const currentPreset = ${patch.markers[0]}\n  ? presetService.presetForSession(session)\n  : undefined\nconst preset = ${patch.markers[1]} ? currentPreset : session.header.agentPreset\n`;
  fs.writeFileSync(path.join(pkgDir, patch.file), patched);
  const ok = checkPatches({ profileDir: path.join(tmp, 'profile') });
  assert.equal(ok.ok, true, 'patched file should pass');
  assert.equal(ok.results[0].status, 'ok');
  assert.equal(ok.results[0].version, '0.12.6');

  // 模拟升级覆盖：补丁标记消失
  fs.writeFileSync(path.join(pkgDir, patch.file), 'const preset = session.header.agentPreset\n');
  const bad = checkPatches({ profileDir: path.join(tmp, 'profile') });
  assert.equal(bad.ok, false, 'missing patch should fail');
  assert.equal(bad.results[0].status, 'patch-missing');
  assert.equal(bad.results[0].missing.length, patch.markers.length);
  assert.ok(bad.results[0].replay, 'missing patch should include replay hint');

  // 未安装：不报错（克隆环境/未装该插件）
  const none = checkPatches({ profileDir: path.join(tmp, 'empty-profile') });
  assert.equal(none.ok, true);
  assert.equal(none.results[0].status, 'not-installed');

  // 本机 profile 存在时只做只读检查（不断言 ok，升级后可能确实丢了补丁）
  const local = defaultProfileDir();
  if (fs.existsSync(local)) {
    const r = checkPatches({ profileDir: local });
    assert.equal(typeof r.ok, 'boolean');
    assert.equal(r.results.length, THIRD_PARTY_PATCHES.length);
  }

  console.log('third-party patches OK: present / overwritten / not-installed');
} finally {
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
}
