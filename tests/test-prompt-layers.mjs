import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { buildQQPrompt, promptStaticFingerprint, promptMemoryFingerprint, promptStaticFingerprintFor, promptMemoryFingerprintFor, buildStaticPromptSections, promptRulesFingerprint } from '../lib/prompt-blocks.js';
import { SING_PROMPT_FULL, SING_PROMPT_BRIEF, SING_TOOL_USAGE, buildSingPromptFull, buildSingPromptBrief, normalizeSingSourcePreference } from '../lib/modules/qq-sing/prompt.js';
import { SING_SETTING_FIELDS } from '../lib/modules/qq-sing/settings.js';
import { buildQQSingToolDefs } from '../lib/modules/qq-sing/tools.js';
import { mergeQQToolDefs } from '../lib/modules/qq-tools.js';

const core = {
  config: { advanced: { socialV2: { wait: { mode: 'bridge' }, inject: { mode: 'incremental' } } } },
  memory: { getPersonaText: () => 'PERSONA_TEXT', getMemoryPrompt: () => 'MEMORY_TEXT', getHighlightsPrompt: () => 'HIGHLIGHT', getAlignmentText: () => 'ALIGN_TEXT', getVectorRecall: () => '' },
  knowledge: { prefetch: () => [] },
};

const full = buildQQPrompt(core, 'hello');
assert.ok(full.includes(SING_PROMPT_FULL), 'first turn includes full singing rules');
assert.ok(full.includes('【画画】'), 'first turn includes paint rules');
assert.ok(full.includes('【豆包问答】'), 'first turn includes doubao rules');

const inc = buildQQPrompt(core, 'hello', { incremental: true });
assert.ok(!inc.includes(SING_PROMPT_FULL), 'incremental turn must not repeat full singing rules');
assert.ok(!inc.includes('【画画】'), 'incremental turn must not repeat full paint rules');
assert.ok(!inc.includes('【豆包问答】'), 'incremental turn must not repeat full doubao rules');
assert.ok(inc.includes(SING_PROMPT_BRIEF), 'incremental turn keeps the short singing reminder');
assert.ok(inc.includes('【工具规则提醒】') || inc.includes('【画画 / 豆包】'), 'incremental turn keeps tool reminder');
assert.ok(inc.includes('【安静收尾】'), 'quiet-ending guard stays per-turn');
assert.ok(inc.includes('【表情包】'), 'sticker guard stays per-turn');
assert.ok(inc.length < full.length, 'incremental prompt is shorter');

const parts = [core.memory.getPersonaText(), core.memory.getHighlightsPrompt(), core.memory.getAlignmentText(), promptRulesFingerprint()];
const expected = crypto.createHash('sha1').update(parts.join('\n---\n')).digest('hex');
assert.equal(promptStaticFingerprint(core), expected, 'rules fingerprint participates in static fingerprint');
const memoryCore = { ...core, memory: { ...core.memory, getMemoryPrompt: () => 'MEMORY_CHANGED' } };
assert.equal(promptStaticFingerprint(core), promptStaticFingerprint(memoryCore), 'memory block changes must not trigger full persona injection');
assert.notEqual(promptMemoryFingerprint(core), promptMemoryFingerprint(memoryCore), 'memory fingerprint changes separately');
assert.equal(promptStaticFingerprintFor(core, 'pet'), promptStaticFingerprintFor(memoryCore, 'pet'), 'pet static fingerprint must ignore memory changes');
assert.notEqual(promptMemoryFingerprintFor(core, 'pet'), promptMemoryFingerprintFor(memoryCore, 'pet'), 'pet memory fingerprint changes separately');
const staticInc = buildStaticPromptSections({ ...core, memory: { ...core.memory, getGrowthPrompt: () => '偏好：短句', getMoodPrompt: () => '当前心情：开心' } }, 'pet', { incremental: true, memoryRefresh: 'MEMORY_REFRESH' });
const staticIncText = staticInc.join('\n');
assert.ok(staticIncText.includes('【长期记忆（更新）】') && staticIncText.includes('MEMORY_REFRESH'), 'incremental static prompt refreshes memory block only');
assert.ok(staticIncText.includes('【成长档案】') && staticIncText.includes('【当前心情】'), 'incremental static prompt still carries growth and mood');

const defs = buildQQSingToolDefs({ sing: { submit() {}, status() {} }, coreRef: {} });
const merged = mergeQQToolDefs(defs).find((d) => d.name === 'qq_control');
assert.ok(merged.description.includes(SING_TOOL_USAGE), 'qq_control description carries the singing usage rules');
assert.ok(merged.description.length <= 4000, 'merged description stays within the 4000-char cap');

// 首选音源默认网易云，可切 B 站；提示与指纹随设置变化
assert.equal(normalizeSingSourcePreference(undefined), 'netease');
assert.equal(normalizeSingSourcePreference('bilibili'), 'bilibili');
assert.equal(normalizeSingSourcePreference('weird'), 'netease');
assert.ok(buildSingPromptFull('netease').includes('首选网易云'));
assert.ok(!buildSingPromptFull('netease').includes('首选 B 站'));
assert.ok(buildSingPromptFull('bilibili').includes('首选 B 站'));
assert.ok(buildSingPromptBrief('netease').includes('首选网易云'));
assert.ok(buildSingPromptBrief('bilibili').includes('首选 B 站'));
assert.notEqual(promptRulesFingerprint('netease'), promptRulesFingerprint('bilibili'));
assert.ok(SING_SETTING_FIELDS.some((f) => f.path === 'advanced.socialV2.sing.sourcePreference' && f.type === 'select'));

const biCore = { ...core, config: { advanced: { socialV2: { ...core.config.advanced.socialV2, sing: { sourcePreference: 'bilibili' } } } } };
assert.ok(buildQQPrompt(biCore, 'hello', { incremental: true }).includes('首选 B 站'));
assert.ok(buildQQPrompt(core, 'hello', { incremental: true }).includes('首选网易云'));
assert.notEqual(promptStaticFingerprint(core), promptStaticFingerprint(biCore), 'source preference change invalidates static fingerprint');

// 截断上限：优先保留末尾的当前消息，而不是从最前面硬切。
const truncCore = {
  ...core,
  config: { advanced: { socialV2: { ...core.config.advanced.socialV2, initialPromptMaxChars: 120 } } },
  memory: { ...core.memory, getPersonaText: () => 'P'.repeat(400) },
};
const truncated = buildQQPrompt(truncCore, 'CURRENT_MESSAGE_SHOULD_SURVIVE');
assert.ok(truncated.length <= 120, 'prompt must respect max chars');
assert.ok(truncated.includes('CURRENT_MESSAGE_SHOULD_SURVIVE'), 'current message must survive truncation');
console.log('prompt layers OK');
