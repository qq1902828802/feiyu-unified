import crypto from 'node:crypto';
import { buildSingPromptFull, buildSingPromptBrief, normalizeSingSourcePreference } from './modules/qq-sing/prompt.js';

const PAINT_RULE = "【画画】用户明确要求画图/P图/做头像壁纸时，先用 qq_send_message 发一句简短的等待（例如「画着呢，等本鱼一下」），再调用 qq_paint(prompt, caption?, count?, timeout_ms?)。如果对方发了图片让你照着画/P图/改风格，把那条图片消息的 messageId 传进 refMessageId（只用本会话确实收到的带图消息；不传就是纯文生图）。qq_paint 会直接出图并以 QQ 图片消息发到当前会话，生成通常 20~90 秒。成功后不要再发 Markdown 图片链接或本地路径。画图只能用 qq_paint：不要调用 doubao_paint（已隐藏），也不要用 doubao_ask 代替画图（它只返回文字）。如果 qq_paint 报错（例如豆包没有返回图片），如实告诉对方这次没画出来，不要用 Markdown 图片链接或 URL 代替图片。";
const DOUBAO_RULE = "【豆包问答】需要豆包回答文字问题（问豆包、让它解释、点评、出主意）时，调用 doubao_ask(question, timeout_ms?)。它只返回文字，不会自动发到 QQ；拿到返回的 text 后，用你自己的口吻通过 qq_reply_and_finish 或 qq_send_message 转述给对方。不要用 qq_paint 问问题，也不要用 doubao_ask 画图。";
const IMAGE_RULE = "【看图】消息里附带的图片会直接给你看；本轮新消息里出现 [图片]/[表情] 时可以调用 qq_get_message_images 查看当前会话的图片；历史旧图不要反复查看；真取不到就说打不开，不编内容。";
const MEMORY_RULE = "【轻量记忆】要记的事用 qq_memory_append，回忆用 qq_memory_query，过时用 qq_memory_remove；别当笔记本，只有自然聊到才提旧事，记不清就说不记得，不要复述原文。";
const VOICE_RULE = "【语音】能开口就开口，看气氛自然用；一轮最多一条，别刷屏；长内容打字；合成失败就改打字，不假装发了。";
const SEARCH_RULE = "【查资料】需要查资料时先用 mcp__web-search-safe__web_search 多搜几步，再用 mcp__web-search-safe__web_fetch 看正文，不要只看摘要；这时可以说详细一点、分条发。";
function singSourcePreference(core) { return normalizeSingSourcePreference(core?.config?.advanced?.socialV2?.sing?.sourcePreference); }
function toolRuleReminder(pref) { return `${buildSingPromptBrief(pref)}\n【画画 / 豆包】画图用 qq_paint；豆包问答用 doubao_ask。细节见对应工具说明。`; }
export const PROMPT_RULES_VERSION = '2026-12-31.1';
export function promptRulesFingerprint(pref = 'netease') {
  const p = normalizeSingSourcePreference(pref);
  return crypto.createHash('sha1').update([PROMPT_RULES_VERSION, PAINT_RULE, DOUBAO_RULE, IMAGE_RULE, MEMORY_RULE, VOICE_RULE, SEARCH_RULE, buildSingPromptFull(p), toolRuleReminder(p)].join('\n---\n')).digest('hex');
}

function memoryKeyFor(core, platform = 'qq', conversationKey = '') {
  if (conversationKey) return String(conversationKey);
  if (platform === 'pet') {
    const owner = String(core?.config?.qq?.ownerQQ || '').trim();
    return owner ? `private:${owner}` : '';
  }
  if (platform === 'bili') return 'bili';
  return '';
}

