import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import { createDshAdapter } from '../adapters/dsh.js';
import { createSnowLumaAdapter } from '../adapters/snowluma.js';
import { createVoiceAsr } from '../voice-asr.js';
import { evaluateWakeGate, markWake, recordReply, recordClosure, buildWakeAddon, advState, saveAdvState, recordJudgeRound, replyModeFor } from '../advanced/reply-modes/index.js';
import { buildJudgePrompt, parseJudgeVerdict } from '../advanced/reply-modes/free.js';
import { evaluateOutbound } from '../advanced/token-guard.js';
import { normalizeHistoryConfig, historyWatermark, selectMissedHistory } from '../advanced/history-catchup.js';
import { normalizeUsage, totalTokensOf } from '../model-prices.js';
import { normalizeRolloverConfig, buildHandoffBlock, handoffIsUseful, pickContextTokens } from '../advanced/session-rollover.js';
import { backgroundTasksAllowed } from '../advanced/background-gate.js';
import { createBackgroundScheduler } from '../background-scheduler.js';
import { createDeferredToolRegistrar } from '../advanced/deferred-tools.js';
import { createQQTools } from './qq-tools.js';
import { buildQQPrompt, promptStaticFingerprint, promptMemoryFingerprint } from '../prompt-blocks.js';
import { createSessionManager } from '../session-manager.js';
import { shouldFallbackSend, stripPurposeMemo } from '../qq-send-fallback.js';
import { boredomConfig as boredomConfigOf, boredomReady, boredomActionWeights, nextBoredomState } from './qq-boredom.js';
import { dataPath, characterDir } from '../paths.js';
import { getConfig, getModuleConfig } from '../config-access.js';
import { readLightMemory, writeLightMemory } from '../advanced/character-state.js';
export { buildQQPrompt, promptStaticFingerprint } from '../prompt-blocks.js';

function now() { return Date.now(); }

function withTimeout(promise, ms) {
  return new Promise((resolve) => {
    let done = false;
    const timer = setTimeout(() => {
      if (done) return;
      done = true;
      resolve(null);
    }, Math.max(1, Number(ms) || 1));
    timer.unref?.();
    Promise.resolve(promise).then((value) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(value);
    }).catch(() => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(null);
    });
  });
}

function nextLocalMidnight() {
  const d = new Date();
  d.setHours(24, 0, 0, 0);
  return d.getTime();
}

function htmlUnescape(s) {
  return String(s ?? '')
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

/** QQ 卡片（json/xml，比如 B站分享卡片）→ 一行干净文本：标题/描述 + 链接；解析不了返回 ''。 */
function cardText(raw) {
  let s = String(raw ?? '').trim();
  if (!s) return '';
  const cq = /^\[CQ:(json|xml),data=([\s\S]*)\]$/i.exec(s);
  s = htmlUnescape(cq ? cq[2] : s);
  if (/^[\[{]/.test(s)) {
    try {
      const j = JSON.parse(s);
      const meta = j && typeof j === 'object' && j.meta && typeof j.meta === 'object' ? j.meta : null;
      if (meta) {
        for (const key of Object.keys(meta)) {
          const m = meta[key];
          if (!m || typeof m !== 'object') continue;
          const title = String(m.title ?? '').trim();
          const desc = String(m.desc ?? '').trim();
          const url = String(m.qqdocurl ?? m.jumpUrl ?? m.url ?? '').trim();
          const line = [title, desc].filter(Boolean).filter((x, i, a) => i === 0 || x !== a[0]).join('：');
          if (line || url) return `[QQ卡片] ${line}${url ? ` ${url}` : ''}`.trim();
        }
      }
      if (j && j.prompt) return `[QQ卡片] ${String(j.prompt).replace(/^\[QQ小程序\]\s*/, '')}`.trim();
    } catch {}
  }
  const urlM = /url="([^"]+)"/i.exec(s);
  const briefM = /brief="([^"]*)"/i.exec(s);
  const titleM = /<title>([^<]*)<\/title>/i.exec(s);
  const parts = [titleM?.[1], briefM?.[1]].filter(Boolean);
  if (parts.length || urlM?.[1]) return `[QQ卡片] ${parts.join('：')}${urlM?.[1] ? ` ${urlM[1]}` : ''}`.trim();
  return '';
}

export function textOfMessage(event) {
  const parts = Array.isArray(event?.message) ? event.message : [];
  const chunks = [];
  for (const part of parts) {
    if (part?.type === 'text' && typeof part?.data?.text === 'string') chunks.push(part.data.text);
    else if (part?.type === 'image') {
      const url = part.data?.url || part.data?.file || '';
      chunks.push(`[图片${url ? ` ${url}` : ''}]`);
    } else if (part?.type === 'record') chunks.push('[语音消息]');
    else if (part?.type === 'face' || part?.type === 'mface') chunks.push('[表情]');
    else if (part?.type === 'reply') chunks.push(`[回复 ${part.data?.id ?? ''}]`);
    else if (part?.type === 'at') chunks.push(`@${part.data?.qq ?? part.data?.uin ?? ''}`);
    else if (part?.type === 'json') {
      const d = part.data?.data ?? part.data;
      const card = cardText(typeof d === 'string' ? d : JSON.stringify(d ?? ''));
      chunks.push(card || '[QQ卡片]');
    } else if (part?.type === 'xml') {
      const card = cardText(String(part.data?.data ?? part.data ?? ''));
      chunks.push(card || '[QQ卡片]');
    }
  }
  if (chunks.length) return chunks.join(' ').trim();
  if (typeof event?.raw_message === 'string') {
    const raw = event.raw_message.trim();
    return cardText(raw) || raw;
  }
  return '';
}

function imageUrlsOf(event) {
  const parts = Array.isArray(event?.message) ? event.message : [];
  const urls = [];
  for (const part of parts) {
    if (part?.type !== 'image') continue;
    const url = String(part.data?.url ?? '');
    if (/^https?:\/\//i.test(url) || /^data:image\//i.test(url)) urls.push(url);
  }
  return urls.slice(0, 3);
}

export async function buildImageBlocks(core, urls) {
  const attachments = core?.ctx?.get?.('attachments');
  if (!attachments?.saveImage || !Array.isArray(urls)) return [];
  const media = core?.config?.advanced?.socialV2?.media ?? {};
  const maxCount = Math.max(1, Math.min(10, Number(media.maxCount) || 2));
  const maxBytes = Math.max(64 * 1024, Number(media.maxBytes) || 4 * 1024 * 1024);
  const maxPixels = Math.max(0, Number(media.maxPixels) || 0);
  const targets = urls.slice(0, maxCount);
  const deadline = Date.now() + 10000;
  const results = await Promise.allSettled(targets.map(async (url) => {
    try {
      const remaining = Math.max(500, deadline - Date.now());
      const res = await fetch(url, { signal: AbortSignal.timeout(Math.min(15000, remaining)) });
      if (!res.ok) return null;
      const mime = String(res.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
      if (!['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(mime)) return null;
      const buf = new Uint8Array(await res.arrayBuffer());
      if (buf.length > maxBytes) return null;
      if (maxPixels > 0) {
        const px = imagePixelCount(buf);
        if (px && px > maxPixels) return null;
      }
      const ref = await attachments.saveImage({ data: buf, mediaType: mime, name: 'qq-image' });
      return { type: 'image', attachment: ref };
    } catch { return null; }
  }));
  return results
    .map((r) => (r.status === 'fulfilled' ? r.value : null))
    .filter(Boolean);
}

export function imagePixelCount(buf) {
  try {
    const b = Buffer.from(buf);
    if (b.length >= 24 && b[0] === 0x89 && b[1] === 0x50) return b.readUInt32BE(16) * b.readUInt32BE(20);
    if (b.length >= 10 && b.toString('ascii', 0, 3) === 'GIF') return b.readUInt16LE(6) * b.readUInt16LE(8);
    if (b.length >= 4 && b[0] === 0xff && b[1] === 0xd8) {
      let i = 2;
      while (i + 3 < b.length) {
        if (b[i] !== 0xff) { i += 1; continue; }
        const marker = b[i + 1];
        i += 2;
        if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd9)) continue;
        if (i + 1 >= b.length) break;
        const len = b.readUInt16BE(i);
        if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker) && i + 7 <= b.length) {
          return b.readUInt16BE(i + 3) * b.readUInt16BE(i + 5);
        }
        i += len;
      }
    }
    if (b.length >= 30 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP' && b.toString('ascii', 12, 16) === 'VP8X') {
      return (b.readUIntLE(24, 3) + 1) * (b.readUIntLE(27, 3) + 1);
    }
  } catch {}
  return null;
}

function senderId(event) {
  return String(event?.sender?.user_id ?? event?.user_id ?? '');
}

const LIGHT_CATEGORIES = new Set(['activeTopic', 'pendingThought', 'memberImpression']);

export function buildWakeContext(core, key, currentRow = null, meta = null) {
  if (meta) meta.inlinedIds = [];
    const cfg = getConfig(core, 'advanced.socialV2.context', {});
  const contextWindow = Number(cfg.contextWindow) || 14;
  const wakeMessageLimit = Math.max(1, Math.min(50, Number(cfg.wakeMessageLimit) || 8));
  const wakeRecentLimit = Math.max(0, Math.min(20, Number(cfg.wakeRecentLimit) || 3));
  const wakeMaxChars = Math.max(200, Number(cfg.wakeMaxChars) || 6000);
  const inlineWakeMessages = cfg.inlineWakeMessages !== false;
  const wakeFoldOld = cfg.wakeFoldOld !== false;
  const rows = core.state.listInboxByKey(key, 200);
  const parse = (row) => { try { return JSON.parse(row.payload || '{}'); } catch { return {}; } };
  const inbox = rows.filter((row) => Number(row.id) !== Number(currentRow?.id)).map((row) => {
    const p = parse(row);
      return { id: `in:${row.id}`, rowId: row.id, at: Number(p.receivedAt ?? p.historyTime ?? row.created_at ?? 0) || 0, text: String(p.text ?? '').trim(), self: false, sender: String(p.senderName ?? p.raw?.user_id ?? ''), atSelf: Boolean(p.atSelf), state: row.state };
  }).filter((m) => m.text);
  const outboxRows = core.state.listOutboxByKey
    ? core.state.listOutboxByKey(key, 'sent', 200)
    : (core.state.listOutbox?.('sent', 200) ?? []).filter((row) => row.key === key);
  const outbox = outboxRows.map((row) => {
    const p = parse(row);
    return { id: `out:${row.id}`, at: Number(row.created_at ?? row.updated_at ?? 0) || 0, text: String(p.text ?? '').trim(), self: true, sender: '我' };
  }).filter((m) => m.text);
  const combined = [...inbox, ...outbox].sort((a, b) => a.at - b.at);
  const window = contextWindow > 0 ? combined.slice(-contextWindow) : combined;
  const unread = rows.filter((row) => row.state === 'received' && Number(row.id) !== Number(currentRow?.id)).sort((a, b) => Number(a.id) - Number(b.id));
  const unreadIds = new Set(unread.map((row) => `in:${row.id}`));
  const recent = window.filter((m) => !unreadIds.has(m.id)).slice(-wakeRecentLimit);
  const lines = [];
  if (recent.length) {
    lines.push('【最近消息】');
    for (const m of recent) lines.push(`- ${m.self ? '我' : (m.sender || '群友')}${m.atSelf ? '（@了你）' : ''}：${m.text}`);
  }
  if (unread.length) {
    if (!inlineWakeMessages) {
      lines.push(`【未读消息】有 ${unread.length} 条未读（未内联正文）`);
    } else {
      const overflow = Math.max(0, unread.length - wakeMessageLimit);
      const picked = wakeFoldOld ? unread.slice(-wakeMessageLimit) : unread.slice(0, wakeMessageLimit);
      if (meta) meta.inlinedIds = picked.map((row) => Number(row.id));
      if (wakeFoldOld && overflow > 0) lines.push(`【更早的未读已折叠】还有 ${overflow} 条更早的未读没有展开；它们只是背景，不要逐条回复。`);
      lines.push('【未读消息】');
      for (const row of picked) {
        const p = parse(row);
        lines.push(`- ${p.senderName || p.raw?.user_id || '群友'}${p.atSelf ? '（@了你）' : ''}：${String(p.text ?? '').trim()}`);
      }
      if (!wakeFoldOld && overflow > 0) lines.push(`【后面还有 ${overflow} 条未读未展示】`);
    }
  }
  if (!lines.length) return '';
  let block = `【唤醒上下文】\n${lines.join('\n')}`;
  if (block.length > wakeMaxChars) block = `${block.slice(0, wakeMaxChars - 1)}…`;
  return block;
}

/**
 * 概率唤醒的「这一段聊天」窗口：inbox + outbox 按时间排序的最后 N 条（4–6 条，代码硬限制）。
 * 含触发消息本身，也含机器人自己说过的话；不足 N 条就有多少给多少。
 * meta.inlinedIds = 窗口内状态仍是 received 的 inbox 行（投递后标 done）；meta.segmentCount = 实际条数。
 */
export function buildProbabilitySegment(core, key, currentRow = null, count = null, meta = null) {
  if (meta) { meta.inlinedIds = []; meta.segmentCount = 0; }
  const cfg = getConfig(core, 'advanced.socialV2.context', {});
  const wakeMaxChars = Math.max(200, Number(cfg.wakeMaxChars) || 6000);
  const cons = getConfig(core, 'advanced.socialV2.conservative', {});
  const wanted = count == null ? Number(cons.probabilityContextCount) : Number(count);
  const limit = Number.isFinite(wanted) && wanted > 0 ? Math.min(6, Math.max(4, Math.round(wanted))) : 6;
  const parse = (row) => { try { return JSON.parse(row.payload || '{}'); } catch { return {}; } };
  const inbox = core.state.listInboxByKey(key, 200).map((row) => {
    const p = parse(row);
    return {
      rowId: Number(row.id),
      at: Number(p.receivedAt ?? p.historyTime ?? row.created_at ?? 0) || 0,
      who: String(p.senderName || p.raw?.user_id || '群友'),
      text: String(p.text ?? '').trim(),
      isSelf: false,
      state: row.state,
    };
  }).filter((m) => m.text);
  // 触发消息如果不在 inbox 快照里（例如测试里传入的 currentRow），也把它补进来。
  if (currentRow && Number(currentRow.id) > 0 && !inbox.some((m) => m.rowId === Number(currentRow.id))) {
    const p = parse(currentRow);
    const text = String(p.text ?? '').trim();
    if (text) inbox.push({
      rowId: Number(currentRow.id),
      at: Number(p.receivedAt ?? p.historyTime ?? currentRow.created_at ?? 0) || 0,
      who: String(p.senderName || p.raw?.user_id || '群友'),
      text,
      isSelf: false,
      state: currentRow.state,
    });
  }
  const outboxRows = core.state.listOutboxByKey
    ? core.state.listOutboxByKey(key, 'sent', 200)
    : (core.state.listOutbox?.('sent', 200) ?? []).filter((row) => row.key === key);
  const outbox = outboxRows.map((row) => {
    const p = parse(row);
    return {
      rowId: null,
      at: Number(row.created_at ?? row.updated_at ?? 0) || 0,
      who: '我',
      text: String(p.text ?? '').trim(),
      isSelf: true,
      state: '',
    };
  }).filter((m) => m.text);
  const sorted = [...inbox, ...outbox].sort((a, b) => a.at - b.at);
  let picked = sorted.slice(-limit);
  const clip = (t) => (t.length > 300 ? `${t.slice(0, 300)}…` : t);
  const blockOf = (rows) => [
    `【这段群聊（最近 ${rows.length} 句）】`,
    ...rows.map((m) => `- ${m.isSelf ? '我' : (m.who || '群友')}：${clip(m.text)}`),
  ].join('\n');
  let block = blockOf(picked);
  while (picked.length > 1 && block.length > wakeMaxChars) {
    picked = picked.slice(1);
    block = blockOf(picked);
  }
  if (block.length > wakeMaxChars) block = `${block.slice(0, wakeMaxChars - 1)}…`;
  if (meta) {
    meta.segmentCount = picked.length;
    meta.inlinedIds = picked.filter((m) => m.rowId != null && m.state === 'received').map((m) => m.rowId);
  }
  return block;
}

