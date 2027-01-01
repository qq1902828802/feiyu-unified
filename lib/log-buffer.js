const MAX = 500;
const lines = [];

export function recordLog(message) {
  const line = `${new Date().toISOString()} ${String(message ?? '')}`;
  lines.push(line);
  if (lines.length > MAX) lines.splice(0, lines.length - MAX);
  return line;
}

export function getLogs(limit = 200) {
  const n = Math.max(1, Math.min(MAX, Number(limit) || 200));
  return lines.slice(-n);
}
