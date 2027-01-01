import os from 'node:os';
import path from 'node:path';
import { backupStateDb } from '../lib/advanced/state-backup.js';

const args = process.argv.slice(2);
const arg = (name, def = '') => { const i = args.indexOf(name); return i >= 0 && args[i + 1] ? args[i + 1] : def; };
const dataDir = arg('--data', process.env.SURFCORE_UNIFIED_DATA_DIR || path.join(os.homedir(), '.dsh', 'surfcore-unified'));
const keepDays = Number(arg('--keep-days', '7')) || 7;
const result = backupStateDb({ dataDir, keepDays });
console.log(JSON.stringify(result, null, 2));
process.exit(result.ok ? 0 : 1);