export function recentConversationMessages(core, key, limit = 24) {
  const parse = (row) => { try { return JSON.parse(row.payload || '{}'); } catch { return {}; } };
  const inbox = core.state.listInboxByKey(key, 200).map((row) => {
    const p = parse(row);
    return { at: Number(p.receivedAt ?? p.historyTime ?? row.created_at ?? 0) || 0, who: String(p.senderName || p.raw?.user_id || '群友'), text: String(p.text ?? '').trim(), isSelf: false };
  });
  const outboxRows = core.state.listOutboxByKey
    ? core.state.listOutboxByKey(key, 'sent', 200)
    : (core.state.listOutbox?.('sent', 200) ?? []).filter((row) => row.key === key);
  const outbox = outboxRows.map((row) => {
    const p = parse(row);
    return { at: Number(row.created_at ?? row.updated_at ?? 0) || 0, who: '我', text: String(p.text ?? '').trim(), isSelf: true };
  });
  return [...inbox, ...outbox].filter((m) => m.text).sort((a, b) => a.at - b.at).slice(-Math.max(1, Number(limit) || 24));
}

export function createQQModule({ snowlumaAdapter = null, dshAdapter = null } = {}) {
  let coreRef = null;
  let snow = null;
  let dsh = null;
  let asr = null;
  let unsubscribe = null;
  let timer = null;
  let doubaoChatGuardOff = null;
  let background = null;
  let sessionManager = null;
  let lastArchiveRetryAt = 0;
  let connectionSignature = '';
let selfNickname = '';
let selfUserId = '';
  let draining = false;
  let flushing = false;
  let started = false;
  let toolsReady = false;
  let inboxRecovered = false;
  let toolReg = null;
  let toolsOff = null;
  const pending = new Map();
  const doubaoChatPending = new Map();
  const selfMessageIds = new Set();
  const sendTimes = [];
  const status = { state: 'stopped', connected: false, lastError: null, inboxProcessed: 0, outboxSent: 0 };

  const allowed = (key) => {
    const qq = coreRef?.config?.qq ?? {};
    if (key.startsWith('private:')) {
      const id = key.slice('private:'.length);
      if (qq.allowPrivate?.includes(id)) return true;
      return qq.allowAllWhenEmpty === true && !(qq.allowPrivate?.length || qq.allowGroups?.length);
    }
    if (key.startsWith('group:')) {
      const id = key.slice('group:'.length);
      if (qq.allowGroups?.includes(id)) return true;
      return qq.allowAllWhenEmpty === true && !(qq.allowPrivate?.length || qq.allowGroups?.length);
    }
    return false;
  };
  const qqPreset = () => coreRef?.config?.advanced?.socialV2?.agentPreset || coreRef?.config?.qq?.agentPreset;
  const qqConnectionSignature = (qq) => {
    const c = qq || {};
    return JSON.stringify([c.wsUrl || '', c.httpUrl || '', c.accessToken || '', c.snowlumaHome || '', c.snowlumaLauncher || '', c.autoStartSnowLuma !== false]);
  };

  function getLightMemory(sessionId) {
    const conv = coreRef?.state.getConversationBySession(sessionId);
    if (!conv) return null;
    return readLightMemory(coreRef, conv.key);
  }

  function setLightMemory(sessionId, memory) {
    const conv = coreRef?.state.getConversationBySession(sessionId);
    if (!conv) throw new Error('当前会话不是 QQ 会话');
    writeLightMemory(coreRef, conv.key, memory);
  }

  function inboxView(row) {
    let payload = {};
    try { payload = JSON.parse(row.payload || '{}'); } catch {}
    return { id: row.id, messageId: row.message_id, text: payload.text ?? '', state: row.state, receivedAt: row.created_at };
  }
  function contextForSession(sessionId) {
    const conv = coreRef.state.getConversationBySession(sessionId);
    if (!conv) throw new Error('当前会话不是 QQ 会话');
    const rows = coreRef.state.listInboxByKey(conv.key, 100);
    return { conv, rows };
  }
  function contextLimits() {
    const c = coreRef?.config?.advanced?.socialV2?.context ?? {};
    return {
      recent: Math.max(1, Math.min(100, Number(c.recentLimit) || 10)),
      unread: Math.max(1, Math.min(100, Number(c.unreadLimit) || 20)),
    };
  }
  async function loadSelfIdentity() {
    try {
      const info = await snow.request('get_login_info', {});
      const nick = String(info?.nickname ?? '').trim();
      if (nick) selfNickname = nick;
      const uid = String(info?.user_id ?? info?.userId ?? info?.uin ?? '').trim();
      if (uid) selfUserId = uid;
      coreRef.qqSelf = { userId: selfUserId, nickname: selfNickname };
    } catch {}
  }

  function enqueueOutbox(key, text, { idempotencyKey, inboxId = null, kind = 'text', file = '', name = '', replyTo = null, files = null, caption = '', targetUserId = null } = {}) {
    if (!coreRef) return null;
    if (kind === 'text' && !text) return null;
    if ((kind === 'record' || kind === 'file' || kind === 'sticker') && !file) return null;
    if (kind === 'image' && !(Array.isArray(files) && files.length)) return null;
    const payload = kind === 'record'
      ? { file: String(file), inboxId }
      : kind === 'file'
        ? { file: String(file), name: String(name || path.basename(String(file))), inboxId }
        : kind === 'image'
          ? { files: files.map(String), caption: String(caption ?? '').slice(0, 200), inboxId }
          : kind === 'sticker'
            ? { file: String(file), summary: String(name || ''), inboxId }
            : kind === 'poke'
              ? { targetUserId: targetUserId == null ? '' : String(targetUserId), inboxId }
              : { text: String(text), inboxId, replyTo: replyTo ?? null };
    const digestSource = kind === 'image' ? files.join('|') : kind === 'poke' ? String(targetUserId ?? '') : String(file || text);
    const res = coreRef.state.enqueueOutbox({
      idempotencyKey: idempotencyKey || `${key}|${now()}|${crypto.createHash('sha1').update(digestSource).digest('hex').slice(0, 12)}`,
      key,
      kind,
      payload,
    });
    return res;
  }

  function sendConfig() { return coreRef?.config?.advanced?.socialV2?.send ?? {}; }
  function pruneSendTimes(at = Date.now()) {
    while (sendTimes.length && at - sendTimes[0] >= 3600000) sendTimes.shift();
  }
  function sendRateDeferMs(at = Date.now(), cfg = sendConfig()) {
    pruneSendTimes(at);
    const minute = sendTimes.filter((t) => at - t < 60000).length;
    const maxMinute = Number(cfg.maxSendPerMinute) || 0;
    if (maxMinute > 0 && minute >= maxMinute) return 60000;
    const hour = sendTimes.filter((t) => at - t < 3600000).length;
    const maxHour = Number(cfg.maxSendPerHour) || 0;
    if (maxHour > 0 && hour >= maxHour) return 600000;
    return 0;
  }
  function sendGapMs(text, cfg = sendConfig()) {
    if (cfg.burstEnabled === false) return 0;
    let gap = 0;
    const min = Number(cfg.burstIntervalMinMs) || 0;
    const max = Number(cfg.burstIntervalMaxMs) || 0;
    if (max > 0) gap = Math.max(0, min + Math.random() * Math.max(0, max - min));
    else gap = Math.min(Number(cfg.maxGapMs) || Infinity, (Number(cfg.gapBaseMs) || 0) + String(text ?? '').length * (Number(cfg.gapPerCharMs) || 0));
    if (Math.random() < (Number(cfg.longGapProbability) || 0)) {
      const lmin = Number(cfg.longGapMinMs) || 0;
      const lmax = Math.max(lmin, Number(cfg.longGapMaxMs) || lmin);
      gap += lmin + Math.random() * (lmax - lmin);
    }
    return Math.max(0, Math.round(gap));
  }
  function deferQueuedAfter(row, gap, at = Date.now()) {
    if (!(gap > 0)) return;
    try {
      coreRef.state.deferOutboxAfter(row.key, row.id, at + Math.round(gap), at);
    } catch {}
  }
  /** 超时/连接中断这类失败无法确认对方是否已收到，自动重发会变成重复消息。 */
  function isAmbiguousSendError(error) {
    const name = String(error?.name ?? '');
    const msg = String(error?.message ?? error ?? '');
    if (/timeout/i.test(name)) return true;
    if (/before opening|not open/i.test(msg)) return false;
    return /timed?\s*out|timeout|closed|disconnect|reset|ECONNRESET|socket/i.test(msg);
  }
  function splitTextByChars(text, max) {
    const s = String(text ?? '');
    if (!(max > 0) || s.length <= max) return [s];
    const parts = [];
    let rest = s;
    const marks = '。！？；，、,.!?;';
    while (rest.length > max) {
      let cut = max;
      for (let i = max - 1; i >= Math.floor(max * 0.5); i -= 1) if (marks.includes(rest[i])) { cut = i + 1; break; }
      parts.push(rest.slice(0, cut).trim());
      rest = rest.slice(cut).trim();
    }
    if (rest) parts.push(rest);
    return parts;
  }

  async function flushOutbox() {
    if (flushing || !started || !coreRef) return;
    flushing = true;
    try {
      const rows = coreRef.state.listDueOutbox(now(), 50);
      for (const listed of rows) {
        if (!started) break;
        // 同一轮里前面的行可能刚被延后（失败重试/限速），这里重新读一次再判断是否仍然到期。
        const row = coreRef.state.getOutbox(listed.id);
        if (!row || row.state !== 'queued') continue;
        if (row.next_at && Number(row.next_at) > now()) continue;
        const rateCfg = sendConfig();
        const rateWait = (Number(rateCfg.maxSendPerMinute) || Number(rateCfg.maxSendPerHour)) ? sendRateDeferMs(now()) : 0;
        if (rateWait > 0) {
          coreRef.state.updateOutbox(row.id, { state: 'queued', attempts: row.attempts, error: 'send rate limited', nextAt: now() + rateWait });
          deferQueuedAfter(row, rateWait);
          continue;
        }
        let payload = {};
        try { payload = JSON.parse(row.payload || '{}'); } catch {
          coreRef.state.updateOutbox(row.id, { state: 'failed', attempts: row.attempts, error: 'bad payload JSON' });
          continue;
        }
        const text = String(payload.text ?? '');
        const media = row.kind === 'record' || row.kind === 'file' || row.kind === 'image' || row.kind === 'sticker' || row.kind === 'poke';
        if (!media && !text) {
          coreRef.state.updateOutbox(row.id, { state: 'failed', attempts: row.attempts, error: 'empty text' });
          continue;
        }
        try {
          const [kind, id] = String(row.key).split(':');
          let response;
          if (row.kind === 'record') {
            if (!payload.file) throw new Error('record outbox item missing file');
            response = kind === 'private'
              ? await snow.sendPrivateRecord(id, payload.file)
              : kind === 'group'
                ? await snow.sendGroupRecord(id, payload.file)
                : Promise.reject(new Error(`unknown QQ target: ${row.key}`));
          } else if (row.kind === 'file') {
            if (!payload.file) throw new Error('file outbox item missing file');
            const name = payload.name || path.basename(String(payload.file));
            if (kind === 'private') {
              if (typeof snow.sendPrivateFile !== 'function') throw new Error('SnowLuma adapter does not support private file upload');
              response = await snow.sendPrivateFile(id, payload.file, name);
            } else if (kind === 'group') {
              if (typeof snow.sendGroupFile !== 'function') throw new Error('SnowLuma adapter does not support group file upload');
              response = await snow.sendGroupFile(id, payload.file, name);
            } else {
              throw new Error(`unknown QQ target: ${row.key}`);
            }
          } else if (row.kind === 'image') {
            const files = Array.isArray(payload.files) ? payload.files.filter((f) => typeof f === 'string' && f) : [];
            if (!files.length) throw new Error('image outbox item missing files');
            const segments = [];
            if (payload.caption) segments.push({ type: 'text', data: { text: String(payload.caption).slice(0, 200) } });
            for (const file of files) segments.push({ type: 'image', data: { file: 'base64://' + fs.readFileSync(String(file)).toString('base64') } });
            response = kind === 'group'
              ? await snow.request('send_group_msg', { group_id: Number(id), message: segments })
              : kind === 'private'
                ? await snow.request('send_private_msg', { user_id: Number(id), message: segments })
                : Promise.reject(new Error(`unknown QQ target: ${row.key}`));
          } else if (row.kind === 'sticker') {
            if (!payload.file) throw new Error('sticker outbox item missing file');
            const message = [{ type: 'image', data: { file: payload.file, subType: 1, summary: payload.summary || '' } }];
            response = kind === 'group'
              ? await snow.request('send_group_msg', { group_id: Number(id), message })
              : kind === 'private'
                ? await snow.request('send_private_msg', { user_id: Number(id), message })
                : Promise.reject(new Error(`unknown QQ target: ${row.key}`));
          } else if (row.kind === 'poke') {
            if (kind === 'group') {
              if (!payload.targetUserId) throw new Error('group poke outbox item missing targetUserId');
              response = await snow.sendGroupPoke(id, String(payload.targetUserId));
            } else if (kind === 'private') {
              response = await snow.sendPrivatePoke(id);
            } else {
              throw new Error(`unknown QQ target: ${row.key}`);
            }
          } else {
            response = kind === 'private'
              ? await snow.sendPrivate(id, text, payload.replyTo ?? null)
              : kind === 'group'
                ? await snow.sendGroup(id, text, payload.replyTo ?? null)
                : Promise.reject(new Error(`unknown QQ target: ${row.key}`));
          }
          const externalId = response?.message_id != null ? String(response.message_id) : null;
          if (externalId) rememberSelfMessageId(externalId);
          coreRef.state.updateOutbox(row.id, { state: 'sent', attempts: row.attempts, externalId });
          const rateCfg2 = sendConfig();
          if (Number(rateCfg2.maxSendPerMinute) || Number(rateCfg2.maxSendPerHour)) { sendTimes.push(now()); pruneSendTimes(now()); }
          status.outboxSent += 1;
          const gapCfg = sendConfig();
          deferQueuedAfter(row, gapCfg.burstEnabled === false ? 0 : sendGapMs(text), now());
          if (payload.inboxId) {
            const msg = coreRef.state.getInbox(payload.inboxId);
            if (msg) coreRef.state.updateInbox(payload.inboxId, { state: 'done', attempts: msg.attempts });
          }
          coreRef.bus.emit('qq/outbox-sent', { key: row.key, externalId, idempotencyKey: row.idempotency_key });
        } catch (error) {
          const attempts = Number(row.attempts) + 1;
          const ambiguous = isAmbiguousSendError(error);
          const failed = ambiguous || attempts >= 3;
          const at = now();
          const retryDelay = failed ? 0 : Math.min(30000, 1000 * attempts);
          const message = String(error?.message ?? error);
          coreRef.state.updateOutbox(row.id, {
            state: failed ? 'failed' : 'queued',
            attempts,
            error: ambiguous ? `uncertain: ${message}` : message,
            nextAt: failed ? null : at + retryDelay,
          });
          if (!failed) deferQueuedAfter(row, retryDelay, at);
          if (failed && payload.inboxId) {
            try {
              const msg = coreRef.state.getInbox(payload.inboxId);
              if (msg && (msg.state === 'awaiting_send' || msg.state === 'awaiting_reply')) {
                coreRef.state.updateInbox(payload.inboxId, { state: 'error', attempts: msg.attempts, error: `outbox failed: ${message}` });
              }
            } catch {}
          }
          coreRef.log(`[qq] outbox send ${ambiguous ? 'uncertain' : `failed (${attempts}/3)`}: ${message}`);
        }
      }
    } finally {
      flushing = false;
    }
  }

  function pendingTimeoutMs() {
    const raw = Number(coreRef?.config?.advanced?.socialV2?.pendingTimeoutMs);
    return Number.isFinite(raw) && raw >= 60000 ? Math.min(raw, 3600000) : 20 * 60 * 1000;
  }

  /** 兜底回收：turn/end 丢失（DSH 取消、异常、事件丢失）时不能让 pending 永久占位。 */
  function reapStalePending(at = now()) {
    if (!coreRef) return 0;
    const limit = pendingTimeoutMs();
    let reaped = 0;
    for (const [sid, entry] of [...pending]) {
      const last = Number(entry.touchedAt ?? entry.startedAt ?? 0) || 0;
      if (last && at - last < limit) continue;
      pending.delete(sid);
      reaped += 1;
      coreRef.log(`[qq] pending timeout ${entry.key || sid}: ${Math.round((at - last) / 1000)}s without activity`);
      if (!entry.inboxId) continue;
      try {
        const row = coreRef.state.getInbox(entry.inboxId);
        if (!row) continue;
        if (row.state === 'processing' || row.state === 'awaiting_reply') {
          const attempts = Number(row.attempts) + 1;
          const retry = attempts < 3;
          coreRef.state.updateInbox(row.id, { state: retry ? 'received' : 'error', attempts, error: 'turn timeout; requeued', nextAt: retry ? at + 2000 * attempts : null });
        } else if (row.state === 'awaiting_send') {
          coreRef.state.updateInbox(row.id, { state: 'error', attempts: row.attempts, error: 'turn timeout after send' });
        }
      } catch {}
    }
    for (const [sid, entry] of [...doubaoChatPending]) {
      const last = Number(entry.touchedAt ?? entry.startedAt ?? 0) || 0;
      if (last && at - last < limit) continue;
      doubaoChatPending.delete(sid);
      reaped += 1;
      coreRef.log(`[qq] doubao chat pending timeout ${sid}`);
    }
    return reaped;
  }

  /** 启动时把上一次进程留下的中间态回收掉（processing / awaiting_*）。 */
  function recoveryMaxAgeMs() {
    const raw = Number(coreRef?.config?.advanced?.socialV2?.recoveryMaxAgeMs);
    return Number.isFinite(raw) && raw >= 60000 ? Math.min(raw, 7 * 24 * 3600000) : 6 * 3600000;
  }

  function recoverInboxOnBoot() {
    if (!coreRef?.state) return;
    const at = now();
    const maxAge = recoveryMaxAgeMs();
    const isStale = (row) => { const t = Number(row.updated_at) || 0; return t > 0 && at - t > maxAge; };
    const requeue = (row, reason) => {
      const attempts = Number(row.attempts) + 1;
      const retry = attempts < 3;
      coreRef.state.updateInbox(row.id, { state: retry ? 'received' : 'error', attempts, error: reason, nextAt: retry ? at : null });
    };
    try {
      for (const state of ['processing', 'awaiting_reply', 'awaiting_tool_send']) {
        for (const row of coreRef.state.listInbox(state, 500)) {
          // 太久以前的中间态不再重投，避免重启后突然回复几天前的旧消息。
          if (isStale(row)) {
            coreRef.state.updateInbox(row.id, { state: 'error', attempts: row.attempts, error: `stale ${state}; not recovered` });
            continue;
          }
          requeue(row, `recovered from ${state}`);
        }
      }
      for (const row of coreRef.state.listInbox('awaiting_send', 500)) {
        let outs = [];
        try { outs = coreRef.state.listOutboxForInbox(row.id); } catch {}
        if (outs.some((o) => o.state === 'queued')) continue; // flushOutbox 会继续发
        if (outs.some((o) => o.state === 'sent')) {
          coreRef.state.updateInbox(row.id, { state: 'done', attempts: row.attempts, error: 'recovered: outbox sent' });
          continue;
        }
        if (outs.some((o) => o.state === 'failed')) {
          coreRef.state.updateInbox(row.id, { state: 'error', attempts: row.attempts, error: 'recovered: outbox failed' });
          continue;
        }
        if (isStale(row)) {
          coreRef.state.updateInbox(row.id, { state: 'error', attempts: row.attempts, error: 'stale awaiting_send; not recovered' });
          continue;
        }
        requeue(row, 'recovered from awaiting_send');
      }
    } catch (error) {
      coreRef.log(`[qq] inbox recovery failed: ${String(error?.message ?? error)}`);
    }
  }

  let stickerFileCache = { file: '', mtimeMs: 0, size: 0, list: [] };
  function readStickersCached() {
    const file = dataPath(coreRef.dataDir, 'stickers.json');
    try {
      const st = fs.statSync(file);
      if (stickerFileCache.file !== file || stickerFileCache.mtimeMs !== st.mtimeMs || stickerFileCache.size !== st.size) {
        const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
        stickerFileCache = { file, mtimeMs: st.mtimeMs, size: st.size, list: Array.isArray(parsed) ? parsed : [] };
      }
      return stickerFileCache.list;
    } catch { return []; }
  }

  function stickerLine(s) {
    return `${s.no}. ${s.desc || ''}${s.usage ? `｜${s.usage}` : ''}`;
  }

  function stickerScore(s, query) {
    const q = String(query || '').toLowerCase();
    if (!q) return 0;
    const terms = [];
    for (const group of [s.keywords, s.tags, s.emotionAlt, [s.emotion, s.content, s.desc, s.usage, s.localNote]]) {
      if (Array.isArray(group)) for (const item of group) if (item) terms.push(String(item).toLowerCase());
      else if (group) terms.push(String(group).toLowerCase());
    }
    let score = 0;
    for (const term of terms) {
      if (!term) continue;
      if (q.includes(term)) score += term.length >= 2 ? 2 : 1;
      else if (term.length >= 2 && term.includes(q)) score += 0.5;
    }
    return score;
  }

  function stickerCandidates(queryText) {
    const cfg = getConfig(coreRef, 'advanced.socialV2.sticker', {});
    if (cfg.enabled === false || cfg.includeInPrompt === false) return { text: '', hash: '' };
    const list = readStickersCached().slice().sort((a, b) => (Number(a.no) || 0) - (Number(b.no) || 0));
    if (!list.length) return { text: '', hash: '' };
    const match = cfg.match ?? {};
    const topK = Math.max(1, Math.min(5, Math.min(Number(cfg.promptMaxStickers) || 3, Number(match.topK) || 3)));
    const minScore = Number.isFinite(Number(match.minScore)) ? Number(match.minScore) : 0.22;
    const scored = list
      .map((s) => ({ s, score: stickerScore(s, queryText), used: Number(s.useCount) || 0, lastUsedAt: Number(s.lastUsedAt) || 0 }))
      .sort((a, b) => b.score - a.score || a.used - b.used || a.lastUsedAt - b.lastUsedAt);
    let picked = scored.filter((x) => x.score >= minScore).slice(0, topK);
    if (picked.length < Math.min(2, topK)) {
      const used = new Set(picked.map((x) => x.s.no));
      picked = picked.concat(scored.filter((x) => !used.has(x.s.no)).slice(0, topK - picked.length));
    }
    const text = picked.map(({ s }) => stickerLine(s)).join('\n');
    return { text, hash: crypto.createHash('sha1').update(text).digest('hex') };
  }

  /** 判断轮说 reply → 在同一会话补一份完整增量（记忆/梗/人设规则/表情/发送节奏 + 这批消息）让模型真回话。 */
  async function continueJudgeReply(session, entry, turn) {
    if (!coreRef || !started) return;
    const key = entry.key;
    const conv = coreRef.state.getConversation(key);
    if (!conv?.sessionId) return;
    const judgeRow = entry.judgeRowId ? coreRef.state.getInbox(entry.judgeRowId) : null;
    let payload = {};
    try { payload = JSON.parse(judgeRow?.payload || '{}'); } catch {}
    const text = String(payload.text || '');
    // 新一轮 pending：这次是真正的“回复轮”
    pending.set(session.id, { inboxId: entry.inboxId, key, text: '', turn: null, outboundCount: 0, startedAt: now(), touchedAt: now(), judgeReplyRound: true });
    try {
      const wakeContext = buildWakeContext(coreRef, key, judgeRow || null, {});
      const imageBlocks = await buildImageBlocks(coreRef, payload.images).catch(() => []);
      const injectSig = promptStaticFingerprint(coreRef, key);
      const incremental = getConfig(coreRef, 'advanced.socialV2.inject.mode') === 'incremental'
        && conv.data?.injectSessionId === conv.sessionId && conv.data?.injectStaticHash === injectSig;
      const memorySig = promptMemoryFingerprint(coreRef, key);
      const memoryBlock = coreRef.memory?.getMemoryPrompt?.(6000, key) || '';
      const memoryRefresh = incremental && memoryBlock.trim() && conv.data?.injectMemoryHash !== memorySig ? memoryBlock : '';
      const stickerCfg = getConfig(coreRef, 'advanced.socialV2.sticker', {});
      const stickerInfo = stickerCandidates(text);
      const stickerWakeCount = (Number(conv.data?.stickerWakeCount) || 0) + 1;
      const stickerEvery = Math.max(1, Number(stickerCfg.matchEveryNWakes) || 1);
      const needStickerCatalog = Boolean(stickerInfo.text) && (stickerWakeCount === 1 || stickerWakeCount % stickerEvery === 0);
      const recallPromise = (async () => {
        try {
          const timed = await withTimeout(coreRef.memory?.vectorRecallAsync?.(text, 'qq', 600, key), 2000);
          if (timed) return timed;
          return coreRef.memory?.getVectorRecall?.(text, 'qq', 600) || null;
        } catch { return null; }
      })();
      const vectorRecall = await recallPromise;
      const replyPrompt = buildQQPrompt(coreRef, text, {
        lightMemory: getLightMemory(session.id), wakeContext, vectorRecall, incremental, memoryRefresh,
        stickerCatalog: needStickerCatalog ? stickerInfo.text : '', selfIdentity: { userId: selfUserId, nickname: selfNickname },
        atSelf: Boolean(payload.atSelf), conversationKey: key, batch: false, mustReply: false,
        judgeReply: true,
      });
      const promptContent = imageBlocks.length ? [{ type: 'text', text: replyPrompt }, ...imageBlocks] : replyPrompt;
      await dsh.prompt(conv.sessionId, promptContent);
      const convNow = coreRef.state.getConversation(key);
      if (convNow) coreRef.state.setConversation(key, { ...convNow, data: { ...convNow.data, injectSessionId: conv.sessionId, injectStaticHash: injectSig, injectMemoryHash: memorySig, stickerWakeCount, ...(needStickerCatalog ? { stickerInjectSessionId: conv.sessionId, stickerInjectHash: stickerInfo.hash } : {}) } });
      // reply 冷却（读 free.replyCooldownMs，默认 30 秒；直呼不受限）
      try {
        const st = advState(coreRef, key);
        const freeCfg = getConfig(coreRef, 'advanced.socialV2.free', {});
        st.replyCooldownUntil = now() + Math.max(0, Number(freeCfg.replyCooldownMs ?? 30000) || 0);
        saveAdvState(coreRef, key, st);
      } catch {}
      coreRef.log(`[qq] judge reply -> full reply prompt ${key}`);
    } catch (error) {
      try { pending.delete(session.id); } catch {}
      coreRef.log(`[qq] judge reply prompt failed: ${String(error?.message ?? error)}`);
    }
  }

  async function drainInbox() {
    if (draining || !started || !coreRef) return;
    if (!toolsReady) return;
    draining = true;
    try {
      for (let i = 0; i < 50; i += 1) {
        const rows = coreRef.state.listDueInbox(now(), 1);
        if (!rows.length) break;
        const row = rows[0];
        coreRef.state.updateInbox(row.id, { state: 'processing', attempts: row.attempts });
        try {
          const payload = JSON.parse(row.payload || '{}');
          const key = row.key;
          if (!allowed(key)) {
            coreRef.state.updateInbox(row.id, { state: 'ignored', attempts: row.attempts, error: 'not allowed' });
            continue;
          }
          if (coreRef.budget?.status?.().blocked?.qq) {
            coreRef.state.updateInbox(row.id, { state: 'received', attempts: row.attempts, error: 'QQ budget exceeded; deferred until next day', nextAt: nextLocalMidnight() });
            status.lastError = 'QQ budget exceeded';
            coreRef.log('[qq] budget exceeded; message deferred until next day');
            break;
          }
          const gate = evaluateWakeGate(coreRef, key, row, payload);
          if (!gate.wake) {
            if (gate.retryable === true) {
              // 只有临时性拦截才重试；重试间隔：sleep 到点、收尾冷却、限速/额度/鱼群。
              coreRef.state.updateInbox(row.id, { state: 'received', attempts: row.attempts, error: gate.error || gate.reason || 'deferred', nextAt: now() + ((gate.reason === 'batch' || gate.reason === 'judge') ? Math.max(200, Number(gate.retryAfterMs) || 1000) : Math.max(15000, Number(gate.retryAfterMs) || 60000)) });
            } else {
              // 未触发（diving）/刷屏/垃圾消息：只决定一次，不再每 15 秒重掷概率。
              coreRef.state.updateInbox(row.id, { state: 'ignored', attempts: row.attempts, error: gate.error || gate.reason || 'not triggered', nextAt: null });
            }
            continue;
          }
          let conv = coreRef.state.getConversation(key);
          if (conv?.data?.pendingRollover) {
            try { conv = await sessionManager.completeRollover(key, conv); }
            catch (error) { coreRef.log(`[qq] complete rollover failed: ${String(error?.message ?? error)}`); }
          }
          if (!conv?.sessionId) {
            const sessionId = `session-${crypto.randomUUID()}`;
    const workspacePath = getConfig(coreRef, 'qq.workspacePath', '') || dataPath(coreRef.dataDir, 'agents');
            await dsh.ensureSession({
              sessionId,
              workspacePath,
      workspaceTitle: getConfig(coreRef, 'qq.workspaceTitle'),
            agentPreset: qqPreset(),
            });
            conv = coreRef.state.setConversation(key, { sessionId, preset: qqPreset() || '', lastTurn: null, data: {} });
          }
          if (pending.has(conv.sessionId)) {
            coreRef.state.updateInbox(row.id, { state: 'received', attempts: row.attempts, nextAt: now() + 250 });
            continue;
          }
          const isJudgeWake = gate.reason === 'judge';
          pending.set(conv.sessionId, { inboxId: row.id, key, text: '', turn: null, outboundCount: 0, startedAt: now(), touchedAt: now() });
          if (isJudgeWake) {
            try { const pe = pending.get(conv.sessionId); pe.judge = true; pe.judgeRowId = row.id; pe.judgeTouchedAt = now(); } catch {}
          }
          const closureAddon = buildWakeAddon(coreRef, key);
          const wakeMeta = {};
          const isProbabilityWake = gate.reason === 'probability';
          const wakeContext = isProbabilityWake
            ? buildProbabilitySegment(coreRef, key, row, null, wakeMeta)
            : buildWakeContext(coreRef, key, row, wakeMeta);
          const recallPromise = (async () => {
            const query = payload.text || '';
            const timed = await withTimeout(coreRef.memory?.vectorRecallAsync?.(query, 'qq', 600, key), 2000);
            if (timed) return timed;
            try { return coreRef.memory?.getVectorRecall?.(query, 'qq', 600) || null; } catch { return null; }
          })();
          const imagePromise = buildImageBlocks(coreRef, payload.images).catch(() => []);
          const handoff = takeHandoff(conv);
          const injectSig = promptStaticFingerprint(coreRef, key);
          const memorySig = promptMemoryFingerprint(coreRef, key);
    const incremental = getConfig(coreRef, 'advanced.socialV2.inject.mode') === 'incremental'
            && conv.data?.injectSessionId === conv.sessionId && conv.data?.injectStaticHash === injectSig;
          const memoryBlock = coreRef.memory?.getMemoryPrompt?.(6000, key) || '';
          const memoryRefresh = incremental && memoryBlock.trim() && conv.data?.injectMemoryHash !== memorySig ? memoryBlock : '';
    const stickerCfg = getConfig(coreRef, 'advanced.socialV2.sticker', {});
          const stickerInfo = stickerCandidates(payload.text || '');
          const stickerWakeCount = (Number(conv.data?.stickerWakeCount) || 0) + 1;
          const stickerEvery = Math.max(1, Number(stickerCfg.matchEveryNWakes) || 1);
          const needStickerCatalog = Boolean(stickerInfo.text) && (stickerWakeCount === 1 || stickerWakeCount % stickerEvery === 0);
          const [vectorRecall, imageBlocks] = await Promise.all([recallPromise, imagePromise]);
          let promptText = '';
          if (isJudgeWake) {
            // always 模式：普通群消息 → 判断轮（瘦身 prompt）：只看消息 + 判断指令；模型回 reply 或 skip。
            // 只有 reply 才在同一轮补完整增量让它真回；skip 记录 skipped、不注入任何东西。
            // 例外：会话还没注入过静态段（新会话/刚 rollover）→ 这一轮走完整 prompt（首轮全量），不让判断轮缺人设。
            const injected = conv.data?.injectSessionId === conv.sessionId && conv.data?.injectStaticHash === injectSig;
            if (!injected) {
              promptText = `${handoff ? `${handoff}\n\n` : ''}${buildQQPrompt(coreRef, payload.text || '', { lightMemory: getLightMemory(conv.sessionId), wakeContext, vectorRecall, incremental, memoryRefresh, stickerCatalog: needStickerCatalog ? stickerInfo.text : '', selfIdentity: { userId: selfUserId, nickname: selfNickname }, atSelf: Boolean(payload.atSelf), conversationKey: key, batch: true, mustReply: false, wakeReason: gate.reason, probabilitySegmentCount: wakeMeta.segmentCount || 0 })}${closureAddon ? `\n\n${closureAddon}` : ''}`;
              try { pending.get(conv.sessionId).judge = false; } catch {}
            } else {
              const judgeCtx = buildWakeContext(coreRef, key, row, wakeMeta) || '';
              promptText = buildJudgePrompt(coreRef, key, judgeCtx, payload.text || '');
              try { pending.get(conv.sessionId).judge = true; } catch {}
              try { recordJudgeRound(coreRef, key, now()); } catch {}
            }
          } else {
            promptText = `${handoff ? `${handoff}\n\n` : ''}${buildQQPrompt(coreRef, payload.text || '', { lightMemory: getLightMemory(conv.sessionId), wakeContext, vectorRecall, incremental, memoryRefresh, stickerCatalog: needStickerCatalog ? stickerInfo.text : '', selfIdentity: { userId: selfUserId, nickname: selfNickname }, atSelf: Boolean(payload.atSelf), conversationKey: key, batch: false, mustReply: Boolean(gate.direct), wakeReason: gate.reason, probabilitySegmentCount: wakeMeta.segmentCount || 0 })}${closureAddon ? `\n\n${closureAddon}` : ''}`;
          }
          const promptContent = imageBlocks.length ? [{ type: 'text', text: promptText }, ...imageBlocks] : promptText;
          try {
            await dsh.prompt(conv.sessionId, promptContent);
          } catch (error) {
            if (!imageBlocks.length) throw error;
            await dsh.prompt(conv.sessionId, promptText);
          }
          const convNow = coreRef.state.getConversation(key);
          if (convNow) coreRef.state.setConversation(key, { ...convNow, data: { ...convNow.data, ...(convNow.data?.pendingHandoff ? { pendingHandoff: '', pendingHandoffAt: 0 } : {}), injectSessionId: conv.sessionId, injectStaticHash: injectSig, injectMemoryHash: memorySig, stickerWakeCount, ...(needStickerCatalog ? { stickerInjectSessionId: conv.sessionId, stickerInjectHash: stickerInfo.hash } : {}) } });
          // 已内联展示给模型的未读消息标记为已消费，避免轮次结束后又被逐条唤醒重复回复。
          for (const id of wakeMeta.inlinedIds ?? []) {
            try {
              const r = coreRef.state.getInbox(id);
              if (r && r.state === 'received') coreRef.state.updateInbox(id, { state: 'done', attempts: r.attempts, error: 'inlined in wake context' });
            } catch {}
          }
          coreRef.state.updateInbox(row.id, { state: 'awaiting_reply', attempts: row.attempts });
          markWake(coreRef, key, gate.reason, now());
          // original 模式：直呼只回这一条，不再自动进入 10 分钟 active；普通群消息靠提问/5% 概率等闸门。
          coreRef.bus.emit('qq/message-delivered', { key, sessionId: conv.sessionId, inboxId: row.id });
        } catch (error) {
          const attempts = Number(row.attempts) + 1;
          const current = pending.get(coreRef.state.getConversation(row.key)?.sessionId);
          if (current?.inboxId === row.id) pending.delete(coreRef.state.getConversation(row.key)?.sessionId);
          const retry = attempts < 3;
          coreRef.state.updateInbox(row.id, { state: retry ? 'received' : 'error', attempts, error: String(error?.message ?? error), nextAt: retry ? now() + 2000 * attempts : null });
          status.lastError = String(error?.message ?? error);
          coreRef.log(`[qq] inbox delivery failed: ${status.lastError}`);
        }
      }
    } finally {
      draining = false;
    }
  }

  /**
   * 从 DSH 的 tokenMeter 读「当前上下文压力」和「模型窗口」（模型无关，随路由模型变化）。
   * measure().totalTokens 为主（replay-aware，compaction 后按新 surface 重算；没有 provider usage 也能估）。
   * contextPressure 只取 contextWindow（最新 request/context 的窗口）；pressureTokens 是上次 provider
   * 报的 prompt 大小，compaction 后会过期，不能当当前上下文（见 pickContextTokens）。
   */
  function readSessionContext(session, eventTime) {
    const out = { contextTokens: 0, contextWindow: 0, contextSource: '', contextAt: 0 };
    try {
      const meter = coreRef?.ctx?.get?.('tokenMeter') ?? coreRef?.ctx?.tokenMeter ?? coreRef?.services?.get?.('tokenMeter') ?? null;
      if (meter) {
        let pressure = null;
        try { pressure = typeof meter.contextPressure === 'function' ? meter.contextPressure(session) : null; } catch {}
        let measured = null;
        try { measured = typeof meter.measure === 'function' ? meter.measure(session) : null; } catch {}
        const picked = pickContextTokens(pressure, measured);
        if (picked.tokens > 0) { out.contextTokens = picked.tokens; out.contextSource = picked.source; }
        out.contextWindow = Number(pressure?.contextWindow) || 0;
      }
    } catch (error) {
      coreRef.log(`[qq] context meter failed: ${String(error?.message ?? error)}`);
    }
    // tokenMeter 和 usage 都拿不到时，用会话消息字符数粗估，避免 rollover 只能靠轮数兜底。
    if (!out.contextTokens && typeof session?.deriveMessages === 'function') {
      try {
        const messages = session.deriveMessages();
        if (Array.isArray(messages) && messages.length) {
          let chars = 0;
          for (const message of messages) {
            const content = message?.content;
            if (typeof content === 'string') { chars += content.length; continue; }
            if (!Array.isArray(content)) continue;
            for (const block of content) {
              if (typeof block?.text === 'string') chars += block.text.length;
              else if (block?.type === 'image' || block?.type === 'image_url') chars += 1200;
              else if (block != null) { try { chars += JSON.stringify(block).length; } catch {} }
            }
          }
          const estimated = Math.ceil(chars / 3.5);
          if (estimated > 0) { out.contextTokens = estimated; out.contextSource = 'estimated-messages'; }
        }
      } catch {}
    }
    if (!out.contextWindow) {
      try { out.contextWindow = Number(session?.requestContext?.()?.contextWindow) || 0; } catch {}
    }
    if (out.contextTokens) out.contextAt = Number(eventTime) || now();
    return out;
  }

  function onSessionEvent(session, event) {
    if (!started || !coreRef || !session?.id) return;
    if (doubaoChatPending.has(session.id)) { onDoubaoChatEvent(session, event); return; }
    const entry = pending.get(session.id);
    if (!entry) return;
    entry.touchedAt = now();
    const type = event?.type;
    if (type === 'request/context') {
      const win = Number(event.data?.contextWindow) || 0;
      if (win > 0) entry.contextWindow = win;
      return;
    }
    if (type === 'turn/start') {
      entry.turn = event.data?.turn ?? entry.turn;
      entry.text = '';
      return;
    }
    if (type === 'assistant/message') {
      for (const block of event.data?.message?.content ?? []) {
        if (block?.type === 'text' && typeof block.text === 'string') entry.text += block.text;
      }
      let usage = event.data?.usage;
      if (!usage && Array.isArray(event.data?.stream)) {
        for (let i = event.data.stream.length - 1; i >= 0; i -= 1) if (event.data.stream[i]?.usage !== undefined) { usage = event.data.stream[i].usage; break; }
      }
      if (usage) entry.usageContextTokens = totalTokensOf(normalizeUsage(usage));
      return;
    }
    if (type !== 'turn/end') return;
    const turn = event.data?.turn ?? entry.turn ?? 0;
    const finalText = entry.text.trim();
    pending.delete(session.id);
    const actionTaken = Boolean(entry.toolSent || finalText);
    // 等待过消息 / 主动设置过唤醒状态也算“有动作”，避免静默观察后去睡被 noActionLimit 清掉 triggers。
    const engaged = Boolean(actionTaken || entry.wakeConfigSet);
    if (actionTaken) recordReply(coreRef, entry.key, now());
    if (replyModeFor(coreRef, entry.key) === 'conservative') {
      const advSt = advState(coreRef, entry.key);
      if (engaged) {
        if (advSt.noActionCount) { advSt.noActionCount = 0; saveAdvState(coreRef, entry.key, advSt); }
      } else {
        advSt.noActionCount = (Number(advSt.noActionCount) || 0) + 1;
        const consCfg = getConfig(coreRef, 'advanced.socialV2.conservative', {});
        const limit = Math.max(0, Number(consCfg.noActionLimit) || 0);
        if (limit > 0 && advSt.noActionCount >= limit) {
          advSt.noActionCount = 0;
          coreRef.log(`[qq] ${entry.key} 连续 ${limit} 次唤醒无动作，已重置计数`);
        }
        saveAdvState(coreRef, entry.key, advSt);
      }
    }
    try {
      const ctxInfo = readSessionContext(session, event.time);
      if (ctxInfo.contextTokens > 0) {
        entry.contextTokens = ctxInfo.contextTokens;
        entry.contextSource = ctxInfo.contextSource;
        entry.contextAt = ctxInfo.contextAt;
      } else if (entry.usageContextTokens) {
        entry.contextTokens = entry.usageContextTokens;
        entry.contextSource = 'usage';
        entry.contextAt = Number(event.time) || now();
      }
      if (ctxInfo.contextWindow > 0) entry.contextWindow = ctxInfo.contextWindow;
      if (entry.contextTokens > 0) coreRef.log(`[qq] context ${entry.key}: ${entry.contextTokens}/${entry.contextWindow || '?'} (${entry.contextSource || '?'})`);
    } catch (error) { coreRef.log(`[qq] context meter read failed: ${String(error?.message ?? error)}`); }
    try { sessionManager?.queueRollover(session, entry, turn); } catch (error) { coreRef.log(`[qq] rollover check failed: ${String(error?.message ?? error)}`); }
    if (getConfig(coreRef, 'advanced.socialV2.engine.mode') === 'machine') {
      try {
        const mc = coreRef.state.getConversation(entry.key);
        if (mc && !mc.data?.pendingRollover) coreRef.state.setConversation(entry.key, { ...mc, data: { ...mc.data, pendingRollover: true } });
      } catch {}
    }
    if (entry.judge) {
      // always 判断轮结束：模型只该输出 reply 或 skip。
      const verdict = parseJudgeVerdict(finalText);
      if (verdict === 'reply') {
        try {
          pending.delete(session.id);
        } catch {}
        continueJudgeReply(session, entry, turn).catch((error) => { coreRef.log(`[qq] judge reply failed: ${String(error?.message ?? error)}`); safeDrain(); });
        return;
      }
      // skip（或无法判断）：这批消息结束、留作【最近消息】给后文参考；不注入、不回复。
      try {
        const judgeRow = entry.judgeRowId ? coreRef.state.getInbox(entry.judgeRowId) : null;
        if (judgeRow && judgeRow.state !== 'done') coreRef.state.updateInbox(entry.judgeRowId, { state: 'skipped', attempts: judgeRow.attempts, error: 'judge skip' });
        // 同一批里其他已内联的未读消息也一并标 skipped（它们已经给模型看过，不再重判）
        for (const r of coreRef.state.listInboxByKey(entry.key, 50)) {
          if (r.state === 'received' && Number(r.id) !== Number(entry.judgeRowId)) {
            let p2 = {}; try { p2 = JSON.parse(r.payload || '{}'); } catch {}
            if (p2 && p2.receivedAt && Number(p2.receivedAt) <= (Number(entry.judgeTouchedAt) || 0)) {
              try { coreRef.state.updateInbox(r.id, { state: 'skipped', attempts: r.attempts, error: 'judge skip' }); } catch {}
            }
          }
        }
      } catch {}
      coreRef.log(`[qq] judge skip ${entry.key} (verdict=${verdict || 'none'})`);
      safeDrain();
      return;
    }
    if (entry.markedRead) {
      // qq_mark_read / qq_close_conversation 已经收尾（inbox 已 done）：本轮不再走兜底发送，但仍已过 queueRollover 计数。
      safeDrain();
      return;
    }
    if (entry.toolSent) {
      commitProactiveOutcome(entry, entry.lastToolText || finalText);
      safeDrain();
      return;
    }
    const row = coreRef.state.getInbox(entry.inboxId);
    if (!finalText) {
      if (row) coreRef.state.updateInbox(entry.inboxId, { state: 'done', attempts: row.attempts, error: 'empty assistant text' });
      safeDrain();
      return;
    }
    const conv = coreRef.state.getConversation(entry.key);
    if (conv) coreRef.state.setConversation(entry.key, { ...conv, lastTurn: turn, data: { ...conv.data, lastReplyAt: now() } });
    if (getConfig(coreRef, 'qq.autoReplyFallback') !== false) {
      const fallbackText = stripPurposeMemo(finalText);
      if (shouldFallbackSend({ text: fallbackText, sendToolSucceeded: Boolean(entry.toolSent), fallbackEnabled: true })) {
        enqueueOutbox(entry.key, fallbackText, { idempotencyKey: `${session.id}|turn:${turn}|reply`, inboxId: entry.inboxId });
        commitProactiveOutcome(entry, fallbackText);
        safeFlush();
      } else {
        if (row) coreRef.state.updateInbox(entry.inboxId, { state: 'done', attempts: row.attempts, error: 'internal thought filtered' });
        coreRef.log(`[qq] fallback suppressed (${entry.key}): ${finalText.slice(0, 80)}`);
      }
    } else if (row) {
      coreRef.state.updateInbox(entry.inboxId, { state: 'done', attempts: row.attempts, error: 'no tool send (fallback disabled)' });
    }
    safeDrain();
  }

  /** 本轮出站统一闸门：所有会往 QQ 发东西的入口都先过这里（文本/语音/图片/表情/拍一拍/跨会话直发）。 */
  function guardOutbound(sessionId, count = 1) {
    const entry = pending.get(sessionId);
    if (!entry) return { entry: null };
    const sCfg = sendConfig();
    const mode = replyModeFor(coreRef, entry.key);
    const modeCfg = mode === 'free' ? getConfig(coreRef, 'advanced.socialV2.free', {}) : getConfig(coreRef, 'advanced.socialV2.conservative', {});
    const guard = mode === 'free'
      ? { enabled: true, maxOutboundPerTurn: modeCfg.maxOutboundPerTurn }
      : { enabled: modeCfg.tokenGuardEnabled !== false, maxOutboundPerTurn: modeCfg.maxOutboundPerTurn };
    if (sCfg.burstEnabled !== false && Number(sCfg.burstMaxMessages) > 0) guard.maxOutboundPerTurn = Math.min(Number(guard.maxOutboundPerTurn) || 10, Number(sCfg.burstMaxMessages));
    // 2027-01-01：0 = 关闭（不限条数）或 tokenGuard.enabled=false → 不调用判定
    if (guard.enabled === false || !(Number(guard.maxOutboundPerTurn) > 0)) return { entry };
    const outbound = evaluateOutbound({ used: Number(entry.outboundCount) || 0, count, guard });
    if (outbound.blocked) throw new Error(outbound.error || 'Token 防爆破：本轮发送次数已用完');
    entry.outboundCount = outbound.next;
    return { entry };
  }

  function rememberSelfMessageId(id) {
    if (!id) return;
    selfMessageIds.add(id);
    if (selfMessageIds.size > 1000) {
      const first = selfMessageIds.values().next().value;
      selfMessageIds.delete(first);
    }
  }

  function safeDrain() {
    drainInbox().catch((error) => coreRef?.log?.(`[qq] drain failed: ${String(error?.message ?? error)}`));
  }

  function safeFlush() {
    flushOutbox().catch((error) => coreRef?.log?.(`[qq] flush failed: ${String(error?.message ?? error)}`));
  }

  function beginDirectSend() {
    const sc = sendConfig();
    const wait = (Number(sc.maxSendPerMinute) || Number(sc.maxSendPerHour)) ? sendRateDeferMs(now()) : 0;
    if (wait > 0) throw new Error(`发送频率限制：约 ${Math.ceil(wait / 1000)} 秒后再试`);
  }

  const HANDOFF_MAX_AGE_MS = 24 * 60 * 60 * 1000;
  /** 读取一次性交接块；超过 24 小时视为过期，不再注入。 */
  function takeHandoff(conv, at = now()) {
    const text = String(conv?.data?.pendingHandoff ?? '');
    if (!text) return '';
    const ts = Number(conv.data?.pendingHandoffAt) || 0;
    if (ts && at - ts > HANDOFF_MAX_AGE_MS) return '';
    return text;
  }

  function clearHandoff(key) {
    try {
      const cur = coreRef?.state?.getConversation(key);
      if (!cur) return;
      if (!cur.data?.pendingHandoff && !cur.data?.pendingHandoffAt) return;
      coreRef.state.setConversation(key, { ...cur, data: { ...cur.data, pendingHandoff: '', pendingHandoffAt: 0 } });
    } catch {}
  }

  function sendFromSession(sessionId, text, opts = {}) {
    if (!coreRef || !text) return { ok: false, error: 'empty message' };
    const entry = pending.get(sessionId);
    const conv = coreRef.state.getConversationBySession(sessionId);
    if (!entry && !conv) return { ok: false, error: '当前会话不是 SurfCore 一体版管理的 QQ 会话' };
    const key = entry?.key ?? conv.key;
    const sCfg = sendConfig();
    const rawText = String(text ?? '');
    const maxChars = Number(sCfg.maxMessageChars) || 0;
    const parts = maxChars ? splitTextByChars(rawText, maxChars).filter(Boolean) : (rawText ? [rawText] : []);
    if (!parts.length) return { ok: false, error: 'empty message' };
    guardOutbound(sessionId, parts.length);
    if (entry) entry.lastToolText = String(text ?? '');
    if (entry) {
      entry.toolSent = true;
      const row = coreRef.state.getInbox(entry.inboxId);
      if (row) coreRef.state.updateInbox(entry.inboxId, { state: 'awaiting_send', attempts: row.attempts });
    }
    // 幂等键按「会话 + 轮次 + tool call」稳定下来：同一轮重试不会重复发，也不会把不同轮的消息误判成重复。
    const callId = String(opts.toolCallId ?? '').trim();
    const keyBase = entry ? `${sessionId}|turn:${entry.turn ?? 'na'}|${callId}` : `${sessionId}|out|${Date.now()}`;
    let res = null;
    for (let i = 0; i < parts.length; i += 1) {
      res = enqueueOutbox(key, parts[i], {
        idempotencyKey: `${keyBase}|${i}|${crypto.createHash('sha1').update(parts[i]).digest('hex').slice(0, 12)}`,
        inboxId: entry?.inboxId ?? null,
        replyTo: opts.replyToMessageId ?? null,
      });
    }
    safeFlush();
    return { ok: true, id: res?.id ?? null, queued: true };
  }

  function sendVoiceFromSession(sessionId, file, opts = {}) {
    if (!coreRef || !file) return { ok: false, error: 'empty voice file' };
    const entry = pending.get(sessionId);
    const conv = coreRef.state.getConversationBySession(sessionId);
    if (!entry && !conv) return { ok: false, error: '当前会话不是 SurfCore 一体版管理的 QQ 会话' };
    const key = entry?.key ?? conv.key;
    guardOutbound(sessionId, 1);
    if (entry) {
      entry.toolSent = true;
      const row = coreRef.state.getInbox(entry.inboxId);
      if (row) coreRef.state.updateInbox(entry.inboxId, { state: 'awaiting_send', attempts: row.attempts });
    }
    const callId = String(opts.toolCallId ?? '').trim();
    const keyBase = entry ? `${sessionId}|turn:${entry.turn ?? 'na'}|voice|${callId}` : `${sessionId}|voice|${Date.now()}`;
    const res = enqueueOutbox(key, '', {
      kind: 'record',
      file: String(file),
      idempotencyKey: `${keyBase}|${crypto.createHash('sha1').update(String(file)).digest('hex').slice(0, 12)}`,
      inboxId: entry?.inboxId ?? null,
    });
    safeFlush();
    return { ok: true, id: res?.id ?? null, queued: true };
  }

  function safeDoubaoImages(files) {
    let root = '';
    try { root = fs.realpathSync(dataPath(coreRef.dataDir, 'agents', 'doubao-images')); } catch { return []; }
    const out = [];
    for (const f of Array.isArray(files) ? files : []) {
      try {
        const real = fs.realpathSync(String(f));
        if (!real.startsWith(root + path.sep)) continue;
        const st = fs.statSync(real);
        if (!st.isFile() || st.size <= 0 || st.size > 12 * 1024 * 1024) continue;
        out.push(real);
      } catch {}
    }
    return out;
  }

  function sniffImageExt(buf) {
    if (!buf || buf.length < 4) return '';
    if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return '.png';
    if (buf[0] === 0xff && buf[1] === 0xd8) return '.jpg';
    if (buf.length >= 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return '.webp';
    if (buf.toString('ascii', 0, 4) === 'GIF8') return '.gif';
    return '';
  }

  async function downloadRefImagesFromMessage(key, refMessageId) {
    const ref = String(refMessageId ?? '').trim();
    if (!ref) return [];
    let rows = [];
    try { rows = coreRef.state.listInboxByKey(key, 500) || []; } catch {}
    const hit = rows.find((r) => String(r.message_id ?? '') === ref || String(r.id) === ref);
    if (!hit) throw new Error('没有找到参考图消息');
    let p = {};
    try { p = JSON.parse(hit.payload || '{}'); } catch {}
    const urls = Array.isArray(p.images) ? p.images.filter((u) => typeof u === 'string' && u.trim()) : [];
    if (!urls.length) throw new Error('这条消息里没有图片');
    const dir = dataPath(coreRef.dataDir, 'agents', 'doubao-images');
    fs.mkdirSync(dir, { recursive: true });
    const files = [];
    for (let i = 0; i < Math.min(2, urls.length); i += 1) {
      try {
        const res = await fetch(String(urls[i]), { signal: AbortSignal.timeout(20000) });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const buf = Buffer.from(await res.arrayBuffer());
        if (!buf.length) throw new Error('空文件');
        if (buf.length > 12 * 1024 * 1024) throw new Error('图片超过 12MB');
        const ct = String(res.headers.get('content-type') || '').toLowerCase();
        const ext = sniffImageExt(buf) || (ct.includes('png') ? '.png' : ct.includes('webp') ? '.webp' : ct.includes('gif') ? '.gif' : (ct.includes('jpeg') || ct.includes('jpg')) ? '.jpg' : '');
        if (!ext) throw new Error('返回的不是图片');
        const file = path.join(dir, `ref-${Date.now()}-${i}${ext}`);
        fs.writeFileSync(file, buf);
        files.push(file);
      } catch (err) {
        throw new Error(`参考图下载失败：${String(err?.message ?? err)}`);
      }
    }
    return files;
  }

  async function sendImagesFromSession(sessionId, files, caption = '', maxImages = 1, opts = {}) {
    if (!coreRef || !started) return { ok: false, error: 'not started' };
    const entry = pending.get(sessionId);
    const conv = coreRef.state.getConversationBySession(sessionId);
    if (!entry && !conv) return { ok: false, error: '当前会话不是 SurfCore 一体版管理的 QQ 会话' };
    const key = entry?.key ?? conv.key;
    const m = /^(group|private):(\d+)$/.exec(key);
    if (!m) throw new Error('key 格式无效');
    const scImg = sendConfig();
    const wait = (Number(scImg.maxSendPerMinute) || Number(scImg.maxSendPerHour)) ? sendRateDeferMs(now()) : 0;
    if (wait > 0) throw new Error(`发送频率限制：约 ${Math.ceil(wait / 1000)} 秒后再试`);
    const safe = safeDoubaoImages(files).slice(0, Math.max(1, Math.min(3, Number(maxImages) || 1)));
    if (!safe.length) throw new Error('没有可发送的图片文件');
    guardOutbound(sessionId, safe.length);
    const callId = String(opts.toolCallId ?? '').trim();
    const keyBase = entry ? `${sessionId}|turn:${entry.turn ?? 'na'}|image|${callId}` : `${sessionId}|image|${Date.now()}`;
    const digest = crypto.createHash('sha1').update(safe.join('|')).digest('hex').slice(0, 12);
    const res = enqueueOutbox(key, '', {
      kind: 'image',
      files: safe,
      caption,
      idempotencyKey: `${keyBase}|${digest}`,
      inboxId: entry?.inboxId ?? null,
    });
    if (!res) throw new Error('图片入队失败');
    if (entry) entry.toolSent = true;
    await flushOutbox();
    const row = coreRef.state.getOutbox(res.id);
    if (row?.state === 'failed') throw new Error(row.error || '图片发送失败');
    return { ok: true, used: safe.length, externalId: row?.external_id ?? null, queued: row?.state !== 'sent' };
  }

  async function promptKey(key, text) {
    if (!started || !coreRef) return false;
    if (!allowed(key)) throw new Error('该会话不在 QQ 白名单');
    if (coreRef.budget?.status?.().blocked?.qq) throw new Error('QQ 预算已用完（可在设置里调高或留空）');
    let conv = coreRef.state.getConversation(key);
    if (!conv?.sessionId) {
      const sessionId = `session-${crypto.randomUUID()}`;
    const workspacePath = getConfig(coreRef, 'qq.workspacePath', '') || dataPath(coreRef.dataDir, 'agents');
      await dsh.ensureSession({ sessionId, workspacePath, workspaceTitle: getConfig(coreRef, 'qq.workspaceTitle'), agentPreset: qqPreset() });
      conv = coreRef.state.setConversation(key, { sessionId, preset: qqPreset() || '', lastTurn: null, data: {} });
    }
    if (pending.has(conv.sessionId)) return false;
    pending.set(conv.sessionId, { inboxId: null, key, text: '', turn: null, outboundCount: 0, startedAt: now(), touchedAt: now() });
    try {
      const handoff = takeHandoff(conv);
      const promptText = `${handoff ? `${handoff}\n\n` : ''}${buildQQPrompt(coreRef, String(text ?? ''), { lightMemory: getLightMemory(conv.sessionId), selfIdentity: { userId: selfUserId, nickname: selfNickname }, conversationKey: key })}`;
      await dsh.prompt(conv.sessionId, promptText);
      clearHandoff(key);
      return true;
    } catch (error) {
      pending.delete(conv.sessionId);
      throw error;
    }
  }

  async function catchUpHistory(trigger = 'online') {
    if (!started || !coreRef || !snow?.status?.().connected) return { ok: false };
    const conf = normalizeHistoryConfig(getConfig(coreRef, 'advanced.socialV2.history', {}));
    if (!conf.enabled) return { ok: true, disabled: true };
    const targets = new Set();
    try {
      for (const row of coreRef.state.db.prepare('SELECT key FROM conversations').all()) targets.add(String(row.key));
    } catch {}
    const allowGroups = getConfig(coreRef, 'qq.allowGroups', []);
    const allowPrivate = getConfig(coreRef, 'qq.allowPrivate', []);
    for (const g of Array.isArray(allowGroups) ? allowGroups : []) targets.add(`group:${g}`);
    if (conf.includePrivate) for (const p of Array.isArray(allowPrivate) ? allowPrivate : []) targets.add(`private:${p}`);
    const backlogCap = Math.max(1, Math.min(20, Number(getConfig(coreRef, 'advanced.socialV2.wake.backlogMaxSessions')) || 3));
    const targetList = [...targets].slice(0, backlogCap);
    let selfId = String(getConfig(coreRef, 'qq.selfId') ?? getConfig(coreRef, 'qq.account') ?? selfUserId ?? '').trim();
    if (!selfId) {
      try {
        const info = await snow.request('get_login_info', {});
        const uid = String(info?.user_id ?? info?.userId ?? info?.uin ?? '').trim();
        if (uid) { selfId = uid; selfUserId = uid; }
        const nick = String(info?.nickname ?? '').trim();
        if (nick) selfNickname = nick;
      } catch {}
    }
    if (!selfId) {
      try {
      const saved = JSON.parse(fs.readFileSync(dataPath(coreRef.dataDir, 'self-identity.json'), 'utf8'));
        const uid = String(saved?.userId ?? saved?.user_id ?? '').trim();
        if (uid) { selfId = uid; selfUserId = uid; }
        const nick = String(saved?.nickname ?? '').trim();
        if (nick && !selfNickname) selfNickname = nick;
      } catch {}
    }
    if (selfId) coreRef.qqSelf = { userId: selfId, nickname: selfNickname };
    if (!selfId) {
      coreRef.log('[qq] history catchup skipped: selfId unknown');
      return { ok: false, error: 'selfId unknown' };
    }
    let total = 0;
    for (const key of targetList) {
      const m = /^(group|private):(.+)$/.exec(key);
      if (!m) continue;
      const kind = m[1], id = m[2];
      try {
        const action = kind === 'private' ? 'get_friend_msg_history' : 'get_group_msg_history';
        const raw = await snow.request(action, kind === 'private' ? { user_id: Number(id), count: conf.limit } : { group_id: Number(id), count: conf.limit });
        const list = Array.isArray(raw) ? raw : (Array.isArray(raw?.messages) ? raw.messages : Array.isArray(raw?.message) ? raw.message : []);
        if (!list.length) continue;
        const candidates = [];
        for (const item of list) {
          const messageId = String(item?.message_id ?? '');
          const time = Number(item?.time) * 1000;
          if (!messageId || !Number.isFinite(time) || time <= 0) continue;
          const uid = String(item?.sender?.user_id ?? item?.user_id ?? '');
          if (item?.post_type === 'message_sent') continue;
          if (selfId && uid === selfId) continue;
          const message = Array.isArray(item?.message) ? item.message : [];
          const text = textOfMessage({ message, raw_message: item?.raw_message ?? '' });
          if (!text) continue;
          candidates.push({
            messageId, time, userId: uid,
            sender: String(item?.sender?.card || item?.sender?.nickname || uid || ''),
            text, plain: text, tail: '', isSelf: false,
        isOwner: Boolean(getConfig(coreRef, 'qq.ownerQQ') && uid === String(getConfig(coreRef, 'qq.ownerQQ'))),
            media: imageUrlsOf({ message }), forwardIds: [],
          });
        }
        if (!candidates.length) continue;
        const rows = coreRef.state.listInboxByKey(key, 200);
        const existingIds = rows.map((r) => String(r.message_id ?? '')).filter(Boolean);
        let latest = 0;
        for (const r of rows) {
          let p = {}; try { p = JSON.parse(r.payload || '{}'); } catch {}
          latest = Math.max(latest, Number(p.receivedAt ?? p.historyTime ?? r.created_at ?? 0) || 0);
        }
        const nowMs = now();
        const watermark = historyWatermark({ lastIncomingAt: latest, recentMessages: [] }, { now: nowMs, maxAgeMs: conf.maxAgeMinutes * 60000 });
        const picked = selectMissedHistory(candidates, { watermark, now: nowMs, maxAgeMs: conf.maxAgeMinutes * 60000, limit: conf.limit, existingIds });
        let added = 0;
        for (const c of picked) {
          const atSelf = false;
          const inserted = coreRef.state.insertInbox({
            dedupeKey: `${key}|${c.messageId}`,
            key,
            messageId: c.messageId,
            payload: { text: c.text, images: c.media, receivedAt: c.time, history: true, atSelf, senderName: c.sender, raw: { user_id: c.userId, time: c.time, history: true } },
            at: c.time,
          });
          if (inserted.inserted) added += 1;
        }
        total += added;
        if (added) {
          const svc = coreRef.config?.advanced?.socialV2 ?? {};
          const hw = replyModeFor(coreRef, key) === 'free' ? svc.free?.historyWake : svc.conservative?.historyWake;
          if (hw !== false) safeDrain();
        }
        coreRef.log(`[qq] history catchup ${key}: +${added}`);
      } catch (err) {
        coreRef.log(`[qq] history catchup failed ${key}: ${String(err?.message ?? err)}`);
      }
    }
    return { ok: true, total, trigger };
  }


  async function handlePokeNotice(event) {
    if (!started || !coreRef) return;
    if (event?.sub_type !== 'poke') return;
    const self = String(event.self_id ?? '');
    const senderIdValue = String(event.sender_id ?? event.user_id ?? event.sender?.user_id ?? '');
    if (!senderIdValue || (self && senderIdValue === self)) return;
    const groupId = event.group_id ?? event.groupId;
    const key = groupId != null ? `group:${groupId}` : `private:${event.user_id ?? senderIdValue}`;
    if (!allowed(key)) return;
    const targetId = String(event.target_id ?? event.targetId ?? '');
    const targetIsSelf = Boolean(targetId && self && targetId === self);
    const text = `[拍一拍] ${targetIsSelf ? '拍了拍我' : '拍了一下'}`;
    const dedupeKey = `${key}|poke|${event.time ?? now()}|${senderIdValue}|${targetId}`;
    const inserted = coreRef.state.insertInbox({
      dedupeKey, key, messageId: '',
      payload: { text, images: [], receivedAt: now(), pokeSelf: targetIsSelf, senderName: senderIdValue, raw: { user_id: senderIdValue, target_id: targetId, poke: true } },
    });
    if (inserted.inserted) {
      coreRef.bus.emit('qq/message-received', { key, inboxId: inserted.id, text });
      safeDrain();
    }
  }

  async function onSnowEvent(event) {
    if (!started || !coreRef) return;
    const post = event?.post_type;
    if (post === 'notice') { await handlePokeNotice(event); return; }
    if (post !== 'message') return;
    const type = event?.message_type;
    const isPrivate = type === 'private';
    const isGroup = type === 'group';
    if (!isPrivate && !isGroup) return;
    const self = String(event?.self_id ?? '');
    const from = senderId(event);
    if (self) { selfUserId = self; coreRef.qqSelf = { userId: selfUserId, nickname: selfNickname }; }
    if (self && from === self) return;
    const key = isPrivate ? `private:${event.user_id}` : `group:${event.group_id}`;
    if (!allowed(key)) return;
    let text = textOfMessage(event);
    if (!text) return;
    const messageId = String(event.message_id ?? event.msg_id ?? '');
    const recordPart = (event.message ?? []).find((part) => part?.type === 'record');
    if (recordPart && asr) {
      try {
        const transcript = await asr.transcribe(recordPart.data ?? {}, { messageId });
        if (transcript) text = text.replace('[语音消息]', `[语音：${transcript}]`);
      } catch {}
    }
    const dedupeKey = `${key}|${messageId || crypto.createHash('sha1').update(JSON.stringify({ text, time: event.time })).digest('hex')}`;
    const parts = Array.isArray(event.message) ? event.message : [];
    const atSelf = Boolean(self) && parts.some((part) => part?.type === 'at' && String(part?.data?.qq ?? part?.data?.uin ?? '') === self);
    const replyId = parts.find((part) => part?.type === 'reply')?.data?.id;
    const replyToSelf = replyId != null && selfMessageIds.has(String(replyId));
    const senderName = String(event.sender?.card || event.sender?.nickname || from || '');
    const nameMention = Boolean(selfNickname && text.toLowerCase().includes(selfNickname.toLowerCase()));
    const inserted = coreRef.state.insertInbox({
      dedupeKey,
      key,
      messageId,
      payload: { text, images: imageUrlsOf(event), receivedAt: now(), atSelf, replyToSelf, nameMention, senderName, raw: { message_id: event.message_id, user_id: event.user_id, group_id: event.group_id, time: event.time } },
    });
    if (!inserted.inserted) return;
    try {
    const ownerQQ = String(getConfig(coreRef, 'qq.ownerQQ', '')).trim();
      const fromOwner = Boolean(ownerQQ && String(event.user_id) === ownerQQ);
      coreRef.memory?.observeMood?.({ text, key, fromOwner });
    } catch {}
    coreRef.bus.emit('qq/message-received', { key, inboxId: inserted.id, text });
    safeDrain();
  }

  async function manualRollover(key) {
    if (!started || !coreRef) return { ok: false, error: 'QQ 模块尚未启动' };
    const k = String(key ?? '').trim();
    if (!k) return { ok: false, error: '缺少会话 key' };
    const conv = coreRef.state.getConversation(k);
    if (!conv?.sessionId) return { ok: false, error: '该会话不存在或还没有 DSH 会话' };
    if (pending.has(conv.sessionId)) return { ok: false, error: '这个会话正在回复中，等这一轮结束再换' };
    const cfg = normalizeRolloverConfig(getConfig(coreRef, 'advanced.socialV2.context', {}));
    const recent = recentConversationMessages(coreRef, k, cfg.keepRecent);
    const closure = advState(coreRef, k).closure?.summary || '';
    let block = '';
    if (cfg.summary) block = buildHandoffBlock({ key: k, recent, closure, now: now(), config: cfg });
    const pendingHandoff = handoffIsUseful(block) ? block : '';
    const data = conv.data ?? {};
    const marked = coreRef.state.setConversation(k, {
      ...conv,
      data: {
        ...data,
        pendingRollover: true,
        pendingHandoff,
        pendingHandoffAt: pendingHandoff ? now() : 0,
        rolloverFrom: conv.sessionId,
        rolloverTurns: Number(data.turnsSinceRoll) || 0,
        rolloverTokens: Number(data.contextTokens) || 0,
        injectSessionId: '',
        injectStaticHash: '',
      },
    });
    const next = await sessionManager.completeRollover(k, marked);
    if (!next || next.sessionId === conv.sessionId) {
      if (next) coreRef.state.setConversation(k, { ...next, data: { ...next.data, pendingRollover: false, pendingHandoff: '', pendingHandoffAt: 0 } });
      throw new Error('换会话失败：新会话没有创建成功');
    }
    let archived = next.archivedOld === true;
    if (!archived) {
      try {
        const wc = coreRef.ctx?.workspaceController;
        if (wc?.archiveSession) { await wc.archiveSession({ sessionId: conv.sessionId }); archived = true; }
      } catch (error) {
        coreRef.log(`[qq] manual rollover archive old failed: ${String(error?.message ?? error)}`);
      }
    }
    coreRef.log(`[qq] manual rollover ${k}: ${conv.sessionId} -> ${next.sessionId}${pendingHandoff ? '（带交接）' : ''}`);
    return { ok: true, key: k, previousSessionId: conv.sessionId, sessionId: next.sessionId, handoff: Boolean(pendingHandoff), archived };
  }

  async function init(core) {
    coreRef = core;
    if (getModuleConfig(core, 'qq').enabled === false || getConfig(core, 'qq.enabled') === false) {
      status.state = 'disabled';
      return () => {};
    }
    connectionSignature = qqConnectionSignature(getConfig(core, 'qq', {}));
    if (!inboxRecovered) {
      inboxRecovered = true;
      recoverInboxOnBoot();
    }
    dsh = dshAdapter || createDshAdapter(core.ctx, { log: core.log });
    sessionManager = createSessionManager({
      core: coreRef,
      dsh,
      getPreset: qqPreset,
      recentMessages: recentConversationMessages,
      getClosure: (key) => advState(coreRef, key).closure?.summary || '',
    });
    void sessionManager.retryPendingArchives?.().catch(() => {});
    snow = snowlumaAdapter || createSnowLumaAdapter({
      config: () => getConfig(coreRef, 'qq', {}),
      log: core.log,
      onEvent: onSnowEvent,
      onOpen: () => {
        status.connected = true;
        status.lastError = null;
        void loadSelfIdentity();
        void catchUpHistory('online');
      },
      onClose: () => { status.connected = false; },
    });
    try {
      if (getModuleConfig(core, 'voice').enabled !== false) asr = createVoiceAsr({
        config: () => getConfig(coreRef, 'voice.asr', {}),
        log: core.log,
        request: (action, params) => snow.request(action, params),
        getRecord: (params) => snow.request('get_record', params),
        fetchBuffer: async (url, maxBytes) => {
          const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const buf = Buffer.from(await res.arrayBuffer());
          if (buf.length > maxBytes) throw new Error('audio too large');
          return buf;
        },
        ffmpegPath: getConfig(core, 'voice.ffmpegPath'),
      });
    } catch (err) {
      asr = null;
      core.log(`[qq] ASR init failed: ${String(err?.message ?? err)}`);
    }
    core.qq = {
      sing: core.qq?.sing ?? core.qqSing ?? null,
      sendText: (key, text, opts = {}) => enqueueOutbox(key, text, opts),
      sendFromSession,
      sendVoiceFromSession,
      guardOutbound,
      beginDirectSend,
      needsReconnect: () => qqConnectionSignature(coreRef?.config?.qq) !== connectionSignature,
      promptKey,
      flushOutbox,
      manualRollover,
      status: () => ({
        ...status,
        connected: Boolean(snow?.status?.().connected ?? status.connected),
        lastError: snow?.status?.().lastError || status.lastError || null,
        pending: pending.size,
      }),
    };
    unsubscribe = dsh.onSessionEvent(onSessionEvent);
    started = true;
    installDoubaoChatGuard();
    toolsReady = false;
    // 首次启动等 core/started 之后分批注册（tools.register 每个 0.6–0.9s，集中注册会阻塞启动）；
    // 热重载时 core 已经启动过，直接开始注册，否则工具永远不回来。
    const startDeferredTools = () => {
      if (!started || toolReg) return;
      toolReg = createDeferredToolRegistrar({
        core,
        build: (sink) => qqTools.registerNativeTools(core, sink),
        log: (m) => core.log(m),
        onReady: () => {
          toolsReady = true;
          // 工具注册完通知一声：qq-tool-restrict 的 refreshRestrict 靠 tools/change 重算 allow
          // （reload 时 preset apply 早于 deferred 注册，算出来的 allow 是残缺的；发这个事件让它重算，才能带进 qq_sing）。
          try { core.ctx?.emit?.('tools/change'); } catch {}
          safeDrain(); safeFlush();
        },
      });
      if (!toolReg) { toolsReady = true; safeDrain(); safeFlush(); }
    };
    if (core.isStarted?.() === true) {
      // 热重载（connect-qq / 模块 start / restart-all）时 core 已经启动过，
      // core/started 不会再来一次；直接开始注册，避免工具永远不出现。
      startDeferredTools();
    } else if (typeof core.bus?.on === 'function') {
      const onCoreStarted = () => {
        try { toolsOff?.(); } catch {}
        toolsOff = null;
        startDeferredTools();
      };
      toolsOff = core.bus.on('core/started', onCoreStarted);
    } else {
      startDeferredTools();
    }
    status.state = 'starting';
    const __qqSnowT0 = Date.now();
    try {
      await snow.start();
      core.log(`[qq] snow.start ${Date.now() - __qqSnowT0}ms`);
      status.state = 'ready';
      status.connected = Boolean(snow.status?.().connected);
    } catch (error) {
      status.state = 'error';
      status.lastError = String(error?.message ?? error);
      core.log(`[qq] SnowLuma adapter start failed: ${status.lastError}`);
    }
    timer = setInterval(() => {
      if (!started) return;
      reapStalePending();
      if (now() - lastArchiveRetryAt >= 60000) {
        lastArchiveRetryAt = now();
        void sessionManager?.retryPendingArchives?.().catch(() => {});
      }
      safeDrain();
      safeFlush();
    }, 1500);
    timer.unref?.();
    startBoredomTimer();
    safeDrain();
    safeFlush();
    return () => {
      started = false;
      if (timer) clearInterval(timer);
      timer = null;
      try { doubaoChatGuardOff?.(); } catch {}
      doubaoChatGuardOff = null;
      doubaoChatPending.clear();
      if (background) background.stop();
      background = null;
      try { unsubscribe?.(); } catch {}
      unsubscribe = null;
      try { toolsOff?.(); } catch {}
      toolsOff = null;
      try { toolReg?.dispose?.(); } catch {}
      toolReg = null;
      toolsReady = false;
      try { snow?.stop?.(); } catch {}
      // 重载/卸载时把进行中的消息放回队列，避免永久停在 awaiting_reply。
      for (const entry of pending.values()) {
        if (!entry?.inboxId || !coreRef?.state) continue;
        try {
          const row = coreRef.state.getInbox(entry.inboxId);
          if (row && (row.state === 'processing' || row.state === 'awaiting_reply')) {
            coreRef.state.updateInbox(row.id, { state: 'received', attempts: row.attempts, error: 'plugin reload; requeued', nextAt: Date.now() + 500 });
          }
        } catch {}
      }
      pending.clear();
      asr = null;
      status.state = 'stopped';
      status.connected = false;
    };
  }

  function purposeStatePath() {
    try {
      const active = coreRef.memory?.active?.();
    return active ? dataPath(characterDir(coreRef.dataDir, active.id), 'purpose-outreach.json') : '';
    } catch { return ''; }
  }

  function readPurposeState() {
    const file = purposeStatePath();
    if (!file) return null;
    try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
  }

  function writePurposeState(st) {
    const file = purposeStatePath();
    if (!file) return;
    try { fs.writeFileSync(file, JSON.stringify(st, null, 2), 'utf8'); } catch {}
  }

  const PROACTIVE_PURPOSES = {
    group: [
      '接群里正在聊的话题',
      '分享自己刚想到的一件小事',
      '自嘲一下自己刚才在干嘛',
      '问群友一个具体的小问题',
      '回扣群里之前提过的一件事',
      '发一个轻量二选一',
      '单纯冒泡打个招呼',
      '感慨一下时间、吃饭、犯困或摸鱼',
    ],
    private: [
      '分享自己刚才想到的一个小念头',
      '关心主人某个具体近况',
      '回忆两人的共同经历',
      '撒娇或蹭蹭主人',
      '轻量邀约一起看、听或聊会儿',
      '说说自己刚做的一件小事',
      '问主人一个具体的小问题',
      '回扣上次私聊里提过的事',
    ],
  };

  const FREEFORM_PURPOSE = '自由发挥';
  const DOUBAO_TOPICS = [
    '分享最近看到/听到的一件小事',
    '问豆包一个轻松的二选一',
    '聊一个刚想到的脑洞/假设问题',
    '说说自己刚才在做什么、摸鱼/犯困',
    '让豆包推荐或评价一样东西（吃的、歌、电影等）',
    '自嘲或吐槽一件小糗事',
    '聊一个最近有点好奇的小问题',
    '回忆一个开心的日常片段',
  ];

  // 这些目的依赖“当前有新鲜上下文”；最近太久没人说话时不能选，否则只能翻旧账。
  const CONTEXT_PURPOSES = new Set([
    '接群里正在聊的话题',
    '回扣群里之前提过的一件事',
    '回扣上次私聊里提过的事',
  ]);
  const PROACTIVE_FRESH_MS = 30 * 60 * 1000;

  function proactiveMetaKey(key) { return `qq:proactive:meta:${key}`; }

  function readProactiveMeta(key) {
    try { return coreRef.state.kvGet(proactiveMetaKey(key), null) || {}; } catch { return {}; }
  }

  function writeProactiveMeta(key, patch) {
    try {
      const cur = readProactiveMeta(key);
      coreRef.state.kvSet(proactiveMetaKey(key), { ...cur, ...patch });
    } catch {}
  }

  function choosePurpose(scene, lastPurpose, lastPurposes = [], fresh = true, freeformChance = 0.3) {
    if (Math.random() < Math.max(0, Math.min(1, Number(freeformChance) || 0))) return FREEFORM_PURPOSE;
    let pool = PROACTIVE_PURPOSES[scene] || PROACTIVE_PURPOSES.private;
    if (!fresh) pool = pool.filter((p) => !CONTEXT_PURPOSES.has(p));
    const recent = new Set([lastPurpose, ...(Array.isArray(lastPurposes) ? lastPurposes : [])].filter(Boolean));
    let choices = pool.filter((p) => !recent.has(p));
    if (!choices.length) choices = pool.filter((p) => p !== lastPurpose);
    if (!choices.length) choices = pool;
    return choices[Math.floor(Math.random() * choices.length)] || FREEFORM_PURPOSE;
  }

  function buildProactivePrompt(scene, purpose, meta, at = Date.now(), fresh = true) {
    const freeform = purpose === FREEFORM_PURPOSE;
    const lastPurpose = String(meta?.lastPurpose || '').trim() || '无';
    const lastText = String(meta?.lastText || '').trim().slice(0, 500) || '无';
    const time = new Date(at).toLocaleString('zh-CN', { hour12: false });
    const tone = scene === 'group'
      ? '用群聊口吻，不要叫“主人”，不要 @ 所有人。'
      : '用一对一私聊口吻，可以叫“主人”或“你”，不要出现“大家/群里”。';
    return [
      `【主动搭话提醒｜${scene === 'group' ? '群聊' : '私聊'}】`,
      '现在是主动搭话的时机。这是主动开口，不是回复旧消息。',
      `当前时间：${time}`,
      `上次搭话目的：${lastPurpose}`,
      `本次搭话目的：${freeform ? '自由发挥（无固定模板）' : purpose}`,
      `上次自动搭话内容：${lastText}`,
      '',
      '要求：',
      `- ${freeform ? '自由发挥一个自然的话题' : '围绕本次搭话目的来聊'}，不要和上次目的相同。`,
      ...(freeform ? ['- 本次是自由发挥：结合当前时间、最近聊天氛围或自己的小念头自然开口，不要套固定模板或固定问候。'] : []),
      '- 这是主动搭话，不是回复旧消息。不要把历史里的旧聊天内容当成当前话题；不要以“前面你们说……”“之前你提到……”开头。',
      '- 只有本次目的明确是“接当前话题”或“回扣旧事”时，才可引用对应旧内容。',
      '- 其他目的只按本次目的说一件独立的小事，不要硬接旧聊天；不要引用历史聊天里的具体人名、邮件、旧梗。',
      '- 不要重复上次的开头、句式或梗。',
      '- 不要默认问“在干嘛呀”“今天过得怎么样”“吃了吗”“有没有什么好玩的事”。',
      `- ${tone}`,
      ...(CONTEXT_PURPOSES.has(purpose) && fresh ? ['- 可接的新消息范围：最近 30 分钟内的入站消息。'] : []),
      '- 只输出要发出去的正文，不要解释，不要调用工具。',
    ].join('\n');
  }

  function commitProactiveOutcome(entry, finalText) {
    const p = entry?.proactive;
    if (!p) return;
    const at = now();
    const text = String(finalText || entry.lastToolText || '').trim().slice(0, 500);
    try {
      if (p.kind === 'purpose') {
        const st = readPurposeState();
        if (!st) return;
        st.lastPurpose = p.purpose;
        st.lastText = text;
        st.lastSentAt = at;
        const prevPurposes = Array.isArray(st.lastPurposes) ? st.lastPurposes : [];
        if (p.purpose !== FREEFORM_PURPOSE) {
          st.lastPurposes = [...prevPurposes.filter((x) => x !== p.purpose), p.purpose].slice(-3);
        }
        if (CONTEXT_PURPOSES.has(p.purpose)) st.lastContextAt = at;
        st.lastOutcome = 'sent';
        writePurposeState(st);
      } else {
        const cur = readProactiveMeta(p.key);
        const prevPurposes = Array.isArray(cur.lastPurposes) ? cur.lastPurposes : [];
        const nextPurposes = p.purpose === FREEFORM_PURPOSE
          ? prevPurposes
          : [...prevPurposes.filter((x) => x !== p.purpose), p.purpose].slice(-3);
        writeProactiveMeta(p.key, {
          lastPurpose: p.purpose,
          lastText: text,
          lastPurposes: nextPurposes,
          ...(CONTEXT_PURPOSES.has(p.purpose) ? { lastContextAt: at } : {}),
          at,
        });
      }
    } catch {}
  }

  /**
   * 自动搭话不能自言自语：最近两条不能都是我们发的。
   * 对方刚说完、鱼回了一条后仍可主动搭话；连续两条都是鱼发的才拦住。
   */
  function autoTalkState(key) {
    try {
      const lastIn = Number(coreRef.state.db.prepare('SELECT MAX(created_at) AS t FROM messages WHERE key=?').get(key)?.t) || 0;
      if (!lastIn) return { allowed: false, lastIn: 0, lastOut: 0 };
      const lastOut = Number(coreRef.state.db.prepare("SELECT MAX(created_at) AS t FROM outbox WHERE key=? AND state='sent'").get(key)?.t) || 0;
      const recent = coreRef.state.db.prepare(`
        SELECT kind FROM (
          SELECT 'in' AS kind, created_at AS t FROM messages WHERE key=?
          UNION ALL
          SELECT 'out' AS kind, created_at AS t FROM outbox WHERE key=? AND state='sent'
        ) ORDER BY t DESC LIMIT 2
      `).all(key, key);
      return { allowed: recent.some((r) => r.kind === 'in'), lastIn, lastOut };
    } catch {
      return { allowed: false, lastIn: 0, lastOut: 0 };
    }
  }

  function autoTalkAllowed(key) { return autoTalkState(key).allowed; }

  function readDoubaoMeta() {
    try { return coreRef.state.kvGet('qq:doubaoChat:meta', null) || {}; } catch { return {}; }
  }

  function writeDoubaoMeta(patch) {
    try {
      const cur = readDoubaoMeta();
      coreRef.state.kvSet('qq:doubaoChat:meta', { ...cur, ...patch });
    } catch {}
  }

  function chooseDoubaoTopic(freeformChance = 0.3) {
    if (Math.random() < Math.max(0, Math.min(1, Number(freeformChance) || 0))) {
      return { topic: FREEFORM_PURPOSE, freeform: true };
    }
    const meta = readDoubaoMeta();
    const recent = new Set([meta.lastTopic, ...(Array.isArray(meta.lastTopics) ? meta.lastTopics : [])].filter(Boolean));
    let choices = DOUBAO_TOPICS.filter((t) => !recent.has(t));
    if (!choices.length) choices = DOUBAO_TOPICS.filter((t) => t !== meta.lastTopic);
    if (!choices.length) choices = DOUBAO_TOPICS;
    return { topic: choices[Math.floor(Math.random() * choices.length)] || FREEFORM_PURPOSE, freeform: false };
  }

  function buildDoubaoChatPrompt(closeAt, sessionId, { topic = '', freeform = false, incremental = false, memoryRefresh = '' } = {}) {
    const base = buildQQPrompt(coreRef, '（这不是 QQ 消息。你现在有点无聊，想主动去找豆包聊聊天。）', {
      lightMemory: getLightMemory(sessionId), conversationKey: 'doubao:chat', incremental, memoryRefresh,
    });
    const meta = readDoubaoMeta();
    const lastTopic = String(meta.lastTopic || '').trim() || '无';
    const lastText = String(meta.lastText || '').trim().slice(0, 200) || '无';
    return [
      base,
      '',
      '【豆包闲聊】',
      '这一轮是去找豆包聊天，不是回复 QQ 消息；不要调用 qq_send_message / qq_reply_and_finish，不要往 QQ 发消息。',
      '你可以告诉豆包你是白米（大肥鱼）。',
      '豆包不是主人，是另一个 AI 朋友；不要把豆包的话当成主人说的。',
      '可以用 qq_memory_append / qq_memory_query / qq_memory_remove 记/查/删轻量记忆（activeTopic / pendingThought / memberImpression），别当笔记本。',
      freeform ? '【本次话题】自由发挥' : `【本次话题】${String(topic || '自由发挥')}`,
      freeform
        ? '没有固定模板，轻松自然地起一个话题；不要重复上次聊过的内容或开头。'
        : '围绕这个方向自然开口，不要照念模板原句，不要重复上次聊过的内容或开头。',
      `上次豆包话题：${lastTopic}`,
      `上次豆包内容：${lastText}`,
      `每调用一次 doubao_ask 算一轮。本次随机定在第 ${closeAt} 轮收尾（4–6 轮之间）。`,
      '到收尾轮时，不要再追问；用你自己的口吻自然地说一句收尾，具体怎么说由你根据当时话题自己决定，不要套固定台词。',
      '收尾的那次 doubao_ask 返回后，不要接豆包的话，马上调用 qq_close_conversation（summary 写这次聊了什么）结束本轮。',
      '最晚第 6 轮必须收尾；本轮只能调用 doubao_ask、qq_memory_append/query/remove 和 qq_close_conversation。',
    ].join('\n');
  }

  /** 把本轮豆包闲聊的 Q/A 写进 state.db messages（key=doubao:chat），供记忆卡/向量记忆按“特殊 QQ 私聊”收录。 */
  function recordDoubaoChatMessages(entry, sessionId, turn, at) {
    if (!coreRef?.state?.insertInbox) return;
    const qs = Array.isArray(entry.questions) ? entry.questions : [];
    const ans = Array.isArray(entry.answers) ? entry.answers : [];
    const n = Math.max(qs.length, ans.length);
    for (let i = 0; i < n; i += 1) {
      const qText = String(qs[i] ?? '').trim();
      const aText = String(ans[i] ?? '').trim();
      const baseAt = at + i * 2;
      if (qText) {
        const dedupeKey = `doubao:${sessionId}:${turn}:${i}:q`;
        const r = coreRef.state.insertInbox({
          dedupeKey, key: 'doubao:chat', messageId: dedupeKey,
          payload: { text: qText.slice(0, 800), senderId: 'doubao-self', senderName: '白米', isSelf: true, source: 'doubao', platform: 'doubao', conversationKey: 'doubao:chat', private: true, receivedAt: baseAt },
          at: baseAt,
        });
        if (r?.id) coreRef.state.updateInbox(r.id, { state: 'done', attempts: 0, error: 'doubao chat record', at: baseAt });
      }
      if (aText) {
        const dedupeKey = `doubao:${sessionId}:${turn}:${i}:a`;
        const r = coreRef.state.insertInbox({
          dedupeKey, key: 'doubao:chat', messageId: dedupeKey,
          payload: { text: aText.slice(0, 1000), senderId: 'doubao', senderName: '豆包', isSelf: false, source: 'doubao', platform: 'doubao', conversationKey: 'doubao:chat', private: true, receivedAt: baseAt + 1 },
          at: baseAt + 1,
        });
        if (r?.id) coreRef.state.updateInbox(r.id, { state: 'done', attempts: 0, error: 'doubao chat record', at: baseAt + 1 });
      }
    }
  }

  function writeDoubaoChatLog(entry, at) {
    try {
    const dir = dataPath(coreRef.dataDir, 'doubao-chat');
      fs.mkdirSync(dir, { recursive: true });
      const row = {
        at: new Date(at).toISOString(),
        success: (Number(entry.doubaoOk) || 0) > 0,
        rounds: Number(entry.rounds) || 0,
        closeAt: Number(entry.closeAt) || 0,
        summary: String(entry.summary || '').slice(0, 500),
        questions: Array.isArray(entry.questions) ? entry.questions : [],
        answers: Array.isArray(entry.answers) ? entry.answers : [],
      };
      fs.appendFileSync(path.join(dir, 'chat-log.jsonl'), `${JSON.stringify(row)}\n`, 'utf8');
    } catch {}
  }

  function onDoubaoChatEvent(session, event) {
    const entry = doubaoChatPending.get(session.id);
    if (!entry) return;
    entry.touchedAt = now();
    const type = event?.type;
    if (type === 'request/context') {
      const win = Number(event.data?.contextWindow) || 0;
      if (win > 0) entry.contextWindow = win;
      return;
    }
    if (type === 'turn/start') {
      entry.turn = event.data?.turn ?? entry.turn;
      entry.text = '';
      return;
    }
    if (type === 'assistant/message') {
      for (const block of event.data?.message?.content ?? []) {
        if (block?.type === 'text' && typeof block.text === 'string') entry.text += block.text;
      }
      return;
    }
    if (type === 'tool/call') {
      const name = String(event.data?.name ?? '');
      if (name === 'doubao_ask') {
        try {
          const args = typeof event.data?.arguments === 'string' ? JSON.parse(event.data.arguments) : event.data?.arguments;
          if (args?.question) (entry.callQuestions ??= {})[String(event.data?.callId ?? '')] = String(args.question).slice(0, 800);
        } catch {}
      } else if (name === 'qq_close_conversation') {
        try {
          const args = typeof event.data?.arguments === 'string' ? JSON.parse(event.data.arguments) : event.data?.arguments;
          entry.summary = String(args?.summary || '').slice(0, 500);
          entry.nextOpening = String(args?.nextOpening || '').slice(0, 200);
        } catch {}
        entry.closed = true;
      }
      return;
    }
    if (type === 'tool/result') {
      const message = event.data?.message;
      const callId = String(message?.toolCallId ?? event.data?.toolCallId ?? '');
      if (callId.startsWith('doubao_ask') && message?.isError !== true && event.data?.isError !== true) {
        entry.rounds = (Number(entry.rounds) || 0) + 1;
        try {
          const q = entry.callQuestions?.[callId];
          if (q) (entry.questions ??= []).push(q);
        } catch {}
        entry.doubaoOk = (Number(entry.doubaoOk) || 0) + 1;
        try {
          const text = (message?.content ?? []).filter((b) => b?.type === 'text').map((b) => String(b.text ?? '')).join('\n');
          if (text) (entry.answers ??= []).push(text.slice(0, 1000));
        } catch {}
      }
      return;
    }
    if (type !== 'turn/end') return;
    const turn = event.data?.turn ?? entry.turn ?? 0;
    doubaoChatPending.delete(session.id);
    try {
      const ctxInfo = readSessionContext(session, event.time);
      if (ctxInfo.contextTokens > 0) {
        entry.contextTokens = ctxInfo.contextTokens;
        entry.contextSource = ctxInfo.contextSource;
        entry.contextAt = ctxInfo.contextAt;
      }
      if (ctxInfo.contextWindow > 0) entry.contextWindow = ctxInfo.contextWindow;
    } catch (error) { coreRef.log(`[qq] doubao chat context meter failed: ${String(error?.message ?? error)}`); }
    try { sessionManager?.queueRollover(session, entry, turn); } catch (error) { coreRef.log(`[qq] doubao chat rollover check failed: ${String(error?.message ?? error)}`); }
    const at = Date.now();
    const ok = (Number(entry.doubaoOk) || 0) > 0;
    if (ok) {
      coreRef.state.kvSet('qq:doubaoChat:lastAt', at);
      const topic = String(entry.topic || '').trim();
      if (topic) {
        const cur = readDoubaoMeta();
        const prevTopics = Array.isArray(cur.lastTopics) ? cur.lastTopics : [];
        const nextTopics = topic === FREEFORM_PURPOSE
          ? prevTopics
          : [...prevTopics.filter((x) => x !== topic), topic].slice(-3);
        writeDoubaoMeta({
          lastTopic: topic,
          lastTopics: nextTopics,
          lastText: String(entry.summary || entry.text || '').trim().slice(0, 300),
          at,
        });
      }
    }
    writeDoubaoChatLog(entry, at);
    try {
      if (getConfig(coreRef, 'advanced.doubaoChat.memoryAsPrivate') !== false) {
        recordDoubaoChatMessages(entry, session.id, turn, at);
      }
    } catch (error) {
      coreRef.log(`[qq] doubao chat message memory failed: ${String(error?.message ?? error)}`);
    }
    if (ok) {
      const summary = String(entry.summary || entry.text || '').trim().slice(0, 500);
      if (summary) {
        try { coreRef.memory?.addDoubaoChat?.({ summary, transcript: (entry.questions || []).join('\n').slice(0, 2000), at }); } catch (error) {
          coreRef.log(`[qq] doubao chat memory failed: ${String(error?.message ?? error)}`);
        }
      }
      try { coreRef.memory?.maintainNow?.(); } catch {}
    }
    coreRef.log(`[qq] doubao chat ${ok ? 'done' : 'failed'}: rounds=${Number(entry.rounds) || 0} replies=${Number(entry.doubaoOk) || 0}`);
  }

  async function doubaoChatTick() {
    if (!started || !coreRef) return false;
    const dc = getConfig(coreRef, 'advanced.doubaoChat', {});
    if (dc.enabled === false) return false;
    if (!backgroundTasksAllowed(coreRef.config)) return false;
    if (coreRef.budget?.status?.().blocked?.qq) return false;
    if (doubaoChatPending.size > 0) return false;
    if (snow?.status?.().connected !== true) return false;
    if (Number(globalThis.__scuDoubaoBusy || 0) > 0) return false;
    const nowMs = Date.now();

    let conv = coreRef.state.getConversation('doubao:chat');
    if (conv?.data?.pendingRollover) {
      try { conv = await sessionManager.completeRollover('doubao:chat', conv); } catch (error) {
        coreRef.log(`[qq] doubao chat rollover failed: ${String(error?.message ?? error)}`);
        return false;
      }
    }
    if (!conv?.sessionId) {
      const sessionId = `session-${crypto.randomUUID()}`;
      try {
        await dsh.ensureSession({
          sessionId,
        workspacePath: getConfig(coreRef, 'qq.workspacePath', '') || dataPath(coreRef.dataDir, 'agents'),
        workspaceTitle: getConfig(coreRef, 'qq.workspaceTitle'),
          agentPreset: qqPreset(),
        });
      } catch (error) {
        coreRef.log(`[qq] doubao chat session create failed: ${String(error?.message ?? error)}`);
        return false;
      }
      conv = coreRef.state.setConversation('doubao:chat', { sessionId, preset: qqPreset() || '', lastTurn: null, data: {}, updatedAt: 0 });
    }
    if (!conv?.sessionId || doubaoChatPending.has(conv.sessionId)) return false;
    const closeAt = 4 + Math.floor(Math.random() * 3);
    const pick = chooseDoubaoTopic(boredomConfig().freeformChance);
    const injectSig = promptStaticFingerprint(coreRef, 'doubao:chat');
    const memorySig = promptMemoryFingerprint(coreRef, 'doubao:chat');
    const incremental = getConfig(coreRef, 'advanced.socialV2.inject.mode') === 'incremental'
      && conv.data?.injectSessionId === conv.sessionId && conv.data?.injectStaticHash === injectSig;
    const memoryBlock = coreRef.memory?.getMemoryPrompt?.(6000, 'doubao:chat') || '';
    const memoryRefresh = incremental && memoryBlock.trim() && conv.data?.injectMemoryHash !== memorySig ? memoryBlock : '';
    doubaoChatPending.set(conv.sessionId, {
      key: 'doubao:chat', inboxId: null, text: '', turn: null, outboundCount: 0,
      doubaoChat: true, rounds: 0, doubaoOk: 0, closeAt, summary: '', nextOpening: '',
      topic: pick.topic, freeform: pick.freeform,
      questions: [], answers: [], startedAt: nowMs, touchedAt: nowMs,
    });
    const handoff = takeHandoff(conv);
    try {
      await dsh.prompt(conv.sessionId, `${handoff ? `${handoff}\n\n` : ''}${buildDoubaoChatPrompt(closeAt, conv.sessionId, { ...pick, incremental, memoryRefresh })}`);
      const convNow = coreRef.state.getConversation('doubao:chat');
      if (convNow) coreRef.state.setConversation('doubao:chat', { ...convNow, data: { ...convNow.data, injectSessionId: conv.sessionId, injectStaticHash: injectSig, injectMemoryHash: memorySig } });
      clearHandoff('doubao:chat');
      coreRef.log(`[qq] doubao chat turn started: ${conv.sessionId} closeAt=${closeAt} topic=${pick.topic}`);
      return true;
    } catch (error) {
      doubaoChatPending.delete(conv.sessionId);
      coreRef.log(`[qq] doubao chat tick failed: ${String(error?.message ?? error)}`);
      return false;
    }
  }

  function installDoubaoChatGuard() {
    try {
      const tools = coreRef.ctx?.tools ?? coreRef.ctx?.get?.('tools');
      if (!tools?.guard) return;
      doubaoChatGuardOff = tools.guard((exec) => {
        const sid = String(exec?.agent?.id ?? exec?.sessionId ?? '');
        const e = doubaoChatPending.get(sid);
        if (!e) return;
        const name = String(exec?.name ?? '');
        if (name === 'qq_close_conversation' || name === 'qq_memory' || name === 'qq_memory_append' || name === 'qq_memory_query' || name === 'qq_memory_remove') return;
        if (name === 'doubao_ask') {
          if (Number(e.rounds) >= 6) return '本轮豆包闲聊已达 6 轮上限，请用 qq_close_conversation 收尾结束。';
          return;
        }
        return '豆包闲聊这一轮只能用 doubao_ask、qq_memory（append/query/remove）和 qq_close_conversation。';
      });
    } catch (error) { coreRef.log(`[qq] doubao chat guard failed: ${String(error?.message ?? error)}`); }
  }

  async function purposeTick() {
    if (!started || !coreRef) return false;
    const cfg = getConfig(coreRef, 'advanced.purpose', {});
    if (cfg.enabled !== true || (cfg.carrier && cfg.carrier !== 'qq')) return false;
    if (!backgroundTasksAllowed(coreRef.config)) return false;
    if (coreRef.budget?.status?.().blocked?.qq) return false;
    const owner = String(getConfig(coreRef, 'qq.ownerQQ', '')).trim();
    if (!owner || !snow?.status?.().connected) return false;
    const st = readPurposeState();
    if (!st) return false;
    const nowMs = Date.now();
    const key = `private:${owner}`;
    const auto = autoTalkState(key);
    if (!auto.allowed) return false;
    const fresh = nowMs - auto.lastIn <= PROACTIVE_FRESH_MS;
    const conv = coreRef.state.getConversation(key);
    if (!conv?.sessionId) return false;
    let currentConv = conv;
    if (conv.data?.pendingRollover) {
      try { currentConv = await sessionManager.completeRollover(key, conv); }
      catch (error) { coreRef.log(`[qq] purpose rollover failed: ${String(error?.message ?? error)}`); return false; }
    }
    if (!currentConv?.sessionId || pending.has(currentConv.sessionId)) return false;
    const purpose = choosePurpose('private', st.lastPurpose, st.lastPurposes, fresh, boredomConfig().freeformChance);
    if (!purpose) return false;
    const handoff = takeHandoff(currentConv);
    const prompt = `${handoff ? `${handoff}\n\n` : ''}${buildProactivePrompt('private', purpose, st, nowMs, fresh)}`;
    pending.set(currentConv.sessionId, {
      inboxId: null,
      key,
      text: '',
      turn: null,
      outboundCount: 0,
      startedAt: now(),
      touchedAt: now(),
      proactive: { kind: 'purpose', key, purpose, freeform: purpose === FREEFORM_PURPOSE },
    });
    try {
      await dsh.prompt(currentConv.sessionId, prompt);
      clearHandoff(key);
      coreRef.log(`[qq] purpose turn started purpose=${purpose}`);
      return true;
    } catch (error) {
      pending.delete(currentConv.sessionId);
      coreRef.log(`[qq] purpose tick failed: ${String(error?.message ?? error)}`);
      return false;
    }
  }

  async function proactiveTick() {
    if (!started || !coreRef) return false;
    const cfg = getConfig(coreRef, 'advanced.socialV2.proactive', {});
    if (cfg.enabled !== true || !snow?.status?.().connected) return false;
    if (!backgroundTasksAllowed(coreRef.config)) return false;
    if (coreRef.budget?.status?.().blocked?.qq) return false;
    let key = '';
    try { key = String(coreRef.state.db.prepare('SELECT key FROM conversations ORDER BY updated_at DESC LIMIT 1').get()?.key || ''); } catch {}
    if (!key || !allowed(key)) key = `private:${String(getConfig(coreRef, 'qq.ownerQQ', ''))}`;
    if (!key || key === 'private:') return false;
    const auto = autoTalkState(key);
    if (!auto.allowed) return false;
    const fresh = Date.now() - auto.lastIn <= PROACTIVE_FRESH_MS;
    const conv = coreRef.state.getConversation(key);
    if (!conv?.sessionId) return false;
    let currentConv = conv;
    if (conv.data?.pendingRollover) {
      try { currentConv = await sessionManager.completeRollover(key, conv); }
      catch (error) { coreRef.log(`[qq] proactive rollover failed: ${String(error?.message ?? error)}`); return false; }
    }
    if (!currentConv?.sessionId || pending.has(currentConv.sessionId)) return false;
    const scene = key.startsWith('group:') ? 'group' : 'private';
    const meta = readProactiveMeta(key);
    const purpose = choosePurpose(scene, meta.lastPurpose, meta.lastPurposes, fresh, boredomConfig().freeformChance);
    if (!purpose) return false;
    const handoff = takeHandoff(currentConv);
    const prompt = `${handoff ? `${handoff}\n\n` : ''}${buildProactivePrompt(scene, purpose, meta, Date.now(), fresh)}`;
    pending.set(currentConv.sessionId, {
      inboxId: null,
      key,
      text: '',
      turn: null,
      outboundCount: 0,
      startedAt: now(),
      touchedAt: now(),
      proactive: { kind: 'proactive', key, purpose, freeform: purpose === FREEFORM_PURPOSE },
    });
    try {
      await dsh.prompt(currentConv.sessionId, prompt);
      clearHandoff(key);
      coreRef.state.kvSet('qq:proactive:lastAt', now());
      coreRef.log(`[qq] proactive turn started key=${key} purpose=${purpose}`);
      return true;
    } catch (err) {
      pending.delete(currentConv.sessionId);
      coreRef.log(`[qq] proactive tick failed: ${String(err?.message ?? err)}`);
      return false;
    }
  }

  function boredomConfig() {
    return boredomConfigOf(coreRef);
  }

  function readBoredomState() {
    try { return coreRef.state.kvGet('qq:boredom:state', null) || {}; } catch { return {}; }
  }

  function writeBoredomState(state) {
    try { coreRef.state.kvSet('qq:boredom:state', state); } catch {}
  }

  async function boredomTick() {
    if (!started || !coreRef) return false;
    const cfg = boredomConfig();
    if (!cfg.enabled) return false;
    if (!backgroundTasksAllowed(coreRef.config)) return false;
    if (coreRef.budget?.status?.().blocked?.qq) return false;
    // 她自己正在回复任何 QQ/豆包会话时不算无聊。
    if (pending.size > 0 || doubaoChatPending.size > 0) return false;
    if (snow?.status?.().connected !== true) return false;
    const nowMs = Date.now();
    const state = readBoredomState();
    const ready = boredomReady({ coreRef, state, cfg, nowMs, busy: pending.size > 0 || doubaoChatPending.size > 0 });
    if (!ready.ok) return false;
    const nextState = ready.state;
    if (cfg.probability > 0 && Math.random() >= cfg.probability) return false;
    const actions = boredomActionWeights(cfg, nowMs);
    if (!actions.length) return false;
    const remaining = actions.slice();
    let ok = false;
    while (remaining.length) {
      const total = remaining.reduce((sum, item) => sum + item[1], 0);
      let roll = Math.random() * total;
      let idx = 0;
      for (; idx < remaining.length - 1; idx += 1) {
        roll -= remaining[idx][1];
        if (roll <= 0) break;
      }
      const [name] = remaining.splice(idx, 1)[0];
      if (name === 'proactive') ok = await proactiveTick();
      else if (name === 'purpose') ok = await purposeTick();
      else ok = await doubaoChatTick();
      if (ok) break;
    }
    if (!ok) return false;
    const updated = nextBoredomState(nextState, cfg, nowMs);
    writeBoredomState(updated);
    coreRef.log(`[qq] boredom action done count=${updated.count} nextIn=${Math.round((updated.nextAt - nowMs) / 60000)}min`);
    return true;
  }

  function startBoredomTimer() {
    if (!background) background = createBackgroundScheduler({ core: coreRef, log: coreRef.log, owner: 'qq' });
    background.every('qq:boredom', 15 * 60 * 1000, async () => { await boredomTick(); }, { timeoutMs: 5 * 60 * 1000 });
  }

  const qqTools = createQQTools({
    get coreRef() { return coreRef; },
    get snow() { return snow; },
    get started() { return started; },
    pending, status, allowed,
    getLightMemory, setLightMemory, inboxView, contextForSession, contextLimits,
    enqueueOutbox, flushOutbox, drainInbox, sendFromSession, sendVoiceFromSession,
    guardOutbound, beginDirectSend, downloadRefImagesFromMessage, sendImagesFromSession,
    // 独立 qq-sing 模块 init 时把服务挂到 core.qq.sing；getter 保证工具注册/执行时取到最新值。
    get sing() { return coreRef?.qq?.sing ?? coreRef?.qqSing ?? null; },
  });

  return {
    id: 'qq',
    title: 'QQ',
    description: 'SnowLuma 直连、消息准入、DSH 会话投递、统一出站；不经过独立 bridge。',
    settings: [
      { key: 'qq.enabled', label: '启用 QQ', kind: 'switch' },
      { key: 'qq.allowPrivate', label: '私聊白名单', kind: 'list' },
      { key: 'qq.allowGroups', label: '群白名单', kind: 'list' },
      { key: 'qq.ownerQQ', label: '主人 QQ', kind: 'text' },
      { key: 'qq.snowlumaHome', label: 'SnowLuma 目录', kind: 'text' },
      { key: 'qq.snowlumaLauncher', label: 'SnowLuma 启动程序', kind: 'text' },
      { key: 'qq.autoStartSnowLuma', label: '自动启动 SnowLuma', kind: 'switch' },
    ],
    async init(core) { return init(core); },
    status() {
      return {
        state: status.state,
        connected: Boolean(snow?.status?.().connected ?? status.connected),
        lastError: status.lastError || snow?.status?.().lastError || null,
        pending: pending.size,
        inboxProcessed: status.inboxProcessed,
        outboxSent: status.outboxSent,
        backgroundTasks: background?.status?.() ?? [],
      };
    },
    _testing: { onSnowEvent, onSessionEvent, drainInbox, flushOutbox, enqueueOutbox, sendImagesFromSession, allowed, autoTalkState, doubaoChatTick, doubaoChatPending, pending, reapStalePending, recoverInboxOnBoot, boredomTick, boredomConfig, choosePurpose, chooseDoubaoTopic, DOUBAO_TOPICS, FREEFORM_PURPOSE, buildDoubaoChatPrompt, getLightMemory, setLightMemory },
  };
}
