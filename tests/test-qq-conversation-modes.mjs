import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { createUnifiedCore } from '../lib/core.js';
import { normalizeConfig } from '../lib/config.js';
import { createQQModule } from '../lib/modules/qq.js';
import { advState, evaluateWakeGate, replyModeFor, recordJudgeRound, saveAdvState, judgeRateInfo, markWake } from '../lib/advanced/reply-modes/index.js';

// 对话模式：free（自由回复模式，原 always）/ conservative（保守回复模式，由 original 改造）。
// free：普通群消息 → 判断轮；直呼 → 完整 prompt；判断轮限流；reply 30s 冷却；每日 45 元；无概率。
// conservative：规则唤醒（@/名字/拍/引用/主人/15% 概率/历史补醒）；tokenGuard 200/5s/5-30；鱼群保护。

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
  const makeCore = (sv = {}) => {
    const kv = new Map();
    return {
      config: normalizeConfig({ qq: { ownerQQ: '10001' }, advanced: { socialV2: sv } }),
      budget: { usage: () => ({ cost: 0 }) },
      state: {
        kvGet: (k, d) => (kv.has(k) ? kv.get(k) : d),
        kvSet: (k, v) => { kv.set(k, v); },
        listInboxByKey: () => [],
      },
      _kv: kv,
    };
  };
  const key = 'group:20001';
  const t0 = 1_000_000;

  // 保守：概率 0 时普通消息不醒；@ 只叫醒这一条，不再自动进 active
  const cons = makeCore({ conversation: { mode: 'conservative' }, conservative: { probability: 0, fishGuard: { enabled: false }, tokenGuardEnabled: false } });
  assert.equal(replyModeFor(cons, key), 'conservative');
  const diving = evaluateWakeGate(cons, key, {}, { text: '普通群聊消息' }, { now: t0 });
  assert.equal(diving.wake, false);
  assert.equal(diving.reason, 'diving');
  const at = evaluateWakeGate(cons, key, {}, { text: '@机器人', atSelf: true }, { now: t0 });
  assert.equal(at.wake, true);
  assert.equal(at.reason, 'atMention');
  const afterAt = evaluateWakeGate(cons, key, {}, { text: '普通群聊消息' }, { now: t0 + 1000 });
  assert.equal(afterAt.wake, false, 'direct wake no longer enters a 10-minute active window');
  assert.equal(afterAt.reason, 'diving');

  // 保守：15% 概率（同一条消息重试稳定；抽样有中有不中）
  const consProb = makeCore({ conversation: { mode: 'conservative' }, conservative: { probability: 0.15, fishGuard: { enabled: false }, tokenGuardEnabled: false } });
  let probHits = 0;
  for (let i = 0; i < 200; i += 1) {
    const r = evaluateWakeGate(consProb, key, { id: 5000 + i }, { text: `普通群聊消息 ${i}` }, { now: t0 });
    if (r.wake) { probHits += 1; assert.equal(r.reason, 'probability'); }
  }
  assert.ok(probHits > 0 && probHits < 200, `15% probability should wake some but not all (got ${probHits}/200)`);

  // 保守：主人说话就叫醒（ownerWake），可关
  const ownerHit = evaluateWakeGate(cons, key, {}, { text: '在吗', raw: { user_id: '10001' } }, { now: t0 });
  assert.equal(ownerHit.wake, true);
  assert.equal(ownerHit.reason, 'owner');
  assert.equal(ownerHit.direct, true);
  const consNoOwner = makeCore({ conversation: { mode: 'conservative' }, conservative: { probability: 0, ownerWake: false, fishGuard: { enabled: false }, tokenGuardEnabled: false } });
  assert.equal(evaluateWakeGate(consNoOwner, key, {}, { text: '在吗', raw: { user_id: '10001' } }, { now: t0 }).wake, false);

  // 保守：关键词 / 提问不再唤醒
  assert.equal(evaluateWakeGate(cons, key, {}, { text: '白米在吗？' }, { now: t0 }).wake, false);

  // 静默：只认直呼（@ / 名字 / 拍 / 引用 / 关键词 / 主人说话）；普通消息、概率、历史补醒都不醒
  const silentCore = makeCore({ conversation: { mode: 'silent' }, conservative: { probability: 1, ownerWake: true, keywords: ['白米'], fishGuard: { enabled: false }, tokenGuardEnabled: false } });
  assert.equal(replyModeFor(silentCore, key), 'silent');
  const silentDive = evaluateWakeGate(silentCore, key, {}, { text: '普通群聊消息' }, { now: t0 });
  assert.equal(silentDive.wake, false);
  assert.equal(silentDive.reason, 'silent');
  assert.equal(silentDive.retryable, false, 'silent non-direct messages are ignored, not retried');
  assert.equal(evaluateWakeGate(silentCore, key, {}, { text: '普通群聊消息' }, { now: t0 }).wake, false, 'probability never wakes in silent mode');
  assert.equal(evaluateWakeGate(silentCore, key, {}, { text: '普通群聊消息', history: true }, { now: t0 }).wake, false, 'history wake is off in silent mode');
  const silentAt = evaluateWakeGate(silentCore, key, {}, { text: '@机器人', atSelf: true }, { now: t0 });
  assert.equal(silentAt.wake, true);
  assert.equal(silentAt.reason, 'atMention');
  assert.equal(silentAt.direct, true);
  assert.equal(silentAt.conversationMode, 'silent');
  assert.equal(evaluateWakeGate(silentCore, key, {}, { text: '白米', nameMention: true }, { now: t0 }).wake, true, 'nameMention wakes in silent mode');
  assert.equal(evaluateWakeGate(silentCore, key, {}, { text: '', pokeSelf: true }, { now: t0 }).reason, 'poke');
  assert.equal(evaluateWakeGate(silentCore, key, {}, { text: '嗯', replyToSelf: true }, { now: t0 }).reason, 'replyToSelf');
  assert.equal(evaluateWakeGate(silentCore, key, {}, { text: '白米在吗' }, { now: t0 }).reason, 'keyword:白米');
  const silentOwner = evaluateWakeGate(silentCore, key, {}, { text: '在吗', raw: { user_id: '10001' } }, { now: t0 });
  assert.equal(silentOwner.wake, true, 'owner speech counts as direct in silent mode');
  assert.equal(silentOwner.reason, 'owner');
  assert.equal(silentOwner.direct, true);
  assert.equal(evaluateWakeGate(silentCore, 'private:10001', {}, { text: '在吗' }, { now: t0 }).wake, true, 'private chat is always direct');
  const silentNoOwner = makeCore({ conversation: { mode: 'silent' }, conservative: { ownerWake: false, fishGuard: { enabled: false }, tokenGuardEnabled: false } });
  assert.equal(evaluateWakeGate(silentNoOwner, key, {}, { text: '在吗', raw: { user_id: '10001' } }, { now: t0 }).wake, false, 'ownerWake can still be turned off');
  markWake(silentCore, key, 'atMention', t0);
  assert.ok(silentCore._kv.has(`qq:silent:${key}`), 'silent state lives in qq:silent:<key>');
  assert.equal(silentCore._kv.has(`qq:conservative:${key}`), false, 'silent state is independent from conservative state');

  // 自由：非直呼 → 判断轮；直呼 → 完整 prompt
  const free = makeCore({ conversation: { mode: 'free' }, free: { fishGuard: { enabled: false }, keywords: ['白米'] } });
  assert.equal(replyModeFor(free, key), 'free');
  const judge = evaluateWakeGate(free, key, {}, { text: '普通聊天' }, { now: t0 });
  assert.equal(judge.wake, true);
  assert.equal(judge.reason, 'judge');
  assert.equal(judge.direct, false);
  const direct = evaluateWakeGate(free, key, {}, { text: '@机器人', atSelf: true }, { now: t0 });
  assert.equal(direct.wake, true);
  assert.equal(direct.reason, 'atMention');
  assert.equal(direct.direct, true);
  // 自由：关键词是直呼
  const kwHit = evaluateWakeGate(free, key, {}, { text: '白米在吗' }, { now: t0 });
  assert.equal(kwHit.wake, true);
  assert.equal(kwHit.direct, true);

  // 自由：判断轮 10 分钟 10 次限流；第 11 次被拦（可重试）；直呼不算；10 分钟后恢复
  for (let i = 0; i < 10; i += 1) recordJudgeRound(free, key, t0 + i * 1000);
  assert.equal(judgeRateInfo(free, key, t0 + 9000).used, 10);
  const blocked = evaluateWakeGate(free, key, {}, { text: '普通聊天' }, { now: t0 + 9000 });
  assert.equal(blocked.wake, false);
  assert.equal(blocked.reason, 'judgeRate');
  assert.equal(blocked.retryable, true);
  assert.ok(blocked.retryAfterMs > 0);
  const stillDirect = evaluateWakeGate(free, key, {}, { text: '@机器人', atSelf: true }, { now: t0 + 9000 });
  assert.equal(stillDirect.wake, true, 'direct wakes are not limited by judge rate');
  const recovered = evaluateWakeGate(free, key, {}, { text: '普通聊天' }, { now: t0 + 10 * 60 * 1000 + 5000 });
  assert.equal(recovered.wake, true);

  // 自由：reply 后 30 秒冷却（普通消息被拦，直呼不受限）
  const fst = advState(free, key);
  fst.replyCooldownUntil = t0 + 30000;
  saveAdvState(free, key, fst);
  const cooling = evaluateWakeGate(free, key, {}, { text: '普通聊天' }, { now: t0 + 5000 });
  assert.equal(cooling.wake, false);
  assert.equal(cooling.reason, 'replyCooldown');
  assert.equal(cooling.retryable, true);
  const directCooling = evaluateWakeGate(free, key, {}, { text: '@机器人', atSelf: true }, { now: t0 + 5000 });
  assert.equal(directCooling.wake, true);

  // 自由：每日花费上限 45 元（超了普通消息被拦 dailyCost）
  const costCore = makeCore({ conversation: { mode: 'free' }, free: { dailyCostCNY: 45, fishGuard: { enabled: false } } });
  costCore.budget = { usage: () => ({ cost: 46 }) };
  const overCost = evaluateWakeGate(costCore, key, {}, { text: '普通聊天' }, { now: t0 });
  assert.equal(overCost.wake, false);
  assert.equal(overCost.reason, 'dailyCost');

  // 路由：perGroup 覆盖 → 全局默认 → 私聊跟默认；旧值 always/original 兼容
  const routed = makeCore({ conversation: { mode: 'conservative', perGroup: { 20001: 'free', 20002: 'conservative', 20004: 'silent' } }, conservative: { probability: 0, fishGuard: { enabled: false }, tokenGuardEnabled: false }, free: { fishGuard: { enabled: false } } });
  assert.equal(replyModeFor(routed, 'group:20001'), 'free');
  assert.equal(replyModeFor(routed, 'group:20002'), 'conservative');
  assert.equal(replyModeFor(routed, 'group:20003'), 'conservative');
  assert.equal(replyModeFor(routed, 'group:20004'), 'silent');
  assert.equal(replyModeFor(routed, 'private:1'), 'conservative');
  assert.equal(replyModeFor(makeCore({ conversation: { mode: 'silent' } }), 'group:20005'), 'silent', 'silent can be the global default');
  assert.equal(replyModeFor(makeCore({ conversation: { mode: 'always' } }), key), 'free', 'legacy always → free');
  assert.equal(replyModeFor(makeCore({ conversation: { mode: 'original' } }), key), 'conservative', 'legacy original → conservative');

  // 隔离：两套 state key 分开；free 的限流不影响 conservative
  const iso = makeCore({ conversation: { mode: 'free' }, free: { fishGuard: { enabled: false } }, conservative: { probability: 0, fishGuard: { enabled: false }, tokenGuardEnabled: false } });
  recordJudgeRound(iso, key, t0);
  assert.ok(iso._kv.has(`qq:free:${key}`), 'free state lives in qq:free:<key>');
  assert.equal(iso._kv.has(`qq:conservative:${key}`), false);
  const isoAfter = evaluateWakeGate(iso, 'group:20001', {}, { text: '普通聊天' }, { now: t0 + 1000 });
  assert.equal(isoAfter.wake, true, 'free judge rate is per-mode (1 round of 10 used)');
  // 切到 conservative：用自己空的状态，不被 free 的 judgeTimes 影响
  iso.config.advanced.socialV2.conversation.mode = 'conservative';
  assert.equal(evaluateWakeGate(iso, key, {}, { text: '普通聊天' }, { now: t0 + 1000 }).wake, false);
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
          conversation: { mode: convMode },
          conservative: { probability: 0, fishGuard: { enabled: false }, tokenGuardEnabled: false },
          free: { fishGuard: { enabled: false }, replyCooldownMs: 5000 },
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

  // conservative 模式：@ 唤醒 → 完整 prompt；没有 qq_set_wake_config / wait 工具；状态写 qq:conservative:
  {
    const env = makeEnv('conservative');
    core = env.core;
    await core.start();
    assert.ok(await waitFor(() => env.tools.has('qq_read')), 'tools should register');
    env.qq._testing.onSnowEvent(groupEvent(9100, [{ type: 'at', data: { qq: '999' } }, { type: 'text', data: { text: ' 在吗' } }]));
    assert.ok(await waitFor(() => env.fakeDsh.prompts.length === 1), 'atMention should wake in conservative mode');
    const p = String(env.fakeDsh.prompts[0].text);
    assert.ok(!p.includes('【判断】'), 'conservative does not use judge prompt');
    assert.ok(p.includes('【安静收尾】'));
    assert.ok(!p.includes('【活跃期】'));
    assert.ok(!p.includes('qq_set_wake_config'), 'no wake-config hint in conservative prompt');
    const st = advState(core, 'group:2001');
    assert.equal(st.wakeTimes.length, 1);
    // qq_set_wake_config 已删除
    let wcErr = null;
    try { await env.tools.get('qq_control').execute({ method: 'qq_set_wake_config', mode: 'diving' }, { agent: { id: env.fakeDsh.prompts[0].sessionId } }); } catch (e) { wcErr = e; }
    assert.ok(wcErr && /未知 method/.test(String(wcErr.message)), 'qq_set_wake_config is gone');
    // wait 工具不存在
    await assert.rejects(() => env.tools.get('qq_read').execute({ method: 'qq_wait_for_messages', timeoutMs: 5000 }, { agent: { id: env.fakeDsh.prompts[0].sessionId } }), /未知 method/);
    await core.stop(); core = null;
  }

  // free 模式：普通消息 → 立即判断轮（瘦身 prompt）；skip → 标 skipped、不注入、不回复；reply → 补完整增量
  {
    const env = makeEnv('free');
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
    const cooldownLeft = advState(core, 'group:2001').replyCooldownUntil - Date.now();
    assert.ok(cooldownLeft > 0 && cooldownLeft <= 5000, 'reply sets the free.replyCooldownMs cooldown (5000ms in this test)');
    await core.stop(); core = null;
  }

  // free 模式：直呼（@）不走判断轮，直接完整 prompt + 请回复消息
  {
    const env = makeEnv('free');
    core = env.core;
    await core.start();
    assert.ok(await waitFor(() => env.tools.has('qq_read')), 'tools should register');
    env.qq._testing.onSnowEvent(groupEvent(9300, [{ type: 'at', data: { qq: '999' } }, { type: 'text', data: { text: ' 唱首歌' } }]));
    assert.ok(await waitFor(() => env.fakeDsh.prompts.length === 1, 1500), 'direct delivered immediately');
    const p = String(env.fakeDsh.prompts[0].text);
    assert.ok(p.includes('请回复消息'), 'direct prompt says please reply');
    assert.ok(!p.includes('【判断】'), 'direct skips judge round');
    // qq_set_wake_config 已删除
    let wakeErr = null;
    try { await env.tools.get('qq_control').execute({ method: 'qq_set_wake_config', mode: 'diving' }, { agent: { id: env.fakeDsh.prompts[0].sessionId } }); } catch (e) { wakeErr = e; }
    assert.ok(wakeErr && /未知 method/.test(String(wakeErr.message)), 'qq_set_wake_config is gone');
    await core.stop(); core = null;
  }

  // 静默模式：普通消息不回应（ignored）；@ 直呼才醒，prompt 带【静默模式】；状态写 qq:silent:
  {
    const env = makeEnv('silent');
    core = env.core;
    await core.start();
    assert.ok(await waitFor(() => env.tools.has('qq_read')), 'tools should register');
    env.qq._testing.onSnowEvent(groupEvent(9400, [{ type: 'text', data: { text: '普通聊天' } }]));
    await sleep(300);
    assert.equal(env.fakeDsh.prompts.length, 0, 'silent mode ignores non-direct messages');
    const row = core.state.listInboxByKey('group:2001', 5)[0];
    assert.equal(row.state, 'ignored');
    assert.match(String(row.error || ''), /静默模式/);
    env.qq._testing.onSnowEvent(groupEvent(9401, [{ type: 'at', data: { qq: '999' } }, { type: 'text', data: { text: ' 在吗' } }]));
    assert.ok(await waitFor(() => env.fakeDsh.prompts.length === 1, 1500), 'atMention wakes in silent mode');
    const p = String(env.fakeDsh.prompts[0].text);
    assert.ok(p.includes('【静默模式】'), 'silent prompt section present');
    assert.ok(p.includes('请回复消息'), 'direct prompt says please reply');
    assert.ok(!p.includes('【判断】'), 'silent does not use judge prompt');
    assert.equal(advState(core, 'group:2001').wakeTimes.length, 1);
    assert.ok(core.state.kvGet('qq:silent:group:2001', null), 'silent state is stored under qq:silent:<key>');
    await core.stop(); core = null;
  }

  console.log('qq conversation modes test OK');
} finally {
  try { await core?.stop?.(); } catch {}
  try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); } catch {}
}
