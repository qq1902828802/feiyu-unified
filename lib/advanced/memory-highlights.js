/**
 * 精选块（人格锚点）—— 视频「精选块」的落地：
 * 三段式（事件概述 / 核心思想 / 为什么有价值）+ 原文 refs 背书（认知门灌）。
 * 注入只放「概述」：coreIdea + whyValuable + [hl_xxx]。
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const HIGHLIGHT_CLASSES = ['common', 'special', 'frozen', 'obsolete'];

export function resolveHighlightsPath(memoryDir) {
  return path.join(String(memoryDir ?? ''), 'memory-highlights.json');
}

export function emptyHighlights() {
  return { version: 1, updatedAt: '', highlights: [] };
}

export function loadHighlights(file) {
  try {
    const j = JSON.parse(fs.readFileSync(file, 'utf8'));
    return {
      version: 1,
      updatedAt: String(j?.updatedAt ?? ''),
      highlights: Array.isArray(j?.highlights) ? j.highlights : [],
    };
  } catch {
    return emptyHighlights();
  }
}

export function saveHighlights(file, data) {
  const out = {
    version: 1,
    updatedAt: new Date().toISOString(),
    highlights: Array.isArray(data?.highlights) ? data.highlights : [],
  };
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(out, null, 2)}\n`, 'utf8');
  return out;
}

/**
 * 规范化一条精选块。认知门灌：必须有 refs（至少一条原文/事件引用），没有就不收。
 * @returns normalized highlight or null
 */
export function normalizeHighlight(raw, now = Date.now()) {
  if (!raw || typeof raw !== 'object') return null;
  const coreIdea = String(raw.coreIdea ?? '').trim().slice(0, 400);
  if (!coreIdea) return null;
  const refs = (Array.isArray(raw.refs) ? raw.refs : []).map(String).filter(Boolean).slice(0, 20);
  if (!refs.length) return null; // 认知门灌：没有来源背书的内容拦在外面
  const title = String(raw.title ?? '').trim().slice(0, 80);
  const id = raw.id ? String(raw.id) : `hl_${crypto.createHash('sha1').update(`${title}|${coreIdea}`).digest('hex').slice(0, 12)}`;
  return {
    id,
    title,
    eventSummary: String(raw.eventSummary ?? '').trim().slice(0, 600),
    coreIdea,
    whyValuable: String(raw.whyValuable ?? '').trim().slice(0, 400),
    refs,
    class: HIGHLIGHT_CLASSES.includes(raw.class) ? raw.class : 'common',
    weight: Math.max(0, Math.min(100, Number(raw.weight) || 50)),
    createdAt: String(raw.createdAt || new Date(now).toISOString()),
    lastReviewedAt: String(raw.lastReviewedAt || ''),
  };
}

/** 只渲染「精选块概述」：核心思想 + 价值原因 + 索引号。不塞 eventSummary。 */
export function renderHighlightsPrompt(highlights, { budget = 800 } = {}) {
  const list = (Array.isArray(highlights) ? highlights : [])
    .filter((h) => h && h.class === 'common' && String(h.coreIdea ?? '').trim())
    .slice()
    .sort((a, b) => (Number(b.weight) || 0) - (Number(a.weight) || 0));
  if (!list.length) return '';
  const lines = list.map((h) => {
    const why = String(h.whyValuable ?? '').replace(/\s+/g, ' ').trim();
    return `- [${h.id}] ${String(h.coreIdea).replace(/\s+/g, ' ').trim()}${why ? ` — ${why}` : ''}`;
  });
  const text = lines.join('\n');
  return budget > 0 && text.length > budget ? `${text.slice(0, Math.max(0, budget - 1))}…` : text;
}
