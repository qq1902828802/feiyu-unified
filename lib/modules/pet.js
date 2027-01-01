import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createDshAdapter } from '../adapters/dsh.js';
import { promptStaticFingerprintFor, promptMemoryFingerprintFor, promptMemoryBlock, buildStaticPromptSections } from '../prompt-blocks.js';
import { recordTurnForRollover, contextTokensFromEvent } from '../rollover-support.js';
import { dataPath } from '../paths.js';
import { readPetChatState, writePetChatState, readPetMemory } from '../advanced/character-state.js';

function readJson(file, fallback = null) {
  try {
    let text = fs.readFileSync(file, 'utf8');
    if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
    return JSON.parse(text);
  } catch { return fallback; }
}

export function createPetModule() {
  let config = null;
  let memory = null;
  let error = null;
  let dsh = null;
  let offSession = null;
  let coreRef = null;
  let chatSessionId = '';
  let chatState = null;
  let chatGenerating = false;
  let delegated = false;
  let vendorUi = false;
  let vendorDispose = null;
  let unregisterPetVoice = null;
  let petVoiceRegistered = false;
  let petVoiceProvider = null;
  const chatWaiting = new Map();

  const PET_CHAT_STATE_KEY = 'pet:chat:state';

  function blankPetChatState() {
    return { sessionId: '', turnsSinceRoll: 0, contextTokens: 0, pendingRollover: false, pendingHandoff: '', injectSessionId: '', injectStaticHash: '', recent: [] };
  }

  function loadPetChatState() {
    try {
      const raw = readPetChatState(coreRef);
      if (raw && typeof raw === 'object') return { ...blankPetChatState(), ...raw };
    } catch {}
    return blankPetChatState();
  }

  function savePetChatState(next) {
    chatState = { ...blankPetChatState(), ...(next || {}) };
    chatSessionId = chatState.sessionId || '';
    try { writePetChatState(coreRef, chatState); } catch {}
  }

  function onSessionEvent(session, event) {
    const pending = chatWaiting.get(session?.id);
    if (!pending) return;
    if (event?.type === 'turn/start') { pending.text = ''; pending.contextTokens = 0; return; }
    if (event?.type === 'assistant/message') {
      for (const block of event.data?.message?.content ?? []) {
        if (block?.type === 'text' && typeof block.text === 'string') pending.text += block.text;
      }
      const ct = contextTokensFromEvent(event);
      if (ct) pending.contextTokens = ct;
      return;
    }
    if (event?.type === 'turn/end') {
      clearTimeout(pending.timer);
      chatWaiting.delete(session.id);
      const finalText = pending.text.trim();
      try {
        const st = chatState || loadPetChatState();
        const recent = Array.isArray(st.recent) ? [...st.recent] : [];
        if (pending.userText) recent.push({ who: '用户', text: String(pending.userText) });
        if (finalText) recent.push({ who: '桌宠', text: finalText });
        const trimmed = recent.slice(-20);
        const next = recordTurnForRollover(coreRef, { ...st, recent: trimmed }, pending.contextTokens || 0, { recent: trimmed, handoff: true });
        savePetChatState(next);
      } catch (e) {
        coreRef?.log?.(`[pet] rollover track failed: ${String(e?.message ?? e)}`);
      }
      pending.resolve(finalText);
    }
  }

  async function ensurePetSession() {
    let st = chatState || loadPetChatState();
    const base = {
      workspacePath: dataPath(coreRef.dataDir, 'agents', 'pet'),
      workspaceTitle: '桌宠',
      agentPreset: 'surfcore-pet',
    };
    if (!st.sessionId) {
      const sid = `session-pet-${crypto.randomUUID()}`;
      await dsh.ensureSession({ sessionId: sid, ...base });
      st = { ...blankPetChatState(), ...st, sessionId: sid };
      savePetChatState(st);
      return st;
    }
    if (st.pendingRollover) {
      const old = st.sessionId;
      const sid = `session-pet-${crypto.randomUUID()}`;
      await dsh.ensureSession({ sessionId: sid, ...base });
      st = { ...st, sessionId: sid, turnsSinceRoll: 0, contextTokens: 0, pendingRollover: false, injectSessionId: '', injectStaticHash: '' };
      savePetChatState(st);
      try {
        const wc = coreRef.ctx?.workspaceController;
        if (wc?.archiveSession) await wc.archiveSession({ sessionId: old });
      } catch (e) { coreRef.log(`[pet] rollover archive old failed: ${String(e?.message ?? e)}`); }
      coreRef.log(`[pet] rollover ${old} -> ${sid}`);
      return st;
    }
    await dsh.ensureSession({ sessionId: st.sessionId, ...base });
    return st;
  }

  async function chat(text, image) {
    const say = String(text ?? '').trim();
    if (!say) throw new Error('消息不能为空');
    if (!dsh) throw new Error('桌宠对话尚未初始化');
    if (chatGenerating) throw new Error('桌宠正在回复上一条消息');
    if (coreRef.config?.budget?.enabled !== false && coreRef.budget?.status?.().blocked?.other) throw new Error('其他预算已用完（可在设置里调高或留空）');
    chatGenerating = true;
    try {
      const st0 = await ensurePetSession();
      const sessionId = st0.sessionId;
      const fingerprint = promptStaticFingerprintFor(coreRef, 'pet');
      const incremental = coreRef.config?.advanced?.socialV2?.inject?.mode === 'incremental'
        && st0.injectSessionId === sessionId && st0.injectStaticHash === fingerprint;
      const memorySig = promptMemoryFingerprintFor(coreRef, 'pet');
      const memoryBlock = promptMemoryBlock(coreRef, 'pet');
      const memoryRefresh = incremental && memoryBlock.trim() && st0.injectMemoryHash !== memorySig ? memoryBlock : '';
      const context = [];
      const handoffUsed = String(st0.pendingHandoff || '').trim();
      if (handoffUsed) context.push(handoffUsed);
      context.push(...buildStaticPromptSections(coreRef, 'pet', { incremental, memoryRefresh }));
      context.push(`【桌面宠物对话】\n用户：${say}\n请用简短自然的话回复。`);
      const prompt = context.join('\n\n');
      let input = prompt;
      if (image && image.data) {
        try {
          const attachments = coreRef.ctx?.get?.('attachments') ?? coreRef.ctx?.attachments;
          if (attachments?.saveImage) {
            const buf = Buffer.from(String(image.data), 'base64');
            const ref = await attachments.saveImage({ data: buf, mediaType: String(image.mediaType || 'image/jpeg'), name: 'pet-screenshot' });
            input = [
              { type: 'text', text: prompt + '\n（附带了一张当前的屏幕截图，请结合图片回答。）' },
              { type: 'image', attachment: ref },
            ];
          }
        } catch (error) { coreRef.log(`[pet] screenshot attach failed: ${String(error?.message ?? error)}`); }
      }
      if (handoffUsed) savePetChatState({ ...st0, pendingHandoff: '' });
      const reply = await new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          chatWaiting.delete(sessionId);
          try { coreRef.ctx?.sessionController?.cancel?.({ sessionId }); } catch {}
          reject(new Error('桌宠回复超时'));
        }, 60000);
        chatWaiting.set(sessionId, { text: '', userText: say, contextTokens: 0, resolve, reject, timer });
        dsh.prompt(sessionId, input).catch((err) => {
          clearTimeout(timer);
          chatWaiting.delete(sessionId);
          if (handoffUsed) {
            try {
              const cur = chatState || loadPetChatState();
              if (!cur.pendingHandoff) savePetChatState({ ...cur, pendingHandoff: handoffUsed });
            } catch {}
          }
          reject(err);
        });
      });
      const cur = chatState || loadPetChatState();
      savePetChatState({ ...cur, injectSessionId: sessionId, injectStaticHash: fingerprint, injectMemoryHash: memorySig });
      return reply;
    } finally {
      chatGenerating = false;
    }
  }
  return {
    id: 'pet',
    title: '桌宠',
    description: '桌宠对话、语音、碎碎念和桌面悬浮 UI；使用统一对话与发送服务。',
    settings: [
      { key: 'modules.pet.enabled', label: '启用桌宠', kind: 'switch' },
    ],
    async init(core) {
      if (core.config.modules?.pet?.enabled === false) return () => {};
      coreRef = core;
      chatState = loadPetChatState();
      chatSessionId = chatState.sessionId || '';
      try {
        const existingPetSvc = core.ctx?.get?.('petApiDshwe') ?? core.ctx?.petApiDshwe;
        delegated = Boolean(existingPetSvc && existingPetSvc.__surfcoreUnifiedVendor !== true);
      } catch { delegated = false; }
      try {
      config = readJson(dataPath(core.dataDir, 'pet', 'main-config.jsonc'), null);
      memory = readPetMemory(core);
        error = null;
      } catch (err) {
        config = null;
        memory = null;
        error = String(err?.message ?? err);
        core.log(`[pet] load failed: ${error}`);
      }
      core.pet = {
        config: () => config,
        pets: () => (Array.isArray(config?.pets) ? config.pets : []),
        memory: () => memory,
        chat,
        voiceTest: async (text = '测试桌宠语音') => {
          if (!petVoiceProvider) return { ok: false, error: '桌宠语音 provider 未注册' };
          try {
            const bytes = await petVoiceProvider.synthesize({ text: String(text ?? ''), rate: '' });
            return { ok: true, text: String(text ?? ''), bytes: bytes.length };
          } catch (err) { return { ok: false, error: String(err?.message ?? err) }; }
        },
        delegated: () => delegated,
      };
      dsh = createDshAdapter(core.ctx, { log: core.log });
      offSession = dsh.onSessionEvent(onSessionEvent);
      if (!delegated && config) {
        try {
      process.env.SURFCORE_UNIFIED_PET_DIR = dataPath(core.dataDir, 'pet');
          const vendorPet = await import('../../vendor/dshpet-dshwe/lib/index.js');
          const result = vendorPet.apply?.(core.ctx, {});
          if (typeof result === 'function') vendorDispose = result;
          try { const petSvcAfter = core.ctx?.get?.('petApiDshwe') ?? core.ctx?.petApiDshwe; if (petSvcAfter) petSvcAfter.__surfcoreUnifiedVendor = true; } catch {}
          vendorUi = true;
          core.log('[pet] vendored pet host UI activated');
        } catch (err) {
          vendorUi = false;
          core.log(`[pet] vendored pet host failed: ${String(err?.message ?? err)}`);
        }
      }
      try {
        const petSvc = core.ctx?.get?.('petApiDshwe') ?? core.ctx?.petApiDshwe;
        if (config?.voiceEnabled === false) {
          core.log('[pet-voice] voiceEnabled=false，保留桌宠内置语音');
        } else if (petSvc?.voice?.register) {
          petVoiceProvider = {
            id: 'surfcore',
            name: 'SurfCore 本地语音',
            synthesize: async ({ text }) => {
              if (!core.voice?.synthesize) throw new Error('语音模块未启用');
              const result = await core.voice.synthesize(String(text ?? ''), {});
              const bytes = fs.readFileSync(result.path);
              if (!bytes || bytes.length < 44) throw new Error('语音合成返回空音频');
              return new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
            },
          };
          unregisterPetVoice = petSvc.voice.register(petVoiceProvider);
          petVoiceRegistered = true;
          core.log('[pet-voice] 桌宠语音已切到 surfcore TTS');
        } else {
          core.log('[pet-voice] 未找到 petApiDshwe.voice，跳过');
        }
      } catch (err) {
        core.log(`[pet-voice] 注册失败：${String(err?.message ?? err)}`);
      }
      return () => {
        try { unregisterPetVoice?.(); } catch {}
        unregisterPetVoice = null;
        petVoiceRegistered = false;
        petVoiceProvider = null;
        try { vendorDispose?.(); } catch {}
        vendorDispose = null;
        offSession?.();
        offSession = null;
        for (const pending of chatWaiting.values()) clearTimeout(pending.timer);
        chatWaiting.clear();
        chatSessionId = '';
        coreRef = null;
        core.pet = null;
      };
    },
    status(core) {
      if (core.config.modules?.pet?.enabled === false) return { state: 'disabled' };
      if (error) return { state: 'error', error };
      if (!config) return { state: 'pending', detail: '尚未导入桌宠配置。' };
      const pets = Array.isArray(config.pets) ? config.pets : [];
      return {
        state: delegated ? 'pending' : 'ready',
        delegated,
        pets: pets.map((p) => ({ id: p.id, name: p.name, display: p.display ?? null })),
        voiceEnabled: config.voiceEnabled !== false,
        voiceProvider: petVoiceRegistered ? 'surfcore' : 'builtin',
        voiceRegistered: petVoiceRegistered,
        vendorUi,
        detail: delegated ? '旧桌宠插件仍在提供 UI；切换后由本插件接管。' : (vendorUi ? '已加载 vendor 桌宠 Host UI。' : '基础桌宠对话可用；旧版动画/语音桌面 UI 未加载。'),
      };
    },
  };
}
