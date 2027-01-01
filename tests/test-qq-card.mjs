import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { createUnifiedCore } from '../lib/core.js';
import { normalizeConfig } from '../lib/config.js';
import { createQQModule } from '../lib/modules/qq.js';

// QQ 卡片（json/xml，如 B站分享卡片）→ 干净文本 [QQ卡片] 标题/描述 + 链接（2026-12-31）

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'surfcore-unified-card-'));
let core = null;
try {
  const fakeSnow = { started: false, async start() { this.started = true; return true; }, stop() { this.started = false; }, status() { return { connected: this.started }; }, async sendGroup() { return { message_id: 1 }; } };
  const fakeDsh = { prompts: [], handler: null, async ensureSession({ sessionId }) { return sessionId; }, async prompt(sessionId, text) { this.prompts.push({ sessionId, text }); return { accepted: true }; }, onSessionEvent(fn) { this.handler = fn; return () => {}; }, emit() {} };
  const qq = createQQModule({ snowlumaAdapter: fakeSnow, dshAdapter: fakeDsh });
  const tools = new Map();
  const fakeCtx = { tools: { register(t) { tools.set(t.name, t); return () => tools.delete(t.name); } }, on() { return () => {}; }, workspaceController: {} };
  const config = normalizeConfig({
    qq: { allowGroups: ['2001'], agentPreset: '' },
    advanced: { socialV2: { enabled: true, conversation: { mode: 'original' }, wake: { defaultMode: 'diving', recommendedQuestion: false, recommendedProbability: 0 }, tokenGuard: { enabled: false }, fishGuard: { enabled: false } } },
  });
  core = createUnifiedCore({ ctx: fakeCtx, config, dataDir: path.join(tmp, 'd'), modules: [qq] });
  await core.start();
  await sleep(100);

  const baseEvent = (messageId, parts, raw_message = '') => ({
    post_type: 'message', message_type: 'group', self_id: 999, user_id: 1001, group_id: 2001, message_id: messageId,
    message: parts, raw_message, time: 1, sender: { nickname: '群友' },
  });
  const lastText = () => {
    const rows = core.state.listInboxByKey('group:2001', 10);
    return JSON.parse(rows[0].payload || '{}').text || '';
  };

  // 1) CQ 码兜底：真实 B站 小程序卡片（raw_message 里是 HTML 转义的 CQ:json）
  const cardObj = { ver: '1.0.0.19', prompt: '[QQ小程序]岁大饥，人相食，荒台雨中戏，三世镜，我拜我，人化龙', app: 'com.tencent.miniapp_01', meta: { detail_1: { title: '哔哩哔哩', desc: '岁大饥，人相食，荒台雨中戏，三世镜，我拜我，人化龙', qqdocurl: 'https://b23.tv/yDk3Q5c' } } };
  const jsonStr = JSON.stringify(cardObj);
  const cq = '[CQ:json,data=' + jsonStr.replace(/,/g, '&#44;').replace(/\[/g, '&#91;').replace(/\]/g, '&#93;') + ']';
  qq._testing.onSnowEvent(baseEvent(9201, [], cq));
  await sleep(50);
  const t1 = lastText();
  assert.ok(t1.includes('[QQ卡片]'), `CQ:json fallback should produce card text: ${t1.slice(0, 80)}`);
  assert.ok(t1.includes('岁大饥'), 'card desc should be kept');
  assert.ok(t1.includes('https://b23.tv/yDk3Q5c'), 'card link should be kept');
  assert.ok(!t1.includes('&#44;') && !t1.includes('"ver"'), 'raw escaped json should not leak');

  // 2) OneBot json 段：meta.news（structmsg 分享卡片）
  const news = { app: 'com.tencent.structmsg', meta: { news: { title: '测试视频标题', desc: '测试视频描述', jumpUrl: 'https://b23.tv/AbCdEf1' } } };
  qq._testing.onSnowEvent(baseEvent(9202, [{ type: 'json', data: { data: JSON.stringify(news) } }]));
  await sleep(50);
  const t2 = lastText();
  assert.ok(t2.includes('[QQ卡片]'), t2);
  assert.ok(t2.includes('测试视频标题'), t2);
  assert.ok(t2.includes('https://b23.tv/AbCdEf1'), t2);

  // 3) xml 段：旧式分享卡片
  const xml = '<msg serviceID="1" brief="旧式xml卡片" url="https://b23.tv/XyZ987" />';
  qq._testing.onSnowEvent(baseEvent(9203, [{ type: 'xml', data: { data: xml } }]));
  await sleep(50);
  const t3 = lastText();
  assert.ok(t3.includes('[QQ卡片]'), t3);
  assert.ok(t3.includes('旧式xml卡片'), t3);
  assert.ok(t3.includes('https://b23.tv/XyZ987'), t3);

  // 4) 普通文本消息不受影响
  qq._testing.onSnowEvent(baseEvent(9204, [{ type: 'text', data: { text: '普通消息' } }]));
  await sleep(50);
  assert.equal(lastText(), '普通消息');

  console.log('qq card text test OK');
} finally {
  try { await core?.stop?.(); } catch {}
  try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); } catch {}
}
