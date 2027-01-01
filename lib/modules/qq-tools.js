import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import { recordClosure, advState, saveAdvState, advStateNow, ACTIVE_MAX_MS, conversationMode } from '../advanced/qq-gate.js';
import { buildQQPrompt } from '../prompt-blocks.js';
import { buildQQSingToolDefs } from './qq-sing/tools.js';
import { writeSummary } from '../advanced/character-state.js';

const now = () => Date.now();
const LIGHT_CATEGORIES = new Set(['activeTopic', 'pendingThought', 'memberImpression']);

// P2 工具合并（2026-12-27）：QQ 41 个工具 → 10 个高频保留原名 + 4 个 method 风格合集。
// 依据：7 个 QQ 会话 582 次 tool/call 的实际分布（高频：mark_read 137 / reply_and_finish 100 /
// get_context_snapshot 76 / close_conversation 67 / send_message 36 / send_voice 18 / paint 17 /
// get_recent_messages 13 / get_group_history 13 / get_my_recent_messages 12）。
export const QQ_READ_TOOLS = [
  'qq_get_unread_messages', 'qq_get_message_detail', 'qq_get_active_members', 'qq_get_message_images',
  'qq_get_forward_msg', 'qq_get_group_members', 'qq_list_groups', 'qq_list_stickers', 'qq_get_self_image',
  'qq_list_voices', 'qq_get_prompt', 'qq_social_state',
];
export const QQ_MEMORY_TOOLS = ['qq_memory_append', 'qq_memory_query', 'qq_memory_remove', 'qq_memory_clear', 'memory_search', 'memory_get'];
export const QQ_STICKER_TOOLS = ['qq_send_sticker', 'qq_sticker_note', 'qq_get_sticker_image', 'qq_set_sticker_remark', 'qq_collect_sticker'];
// qq_sing / qq_sing_status 并进 qq_control 的 method 里：DSH 进程启动时加载的旧版
// qq-tool-restrict 的 allow 列表是会话创建时编译的（不含 qq_sing），旧会话里单独的
// qq_sing 工具名进不了可见列表；qq_control 是允许的，method 走它就能用。
export const QQ_CONTROL_TOOLS = ['qq_set_wake_config', 'qq_report_feedback', 'qq_send_poke', 'qq_send_burst', 'qq_send_group_message', 'qq_send_private_message', 'qq_reply', 'qq_sing', 'qq_sing_status'];

export function mergeQQToolDefs(defs) {
  const byName = new Map(defs.map((d) => [d.name, d]));
  const groups = [
    { name: 'qq_read', label: 'QQ 读取/查询', names: QQ_READ_TOOLS },
    { name: 'qq_memory', label: 'QQ 轻记忆 + 记忆检索', names: QQ_MEMORY_TOOLS },
    { name: 'qq_sticker', label: 'QQ 收藏表情', names: QQ_STICKER_TOOLS },
    { name: 'qq_control', label: 'QQ 控制/杂项', names: QQ_CONTROL_TOOLS },
  ];
  const merged = [];
  const used = new Set();
  for (const g of groups) {
    const items = g.names.map((n) => byName.get(n)).filter(Boolean);
    if (!items.length) continue;
    for (const d of items) used.add(d.name);
    const properties = { method: { type: 'string', enum: items.map((d) => d.name), description: '要执行的子功能' } };
    for (const d of items) {
      for (const [k, v] of Object.entries(d.parameters?.properties || {})) {
        if (k === 'method' || Object.prototype.hasOwnProperty.call(properties, k)) continue;
        properties[k] = v;
      }
    }
    const lines = items.map((d) => `- ${d.name}: ${String(d.brief || String(d.description || '').split('\n')[0]).slice(0, 160)}`);
    const usageText = items.filter((d) => d.usage).map((d) => `\n\n${d.usage}`).join('');
    const output = items[0].output;
    merged.push({
      name: g.name,
      description: `${g.label}合集（用 method 选择具体功能，参数同原工具）：\n${lines.join('\n')}${usageText}`.slice(0, 4000),
      parameters: { type: 'object', properties, required: ['method'], additionalProperties: false },
      output,
      execute: async (args, exec) => {
        const m = String(args?.method || '');
        const d = byName.get(m);
        if (!d) throw new Error(`${g.name} 未知 method: ${m}（可选：${items.map((x) => x.name).join(', ')}）`);
        const { method, ...rest } = args || {};
        return d.execute(rest, exec);
      },
    });
  }
  for (const d of defs) if (!used.has(d.name)) merged.push(d);
  return merged;
}


