import fs from 'node:fs';
import path from 'node:path';
import { configPath, secretsPath } from './paths.js';
import { MODEL_SYNC_DEFAULTS, normalizeModelSync } from './model-sync.js';
import { normalizeReplyModeSettings } from './advanced/reply-modes/index.js';

export const DEFAULT_CONFIG = Object.freeze({
  version: 1,
  qq: {
    enabled: true,
    wsUrl: 'ws://127.0.0.1:3001',
    httpUrl: 'http://127.0.0.1:3000',
    allowGroups: [],
    allowPrivate: [],
    allowAllWhenEmpty: false,
    mode: 'reserved2',
    agentPreset: 'surfcore-qq',
    ownerQQ: '',
    workspaceTitle: 'QQ 聊天',
    workspacePath: '',
    autoReplyFallback: true,
    snowlumaHome: '',
    snowlumaLauncher: '',
    autoStartSnowLuma: true,
  },
  budget: {
    enabled: true,
    totalCny: 8,
    qqCny: null,
    biliCny: null,
    otherCny: null,
    totalTokens: null,
    qqTokens: null,
    biliTokens: null,
    otherTokens: null,
  },
  bili: { scheduler: { enabled: false } },
  voice: { autoStart: false, ttsUrl: '', defaultVoice: '', runtimeDir: '', asr: { enabled: true, engine: 'auto', url: 'http://127.0.0.1:8768/asr' } },
  diary: { autoGenerate: false, time: '23:30', pushToQQ: false },
  knowledge: { feedbackContact: '', feedbackNickname: '' },
  memory: { mode: 'narrative' },
  persona: { mode: 'full' },
  role: { maxInjectChars: 8000 },
  modelSync: { ...MODEL_SYNC_DEFAULTS },
  modules: {
    qq: { enabled: true },
    memory: { enabled: true },
    diary: { enabled: true },
    knowledge: { enabled: true },
    pet: { enabled: true },
    voice: { enabled: true },
    bili: { enabled: true },
    painter: { enabled: true },
  },
  advanced: {},
  ui: {},
});

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function deepMerge(base, extra) {
  if (!isObject(extra)) return structuredClone(base);
  const out = isObject(base) ? { ...base } : {};
  for (const [key, value] of Object.entries(extra)) {
    if (isObject(value) && isObject(out[key])) out[key] = deepMerge(out[key], value);
    else out[key] = Array.isArray(value) ? [...value] : value;
  }
  return out;
}

function asStringList(value) {
  if (Array.isArray(value)) return [...new Set(value.map((x) => String(x).trim()).filter(Boolean))];
  if (typeof value === 'string') return [...new Set(value.split(/[\s,，]+/).map((x) => x.trim()).filter(Boolean))];
  return [];
}

