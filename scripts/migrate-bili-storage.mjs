import path from 'node:path';
import { migrateBiliStorage } from '../lib/advanced/bili-storage-migrate.js';

function opt(name, def = '') {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : def;
}

const dataDir = path.resolve(opt('--data', path.join(process.env.USERPROFILE || process.env.HOME || '', '.dsh', 'surfcore-unified')));
const dryRun = process.argv.includes('--dry');
const keepDays = Number(opt('--keep-days', '7'));
const report = migrateBiliStorage(dataDir, { dryRun, keepDays: Number.isFinite(keepDays) ? keepDays : 7 });
console.log(JSON.stringify(report, null, 2));
if (report.error) process.exitCode = 1;
