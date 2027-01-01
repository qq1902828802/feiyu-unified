// QQ 唱歌：服务编排 + 独立插件模块定义。
// 业务纯函数在 parse/status/quota/gpu；IO 在 store/transport/voices；流程在 submit/tick/cleanup。
import fs from 'node:fs';
import path from 'node:path';
import { normalizeSingConfig } from './config.js';
import { createStore } from './store.js';
import { createSubmitter } from './submit.js';
import { createTransportParts, fileNameFor } from './transport.js';
import { createTickFlow } from './tick.js';
import { createCleanup, pruneArtifactCache } from './cleanup.js';
import { createVoices, SING_VOICES } from './voices.js';
import { buildStatusView, publicCoverStatus } from './status.js';
import { isSafeJobId } from './parse.js';
import { ERR, jobNotFound } from './errors.js';
import { SING_SETTING_FIELDS } from './settings.js';
import { gpuFreeMib, unloadOllamaEmbedding } from './gpu.js';
import { createBackgroundScheduler } from '../../background-scheduler.js';

const TICK_MS = 15000;

export function createQQSingService(ctx) {
  let background = null;

  const core = () => ctx.coreRef;
  const log = (msg) => { try { core()?.log?.(msg); } catch {} };
  const cfgOf = () => normalizeSingConfig(core()?.config?.advanced?.socialV2?.sing ?? {});
  const store = createStore({ core });

  // 唱歌音量（dB）：在 QQ 语音注入阶段叠加上去；试听时也用同一配置。
  // 优先用 advanced.socialV2.voice.ffmpegPath，没有就用 RVC 目录下的 ffmpeg.exe。
  let voiceApi = null;
  function ffmpegPath() {
    try {
      const fromCfg = String(core()?.config?.advanced?.socialV2?.voice?.ffmpegPath ?? '').trim();
      if (fromCfg && fs.existsSync(fromCfg)) return fromCfg;
    } catch {}
    try {
      const guess = path.join(voiceApi.voiceCtx().rvcHome, 'ffmpeg.exe');
      if (fs.existsSync(guess)) return guess;
    } catch {}
    return 'ffmpeg';
  }

  voiceApi = createVoices({ core, cfgOf, log, ffmpegPath });
  const { cleanupOnce, maybeCleanup } = createCleanup({ cfgOf, store, log });
  const unloadEmbedding = async () => {
    const vm = core()?.config?.advanced?.vectorMemory ?? {};
    if (vm.enabled === false) return false;
    if (String(vm.provider || 'local') !== 'local') return false;
    return unloadOllamaEmbedding({ serviceUrl: vm.serviceUrl || 'http://127.0.0.1:11434', model: vm.model || 'bge-m3' });
  };
  const { submit } = createSubmitter({ cfgOf, store, log, gpuFreeMib, unloadEmbedding });
  const transportParts = createTransportParts({ cfgOf, ffmpegPath, snowlumaHome: () => core()?.config?.qq?.snowlumaHome ?? '' });
  const tick = createTickFlow({ ctx, cfgOf, log, store, transportParts, maybeCleanup, fileNameFor });

  function status({ jobId, target }) {
    const c = cfgOf();
    if (!isSafeJobId(jobId)) throw new Error(ERR.jobIdInvalid);
    const job = store.readJob(c.jobsDir, jobId);
    if (!job) throw new Error(jobNotFound(jobId));
    if (String(job?.target ?? '') !== target) throw new Error(ERR.jobOtherSession);
    const rec = store.loadTrack()[jobId];
    const all = job.status === 'queued' ? store.recentJobs(c.jobsDir) : null;
    return buildStatusView(job, rec, all);
  }

  function start() {
    if (background) return;
    background = createBackgroundScheduler({
      core: { get config() { return core()?.config || {}; } },
      log,
      owner: 'qq-sing',
    });
    // tick 除了查状态，还会做整首歌的 transport 转换/发送，不能按 60 秒算；
    // 唱歌本身在外部 pipeline 跑，这里只给 tick 留足够宽的兜底超时。
    background.every('qq-sing:tick', TICK_MS, () => tick(), { gate: false, timeoutMs: 15 * 60 * 1000 });
    void tick();
  }
  function stop() { if (background) background.stop(); background = null; }

  return {
    start, stop, submit, status, tick,
    backgroundStatus: () => background?.status?.() ?? [],
    cleanup: cleanupOnce,
    cfgOf,
    recentJobs: store.recentJobs,
    voices: voiceApi.voices,
    setVoice: voiceApi.setVoice,
    preview: voiceApi.preview,
    previewDir: voiceApi.previewDir,
  };
}

/** 独立注册的 qq-sing 模块；init 时把服务挂到 core.qq.sing（兼容旧调用）和 core.qqSing。 */
export function createQQSingModule() {
  return {
    id: 'qq-sing',
    title: 'QQ 唱歌',
    description: 'QQ 点歌：qq-ai-sing 高质量 RVC 翻唱流水线的提交、进度、语音/文件投递与清理。',
    settings: SING_SETTING_FIELDS.map((f) => ({ key: f.path, label: f.label, kind: f.type })),
    async init(core) {
      // QQ 模块被禁用/未注册时（例如 host 测试只启用了部分模块），不报错、不启动。
      if (!core.qq) return;
      const ctx = {
        get coreRef() { return core; },
        enqueueOutbox: (key, text, opts) => core.qq.sendText(key, text, opts),
        flushOutbox: (...args) => core.qq.flushOutbox(...args),
      };
      const svc = createQQSingService(ctx);
      core.qq.sing = svc;
      core.qqSing = svc;
      svc.start();
      return () => { try { svc.stop(); } catch {} };
    },
    status(core) {
      const svc = core.qq?.sing ?? core.qqSing;
      return {
        state: svc ? 'ready' : 'pending',
        backgroundTasks: svc?.backgroundStatus?.() ?? [],
      };
    },
  };
}

export { SING_VOICES, SING_SETTING_FIELDS, publicCoverStatus, pruneArtifactCache, isSafeJobId };
