// 入站语音 → 文字。
//
// 为什么需要：QQ 消息里的 record 段在 segmentsToText 里只变成 "[语音]"，
// 模型看不到内容。这里给它补两条可用的路：
//   1) QQ 自带的语音转写（网关 get_record_text）：不下载、不走本地 GPU，
//      缺点是依赖 QQ 那边已经转好、且消息可查；
//   2) 本地 SenseVoiceSmall（tools/voice-input/asr-server.py，默认 8768）：
//      离线、可控，拿得到音频就能转。
// 默认 auto：先问 QQ，拿不到再走本地。任何一步失败都返回 null，
// 调用方保持原来的 "[语音]" 占位 —— 语音识别坏掉不应当影响聊天本身。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

export const ASR_DEFAULTS = {
  enabled: true,
  // auto = 先 QQ 后本地；qq / local = 只用其中一条
  engine: 'auto',
  url: 'http://127.0.0.1:8768/asr',
  // 整条链路（取音频 + 转码 + 识别）的预算。语音消息本来就要等，8 秒够用；
  // 超时宁可退回 "[语音]"，也不要把入站消息卡住。
  timeoutMs: 8000,
  // 转写文本截断：太长会挤占上下文，也没必要
  maxChars: 300,
  // 超过这个时长的语音不转（防止有人发 10 分钟语音把队列占满）
  maxSeconds: 120,
  maxBytes: 8 * 1024 * 1024,
};

const CACHE_TTL_MS = 10 * 60_000;
const CACHE_MAX = 200;
const TAG_RE = /<\|[^|]*\|>/g;

function normalizeConfig(raw) {
  const cfg = { ...ASR_DEFAULTS, ...(raw && typeof raw === 'object' ? raw : {}) };
  cfg.enabled = cfg.enabled !== false;
  cfg.engine = ['auto', 'qq', 'local'].includes(String(cfg.engine)) ? String(cfg.engine) : 'auto';
  cfg.timeoutMs = Math.max(500, Number(cfg.timeoutMs) || ASR_DEFAULTS.timeoutMs);
  cfg.maxChars = Math.max(20, Number(cfg.maxChars) || ASR_DEFAULTS.maxChars);
  cfg.maxSeconds = Math.max(1, Number(cfg.maxSeconds) || ASR_DEFAULTS.maxSeconds);
  cfg.maxBytes = Math.max(64 * 1024, Number(cfg.maxBytes) || ASR_DEFAULTS.maxBytes);
  return cfg;
}

/** SenseVoice 会在文本里塞 <|zh|><|NEUTRAL|> 这类标签；只要人话。 */
function cleanText(raw, maxChars) {
  let s = String(raw ?? '').replace(TAG_RE, ' ');
  s = s.replace(/\u200b/g, ' ');
  s = s.replace(/\s+/g, ' ').trim();
  if (!s) return '';
  return s.length > maxChars ? `${s.slice(0, maxChars)}…` : s;
}

