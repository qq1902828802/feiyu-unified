import fs from 'node:fs';
import path from 'node:path';

const MAX = 500;
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_ROTATIONS = 4; // 当前文件 + .1 ~ .4，共 5 份
const lines = [];
let logDir = '';
let currentFile = '';
let currentDay = '';
let currentSize = 0;

const oneLine = (value) => String(value ?? '').replace(/\r?\n/g, ' ⏎ ');

function dayKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}${m}${d}`;
}

/** 配置持久日志目录（<dataDir>/logs）；不配置（或目录建不起来）时只保留内存日志。 */
export function configureLogFile(dataDir) {
  const dir = path.join(String(dataDir || ''), 'logs');
  logDir = dir;
  currentFile = '';
  currentDay = '';
  currentSize = 0;
  if (!dataDir) { logDir = ''; return; }
  try { fs.mkdirSync(dir, { recursive: true }); } catch { logDir = ''; }
}

export function logFilePath() {
  if (!logDir) return '';
  return path.join(logDir, `plugin-${dayKey()}.log`);
}

function rotateFile(file) {
  try {
    for (let i = MAX_ROTATIONS; i >= 1; i -= 1) {
      const from = i === 1 ? file : `${file}.${i - 1}`;
      const to = `${file}.${i}`;
      if (i === MAX_ROTATIONS) { try { fs.rmSync(to, { force: true }); } catch {} }
      if (!fs.existsSync(from)) continue;
      try { fs.renameSync(from, to); } catch {}
    }
  } catch {}
}

function appendToFile(line) {
  if (!logDir) return;
  try {
    const day = dayKey();
    const file = path.join(logDir, `plugin-${day}.log`);
    if (file !== currentFile || day !== currentDay) {
      currentFile = file;
      currentDay = day;
      currentSize = fs.existsSync(file) ? fs.statSync(file).size : 0;
    }
    const bytes = Buffer.byteLength(`${line}\n`, 'utf8');
    if (currentSize > 0 && currentSize + bytes > MAX_FILE_BYTES) {
      rotateFile(file);
      currentSize = 0;
    }
    fs.appendFileSync(file, `${line}\n`, 'utf8');
    currentSize += bytes;
  } catch { /* 落盘失败不影响主流程 */ }
}

export function recordLog(message) {
  const line = `${new Date().toISOString()} ${oneLine(message)}`;
  lines.push(line);
  if (lines.length > MAX) lines.splice(0, lines.length - MAX);
  appendToFile(line);
  return line;
}

function readTail(file, limit) {
  try {
    if (!fs.existsSync(file)) return [];
    const stat = fs.statSync(file);
    if (!stat.size) return [];
    const maxBytes = Math.min(stat.size, Math.max(64 * 1024, limit * 400));
    const start = Math.max(0, stat.size - maxBytes);
    const fd = fs.openSync(file, 'r');
    const buf = Buffer.alloc(stat.size - start);
    try { fs.readSync(fd, buf, 0, buf.length, start); } finally { fs.closeSync(fd); }
    let text = buf.toString('utf8');
    if (start > 0) { const i = text.indexOf('\n'); if (i >= 0) text = text.slice(i + 1); }
    return text.split(/\r?\n/).filter(Boolean).slice(-limit);
  } catch { return []; }
}

/** 合并内存 + 当日日志文件尾部，按时间排序取最后 limit 行。 */
export function getLogs(limit = 200) {
  const n = Math.max(1, Math.min(MAX, Number(limit) || 200));
  const file = currentFile || logFilePath();
  const fileLines = file ? readTail(file, n) : [];
  const mem = lines.slice(-n);
  if (!fileLines.length) return mem;
  const merged = [...fileLines];
  const seen = new Set(fileLines);
  for (const line of mem) if (!seen.has(line)) merged.push(line);
  merged.sort();
  return merged.slice(-n);
}

const ERROR_RE = /\b(error|failed|failure|fatal|timeout|timed out|ECONNREFUSED|unavailable)\b|错误|失败|异常|超时|不可用|连不上|崩溃/i;

/** 最近错误摘要：从合并后的日志里筛出错误/失败/超时行。 */
export function getRecentErrors(limit = 20) {
  const n = Math.max(1, Math.min(MAX, Number(limit) || 20));
  return getLogs(MAX).filter((line) => ERROR_RE.test(line)).slice(-n);
}

/** 日志文件信息（诊断页/体检展示用）。 */
export function getLogInfo() {
  const file = logFilePath();
  let size = 0;
  try { if (file && fs.existsSync(file)) size = fs.statSync(file).size; } catch {}
  const rotated = [];
  if (file) {
    for (let i = 1; i <= MAX_ROTATIONS; i += 1) {
      const p = `${file}.${i}`;
      try { if (fs.existsSync(p)) rotated.push({ file: p, size: fs.statSync(p).size }); } catch {}
    }
  }
  return { dir: logDir, file, size, maxFileBytes: MAX_FILE_BYTES, maxFiles: MAX_ROTATIONS + 1, rotated };
}
