// B 站只读接口封装（给 QQ 桥接的「B站记忆 / 动态同步」用）。
//
// 边界：
//   · 只读 B 站公开数据（自己的空间动态、视频公开信息），不评论、不点赞、不发私信。
//   · 凭据只从 ~/.dsh/surfcore/bili/credentials.json 读取，不写日志、不回显。
//   · 私信相关文件（dm-*.json / 私信正文）**一律不读**；本模块没有私信接口。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

export function resolveBiliPaths(home = os.homedir(), dataDir = '') {
  if (dataDir) {
    return {
      home,
      dsh: path.dirname(dataDir),
      bili: path.join(dataDir, 'bili'),
      config: path.join(dataDir, 'bili.config.json'),
      credentials: path.join(dataDir, 'bili', 'credentials.json'),
    };
  }
  return {
    home,
    dsh: path.join(home, '.dsh'),
    bili: path.join(home, '.dsh', 'surfcore', 'bili'),
    config: path.join(home, '.dsh', 'surfcore', 'bili.config.json'),
    credentials: path.join(home, '.dsh', 'surfcore', 'bili', 'credentials.json'),
  };
}

function readJson(file, fallback = null) {
  try {
    let text = fs.readFileSync(file, 'utf8');
    if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
    return JSON.parse(text);
  } catch {
    return fallback;
  }
}

/**
 * 读取 B 站账号配置与凭据。
 * 这里只读 bili.config.json 和 credentials.json，绝不触碰 dm-*.json。
 */
export function loadBiliAccount({ home = os.homedir(), dataDir = '' } = {}) {
  const p = resolveBiliPaths(home, dataDir);
  const config = readJson(p.config, {}) ?? {};
  const cred = readJson(p.credentials, {}) ?? {};
  const mid = String(config?.self?.mid ?? '').trim();
  const name = String(config?.self?.name ?? '').trim();
  const cookie = [
    cred.sessdata ? `SESSDATA=${cred.sessdata}` : '',
    cred.bili_jct ? `bili_jct=${cred.bili_jct}` : '',
    cred.buvid3 ? `buvid3=${cred.buvid3}` : '',
  ].filter(Boolean).join('; ');
  return {
    paths: p,
    config,
    cred,
    mid,
    name,
    hasCredentials: Boolean(cred.sessdata && cred.bili_jct && cred.buvid3),
    headers: {
      'user-agent': UA,
      referer: mid ? `https://space.bilibili.com/${mid}/dynamic` : 'https://www.bilibili.com/',
      ...(cookie ? { cookie } : {}),
    },
  };
}

/**
 * 把空间动态接口的一条 item 解析成桥接能用的形状。
 *
 * 2026-12-13 修：新版「图文/纯文字」动态（DYNAMIC_TYPE_DRAW）的正文不在 desc.text，
 * 而在 major.opus.summary.text 里；desc.text 只有转发型（DYNAMIC_TYPE_FORWARD）才有。
 * 以前只读 desc，导致这类动态被当成「没有文字」，QQ 群里只能发一句兜底文案。
 * （同期修：请求要带 features=itemOpusStyle，否则接口根本不返回 major.opus，见 fetchMyDynamics）
 */
export function parseDynamicItem(item) {
  const id = String(item?.id_str ?? item?.id ?? '').trim();
  const modules = item?.modules ?? {};
  const dynamic = modules?.module_dynamic ?? {};
  const author = modules?.module_author ?? {};
  const desc = dynamic?.desc ?? {};
  const major = dynamic?.major ?? {};
  const archive = major?.archive ?? {};
  const draw = major?.draw ?? {};
  const opus = major?.opus ?? {};
  // 转发型看 desc，图文/纯文字型看 opus；两路都留，谁有内容用谁
  const text = String(desc?.text ?? '').trim() || String(opus?.summary?.text ?? '').trim();
  const title = String(archive?.title ?? '').trim() || String(opus?.title ?? '').trim();
  const images = [
    ...(Array.isArray(draw?.items) ? draw.items : []),
    ...(Array.isArray(opus?.pics) ? opus.pics : []),
  ]
    .map((it) => String(it?.src ?? it?.url ?? '').trim())
    .filter(Boolean);
  return {
    id,
    type: String(item?.type ?? ''),
    pubTs: Number(author?.pub_ts ?? 0) || 0,
    pubText: String(author?.pub_time ?? '').trim(),
    text,
    bvid: String(archive?.bvid ?? '').trim(),
    title,
    images,
    url: id ? `https://t.bilibili.com/${id}` : '',
  };
}

/**
 * 拉自己空间的最新动态（只读）。
 * @returns {Promise<{ok:boolean, items:object[], why?:string}>}
 */
export async function fetchMyDynamics({ home = os.homedir(), dataDir = '', timeoutMs = 15000 } = {}) {
  const account = loadBiliAccount({ home, dataDir });
  if (!account.mid) return { ok: false, items: [], why: '配置里没有 self.mid' };
  if (!account.hasCredentials) return { ok: false, items: [], why: '缺少 B 站凭据' };
  try {
    const r = await fetch(`https://api.bilibili.com/x/polymer/web-dynamic/v1/feed/space?host_mid=${encodeURIComponent(account.mid)}&features=itemOpusStyle`, {
      headers: account.headers,
      signal: AbortSignal.timeout(timeoutMs),
    });
    const j = await r.json().catch(() => ({}));
    if (j?.code !== 0) return { ok: false, items: [], why: `feed/space code=${j?.code ?? r.status}` };
    const items = (Array.isArray(j?.data?.items) ? j.data.items : [])
      .map(parseDynamicItem)
      .filter((it) => it.id);
    return { ok: true, items };
  } catch (error) {
    return { ok: false, items: [], why: String(error?.message ?? error).slice(0, 120) };
  }
}


export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, Math.max(0, Number(ms) || 0)));
}
