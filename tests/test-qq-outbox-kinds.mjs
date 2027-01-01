import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { createUnifiedCore } from '../lib/core.js';
import { normalizeConfig } from '../lib/config.js';
import { createQQModule } from '../lib/modules/qq.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(fn, timeout = 3000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if (await fn()) return true;
    await sleep(20);
  }
  return false;
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'surfcore-unified-kinds-'));
let core = null;
try {
  const dataDir = path.join(tmp, 'data');
  const imgDir = path.join(dataDir, 'agents', 'doubao-images');
  fs.mkdirSync(imgDir, { recursive: true });
  const imgFile = path.join(imgDir, 'paint.png');
  fs.writeFileSync(imgFile, Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4]));
  fs.writeFileSync(path.join(dataDir, 'stickers.json'), JSON.stringify([
    { no: 1, id: 'stk1', url: 'https://example.com/s.png', md5: '', desc: '测试表情', usage: '', emotion: '', content: '', keywords: [], tags: [], useCount: 0 },
  ]));

  const fakeSnow = {
    started: false, sent: [], pokeSent: [], requests: [],
    async start() { this.started = true; return true; },
    stop() { this.started = false; },
    status() { return { connected: this.started }; },
    async sendPrivate(userId, text) { this.sent.push({ userId, text }); return { message_id: 1 }; },
    async sendGroup() { return { message_id: 2 }; },
    async sendPrivatePoke(userId) { this.pokeSent.push({ kind: 'private', userId }); return {}; },
    async sendGroupPoke(groupId, userId) { this.pokeSent.push({ kind: 'group', groupId, userId }); return {}; },
    async request(action, params) { this.requests.push({ action, params }); return { message_id: 700 + this.requests.length }; },
  };
  const fakeDsh = {
    prompts: [],
    async ensureSession({ sessionId }) { return sessionId; },
    async prompt(sessionId, text) { this.prompts.push({ sessionId, text }); return { accepted: true }; },
    onSessionEvent() { return () => {}; },
  };
  const qq = createQQModule({ snowlumaAdapter: fakeSnow, dshAdapter: fakeDsh });
  const tools = new Map();
  const fakeCtx = {
    tools: { register(tool) { tools.set(tool.name, tool); return () => tools.delete(tool.name); } },
    on() { return () => {}; },
    workspaceController: {},
  };
  core = createUnifiedCore({ ctx: fakeCtx, config: normalizeConfig({ qq: { allowPrivate: ['1001'], agentPreset: '' } }), dataDir, modules: [qq] });
  await core.start();
  assert.ok(await waitFor(() => tools.size === 14), 'tools should register');

  qq._testing.onSnowEvent({
    post_type: 'message', message_type: 'private', self_id: 999, user_id: 1001, message_id: 9901,
    message: [{ type: 'text', data: { text: '来点动作' } }], time: 1,
  });
  assert.ok(await waitFor(() => fakeDsh.prompts.length === 1), 'message should be delivered');
  const sessionId = fakeDsh.prompts[0].sessionId;
  const exec = { agent: { id: sessionId }, callId: 'call-1' };

  // poke 走 outbox
  assert.equal(await tools.get('qq_control').execute({ method: 'qq_send_poke' }, exec), '已拍一拍');
  assert.equal(fakeSnow.pokeSent.length, 1);
  assert.equal(fakeSnow.pokeSent[0].userId, '1001');
  const pokeRow = core.state.db.prepare("SELECT * FROM outbox WHERE kind = 'poke'").get();
  assert.equal(pokeRow.state, 'sent');
  // 同一 call 重试不重复拍
  await tools.get('qq_control').execute({ method: 'qq_send_poke' }, exec);
  assert.equal(fakeSnow.pokeSent.length, 1, 'same call retry must not poke twice');

  // sticker 走 outbox
  assert.equal(await tools.get('qq_sticker').execute({ method: 'qq_send_sticker', stickerId: '1' }, exec), '已发送表情');
  assert.equal(fakeSnow.requests.length, 1);
  assert.equal(fakeSnow.requests[0].action, 'send_private_msg');
  assert.equal(fakeSnow.requests[0].params.message[0].data.file, 'https://example.com/s.png');
  const stickerRow = core.state.db.prepare("SELECT * FROM outbox WHERE kind = 'sticker'").get();
  assert.equal(stickerRow.state, 'sent');

  // image 走 outbox，且同一 call 重试幂等
  const sent1 = await qq._testing.sendImagesFromSession(sessionId, [imgFile], '看图', 1, { toolCallId: 'paint-1' });
  assert.equal(sent1.ok, true);
  assert.equal(sent1.used, 1);
  assert.ok(sent1.externalId, 'image send should return external id');
  const sent2 = await qq._testing.sendImagesFromSession(sessionId, [imgFile], '看图', 1, { toolCallId: 'paint-1' });
  assert.equal(sent2.externalId, sent1.externalId, 'same call retry must reuse the same image outbox row');
  const imageRows = core.state.db.prepare("SELECT * FROM outbox WHERE kind = 'image'").all();
  assert.equal(imageRows.length, 1);
  assert.equal(imageRows[0].state, 'sent');
  const imageReq = fakeSnow.requests[1];
  assert.equal(imageReq.action, 'send_private_msg');
  assert.equal(imageReq.params.message[0].data.text, '看图');
  assert.ok(String(imageReq.params.message[1].data.file).startsWith('base64://'));

  console.log('qq outbox kinds test OK');
} finally {
  try { await core?.stop?.(); } catch {}
  try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); } catch {}
}