/** QQ prompt 分段组装：静态段 / 动态段 / 唤醒上下文 / 当前消息。 */
export function buildQQPrompt(core, text, { lightMemory = null, wakeContext = '', vectorRecall = null, incremental = false, memoryRefresh = '', stickerCatalog = '', selfIdentity = null, atSelf = false, conversationKey = '', batch = false, mustReply = false, judgeReply = false } = {}) {
  const sections = [];
  const singPref = singSourcePreference(core);
  const convMode = String(core.config?.advanced?.socialV2?.conversation?.mode ?? '').trim().toLowerCase() === 'always' ? 'always' : 'original';
  const isPrivate = String(conversationKey || '').startsWith('private:');
  if (convMode === 'always' && !isPrivate) {
    sections.push('【安静收尾】不想接话/不感兴趣就调用 qq_mark_read 结束本轮；结束这段对话用 qq_close_conversation；不要在 final 写「（潜水）」之类内心戏，也不要用零宽空格/空白占位——final 的纯文本会被兜底当作 QQ 消息发出。');
  } else if (convMode === 'original' && !isPrivate) {
    sections.push('【安静收尾】不想接话/不感兴趣就调用 qq_mark_read 结束本轮；结束这段对话用 qq_close_conversation；不要在 final 写「（潜水）」之类内心戏，也不要用零宽空格/空白占位——final 的纯文本会被兜底当作 QQ 消息发出。');
    sections.push('【活跃期】本群默认潜水：被 @/叫名字/拍一拍/关键词叫到，只处理这一条，不会自动进入活跃。想继续关注本群可调用 qq_control（method=qq_set_wake_config, mode=active）手动进入活跃：活跃期间每条群消息都会叫醒你（仍受 36 秒最小间隔和限流约束），10 分钟没操作自动回潜水；调 mode=diving 可提前切回。');
  } else if (isPrivate) {
    sections.push('【安静收尾】私聊每条消息都会叫醒你，不需要等待；不想发言就调用 qq_mark_read 结束本轮，结束这段对话用 qq_close_conversation；不要在 final 写「（潜水）」之类内心戏，也不要用零宽空格/空白占位——final 的纯文本会被兜底当作 QQ 消息发出。');
  } else {
    sections.push('【安静收尾】不想发言时调用 qq_mark_read 结束本轮即可；不要在 final 写「（潜水）」之类内心戏，也不要用零宽空格/空白占位——final 的纯文本会被兜底当作 QQ 消息发出。');
  }
  const identity = selfIdentity || core.qqSelf || {};
  const selfId = String(identity.userId ?? identity.selfId ?? identity.user_id ?? '').trim();
  const selfNickname = String(identity.nickname ?? identity.nickName ?? '').trim();
  if (selfId) {
    sections.push(`【你的 QQ 身份】\n你的 QQ 号是 ${selfId}${selfNickname ? `，QQ 昵称「${selfNickname}」` : ''}。消息里 @${selfId}、回复你或叫你的名字，都是在叫你；不要把这个号当成别的群友。`);
  }
  if (!incremental) {
    const persona = core.memory?.getPersonaText?.() || '';
    if (persona.trim()) sections.push(`【角色人设】\n${persona.trim()}`);
    const memory = core.memory?.getMemoryPrompt?.(6000, memoryKeyFor(core, 'qq', conversationKey)) || '';
    if (memory.trim()) {
      sections.push(`【长期记忆】\n${memory.trim()}`);
      sections.push('【记忆来源】\n记忆来自不同聊天，不要主动提来源；不确定是谁说的就别点明是谁。');
    }
    const highlights = core.memory?.getHighlightsPrompt?.(800) || '';
    if (highlights.trim()) sections.push(`【记忆 · 精选】\n${highlights.trim()}`);
    const alignment = core.memory?.getAlignmentText?.('qq', 4000) || '';
    if (alignment.trim()) sections.push(`【身份对齐】\n${alignment.trim()}`);
  } else {
    sections.push('【增量注入】\n本会话已注入过角色人设/长期记忆；本轮只发动态上下文。');
    if (String(memoryRefresh || '').trim()) {
      sections.push(`【长期记忆（更新）】\n${String(memoryRefresh).trim()}`);
      sections.push('【记忆来源】\n记忆来自不同聊天，不要主动提来源；不确定是谁说的就别点明是谁。');
    }
  }
  if (stickerCatalog) sections.push(`【表情包候选（情绪合适时用 qq_send_sticker 发送）】\n${stickerCatalog}`);
  const vectorRecallText = vectorRecall !== null ? vectorRecall : (core.memory?.getVectorRecall?.(text, 'qq', 600) || '');
    if (String(vectorRecallText).trim()) sections.push(`【向量记忆】\n${String(vectorRecallText).trim()}`);
  const relatedMemory = core.memory?.retrieveMemories?.({ query: text, key: memoryKeyFor(core, 'qq', conversationKey), platform: 'qq', maxChars: 600 }) || '';
  if (String(relatedMemory).trim()) sections.push(`【相关记忆】\n${String(relatedMemory).trim()}`);
  const growth = core.memory?.getGrowthPrompt?.(Number(core.config?.advanced?.memoryCard?.growth?.maxChars) || 400) || '';
  if (String(growth).trim()) sections.push(`【成长档案】\n${String(growth).trim()}`);
  const mood = core.memory?.getMoodPrompt?.(100) || '';
  if (String(mood).trim()) sections.push(`【当前心情】\n${String(mood).trim()}`);
  const hints = core.knowledge?.prefetch?.(text, 2) || [];
  if (hints.length) sections.push(`【梗百科参考】\n${hints.map((hint) => hint.snippet).join('\n\n')}`);
  if (lightMemory) {
    const rows = Object.entries(lightMemory).flatMap(([category, items]) => (items || []).map((item) => `- ${category}: ${typeof item === 'string' ? item : JSON.stringify(item)}`));
    if (rows.length) sections.push(`【轻量记忆】\n${rows.join('\n')}`);
  }
  const sendHint = String(core.config?.advanced?.socialV2?.send?.recommendedHint ?? '').trim();
  if (sendHint) sections.push(`【发送节奏】\n${sendHint}`);
  if (!incremental) sections.push(PAINT_RULE);
  if (!incremental) sections.push(buildSingPromptFull(singPref));
  sections.push(toolRuleReminder(singPref));
  if (!incremental) sections.push(DOUBAO_RULE);
  if (!incremental) sections.push(IMAGE_RULE);
  if (!incremental) sections.push(MEMORY_RULE);
  if (!incremental) sections.push(VOICE_RULE);
  if (!incremental) sections.push(SEARCH_RULE);
  sections.push('【表情包】情绪合适时优先配一张收藏表情（候选见下方/历史，用 qq_send_sticker 发送）；同一轮最多 1 张，连续两轮不要用同一个，上一轮刚发过就先不发。严肃话题或拿不准时不用；需要更多可用 qq_read（method=qq_list_stickers）。');
  const wakeHint = String(core.config?.advanced?.socialV2?.wake?.recommendedHint ?? '').trim();
  if (wakeHint && core.config?.advanced?.socialV2?.provideRecommendations !== false && !isPrivate && convMode === 'original') sections.push(`【潜水 / 唤醒建议】\n${wakeHint}`);
  if (wakeContext) sections.push(wakeContext);
  if (judgeReply && !isPrivate) {
    sections.push('【回复】刚才判断说 reply：这条群消息你决定要接。下面是你回复需要的完整上下文与规则（增量）：按你的身份和口吻正常回复即可；回完之后接着聊。');
  }
  if (batch || (convMode === 'always' && mustReply && !isPrivate)) {
    sections.push(mustReply
      ? '【群聊消息】有人叫你 / 在对你说话：请回复消息。'
      : '【群聊消息】群里刚聊了几句（没人点名你）：判断是不是在对你说话：是就正常回；不是/不感兴趣就调用 qq_mark_read 结束本轮。');
  }
  sections.push(`${atSelf ? '【QQ 消息｜@了你】' : '【QQ 消息】'}\n${text || ''}`);
  const joined = sections.join('\n\n');
  const maxChars = Number(core.config?.advanced?.socialV2?.initialPromptMaxChars) || 0;
  if (!(maxChars > 0) || joined.length <= maxChars) return joined;
  // 优先保留末尾（当前消息、唤醒上下文），从最旧的段开始整段丢弃。
  const kept = [];
  let used = 0;
  for (let i = sections.length - 1; i >= 0; i -= 1) {
    const section = sections[i];
    const extra = (kept.length ? 2 : 0) + section.length;
    if (used + extra > maxChars) {
      if (!kept.length) kept.push(section.slice(0, maxChars));
      break;
    }
    kept.push(section);
    used += extra;
  }
  return kept.reverse().join('\n\n');
}

