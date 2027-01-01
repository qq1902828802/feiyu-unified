import path from 'node:path';
import { importDataPack } from '../lib/advanced/data-pack.js';

function opt(name, def = '') {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : def;
}

const dataDir = path.resolve(opt('--data', path.join(process.env.USERPROFILE || process.env.HOME || '', '.dsh', 'surfcore-unified')));
const file = opt('--file', '');
const password = opt('--password', '');
const result = importDataPack({ dataDir, file, password });
console.log(JSON.stringify(result, null, 2));
if (!result.ok) process.exitCode = 1;
