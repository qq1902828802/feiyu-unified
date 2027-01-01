import path from 'node:path';
import { exportCharacter } from '../lib/advanced/character-export.js';

function opt(name, def = '') {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : def;
}

const dataDir = path.resolve(opt('--data', path.join(process.env.USERPROFILE || process.env.HOME || '', '.dsh', 'surfcore-unified')));
const out = opt('--out', '');
const id = opt('--id', '');
const result = exportCharacter({ dataDir, out, id, skipBackups: process.argv.includes('--no-backups') });
console.log(JSON.stringify(result, null, 2));
if (!result.ok) process.exitCode = 1;