export function normalizeConfig(input = {}) {
  const cfg = deepMerge(DEFAULT_CONFIG, isObject(input) ? input : {});
  delete cfg.qq.sendDelayMs; // 旧版“发送间隔”字段，代码已不再使用
  cfg.qq.allowGroups = asStringList(cfg.qq.allowGroups);
  cfg.qq.allowPrivate = asStringList(cfg.qq.allowPrivate);
  cfg.qq.allowAllWhenEmpty = cfg.qq.allowAllWhenEmpty === true;
  cfg.qq.enabled = cfg.qq.enabled !== false;
  cfg.qq.autoReplyFallback = cfg.qq.autoReplyFallback !== false;
  cfg.qq.mode = 'reserved2';
  cfg.qq.ownerQQ = String(cfg.qq.ownerQQ ?? '').trim();
  cfg.qq.snowlumaHome = String(cfg.qq.snowlumaHome ?? '').trim();
  cfg.qq.snowlumaLauncher = String(cfg.qq.snowlumaLauncher ?? '').trim();
  cfg.qq.autoStartSnowLuma = cfg.qq.autoStartSnowLuma !== false;
  cfg.budget.totalCny = cfg.budget.totalCny === null || cfg.budget.totalCny === '' ? null : Math.max(0, Number(cfg.budget.totalCny) || 0);
  cfg.budget.enabled = cfg.budget.enabled !== false;
  for (const key of ['qqCny', 'biliCny', 'otherCny']) {
    cfg.budget[key] = cfg.budget[key] === null || cfg.budget[key] === '' ? null : Math.max(0, Number(cfg.budget[key]) || 0);
  }
  for (const key of ['totalTokens', 'qqTokens', 'biliTokens', 'otherTokens']) {
    cfg.budget[key] = cfg.budget[key] === null || cfg.budget[key] === '' ? null : Math.max(0, Number(cfg.budget[key]) || 0);
  }
  for (const key of Object.keys(DEFAULT_CONFIG.modules)) {
    cfg.modules[key] = { enabled: cfg.modules[key]?.enabled !== false };
  }
  cfg.diary.autoGenerate = cfg.diary.autoGenerate === true;
  cfg.diary.pushToQQ = cfg.diary.pushToQQ === true;
  cfg.diary.time = /^([01]\d|2[0-3]):[0-5]\d$/.test(String(cfg.diary.time || '')) ? String(cfg.diary.time) : '23:30';
  cfg.knowledge.feedbackContact = String(cfg.knowledge.feedbackContact ?? '').trim();
  cfg.knowledge.feedbackNickname = String(cfg.knowledge.feedbackNickname ?? '').trim();
  cfg.persona = { mode: cfg.persona?.mode === 'split' ? 'split' : 'full' };
  cfg.role = { maxInjectChars: Math.min(20000, Math.max(1000, Number(cfg.role?.maxInjectChars) || 8000)) };
  cfg.modelSync = normalizeModelSync(cfg.modelSync);
  cfg.voice.runtimeDir = String(cfg.voice.runtimeDir ?? '').trim();
  cfg.voice.asr = {
    enabled: cfg.voice.asr?.enabled !== false,
    engine: ['auto', 'qq', 'local'].includes(String(cfg.voice.asr?.engine)) ? String(cfg.voice.asr.engine) : 'auto',
    url: String(cfg.voice.asr?.url || 'http://127.0.0.1:8768/asr'),
    device: ['auto', 'cuda', 'cpu'].includes(String(cfg.voice.asr?.device)) ? String(cfg.voice.asr.device) : 'auto',
  };
  // 2026-12-30 设置整理：旧主动/目的字段迁移到无聊机制，其余旧字段丢弃。
  const adv = isObject(cfg.advanced) ? cfg.advanced : (cfg.advanced = {});
  // 2027-01-01：空转值统一成 0（0 = 关闭）；运行时只判断是否 > 0 / 是否有值，不再比较特殊空转值。
  if (isObject(adv.socialV2) && isObject(adv.socialV2.send)) {
    for (const k of ['maxMessageChars', 'maxSendPerMinute', 'maxSendPerHour']) {
      if (adv.socialV2.send[k] !== undefined) adv.socialV2.send[k] = Math.max(0, Math.floor(Number(adv.socialV2.send[k]) || 0));
    }
  }
  if (isObject(adv.socialV2) && isObject(adv.socialV2.tokenGuard) && adv.socialV2.tokenGuard.maxOutboundPerTurn !== undefined) {
    adv.socialV2.tokenGuard.maxOutboundPerTurn = Math.max(0, Math.floor(Number(adv.socialV2.tokenGuard.maxOutboundPerTurn) || 0));
  }
  const boredom = isObject(adv.boredom) ? adv.boredom : (adv.boredom = {});
  if (boredom.enabled === undefined) boredom.enabled = true;
  const proactive = isObject(adv.socialV2?.proactive) ? adv.socialV2.proactive : null;
  if (isObject(adv.socialV2?.tokenGuard)) delete adv.socialV2.tokenGuard.replyCheckFree;
  if (proactive) {
    if (boredom.idleThresholdMs === undefined && proactive.idleThresholdMs !== undefined) boredom.idleThresholdMs = proactive.idleThresholdMs;
    if (boredom.probability === undefined && proactive.probability !== undefined) boredom.probability = proactive.probability;
    delete proactive.checkIntervalMinMs;
    delete proactive.checkIntervalMaxMs;
    delete proactive.idleThresholdMs;
    delete proactive.probability;
  }
  const purpose = isObject(adv.purpose) ? adv.purpose : null;
  if (purpose) {
    if (boredom.quietStart === undefined && purpose.quietStart !== undefined) boredom.quietStart = purpose.quietStart;
    if (boredom.quietEnd === undefined && purpose.quietEnd !== undefined) boredom.quietEnd = purpose.quietEnd;
    for (const key of [
      'dailyMax', 'gapMinMs', 'gapMaxMs', 'initialDelayMinMs', 'ownerUin',
      'materialWindowHours', 'biliWindowDays', 'maxMaterials', 'minMaterials',
      'maxCandidates', 'maxAttempts', 'promptMaxChars', 'carrier',
      'idleThresholdMs', 'retryMs', 'quietStart', 'quietEnd', 'petModality',
    ]) delete purpose[key];
  }
  // 2027-01-02 双回复模式：free.* / conservative.* 两套独立设置 + 按群模式。
  // 首次运行从旧 wake/tokenGuard/closure/fishGuard 等字段迁移一份；之后只读新字段。
  normalizeReplyModeSettings(adv);
  return cfg;
}

function readJson(file, fallback = null) {
  try {
    let text = fs.readFileSync(file, 'utf8');
    if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
    return JSON.parse(text);
  } catch {
    return fallback;
  }
}

export function loadConfig(dataDir) {
  const file = readJson(configPath(dataDir), {});
  const secrets = readJson(secretsPath(dataDir), {});
  const cfg = normalizeConfig(file);
  cfg.qq.accessToken = String(secrets?.qq?.accessToken ?? cfg.qq.accessToken ?? '');
  cfg.bili = {
    ...(isObject(cfg.bili) ? cfg.bili : {}),
    cookie: String(secrets?.bili?.cookie ?? ''),
  };
  return cfg;
}

function atomicWrite(file, text, mode) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, text, { encoding: 'utf8', mode });
  fs.renameSync(tmp, file);
}

export function saveConfig(dataDir, cfgInput) {
  const cfg = normalizeConfig(cfgInput);
  const secrets = {
    qq: { accessToken: String(cfg.qq?.accessToken ?? '') },
    bili: { cookie: String(cfg.bili?.cookie ?? '') },
  };
  const publicCopy = structuredClone(cfg);
  delete publicCopy.qq.accessToken;
  if (publicCopy.bili) delete publicCopy.bili.cookie;
  atomicWrite(configPath(dataDir), `${JSON.stringify(publicCopy, null, 2)}\n`, 0o600);
  atomicWrite(secretsPath(dataDir), `${JSON.stringify(secrets, null, 2)}\n`, 0o600);
  return cfg;
}

export function publicConfig(cfg) {
  const out = structuredClone(cfg);
  out.qq.accessToken = out.qq.accessToken ? '********' : '';
  out.qq.accessTokenSet = Boolean(cfg.qq.accessToken);
  if (out.bili) out.bili.cookie = out.bili.cookie ? '********' : '';
  return out;
}
