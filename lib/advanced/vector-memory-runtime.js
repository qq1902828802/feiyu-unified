import fs from 'node:fs';
import path from 'node:path';
import {
  appendVectorRecords,
  effectiveVectorMemoryConfig,
  embedTexts,
  loadVectorRecords,
  mergeVectorRecords,
  missingForIndex,
  normalizeVectorMemoryConfig,
  rankVectorMemories,
  readVectorIndex,
  readVectorIndexMeta,
  recordTextHash,
  recordsFromInboxLines,
  recordsFromBiliEntries,
  renderVectorRecallBlock,
  resolveEmbeddingService,
  resolveVectorMemoryPaths,
  vectorRecordVisible,
  vectorIndexPaths,
  writeVectorIndex,
} from './vector-memory.js';

function pathsFor(activeDir) {
  return resolveVectorMemoryPaths(path.join(activeDir, 'memory'));
}

function inboxLines(core) {
  const rows = core.state.db.prepare('SELECT key, payload, created_at FROM messages ORDER BY id DESC LIMIT 1000').all().reverse();
  return rows.map((row) => {
    let p = {};
    try { p = JSON.parse(row.payload || '{}'); } catch {}
    const isDoubao = String(row.key || '') === 'doubao:chat';
    const uid = String(p?.raw?.user_id ?? '');
    return JSON.stringify({
      text: p.text || '',
      senderId: isDoubao ? String(p.senderId || (p.isSelf ? 'doubao-self' : 'doubao')) : uid,
      sender: p.senderName || (isDoubao ? (p.isSelf ? '白米' : '豆包') : uid),
      isOwner: isDoubao ? false : Boolean(core.config.qq?.ownerQQ && uid === String(core.config.qq.ownerQQ)),
      isSelf: isDoubao ? p.isSelf === true : false,
      private: isDoubao ? true : String(row.key || '').startsWith('private:'),
      kind: isDoubao ? 'doubao' : String(row.key || '').split(':')[0],
      direct: isDoubao ? true : Boolean(p.atSelf || p.replyToSelf),
      conversationKey: row.key,
      at: p.receivedAt || row.created_at,
      platform: isDoubao ? 'doubao' : 'qq',
    });
  }).filter(Boolean);
}

function biliEntries(activeDir) {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(activeDir, 'bili', 'bili-memory.json'), 'utf8'));
    return Array.isArray(raw?.entries) ? raw.entries : [];
  } catch { return []; }
}

function rebuildEntries(index, dimension) {
  const entries = [];
  const vectors = [];
  if (!index) return { entries, vectors };
  for (const entry of index.manifest.entries) {
    const offset = Number(entry.offset);
    entries.push(entry);
    vectors.push(Array.from(index.vectors.subarray(offset * dimension, (offset + 1) * dimension)));
  }
  return { entries, vectors };
}

export function vectorMemoryStatus(core, activeDir, config = core.config.advanced?.vectorMemory ?? {}) {
  const cfg = normalizeVectorMemoryConfig(config);
  const paths = pathsFor(activeDir);
  const effective = effectiveVectorMemoryConfig(cfg);
  const records = loadVectorRecords(paths, { maxRecords: cfg.maxRecords });
  const index = readVectorIndexMeta(paths, effective.modelSpace);
  const indexPaths = vectorIndexPaths(paths, effective.modelSpace);
  const indexed = index ? index.manifest.count : 0;
  let service = { ok: false, source: '', error: '' };
  try {
    const resolved = resolveEmbeddingService(effective);
    service = { ok: true, source: resolved.source, error: '' };
  } catch (error) {
    service = { ok: false, source: '', error: error?.code ?? 'vector.service-missing' };
  }
  const pending = records.filter((record) => {
    if (!index) return true;
    const entry = index.manifest.entries.find((item) => item.id === record.id);
    return !entry || entry.textHash !== recordTextHash(record.text);
  }).length;
  const recordIds = new Set(records.map((record) => record.id));
  const stale = index ? index.manifest.entries.filter((entry) => !recordIds.has(entry.id)).length : 0;
  return {
    ok: true,
    enabled: cfg.enabled !== false,
    provider: effective.provider,
    records: records.length,
    indexed,
    pending,
    stale,
    missing: pending,
    consistent: pending === 0 && stale === 0,
    model: effective.model,
    modelSpace: effective.modelSpace,
    dimension: index ? index.manifest.dimension : 0,
    updatedAt: index ? index.manifest.updatedAt : '',
    service,
    paths: { dir: paths.dir, records: paths.records, indexJson: indexPaths.json, indexBin: indexPaths.bin },
  };
}

