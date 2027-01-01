import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { dataPath, characterDir } from '../paths.js';
import { activeCharacterId } from './character-state.js';

// 2026-12-31 整合：身份对齐跟角色走（characters/<id>/alignment/），旧根目录文件继续可读（兼容）。
function alignmentDir(core) {
  const id = activeCharacterId(core?.dataDir || '');
  return id ? path.join(characterDir(core.dataDir, id), 'alignment') : '';
}

function legacyFile(core) { return dataPath(core.dataDir, 'alignment.json'); }

function fileOf(core) {
  const dir = alignmentDir(core);
  if (dir) {
    const f = path.join(dir, 'alignment.json');
    if (fs.existsSync(f)) return f;
  }
  return legacyFile(core);
}

function writeFileOf(core) {
  const dir = alignmentDir(core);
  return dir ? path.join(dir, 'alignment.json') : legacyFile(core);
}

/** 给 prompt 注入用的 brief 文件：新位置（角色目录）优先，没有回退旧根目录。 */
export function alignmentBriefFile(core, platform = 'qq') {
  const dir = alignmentDir(core);
  const name = platform === 'bili' ? 'alignment-for-bili.md' : 'alignment-brief.md';
  if (dir) {
    const f = path.join(dir, name);
    if (fs.existsSync(f)) return f;
  }
  return platform === 'bili'
    ? dataPath(core.dataDir, 'memory', 'alignment-for-bili.md')
    : dataPath(core.dataDir, 'alignment-brief.md');
}

export function readAlignment(core) {
  try {
    const raw = JSON.parse(fs.readFileSync(fileOf(core), 'utf8'));
    return { version: 1, updatedAt: raw.updatedAt || '', links: Array.isArray(raw.links) ? raw.links : [], candidates: Array.isArray(raw.candidates) ? raw.candidates : [] };
  } catch { return { version: 1, updatedAt: '', links: [], candidates: [] }; }
}

function writeAlignment(core, state) {
  const next = { version: 1, updatedAt: new Date().toISOString(), links: state.links ?? [], candidates: state.candidates ?? [] };
  const target = writeFileOf(core);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, `${JSON.stringify(next, null, 2)}\n`, 'utf8');
  writeAlignmentBriefs(core, next);
  return next;
}

export function writeAlignmentBriefs(core, state = readAlignment(core)) {
  const links = state.links ?? [];
  const qq = links.map((l) => `- ${l.label || '未命名'}：${l.qqName || ''}（QQ ${l.qq || ''}）↔ B站 ${l.biliName || ''}（mid ${l.bili || ''}）`).join('\n');
  const bili = links.map((l) => `- ${l.label || '未命名'}：QQ 昵称 ${l.qqName || ''}；B站 ${l.biliName || ''}（mid ${l.bili || ''}）`).join('\n');
  const dir = alignmentDir(core);
  if (dir) {
    try {
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, 'alignment-brief.md'), qq ? `${qq}\n` : '', 'utf8');
      fs.writeFileSync(path.join(dir, 'alignment-for-bili.md'), bili ? `${bili}\n` : '', 'utf8');
    } catch {}
  }
  // 兼容镜像：旧根目录文件照写（降级/回滚仍能读）
    try { fs.writeFileSync(dataPath(core.dataDir, 'alignment-brief.md'), qq ? `${qq}\n` : '', 'utf8'); } catch {}
    try { fs.mkdirSync(dataPath(core.dataDir, 'memory'), { recursive: true }); fs.writeFileSync(dataPath(core.dataDir, 'memory', 'alignment-for-bili.md'), bili ? `${bili}\n` : '', 'utf8'); } catch {}
}

export function alignmentSnapshot(core) {
  const state = readAlignment(core);
  return { ok: true, links: state.links, candidates: state.candidates, stats: { links: state.links.length, candidates: state.candidates.length } };
}

