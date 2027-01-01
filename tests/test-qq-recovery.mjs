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

function makeEnv({ dataDir, snow, config }) {
  const fakeDsh = {
    prompts: [],
    async ensureSession({ sessionId }) { return sessionId; },
    async prompt(sessionId, text) { this.prompts.push({ sessionId, text }); return { accepted: true }; },
    onSessionEvent() { return () => {}; },
  };
  const qq = createQQModule({ snowlumaAdapter: snow, dshAdapter: fakeDsh });
  const tools = new Map();
  const fakeCtx = {
    tools: { register(tool) { tools.set(tool.name, tool); return () => tools.delete(tool.name); } },
    on() { return () => {}; },
    workspaceController: {},
  };
  const core = createUnifiedCore({ ctx: fakeCtx, config, dataDir, modules: [qq] });
  return { core, qq, fakeDsh, tools };
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'surfcore-unified-recovery-'));
try {
  // ---- 1. 启动恢复 + pending 超时 ----
  {
    const snow = {
      started: false,
      async start() { this.started = true; return true; },
      stop() { this.started = false; },
      status() { return { connected: this.started }; },
      async sendPrivate() { return { message_id: 1 }; },
      async sendGroup() { return { message_id: 2 }; },
    };
    const env = makeEnv({
      dataDir: path.join(tmp, 'boot'),
      snow,
      config: normalizeConfig({ qq: { allowPrivate: ['1001'], agentPreset: '' } }),
    });
    const rowP = env.core.state.insertInbox({ dedupeKey: 'boot|p', key: 'private:1001', messageId: 'boot-p', payload: { text: 'boot processing' } });
    env.core.state.updateInbox(rowP.id, { state: 'processing', attempts: 0 });
    const rowA = env.core.state.insertInbox({ dedupeKey: 'boot|a', key: 'private:1001', messageId: 'boot-a', payload: { text: 'boot awaiting' } });
    env.core.state.updateInbox(rowA.id, { state: 'awaiting_reply', attempts: 0 });
    const rowOld = env.core.state.insertInbox({ dedupeKey: 'boot|old', key: 'private:1001', messageId: 'boot-old', payload: { text: 'boot old' } });
    env.core.state.updateInbox(rowOld.id, { state: 'awaiting_reply', attempts: 0 });
    env.core.state.db.prepare('UPDATE messages SET updated_at = ? WHERE id = ?').run(Date.now() - 8 * 3600 * 1000, rowOld.id);

    await env.core.start();
    assert.equal(env.core.state.getInbox(rowP.id).state, 'received', 'stale processing must be requeued on boot');
    assert.equal(env.core.state.getInbox(rowA.id).state, 'received', 'stale awaiting_reply must be requeued on boot');
    assert.equal(env.core.state.getInbox(rowP.id).attempts, 1);
    assert.equal(env.core.state.getInbox(rowOld.id).state, 'error', 'old awaiting rows must not be re-delivered');

    assert.ok(await waitFor(() => env.fakeDsh.prompts.length >= 1), 'recovered rows should be delivered');
    assert.equal(env.qq._testing.pending.size, 1, 'one turn should be pending');
    const entry = [...env.qq._testing.pending.values()][0];
    entry.touchedAt = Date.now() - 25 * 60 * 1000;
    assert.equal(env.qq._testing.reapStalePending(), 1, 'stale pending should be reaped');
    assert.equal(env.qq._testing.pending.size, 0);
    const requeued = env.core.state.getInbox(entry.inboxId);
    assert.equal(requeued.state, 'received', 'timed-out turn inbox should be requeued');
    assert.equal(requeued.attempts, 2);
    await env.core.stop();
  }

  // ---- 2. 出站不确定失败不重试 + 失败回收 inbox + 同会话顺序 ----
  {
    const snow = {
      started: false, sent: [], failedOnce: false,
      async start() { this.started = true; return true; },
      stop() { this.started = false; },
      status() { return { connected: this.started }; },
      async sendPrivate(userId, text) {
        if (text === 'amb') {
          const error = new Error('SnowLuma request timed out');
          error.name = 'SnowLumaTimeoutError';
          throw error;
        }
        if (text === 'first' && !this.failedOnce) {
          this.failedOnce = true;
          throw new Error('SnowLuma API failed: retcode 100');
        }
        this.sent.push({ userId, text });
        return { message_id: 900 + this.sent.length };
      },
      async sendGroup() { return { message_id: 2 }; },
    };
    const env = makeEnv({
      dataDir: path.join(tmp, 'outbox'),
      snow,
      config: normalizeConfig({ qq: { allowPrivate: ['1001'], agentPreset: '' } }),
    });
    await env.core.start();
    assert.ok(await waitFor(() => env.tools.size === 14), 'tools should register');

    const ins = env.core.state.insertInbox({ dedupeKey: 'amb|1', key: 'private:1001', messageId: 'amb1', payload: { text: 'x' } });
    env.core.state.updateInbox(ins.id, { state: 'awaiting_send', attempts: 0 });
    env.qq._testing.enqueueOutbox('private:1001', 'amb', { idempotencyKey: 'amb-1', inboxId: ins.id });
    await env.qq._testing.flushOutbox();
    const ambRow = env.core.state.db.prepare("SELECT * FROM outbox WHERE idempotency_key = 'amb-1'").get();
    assert.equal(ambRow.state, 'failed', 'ambiguous timeout must not be retried');
    assert.equal(ambRow.attempts, 1);
    assert.match(String(ambRow.error), /^uncertain:/);
    assert.equal(env.core.state.getInbox(ins.id).state, 'error', 'failed outbox must not leave inbox in awaiting_send');

    // 同会话顺序：前一条失败重试时，后一条不能被提前发出。
    env.qq._testing.enqueueOutbox('private:1001', 'first', { idempotencyKey: 'ord-1' });
    env.qq._testing.enqueueOutbox('private:1001', 'second', { idempotencyKey: 'ord-2' });
    await env.qq._testing.flushOutbox();
    const ord1 = env.core.state.db.prepare("SELECT * FROM outbox WHERE idempotency_key = 'ord-1'").get();
    const ord2 = env.core.state.db.prepare("SELECT * FROM outbox WHERE idempotency_key = 'ord-2'").get();
    assert.equal(ord1.state, 'queued');
    assert.equal(ord1.attempts, 1);
    assert.equal(ord2.state, 'queued');
    assert.ok(Number(ord2.next_at) >= Number(ord1.next_at), 'later row must wait for earlier retry');
    assert.deepEqual(snow.sent.map((x) => x.text), [], 'second must not jump the queue');
    await sleep(1150);
    await env.qq._testing.flushOutbox();
    assert.deepEqual(snow.sent.map((x) => x.text), ['first', 'second'], 'order must be preserved after retry');

    // 稳定幂等键：同一轮同一个 tool call 重试只入队一条；不同 call 仍是两条。
    env.qq._testing.onSnowEvent({
      post_type: 'message', message_type: 'private', self_id: 999, user_id: 1001, message_id: 9100,
      message: [{ type: 'text', data: { text: '幂等测试' } }], time: 1,
    });
    assert.ok(await waitFor(() => env.fakeDsh.prompts.length === 1), 'message should be delivered');
    const sessionId = env.fakeDsh.prompts[0].sessionId;
    const a1 = env.core.qq.sendFromSession(sessionId, 'same', { toolCallId: 'call-A' });
    const a2 = env.core.qq.sendFromSession(sessionId, 'same', { toolCallId: 'call-A' });
    const b1 = env.core.qq.sendFromSession(sessionId, 'same', { toolCallId: 'call-B' });
    assert.equal(a1.id, a2.id, 'same call retry must reuse the same outbox row');
    assert.notEqual(a1.id, b1.id, 'different call id must be a new row');
    const sameCount = env.core.state.db.prepare("SELECT COUNT(*) AS n FROM outbox WHERE key = 'private:1001' AND json_extract(payload, '$.text') = 'same'").get().n;
    assert.equal(sameCount, 2);

    // listOutbox 最近优先。
    const l1 = env.core.state.enqueueOutbox({ idempotencyKey: 'l1', key: 'private:1001', kind: 'text', payload: { text: 'l1' } });
    const l2 = env.core.state.enqueueOutbox({ idempotencyKey: 'l2', key: 'private:1001', kind: 'text', payload: { text: 'l2' } });
    const l3 = env.core.state.enqueueOutbox({ idempotencyKey: 'l3', key: 'private:1001', kind: 'text', payload: { text: 'l3' } });
    for (const o of [l1, l2, l3]) env.core.state.updateOutbox(o.id, { state: 'sent', attempts: 0, externalId: 'x' });
    const recent = env.core.state.listOutbox('sent', 2);
    assert.deepEqual(recent.map((r) => r.idempotency_key), ['l3', 'l2'], 'listOutbox must return the newest rows');
    await env.core.stop();
  }

  console.log('qq recovery/outbox test OK');
} finally {
  try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); } catch {}
}
