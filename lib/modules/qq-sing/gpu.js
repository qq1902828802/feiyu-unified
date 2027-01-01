// QQ 唱歌：显卡空闲显存检查。nvidia-smi 不可用时返回 null（跳过检查，沿用旧行为）。
import { execFileSync } from 'node:child_process';

export function gpuFreeMib() {
  try {
    const out = execFileSync('nvidia-smi', ['--query-gpu=memory.free', '--format=csv,noheader,nounits'], { encoding: 'utf8', timeout: 8000, windowsHide: true });
    const vals = String(out).split(/\r?\n/).map((s) => s.trim()).filter((s) => s !== '').map(Number).filter((n) => Number.isFinite(n));
    return vals.length ? Math.min(...vals) : null;
  } catch { return null; }
}

/** 卸载本机 ollama 里的向量记忆模型（如 bge-m3），给唱歌腾显存；只允许本机地址，失败静默。 */
export async function unloadOllamaEmbedding({ serviceUrl = '', model = '' } = {}) {
  const url = String(serviceUrl || 'http://127.0.0.1:11434').trim();
  if (!/^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?(\/|$)/i.test(url)) return false;
  const base = url.replace(/\/+$/, '').replace(/\/v1$/, '');
  const name = String(model || 'bge-m3').trim();
  if (!name) return false;
  try {
    // 先看它是否加载着：没加载就别为了卸载而先加载一遍。
    const ps = await fetch(`${base}/api/ps`, { signal: AbortSignal.timeout(2000) }).then((r) => r.json()).catch(() => null);
    if (ps && Array.isArray(ps.models) && !ps.models.some((m) => String(m.name || m.model || '').startsWith(name))) return false;
    // bge-m3 是 embedding 模型，/api/generate 会报 does not support generate；用 /api/embed + keep_alive:0。
    const res = await fetch(`${base}/api/embed`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ model: name, input: ['x'], keep_alive: 0 }),
      signal: AbortSignal.timeout(3000),
    });
    return res.ok;
  } catch { return false; }
}
