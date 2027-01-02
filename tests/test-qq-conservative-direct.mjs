import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { createUnifiedCore } from '../lib/core.js';
import { normalizeConfig } from '../lib/config.js';
import { createQQModule } from '../lib/modules/qq.js';
import { buildQQPrompt } from '../lib/prompt-blocks.js';
import { evaluateWakeGate } from '../lib/advanced/reply-modes/index.js';
import { CONSERVATIVE_DEFAULTS } from '../lib/advanced/reply-modes/conservative.js';
import { findSettingField } from '../lib/settings-schema.js';

// 保守回复模式「直呼相关」对齐自由回复模式（两边独立）：
// - 新增 conservative.keywords 直呼关键词（默认 []，归一规则与 free 相同）
// - 首次缺失时从 free.keywords 复制一份，之后各自独立维护
// - 直呼唤醒的提示词和 free 一样带「请回复消息」

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(fn, timeout = 3000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if (await fn()) return true;
    await sleep(20);
  }
  return false;
}

// ---- 1. 默认值 / 设置 / schema ----
{
  assert.deepEqual([...CONSERVATIVE_DEFAULTS.keywords], [], 'conservative keywords default is []');
  const field = findSettingField('advanced.socialV2.conservative.keywords');
  assert.ok(field, 'schema has conservative.keywords');
  assert.equal(field.type, 'list');
  assert.equal(field.hidden, true);
  assert.equal(field.label, '直呼关键词');
  for (const p of ['atMention', 'nameMention', 'poke', 'replyToSelf']) {
    const f = findSettingField(`advanced.socialV2.conservative.${p}`);
    assert.ok(f && f.hint, `conservative.${p} has the same style hint as free`);
  }

  // 字符串（逗号/空白分隔）→ 去重数组，和 free 同一套归一
  const c = normalizeConfig({ advanced: { socialV2: { conservative: { keywords: '白米， 小鲸鱼, 白米 DS' } } } });
  assert.deepEqual(c.advanced.socialV2.conservative.keywords, ['白米', '小鲸鱼', 'DS']);

  // 首次缺失：从 free.keywords 复制一份（独立数组）
  const copied = normalizeConfig({ advanced: { socialV2: { free: { keywords: ['白米', 'DS'] } } } });
  assert.deepEqual(copied.advanced.socialV2.conservative.keywords, ['白米', 'DS'], 'missing conservative keywords copies free list once');
  assert.notEqual(copied.advanced.socialV2.conservative.keywords, copied.advanced.socialV2.free.keywords, 'copied array must be independent');
  copied.advanced.socialV2.free.keywords.push('自由新增');
  const again = normalizeConfig(copied);
  assert.deepEqual(again.advanced.socialV2.conservative.keywords, ['白米', 'DS'], 'later free changes do not touch conservative keywords');

  // 明确设为 [] 的不再被 free 覆盖（两边独立）
  const empty = normalizeConfig({ advanced: { socialV2: { free: { keywords: ['白米'] }, conservative: { keywords: [] } } } });
  assert.deepEqual(empty.advanced.socialV2.conservative.keywords, [], 'explicit empty conservative keywords is kept');
}

// ---- 2. 闸门：保守模式直呼关键词 ----
function gateCore({ keywords = [], freeKeywords = [], probability = 0 } = {}) {
  const kv = new Map();
  return {
    config: normalizeConfig({
      qq: { ownerQQ: '10001' },
      advanced: {
        socialV2: {
          conversation: { mode: 'conservative' },
          conservative: { probability, keywords, fishGuard: { enabled: false }, tokenGuardEnabled: false },
          free: { keywords: freeKeywords, fishGuard: { enabled: false } },
        },
      },
    }),
    budget: { usage: () => ({ cost: 0 }) },
    state: {
      kvGet: (k, d) => (kv.has(k) ? kv.get(k) : d),
      kvSet: (k, v) => { kv.set(k, v); },
      listInboxByKey: () => [],
    },
  };
}
{
  const t0 = 1_000_000;
  const key = 'group:20001';
  const core = gateCore({ keywords: ['白米', 'DS', 'DeepSeek V3'] });

  const zh = evaluateWakeGate(core, key, {}, { text: '白米在吗' }, { now: t0 });
  assert.equal(zh.wake, true, 'conservative keyword wakes');
  assert.equal(zh.reason, 'keyword:白米');
  assert.equal(zh.direct, true, 'keyword wake is a direct call');

  const short = evaluateWakeGate(core, key, {}, { text: 'ds 你好' }, { now: t0 });
  assert.equal(short.wake, true, 'short ascii keyword matches case-insensitively');
  assert.equal(short.reason, 'keyword:DS');
  assert.equal(evaluateWakeGate(core, key, {}, { text: 'ads' }, { now: t0 }).wake, false, 'short ascii keyword respects word boundary');

  const longKw = evaluateWakeGate(core, key, {}, { text: '我用 deepseek v3 吧' }, { now: t0 });
  assert.equal(longKw.wake, true, 'multi-word keyword matches substring case-insensitively');
  assert.equal(longKw.reason, 'keyword:DeepSeek V3');

  assert.equal(evaluateWakeGate(core, key, {}, { text: '普通聊天' }, { now: t0 }).wake, false);

  // 两边独立：free 的关键词不会唤醒保守模式；free 自己也正常
  const iso = gateCore({ keywords: ['保守词'], freeKeywords: ['自由词'] });
  assert.equal(evaluateWakeGate(iso, key, {}, { text: '自由词' }, { now: t0 }).wake, false, 'free keywords do not wake conservative');
  assert.equal(evaluateWakeGate(iso, key, {}, { text: '保守词' }, { now: t0 }).wake, true);
  iso.config.advanced.socialV2.conversation.mode = 'free';
  const fr = evaluateWakeGate(iso, key, {}, { text: '自由词' }, { now: t0 });
  assert.equal(fr.wake, true);
  assert.equal(fr.reason, 'keyword:自由词');
}

