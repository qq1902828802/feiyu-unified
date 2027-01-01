import { normalizeMemoryCardConfig, detectEmotionScore, PROMISE_RE, CONFLICT_RE, SELF_RE, clamp, asArray, SOURCE_PLATFORM, redactForMemory, timeOf, hash, short, iso, SENSITIVE_TOPIC_RE, tierForImportance, DAY_MS, dateOnly } from './memory-card.js';

export function textTokens(text, limit = 24) {
  const tokens = [];
  for (const segment of String(text ?? '').split(/[^\u4e00-\u9fa5A-Za-z0-9]+/)) {
    if (!segment) continue;
    if (/[\u4e00-\u9fa5]/.test(segment)) {
      for (let i = 0; i + 2 <= segment.length && tokens.length < limit; i += 1) {
        const token = segment.slice(i, i + 2);
        if (/^(一个|这个|那个|就是|什么|怎么|可以|不是|没有|还是|已经|我们|你们|他们|自己|现在|今天|明天|昨天|然后|因为|所以)$/.test(token)) continue;
        tokens.push(token);
      }
    } else if (segment.length >= 3 && tokens.length < limit) {
      tokens.push(segment);
    }
  }
  return [...new Set(tokens)].slice(0, limit);
}

/** 重要度评分 + 归类。这是「特殊判断规则」的唯一实现，控制台/测试都读它。 */
export function scoreMemory(input = {}, config = {}) {
  const cfg = normalizeMemoryCardConfig(config);
  const text = String(input.text ?? '');
  const source = String(input.source ?? 'system');
  const isOwner = input.isOwner === true;
  const isPrivate = input.isPrivate === true;
  const direct = input.direct === true;
  const isFirst = input.isFirst === true;
  const emotional = detectEmotionScore(text);
  const reasons = [];
  let importance = 8;

  if (isOwner) {
    importance += isPrivate ? 42 : 32;
    reasons.push(isPrivate ? '主人私聊' : '主人在群里说话');
  }
  if (direct) {
    importance += 8;
    reasons.push('直接对你说的');
  }
  if (emotional > 0) {
    importance += emotional;
    reasons.push(`情绪浓度 ${emotional}`);
  }
  if (isFirst) {
    importance += 30;
    reasons.push('第一次 / 最早');
  }
  if (PROMISE_RE.test(text)) {
    importance += 16;
    reasons.push('约定 / 承诺');
  }
  if (CONFLICT_RE.test(text)) {
    importance += 14;
    reasons.push('矛盾 / 道歉 / 和好');
  }
  if (SELF_RE.test(text)) {
    importance += 5;
    reasons.push('关于自己');
  }
  if (source.startsWith('bili')) {
    const scoreBonus = clamp(Number(input.score) || 0, 0, 18);
    if (scoreBonus) { importance += scoreBonus; reasons.push(`B站打分 ${scoreBonus}`); }
    if (input.favorite === true) { importance += 8; reasons.push('收藏了'); }
    if (input.anecdote) { importance += 4; reasons.push('日记里写过'); }
  }
  if (text.length < 6) {
    importance -= 12;
    reasons.push('太短 / 信息量低');
  }
  if (Number.isFinite(Number(input.manualImportance))) {
    importance = Number(input.manualImportance);
    reasons.push('手动设定');
  }

  let kind = 'event';
  if (isFirst) kind = 'first';
  else if (isOwner) kind = 'owner';
  else if (emotional >= 14) kind = 'emotion';
  else if (CONFLICT_RE.test(text)) kind = 'conflict';
  else if (PROMISE_RE.test(text)) kind = 'promise';

  let pinned = input.pinned === true || (isFirst && (isOwner || importance >= 60));
  if (isFirst && isOwner) {
    importance = 100;
    pinned = true;
  }
  importance = Math.round(clamp(importance, 1, 100));
  if (pinned) kind = isFirst ? 'first' : kind;

  const tags = new Set(asArray(input.tags).map(String));
  if (isOwner) tags.add('owner');
  if (emotional >= 8) tags.add('emotion');
  if (isFirst) tags.add('first');
  if (source.startsWith('bili')) tags.add('bili');
  if (source.startsWith('qq')) tags.add('qq');

  return {
    importance,
    reasons,
    emotional,
    kind,
    pinned,
    tags: [...tags].slice(0, 12),
    scope: input.scope ?? (source.startsWith('qq') ? 'qq' : (source.startsWith('bili') ? 'bili' : 'shared')),
    platform: input.platform ?? SOURCE_PLATFORM[source] ?? 'shared',
  };
}

