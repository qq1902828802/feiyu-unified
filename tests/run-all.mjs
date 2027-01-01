import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
const files = fs.readdirSync(dir).filter((f) => /^test-.*\.mjs$/.test(f)).sort();
let failed = 0;
const started = Date.now();
for (const f of files) {
  const t0 = Date.now();
  const r = spawnSync(process.execPath, [path.join(dir, f)], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  const ms = Date.now() - t0;
  if (r.status === 0) {
    console.log(`ok   ${f} (${ms}ms)`);
  } else {
    failed += 1;
    console.log(`FAIL ${f} (${ms}ms) exit=${r.status}`);
    if (r.stdout) console.log(String(r.stdout).split('\n').slice(-20).join('\n'));
    if (r.stderr) console.log(String(r.stderr).split('\n').slice(-20).join('\n'));
  }
}
console.log(`\n${files.length - failed}/${files.length} passed in ${Date.now() - started}ms`);
process.exit(failed ? 1 : 0);
