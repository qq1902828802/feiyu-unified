import fs from 'node:fs';
import { normalizeMemoryCardConfig, normalizeRecord, iso, timeOf, asArray, asObject, short, dateOnly, refreshInitialState, MEMORY_CAPACITY_THRESHOLDS, writeTextAtomic, textTokens } from './memory-card.js';

export const FULL_MEMORY_CARD_VERSION = 2;

/**
 * 全量卡存储格式（v2）：
 *   memory-card-full.jsonl       一行一条，只追加；这是唯一真相（10GB 级也不会整份读改写）
 *   memory-card-full-stats.json  计数/字节数索引，避免为了显示容量而扫全文件
 *   memory-card-full.md          可选的 md 导出；档案太大时只写占位，不再复制一份 10GB
 *   memory-card-full.json        旧版单 JSON；首次维护迁移到 JSONL 后改名为 .legacy-*
 */
export function createEmptyFullStats(now = Date.now()) {
  return {
    version: FULL_MEMORY_CARD_VERSION,
    kind: 'full',
    createdAt: iso(now),
    updatedAt: iso(now),
    records: 0,
    chars: 0,
    bytes: 0,
    counts: { owner: 0, bili: 0, qq: 0, other: 0 },
    lastArchiveAt: null,
    lastMigratedAt: null,
  };
}

export function loadFullStats(paths) {
  try {
    const raw = JSON.parse(fs.readFileSync(paths.fullStats, 'utf8'));
    return {
      ...createEmptyFullStats(),
      ...asObject(raw),
      counts: { ...createEmptyFullStats().counts, ...asObject(raw?.counts) },
    };
  } catch {
    return null;
  }
}

function writeFullStats(paths, stats) {
  writeTextAtomic(paths.fullStats, `${JSON.stringify(stats, null, 2)}\n`);
}

function fullSectionOf(record) {
  if (record.platform === 'pet') return 'pet';
  if (asArray(record.tags).includes('owner')) return 'owner';
  if (record.platform === 'bili') return 'bili';
  if (record.platform === 'qq') return 'qq';
  return 'other';
}

function archivedLine(record, now) {
  const rec = normalizeRecord(record);
  if (!rec) return null;
  const archived = {
    ...rec,
    clarity: 'vivid',
    decaySteps: 0,
    archivedAt: iso(now),
    // 全量正文允许比衰减卡更长（但仍给一个上限，防单条异常巨大）。
    text: String(record.text ?? rec.text ?? '').slice(0, 4000),
  };
  return JSON.stringify(archived);
}

function statsFromJsonl(paths, now = Date.now()) {
  const stats = createEmptyFullStats(now);
  try {
    const text = fs.readFileSync(paths.fullJsonl, 'utf8');
    for (const line of text.split('\n')) {
      if (!line.trim()) continue;
      stats.records += 1;
      stats.bytes += Buffer.byteLength(line, 'utf8') + 1;
      try {
        const record = JSON.parse(line);
        stats.chars += String(record.text ?? '').length;
        const section = fullSectionOf(record);
        stats.counts[section] = (stats.counts[section] ?? 0) + 1;
      } catch {}
    }
    try { stats.bytes = fs.statSync(paths.fullJsonl).size; } catch {}
    stats.updatedAt = iso(now);
  } catch {}
  return stats;
}

/** 首次使用/旧版升级：把 memory-card-full.json 迁移成 JSONL，并建立 stats。 */
export function ensureFullArchive(paths, config = {}, now = Date.now()) {
  fs.mkdirSync(paths.dir, { recursive: true });
  let stats = loadFullStats(paths);
  if (stats) {
    try { stats.bytes = fs.statSync(paths.fullJsonl).size; } catch {}
    return stats;
  }
  if (fs.existsSync(paths.fullJson) && !fs.existsSync(paths.fullJsonl)) {
    let records = [];
    try {
      const raw = JSON.parse(fs.readFileSync(paths.fullJson, 'utf8'));
      records = Array.isArray(raw) ? raw : asArray(raw?.records);
    } catch {}
    const lines = [];
    for (const record of records) {
      const line = archivedLine(record, now);
      if (line) lines.push(line);
    }
    if (lines.length) {
      fs.appendFileSync(paths.fullJsonl, `${lines.join('\n')}\n`, { encoding: 'utf8', mode: 0o600 });
    } else if (!fs.existsSync(paths.fullJsonl)) {
      fs.writeFileSync(paths.fullJsonl, '', { encoding: 'utf8', mode: 0o600 });
    }
    stats = statsFromJsonl(paths, now);
    stats.lastMigratedAt = iso(now);
    try {
      fs.renameSync(paths.fullJson, `${paths.fullJson}.legacy-${Date.now()}`);
    } catch {}
    writeFullStats(paths, stats);
    return stats;
  }
  if (fs.existsSync(paths.fullJsonl)) {
    stats = statsFromJsonl(paths, now);
  } else {
    stats = createEmptyFullStats(now);
    try { fs.writeFileSync(paths.fullJsonl, '', { encoding: 'utf8', mode: 0o600 }); } catch {}
  }
  writeFullStats(paths, stats);
  return stats;
}

