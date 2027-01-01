import path from 'node:path';
import { exportDataPack, exportDataPackZip } from '../lib/advanced/data-pack.js';

function opt(name, def = '') {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : def;
}

const dataDir = path.resolve(opt('--data', path.join(process.env.USERPROFILE || process.env.HOME || '', '.dsh', 'surfcore-unified')));
const out = opt('--out', '');
const password = opt('--password', '');
const result = password ? exportDataPackZip({ dataDir, out, password }) : exportDataPack({ dataDir, out });
console.log(JSON.stringify(result, null, 2));
if (!result.ok) process.exitCode = 1;
