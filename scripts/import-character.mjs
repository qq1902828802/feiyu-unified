import path from 'node:path';
import { importCharacter } from '../lib/advanced/character-import.js';

function opt(name, def = '') {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : def;
}

const dataDir = path.resolve(opt('--data', path.join(process.env.USERPROFILE || process.env.HOME || '', '.dsh', 'surfcore-unified')));
const file = opt('--file', '');
const asNewId = opt('--as-new-id', '');
const setCurrent = process.argv.includes('--set-current');
const result = importCharacter({ dataDir, file, asNewId, setCurrent });
console.log(JSON.stringify(result, null, 2));
if (!result.ok) process.exitCode = 1;