/**
 * 把衰减卡里还没进全量卡的记录**追加**到 JSONL。
 * 必须在衰减/压缩/遗忘之前调用；只写新增行，不重写整个档案。
 */
export function archiveDecayedToFull(paths, decayed, config = {}, now = Date.now()) {
  if (!paths || !decayed) return 0;
  // 归档前先把「最初 / 初次相遇」标记算好，否则全量卡里的早期互动会缺这些字段。
  refreshInitialState(decayed);
  const stats = ensureFullArchive(paths, config, now);
  const pending = asArray(decayed.records).filter((record) => record && record.id && !record.fullArchivedAt);
  if (!pending.length) return 0;
  const lines = [];
  let chars = 0;
  const counts = { owner: 0, bili: 0, qq: 0, other: 0 };
  for (const record of pending) {
    const line = archivedLine(record, now);
    if (!line) continue;
    lines.push(line);
    chars += String(record.text ?? '').length;
    counts[fullSectionOf(record)] += 1;
  }
  if (lines.length) {
    fs.appendFileSync(paths.fullJsonl, `${lines.join('\n')}\n`, { encoding: 'utf8', mode: 0o600 });
    stats.records += lines.length;
    stats.chars += chars;
    stats.bytes = fs.statSync(paths.fullJsonl).size;
    for (const key of Object.keys(counts)) stats.counts[key] = (Number(stats.counts[key]) || 0) + counts[key];
    stats.updatedAt = iso(now);
    stats.lastArchiveAt = iso(now);
    writeFullStats(paths, stats);
  }
  // 追加成功后才标记，避免「标记了但没写进去」。即使 normalize 失败也标记，避免反复重试同一条坏数据。
  const stamp = iso(now);
  for (const record of pending) record.fullArchivedAt = stamp;
  return lines.length;
}

function normalizeArchivedRecord(raw) {
  const record = normalizeRecord(raw);
  if (!record) return null;
  record.clarity = 'vivid';
  // 全量卡保留 4000 字正文；normalizeRecord 为衰减卡只留 1200 字，这里显式恢复。
  record.text = String(asObject(raw).text ?? record.text).slice(0, 4000);
  return record;
}

/** 读完整 JSONL（只在档案 <= maxBytes 时用于渲染 md / 预览）。 */
export function readAllFullRecords(paths, { maxBytes = 5 * 1024 * 1024 } = {}) {
  try {
    const stat = fs.statSync(paths.fullJsonl);
    if (stat.size > maxBytes) return null;
    const text = fs.readFileSync(paths.fullJsonl, 'utf8');
    const records = [];
    for (const line of text.split('\n')) {
      if (!line.trim()) continue;
      try {
        const record = normalizeArchivedRecord(JSON.parse(line));
        if (record) records.push(record);
      } catch {}
    }
    return records;
  } catch {
    return null;
  }
}

