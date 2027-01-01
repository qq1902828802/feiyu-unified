import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

export const VOLUME_MIN_DB = -12;
export const VOLUME_MAX_DB = 12;
export const VOLUME_STEP_DB = 0.5;

const LIMITER_FILTER = 'alimiter=limit=0.891:attack=5:release=50:level=disabled';

/** 校验并量化到 0.5 dB 网格；非法返回 NaN。 */
export function parseVolumeDb(value) {
  if (value === null || value === undefined || value === '' || typeof value === 'boolean') return NaN;
  const n = Number(value);
  if (!Number.isFinite(n) || n < VOLUME_MIN_DB || n > VOLUME_MAX_DB) return NaN;
  const v = Math.round(n / VOLUME_STEP_DB) * VOLUME_STEP_DB;
  return Object.is(v, -0) ? 0 : v;
}

/** 读取配置用：非法/越界回落到边界内的 0.5 dB 网格，缺省为 0。 */
export function clampVolumeDb(value) {
  const n = Number(value);
  if (value === null || value === undefined || value === '' || typeof value === 'boolean' || !Number.isFinite(n)) return 0;
  const clamped = Math.min(VOLUME_MAX_DB, Math.max(VOLUME_MIN_DB, n));
  const v = Math.round(clamped / VOLUME_STEP_DB) * VOLUME_STEP_DB;
  return Object.is(v, -0) ? 0 : v;
}

export function dbToGain(db) {
  return 10 ** (clampVolumeDb(db) / 20);
}

export function gainCachePath(rawPath, db) {
  const parsed = path.parse(rawPath);
  return path.join(parsed.dir, `${parsed.name}.vol${clampVolumeDb(db)}.wav`);
}

/** 与唱歌共用同一套 ffmpeg 解析：显式配置 → RVC 目录 → PATH。 */
export function resolveFfmpeg(core) {
  const candidates = [];
  try {
    const fromVoice = String(core?.config?.advanced?.socialV2?.voice?.ffmpegPath ?? '').trim();
    if (fromVoice) candidates.push(fromVoice);
  } catch {}
  try {
    const fromTop = String(core?.config?.voice?.ffmpegPath ?? '').trim();
    if (fromTop) candidates.push(fromTop);
  } catch {}
  try {
    const script = String(core?.config?.advanced?.socialV2?.sing?.script ?? '').trim();
    if (script) {
      const pipelineDir = path.dirname(script);
      const local = JSON.parse(fs.readFileSync(path.join(pipelineDir, 'config.local.json'), 'utf8'));
      const rvcHome = String(local.rvcHome || 'D:/RVC');
      candidates.push(path.join(rvcHome, 'ffmpeg.exe'));
    }
  } catch {}
  for (const candidate of candidates) {
    try { if (fs.existsSync(candidate)) return candidate; } catch {}
  }
  return 'ffmpeg';
}

/** 读取 WAV 头，判断是否为 SnowLuma 可解码的 PCM 16-bit 单声道/多声道普通 WAV。 */
export function isPcm16Wav(file) {
  try {
    const fd = fs.openSync(file, 'r');
    const buf = Buffer.alloc(44);
    const n = fs.readSync(fd, buf, 0, 44, 0);
    fs.closeSync(fd);
    if (n < 44) return false;
    if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') return false;
    if (buf.toString('ascii', 12, 16) !== 'fmt ') return false;
    const format = buf.readUInt16LE(20);
    const bits = buf.readUInt16LE(34);
    return format === 1 && bits === 16;
  } catch { return false; }
}

/** 用 ffmpeg 给 wav 应用音量 + 限幅，输出 pcm_s16le（SnowLuma 只认普通 PCM16 WAV）。 */
export function applyWavGain(inputPath, outputPath, volumeDb, ffmpegPath = 'ffmpeg') {
  const db = clampVolumeDb(volumeDb);
  const tmp = `${outputPath}.${process.pid}.${Date.now()}.tmp.wav`;
  try {
    execFileSync(ffmpegPath, [
      '-y', '-hide_banner', '-loglevel', 'error',
      '-i', inputPath,
      '-af', `volume=${db}dB,${LIMITER_FILTER}`,
      '-c:a', 'pcm_s16le',
      tmp,
    ], { windowsHide: true, timeout: 120000 });
    fs.renameSync(tmp, outputPath);
  } catch (error) {
    try { if (fs.existsSync(tmp)) fs.unlinkSync(tmp); } catch {}
    if (error?.code === 'ENOENT') throw new Error(`找不到 ffmpeg（${ffmpegPath}）`);
    throw error;
  }
}

/** 返回带音量的缓存文件路径；0 dB 直接返回原始文件。 */
export function ensureGainedWav(rawPath, volumeDb, ffmpegPath = 'ffmpeg') {
  const db = clampVolumeDb(volumeDb);
  if (db === 0) return rawPath;
  const out = gainCachePath(rawPath, db);
  try {
    if (fs.existsSync(out) && fs.statSync(out).size > 44 && isPcm16Wav(out)) return out;
  } catch {}
  try {
    applyWavGain(rawPath, out, db, ffmpegPath);
  } catch (error) {
    try { if (fs.existsSync(out) && fs.statSync(out).size > 44) return out; } catch {}
    throw error;
  }
  return out;
}