export function makeRecord(input, config, now) {
  const cfg = normalizeMemoryCardConfig(config);
  const cleanText = redactForMemory(input.text, { scope: input.scope ?? 'qq', maxChars: 600 });
  const cleanTitle = redactForMemory(input.title ?? '', { scope: input.scope ?? 'qq', maxChars: 100 });
  if (!cleanText && !cleanTitle) return null;
  const scored = scoreMemory({ ...input, text: cleanText }, cfg);
  const createdAt = timeOf(input.createdAt, now);
  const id = `mem_${hash(`${input.source}|${input.sourceId ?? ''}|${createdAt}|${cleanTitle}|${cleanText}`, 14)}`;
  const specialKind = ['reflection', 'lesson'].includes(String(input.kind ?? '')) ? String(input.kind) : '';
  return {
    id,
    source: String(input.source ?? 'system'),
    sourceId: String(input.sourceId ?? ''),
    platform: scored.platform,
    scope: scored.scope,
    kind: specialKind || scored.kind,
    title: short(cleanTitle || cleanText, 80),
    text: cleanText,
    detail: redactForMemory(input.detail ?? '', { scope: input.scope ?? 'qq', maxChars: 500 }),
    tags: scored.tags,
    importance: scored.importance,
    importanceReasons: scored.reasons,
    emotional: scored.emotional,
    pinned: scored.pinned,
    anchor: scored.pinned,
    clarity: scored.pinned ? 'vivid' : (scored.importance >= 65 ? 'vivid' : 'clear'),
    createdAt: iso(createdAt),
    lastSeenAt: iso(timeOf(input.lastSeenAt, createdAt)),
    decaySteps: 0,
    recallCount: 0,
    speaker: short(input.speaker ?? '', 40),
    groupId: String(input.groupId ?? ''),
    groupName: short(input.groupName ?? '', 80),
    private: input.private === true,
    manual: input.manual === true,
    sensitive: input.sensitive === true || SENSITIVE_TOPIC_RE.test(`${cleanTitle} ${cleanText}`),
    // 全量卡归档标记：有值 = 已追加进 memory-card-full.jsonl，维护器不再重复归档。
    fullArchivedAt: String(input.fullArchivedAt ?? ''),
    botReply: String(input.botReply ?? '').slice(0, 600),
    isSelf: input.isSelf === true,
    conversationKey: String(input.conversationKey ?? ''),
    ...(specialKind ? {
      confidence: input.confidence === undefined ? undefined : Math.max(0, Math.min(1, Number(input.confidence) || 0)),
      evidence: Array.isArray(input.evidence) ? input.evidence.map(String).slice(0, 10) : [],
      scene: String(input.scene ?? ''),
      evidenceCount: Number(input.evidenceCount) || 1,
    } : {}),
    initialTier: '',
    initialProbability: 0,
    isInitial: false,
    firstMet: false,
    mergedFrom: [],
    tier: scored.pinned ? 'high' : tierForImportance(scored.importance, cfg),
    modelWeight: 0,
    weightHistory: [],
    links: [],
    supersededBy: '',
  };
}

export function findDuplicate(card, record) {
  if (record.sourceId) {
    const same = card.records.find((item) => item.sourceId && item.sourceId === record.sourceId);
    if (same) return same;
  }
  const windowMs = 2 * DAY_MS;
  const created = timeOf(record.createdAt, Date.now());
  const conversationKey = String(record.conversationKey ?? '');
  return card.records.find((item) => item.source === record.source
    && item.speaker === record.speaker
    && item.text === record.text
    && String(item.conversationKey ?? '') === conversationKey
    && Math.abs(timeOf(item.createdAt, created) - created) <= windowMs) ?? null;
}

/** 加入一条记录；重复的只刷新 lastSeenAt，不重复占容量。 */
export function addMemoryRecord(card, input, config = {}, now = Date.now()) {
  const cfg = normalizeMemoryCardConfig(config);
  const record = makeRecord(input, cfg, now);
  if (!record) return { added: false, record: null };
  const duplicate = findDuplicate(card, record);
  if (duplicate) {
    duplicate.lastSeenAt = iso(now);
    duplicate.recallCount = Math.min(999, (Number(duplicate.recallCount) || 0) + 1);
    card.updatedAt = iso(now);
    return { added: false, record: duplicate };
  }
  card.records.push(record);
  card.stats.ingested = (Number(card.stats.ingested) || 0) + 1;
  card.updatedAt = iso(now);
  // 条数上限：先丢最不重要、最老的（pinned / 主人重要记忆不动）。
  if (card.records.length > cfg.maxRecords) {
    const removable = card.records
      .filter((item) => !item.pinned && !item.isInitial && !(item.tags.includes('owner') && item.importance >= cfg.minOwnerImportance))
      .sort((a, b) => (a.importance - b.importance) || (timeOf(a.createdAt, 0) - timeOf(b.createdAt, 0)));
    while (card.records.length > cfg.maxRecords && removable.length) {
      const victim = removable.shift();
      card.records = card.records.filter((item) => item.id !== victim.id);
      card.stats.forgotten = (Number(card.stats.forgotten) || 0) + 1;
    }
  }
  return { added: true, record };
}