/** 渲染全量记忆卡（只给人看 / 导出 / 检索，不注入提示词）。 */
export function renderFullMemoryCard(records, { now = Date.now(), truncated = false } = {}) {
  const list = asArray(records);
  if (!list.length) {
    return [
      '# 记忆卡（全量存档）',
      '',
      '> 还没有归档任何记忆。',
      '',
      '这张卡只存档、不参与日常提示词；日常加载的是 `memory-card.md` 的衰减版。',
    ].join('\n');
  }
  const groups = { firstMet: [], initial: [], owner: [], pet: [], bili: [], qq: [], other: [] };
  for (const record of list) {
    if (record.firstMet) groups.firstMet.push(record);
    else if (asArray(record.tags).includes('owner') && record.isInitial) groups.initial.push(record);
    else groups[fullSectionOf(record)].push(record);
  }
  const byDate = (a, b) => timeOf(a.createdAt, 0) - timeOf(b.createdAt, 0);
  const sections = [
    ['## 初次相遇（和主人）', groups.firstMet.sort(byDate)],
    ['## 最初的日子（和主人）', groups.initial.sort(byDate)],
    ['## 和主人（管理员）', groups.owner.sort(byDate)],
    ['## 桌宠（私下相处）', groups.pet.sort(byDate)],
    ['## B站（冲浪）', groups.bili.sort(byDate)],
    ['## QQ 与群里的记忆', groups.qq.sort(byDate)],
    ['## 其他 / 手动', groups.other.sort(byDate)],
  ];
  const lines = [
    '# 记忆卡（全量存档）',
    '',
    `> 更新：${new Date(now).toLocaleString('zh-CN', { hour12: false })} · 全量 ${list.length} 条 · 全部清晰、永不遗忘`,
    '> 这张卡只存档，不参与日常提示词；日常加载的是 `memory-card.md` 的衰减版。',
    '> 需要加载全量记忆时，用控制台「全量记忆卡」搜索，或调用 `recallFullMemory()` 按关键词召回。',
  ];
  if (truncated) lines.push('> 注意：当前只展示部分记录（完整档案见 memory-card-full.jsonl）。');
  for (const [title, records] of sections) {
    if (!records.length) continue;
    lines.push('', title);
    for (const record of records) {
      const text = String(record.text ?? record.title ?? '').replace(/\s+/g, ' ').trim();
      const who = asArray(record.tags).includes('owner') ? '主人' : (record.speaker || '');
      const prefix = who ? `${who}：` : '';
      const reply = record.botReply ? ` → 她回：${short(String(record.botReply), 600)}` : '';
      lines.push(`- ${dateOnly(record.createdAt)} [清晰] ${prefix}${short(text, 1200)}${reply}（重要 ${record.importance}）`);
    }
  }
  return lines.join('\n');
}

export function fullMemoryCardStatus(paths, config = {}, now = Date.now()) {
  const cfg = normalizeMemoryCardConfig(config);
  let stats = loadFullStats(paths);
  if (!stats) {
    if (fs.existsSync(paths.fullJsonl)) stats = statsFromJsonl(paths, now);
    else if (fs.existsSync(paths.fullJson)) {
      // 旧版还没迁移：读旧 JSON 算一次状态（只读，不写盘）。
      try {
        const raw = JSON.parse(fs.readFileSync(paths.fullJson, 'utf8'));
        const records = Array.isArray(raw) ? raw : asArray(raw?.records);
        stats = createEmptyFullStats(now);
        stats.records = records.length;
        for (const record of records) {
          stats.chars += String(record?.text ?? '').length;
          stats.counts[fullSectionOf(record ?? {})] += 1;
        }
        try { stats.bytes = fs.statSync(paths.fullJson).size; } catch {}
      } catch {
        stats = createEmptyFullStats(now);
      }
    } else {
      stats = createEmptyFullStats(now);
    }
  }
  try {
    if (fs.existsSync(paths.fullJsonl)) stats.bytes = fs.statSync(paths.fullJsonl).size;
  } catch {}
  const ratio = cfg.fullMaxBytes > 0 ? stats.bytes / cfg.fullMaxBytes : 0;
  let level = 0;
  if (ratio >= MEMORY_CAPACITY_THRESHOLDS[2]) level = 3;
  else if (ratio >= MEMORY_CAPACITY_THRESHOLDS[1]) level = 2;
  else if (ratio >= MEMORY_CAPACITY_THRESHOLDS[0]) level = 1;
  return {
    chars: stats.chars,
    bytes: stats.bytes,
    maxBytes: cfg.fullMaxBytes,
    unlimited: cfg.fullMaxBytes === 0,
    percent: Math.round(ratio * 1000) / 10,
    level,
    levelLabel: cfg.fullMaxBytes === 0
      ? '全量卡不限制大小'
      : ['全量卡正常', '全量卡较大（80%）', '全量卡接近上限（90%）', '全量卡超过上限（100%）'][level],
    counts: { ...stats.counts, total: stats.records },
    records: stats.records,
    maxRecords: cfg.fullMaxRecords,
    overRecords: cfg.fullMaxRecords > 0 && stats.records > cfg.fullMaxRecords,
    updatedAt: stats.updatedAt,
    lastArchiveAt: stats.lastArchiveAt,
    lastMigratedAt: stats.lastMigratedAt,
  };
}

