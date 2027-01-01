import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const dir = path.resolve(process.argv[2] || '.');
const manifestFile = path.join(dir, 'manifest.json');
if (!fs.existsSync(manifestFile)) {
  console.log(JSON.stringify({ ok: false, error: `找不到 ${manifestFile}` }));
  process.exit(1);
}
let manifest;
try { manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8')); } catch (e) {
  console.log(JSON.stringify({ ok: false, error: `manifest.json 解析失败：${e.message}` }));
  process.exit(1);
}
const files = Array.isArray(manifest.files) ? manifest.files : [];
let missing = 0;
let bad = 0;
const badList = [];
for (const f of files) {
  const p = path.join(dir, ...String(f.path).split('/'));
  if (!fs.existsSync(p)) { missing += 1; if (badList.length < 10) badList.push(`missing:${f.path}`); continue; }
  const data = fs.readFileSync(p);
  const sha = crypto.createHash('sha256').update(data).digest('hex');
  if (data.length !== f.size || (f.sha256 && sha !== f.sha256)) { bad += 1; if (badList.length < 10) badList.push(`bad:${f.path}`); }
}
const ok = missing === 0 && bad === 0;
console.log(JSON.stringify({ ok, files: files.length, missing, bad, badList }));
process.exit(ok ? 0 : 1);