/** 被提到 = 复习：刷新相关记忆的 lastSeenAt / recallCount。 */
export function touchMemories(card, text, now = Date.now()) {
  const haystack = String(text ?? '');
  if (haystack.length < 4) return 0;
  const uniqueTokens = textTokens(haystack, 24);
  if (!uniqueTokens.length) return 0;
  let touched = 0;
  for (const record of card.records) {
    if (touched >= 5) break;
    const body = `${record.title} ${record.text}`;
    const hits = uniqueTokens.filter((token) => body.includes(token)).length;
    if (!hits) continue;
    record.lastSeenAt = iso(now);
    record.recallCount = Math.min(999, (Number(record.recallCount) || 0) + 1);
    touched += 1;
  }
  return touched;
}

/** 一批 QQ inbox 行 → 记忆记录。第一句主人消息会被钉成永久锚点。 */
export function ingestInboxLines(card, lines, config = {}, now = Date.now()) {
  const cfg = normalizeMemoryCardConfig(config);
  let added = 0;
  let addedPet = 0;
  let touched = 0;
  const seen = new Set(card.meta.inboxSeen);
  for (const line of lines) {
    const raw = String(line ?? '').trim();
    if (!raw) continue;
    let item;
    try { item = JSON.parse(raw); } catch { continue; }
    if (!item || typeof item !== 'object') continue;
    const text = String(item.text ?? '').trim();
    if (!text || text.startsWith('/') || /^\[(图片|表情|转发消息|拍一拍)\]/.test(text)) continue;
    const at = timeOf(item.at, now);
    const messageSourceId = item.messageId !== undefined && item.messageId !== null && String(item.messageId).trim() !== ''
      ? `qqmsg:${String(item.messageId).trim()}` : '';
    const inboxKey = hash(`${dateOnly(at)}|${item.senderId ?? ''}|${text}`, 20);
    if (seen.has(inboxKey)) continue;
    seen.add(inboxKey);

    const isOwner = item.isOwner === true;
    const isPrivate = item.private === true || item.kind === 'private';
    const direct = item.direct === true || item.quoteSelf === true || isOwner;
    const conversationKey = String(item.conversationKey ?? '');

    // ── 豆包闲聊（2027-01-01）：当成“特殊 QQ 私聊”，source=doubao、platform/scope=qq、private=true ──
    if (String(item.platform ?? '').toLowerCase() === 'doubao' || conversationKey === 'doubao:chat') {
      const isSelf = item.isSelf === true;
      const speaker = isSelf ? '白米' : '豆包';
      const result = addMemoryRecord(card, {
        source: 'doubao',
        sourceId: messageSourceId,
        platform: 'qq',
        scope: 'qq',
        text,
        title: `[豆包] 和豆包聊天 · ${speaker}：${short(text, 22)}`,
        isSelf,
        isPrivate: true,
        private: true,
        direct: true,
        createdAt: at,
        lastSeenAt: at,
        speaker,
        conversationKey: 'doubao:chat',
        tags: ['doubao', 'chat', 'qq'],
        manualImportance: 50,
      }, cfg, now);
      if (result.added) {
        added += 1;
        touched += touchMemories(card, text, at);
      }
      continue;
    }

    // ── 桌宠对话（2026-10-25）─────────────────────────────────────────────
    // 和 QQ / B站 共用同一张卡、同一条遗忘曲线；来源/平台/scope 独立：
    //   · scope='pet'：默认不进 B站 注入块（桌宠是私下的），但 QQ / 桌宠 都读得到；
    //   · 主人的话 → pet-owner；她紧接着的回复并进 botReply，形成一问一答；
    //   · 没有对应主人的主动搭话 → pet-self（重要度低一点，避免挤掉 QQ 的私聊）。
    if (String(item.platform ?? '').toLowerCase() === 'pet') {
      if (item.isSelf === true) {
        const cutoff = 30 * 60 * 1000;
        const recent = card.records
          .filter((record) => record.source === 'pet-owner'
            && !record.botReply
            && Math.abs(at - timeOf(record.createdAt, 0)) <= cutoff)
          .sort((a, b) => timeOf(b.createdAt, 0) - timeOf(a.createdAt, 0))[0];
        if (recent) {
          recent.botReply = text.slice(0, 600);
          recent.lastSeenAt = iso(at);
          recent.recallCount = Math.min(999, (Number(recent.recallCount) || 0) + 1);
          touched += 1;
          continue;
        }
        const speaker = short(item.sender ?? '角色', 24) || '角色';
        const result = addMemoryRecord(card, {
          source: 'pet-self',
          sourceId: '',
          platform: 'pet',
          scope: 'pet',
          text,
          title: `桌宠 · ${speaker}主动说：${short(text, 22)}`,
          isSelf: true,
          isPrivate: true,
          direct: true,
          createdAt: at,
          lastSeenAt: at,
          speaker,
          private: true,
          conversationKey: 'pet',
          tags: ['pet', 'self'],
          manualImportance: 30,
        }, cfg, now);
        if (result.added) {
          added += 1;
          addedPet += 1;
          touched += touchMemories(card, text, at);
        }
        continue;
      }
      const result = addMemoryRecord(card, {
        source: 'pet-owner',
        sourceId: '',
        platform: 'pet',
        scope: 'pet',
        text,
        title: `桌宠 · 和主人：${short(text, 22)}`,
        isOwner: true,
        isPrivate: true,
        direct: true,
        createdAt: at,
        lastSeenAt: at,
        speaker: '主人',
        private: true,
        conversationKey: 'pet',
        tags: ['pet', 'owner'],
      }, cfg, now);
      if (result.added) {
        added += 1;
        addedPet += 1;
        touched += touchMemories(card, text, at);
      }
      continue;
    }

    // 她自己的发言：优先并进最近一条“还没回话”的主人记录，形成一问一答；
    // 找不到对应主人记录时，单独记一条 self 记忆（群聊里也能看到她说了什么）。
    if (item.isSelf === true) {
      const cutoff = 30 * 60 * 1000;
      const recent = card.records
        .filter((record) => record.source === 'qq-owner'
          && !record.botReply
          && Math.abs(at - timeOf(record.createdAt, 0)) <= cutoff
          && (conversationKey
            ? record.conversationKey === conversationKey
            : record.private === isPrivate))
        .sort((a, b) => timeOf(b.createdAt, 0) - timeOf(a.createdAt, 0))[0];
      if (recent) {
        recent.botReply = text.slice(0, 600);
        recent.lastSeenAt = iso(at);
        recent.recallCount = Math.min(999, (Number(recent.recallCount) || 0) + 1);
        touched += 1;
        continue;
      }
      // 2026-12-08：私聊里她自己的主动发言（碎碎念/主动搭话）不单独成记忆 ——
      // 这些会变成「测试机器人（私聊）：…」污染最近层；合并进 botReply 已足够。
      if (isPrivate) continue;
      const speaker = short(item.sender ?? '角色', 24) || '角色';
      const result = addMemoryRecord(card, {
        source: 'qq-self',
        sourceId: messageSourceId,
        text,
        title: `${speaker}：${short(text, 24)}`,
        isSelf: true,
        isPrivate,
        direct: true,
        createdAt: at,
        lastSeenAt: at,
        speaker,
        groupId: item.groupId ?? '',
        groupName: item.groupName ?? '',
        private: isPrivate,
        conversationKey,
        tags: ['qq', 'self'],
        manualImportance: 35,
      }, cfg, now);
      if (result.added) {
        added += 1;
        touched += touchMemories(card, text, at);
      }
      continue;
    }

    let isFirst = false;
    if (isOwner && !card.meta.firstOwnerRecordId) {
      const existingOwner = card.records
        .filter((record) => record.tags.includes('owner'))
        .sort((a, b) => timeOf(a.createdAt, 0) - timeOf(b.createdAt, 0))[0];
      if (existingOwner) {
        existingOwner.pinned = true;
        existingOwner.anchor = true;
        existingOwner.kind = 'first';
        existingOwner.importance = 100;
        existingOwner.clarity = 'vivid';
        existingOwner.title = '最早和主人说话';
        card.meta.firstOwnerRecordId = existingOwner.id;
      } else {
        isFirst = true;
      }
    }
    const source = isOwner ? 'qq-owner' : (isPrivate ? 'qq-private' : 'qq-group');
    const speaker = isOwner ? '主人' : short(item.sender ?? item.senderName ?? '群友', 24) || '群友';
    const result = addMemoryRecord(card, {
      source,
      sourceId: messageSourceId,
      text,
      title: isFirst ? '最早和主人说话' : (isOwner ? `和主人：${short(text, 24)}` : `${speaker}：${short(text, 24)}`),
      detail: '',
      isOwner,
      isPrivate,
      direct,
      isFirst,
      createdAt: at,
      lastSeenAt: at,
      speaker,
      groupId: item.groupId ?? '',
      private: isPrivate,
      conversationKey,
      tags: isOwner ? ['owner'] : [],
    }, cfg, now);
    if (result.added) {
      added += 1;
      if (isFirst && result.record) {
        result.record.pinned = true;
        result.record.anchor = true;
        result.record.kind = 'first';
        result.record.importance = 100;
        result.record.clarity = 'vivid';
        card.meta.firstOwnerRecordId = result.record.id;
      }
      touched += touchMemories(card, text, at);
    }
  }
  card.meta.inboxSeen = [...seen].slice(-3000);
  if (added) {
    const addedQq = Math.max(0, added - addedPet);
    if (addedQq) card.stats.fromQq = (Number(card.stats.fromQq) || 0) + addedQq;
    if (addedPet) card.stats.fromPet = (Number(card.stats.fromPet) || 0) + addedPet;
    card.stats.lastIngestAt = iso(now);
  }
  return { added, addedPet, touched };
}