export function createQQTools(ctx) {
  function registerNativeTools(core, sink = null) {
    const tools = core.ctx?.tools ?? core.ctx?.get?.('tools');
    if (!tools || typeof tools.register !== 'function') return [];
    const disposers = [];
    const defs = [];
    const reg = (def) => { defs.push(def); return () => {}; };
    const callIdOf = (exec) => String(exec?.callId ?? exec?.toolCallId ?? '');
    const output = { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value) }] };
    disposers.push(reg({
      name: 'qq_send_message',
      description: '向当前 QQ 会话发送文本消息，可一条或多条。只能在 SurfCore 管理的 QQ 会话中使用。',
      parameters: {
        type: 'object',
        properties: {
          message: { type: 'string', description: '要发送的一条文本' },
          messages: { oneOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }], description: '要发送的文本，可多条' },
          replyToMessageId: { type: ['string', 'number'], description: '可选：引用回复的消息 id' },
        },
        additionalProperties: false,
      },
      output,
      async execute(args, exec) {
        const sessionId = String(exec?.agent?.id ?? '');
        const list = args?.messages !== undefined ? (Array.isArray(args.messages) ? args.messages : [args.messages]) : [args?.message];
        const texts = list.map((x) => String(x ?? '').trim()).filter(Boolean);
        if (!texts.length) throw new Error('message / messages 不能为空');
        for (const text of texts) {
          const res = ctx.sendFromSession(sessionId, text, { replyToMessageId: args?.replyToMessageId, toolCallId: callIdOf(exec) });
          if (!res.ok) throw new Error(res.error);
        }
        return texts.length > 1 ? `已提交 ${texts.length} 条` : '已提交发送';
      },
    }));
    disposers.push(reg({
      name: 'qq_send_voice',
      description: '把一段文字现场合成语音并发送到当前 QQ 会话。需要本地语音服务可用；合成或发送失败会报错。',
      parameters: {
        type: 'object',
        properties: {
          text: { type: 'string', description: '要合成成语音的文本' },
          voice: { type: 'string', description: '可选音色名' },
        },
        required: ['text'],
        additionalProperties: false,
      },
      output,
      async execute(args, exec) {
        const sessionId = String(exec?.agent?.id ?? '');
        const text = String(args?.text ?? '').trim();
        if (!text) throw new Error('text 不能为空');
        if (typeof ctx.coreRef?.voice?.canSend === 'function') {
          const conv = ctx.coreRef.state.getConversationBySession(sessionId);
          const entry = ctx.pending.get(sessionId);
          const row = entry?.inboxId ? ctx.coreRef.state.getInbox(entry.inboxId) : null;
          let p = {}; try { p = JSON.parse(row?.payload || '{}'); } catch {}
          const userId = String(p?.raw?.user_id ?? '');
          const verdict = ctx.coreRef.voice.canSend({ key: conv?.key || entry?.key || '', userId, isOwner: Boolean(ctx.coreRef.config.qq?.ownerQQ && userId === String(ctx.coreRef.config.qq.ownerQQ)) });
          if (verdict && verdict.ok === false) throw new Error(verdict.error || '语音触发规则不允许');
        }
        if (typeof ctx.coreRef?.voice?.synthesize !== 'function') throw new Error('语音服务尚未就绪，改回打字');
        let audio;
        try {
          audio = await ctx.coreRef.voice.synthesize(text, { voice: args?.voice || undefined });
        } catch (err) {
          const message = String(err?.message ?? err);
          const retryable = /503|ECONNREFUSED|连接被拒|fetch failed|timeout|timed out|socket hang up|TTS 服务未就绪|服务不可用/i.test(message);
          if (!retryable || typeof ctx.coreRef.voice.startEngine !== 'function') throw err;
          // 计划 P1-1：voxd 503/连接被拒时记录根因，重启一次 voxd 后重试（限一次），仍失败交给调用方文字兜底
          ctx.coreRef.log?.(`[voice] qq_send_voice 合成失败，重启 voxd 后重试一次：${message}`);
          try { await ctx.coreRef.voice.stopEngine?.(); } catch {}
          try { await ctx.coreRef.voice.startEngine?.(); } catch {}
          // 等 GSV 加载完（如果这次重启顺带拉起了 GSV），最多 45 秒
          const deadline = Date.now() + 45000;
          while (Date.now() < deadline) {
            const st = ctx.coreRef.voice.status?.() ?? {};
            if (st.gsv?.ready !== false) break;
            await new Promise((resolve) => setTimeout(resolve, 1000));
          }
          audio = await ctx.coreRef.voice.synthesize(text, { voice: args?.voice || undefined });
        }
        const res = ctx.sendVoiceFromSession(sessionId, audio.path, { toolCallId: callIdOf(exec) });
        if (!res.ok) throw new Error(res.error);
        try { ctx.coreRef.voice.recordSend?.(); } catch {}
        return `已提交语音发送（约 ${Math.max(1, Math.round(Number(audio.durationMs || 0) / 1000))} 秒）`;
      },
    }));
    disposers.push(reg({
      name: 'qq_paint',
      description: '在当前 QQ 会话画图并直接把图片发到 QQ：调用本机豆包出图后，以 QQ image 消息发送给当前对方，不需要也不要用 Markdown 路径。只用于用户明确要求画图/P图/做头像壁纸时。调用前先用 qq_send_message 发一句简短的等待（例如「画着呢，等本鱼一下」）；成功返回后不要再调 qq_send_message 发图片链接。对方发了图让你照着画/P图/改风格时，把那条图片消息的 messageId 传进 refMessageId；不传就是纯文生图。生成通常 20~90 秒。成功后不要再发 Markdown 图片链接或本地路径。画图只能用 qq_paint：不要调用 doubao_paint（已隐藏），也不要用 doubao_ask 代替画图（它只返回文字）。如果 qq_paint 报错（例如豆包没有返回图片），如实告诉对方这次没画出来，不要用 Markdown 图片链接或 URL 代替图片。',
      parameters: {
        type: 'object',
        properties: {
          prompt: { type: 'string', description: '画面描述，尽量具体' },
          caption: { type: 'string', description: '可选：随图片一起发的一句短文字' },
          count: { type: 'number', description: '发送几张图片，默认 1，最多 3' },
          timeout_ms: { type: 'number', description: '等待豆包出图的超时毫秒数，默认 180000' },
          refMessageId: { type: ['string', 'number'], description: '参考图所在消息的 messageId（图生图/P图时传；必须是当前会话收到的带图消息）' },
        },
        required: ['prompt'],
        additionalProperties: false,
      },
      output,
      async execute(args, exec) {
        const sessionId = String(exec?.agent?.id ?? '');
        const conv = ctx.coreRef.state.getConversationBySession(sessionId);
        const entry = ctx.pending.get(sessionId);
        if (!conv && !entry) throw new Error('当前会话不是 SurfCore 一体版管理的 QQ 会话');
        const key = entry?.key ?? conv?.key;
        const prompt = String(args?.prompt ?? '').trim();
        if (!prompt) throw new Error('prompt 不能为空');
        if (prompt.length > 800) throw new Error('提示词太长（≤800 字）');
        const paintTool = tools.get?.('doubao_paint');
        if (!paintTool || typeof paintTool.execute !== 'function') throw new Error('豆包绘图工具未注册');
        const timeoutMs = Number(args?.timeout_ms) > 0 ? Number(args.timeout_ms) : 180000;
        if (entry && !entry.toolSent) {
          try { ctx.sendFromSession(sessionId, '画着呢，稍等一下～', { toolCallId: callIdOf(exec) }); } catch {}
        }
        const refFiles = args?.refMessageId ? await ctx.downloadRefImagesFromMessage(key, args.refMessageId) : [];
        const result = await paintTool.execute({ prompt, timeout_ms: timeoutMs, ...(refFiles.length ? { ref_images: refFiles } : {}) }, { agent: exec.agent, signal: exec.signal });
        const files = Array.isArray(result?.files) ? result.files : [];
        if (!files.length) throw new Error('豆包没有返回图片');
        const sent = await ctx.sendImagesFromSession(sessionId, files, String(args?.caption ?? ''), Number(args?.count) || 1, { toolCallId: callIdOf(exec) });
        return `${sent.queued ? '已提交' : '已直接发送'} ${sent.used} 张图片到当前 QQ 会话（豆包出图 ${Math.round(Number(result?.seconds) || 0)} 秒）`;
      },
    }));
    disposers.push(reg({
      name: 'qq_send_poke',
      description: '在当前 QQ 会话拍一拍对方。群聊需要 targetUserId；私聊可省略。',
      parameters: {
        type: 'object',
        properties: { targetUserId: { type: ['string', 'number'], description: '群聊要拍的群友 QQ 号' } },
        additionalProperties: false,
      },
      output,
      async execute(args, exec) {
        const sessionId = String(exec?.agent?.id ?? '');
        const conv = ctx.coreRef.state.getConversationBySession(sessionId);
        if (!conv) throw new Error('当前会话不是 QQ 会话');
        ctx.guardOutbound?.(sessionId, 1);
        ctx.beginDirectSend?.();
        const [kind, id] = String(conv.key).split(':');
        const target = kind === 'group' ? String(args?.targetUserId ?? '').trim() : '';
        if (kind === 'group' && !target) throw new Error('群聊拍一拍需要 targetUserId');
        if (kind !== 'group' && kind !== 'private') throw new Error(`unknown QQ target: ${conv.key}`);
        const res = ctx.enqueueOutbox(conv.key, '', {
          kind: 'poke',
          targetUserId: target || null,
          idempotencyKey: `poke|${conv.key}|${callIdOf(exec) || Date.now()}`,
        });
        if (!res) throw new Error('拍一拍入队失败');
        await ctx.flushOutbox();
        return '已拍一拍';
      },
    }));
    disposers.push(reg({
      name: 'qq_reply_and_finish',
      description: '把回复发到当前 QQ 会话并结束本轮。messages 可以是字符串或字符串数组。',
      parameters: {
        type: 'object',
        properties: {
          messages: { oneOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }], description: '要发送的回复文本，可多条' },
          replyToMessageId: { type: ['string', 'number'], description: '可选：引用回复的消息 id' },
        },
        required: ['messages'],
        additionalProperties: false,
      },
      output,
      async execute(args, exec) {
        const sessionId = String(exec?.agent?.id ?? '');
        const list = Array.isArray(args?.messages) ? args.messages : [args?.messages];
        const texts = list.map((x) => String(x ?? '').trim()).filter(Boolean);
        if (!texts.length) throw new Error('messages 不能为空');
        for (const text of texts) {
          const res = ctx.sendFromSession(sessionId, text, { replyToMessageId: args?.replyToMessageId, toolCallId: callIdOf(exec) });
          if (!res.ok) throw new Error(res.error);
        }
        try { exec?.concludeTurn?.(); } catch {}
        return `已提交 ${texts.length} 条回复`;
      },
    }));
    disposers.push(reg({
      name: 'qq_get_prompt',
      description: '查看当前 QQ 会话可用的人设、长期记忆和工具提示。',
      parameters: { type: 'object', properties: {}, additionalProperties: false },
      output,
      async execute(_args, exec) {
        const sessionId = String(exec?.agent?.id ?? '');
        if (!ctx.coreRef.state.getConversationBySession(sessionId)) throw new Error('当前会话不是 QQ 会话');
        return buildQQPrompt(ctx.coreRef, '', { lightMemory: ctx.getLightMemory(sessionId), selfIdentity: ctx.coreRef.qqSelf });
      },
    }));
    disposers.push(reg({
      name: 'qq_mark_read',
      description: '确认当前 QQ 会话的消息已读并结束本轮处理。',
      parameters: {
        type: 'object',
        properties: { throughSeq: { type: 'number', description: '可选的已读水位（兼容旧调用）' } },
        additionalProperties: false,
      },
      output,
      async execute(_args, exec) {
        const sessionId = String(exec?.agent?.id ?? '');
        const entry = ctx.pending.get(sessionId);
        if (entry) {
          const row = ctx.coreRef.state.getInbox(entry.inboxId);
          if (row) ctx.coreRef.state.updateInbox(entry.inboxId, { state: 'done', attempts: row.attempts });
          // 不删 pending：删了的话 turn/end 时 onSessionEvent 会提前 return，queueRollover 不跑
          // → turnsSinceRoll 漏计（实测 85 轮只记 40）。标记 markedRead，turn/end 仍计数但跳过兜底发送。
          entry.markedRead = true;
        }
        // 已确认已读 = 本轮不再输出：让 DSH 立刻结束这一轮，省掉之后那次纯浪费的模型步骤。
        try { exec?.concludeTurn?.(); } catch {}
        return '已确认已读';
      },
    }));
    disposers.push(reg({
      name: 'qq_close_conversation',
      description: '结束当前这段 QQ 对话，不把它当作潜水。可带 summary / nextOpening。',
      parameters: {
        type: 'object',
        properties: {
          summary: { type: 'string', description: '这次收在哪里' },
          nextOpening: { type: 'string', description: '下次可以怎么接' },
        },
        additionalProperties: false,
      },
      output,
      async execute(args, exec) {
        const sessionId = String(exec?.agent?.id ?? '');
        const entry = ctx.pending.get(sessionId);
        const closeConv = ctx.coreRef.state.getConversationBySession(sessionId);
        const closeKey = entry?.key ?? closeConv?.key;
        const closureCfg = ctx.coreRef.config.advanced?.socialV2?.closure ?? {};
        if (closeKey && closureCfg.enabled !== false && closureCfg.requireNoOpenQuestion !== false) {
          const lastRow = entry?.inboxId ? ctx.coreRef.state.getInbox(entry.inboxId) : ctx.coreRef.state.listInboxByKey(closeKey, 1)[0];
          let lastText = '';
          try { lastText = String(JSON.parse(lastRow?.payload || '{}').text ?? '').trim(); } catch {}
          if (lastText && (/[?？]\s*$/.test(lastText) || /(?:吗|呢|么)[。.!！?？]?\s*$/.test(lastText))) {
            throw new Error('对方还在问，先回答完再收尾（closure.requireNoOpenQuestion）');
          }
        }
        if (entry) {
          const row = ctx.coreRef.state.getInbox(entry.inboxId);
          if (row) ctx.coreRef.state.updateInbox(entry.inboxId, { state: 'done', attempts: row.attempts });
          entry.markedRead = true;
        }
        if (args?.summary || args?.nextOpening) {
          writeSummary(ctx.coreRef, sessionId, { summary: String(args.summary ?? ''), nextOpening: String(args.nextOpening ?? ''), at: now() });
        }
        if (closeKey) {
          recordClosure(ctx.coreRef, closeKey, { summary: args?.summary ?? '', nextOpening: args?.nextOpening ?? '', at: now() });
          // 结束对话也清掉 active 兜底（original 模式）
          try {
            const st = advState(ctx.coreRef, closeKey);
            if (st.activeUntil) { st.activeUntil = 0; saveAdvState(ctx.coreRef, closeKey, st); }
          } catch {}
        }
        try { exec?.concludeTurn?.(); } catch {}
        return '已结束这段对话';
      },
    }));
    disposers.push(reg({
      name: 'qq_memory_append',
      description: '记录一条轻量 QQ 记忆：activeTopic / pendingThought / memberImpression。',
      parameters: {
        type: 'object',
        properties: {
          category: { type: 'string', enum: [...LIGHT_CATEGORIES] },
          content: { type: 'string' },
          target: { type: 'string' },
        },
        required: ['category', 'content'],
        additionalProperties: false,
      },
      output,
      async execute(args, exec) {
        const category = String(args?.category ?? '');
        const content = String(args?.content ?? '').trim();
        if (!LIGHT_CATEGORIES.has(category)) throw new Error('category 无效');
        if (!content) throw new Error('content 不能为空');
        const sessionId = String(exec?.agent?.id ?? '');
        const memory = ctx.getLightMemory(sessionId) ?? {};
        const items = Array.isArray(memory[category]) ? memory[category] : [];
        const entry = { content: content.slice(0, 1000), target: String(args?.target ?? '').slice(0, 100), at: now() };
        items.push(entry);
        memory[category] = items.slice(-50);
        ctx.setLightMemory(sessionId, memory);
        return `已记录 ${category}`;
      },
    }));
    disposers.push(reg({
      name: 'qq_memory_query',
      description: '查看当前 QQ 会话的轻量记忆。',
      parameters: {
        type: 'object',
        properties: { category: { type: 'string', enum: [...LIGHT_CATEGORIES] } },
        additionalProperties: false,
      },
      output,
      async execute(args, exec) {
        const memory = ctx.getLightMemory(String(exec?.agent?.id ?? '')) ?? {};
        const out = args?.category ? { [args.category]: memory[args.category] ?? [] } : memory;
        return JSON.stringify(out);
      },
    }));
    disposers.push(reg({
      name: 'qq_memory_remove',
      description: '删除当前 QQ 会话的一条轻量记忆。',
      parameters: {
        type: 'object',
        properties: { category: { type: 'string', enum: [...LIGHT_CATEGORIES] }, content: { type: 'string' }, target: { type: 'string' } },
        required: ['category'],
        additionalProperties: false,
      },
      output,
      async execute(args, exec) {
        const category = String(args?.category ?? '');
        if (!LIGHT_CATEGORIES.has(category)) throw new Error('category 无效');
        const sessionId = String(exec?.agent?.id ?? '');
        const memory = ctx.getLightMemory(sessionId) ?? {};
        const items = Array.isArray(memory[category]) ? memory[category] : [];
        memory[category] = items.filter((item) => {
          if (args?.content !== undefined && item.content !== String(args.content)) return true;
          if (args?.target !== undefined && item.target !== String(args.target)) return true;
          return false;
        });
        ctx.setLightMemory(sessionId, memory);
        return `已更新 ${category}`;
      },
    }));
    disposers.push(reg({
      name: 'qq_memory_clear',
      description: '清空当前 QQ 会话的轻量记忆（可指定 category）。',
      parameters: {
        type: 'object',
        properties: { category: { type: 'string', enum: [...LIGHT_CATEGORIES] } },
        additionalProperties: false,
      },
      output,
      async execute(args, exec) {
        const sessionId = String(exec?.agent?.id ?? '');
        const memory = ctx.getLightMemory(sessionId) ?? {};
        if (args?.category) memory[args.category] = [];
        else for (const category of LIGHT_CATEGORIES) memory[category] = [];
        ctx.setLightMemory(sessionId, memory);
        return '已清空轻量记忆';
      },
    }));
    disposers.push(reg({
      name: 'memory_search',
      description: '按关键词检索长期记忆卡（只读）：返回命中记忆的 id、标题、摘要、日期、重要度、档位。注入里只有摘要时，要完整内容先用它查，再用 memory_get 拿全文。默认不返回低价值(low)记忆，includeLow=true 才查。',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: '关键词或一句话' },
          limit: { type: 'number', description: '最多返回几条（默认 8，最多 20）' },
          includeLow: { type: 'boolean', description: '是否包含低价值记忆（默认 false）' },
        },
        required: ['query'],
        additionalProperties: false,
      },
      output,
      async execute(args) {
        if (typeof ctx.coreRef.memory?.memorySearch !== 'function') throw new Error('记忆模块未启用');
        return JSON.stringify(ctx.coreRef.memory.memorySearch(String(args?.query ?? ''), { limit: args?.limit, includeLow: args?.includeLow === true }));
      },
    }));
    disposers.push(reg({
      name: 'memory_get',
      description: '取一条长期记忆的完整原文与元数据（只读）：传入 memory_search 返回的 id；有原文引用时会一并返回原文消息。',
      parameters: {
        type: 'object',
        properties: { id: { type: 'string', description: '记忆 id（mem_…）' } },
        required: ['id'],
        additionalProperties: false,
      },
      output,
      async execute(args) {
        if (typeof ctx.coreRef.memory?.memoryGet !== 'function') throw new Error('记忆模块未启用');
        const result = ctx.coreRef.memory.memoryGet(String(args?.id ?? ''));
        if (!result?.ok) throw new Error(result?.error || 'memory_get 失败');
        return JSON.stringify(result);
      },
    }));
    disposers.push(reg({
      name: 'qq_get_context_snapshot',
      description: '查看当前 QQ 会话的未读/最近消息快照。',
      parameters: {
        type: 'object',
        properties: {
          unreadLimit: { type: 'number' },
          recentLimit: { type: 'number' },
        },
        additionalProperties: false,
      },
      output,
      async execute(args, exec) {
        const { conv, rows } = ctx.contextForSession(String(exec?.agent?.id ?? ''));
        const lim = ctx.contextLimits();
        const unread = rows.filter((row) => row.state === 'received').slice(0, Math.max(1, Math.min(100, Number(args?.unreadLimit) || lim.unread))).map(ctx.inboxView);
        const recent = rows.slice(0, Math.max(1, Math.min(100, Number(args?.recentLimit) || lim.recent))).map(ctx.inboxView);
        return JSON.stringify({ key: conv.key, unread, recent });
      },
    }));
    disposers.push(reg({
      name: 'qq_get_recent_messages',
      description: '查看当前 QQ 会话的最近消息。',
      parameters: { type: 'object', properties: { limit: { type: 'number' } }, additionalProperties: false },
      output,
      async execute(args, exec) {
        const { rows } = ctx.contextForSession(String(exec?.agent?.id ?? ''));
        return JSON.stringify(rows.slice(0, Math.max(1, Math.min(100, Number(args?.limit) || ctx.contextLimits().recent))).map(ctx.inboxView));
      },
    }));
    disposers.push(reg({
      name: 'qq_get_unread_messages',
      description: '查看当前 QQ 会话尚未处理的入站消息。',
      parameters: { type: 'object', properties: {}, additionalProperties: false },
      output,
      async execute(_args, exec) {
        const { rows } = ctx.contextForSession(String(exec?.agent?.id ?? ''));
        return JSON.stringify(rows.filter((row) => row.state === 'received').slice(0, ctx.contextLimits().unread).map(ctx.inboxView));
      },
    }));
    disposers.push(reg({
      name: 'qq_get_message_detail',
      description: '按 messageId 查看当前 QQ 会话中一条消息的详情。',
      parameters: { type: 'object', properties: { messageId: { type: ['string', 'number'] } }, required: ['messageId'], additionalProperties: false },
      output,
      async execute(args, exec) {
        const { rows } = ctx.contextForSession(String(exec?.agent?.id ?? ''));
        const hit = rows.find((row) => String(row.message_id) === String(args?.messageId));
        return hit ? JSON.stringify(ctx.inboxView(hit)) : '没有找到这条消息';
      },
    }));
    disposers.push(reg({
      name: 'qq_get_active_members',
      description: '查看当前 QQ 会话最近发言成员。',
      parameters: { type: 'object', properties: { limit: { type: 'number' } }, additionalProperties: false },
      output,
      async execute(args, exec) {
        const { rows } = ctx.contextForSession(String(exec?.agent?.id ?? ''));
        const map = new Map();
        for (const row of rows.slice(0, 100)) {
          let payload = {};
          try { payload = JSON.parse(row.payload || '{}'); } catch {}
          const uid = String(payload?.raw?.user_id ?? '');
          if (uid) map.set(uid, (map.get(uid) || 0) + 1);
        }
        return JSON.stringify([...map.entries()].map(([userId, count]) => ({ userId, count })).slice(0, Math.max(1, Math.min(100, Number(args?.limit) || 20))));
      },
    }));

    const sessionKey = (exec) => ctx.coreRef.state.getConversationBySession(String(exec?.agent?.id ?? ''))?.key ?? null;
    const requireKey = (exec) => {
      const key = sessionKey(exec);
      if (!key) throw new Error('当前会话不是 SurfCore 一体版管理的 QQ 会话');
      return key;
    };

    disposers.push(reg({
      name: 'qq_social_state',
      description: '查看当前 QQ 会话的唤醒/潜水状态、唤醒时间、最近收尾信息。',
      parameters: { type: 'object', properties: {}, additionalProperties: false },
      output,
      async execute(_args, exec) {
        const key = requireKey(exec);
        const convMode = conversationMode(ctx.coreRef);
        const st = advStateNow(ctx.coreRef, key);
        const rows = ctx.coreRef.state.listInboxByKey(key, 200);
        const out = { key, conversationMode: convMode, wakeTimes: st.wakeTimes.slice(-20), lastWakeAt: st.lastWakeAt, lastReplyAt: st.lastReplyAt, closure: st.closure, unread: rows.filter((r) => r.state === 'received').length };
        if (convMode === 'original') {
          out.mode = st.mode || ctx.coreRef.config.advanced?.socialV2?.wake?.defaultMode || 'diving';
          out.activeUntil = st.activeUntil || 0;
          out.sleepUntil = st.sleepUntil || 0;
          out.triggers = st.triggers || {};
        }
        return JSON.stringify(out);
      },
    }));

    disposers.push(reg({
      name: 'qq_set_wake_config',
      description: '设置当前 QQ 会话的唤醒状态：diving 潜水或 active 活跃，可设置持续时间和触发条件。',
      parameters: {
        type: 'object',
        properties: {
          mode: { type: 'string', enum: ['diving', 'active'] },
          durationMs: { type: 'number', description: '潜水持续时间，0=不设期限' },
          triggers: { type: 'object', description: '可选：speakerIds（等某人说话）/ keywords（等某个词）触发配置' },
        },
        required: ['mode'],
        additionalProperties: false,
      },
      output,
      async execute(args, exec) {
        const key = requireKey(exec);
        if (conversationMode(ctx.coreRef) !== 'original') {
          throw new Error('当前对话模式（always）不需要设置唤醒/潜水：每条新消息都会交给模型判断');
        }
        const st = advState(ctx.coreRef, key);
        const mode = args?.mode === 'active' ? 'active' : 'diving';
        const wcfg = ctx.coreRef.config.advanced?.socialV2?.wake ?? {};
        st.mode = mode;
        const duration = Math.max(0, Number(args?.durationMs) || 0);
        let sleepMs = duration;
        if (mode === 'diving' && sleepMs <= 0) {
          const w = ctx.coreRef.config.advanced?.socialV2?.wake ?? {};
          if (w.recommendedDefaultInfinite !== false) sleepMs = 0;
          else {
            const min = Math.max(0, Number(w.sleepMinMs) || Number(w.recommendedSleepMinMs) || 60000);
            const max = Math.max(min, Number(w.sleepMaxMs) || Number(w.recommendedSleepMaxMs) || min);
            sleepMs = min + Math.floor(Math.random() * (max - min + 1));
          }
        }
        st.sleepUntil = mode === 'diving' && sleepMs > 0 ? now() + sleepMs : 0;
        st.activeUntil = mode === 'active' ? now() + ACTIVE_MAX_MS : 0;
        if (args?.triggers && typeof args.triggers === 'object') st.triggers = args.triggers;
        saveAdvState(ctx.coreRef, key, st);
        try {
          const entry = ctx.pending?.get(String(exec?.agent?.id ?? ''));
          if (entry) entry.wakeConfigSet = true;
        } catch {}
        return JSON.stringify({ ok: true, key, mode, sleepUntil: st.sleepUntil });
      },
    }));

    disposers.push(reg({
      name: 'qq_send_burst',
      description: '在当前 QQ 会话分多条发送文本消息（数组每条一条）。',
      parameters: {
        type: 'object',
        properties: { messages: { oneOf: [{ type: 'array', items: { type: 'string' } }, { type: 'string' }] } },
        required: ['messages'],
        additionalProperties: false,
      },
      output,
      async execute(args, exec) {
        const sessionId = String(exec?.agent?.id ?? '');
        const list = Array.isArray(args?.messages) ? args.messages : [args?.messages];
        const texts = list.map((x) => String(x ?? '').trim()).filter(Boolean);
        if (!texts.length) throw new Error('messages 不能为空');
        for (const text of texts) {
          const r = ctx.sendFromSession(sessionId, text, { toolCallId: callIdOf(exec) });
          if (!r.ok) throw new Error(r.error);
        }
        return `已提交 ${texts.length} 条`;
      },
    }));

    disposers.push(reg({
      name: 'qq_report_feedback',
      description: '记录当前 QQ 会话的反馈（info/warning/error），供管理端查看。',
      parameters: {
        type: 'object',
        properties: { level: { type: 'string', enum: ['info', 'warning', 'error'] }, message: { type: 'string' } },
        required: ['message'],
        additionalProperties: false,
      },
      output,
      async execute(args, exec) {
        const key = requireKey(exec);
        const list = ctx.coreRef.state.kvGet('qq:feedback', []);
        const fb = ctx.coreRef.config.advanced?.socialV2?.feedback ?? {};
        const maxLength = Math.max(50, Number(fb.maxLength) || 500);
        const level = args?.level || 'info';
        const message = String(args?.message ?? '').slice(0, maxLength);
        list.push({ at: now(), key, level, message });
        ctx.coreRef.state.kvSet('qq:feedback', list.slice(-100));
        if (level === 'error' && fb.notifyOwnerOnError === true) {
          const owner = String(ctx.coreRef.config.qq?.ownerQQ ?? '');
          if (owner) { ctx.enqueueOutbox(`private:${owner}`, `【QQ 反馈·error】\n${message}`); void ctx.flushOutbox(); }
        }
        return '反馈已记录';
      },
    }));

    disposers.push(reg({
      name: 'qq_get_my_recent_messages',
      description: '查看当前 QQ 会话最近由机器人发出的消息。',
      parameters: { type: 'object', properties: { limit: { type: 'number' } }, additionalProperties: false },
      output,
      async execute(args, exec) {
        const key = requireKey(exec);
        const limit = Math.max(1, Math.min(100, Number(args?.limit) || 20));
        const rows = (ctx.coreRef.state.listOutboxByKey
          ? ctx.coreRef.state.listOutboxByKey(key, 'sent', limit)
          : ctx.coreRef.state.listOutbox('sent', 500).filter((r) => r.key === key).slice(0, limit));
        return JSON.stringify(rows.map((r) => { let p = {}; try { p = JSON.parse(r.payload || '{}'); } catch {} return { id: r.id, text: p.text ?? '', kind: r.kind, externalId: r.external_id, at: r.created_at }; }));
      },
    }));

    disposers.push(reg({
      name: 'qq_get_message_images',
      description: '查看当前会话某条消息里的图片地址列表。',
      parameters: { type: 'object', properties: { messageId: { type: ['string', 'number'] } }, required: ['messageId'], additionalProperties: false },
      output,
      async execute(args, exec) {
        const { rows } = ctx.contextForSession(String(exec?.agent?.id ?? ''));
        const hit = rows.find((r) => String(r.message_id) === String(args?.messageId));
        if (!hit) throw new Error('没有找到这条消息');
        let p = {}; try { p = JSON.parse(hit.payload || '{}'); } catch {}
        return JSON.stringify({ messageId: hit.message_id, images: p.images ?? [] });
      },
    }));

    disposers.push(reg({
      name: 'qq_get_forward_msg',
      description: '查看当前会话收到的合并转发消息内容（只读）。',
      parameters: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'], additionalProperties: false },
      output,
      async execute(args) {
        const data = await ctx.snow.request('get_forward_msg', { id: String(args.id) });
        return JSON.stringify(data).slice(0, 12000);
      },
    }));

    disposers.push(reg({
      name: 'qq_get_group_history',
      description: '查看指定 QQ 群的历史消息（只读，白名单内）。',
      parameters: { type: 'object', properties: { groupId: { type: ['string', 'number'] }, count: { type: 'number' } }, required: ['groupId'], additionalProperties: false },
      output,
      async execute(args) {
        const gid = String(args?.groupId ?? '');
        if (!ctx.allowed(`group:${gid}`)) throw new Error('该群不在白名单');
        const data = await ctx.snow.request('get_group_msg_history', { group_id: Number(gid), count: Math.max(1, Math.min(100, Number(args?.count) || 20)) });
        return JSON.stringify(data).slice(0, 12000);
      },
    }));

    disposers.push(reg({
      name: 'qq_get_group_members',
      description: '查看指定 QQ 群的成员列表（只读，白名单内）。',
      parameters: { type: 'object', properties: { groupId: { type: ['string', 'number'] } }, required: ['groupId'], additionalProperties: false },
      output,
      async execute(args) {
        const gid = String(args?.groupId ?? '');
        if (!ctx.allowed(`group:${gid}`)) throw new Error('该群不在白名单');
        const data = await ctx.snow.request('get_group_member_list', { group_id: Number(gid) });
        return JSON.stringify(data).slice(0, 12000);
      },
    }));

    disposers.push(reg({
      name: 'qq_list_groups',
      description: '查看 QQ 账号加入的群列表。',
      parameters: { type: 'object', properties: {}, additionalProperties: false },
      output,
      async execute() {
        const data = await ctx.snow.request('get_group_list', {});
        return JSON.stringify(data).slice(0, 12000);
      },
    }));

    function readStickers() {
      try { return JSON.parse(fs.readFileSync(path.join(ctx.coreRef.dataDir, 'stickers.json'), 'utf8')); } catch { return []; }
    }
    function saveStickers(list) {
      try { fs.writeFileSync(path.join(ctx.coreRef.dataDir, 'stickers.json'), JSON.stringify(list, null, 2)); } catch {}
    }

    disposers.push(reg({
      name: 'qq_list_stickers',
      description: '查看当前 QQ 账号的收藏表情包列表。',
      parameters: { type: 'object', properties: { query: { type: 'string' }, count: { type: 'number' } }, additionalProperties: false },
      output,
      async execute(args) {
        let list = readStickers();
        const q = String(args?.query ?? '').trim().toLowerCase();
        if (q) list = list.filter((s) => JSON.stringify([s.no, s.desc, s.localNote, s.content, s.keywords, s.tags, s.usage]).toLowerCase().includes(q));
        return JSON.stringify(list.slice(0, Math.max(1, Math.min(100, Number(args?.count) || 48))).map((s) => ({ no: s.no, desc: s.desc, usage: s.usage, emotion: s.emotion }))).slice(0, 16000);
      },
    }));

    disposers.push(reg({
      name: 'qq_send_sticker',
      description: '在当前 QQ 会话发送一个收藏表情包（stickerId 可填编号、id、md5 或 url）。',
      parameters: { type: 'object', properties: { stickerId: { type: 'string' } }, required: ['stickerId'], additionalProperties: false },
      output,
      async execute(args, exec) {
        const key = requireKey(exec);
        ctx.guardOutbound?.(String(exec?.agent?.id ?? ''), 1);
        ctx.beginDirectSend?.();
        const list = readStickers();
        const needle = String(args?.stickerId ?? '').trim().replace(/^#/, '');
        const s = list.find((x) => String(x.no) === needle || String(x.id) === needle || String(x.md5) === needle || String(x.url) === needle);
        if (!s) throw new Error('没有找到这个表情');
        const res = ctx.enqueueOutbox(key, '', {
          kind: 'sticker',
          file: s.url || s.md5,
          name: s.desc || '',
          idempotencyKey: `sticker|${key}|${callIdOf(exec) || Date.now()}|${s.id || s.no}`,
        });
        if (!res) throw new Error('表情入队失败');
        await ctx.flushOutbox();
        s.useCount = (Number(s.useCount) || 0) + 1;
        s.lastUsedAt = now();
        saveStickers(list);
        return '已发送表情';
      },
    }));

    disposers.push(reg({
      name: 'qq_sticker_note',
      description: '修改收藏表情的本地笔记/标签。',
      parameters: { type: 'object', properties: { stickerId: { type: 'string' }, localNote: { type: 'string' }, tags: { type: 'array', items: { type: 'string' } } }, required: ['stickerId'], additionalProperties: false },
      output,
      async execute(args) {
        const list = readStickers();
        const needle = String(args?.stickerId ?? '').trim().replace(/^#/, '');
        const s = list.find((x) => String(x.no) === needle || String(x.id) === needle || String(x.md5) === needle);
        if (!s) throw new Error('没有找到这个表情');
        if (args?.localNote !== undefined) s.localNote = String(args.localNote);
        if (Array.isArray(args?.tags)) s.tags = args.tags.map(String);
        saveStickers(list);
        return '已更新表情笔记';
      },
    }));

    disposers.push(reg({
      name: 'qq_get_self_image',
      description: '查看当前 QQ 账号的自我形象信息。',
      parameters: { type: 'object', properties: {}, additionalProperties: false },
      output,
      async execute() {
        try { return fs.readFileSync(path.join(ctx.coreRef.dataDir, 'self-identity.json'), 'utf8'); } catch { return '暂无自我形象信息'; }
      },
    }));

    disposers.push(reg({
      name: 'qq_list_voices',
      description: '查看当前可用的语音音色。',
      parameters: { type: 'object', properties: {}, additionalProperties: false },
      output,
      async execute() {
        const st = ctx.coreRef.voice?.status?.() ?? {};
        const voices = st.voice ? [{ id: st.voice }] : [];
        let packs = null;
        try {
          const vp = ctx.coreRef.voice?.packs?.();
          if (vp?.list) {
            const list = await vp.list();
            packs = (list?.packs ?? []).map((p) => ({ id: p.id, name: p.name, installed: p.installed, running: p.running, enabled: p.enabled, voices: p.voices ?? [] }));
            for (const p of list?.packs ?? []) for (const v of p.voices ?? []) if (!voices.some((x) => x.id === v.id)) voices.push(v);
          }
        } catch {}
        return JSON.stringify({ defaultVoice: st.voice || '', ttsUrl: st.ttsUrl || '', voices, packs });
      },
    }));

    function directSend(key, text, replyTo = null, sessionId = '', toolCallId = '') {
      if (!ctx.allowed(key)) throw new Error('该会话不在白名单');
      ctx.guardOutbound?.(sessionId, 1);
      const res = ctx.enqueueOutbox(key, text, { idempotencyKey: `direct|${key}|${toolCallId || Date.now()}|${crypto.createHash('sha1').update(String(text)).digest('hex').slice(0, 12)}`, replyTo });
      if (!res) throw new Error('发送失败');
      void ctx.flushOutbox();
      return '已提交发送';
    }

    disposers.push(reg({
      name: 'qq_send_group_message',
      description: '向白名单内的 QQ 群发送文本消息（兼容旧工具名）。',
      parameters: { type: 'object', properties: { groupId: { type: ['string', 'number'] }, message: { type: 'string' } }, required: ['groupId', 'message'], additionalProperties: false },
      output,
      async execute(args, exec) { return directSend(`group:${String(args.groupId)}`, String(args.message ?? ''), null, String(exec?.agent?.id ?? ''), callIdOf(exec)); },
    }));
    disposers.push(reg({
      name: 'qq_send_private_message',
      description: '向白名单内的 QQ 用户发送私聊（兼容旧工具名）。',
      parameters: { type: 'object', properties: { userId: { type: ['string', 'number'] }, message: { type: 'string' } }, required: ['userId', 'message'], additionalProperties: false },
      output,
      async execute(args, exec) { return directSend(`private:${String(args.userId)}`, String(args.message ?? ''), null, String(exec?.agent?.id ?? ''), callIdOf(exec)); },
    }));
    disposers.push(reg({
      name: 'qq_reply',
      description: '引用一条 QQ 消息并回复（兼容旧工具名）。',
      parameters: { type: 'object', properties: { messageId: { type: ['string', 'number'] }, message: { type: 'string' } }, required: ['messageId', 'message'], additionalProperties: false },
      output,
      async execute(args, exec) {
        const sessionId = String(exec?.agent?.id ?? '');
        const res = ctx.sendFromSession(sessionId, String(args.message ?? ''), { replyToMessageId: args.messageId, toolCallId: callIdOf(exec) });
        if (!res.ok) throw new Error(res.error);
        return '已提交引用回复';
      },
    }));
    disposers.push(reg({
      name: 'qq_get_sticker_image',
      description: '查看收藏表情图片的地址与描述。',
      parameters: { type: 'object', properties: { stickerId: { type: 'string' } }, required: ['stickerId'], additionalProperties: false },
      output,
      async execute(args) {
        const list = readStickers();
        const needle = String(args?.stickerId ?? '').trim().replace(/^#/, '');
        const s = list.find((x) => String(x.no) === needle || String(x.id) === needle || String(x.md5) === needle || String(x.url) === needle);
        if (!s) throw new Error('没有找到这个表情');
        return JSON.stringify({ id: s.id, no: s.no, url: s.url, desc: s.desc, localNote: s.localNote, content: s.content });
      },
    }));
    disposers.push(reg({
      name: 'qq_set_sticker_remark',
      description: '修改收藏表情的备注。',
      parameters: { type: 'object', properties: { stickerId: { type: 'string' }, remark: { type: 'string' } }, required: ['stickerId', 'remark'], additionalProperties: false },
      output,
      async execute(args) {
        const list = readStickers();
        const needle = String(args?.stickerId ?? '').trim().replace(/^#/, '');
        const s = list.find((x) => String(x.no) === needle || String(x.id) === needle || String(x.md5) === needle);
        if (!s) throw new Error('没有找到这个表情');
        s.desc = String(args.remark ?? '');
        saveStickers(list);
        return '已更新表情备注';
      },
    }));
    disposers.push(reg({
      name: 'qq_collect_sticker',
      description: '把一个表情图片地址加入收藏表情库。',
      parameters: { type: 'object', properties: { url: { type: 'string' }, desc: { type: 'string' } }, required: ['url'], additionalProperties: false },
      output,
      async execute(args) {
        const list = readStickers();
        const url = String(args.url ?? '').trim();
        if (!/^https?:\/\//i.test(url)) throw new Error('需要图片 URL');
        if (list.some((s) => s.url === url)) return '已存在这个表情';
        const nextNo = list.reduce((m, s) => Math.max(m, Number(s.no) || 0), 0) + 1;
        list.push({ id: `manual_${Date.now()}`, no: nextNo, url, md5: '', desc: String(args.desc ?? ''), localNote: '', emotion: '', content: '', keywords: [], tags: [], useCount: 0, source: 'manual' });
        saveStickers(list);
        return `已收藏表情 #${nextNo}`;
      },
    }));

    if (ctx.sing) {
      for (const def of buildQQSingToolDefs(ctx)) disposers.push(reg(def));
    }

    const merged = mergeQQToolDefs(defs);
    if (sink) { for (const d of merged) sink.push(d); return []; }
    for (const d of merged) disposers.push(tools.register(d));
    return disposers;
  }

  return { registerNativeTools };
}
