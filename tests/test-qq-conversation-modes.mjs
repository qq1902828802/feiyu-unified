import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { createUnifiedCore } from '../lib/core.js';
import { normalizeConfig } from '../lib/config.js';
import { createQQModule } from '../lib/modules/qq.js';
import { ACTIVE_MAX_MS, advState, advStateNow, evaluateWakeGate, conversationMode, recordJudgeRound, saveAdvState, judgeRateInfo } from '../lib/advanced/qq-gate.js';

// 对话模式：original（原来的模式，去掉 wait）/ always（每条新消息交给模型判断回不回）。
// original：逐条闸门（直呼只回这一条，不再自动进 active；提问/5% 概率/手动 triggers）；qq_set_wake_config 可用（无 preSleepWait 门禁）。
// always：每条群消息立即进判断轮（瘦身 prompt：未读+最近+判断指令）；模型回 reply → 同会话补完整增量回复；skip → 标 skipped、不注入；
//         直呼不走判断轮直接完整回复；普通判断轮 10 分钟 10 次限流（点名不算）；reply 后 30 秒冷却；每日花费 45 元上限。

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(fn, timeout = 3000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if (await fn()) return true;
    await sleep(20);
  }
  return false;
}

// ---- 1. 闸门纯逻辑 ----
{
  const makeCore = (extra = {}) => {
    const store = {};
    return {
      config: {
        qq: { ownerQQ: '10001' },
        advanced: { socialV2: { enabled: true, ...extra, fishGuard: { enabled: false } } },
      },
      budget: { usage: () => ({ cost: 0 }) },
      state: {
        kvGet: (key, fallback) => (key.startsWith('qq:adv:') ? (store[key.slice('qq:adv:'.length)] ?? fallback) : fallback),
        kvSet: (key, value) => { if (key.startsWith('qq:adv:')) store[key.slice('qq:adv:'.length)] = value; },
        listInboxByKey: () => [],
      },
    };
  };
  const key = 'group:20001';
  const t0 = 1_000_000;

  // original：diving 下普通消息不唤醒；@ 只叫醒这一条，不再自动进入 10 分钟 active
  const core = makeCore({ wake: { defaultMode: 'diving', recommendedQuestion: false, recommendedProbability: 0 } });
  const diving = evaluateWakeGate(core, key, {}, { text: '普通群聊消息' }, { now: t0 });
  assert.equal(diving.wake, false);
  assert.equal(diving.reason, 'diving');
  const at = evaluateWakeGate(core, key, {}, { text: '@机器人', atSelf: true }, { now: t0 });
  assert.equal(at.wake, true);
  assert.equal(at.reason, 'atMention');
  const afterAt = evaluateWakeGate(core, key, {}, { text: '普通群聊消息' }, { now: t0 + 1000 });
  assert.equal(afterAt.wake, false, 'direct wake no longer enters a 10-minute active window');
  assert.equal(afterAt.reason, 'diving');
  // 5% 概率搭话：同一条消息重试结果稳定，且 5% 下偶尔命中、大多数不中
  const coreProb = makeCore({ wake: { defaultMode: 'diving', recommendedQuestion: false, recommendedProbability: 0.05 } });
  let probHits = 0;
  for (let i = 0; i < 200; i += 1) {
    const r = evaluateWakeGate(coreProb, key, { id: 5000 + i }, { text: `普通群聊消息 ${i}` }, { now: t0 });
    if (r.wake) { probHits += 1; assert.equal(r.reason, 'probability'); }
  }
  assert.ok(probHits > 0 && probHits < 200, `5% probability should wake some but not all (got ${probHits}/200)`);
  // 手动 active（qq_set_wake_config）仍生效，activeUntil 到期自动回潜水
  const activeState = advState(core, key);
  activeState.mode = 'active';
  activeState.activeUntil = t0 + ACTIVE_MAX_MS;
  saveAdvState(core, key, activeState);
  const active = evaluateWakeGate(core, key, {}, { text: '普通群聊消息' }, { now: t0 + 1000 });
  assert.equal(active.wake, true, 'manual active mode wakes non-direct group messages');
  assert.equal(active.reason, 'active');
  const expired = evaluateWakeGate(core, key, {}, { text: '普通群聊消息' }, { now: t0 + ACTIVE_MAX_MS + 1 });
  assert.equal(expired.wake, false);
  assert.equal(expired.reason, 'diving');
  const after = advState(core, key);
  assert.equal(after.mode, 'diving');
  assert.equal(after.activeUntil, 0);
  assert.equal(advStateNow(core, key, t0 + 5).mode, 'diving');

  // always：直呼立即；非直呼立即进判断轮（reason=judge，无窗口、不重试等待）
  const coreA = makeCore({ conversation: { mode: 'always', mergeWindowMs: 25000 }, wake: { recommendedQuestion: false, recommendedProbability: 0, recommendedKeywords: [] }, tokenGuard: { enabled: false, maxDailyCostCNY: 45 } });
  assert.equal(conversationMode(coreA), 'always');
  const direct = evaluateWakeGate(coreA, key, {}, { text: '@机器人', atSelf: true }, { now: t0 });
  assert.equal(direct.wake, true);
  assert.equal(direct.direct, true);
  const judge = evaluateWakeGate(coreA, key, {}, { text: '普通聊天' }, { now: t0 });
  assert.equal(judge.wake, true, 'always non-direct goes to judge round immediately (no merge window)');
  assert.equal(judge.reason, 'judge');
  assert.equal(judge.direct, false);

  // 普通判断轮 10 分钟 10 次：第 11 次被限流（retryable，点名不算、仍可唤醒）
  for (let i = 0; i < 10; i += 1) recordJudgeRound(coreA, key, t0 + i * 1000);
  assert.equal(judgeRateInfo(coreA, key, t0 + 9000).used, 10);
  const blocked = evaluateWakeGate(coreA, key, {}, { text: '普通聊天' }, { now: t0 + 9000 });
  assert.equal(blocked.wake, false);
  assert.equal(blocked.reason, 'judgeRate');
  assert.equal(blocked.retryable, true);
  assert.ok(blocked.retryAfterMs > 0);
  const stillDirect = evaluateWakeGate(coreA, key, {}, { text: '@机器人', atSelf: true }, { now: t0 + 9000 });
  assert.equal(stillDirect.wake, true, 'direct wakes are not limited by judge rate');
  // 10 分钟后窗口滑出恢复
  const recovered = evaluateWakeGate(coreA, key, {}, { text: '普通聊天' }, { now: t0 + 10 * 60 * 1000 + 5000 });
  assert.equal(recovered.wake, true);

  // reply 后 30 秒冷却：普通消息被拦（retryable），点名不受限
  const st = advState(coreA, key);
  st.replyCooldownUntil = t0 + 30000;
  saveAdvState(coreA, key, st);
  const cooling = evaluateWakeGate(coreA, key, {}, { text: '普通聊天' }, { now: t0 + 5000 });
  assert.equal(cooling.wake, false);
  assert.equal(cooling.reason, 'replyCooldown');
  assert.equal(cooling.retryable, true);
  const directCooling = evaluateWakeGate(coreA, key, {}, { text: '@机器人', atSelf: true }, { now: t0 + 5000 });
  assert.equal(directCooling.wake, true);
  // 每日花费上限 45 元：超了普通/直呼都拦（dailyCost）
  const coreCost = makeCore({ conversation: { mode: 'always' }, wake: { recommendedQuestion: false, recommendedProbability: 0, recommendedKeywords: [] }, tokenGuard: { enabled: false, maxDailyCostCNY: 45 } });
  coreCost.budget = { usage: () => ({ cost: 46 }) };
  const overCost = evaluateWakeGate(coreCost, key, {}, { text: '普通聊天' }, { now: t0 });
  assert.equal(overCost.wake, false);
  assert.equal(overCost.reason, 'dailyCost');
}

