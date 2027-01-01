// QQ 唱歌：所有输入/子进程输出解析都在这里，纯函数、不碰 fs/spawn。
import { ERR } from './errors.js';

export const MAX_SONG_CHARS = 80;

/** 歌名清洗：去掉控制字符与多余空白，长度封顶。命令行参数走 spawn 数组，不经 shell。 */
export function cleanSong(raw) {
  const s = String(raw ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return s.slice(0, MAX_SONG_CHARS);
}

/** B站视频地址规范化：接受 BV/av、官方视频链接或 b23.tv 短链，输出流水线认可的 https 地址。 */
export function normalizeBiliVideoUrl(raw) {
  const s = String(raw ?? '').trim();
  if (!s) return '';
  if (s.length > 2048) throw new Error(ERR.videoTooLong);
  const bv = /^BV[0-9A-Za-z]{10}$/.exec(s);
  if (bv) return `https://www.bilibili.com/video/${bv[0]}/?p=1`;
  const av = /^av([1-9][0-9]{0,19})$/i.exec(s);
  if (av) return `https://www.bilibili.com/video/av${av[1]}/?p=1`;
  const short = /^(?:https?:\/\/)?(?:www\.)?b23\.tv\/([A-Za-z0-9]{4,32})\/?$/i.exec(s);
  if (short) return `https://b23.tv/${short[1]}`;
  const m = /^(?:https?:\/\/)?(?:(?:www|m)\.)?bilibili\.com\/video\/(BV[0-9A-Za-z]{10}|av[1-9][0-9]{0,19})\/?(?:\?([^#]*))?$/i.exec(s);
  if (!m) throw new Error(ERR.videoInvalid);
  let page = 1;
  if (m[2]) {
    const pv = new URLSearchParams(m[2]).get('p');
    if (pv !== null) {
      if (!/^[1-9][0-9]{0,3}$/.test(pv)) throw new Error(ERR.videoPageInvalid);
      page = Number(pv);
    }
  }
  return `https://www.bilibili.com/video/${m[1]}/?p=${page}`;
}

/** 任务 id 白名单：cover_job.py 生成的是「月日-时分秒-6位hex」。 */
export function isSafeJobId(id) {
  return typeof id === 'string' && /^[A-Za-z0-9_-]{4,64}$/.test(id);
}

export function normalizeMode(raw) {
  const m = String(raw ?? 'full').toLowerCase();
  if (m !== 'chorus' && m !== 'full') throw new Error(ERR.modeInvalid);
  return m;
}

export function normalizeTranspose(raw) {
  const rawT = raw === undefined || raw === null || raw === '' ? 'auto' : String(raw).trim().toLowerCase();
  if (rawT === 'auto') return 'auto';
  const n = Number(rawT);
  if (!Number.isInteger(n) || n < -12 || n > 12) throw new Error(ERR.transposeInvalid);
  return n;
}

/**
 * 提交子进程 stdout 的 JSON 解析。
 * 原逻辑：取第一个 `{` 到最后一个 `}`；只有 ok===true 且 job 是安全 id 才算成功。
 * 返回 null 时由调用方抛「无法确认新点歌任务的身份」。
 */
export function parseSubmitStdout(stdout) {
  const text = String(stdout ?? '').trim();
  if (!text) return null;
  let parsed = null;
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start >= 0 && end > start) {
    try { parsed = JSON.parse(text.slice(start, end + 1)); } catch {}
  }
  if (parsed?.ok !== true || !isSafeJobId(parsed.job)) return null;
  return {
    job: parsed.job,
    queuePosition: Number.isInteger(parsed.queue_position) && parsed.queue_position > 0 ? parsed.queue_position : null,
  };
}

/**
 * 运输子进程 stdout 解析：最后一行 JSON，要求 ok 且 parts 非空。
 * delivery 只有 'file' 才走文件，其余一律当 record（沿用旧行为）。
 */
export function parseTransportStdout(stdout) {
  try {
    const j = JSON.parse(String(stdout ?? '').trim().split('\n').pop() || '');
    if (j?.ok && Array.isArray(j.parts) && j.parts.length) {
      return {
        parts: j.parts,
        delivery: j.delivery === 'file' ? 'file' : 'record',
        durationSeconds: Number(j.durationSeconds) || 0,
        loudness: j.loudness ?? null,
        voiceFormat: j.voiceFormat ?? null,
        silk: j.silk ?? null,
      };
    }
  } catch {}
  return null;
}

/** 清洗用于文件名的歌名（不是输入校验，失败返回默认值）。 */
export function fileNameFor(song, index, total) {
  const base = String(song || '翻唱').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/\s+/g, ' ').trim().slice(0, 60) || '翻唱';
  return total > 1 ? `${base}_${String(index + 1).padStart(2, '0')}.mp3` : `${base}.mp3`;
}
