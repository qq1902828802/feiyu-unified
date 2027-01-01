import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { normalizeConfig } from '../lib/config.js';
import { createApi } from '../lib/api.js';
import { MODEL_SYNC_TARGETS } from '../lib/model-sync.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'surfcore-unified-model-sync-'));
function fakeRes() {
  return { statusCode: 200, headers: {}, body: '', setHeader(k, v) { this.headers[k] = v; }, end(v = '') { this.body += v; } };
}
async function request(api, method, url, body) {
  const req = body === undefined ? {} : Readable.from([JSON.stringify(body)]);
  Object.assign(req, { method, url, headers: { host: '127.0.0.1:49741', ...(body === undefined ? {} : { 'content-type': 'application/json' }) }, socket: { remoteAddress: '127.0.0.1' } });
  const res = fakeRes();
  await api.handle(req, res);
  return { status: res.statusCode, body: JSON.parse(res.body || '{}') };
}
try {
  const core = { dataDir: tmp, config: normalizeConfig({}), ctx: { get: () => undefined }, log: () => {} };
  const api = createApi(core);

  // 初始状态
  let r = await request(api, 'GET', '/dsh-surfcore-unified/api/model-sync');
  assert.equal(r.status, 200);
  assert.equal(r.body.targets.length, MODEL_SYNC_TARGETS.length);
  assert.ok(r.body.targets.some((t) => t.id === 'qq-private'));
  assert.ok(r.body.targets.some((t) => t.id === 'diary'));
  assert.ok(r.body.targets.every((t) => !('kind' in t)), 'front/back kind labels should be removed');

  // 全部同步
  r = await request(api, 'POST', '/dsh-surfcore-unified/api/model-sync', { action: 'all', provider: 'magpie', model: 'workbuddy-ai/deepseek-v4.1-flash' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.modelSync.mode, 'all');
  assert.ok(r.body.targets.every((t) => t.enabled));
  assert.equal(core.config.modelSync.targets['qq-private'], true);
  const disk = JSON.parse(fs.readFileSync(path.join(tmp, 'config.json'), 'utf8'));
  assert.equal(disk.modelSync.provider, 'magpie');
  assert.equal(disk.modelSync.model, 'workbuddy-ai/deepseek-v4.1-flash');

  // 部分同步：只保留勾选项
  r = await request(api, 'POST', '/dsh-surfcore-unified/api/model-sync', { action: 'partial', provider: 'doubao', model: '9', targets: ['diary', 'bili'] });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.modelSync.mode, 'partial');
  assert.equal(r.body.modelSync.provider, 'doubao');
  assert.equal(r.body.targets.find((t) => t.id === 'diary').enabled, true);
  assert.equal(r.body.targets.find((t) => t.id === 'bili').enabled, true);
  assert.equal(r.body.targets.find((t) => t.id === 'qq-private').enabled, false);

  // 同步缺 provider -> 400
  r = await request(api, 'POST', '/dsh-surfcore-unified/api/model-sync', { action: 'sync', provider: '', model: '' });
  assert.equal(r.status, 400);

  // 热读：core.config.modelSync 已更新
  assert.equal(core.config.modelSync.mode, 'partial');

  // 模型下拉数据源：列表接口应返回 provider/model
  core.ctx = { get(name) { if (name === 'llm') return { listProviders: async () => [{ id: 'magpie', name: 'Magpie' }, { id: 'doubao', name: '豆包工作' }], listModels: async (p) => (p === 'magpie' ? [{ id: 'group/never-stuck', name: '永不卡住' }, { id: 'm1', name: 'M1' }] : [{ id: '9', name: '豆包' }]) }; return undefined; }, llm: null };
  r = await request(api, 'GET', '/dsh-surfcore-unified/api/models');
  assert.equal(r.status, 200);
  assert.equal(r.body.providers.length, 2);
  assert.equal(r.body.providers[0].id, 'magpie');
  assert.equal(r.body.models.magpie.some((m) => m.id === 'group/never-stuck'), true);
  assert.equal(r.body.models.doubao[0].id, '9');
  // 当前保存值不在列表时兜底加入
  core.config.modelSync.provider = 'custom';
  core.config.modelSync.model = 'x';
  r = await request(api, 'GET', '/dsh-surfcore-unified/api/models');
  assert.equal(r.body.providers.some((p) => p.id === 'custom'), true);
  assert.equal(r.body.models.custom[0].id, 'x');
  console.log('model-sync API test OK');
} finally { fs.rmSync(tmp, { recursive: true, force: true }); }
