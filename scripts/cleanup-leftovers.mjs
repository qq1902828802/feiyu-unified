import path from 'node:path';
import { cleanupLeftovers } from '../lib/advanced/storage-cleanup.js';

function opt(name, def = '') {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : def;
}

const dataDir = path.resolve(opt('--data', path.join(process.env.USERPROFILE || process.env.HOME || '', '.dsh', 'surfcore-unified')));
const dryRun = process.argv.includes('--dry');
const report = cleanupLeftovers(dataDir, { dryRun, clearVoiceCache: !process.argv.includes('--keep-cache') });
console.log(JSON.stringify(report, null, 2));
