import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const PLUGIN_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function resolveDshHome(env = process.env) {
  return env.DSH_HOME || path.join(env.USERPROFILE || env.HOME || os.homedir(), '.dsh');
}

export function resolveDataDir({ dshHome = resolveDshHome(), dataDir = '' } = {}) {
  const explicit = String(dataDir || process.env.SURFCORE_UNIFIED_DATA_DIR || '').trim();
  return path.resolve(explicit || path.join(dshHome, 'surfcore-unified'));
}

export function ensureDataDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function dataPath(dataDir, ...parts) {
  return path.join(dataDir, ...parts);
}


export function stateDbPath(dataDir) {
  return path.join(dataDir, 'state.db');
}

/** 语音运行时目录：优先 voice.runtimeDir（相对 dataDir 或绝对路径），留空回退 runtime/voice-local。 */
export function voiceRuntimeDir(dataDir, config = {}) {
  const configured = String(config?.voice?.runtimeDir || '').trim();
  if (!configured) return path.join(dataDir, 'runtime', 'voice-local');
  return path.isAbsolute(configured) ? configured : path.resolve(dataDir, configured);
}

export function configPath(dataDir) {
  return path.join(dataDir, 'config.json');
}

export function secretsPath(dataDir) {
  return path.join(dataDir, 'secrets.json');
}

export function biliConfigPath(dataDir) {
  return path.join(dataDir, 'bili.config.json');
}

export function charactersDir(dataDir) {
  return path.join(dataDir, 'characters');
}

export function characterDir(dataDir, id) {
  return path.join(charactersDir(dataDir), String(id || ''));
}

export function currentCharacterPath(dataDir) {
  return path.join(charactersDir(dataDir), 'current.json');
}

export function characterMemoryDir(dataDir, id) {
  return path.join(characterDir(dataDir, id), 'memory');
}

export function characterMemoryCardPath(dataDir, id) {
  return path.join(characterMemoryDir(dataDir, id), 'memory-card.json');
}

export function characterBiliMemoryPath(dataDir, id) {
  return path.join(characterDir(dataDir, id), 'bili', 'bili-memory.json');
}

export function characterBiliGrowthPath(dataDir, id) {
  return path.join(characterMemoryDir(dataDir, id), 'bili-growth.json');
}

export function characterGrowthPath(dataDir, id) {
  return path.join(characterMemoryDir(dataDir, id), 'growth.json');
}

export function characterMoodPath(dataDir, id) {
  return path.join(characterMemoryDir(dataDir, id), 'mood.json');
}

/** 角色级 B站记忆：优先角色目录，缺失时回退旧根目录。 */
export function resolveBiliMemoryPath(dataDir, activeId = '') {
  const id = String(activeId || '').trim();
  if (id) {
    const file = characterBiliMemoryPath(dataDir, id);
    if (fs.existsSync(file)) return file;
  }
  return path.join(dataDir, 'bili-memory.json');
}
