// 引用完整性检查：仓库里所有相对 import/export/require/import() 必须指向真实存在的文件。
// 背景：2027-01-01 删除 src/identity-guard.js 时漏了 vendor/bili-tools 的引用；打包白名单漏 src 也属于同类问题。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const skipDirs = new Set(['.git', 'node_modules', '.dsh', 'dist', 'backups', 'reports', 'shots']);
const exts = new Set(['.js', '.mjs', '.cjs']);

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.git') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (skipDirs.has(entry.name)) continue;
      walk(full, out);
    } else if (exts.has(path.extname(entry.name))) {
      out.push(full);
    }
  }
  return out;
}

function resolveSpec(fromFile, spec) {
  const base = path.resolve(path.dirname(fromFile), spec);
  const candidates = [base, `${base}.js`, `${base}.mjs`, `${base}.cjs`, `${base}.json`, path.join(base, 'index.js'), path.join(base, 'index.mjs'), path.join(base, 'index.cjs')];
  return candidates.some((c) => fs.existsSync(c) && fs.statSync(c).isFile());
}

const files = walk(root);
const problems = [];
let checked = 0;
const patterns = [
  /(?:^|[^\w$])(?:import|export)\s+(?:[^'";]*?\s+from\s+)?['"](\.{1,2}\/[^'"]+)['"]/g,
  /\bimport\s*\(\s*['"](\.{1,2}\/[^'"]+)['"]\s*\)/g,
  /\brequire\s*\(\s*['"](\.{1,2}\/[^'"]+)['"]\s*\)/g,
];
for (const file of files) {
  const rel = path.relative(root, file).replace(/\\/g, '/');
  // 去掉块注释和整行注释，避免把注释里的示例 import 当成真实引用
  const text = fs.readFileSync(file, 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .map((line) => (line.trimStart().startsWith('//') ? '' : line))
    .join('\n');
  for (const re of patterns) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(text))) {
      const spec = m[1];
      checked += 1;
      if (!resolveSpec(file, spec)) problems.push(`${rel} -> ${spec}`);
    }
  }
}

assert.deepEqual(problems, [], `发现 ${problems.length} 个无法解析的相对引用：\n  ${problems.join('\n  ')}`);

// package.json 的 files 清单必须都存在，且插件需要的顶层目录都在清单里（防止打包漏目录）
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
for (const entry of pkg.files || []) {
  assert.ok(fs.existsSync(path.join(root, entry)), `package.json files 里的 ${entry} 不存在`);
}
for (const required of ['index.js', 'client.js', 'lib', 'src', 'vendor', 'locale', 'docs', 'icon.svg', 'cordis.patch.yml']) {
  assert.ok((pkg.files || []).includes(required), `package.json files 缺少 ${required}`);
}

console.log(`imports OK: ${files.length} files, ${checked} relative imports resolved`);
