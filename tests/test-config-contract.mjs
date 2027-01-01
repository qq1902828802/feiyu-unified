import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findSettingField } from '../lib/settings-schema.js';
import { BILI_PRESET, BILI_GROWTH_PRESET } from '../lib/preset-tools.js';
import { buildSingPromptFull } from '../lib/modules/qq-sing/prompt.js';
import { getConfig, getModuleConfig, getBiliConfig } from '../lib/config-access.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const required = [
  'advanced.memoryCard.maintainIntervalHours',
  'advanced.memoryCard.reflection.enabled',
  'advanced.memoryCard.reflection.intervalDays',
  'advanced.memoryCard.growth.enabled',
  'advanced.memoryCard.growth.maxChars',
  'advanced.memoryCard.mood.enabled',
  'advanced.memoryCard.mood.decayHours',
  'advanced.biliBridge.dynamics.enabled',
  'advanced.biliBridge.dynamics.pollIntervalMs',
  'advanced.boredom.probability',
];
for (const p of required) assert.ok(findSettingField(p), `settings schema missing ${p}`);
assert.equal(findSettingField('advanced.vectorMemory.maintainIntervalHours'), null, 'removed vector interval field must not come back');

const files = {
  memory: fs.readFileSync(path.join(root, 'lib/modules/memory.js'), 'utf8'),
  boredom: fs.readFileSync(path.join(root, 'lib/modules/qq-boredom.js'), 'utf8'),
  bili: fs.readFileSync(path.join(root, 'lib/modules/bili.js'), 'utf8'),
  biliTools: fs.readFileSync(path.join(root, 'lib/modules/bili-tools.js'), 'utf8'),
  patch: fs.readFileSync(path.join(root, 'cordis.patch.yml'), 'utf8'),
  review: fs.readFileSync(path.join(root, 'lib/advanced/memory-review.js'), 'utf8'),
};
assert.ok(files.memory.includes('maintainIntervalHours'), 'memory maintenance interval must be read');
assert.ok(files.boredom.includes('probability'), 'boredom probability must be read');
assert.ok(files.bili.includes('dynamics'), 'bili dynamics config must be read');
assert.ok(files.biliTools.includes('bili_growth_note'), 'bili_growth_note tool must exist');
assert.ok(files.patch.includes('bili_growth_note'), 'bili preset must allow bili_growth_note');
assert.ok(files.patch.includes(BILI_GROWTH_PRESET), 'bili growth fallback preset must exist');
for (const tool of BILI_PRESET.allowed) assert.ok(files.patch.includes(tool), `cordis.patch.yml missing preset tool: ${tool}`);
assert.ok(files.review.includes('"op":"growth"'), 'memory review prompt must request growth ops');
assert.ok(files.memory.includes('validEvidence'), 'growth ops must validate evidence ids');
assert.ok(buildSingPromptFull('netease').includes('NeedsReview'), 'sing prompt must allow B站 fallback on NeedsReview');
assert.ok(buildSingPromptFull('netease').includes('先用 B 站备选'), 'sing prompt must go straight to B站 fallback on NetEase failure');
assert.ok(!buildSingPromptFull('netease').includes('candidates') && !buildSingPromptFull('netease').includes('让用户确认'), 'sing prompt must not ask user to pick candidate versions');
const live = { config: { advanced: { x: { y: 1 } }, modules: { memory: { enabled: true } }, bili: { scheduler: { enabled: true } } } };
assert.equal(getConfig(live, 'advanced.x.y'), 1);
assert.equal(getConfig(live, 'advanced.missing.z', 'fallback'), 'fallback');
assert.equal(getModuleConfig(live, 'memory').enabled, true);
assert.equal(getBiliConfig(live, 'scheduler.enabled'), true);
live.config.advanced.x.y = 2;
assert.equal(getConfig(live, 'advanced.x.y'), 2, 'config helper must read live values');
console.log('config/preset contract test OK');