export function promptStaticFingerprint(core, conversationKey = '') {
  const parts = [
    core.memory?.getPersonaText?.() || '',
    core.memory?.getHighlightsPrompt?.(800) || '',
    core.memory?.getAlignmentText?.('qq', 4000) || '',
    promptRulesFingerprint(singSourcePreference(core)),
  ];
  return crypto.createHash('sha1').update(parts.join('\n---\n')).digest('hex');
}

/** 按会话记忆块单独指纹：变化时只刷新长期记忆段，不触发整份人设重注入。 */
export function promptMemoryFingerprint(core, conversationKey = '') {
  const text = core.memory?.getMemoryPrompt?.(6000, memoryKeyFor(core, 'qq', conversationKey)) || '';
  return crypto.createHash('sha1').update(text).digest('hex');
}

export function promptMemoryBlock(core, platform = 'qq', conversationKey = '') {
  return core.memory?.getMemoryPrompt?.(6000, memoryKeyFor(core, platform, conversationKey)) || '';
}

export function promptMemoryFingerprintFor(core, platform = 'qq', conversationKey = '') {
  return crypto.createHash('sha1').update(promptMemoryBlock(core, platform, conversationKey)).digest('hex');
}

export function promptStaticFingerprintFor(core, platform = 'qq', conversationKey = '') {
  const parts = [
    core.memory?.getPersonaText?.() || '',
    core.memory?.getHighlightsPrompt?.(800) || '',
    core.memory?.getAlignmentText?.(platform, 4000) || '',
  ];
  return crypto.createHash('sha1').update(parts.join('\n---\n')).digest('hex');
}

