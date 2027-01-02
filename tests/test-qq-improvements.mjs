import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { createUnifiedCore } from '../lib/core.js';
import { normalizeConfig } from '../lib/config.js';
import { createQQModule, recentConversationMessages, buildImageBlocks } from '../lib/modules/qq.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(fn, timeout = 4000) {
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

function makeSnow() {
  return {
    started: false,
    async start() { this.started = true; return true; },
    stop() { this.started = false; },
    status() { return { connected: this.started }; },
    async sendPrivate() { return { message_id: 1 }; },
    async sendGroup() { return { message_id: 2 }; },
  };
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'surfcore-unified-improvements-'));
try {
  // ---- 1. 队头阻塞：会话 A 忙时，会话 B 仍能收到消息 ----
  {
    const env = makeEnv({
      dataDir: path.join(tmp, 'hol'),
      snow: makeSnow(),
      config: normalizeConfig({ qq: { allowPrivate: ['1001', '1002'], agentPreset: '' } }),
    });
    await env.core.start();
    assert.ok(await waitFor(() => env.tools.size === 14), 'tools should register');
    env.qq._testing.onSnowEvent({
      post_type: 'message', message_type: 'private', self_id: 999, user_id: 1001, message_id: 8101,
      message: [{ type: 'text', data: { text: '会话 A' } }], time: 1,
    });
    assert.ok(await waitFor(() => env.fakeDsh.prompts.length === 1), 'session A should be delivered');
    env.qq._testing.onSnowEvent({
      post_type: 'message', message_type: 'private', self_id: 999, user_id: 1002, message_id: 8102,
      message: [{ type: 'text', data: { text: '会话 B' } }], time: 1,
    });
    assert.ok(await waitFor(() => env.fakeDsh.prompts.length === 2), 'session B must not be blocked by busy session A');
    assert.match(String(env.fakeDsh.prompts[1].text), /会话 B/);
    await env.core.stop();
  }

  // ---- 2. 最近消息按会话查询（全局超过 200 条也不丢安静会话）----
  {
    const env = makeEnv({
      dataDir: path.join(tmp, 'recent'),
      snow: makeSnow(),
      config: normalizeConfig({ qq: { allowPrivate: ['1002'], agentPreset: '' } }),
    });
    await env.core.start();
    env.core.state.enqueueOutbox({ idempotencyKey: 'quiet-old', key: 'private:1002', kind: 'text', payload: { text: '安静会话里说过的话' } });
    const quiet = env.core.state.db.prepare("SELECT id FROM outbox WHERE idempotency_key='quiet-old'").get();
    env.core.state.updateOutbox(quiet.id, { state: 'sent', externalId: '1' });
    for (let i = 0; i < 260; i += 1) {
      const r = env.core.state.enqueueOutbox({ idempotencyKey: `noise-${i}`, key: 'group:8888', kind: 'text', payload: { text: `noise ${i}` } });
      env.core.state.updateOutbox(r.id, { state: 'sent', externalId: String(100 + i) });
    }
    const recent = recentConversationMessages(env.core, 'private:1002', 10);
    assert.ok(recent.some((m) => String(m.text).includes('安静会话里说过的话')), 'quiet conversation recent messages must not be lost');
    assert.ok(env.core.state.listOutboxByKey('private:1002', 'sent', 10).length >= 1);
    await env.core.stop();
  }

  // ---- 3. 表情包按内容挑候选 + includeInPrompt 开关 ----
  {
    const dataDir = path.join(tmp, 'stickers');
    fs.mkdirSync(dataDir, { recursive: true });
    fs.writeFileSync(path.join(dataDir, 'stickers.json'), JSON.stringify([
      { no: 1, desc: '生气指人', usage: '生气时用', keywords: ['生气', '骂'], emotion: 'angry', useCount: 0 },
      { no: 2, desc: '开心跳舞', usage: '开心时用', keywords: ['开心'], emotion: 'happy', useCount: 0 },
    ]));
    const env = makeEnv({
      dataDir,
      snow: makeSnow(),
      config: normalizeConfig({
        qq: { allowPrivate: ['1001', '1003'], agentPreset: '' },
        advanced: { socialV2: { sticker: { enabled: true, includeInPrompt: true, promptMaxStickers: 1, matchEveryNWakes: 1, match: { topK: 1, minScore: 0.2 } } } },
      }),
    });
    await env.core.start();
    assert.ok(await waitFor(() => env.tools.size === 14));
    env.qq._testing.onSnowEvent({
      post_type: 'message', message_type: 'private', self_id: 999, user_id: 1001, message_id: 8201,
      message: [{ type: 'text', data: { text: '我生气了' } }], time: 1,
    });
    assert.ok(await waitFor(() => env.fakeDsh.prompts.length === 1));
    const prompt = String(env.fakeDsh.prompts[0].text);
    assert.match(prompt, /生气指人/);
    assert.ok(!prompt.includes('开心跳舞'), 'unrelated sticker should not be injected');
    // 关闭 includeInPrompt 后不再注入
    env.core.config.advanced.socialV2.sticker.includeInPrompt = false;
    env.qq._testing.onSnowEvent({
      post_type: 'message', message_type: 'private', self_id: 999, user_id: 1003, message_id: 8202,
      message: [{ type: 'text', data: { text: '我很生气' } }], time: 1,
    });
    assert.ok(await waitFor(() => env.fakeDsh.prompts.length === 2));
    assert.ok(!String(env.fakeDsh.prompts[1].text).includes('生气指人'));
    await env.core.stop();
  }

  // ---- 4. 向量召回限时 2 秒 + 关键词兜底 ----
  {
    const env = makeEnv({
      dataDir: path.join(tmp, 'vector'),
      snow: makeSnow(),
      config: normalizeConfig({ qq: { allowPrivate: ['1001'], agentPreset: '' } }),
    });
    await env.core.start();
    assert.ok(await waitFor(() => env.tools.size === 14));
    env.core.memory = {
      getPersonaText: () => '',
      getMemoryPrompt: () => '',
      getHighlightsPrompt: () => '',
      getAlignmentText: () => '',
      vectorRecallAsync: () => new Promise(() => {}),
      getVectorRecall: () => '- 关键词兜底记忆',
    };
    const startedAt = Date.now();
    env.qq._testing.onSnowEvent({
      post_type: 'message', message_type: 'private', self_id: 999, user_id: 1001, message_id: 8301,
      message: [{ type: 'text', data: { text: '还记得吗' } }], time: 1,
    });
    assert.ok(await waitFor(() => env.fakeDsh.prompts.length === 1, 5000), 'message should still be delivered after recall timeout');
    assert.ok(Date.now() - startedAt < 4500, 'recall timeout should not block 60s');
    assert.match(String(env.fakeDsh.prompts[0].text), /关键词兜底记忆/);
    await env.core.stop();
  }

  // ---- 5. 图片并行下载 ----
  {
    const origFetch = globalThis.fetch;
    let inFlight = 0;
    let maxInFlight = 0;
    globalThis.fetch = async () => {
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await sleep(60);
      inFlight -= 1;
      return { ok: true, headers: { get: () => 'image/png' }, arrayBuffer: async () => new Uint8Array([0x89, 0x50, 0x4e, 0x47]) };
    };
    try {
      const core = {
        ctx: { get: (name) => (name === 'attachments' ? { saveImage: async ({ data, mediaType }) => ({ id: 'img', mediaType, size: data.length }) } : null) },
        config: { advanced: { socialV2: { media: { maxCount: 3, maxBytes: 1024 * 1024, maxPixels: 0 } } } },
      };
      const blocks = await buildImageBlocks(core, ['https://x/1.png', 'https://x/2.png', 'https://x/3.png']);
      assert.equal(blocks.length, 3);
      assert.ok(maxInFlight >= 2, 'images should be fetched in parallel');
    } finally {
      globalThis.fetch = origFetch;
    }
  }

  // ---- 6. 统一无聊机制 ----
  {
    const env = makeEnv({
      dataDir: path.join(tmp, 'boredom'),
      snow: makeSnow(),
      config: normalizeConfig({
        qq: { allowPrivate: ['1001'], ownerQQ: '1001', agentPreset: '' },
        advanced: {
          socialV2: { conversation: { mode: 'free' }, proactive: { enabled: true, idleThresholdMs: 1, probability: 1 } },
          doubaoChat: { enabled: true },
          purpose: { enabled: false },
          boredom: { dailyMax: 8, gapMinMs: 60000, gapMaxMs: 60000, weights: { proactive: 100, purpose: 0, doubao: 0 }, quietStart: '00:00', quietEnd: '00:01' },
        },
      }),
    });
    await env.core.start();
    assert.ok(await waitFor(() => env.tools.size === 14));
    env.core.state.setConversation('private:1001', { sessionId: 'session-boredom-1', preset: '', lastTurn: null, data: {} });
    env.core.state.db.prepare('UPDATE conversations SET updated_at = ? WHERE key = ?').run(1000, 'private:1001');
    const oldMsg = env.core.state.insertInbox({ dedupeKey: 'boredom-old', key: 'private:1001', messageId: 'old', payload: { text: '在吗', senderName: '主人' } });
    env.core.state.db.prepare('UPDATE messages SET created_at = ? WHERE id = ?').run(1000, oldMsg.id);
    assert.equal(await env.qq._testing.boredomTick(), true, 'boredom should trigger a proactive action');
    assert.match(String(env.fakeDsh.prompts.at(-1).text), /【主动搭话提醒/);
    const st = env.core.state.kvGet('qq:boredom:state', {});
    assert.equal(st.count, 1);
    assert.ok(Number(st.nextAt) > Date.now(), 'shared nextAt should be set');
    // 她自己 pending 时不触发
    assert.equal(await env.qq._testing.boredomTick(), false, 'pending turn must block boredom');
    // 每日 8 次用完后不触发
    env.qq._testing.pending.clear();
    env.core.state.kvSet('qq:boredom:state', { day: st.day, count: 8, nextAt: 0, lastAt: 0 });
    assert.equal(await env.qq._testing.boredomTick(), false, 'daily max must block');
    // 安静时段禁止 QQ 动作，但允许找豆包
    env.core.state.kvSet('qq:boredom:state', { day: st.day, count: 0, nextAt: 0, lastAt: 0 });
    env.core.config.advanced.boredom.quietStart = '00:00';
    env.core.config.advanced.boredom.quietEnd = '23:59';
    assert.equal(await env.qq._testing.boredomTick(), false, 'quiet hours must block QQ actions');
    env.core.config.advanced.boredom.weights = { proactive: 0, purpose: 0, doubao: 100 };
    env.core.state.kvSet('qq:proactive:lastAt', 0);
    assert.equal(await env.qq._testing.boredomTick(), true, 'doubao action should be allowed in quiet hours');
    assert.match(String(env.fakeDsh.prompts.at(-1).text), /【豆包闲聊】/);
    assert.equal(Number(env.core.state.kvGet('qq:doubaoChat:nextAt', 0)) || 0, 0, 'no 2h doubao cooldown');
    // 旧主动搭话开关关闭时，只要无聊总开关开着，豆包动作仍可触发（解耦）
    env.qq._testing.doubaoChatPending.clear();
    env.core.config.advanced.socialV2.proactive.enabled = false;
    env.core.config.advanced.boredom.enabled = true;
    env.core.state.kvSet('qq:boredom:state', { day: st.day, count: 0, nextAt: 0, lastAt: 0 });
    env.core.state.kvSet('qq:proactive:lastAt', 0);
    env.core.state.kvSet('qq:doubaoChat:lastAt', 0);
    assert.equal(await env.qq._testing.boredomTick(), true, 'boredom master switch should be independent of old proactive switch');
    // 总开关关闭时全部不触发
    env.qq._testing.doubaoChatPending.clear();
    env.qq._testing.pending.clear();
    env.core.config.advanced.boredom.enabled = false;
    env.core.state.kvSet('qq:boredom:state', { day: st.day, count: 0, nextAt: 0, lastAt: 0 });
    assert.equal(await env.qq._testing.boredomTick(), false, 'boredom.enabled=false must stop all actions');
    // 自由发挥概率：1 = 必选自由发挥；0 = 必选模板
    const prevRandom = Math.random;
    Math.random = () => 0;
    assert.equal(env.qq._testing.choosePurpose('group', '', [], true, 1), env.qq._testing.FREEFORM_PURPOSE);
    assert.equal(env.qq._testing.chooseDoubaoTopic(1).freeform, true);
    Math.random = () => 0.99;
    const pickedPurpose = env.qq._testing.choosePurpose('group', '', [], true, 0);
    assert.ok(pickedPurpose && pickedPurpose !== env.qq._testing.FREEFORM_PURPOSE);
    const pickedTopic = env.qq._testing.chooseDoubaoTopic(0);
    assert.equal(pickedTopic.freeform, false);
    assert.ok(env.qq._testing.DOUBAO_TOPICS.includes(pickedTopic.topic));
    Math.random = prevRandom;
    await env.core.stop();
  }

  // ---- 7. 保守/静默群不触发无聊机制，也不计入 15 分钟空闲判断 ----
  {
    const env = makeEnv({
      dataDir: path.join(tmp, 'boredom-scope'),
      snow: makeSnow(),
      config: normalizeConfig({
        qq: { allowPrivate: ['1001'], allowGroups: ['2001', '2002', '2003'], ownerQQ: '1001', agentPreset: '' },
        advanced: {
          socialV2: {
            conversation: { mode: 'free', perGroup: { 2001: 'conservative', 2002: 'silent' } },
            proactive: { enabled: true },
            conservative: { probability: 0, fishGuard: { enabled: false }, tokenGuardEnabled: false },
          },
          doubaoChat: { enabled: false },
          purpose: { enabled: false },
          boredom: { dailyMax: 8, gapMinMs: 60000, gapMaxMs: 60000, idleThresholdMs: 900000, probability: 1, weights: { proactive: 100, purpose: 0, doubao: 0 }, quietStart: '00:00', quietEnd: '00:01' },
        },
      }),
    });
    await env.core.start();
    assert.ok(await waitFor(() => env.tools.size === 14), 'tools should register');
    const oldAt = Date.now() - 3600000;
    env.core.state.setConversation('group:2001', { sessionId: 'session-cons-1', preset: '', lastTurn: null, data: {} });
    env.core.state.setConversation('group:2002', { sessionId: 'session-silent-1', preset: '', lastTurn: null, data: {} });
    env.core.state.setConversation('group:2003', { sessionId: 'session-free-1', preset: '', lastTurn: null, data: {} });
    env.core.state.db.prepare('UPDATE conversations SET updated_at = ? WHERE key = ?').run(oldAt, 'group:2003');
    // free 群只有一小时前的旧消息；保守群/静默群刚聊完（时间都很新）
    const freeOld = env.core.state.insertInbox({ dedupeKey: 'scope-free-old', key: 'group:2003', messageId: 'f0', payload: { text: '一小时前的旧消息', senderName: '群友' } });
    env.core.state.db.prepare('UPDATE messages SET created_at = ? WHERE id = ?').run(oldAt, freeOld.id);
    env.core.state.insertInbox({ dedupeKey: 'scope-cons-new', key: 'group:2001', messageId: 'c1', payload: { text: '保守群刚聊', senderName: '群友' } });
    env.core.state.insertInbox({ dedupeKey: 'scope-silent-new', key: 'group:2002', messageId: 's1', payload: { text: '静默群刚聊', senderName: '群友' } });
    assert.equal(await env.qq._testing.boredomTick(), true, 'conservative/silent activity must not block the 15-minute idle check');
    assert.equal(env.fakeDsh.prompts.length, 1);
    assert.equal(env.fakeDsh.prompts[0].sessionId, 'session-free-1', 'boredom target must be the free-mode conversation, not the recent conservative/silent groups');
    assert.match(String(env.fakeDsh.prompts[0].text), /【主动搭话提醒/);
    await env.core.stop();
  }

  console.log('qq improvements tests OK');
} finally {
  try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); } catch {}
}