function withTimeout(promise, ms, label) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} 超时(${ms}ms)`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function pickBase64(response) {
  const data = response && typeof response === 'object' ? (response.data ?? response) : {};
  const value = data?.base64 ?? data?.data?.base64 ?? '';
  return typeof value === 'string' && value ? value : '';
}

function pickText(response) {
  if (!response || typeof response !== 'object') return '';
  if (response.retcode != null && Number(response.retcode) !== 0) return '';
  const data = response.data ?? response;
  return String(data?.text ?? data?.data?.text ?? '').trim();
}

/**
 * @param {object} deps
 * @param {object} deps.config      socialV2.voice.asr
 * @param {Function} deps.log       桥接日志
 * @param {Function} deps.request   (action, params) => Promise<OneBotResponse>
 * @param {Function} deps.getRecord (params) => Promise<{url?:string}>
 * @param {Function} deps.fetchBuffer (url, maxBytes) => Promise<Buffer>
 * @param {string} [deps.ffmpegPath]
 */
export function createVoiceAsr({ config, log, request, getRecord, fetchBuffer, ffmpegPath } = {}) {
  // config 允许传函数：设置页改完 socialV2.voice.asr 不用重启桥接，
  // 每次转写都重新读一遍（normalize 很便宜）。
  const getRaw = typeof config === 'function' ? config : () => config;
  let cfg = normalizeConfig(getRaw());
  const cache = new Map(); // key -> { text, at }
  const logLine = typeof log === 'function' ? log : () => {};

  function cacheGet(key) {
    const hit = cache.get(key);
    if (!hit) return null;
    if (Date.now() - hit.at > CACHE_TTL_MS) { cache.delete(key); return null; }
    return hit.text;
  }

  function cacheSet(key, text) {
    if (!key) return;
    cache.set(key, { text, at: Date.now() });
    while (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
  }

  /** QQ 自带转写：一条 action 就够，最省事。 */
  async function fromQq(messageId) {
    if (!messageId || typeof request !== 'function') return '';
    const numeric = Number(messageId);
    if (!Number.isFinite(numeric)) return '';
    try {
      const res = await withTimeout(request('get_record_text', { message_id: numeric }), cfg.timeoutMs, 'get_record_text');
      return pickText(res);
    } catch (error) {
      logLine(`[asr] QQ 转写不可用（${messageId}）：${error?.message ?? error}`);
      return '';
    }
  }

  /** 把任意音频（silk/amr/mp3/wav…）转成 ASR 服务要的 16k 单声道 WAV。 */
  async function toWav16k(buffer) {
    if (!buffer || buffer.length < 1024) return null;
    // 已经是 16k 单声道 WAV 就省一次转码（网关 out_format=wav 常见这种情况，但不保证采样率）
    const tmpDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'surfcore-asr-'));
    const input = path.join(tmpDir, 'in.bin');
    const output = path.join(tmpDir, 'out.wav');
    try {
      await fs.promises.writeFile(input, buffer);
      const bin = ffmpegPath || process.env.FFMPEG_PATH || 'ffmpeg';
      const args = [
        '-hide_banner', '-loglevel', 'error', '-y',
        '-i', input,
        '-t', String(cfg.maxSeconds),
        '-ar', '16000', '-ac', '1', '-c:a', 'pcm_s16le',
        output,
      ];
      await withTimeout(new Promise((resolve, reject) => {
        const child = spawn(bin, args, { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
        let err = '';
        child.stderr?.on('data', (d) => { if (err.length < 2000) err += String(d); });
        child.on('error', reject);
        child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exit ${code}${err ? `：${err.trim().split('\n').pop()}` : ''}`))));
      }), cfg.timeoutMs, 'ffmpeg');
      const out = await fs.promises.readFile(output);
      return out.length > 44 ? out : null;
    } catch (error) {
      logLine(`[asr] 音频转码失败：${error?.message ?? error}`);
      return null;
    } finally {
      await fs.promises.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    }
  }

  /** 本地 SenseVoice：拿音频 → 转码 → POST /asr。 */
  async function fromLocal(data) {
    let raw = null;
    const file = String(data?.file ?? '');

    // 优先让网关转码：QQ 语音是 SILK，ffmpeg 不一定解得开；get_record out_format 走网关自己的解码。
    if (file && typeof request === 'function') {
      try {
        const res = await withTimeout(request('get_record', { file, out_format: 'wav' }), cfg.timeoutMs, 'get_record(wav)');
        const b64 = pickBase64(res);
        if (b64) raw = Buffer.from(b64, 'base64');
      } catch (error) {
        logLine(`[asr] 网关转码不可用：${error?.message ?? error}`);
      }
    }

    // 退路：直接下 url（部分网关直接给可下载地址）
    if (!raw) {
      let url = String(data?.url ?? '');
      if (!url && file && typeof getRecord === 'function') {
        try {
          const info = await withTimeout(getRecord({ file }), cfg.timeoutMs, 'get_record');
          url = String(info?.url ?? '');
        } catch (error) {
          logLine(`[asr] 取语音地址失败：${error?.message ?? error}`);
        }
      }
      if (url && typeof fetchBuffer === 'function') {
        try {
          raw = await withTimeout(fetchBuffer(url, cfg.maxBytes), cfg.timeoutMs, '下载语音');
        } catch (error) {
          logLine(`[asr] 下载语音失败：${error?.message ?? error}`);
        }
      }
    }

    if (!raw || !raw.length) return '';
    const wav = await toWav16k(raw);
    if (!wav) return '';

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), cfg.timeoutMs);
      const res = await fetch(cfg.url, {
        method: 'POST',
        headers: { 'content-type': 'audio/wav' },
        body: wav,
        signal: controller.signal,
      }).finally(() => clearTimeout(timer));
      if (!res.ok) {
        logLine(`[asr] 本地服务返回 ${res.status}`);
        return '';
      }
      const body = await res.json().catch(() => null);
      if (!body?.ok) return '';
      return String(body.text ?? '');
    } catch (error) {
      logLine(`[asr] 本地识别失败（${cfg.url}）：${error?.message ?? error}`);
      return '';
    }
  }

  /**
   * @param {{file?:string,url?:string}} data   record 段的 data
   * @param {{messageId?:string|number}} meta
   * @returns {Promise<string|null>}  识别文本；失败/关闭时 null
   */
  async function transcribe(data, { messageId } = {}) {
    cfg = normalizeConfig(getRaw());
    if (!cfg.enabled) return null;
    if (!data || typeof data !== 'object') return null;
    const key = String(messageId ?? data.file ?? data.url ?? '');
    const cached = cacheGet(key);
    if (cached !== null) return cached || null;

    let text = '';
    if (cfg.engine !== 'local') text = await fromQq(messageId);
    if (!text && cfg.engine !== 'qq') text = await fromLocal(data);

    const clean = cleanText(text, cfg.maxChars);
    cacheSet(key, clean);
    if (clean) logLine(`[asr] ${key || '语音'} → ${clean.slice(0, 40)}${clean.length > 40 ? '…' : ''}`);
    return clean || null;
  }

  return { transcribe, config: cfg };
}

export default createVoiceAsr;