export function addAlignment(core, link = {}) {
  const label = String(link.label ?? '').trim();
  const qq = String(link.qq ?? '').trim();
  const bili = String(link.bili ?? '').trim();
  if (!label) throw new Error('称呼不能为空');
  if (!qq && !bili) throw new Error('QQ 号或 B站 mid 至少填一个');
  if (qq && !/^\d{4,15}$/.test(qq)) throw new Error('QQ 号必须是数字');
  if (bili && !/^\d{4,15}$/.test(bili)) throw new Error('B站 mid 必须是数字');
  const state = readAlignment(core);
  if (state.links.some((l) => (qq && l.qq === qq) || (bili && l.bili === bili))) throw new Error('该 QQ 或 B站 已存在于对齐表');
  const record = { id: `al_${crypto.randomUUID()}`, label, qq, qqName: String(link.qqName ?? '').trim(), bili, biliName: String(link.biliName ?? '').trim(), note: String(link.note ?? '').trim(), source: 'manual', verified: true, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
  state.links.push(record);
  writeAlignment(core, state);
  return record;
}

export function removeAlignment(core, id) {
  const state = readAlignment(core);
  const before = state.links.length;
  state.links = state.links.filter((l) => l.id !== String(id || ''));
  if (state.links.length === before) return false;
  writeAlignment(core, state);
  return true;
}

export function updateAlignment(core, id, patch = {}) {
  const state = readAlignment(core);
  const record = state.links.find((l) => l.id === String(id || ''));
  if (!record) return null;
  if (patch.label !== undefined) record.label = String(patch.label ?? '').trim();
  if (patch.qqName !== undefined) record.qqName = String(patch.qqName ?? '').trim();
  if (patch.biliName !== undefined) record.biliName = String(patch.biliName ?? '').trim();
  if (patch.note !== undefined) record.note = String(patch.note ?? '').trim();
  record.updatedAt = new Date().toISOString();
  writeAlignment(core, state);
  return record;
}

export function importAlignments(core, payload, { merge = true } = {}) {
  const incoming = Array.isArray(payload) ? payload : (Array.isArray(payload?.links) ? payload.links : []);
  const state = readAlignment(core);
  let added = 0;
  if (!merge) state.links = [];
  for (const item of incoming) {
    if (!item || typeof item !== 'object') continue;
    const label = String(item.label ?? '').trim();
    const qq = String(item.qq ?? '').trim();
    const bili = String(item.bili ?? '').trim();
    if (!label || (!qq && !bili)) continue;
    if (state.links.some((l) => (qq && l.qq === qq) || (bili && l.bili === bili))) continue;
    state.links.push({ id: String(item.id || `al_${crypto.randomUUID()}`), label, qq, qqName: String(item.qqName ?? ''), bili, biliName: String(item.biliName ?? ''), note: String(item.note ?? ''), source: 'import', verified: true, createdAt: String(item.createdAt || new Date().toISOString()), updatedAt: new Date().toISOString() });
    added += 1;
  }
  writeAlignment(core, state);
  return { added, links: state.links.length };
}

export function scanAlignmentCandidates(core) {
  const state = readAlignment(core);
  const existing = new Set(state.links.map((l) => `${l.qq}:${l.bili}`));
  let rows = [];
  try { rows = core.state.db.prepare('SELECT key, payload FROM messages ORDER BY id DESC LIMIT 1000').all().reverse(); } catch { return { added: 0, candidates: state.candidates.length }; }
  const found = new Map();
  const patterns = [
    { re: /bilibili\.com\/space\/(\d{5,12})/gi, confidence: 0.95 },
    { re: /(?:B站|b站).{0,10}(?:uid|UID|mid|MID)\s*[:：=是为]?\s*(\d{5,12})/g, confidence: 0.9 },
    { re: /(?:B站|b站)(?:号|账号|帐号|ID|id|uid|UID)?\s*(?:是|叫|为|[:：])\s*(\d{5,12})/g, confidence: 0.72 },
  ];
  for (const row of rows) {
    let p = {}; try { p = JSON.parse(row.payload || '{}'); } catch { continue; }
    const text = String(p.text || ''); if (!text || text.length > 2000) continue;
    const uid = String(p?.raw?.user_id ?? ''); if (!/^\d{4,15}$/.test(uid)) continue;
    const name = String(p.senderName || p?.raw?.card || uid).slice(0, 40);
    for (const { re, confidence } of patterns) {
      re.lastIndex = 0; let m;
      while ((m = re.exec(text)) !== null) {
        const mid = String(m[1]); if (!/^\d{5,12}$/.test(mid)) continue;
        const key = `${uid}:${mid}`;
        if (existing.has(key) || found.has(key)) continue;
        found.set(key, { id: `ac_${crypto.randomUUID()}`, qq: uid, qqName: name, bili: mid, biliName: '', evidence: text.slice(Math.max(0, m.index - 20), m.index + 60).slice(0, 160), confidence, status: 'pending', source: 'qq-message', createdAt: new Date().toISOString() });
      }
    }
  }
  state.candidates = [...(state.candidates ?? []), ...found.values()].slice(-200);
  writeAlignment(core, state);
  return { added: found.size, candidates: state.candidates.length };
}

export function confirmAlignmentCandidate(core, id) {
  const state = readAlignment(core);
  const c = state.candidates.find((x) => x.id === String(id || ''));
  if (!c) throw new Error('候选不存在');
  const link = addAlignment(core, { label: c.qqName || `QQ ${c.qq}`, qq: c.qq, qqName: c.qqName || '', bili: c.bili, note: c.evidence || '' });
  const after = readAlignment(core);
  after.candidates = after.candidates.filter((x) => x.id !== c.id);
  writeAlignment(core, after);
  return link;
}

export function rejectAlignmentCandidate(core, id) {
  const state = readAlignment(core);
  const before = state.candidates.length;
  state.candidates = state.candidates.filter((x) => x.id !== String(id || ''));
  if (state.candidates.length === before) return false;
  writeAlignment(core, state);
  return true;
}