/** 最近 N 条（从文件尾部读，不用加载整个档案）。 */
export function tailFullRecords(paths, limit = 40, { maxReadBytes = 2 * 1024 * 1024 } = {}) {
  const max = Math.max(1, Math.min(500, Number(limit) || 40));
  try {
    const stat = fs.statSync(paths.fullJsonl);
    const start = Math.max(0, stat.size - maxReadBytes);
    const fd = fs.openSync(paths.fullJsonl, 'r');
    try {
      const buf = Buffer.alloc(stat.size - start);
      fs.readSync(fd, buf, 0, buf.length, start);
      const lines = buf.toString('utf8').split('\n').filter(Boolean);
      const records = [];
      for (let i = lines.length - 1; i >= 0 && records.length < max; i -= 1) {
        try {
          const record = normalizeArchivedRecord(JSON.parse(lines[i]));
          if (record) records.push(record);
        } catch {}
      }
      return records;
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return [];
  }
}

/** 流式扫描档案（默认只看尾部 maxScanBytes；10GB 档案也不会一次读进内存）。 */
export function scanFullRecords(paths, visitor, { maxScanBytes = 200 * 1024 * 1024, chunkBytes = 1024 * 1024 } = {}) {
  if (typeof visitor !== 'function') return 0;
  let fd;
  try {
    fd = fs.openSync(paths.fullJsonl, 'r');
    const size = fs.fstatSync(fd).size;
    const start = Math.max(0, size - Math.max(chunkBytes, Number(maxScanBytes) || 0));
    let position = start;
    let carry = '';
    let scanned = 0;
    const buffer = Buffer.allocUnsafe(Math.min(chunkBytes, Math.max(1, size - start)));
    while (position < size) {
      const read = fs.readSync(fd, buffer, 0, buffer.length, position);
      if (read <= 0) break;
      position += read;
      const text = carry + buffer.toString('utf8', 0, read);
      const lines = text.split('\n');
      carry = lines.pop() ?? '';
      for (const line of lines) {
        if (!line.trim()) continue;
        scanned += 1;
        try {
          const record = normalizeArchivedRecord(JSON.parse(line));
          if (record) visitor(record);
        } catch {}
      }
    }
    if (carry.trim()) {
      scanned += 1;
      try {
        const record = normalizeArchivedRecord(JSON.parse(carry));
        if (record) visitor(record);
      } catch {}
    }
    return scanned;
  } catch {
    return 0;
  } finally {
    if (fd != null) { try { fs.closeSync(fd); } catch {} }
  }
}

/** 按关键词从全量卡召回记忆（控制台 / 未来的 MCP 工具共用）。 */
export function recallFullMemory(paths, query, { limit = 30, maxScanBytes = 200 * 1024 * 1024 } = {}) {
  const q = String(query ?? '').trim();
  const max = Math.max(1, Math.min(200, Number(limit) || 30));
  if (!q) return tailFullRecords(paths, max).map((record) => ({ ...record, matchScore: 0 }));
  const tokens = textTokens(q, 20);
  const scored = [];
  scanFullRecords(paths, (record) => {
    const hay = `${record.title} ${record.text} ${record.speaker} ${asArray(record.tags).join(' ')}`;
    let score = 0;
    for (const token of tokens) if (hay.includes(token)) score += Math.min(4, token.length);
    if (!score && hay.includes(q)) score = 1;
    if (score) scored.push({ ...record, matchScore: score });
  }, { maxScanBytes });
  scored.sort((a, b) => (b.matchScore - a.matchScore) || (timeOf(b.createdAt, 0) - timeOf(a.createdAt, 0)));
  return scored.slice(0, max);
}

/** 生成/刷新 memory-card-full.md。档案超过 fullMarkdownMaxBytes 时只写占位，避免复制 10GB。 */
export function saveFullMemoryCard(paths, config = {}, now = Date.now()) {
  const cfg = normalizeMemoryCardConfig(config);
  const stats = ensureFullArchive(paths, cfg, now);
  let markdown;
  if (stats.bytes > cfg.fullMarkdownMaxBytes) {
    markdown = [
      '# 记忆卡（全量存档）',
      '',
      `> 档案 ${(stats.bytes / 1024 / 1024).toFixed(1)} MB，已超过 md 导出阈值 ${(cfg.fullMarkdownMaxBytes / 1024 / 1024).toFixed(0)} MB。`,
      '> 为避免再复制一份大文件，这里只保留占位；完整内容见 `memory-card-full.jsonl`，用控制台搜索或 `recallFullMemory()` 读取。',
    ].join('\n');
  } else {
    const records = readAllFullRecords(paths, { maxBytes: cfg.fullMarkdownMaxBytes }) ?? [];
    markdown = renderFullMemoryCard(records, { now });
  }
  writeTextAtomic(paths.fullMarkdown, `${markdown}\n`);
  return { markdown, status: fullMemoryCardStatus(paths, cfg, now) };
}