export async function maintainVectorMemory(core, activeDir, { now = Date.now(), forceRebuild = false } = {}) {
  const cfg = normalizeVectorMemoryConfig(core.config.advanced?.vectorMemory ?? {});
  if (cfg.enabled === false) return { ok: true, disabled: true, changed: false, status: vectorMemoryStatus(core, activeDir, cfg) };
  const effective = effectiveVectorMemoryConfig(cfg);
  const paths = pathsFor(activeDir);
  const existing = loadVectorRecords(paths, { maxRecords: cfg.maxRecords });
  const incoming = [
    ...recordsFromInboxLines(inboxLines(core), { now }),
    ...recordsFromBiliEntries(biliEntries(activeDir), { now }),
  ];
  const merged = mergeVectorRecords(existing, incoming);
  if (merged.added.length) appendVectorRecords(paths, merged.added);
  const records = merged.records;
  const index = readVectorIndex(paths, effective.modelSpace);
  let baseEntries = [];
  let baseVectors = [];
  let missing = records;
  if (index && !forceRebuild) {
    const recordIds = new Set(records.map((record) => record.id));
    const stale = index.manifest.entries.some((entry) => !recordIds.has(entry.id));
    if (stale) {
      missing = records;
    } else {
      const rebuilt = rebuildEntries(index, index.manifest.dimension);
      baseEntries = rebuilt.entries;
      baseVectors = rebuilt.vectors;
      missing = missingForIndex(records, index.manifest);
      const changed = missing.some((record) => baseEntries.some((entry) => entry.id === record.id));
      if (changed) { baseEntries = []; baseVectors = []; missing = records; }
    }
  }
  if (!missing.length) return { ok: true, changed: merged.added.length > 0, added: merged.added.length, embedded: 0, status: vectorMemoryStatus(core, activeDir, cfg) };
  try {
    resolveEmbeddingService(effective);
    const limit = Math.min(cfg.maxEmbedPerTick, missing.length);
    const batch = missing.slice(0, limit);
    const entries = [];
    const vectors = [];
    let dimension = index?.manifest?.dimension || 0;
    for (let offset = 0; offset < batch.length; offset += cfg.batchSize) {
      const slice = batch.slice(offset, offset + cfg.batchSize);
      const result = await embedTexts({ config: effective, texts: slice.map((record) => record.text) });
      if (!dimension) dimension = result.dimension;
      if (dimension !== result.dimension) throw new Error(`Embedding 维度不一致：索引 ${dimension}，服务 ${result.dimension}`);
      for (let i = 0; i < slice.length; i += 1) {
        const record = slice[i];
        entries.push({
          id: record.id, textHash: record.textHash || '', text: record.text, title: record.title,
          platform: record.platform, scope: record.scope, source: record.source, speaker: record.speaker,
          importance: record.importance, sensitive: record.sensitive === true, createdAt: record.createdAt,
          groupId: String(record.groupId ?? ''), conversationKey: String(record.conversationKey ?? ''),
          senderId: String(record.senderId ?? ''), isOwner: record.isOwner === true, private: record.private === true,
        });
        vectors.push(result.vectors[i]);
      }
    }
    if (!dimension) throw new Error('Embedding 没有返回维度');
    const saved = writeVectorIndex(paths, { model: effective.model, modelSpace: effective.modelSpace, dimension, entries: [...baseEntries, ...entries], vectors: [...baseVectors, ...vectors], now });
    if (!saved.ok) throw new Error(saved.error);
    return { ok: true, changed: merged.added.length > 0 || entries.length > 0, added: merged.added.length, embedded: entries.length, status: vectorMemoryStatus(core, activeDir, cfg) };
  } catch (error) {
    return { ok: false, code: error?.code ?? 'vector.maintain-failed', error: String(error?.message ?? error), hint: error?.hint ?? '', added: merged.added.length, embedded: 0, status: vectorMemoryStatus(core, activeDir, cfg) };
  }
}

export async function vectorRecall(core, activeDir, query, platform = 'qq', maxChars = 600, conversationKey = '') {
  const cfg = normalizeVectorMemoryConfig(core.config.advanced?.vectorMemory ?? {});
  if (cfg.enabled === false || !String(query ?? '').trim()) return '';
  const effective = effectiveVectorMemoryConfig(cfg);
  const paths = pathsFor(activeDir);
  const index = readVectorIndex(paths, effective.modelSpace);
  if (!index) return null;
  try {
    const result = await embedTexts({ config: effective, texts: [String(query)] });
    const topK = Math.max(1, Number(cfg.topK) || 4);
    const ownerQQ = String(core.config?.qq?.ownerQQ || '').trim();
    const ownerPrivateReadsDoubao = core.config?.advanced?.memoryCard?.sharing?.ownerPrivateReadsDoubao !== false;
    const entryFilter = (entry) => vectorRecordVisible(entry, {
      platform, conversationKey, ownerPrivateKey: ownerQQ ? `private:${ownerQQ}` : '', ownerPrivateReadsDoubao,
    });
    const hits = rankVectorMemories({ query: String(query), queryVector: result.vectors[0], index, config: { ...cfg, topK: Math.max(topK, 12) }, platform, now: Date.now(), entryFilter });
    const affinity = (hit) => hit.platform === platform ? 1 : (hit.scope === 'shared' ? 0.85 : 0.55);
    const weighted = hits.map((hit) => ({ ...hit, weightedScore: (Number(hit.score) || 0) * affinity(hit) })).sort((a, b) => b.weightedScore - a.weightedScore);
    const same = weighted.filter((hit) => hit.platform === platform || hit.scope === 'shared');
    const cross = weighted.filter((hit) => hit.platform !== platform && hit.scope !== 'shared');
    const maxCross = Math.max(1, Math.floor(topK * 0.3));
    const picked = same.length >= topK ? same.slice(0, topK) : [...same, ...cross.slice(0, Math.min(maxCross, topK - same.length))].sort((a, b) => b.weightedScore - a.weightedScore);
    return renderVectorRecallBlock(picked.slice(0, topK), { maxChars });
  } catch { return null; }
}