// ---- 2. 集成 ----
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'surfcore-unified-modes-'));
let core = null;
try {
  const makeEnv = (convMode) => {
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
          conversation: { mode: convMode, mergeWindowMs: 1000 },
          wake: { defaultMode: 'diving', recommendedQuestion: false, recommendedProbability: 0, recommendedKeywords: [] },
          tokenGuard: { enabled: false, maxDailyCostCNY: 45 },
          fishGuard: { enabled: false },
        },
      },
    });
    const dir = path.join(tmp, `${convMode}-${Date.now()}-${Math.random().toString(36).slice(2)}`);
    const c = createUnifiedCore({ ctx: fakeCtx, config, dataDir: dir, modules: [qq] });
    return { core: c, qq, fakeDsh, tools };
  };
  const groupEvent = (messageId, parts, extra = {}) => ({
    post_type: 'message', message_type: 'group', self_id: 999, user_id: 1001, group_id: 2001, message_id: messageId,
    message: parts, time: 1, sender: { nickname: '群友' }, ...extra,
  });
  const say = (dsh, sessionId, text) => {
    dsh.emit({ id: sessionId }, { type: 'turn/start', data: { turn: 1 } });
    dsh.emit({ id: sessionId }, { type: 'assistant/message', data: { message: { content: [{ type: 'text', text }] } } });
    dsh.emit({ id: sessionId }, { type: 'turn/end', data: { turn: 1 } });
  };

  // original 模式：@ 唤醒只回这一条（不再自动进 active）；qq_set_wake_config 仍可手动设 active/diving
  {
    const env = makeEnv('original');
    core = env.core;
    await core.start();
    assert.ok(await waitFor(() => env.tools.has('qq_read')), 'tools should register');
    env.qq._testing.onSnowEvent(groupEvent(9100, [{ type: 'at', data: { qq: '999' } }, { type: 'text', data: { text: ' 在吗' } }]));
    assert.ok(await waitFor(() => env.fakeDsh.prompts.length === 1), 'atMention should wake in original mode');
    const afterAt = advState(core, 'group:2001');
    assert.notEqual(afterAt.mode, 'active', 'direct wake no longer enters active in original mode');
    assert.equal(afterAt.activeUntil, 0);
    const sessionId = env.fakeDsh.prompts[0].sessionId;
    const raw = await env.tools.get('qq_control').execute({ method: 'qq_set_wake_config', mode: 'diving' }, { agent: { id: sessionId } });
    assert.ok(JSON.parse(raw).ok, 'qq_set_wake_config diving works without wait gate');
    assert.equal(advState(core, 'group:2001').mode, 'diving');
    const rawActive = await env.tools.get('qq_control').execute({ method: 'qq_set_wake_config', mode: 'active' }, { agent: { id: sessionId } });
    assert.ok(JSON.parse(rawActive).ok, 'manual qq_set_wake_config(active) still works');
    assert.ok(advState(core, 'group:2001').activeUntil > Date.now(), 'manual active keeps the 10-minute cap');
    // wait 工具不存在
    await assert.rejects(() => env.tools.get('qq_read').execute({ method: 'qq_wait_for_messages', timeoutMs: 5000 }, { agent: { id: sessionId } }), /未知 method/);
    await core.stop(); core = null;
  }

  // always 模式：普通消息 → 立即判断轮（瘦身 prompt）；skip → 标 skipped、不注入、不回复；reply → 补完整增量
  {
    const env = makeEnv('always');
    core = env.core;
    await core.start();
    assert.ok(await waitFor(() => env.tools.has('qq_read')), 'tools should register');
    // 新会话第一轮走完整 prompt（首轮全量），先 @ 一次把静态段注入
    env.qq._testing.onSnowEvent(groupEvent(9199, [{ type: 'at', data: { qq: '999' } }, { type: 'text', data: { text: ' 你好' } }]));
    assert.ok(await waitFor(() => env.fakeDsh.prompts.length === 1, 1500), 'first wake (direct) injects full prompt');
    say(env.fakeDsh, env.fakeDsh.prompts[0].sessionId, '');
    await sleep(100);
    const before = Date.now();
    env.qq._testing.onSnowEvent(groupEvent(9200, [{ type: 'text', data: { text: '今天天气不错' } }]));
    assert.ok(await waitFor(() => env.fakeDsh.prompts.length === 2, 1500), 'non-direct message goes to judge round immediately');
    assert.ok(Date.now() - before < 1500, 'no merge window wait');
    const jp = String(env.fakeDsh.prompts[1].text);
    assert.ok(jp.includes('【判断】'), 'judge prompt has decision instruction');
    assert.ok(jp.includes('reply') && jp.includes('skip'), 'judge prompt asks reply or skip');
    assert.ok(jp.includes('今天天气不错'), 'judge prompt includes current message text');
    assert.ok(!jp.includes('【安静收尾】'), 'judge prompt is slim (no full prompt sections)');
    const sessionId = env.fakeDsh.prompts[1].sessionId;
    say(env.fakeDsh, sessionId, 'skip');
    await sleep(100);
    const row = core.state.listInboxByKey('group:2001', 5)[0];
    assert.equal(row.state, 'skipped', 'skip verdict marks message skipped');
    assert.equal(env.fakeDsh.prompts.length, 2, 'skip does not trigger a reply prompt');
    // 再来一条 → 判断轮 → reply → 补完整增量（【回复】+【安静收尾】）
    env.qq._testing.onSnowEvent(groupEvent(9201, [{ type: 'text', data: { text: '今天中午吃啥' } }]));
    assert.ok(await waitFor(() => env.fakeDsh.prompts.length === 3, 1500), 'second message judge round');
    assert.ok(String(env.fakeDsh.prompts[2].text).includes('【判断】'));
    say(env.fakeDsh, sessionId, 'reply');
    assert.ok(await waitFor(() => env.fakeDsh.prompts.length === 4, 1500), 'reply verdict triggers full reply prompt');
    const rp = String(env.fakeDsh.prompts[3].text);
    assert.ok(rp.includes('【回复】'), 'reply prompt has reply marker');
    assert.ok(rp.includes('【安静收尾】'), 'reply prompt is the full incremental prompt');
    assert.ok(rp.includes('今天中午吃啥'), 'reply prompt includes the message');
    assert.ok(advState(core, 'group:2001').replyCooldownUntil > Date.now(), 'reply sets 30s cooldown');
    await core.stop(); core = null;
  }

  // always 模式：直呼（@）不走判断轮，直接完整 prompt + 请回复消息
  {
    const env = makeEnv('always');
    core = env.core;
    await core.start();
    assert.ok(await waitFor(() => env.tools.has('qq_read')), 'tools should register');
    env.qq._testing.onSnowEvent(groupEvent(9300, [{ type: 'at', data: { qq: '999' } }, { type: 'text', data: { text: ' 唱首歌' } }]));
    assert.ok(await waitFor(() => env.fakeDsh.prompts.length === 1, 1500), 'direct delivered immediately');
    const p = String(env.fakeDsh.prompts[0].text);
    assert.ok(p.includes('请回复消息'), 'direct prompt says please reply');
    assert.ok(!p.includes('【判断】'), 'direct skips judge round');
    // qq_set_wake_config 在 always 模式报错
    let wakeErr = null;
    try { await env.tools.get('qq_control').execute({ method: 'qq_set_wake_config', mode: 'diving' }, { agent: { id: env.fakeDsh.prompts[0].sessionId } }); } catch (e) { wakeErr = e; }
    assert.ok(wakeErr && /always/.test(String(wakeErr.message)), 'qq_set_wake_config must be rejected in always mode');
    await core.stop(); core = null;
  }

  console.log('qq conversation modes test OK');
} finally {
  try { await core?.stop?.(); } catch {}
  try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); } catch {}
}
