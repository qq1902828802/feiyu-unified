import assert from 'node:assert/strict';
import { MODEL_SYNC_TARGETS, normalizeModelSync, syncSummary } from '../lib/model-sync.js';

// 1. 默认值
let ms = normalizeModelSync(undefined);
assert.equal(ms.mode, 'none');
assert.equal(ms.provider, '');
assert.equal(ms.model, '');
assert.ok(MODEL_SYNC_TARGETS.some((t) => t.id === 'qq-private'));
assert.ok(MODEL_SYNC_TARGETS.some((t) => t.id === 'diary'));

// 2. 部分同步：只保留勾选目标
ms = normalizeModelSync({ provider: 'magpie', model: 'workbuddy-ai/deepseek-v4.1-flash', mode: 'partial', targets: { diary: true, bili: true } });
assert.equal(ms.provider, 'magpie');
assert.equal(ms.model, 'workbuddy-ai/deepseek-v4.1-flash');
assert.equal(ms.targets.diary, true);
assert.equal(ms.targets.bili, true);
assert.equal(ms.targets['qq-private'], false);
assert.equal(ms.targets['pet-chat'], false);

// 3. 全部同步
const allTargets = Object.fromEntries(MODEL_SYNC_TARGETS.map((t) => [t.id, true]));
ms = normalizeModelSync({ provider: 'magpie', model: 'group/never-stuck', mode: 'all', targets: allTargets });
assert.equal(ms.mode, 'all');
assert.ok(MODEL_SYNC_TARGETS.every((t) => ms.targets[t.id] === true));

// 4. syncSummary 不再含前后台标签
const core = { config: { modelSync: ms } };
const sum = syncSummary(core);
assert.equal(sum.length, MODEL_SYNC_TARGETS.length);
assert.ok(!('kind' in sum.find((s) => s.id === 'qq-private')));
assert.ok(!('kind' in sum.find((s) => s.id === 'qq-group')));
assert.ok(!MODEL_SYNC_TARGETS.some((t) => t.id === 'qq-proactive' || t.id === 'qq-purpose'), 'shared QQ conversation targets should be merged into QQ private/group');
console.log('model-sync test OK');
