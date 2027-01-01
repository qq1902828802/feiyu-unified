// QQ 唱歌 HTTP 接口：从 lib/api.js 抽出，路径/状态码/响应体与旧版逐字一致。
import { parseVolumeDb } from '../audio-gain.js';
import { saveConfig } from '../config.js';

export async function handleSingRoutes({ req, res, path, core, sendJson, readJsonBody }) {
  const P = '/dsh-surfcore-unified/api/sing';
  if (req.method === 'GET' && path === `${P}/voices`) {
    const sing = core.qq?.sing;
    if (!sing?.voices) { sendJson(res, 404, { ok: false, error: '唱歌模块未启用' }); return true; }
    try { sendJson(res, 200, sing.voices()); }
    catch (error) { sendJson(res, 500, { ok: false, error: String(error?.message ?? error) }); }
    return true;
  }
  if (req.method === 'POST' && path === `${P}/voice`) {
    const sing = core.qq?.sing;
    if (!sing?.setVoice) { sendJson(res, 404, { ok: false, error: '唱歌模块未启用' }); return true; }
    let body;
    try { body = await readJsonBody(req); } catch (error) { sendJson(res, 400, { ok: false, error: String(error?.message ?? error) }); return true; }
    try { sendJson(res, 200, await sing.setVoice(String(body?.voice || ''))); }
    catch (error) { sendJson(res, 400, { ok: false, error: String(error?.message ?? error) }); }
    return true;
  }
  if (req.method === 'POST' && path === `${P}/preview`) {
    const sing = core.qq?.sing;
    if (!sing?.preview) { sendJson(res, 404, { ok: false, error: '唱歌模块未启用' }); return true; }
    let body;
    try { body = await readJsonBody(req); } catch (error) { sendJson(res, 400, { ok: false, error: String(error?.message ?? error) }); return true; }
    try { sendJson(res, 200, sing.preview(String(body?.voice || ''), { raw: true })); }
    catch (error) { sendJson(res, 400, { ok: false, error: String(error?.message ?? error) }); }
    return true;
  }
  if (req.method === 'POST' && path === `${P}/volume`) {
    let body;
    try { body = await readJsonBody(req); } catch (error) { sendJson(res, 400, { ok: false, error: String(error?.message ?? error) }); return true; }
    const db = parseVolumeDb(body?.volumeDb);
    if (!Number.isFinite(db)) { sendJson(res, 400, { ok: false, error: 'volumeDb 需在 -12 ~ 12 之间（步进 0.5 dB）' }); return true; }
    core.config.advanced ??= {};
    core.config.advanced.socialV2 ??= {};
    core.config.advanced.socialV2.sing ??= {};
    core.config.advanced.socialV2.sing.volumeDb = db;
    saveConfig(core.dataDir, core.config);
    sendJson(res, 200, { ok: true, volumeDb: db });
    return true;
  }
  return false;
}
