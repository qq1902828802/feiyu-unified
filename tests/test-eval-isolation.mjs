import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (e.name !== 'node_modules' && e.name !== '.git') walk(p, out); }
    else if (/\.js$/.test(e.name)) out.push(p);
  }
  return out;
}
const runtimeFiles = [
  path.join(root, 'index.js'),
  path.join(root, 'client.js'),
  ...walk(path.join(root, 'lib')),
];
for (const file of runtimeFiles) {
  const text = fs.readFileSync(file, 'utf8');
  assert.ok(!/from\s+['"][^'"]*(?:eval|tests)\//.test(text), `runtime file must not import eval/tests: ${path.relative(root, file)}`);
  assert.ok(!/require\(\s*['"][^'"]*(?:eval|tests)\//.test(text), `runtime file must not require eval/tests: ${path.relative(root, file)}`);
}

const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
for (const dir of ['eval/', 'tests/', 'scripts/']) {
  assert.ok(!(pkg.files || []).some((f) => String(f).startsWith(dir) || String(f) === dir.replace(/\/$/, '')), `package files must not include ${dir}`);
}

const client = fs.readFileSync(path.join(root, 'client.js'), 'utf8');
assert.ok(client.includes('行为评测报告') && client.includes('/eval/report'), 'diagnostics page should show read-only eval report');
assert.ok(!client.includes('tab: "eval"') && !client.includes("tab: 'eval'"), 'settings must not add a separate eval tab');

const casesText = fs.readFileSync(path.join(root, 'eval/behavior-cases.mjs'), 'utf8');
assert.ok(!/\bfetch\s*\(/.test(casesText), 'behavior cases must not call network');
assert.ok(!/from\s+['"]node:child_process['"]/.test(casesText), 'behavior cases must not spawn processes');
assert.ok(fs.existsSync(path.join(root, 'eval/run-behavior.mjs')), 'behavior runner missing');

console.log('eval isolation test OK');