/** 一批 B站 bili-memory.json entries → 记忆记录。sourceId 去重，重复刷新不重复写。 */
export function ingestBiliEntries(card, entries, config = {}, now = Date.now()) {
  const cfg = normalizeMemoryCardConfig(config);
  let added = 0;
  const seen = new Set(card.meta.sourceSeen);
  const existingSourceIds = new Set((card.records || []).map((r) => String(r?.sourceId || '')).filter(Boolean));
  const list = asArray(entries);
  for (const entry of list) {
    if (added >= 300) break;
    if (!entry || typeof entry !== 'object') continue;
    const sourceId = String(entry.id ?? '').trim();
    if (!sourceId) continue;
    // sourceSeen 只防“已经在卡里的重复导入”；如果这条记录已经衰减/压缩掉了，允许重新导入。
    if (seen.has(sourceId) && existingSourceIds.has(sourceId)) continue;
    seen.add(sourceId);
    const type = String(entry.type ?? 'video');
    const title = redactForMemory(entry.title ?? entry.text ?? '', { scope: 'bili', maxChars: 100 });
    const reason = redactForMemory(entry.reason ?? entry.quote ?? '', { scope: 'bili', maxChars: 220 });
    const anecdote = redactForMemory(entry.anecdote ?? '', { scope: 'bili', maxChars: 260 });
    const body = type === 'dynamic'
      ? redactForMemory(entry.text ?? entry.title ?? '', { scope: 'bili', maxChars: 400 })
      : (type === 'comment'
        ? `在 B 站评论：${redactForMemory(entry.note ?? entry.text ?? '', { scope: 'bili', maxChars: 300 })}`
        : (reason || anecdote || redactForMemory(entry.text ?? '', { scope: 'bili', maxChars: 300 })));
    if (!title && !body) continue;
    const displayTitle = /^《.*》$/.test(title) ? title : `《${title}》`;
    const text = type === 'video'
      ? `在 B 站看了${short(displayTitle, 60)}${body ? `：${short(body, 260)}` : ''}`
      : body;
    const result = addMemoryRecord(card, {
      source: `bili-${type === 'dynamic' ? 'dynamic' : (type === 'comment' ? 'comment' : 'video')}`,
      sourceId,
      text,
      title: type === 'dynamic' ? `B站动态：${short(body || title, 30)}` : (type === 'video' ? `看过《${short(title, 40)}》` : short(title || body, 40)),
      detail: anecdote && body !== anecdote ? anecdote : '',
      score: entry.score,
      favorite: entry.favorite === true,
      anecdote: Boolean(anecdote),
      createdAt: timeOf(entry.at, timeOf(entry.date, now)),
      lastSeenAt: timeOf(entry.at, timeOf(entry.date, now)),
      tags: ['bili', type],
      scope: 'bili',
      platform: 'bili',
    }, cfg, now);
    if (result.added) added += 1;
    if (result.added) existingSourceIds.add(sourceId);
  }
  card.meta.sourceSeen = [...seen].slice(-5000);
  if (added) {
    card.stats.fromBili = (Number(card.stats.fromBili) || 0) + added;
    card.stats.lastIngestAt = iso(now);
  }
  return { added };
}
