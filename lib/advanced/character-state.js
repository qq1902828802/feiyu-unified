/**
 * 角色状态存储（2026-12-31 整合）：把原来散在 state.db kv / 数据根目录的「角色相关小件」
 * 收进 characters/<id>/，让角色目录 = 完整角色（人格 + 记忆 + 状态 + 身份对齐），复制/打包这一个目录就是完整备份。
 *
 * 布局：
 *   characters/<id>/state/light-memory.json   ← qq:memory:<convKey>（轻量记忆）
 *   characters/<id>/state/summaries.json      ← qq:summary:<sessionId>（收尾摘要）
 *   characters/<id>/state/pet-chat.json       ← pet:chat:state（桌宠对话状态）
 *   characters/<id>/alignment/alignment.json + alignment-brief.md + alignment-for-bili.md ← 根目录 alignment.*
 *
 * 兼容：读先看新位置，没有再回退旧位置（kv / 根目录文件）；写新位置并镜像回旧位置（降级/回滚也能读到）。
 */
import fs from 'node:fs';
import path from 'node:path';
import { characterDir, charactersDir, dataPath } from '../paths.js';

/** 当前角色 id（characters/current.json）；没有返回 ''。 */
export function activeCharacterId(dataDir) {
  try {
    const file = path.join(charactersDir(dataDir), 'current.json');
    const cur = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
    return cur && cur.id ? String(cur.id) : '';
  } catch { return ''; }
}

export function characterStateDir(dataDir) {
  const id = activeCharacterId(dataDir);
  return id ? path.join(characterDir(dataDir, id), 'state') : '';
}

function readJson(file, fallback = null) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}

function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(tmp, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  fs.renameSync(tmp, file);
}

// ---- 轻量记忆（原 qq:memory:<convKey>） ----

export function readLightMemory(core, key) {
  const dir = characterStateDir(core?.dataDir || '');
  if (dir) {
    const all = readJson(path.join(dir, 'light-memory.json'), null);
    if (all && typeof all === 'object' && Object.prototype.hasOwnProperty.call(all, key)) {
      const v = all[key];
      return v && typeof v === 'object' ? v : {};
    }
  }
  try { return core.state.kvGet(`qq:memory:${key}`, {}) ?? {}; } catch { return {}; }
}

export function writeLightMemory(core, key, memory) {
  const dir = characterStateDir(core?.dataDir || '');
  if (dir) {
    const file = path.join(dir, 'light-memory.json');
    const all = readJson(file, null);
    const next = all && typeof all === 'object' ? all : {};
    next[key] = memory;
    writeJson(file, next);
  }
  try { core.state.kvSet(`qq:memory:${key}`, memory); } catch {}
}

// ---- 收尾摘要（原 qq:summary:<sessionId>） ----

export function readSummary(core, sessionId) {
  const dir = characterStateDir(core?.dataDir || '');
  if (dir) {
    const all = readJson(path.join(dir, 'summaries.json'), null);
    if (all && typeof all === 'object' && Object.prototype.hasOwnProperty.call(all, sessionId)) return all[sessionId];
  }
  try { return core.state.kvGet(`qq:summary:${sessionId}`, null); } catch { return null; }
}

export function writeSummary(core, sessionId, value) {
  const dir = characterStateDir(core?.dataDir || '');
  if (dir) {
    const file = path.join(dir, 'summaries.json');
    const all = readJson(file, null);
    const next = all && typeof all === 'object' ? all : {};
    next[sessionId] = value;
    writeJson(file, next);
  }
  try { core.state.kvSet(`qq:summary:${sessionId}`, value); } catch {}
}

// ---- 桌宠对话状态（原 pet:chat:state） ----

export function readPetChatState(core) {
  const dir = characterStateDir(core?.dataDir || '');
  if (dir) {
    const v = readJson(path.join(dir, 'pet-chat.json'), null);
    if (v && typeof v === 'object') return v;
  }
  try { return core.state.kvGet('pet:chat:state', null); } catch { return null; }
}

export function writePetChatState(core, value) {
  const dir = characterStateDir(core?.dataDir || '');
  if (dir) writeJson(path.join(dir, 'pet-chat.json'), value);
  try { core.state.kvSet('pet:chat:state', value); } catch {}
}

// ---- 日记（原 dataDir/diary/diary.json） ----

function characterRootDir(dataDir) {
  const id = activeCharacterId(dataDir);
  return id ? characterDir(dataDir, id) : '';
}

export function diaryFile(core) {
  const dir = characterRootDir(core?.dataDir || '');
  if (dir) return path.join(dir, 'diary.json');
  return dataPath(core?.dataDir || '', 'diary', 'diary.json');
}

export function readDiary(core) {
  const dir = characterRootDir(core?.dataDir || '');
  if (dir) {
    const f = path.join(dir, 'diary.json');
    if (fs.existsSync(f)) return readJson(f, null);
  }
  return readJson(dataPath(core?.dataDir || '', 'diary', 'diary.json'), null);
}

export function writeDiary(core, value) {
  const dir = characterRootDir(core?.dataDir || '');
  if (dir) writeJson(path.join(dir, 'diary.json'), value);
  if (core?.dataDir) {
    try { writeJson(dataPath(core.dataDir, 'diary', 'diary.json'), value); } catch {}
  }
}

// ---- 桌宠对话记忆（原 dataDir/pet/memory.json） ----


export function readPetMemory(core) {
  const dir = characterRootDir(core?.dataDir || '');
  if (dir) {
    const f = path.join(dir, 'pet', 'memory.json');
    if (fs.existsSync(f)) return readJson(f, null);
  }
  return readJson(dataPath(core?.dataDir || '', 'pet', 'memory.json'), null);
}

export function writePetMemory(core, value) {
  const dir = characterRootDir(core?.dataDir || '');
  if (dir) writeJson(path.join(dir, 'pet', 'memory.json'), value);
  if (core?.dataDir) {
    try { writeJson(dataPath(core.dataDir, 'pet', 'memory.json'), value); } catch {}
  }
}
