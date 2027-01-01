// 校验第三方插件本地补丁是否还在（升级/重装后会被覆盖）。退出码 0 = 全部完好/未安装，1 = 有补丁丢失。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { THIRD_PARTY_PATCHES } from './lib/third-party-patches.mjs';

export function defaultProfileDir() {
  const home = process.env.DSH_HOME || path.join(os.homedir(), '.dsh');
  return process.env.DSH_PROFILE_DIR || path.join(home, 'profiles', process.env.DSH_PROFILE || 'desktop');
}

export function checkPatches({ profileDir = defaultProfileDir(), patches = THIRD_PARTY_PATCHES } = {}) {
  const results = [];
  for (const patch of patches) {
    const pkgDir = path.join(profileDir, 'node_modules', patch.package);
    const file = path.join(pkgDir, patch.file);
    if (!fs.existsSync(file)) {
      results.push({ package: patch.package, file: patch.file, status: 'not-installed', ok: true, reason: patch.reason });
      continue;
    }
    let version = '';
    try { version = JSON.parse(fs.readFileSync(path.join(pkgDir, 'package.json'), 'utf8')).version || ''; } catch {}
    const text = fs.readFileSync(file, 'utf8');
    const missing = patch.markers.filter((m) => !text.includes(m));
    results.push({
      package: patch.package,
      version,
      file: patch.file,
      status: missing.length ? 'patch-missing' : 'ok',
      ok: missing.length === 0,
      missing,
      reason: patch.reason,
      replay: patch.replay,
    });
  }
  return { ok: results.every((r) => r.ok), profileDir, results };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = process.argv.slice(2);
  const i = args.indexOf('--profile');
  const profileDir = i >= 0 && args[i + 1] ? path.resolve(args[i + 1]) : defaultProfileDir();
  const report = checkPatches({ profileDir });
  for (const r of report.results) {
    const tag = r.status === 'ok' ? 'OK' : r.status === 'not-installed' ? 'SKIP' : 'MISSING';
    console.log(`${tag}  ${r.package}${r.version ? `@${r.version}` : ''} ${r.file}${r.missing?.length ? `（缺：${r.missing.join(' / ')}）` : ''}`);
    if (!r.ok) console.log(`      原因：${r.reason}\n      重放：${r.replay}`);
  }
  console.log(report.ok ? 'third-party patches OK' : 'third-party patches MISSING（升级后需按提示重放）');
  process.exit(report.ok ? 0 : 1);
}