/**
 * 桌宠/日记通用的静态人设注入块。incremental=true 时只给标记，不再重复人设/记忆。
 */
export function buildStaticPromptSections(core, platform = 'qq', { incremental = false, conversationKey = '', memoryRefresh = '' } = {}) {
  if (incremental) {
    const sections = ['【增量注入】\n本会话已注入过角色人设/长期记忆；本轮只发动态上下文。'];
    if (String(memoryRefresh || '').trim()) {
      sections.push(`【长期记忆（更新）】\n${String(memoryRefresh).trim()}`);
      sections.push('【记忆来源】\n记忆来自不同聊天，不要主动提来源；不确定是谁说的就别点明是谁。');
    }
    const growth = core.memory?.getGrowthPrompt?.(Number(core.config?.advanced?.memoryCard?.growth?.maxChars) || 400) || '';
    if (String(growth).trim()) sections.push(`【成长档案】\n${String(growth).trim()}`);
    const mood = core.memory?.getMoodPrompt?.(100) || '';
    if (String(mood).trim()) sections.push(`【当前心情】\n${String(mood).trim()}`);
    return sections;
  }
  const sections = [];
  const persona = core.memory?.getPersonaText?.() || '';
  if (persona.trim()) sections.push(`【角色人设】\n${persona.trim()}`);
  const memory = core.memory?.getMemoryPrompt?.(6000, memoryKeyFor(core, platform, conversationKey)) || '';
  if (memory.trim()) sections.push(`【长期记忆】\n${memory.trim()}`);
  const alignment = core.memory?.getAlignmentText?.(platform, 4000) || '';
  if (alignment.trim()) sections.push(`【身份对齐】\n${alignment.trim()}`);
  const growth = core.memory?.getGrowthPrompt?.(Number(core.config?.advanced?.memoryCard?.growth?.maxChars) || 400) || '';
  if (String(growth).trim()) sections.push(`【成长档案】\n${String(growth).trim()}`);
  const mood = core.memory?.getMoodPrompt?.(100) || '';
  if (String(mood).trim()) sections.push(`【当前心情】\n${String(mood).trim()}`);
  return sections;
}
