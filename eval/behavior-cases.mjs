/**
 * SurfCore 行为评测用例（开发验收用，不参与插件运行时）。
 *
 * 每条用例包含：
 *   id / category：便于定位和分组统计
 *   description：这条在测什么（中文，给维护者看）
 *   why：为什么这条重要（中文，解释业务含义）
 *   check()：断言函数；只使用临时目录/假数据，不联网、不调真实模型、不碰用户数据
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildQQPrompt, promptStaticFingerprint, promptMemoryFingerprint,
  promptStaticFingerprintFor, promptMemoryFingerprintFor, buildStaticPromptSections,
} from '../lib/prompt-blocks.js';
import { createMemoryExtras } from '../lib/modules/memory-extras.js';
import { diaryScheduleDue } from '../lib/modules/diary.js';
import { findSettingField } from '../lib/settings-schema.js';
import { createBackgroundScheduler } from '../lib/background-scheduler.js';
import { createUnifiedCore } from '../lib/core.js';
import { normalizeConfig } from '../lib/config.js';
import { createMemoryModule } from '../lib/modules/memory.js';
import { createEmptyCard, addMemoryRecord } from '../lib/advanced/memory-card.js';
import { applyReviewOps, buildReviewPrompt } from '../lib/advanced/memory-review.js';
import { characterBiliMemoryPath, characterMemoryCardPath, resolveBiliMemoryPath } from '../lib/paths.js';
import { buildSingPromptFull } from '../lib/modules/qq-sing/prompt.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// 假 core：只提供提示词组装需要的字段，不连接 DSH/QQ/B站/模型。
const mockCore = {
  config: { advanced: { socialV2: { wait: { mode: 'bridge' }, inject: { mode: 'incremental' } } } },
  memory: {
    getPersonaText: () => 'PERSONA_TEXT',
    getMemoryPrompt: () => 'MEMORY_TEXT',
    getHighlightsPrompt: () => 'HIGHLIGHT_TEXT',
    getAlignmentText: () => 'ALIGN_TEXT',
    getVectorRecall: () => 'VECTOR_TEXT',
    retrieveMemories: () => 'RELATED_TEXT',
    getGrowthPrompt: () => '成长：偏好短句',
    getMoodPrompt: () => '当前心情：开心',
  },
  knowledge: { prefetch: () => [] },
};

function tempDir(prefix = 'scu-eval-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}
function cleanup(dir) {
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
}
function makeExtras(dir) {
  const readJsonOptional = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } };
  return createMemoryExtras({
    getActiveDir: () => dir,
    readJsonOptional,
    getCore: () => ({ config: { advanced: { memoryCard: { growth: { enabled: true }, mood: { enabled: true, decayHours: 4 } } } } }),
  });
}
async function makeMemoryCore(dir) {
  const charDir = path.join(dir, 'characters', 'char-eval');
  fs.mkdirSync(path.join(charDir, 'memory'), { recursive: true });
  fs.mkdirSync(path.join(charDir, 'bili'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'characters', 'index.json'), JSON.stringify({ currentId: 'char-eval', characters: [{ id: 'char-eval', name: '评测角色' }] }));
  fs.writeFileSync(path.join(dir, 'characters', 'current.json'), JSON.stringify({ id: 'char-eval', name: '评测角色' }));
  fs.writeFileSync(path.join(charDir, 'persona.md'), '# 评测角色\n温柔');
  const card = createEmptyCard(Date.now());
  addMemoryRecord(card, {
    text: '白米记得主人喜欢短句', source: 'qq-owner', isOwner: true, private: true, direct: true,
    conversationKey: 'private:1', createdAt: Date.now(), sourceId: 'eval-1',
  }, {}, Date.now());
  fs.writeFileSync(characterMemoryCardPath(dir, 'char-eval'), JSON.stringify(card));
  fs.writeFileSync(characterBiliMemoryPath(dir, 'char-eval'), JSON.stringify({ entries: [] }));
  const tools = new Map();
  const ctx = {
    tools: { get: (n) => tools.get(n), register: (t) => { tools.set(t.name, t); return () => tools.delete(t.name); } },
    get(n) { return this[n]; }, on() { return () => {}; },
  };
  const core = createUnifiedCore({
    ctx,
    config: normalizeConfig({ modules: { memory: { enabled: true } }, advanced: { memoryCard: { enabled: true, review: { enabled: true, hour: 0 } } } }),
    dataDir: dir,
    modules: [createMemoryModule()],
  });
  await core.start();
  return { core, charDir };
}

export const cases = [
  // ========== A. 提示词组装：确认全量/增量提示词该带的内容都带了 ==========
  { id: 'prompt_persona', category: '提示词', description: '全量提示词包含角色人设', why: '人设是角色行为的基础，漏了会变回普通 AI', check: () => assert.ok(buildQQPrompt(mockCore, '测试').includes('PERSONA_TEXT')) },
  { id: 'prompt_memory', category: '提示词', description: '全量提示词包含长期记忆', why: '没有长期记忆就记不住主人和群友', check: () => assert.ok(buildQQPrompt(mockCore, '测试').includes('MEMORY_TEXT')) },
  { id: 'prompt_highlights', category: '提示词', description: '全量提示词包含精选记忆', why: '精选是长期锚点，漏了会影响人格稳定', check: () => assert.ok(buildQQPrompt(mockCore, '测试').includes('HIGHLIGHT_TEXT')) },
  { id: 'prompt_alignment', category: '提示词', description: '全量提示词包含身份对齐', why: '对齐内容约束她怎么认主人/平台/边界', check: () => assert.ok(buildQQPrompt(mockCore, '测试').includes('ALIGN_TEXT')) },
  { id: 'prompt_related', category: '提示词', description: '全量提示词包含相关记忆段', why: '按当前消息召回的记忆要注入才能用上', check: () => assert.ok(buildQQPrompt(mockCore, '测试').includes('【相关记忆】')) },
  { id: 'prompt_growth', category: '提示词', description: '全量提示词包含成长档案段', why: '成长档案要注入才会影响表达倾向', check: () => assert.ok(buildQQPrompt(mockCore, '测试').includes('【成长档案】')) },
  { id: 'prompt_mood', category: '提示词', description: '全量提示词包含当前心情段', why: '短期情绪需要注入才能影响当前语气', check: () => assert.ok(buildQQPrompt(mockCore, '测试').includes('【当前心情】')) },
  { id: 'prompt_image_rule', category: '提示词', description: '全量提示词包含看图规则', why: '看图规则迁移后不能在提示词里丢失', check: () => assert.ok(buildQQPrompt(mockCore, '测试').includes('【看图】')) },
  { id: 'prompt_memory_rule', category: '提示词', description: '全量提示词包含轻量记忆规则', why: '轻量记忆工具用法要在规则层可见', check: () => assert.ok(buildQQPrompt(mockCore, '测试').includes('【轻量记忆】')) },
  { id: 'prompt_voice_rule', category: '提示词', description: '全量提示词包含语音规则', why: '语音使用规则要在规则层可见', check: () => assert.ok(buildQQPrompt(mockCore, '测试').includes('【语音】')) },
  { id: 'prompt_search_rule', category: '提示词', description: '全量提示词包含查资料规则', why: '联网搜索规则要在规则层可见', check: () => assert.ok(buildQQPrompt(mockCore, '测试').includes('【查资料】')) },
  { id: 'prompt_paint_rule', category: '提示词', description: '全量提示词包含画画规则', why: '画画规则不能被后续整理误删', check: () => assert.ok(buildQQPrompt(mockCore, '测试').includes('【画画】')) },
  { id: 'prompt_doubao_rule', category: '提示词', description: '全量提示词包含豆包问答规则', why: '豆包问答规则不能被后续整理误删', check: () => assert.ok(buildQQPrompt(mockCore, '测试').includes('【豆包问答】')) },
  { id: 'prompt_incremental_no_persona', category: '提示词', description: '增量提示词不重复角色人设', why: '增量就是为了省 token，不能再塞整个人格卡', check: () => assert.ok(!buildQQPrompt(mockCore, '测试', { incremental: true }).includes('PERSONA_TEXT')) },
  { id: 'prompt_incremental_dynamic', category: '提示词', description: '增量提示词仍带相关记忆/成长/心情', why: '动态内容不能因为增量模式丢失', check: () => { const p = buildQQPrompt(mockCore, '测试', { incremental: true }); assert.ok(p.includes('【相关记忆】') && p.includes('【成长档案】') && p.includes('【当前心情】')); } },
  { id: 'prompt_maxchars', category: '提示词', description: '预算截断时保留当前消息', why: '截断不能把用户刚说的话截掉', check: () => { const c = { ...mockCore, config: { advanced: { socialV2: { ...mockCore.config.advanced.socialV2, initialPromptMaxChars: 120 } } } }; const p = buildQQPrompt(c, 'CURRENT_MESSAGE_SHOULD_SURVIVE'); assert.ok(p.length <= 120 && p.includes('CURRENT_MESSAGE_SHOULD_SURVIVE')); } },

  // ========== B. 注入指纹：确认不会因为记忆维护频繁全量重注 ==========
  { id: 'fingerprint_ignores_memory', category: '注入', description: '静态指纹不随记忆块变化', why: '记忆块每 10 分钟可能变化，不能因此重注人设', check: () => { const changed = { ...mockCore, memory: { ...mockCore.memory, getMemoryPrompt: () => 'MEMORY_CHANGED' } }; assert.equal(promptStaticFingerprint(mockCore), promptStaticFingerprint(changed)); } },
  { id: 'fingerprint_memory_separate', category: '注入', description: '记忆指纹单独变化', why: '记忆变了应该只刷新记忆段', check: () => { const changed = { ...mockCore, memory: { ...mockCore.memory, getMemoryPrompt: () => 'MEMORY_CHANGED' } }; assert.notEqual(promptMemoryFingerprint(mockCore), promptMemoryFingerprint(changed)); } },
  { id: 'fingerprint_pet_ignores_memory', category: '注入', description: '桌宠静态指纹不随记忆块变化', why: '桌宠也走增量注入，不能周期性全量重注', check: () => { const changed = { ...mockCore, memory: { ...mockCore.memory, getMemoryPrompt: () => 'MEMORY_CHANGED' } }; assert.equal(promptStaticFingerprintFor(mockCore, 'pet'), promptStaticFingerprintFor(changed, 'pet')); assert.notEqual(promptMemoryFingerprintFor(mockCore, 'pet'), promptMemoryFingerprintFor(changed, 'pet')); } },
  { id: 'static_incremental_refresh', category: '注入', description: '增量静态块只补记忆更新并带成长/心情', why: '记忆变化时不能重注人设，但要补记忆和成长/心情', check: () => { const p = buildStaticPromptSections(mockCore, 'pet', { incremental: true, memoryRefresh: 'MEMORY_REFRESH' }).join('\n'); assert.ok(p.includes('【长期记忆（更新）】') && p.includes('MEMORY_REFRESH') && p.includes('【成长档案】') && p.includes('【当前心情】')); } },
  { id: 'static_incremental_no_persona', category: '注入', description: '增量静态块不重复人设', why: '桌宠/日记增量模式不能重复人格卡', check: () => { const p = buildStaticPromptSections(mockCore, 'pet', { incremental: true }).join('\n'); assert.ok(!p.includes('PERSONA_TEXT')); } },

  // ========== C. 路径 / 配置 / 预设：防止“写错路径/权限没放行” ==========
  { id: 'paths_bili', category: '路径', description: '角色 B站记忆路径正确', why: 'B站记忆在角色目录，读错会变空池', check: () => assert.equal(characterBiliMemoryPath('D:/data', 'c1'), path.join('D:/data', 'characters', 'c1', 'bili', 'bili-memory.json')) },
  { id: 'paths_memory', category: '路径', description: '角色记忆卡路径正确', why: '记忆卡路径必须和角色目录一致', check: () => assert.equal(characterMemoryCardPath('D:/data', 'c1'), path.join('D:/data', 'characters', 'c1', 'memory', 'memory-card.json')) },
  { id: 'paths_bili_fallback', category: '路径', description: '角色 B站记忆缺失时回退旧根目录', why: '老用户没有角色目录记忆时不能直接读空', check: () => { const dir = tempDir(); try { assert.equal(resolveBiliMemoryPath(dir, 'c1'), path.join(dir, 'bili-memory.json')); } finally { cleanup(dir); } } },
  { id: 'config_memory_fields', category: '配置', description: '记忆/成长/心情/维护配置字段存在', why: '设置页没字段就没法调维护/成长/情绪', check: () => { for (const p of ['advanced.memoryCard.maintainIntervalHours', 'advanced.memoryCard.reflection.enabled', 'advanced.memoryCard.growth.enabled', 'advanced.memoryCard.mood.enabled']) assert.ok(findSettingField(p), p); } },
  { id: 'config_vector_removed', category: '配置', description: '已移除的向量维护间隔字段不存在', why: '避免旧字段死配置重新冒出来', check: () => assert.equal(findSettingField('advanced.vectorMemory.maintainIntervalHours'), null) },
  { id: 'preset_bili_tool', category: '预设', description: 'B站预设放行 bili_growth_note 且有兜底预设', why: '提示词让调工具，白名单没放行就等于没做', check: () => { const patch = fs.readFileSync(path.join(root, 'cordis.patch.yml'), 'utf8'); assert.ok(patch.includes('bili_growth_note') && patch.includes('id: surfcore-bili-growth')); } },

  // ========== D. 记忆复核 / 反思 / 成长：防止标签丢失/证据失效 ==========
  { id: 'review_prompt_growth', category: '记忆', description: '复核 prompt 同时要求 reflection/lesson/growth', why: '不要求 growth，成长档案就永远不会生成', check: () => { const card = createEmptyCard(Date.now()); const p = buildReviewPrompt({ card, highlights: [], now: Date.now(), reflection: true }); assert.ok(p.includes('"op":"growth"') && p.includes('"op":"reflection"') && p.includes('"op":"lesson"')); } },
  { id: 'review_kind_evidence', category: '记忆', description: '反思记录保留 kind/evidence', why: 'kind 被覆盖会导致反思去重/上限失效', check: () => { const card = createEmptyCard(Date.now()); const a = addMemoryRecord(card, { text: '测试记录', source: 'qq-owner', isOwner: true, private: true, direct: true, conversationKey: 'private:1', createdAt: Date.now() }, {}, Date.now()).record; const r = applyReviewOps(card, [{ op: 'reflection', text: '测试反思', evidence: [a.id], confidence: 0.9 }], { now: Date.now(), config: {} }); assert.ok(r.applied >= 1); const rec = card.records.find((x) => x.text === '测试反思'); assert.equal(rec?.kind, 'reflection'); assert.ok(rec?.evidence?.includes(a.id)); } },
  { id: 'review_low_confidence', category: '记忆', description: '低置信反思被跳过', why: '避免模型编造的弱结论进长期记忆', check: () => { const card = createEmptyCard(Date.now()); const r = applyReviewOps(card, [{ op: 'reflection', text: '低置信', evidence: [], confidence: 0.2 }], { now: Date.now(), config: {} }); assert.equal(r.applied, 0); } },
  { id: 'review_lesson_scene', category: '记忆', description: '经验记录保留 kind/scene', why: '经验要能按场景检索和去重', check: () => { const card = createEmptyCard(Date.now()); const a = addMemoryRecord(card, { text: '测试记录2', source: 'qq-owner', isOwner: true, private: true, direct: true, conversationKey: 'private:1', createdAt: Date.now() }, {}, Date.now()).record; const r = applyReviewOps(card, [{ op: 'lesson', text: '这个群不喜欢长消息', scene: 'qq-group', evidence: [a.id], confidence: 0.9 }], { now: Date.now(), config: {} }); assert.ok(r.applied >= 1); const rec = card.records.find((x) => x.text === '这个群不喜欢长消息'); assert.equal(rec?.kind, 'lesson'); assert.equal(rec?.scene, 'qq-group'); } },
  { id: 'growth_valid_evidence', category: '成长', description: '成长 op 带有效证据才生效', why: '防止模型凭空改性格偏好', check: () => { const dir = tempDir(); try { const ex = makeExtras(dir); const r = ex.applyGrowthOps([{ op: 'growth', field: 'preferences', text: '喜欢短句', evidence: ['ev1'], confidence: 0.9 }], Date.now(), new Set(['ev1'])); assert.equal(r.applied, 1); assert.ok(ex.growthData().growth.preferences.some((x) => x.text === '喜欢短句')); } finally { cleanup(dir); } } },
  { id: 'growth_invalid_evidence', category: '成长', description: '成长 op 证据无效时跳过', why: '编造的 evidence 不能写进成长档案', check: () => { const dir = tempDir(); try { const ex = makeExtras(dir); const r = ex.applyGrowthOps([{ op: 'growth', field: 'preferences', text: '编造偏好', evidence: ['fake'], confidence: 0.9 }], Date.now(), new Set(['real'])); assert.equal(r.applied, 0); } finally { cleanup(dir); } } },
  { id: 'growth_cap_two', category: '成长', description: '每次复核最多应用 2 条成长', why: '限制成长速度，避免一次改太多', check: () => { const dir = tempDir(); try { const ex = makeExtras(dir); const r = ex.applyGrowthOps([{ op: 'growth', field: 'preferences', text: 'a', evidence: ['ev'], confidence: 0.9 }, { op: 'growth', field: 'habits', text: 'b', evidence: ['ev'], confidence: 0.9 }, { op: 'growth', field: 'phase', text: 'c', evidence: ['ev'], confidence: 0.9 }], Date.now(), new Set(['ev'])); assert.equal(r.applied, 2); } finally { cleanup(dir); } } },
  { id: 'growth_low_confidence', category: '成长', description: '低置信成长被跳过', why: '置信度门槛要生效', check: () => { const dir = tempDir(); try { const ex = makeExtras(dir); const r = ex.applyGrowthOps([{ op: 'growth', field: 'preferences', text: '低置信', evidence: ['ev'], confidence: 0.3 }], Date.now(), new Set(['ev'])); assert.equal(r.applied, 0); } finally { cleanup(dir); } } },

  // ========== E. 情绪 / B站见闻卡 ==========
  { id: 'mood_prompt', category: '情绪', description: '情绪写入后注入当前心情', why: '短期情绪要影响语气', check: () => { const dir = tempDir(); try { const ex = makeExtras(dir); ex.setMood({ mood: 'happy', intensity: 0.8, reason: '被夸' }, Date.now()); assert.ok(ex.getMoodPrompt().includes('开心')); } finally { cleanup(dir); } } },
  { id: 'mood_expired', category: '情绪', description: '过期情绪不再注入', why: '情绪不能永久影响人格', check: () => { const dir = tempDir(); try { const ex = makeExtras(dir); fs.mkdirSync(path.join(dir, 'memory'), { recursive: true }); fs.writeFileSync(path.join(dir, 'memory', 'mood.json'), JSON.stringify({ mood: 'happy', intensity: 0.8, reason: '旧', updatedAt: new Date(Date.now() - 10000).toISOString(), expiresAt: Date.now() - 1000 })); assert.equal(ex.getMoodPrompt(), ''); } finally { cleanup(dir); } } },
  { id: 'mood_reset', category: '情绪', description: '重置情绪后不再注入', why: '用户要能手动清空短期情绪', check: () => { const dir = tempDir(); try { const ex = makeExtras(dir); ex.setMood({ mood: 'happy', intensity: 0.8 }, Date.now()); assert.equal(ex.moodReset().ok, true); assert.equal(ex.getMoodPrompt(), ''); } finally { cleanup(dir); } } },
  { id: 'bili_growth_add', category: 'B站', description: 'B站见闻卡写入、上下文包含、去重', why: '见闻卡是B站学习进入人格的入口', check: () => { const dir = tempDir(); try { const ex = makeExtras(dir); const a = ex.addBiliGrowth({ text: '陪伴很安静', theme: '情感', title: '纪录片', bvid: 'BV1eval00001' }); const b = ex.addBiliGrowth({ text: '陪伴很安静', theme: '情感', title: '纪录片', bvid: 'BV1eval00001' }); assert.equal(a.ok, true); assert.equal(b.deduped, true); assert.ok(ex.getBiliGrowthContext().includes('陪伴很安静')); } finally { cleanup(dir); } } },
  { id: 'bili_growth_reset', category: 'B站', description: 'B站见闻卡可重置', why: '用户要能清空见闻卡', check: () => { const dir = tempDir(); try { const ex = makeExtras(dir); ex.addBiliGrowth({ text: '测试见闻', theme: '生活' }); assert.equal(ex.biliGrowthReset().ok, true); assert.equal(ex.biliGrowthData().items.length, 0); } finally { cleanup(dir); } } },

  // ========== F. 检索 / 平台隔离 ==========
  { id: 'retrieve_qq', category: '检索', description: 'QQ 能检索到匹配的共享见闻/记忆', why: '当前消息要能召回相关记忆', check: async () => { const dir = tempDir(); let core; try { ({ core } = await makeMemoryCore(dir)); assert.ok(core.memory.retrieveMemories({ query: '短句', key: 'private:1', platform: 'qq' }).includes('短句')); } finally { try { await core?.stop?.(); } catch {} cleanup(dir); } } },
  { id: 'retrieve_bili_isolation', category: '检索', description: 'B站检索不混入 QQ 私聊记忆', why: 'B站是公开场景，不能泄露私聊', check: async () => { const dir = tempDir(); let core; try { ({ core } = await makeMemoryCore(dir)); const hits = core.memory.retrieveMemories({ query: '白米', key: 'bili', platform: 'bili' }); assert.ok(!hits.includes('主人喜欢短句')); } finally { try { await core?.stop?.(); } catch {} cleanup(dir); } } },
  { id: 'retrieve_shared_bili_growth', category: '检索', description: 'QQ 能检索公开 B站见闻卡', why: 'B站见闻卡要能进入 QQ 对话', check: async () => { const dir = tempDir(); let core; try { ({ core } = await makeMemoryCore(dir)); core.memory.addBiliGrowth({ text: '看纪录片觉得陪伴很安静', theme: '情感', title: '纪录片', bvid: 'BV1eval00002' }); assert.ok(core.memory.retrieveMemories({ query: '陪伴', key: 'private:1', platform: 'qq' }).includes('陪伴很安静')); } finally { try { await core?.stop?.(); } catch {} cleanup(dir); } } },
  { id: 'retrieve_pet_scope', category: '检索', description: '桌宠检索不混入 B站平台私密记录', why: '桌宠和 QQ 私聊共用，但不能读 B站平台记录', check: async () => { const dir = tempDir(); let core; try { ({ core } = await makeMemoryCore(dir)); const cardPath = characterMemoryCardPath(dir, 'char-eval'); const card = JSON.parse(fs.readFileSync(cardPath, 'utf8')); addMemoryRecord(card, { text: 'B站私密测试记录', source: 'bili-video', scope: 'bili', platform: 'bili', createdAt: Date.now() }, {}, Date.now()); fs.writeFileSync(cardPath, JSON.stringify(card)); assert.ok(!core.memory.retrieveMemories({ query: 'B站私密', platform: 'pet' }).includes('B站私密测试记录')); } finally { try { await core?.stop?.(); } catch {} cleanup(dir); } } },

  // ========== G. 定时 / 后台任务 ==========
  { id: 'diary_due_after', category: '定时', description: '日记过了设定时间且当天未生成则到期', why: '日记自动生成要按时间触发', check: () => assert.equal(diaryScheduleDue(new Date(2026, 11, 30, 22, 30), '22:00', '2026-12-29'), true) },
  { id: 'diary_not_before', category: '定时', description: '日记未到设定时间不触发', why: '不能提前写日记', check: () => assert.equal(diaryScheduleDue(new Date(2026, 11, 30, 21, 30), '22:00', ''), false) },
  { id: 'diary_not_twice', category: '定时', description: '日记当天已生成不重复', why: '同一天不能写两次', check: () => assert.equal(diaryScheduleDue(new Date(2026, 11, 30, 22, 30), '22:00', '2026-12-30'), false) },
  { id: 'background_status', category: '定时', description: '后台调度器暴露 owner/interval/runs/lastError', why: '以后排查任务没跑时要看状态', check: () => { const s = createBackgroundScheduler({ core: { config: {} }, log: () => {}, owner: 'eval' }); s.every('eval:task', 1000, () => {}); const st = s.status()[0]; assert.equal(st.owner, 'eval'); assert.equal(st.intervalMs, 1000); assert.equal(st.runs, 0); assert.equal(typeof st.lastError, 'string'); s.stop(); } },
  { id: 'memory_bili_ingest', category: '定时', description: '角色 B站记忆能导入主记忆卡', why: 'B站记忆路径和记忆维护要接上', check: async () => { const dir = tempDir(); let core; try { ({ core } = await makeMemoryCore(dir)); fs.writeFileSync(characterBiliMemoryPath(dir, 'char-eval'), JSON.stringify({ entries: [{ id: 'bili-eval-1', type: 'video', title: '评测视频', reason: '安静', bvid: 'BV1eval00001', date: '2026-12-30', at: '2026-12-30T04:00:00.000Z' }] })); core.memory.maintainNow({ force: true }); const card = JSON.parse(fs.readFileSync(characterMemoryCardPath(dir, 'char-eval'), 'utf8')); assert.ok((card.records || []).some((r) => String(r.source || '').startsWith('bili') && String(r.text || '').includes('评测视频'))); } finally { try { await core?.stop?.(); } catch {} cleanup(dir); } } },
  { id: 'memory_bili_reingest', category: '定时', description: 'sourceSeen 里已有但记录已丢失的 B站记忆可重新导入', why: '避免衰减/压缩后 B站记忆永远进不了卡', check: async () => { const dir = tempDir(); let core; try { ({ core } = await makeMemoryCore(dir)); const cardPath = characterMemoryCardPath(dir, 'char-eval'); const card = JSON.parse(fs.readFileSync(cardPath, 'utf8')); card.meta.sourceSeen = [...(card.meta.sourceSeen || []), 'bili-eval-re']; fs.writeFileSync(cardPath, JSON.stringify(card)); fs.writeFileSync(characterBiliMemoryPath(dir, 'char-eval'), JSON.stringify({ entries: [{ id: 'bili-eval-re', type: 'video', title: '重新导入视频', reason: '安静', bvid: 'BV1eval00002', date: '2026-12-30', at: '2026-12-30T04:00:00.000Z' }] })); core.memory.maintainNow({ force: true }); const next = JSON.parse(fs.readFileSync(cardPath, 'utf8')); assert.ok((next.records || []).some((r) => String(r.source || '').startsWith('bili') && String(r.text || '').includes('重新导入视频'))); } finally { try { await core?.stop?.(); } catch {} cleanup(dir); } } },

  // ========== H. 配置/工具契约 ==========
  { id: 'config_removed_fields', category: '契约', description: '已移除的死配置字段不在 schema 里', why: '防止旧字段死灰复燃', check: () => { assert.equal(findSettingField('advanced.biliBridge.memory'), null); assert.equal(findSettingField('advanced.vectorMemory.maintainIntervalHours'), null); } },
  { id: 'preset_required_tools', category: '契约', description: 'B站预设白名单包含提示词要求的工具', why: '提示词/工具/白名单必须对齐', check: () => { const patch = fs.readFileSync(path.join(root, 'cordis.patch.yml'), 'utf8'); for (const tool of ['bili_read', 'bili_act', 'bili_growth_note', 'mcp__web-search-safe__web_search', 'mcp__web-search-safe__web_fetch']) assert.ok(patch.includes(tool), tool); } },
  { id: 'sing_needs_review_fallback', category: '契约', description: '唱歌提示词允许 NeedsReview 走 B站兜底', why: '网易云结果不唯一时直接走 B站兜底，不拿候选版本让用户选', check: () => { const p = buildSingPromptFull('netease'); assert.ok(p.includes('NeedsReview') && p.includes('B 站备选') && !p.includes('candidates')); } },
  { id: 'vendor_doc', category: '契约', description: 'vendor 清单存在且中文名可对应实际目录', why: '诊断页“查看 vendor 清单”要能打开并看懂', check: () => { const p = path.join(root, 'docs', 'VENDOR.md'); const s = fs.readFileSync(p, 'utf8'); assert.ok(s.includes('桌宠插件') && s.includes('vendor/dshpet-dshwe') && s.includes('B站工具') && s.includes('SnowLuma SDK')); } },
  { id: 'background_timeout_status', category: '定时', description: '后台任务状态暴露 timeoutMs/skipped/timedOut', why: '重任务超时/并发保护要可观测', check: () => { const s = createBackgroundScheduler({ core: { config: {} }, log: () => {}, owner: 'eval' }); s.every('eval:timeout', 1000, () => {}, { timeoutMs: 5000 }); const st = s.status()[0]; assert.equal(st.timeoutMs, 5000); assert.equal(st.skipped, 0); assert.equal(st.timedOut, 0); s.stop(); } },
];