// ---- 3. 提示词：直呼带「请回复消息」（和 free 一样） ----
function promptCore(mode = 'conservative') {
  const config = normalizeConfig({
    advanced: { socialV2: { conversation: { mode }, conservative: { probability: 0.1 }, free: {} } },
  });
  return {
    config,
    memory: { getPersonaText: () => 'PERSONA', getMemoryPrompt: () => '', getAlignmentText: () => '', getVectorRecall: () => '' },
    knowledge: { prefetch: () => [] },
  };
}
{
  const core = promptCore();
  const direct = buildQQPrompt(core, '白米在吗', { conversationKey: 'group:1', mustReply: true });
  assert.ok(direct.includes('【群聊消息】有人叫你 / 在对你说话：请回复消息。'), 'conservative direct prompt asks to reply like free');
  assert.ok(direct.includes('【安静收尾】'));
  const normal = buildQQPrompt(core, '随便聊聊', { conversationKey: 'group:1', mustReply: false });
  assert.ok(!normal.includes('请回复消息'), 'non-direct conservative prompt has no 请回复消息');
  const prob = buildQQPrompt(core, '随便聊聊', { conversationKey: 'group:1', mustReply: false, wakeReason: 'probability' });
  assert.ok(prob.includes('【随机搭话】'));
  assert.ok(!prob.includes('请回复消息'));
  const priv = buildQQPrompt(core, '私聊', { conversationKey: 'private:1001', mustReply: true });
  assert.ok(priv.includes('私聊每条消息都会叫醒你'));
}

// ---- 4. 集成：关键词直呼 → 完整 prompt + 请回复消息 ----
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'surfcore-unified-cons-direct-'));
let core = null;
try {
  const fakeSnow = {
    started: false,
    async start() { this.started = true; return true; },
    stop() { this.started = false; },
    status() { return { connected: this.started }; },
    async sendGroup() { return { message_id: 2 }; },
  };
  const fakeDsh = {
    prompts: [], handler: null,
    async ensureSession({ sessionId }) { return sessionId; },
    async prompt(sessionId, text) { this.prompts.push({ sessionId, text }); return { accepted: true }; },
    onSessionEvent(fn) { this.handler = fn; return () => { this.handler = null; }; },
    emit(session, event) { this.handler?.(session, event); },
  };
  const qq = createQQModule({ snowlumaAdapter: fakeSnow, dshAdapter: fakeDsh });
  const tools = new Map();
  const fakeCtx = {
    tools: { register(tool) { tools.set(tool.name, tool); return () => tools.delete(tool.name); } },
    on() { return () => {}; },
    workspaceController: {},
  };
  const config = normalizeConfig({
    qq: { allowGroups: ['2001'], agentPreset: '' },
    advanced: {
      socialV2: {
        enabled: true,
        conversation: { mode: 'conservative' },
        conservative: { probability: 0, keywords: ['直呼词'], fishGuard: { enabled: false }, tokenGuardEnabled: false },
      },
    },
  });
  const c = createUnifiedCore({ ctx: fakeCtx, config, dataDir: path.join(tmp, 'direct'), modules: [qq] });
  core = c;
  await c.start();
  assert.ok(await waitFor(() => tools.has('qq_read')), 'tools should register');

  const ev = {
    post_type: 'message', message_type: 'group', self_id: 999, user_id: 1001, group_id: 2001, message_id: 9600,
    message: [{ type: 'text', data: { text: '这里有直呼词呀' } }], time: 1, sender: { nickname: '群友C' },
  };
  qq._testing.onSnowEvent(ev);
  assert.ok(await waitFor(() => fakeDsh.prompts.length === 1, 2000), 'conservative keyword should wake with a full prompt');
  const prompt = String(fakeDsh.prompts[0].text);
  assert.ok(prompt.includes('请回复消息'), 'keyword direct wake prompt says 请回复消息');
  assert.ok(prompt.includes('这里有直呼词呀'), 'prompt includes the message');
  assert.ok(prompt.includes('【安静收尾】'));
  assert.ok(!prompt.includes('【判断】'), 'conservative keyword wake is not a judge round');
  assert.equal(c.state.listInboxByKey('group:2001', 1)[0].state, 'awaiting_reply');

  await c.stop();
  core = null;
} finally {
  try { await core?.stop?.(); } catch {}
  try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); } catch {}
}

console.log('qq conservative direct-call (keywords + prompt) test OK');
