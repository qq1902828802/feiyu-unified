import path from 'node:path';
import { migrateCharacterStorage } from '../lib/advanced/character-storage-migrate.js';

function opt(name, def = '') {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : def;
}

const dataDir = path.resolve(opt('--data', path.join(process.env.USERPROFILE || process.env.HOME || '', '.dsh', 'surfcore-unified')));
const dryRun = process.argv.includes('--dry');
const report = migrateCharacterStorage(dataDir, { dryRun });
console.log(JSON.stringify(report, null, 2));
if (report.error) process.exitCode = 1;
