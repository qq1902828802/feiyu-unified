import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

/** 记忆成长/情绪/B站见闻卡（从 memory.js 抽出的状态管理，注入 getters 保持原行为）。 */
export function createMemoryExtras({ getActiveDir, readJsonOptional, getCore }) {
  const GROWTH_DAY_MS = 24 * 60 * 60 * 1000;
  const getDir = () => getActiveDir();
  const core = { get config() { return getCore()?.config; } };

            function growthPath() { return getDir() ? path.join(getDir(), 'memory', 'growth.json') : ''; }
      function emptyGrowth() {
        return { version: 1, updatedAt: '', preferences: [], habits: [], relationships: {}, phase: {}, history: [] };
      }
      function readGrowth() {
        const raw = readJsonOptional(growthPath());
        if (!raw || typeof raw !== 'object') return emptyGrowth();
        return {
          version: 1,
          updatedAt: String(raw.updatedAt || ''),
          preferences: Array.isArray(raw.preferences) ? raw.preferences.filter((x) => x && x.text) : [],
          habits: Array.isArray(raw.habits) ? raw.habits.filter((x) => x && x.text) : [],
          relationships: raw.relationships && typeof raw.relationships === 'object' ? raw.relationships : {},
          phase: raw.phase && typeof raw.phase === 'object' ? raw.phase : {},
          history: Array.isArray(raw.history) ? raw.history.slice(-30) : [],
        };
      }
      function writeGrowth(g) {
        if (!getDir()) return;
        const file = growthPath();
        fs.mkdirSync(path.dirname(file), { recursive: true });
        const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
        fs.writeFileSync(tmp, `${JSON.stringify(g, null, 2)}\n`, 'utf8');
        fs.renameSync(tmp, file);
      }
      function applyGrowthOps(ops, now = Date.now(), validEvidence = null) {
        const res = { applied: 0, skipped: 0 };
        if (!getDir() || !Array.isArray(ops) || !ops.length) return res;
        const g = readGrowth();
        const at = new Date(now).toISOString();
        let count = 0;
        for (const op of ops) {
          try {
            if (!op || op.op !== 'growth' || count >= 2) { res.skipped += 1; continue; }
            const field = String(op.field || '');
            const text = String(op.text ?? '').trim().slice(0, 200);
            if (!text) { res.skipped += 1; continue; }
            const confidence = op.confidence === undefined ? 0.7 : Math.max(0, Math.min(1, Number(op.confidence) || 0));
            if (confidence < 0.65) { res.skipped += 1; continue; }
            const evidence = (Array.isArray(op.evidence) ? op.evidence : []).map(String).slice(0, 5);
            if (!evidence.length) { res.skipped += 1; continue; }
            if (validEvidence && !evidence.some((id) => validEvidence.has(id))) { res.skipped += 1; continue; }
            if (field === 'preferences' || field === 'habits') {
              const list = Array.isArray(g[field]) ? g[field] : [];
              const i = list.findIndex((x) => x.text === text);
              if (i >= 0) {
                list[i] = { ...list[i], confidence: Math.max(Number(list[i].confidence) || confidence, confidence), evidenceCount: Math.min(99, (Number(list[i].evidenceCount) || 1) + 1), evidence, updatedAt: at };
              } else {
                if (list.length >= 8) list.shift();
                list.push({ text, confidence, evidenceCount: 1, evidence, updatedAt: at });
              }
              g[field] = list;
            } else if (field === 'phase') {
              g.phase = { text, confidence, evidence, updatedAt: at };
            } else if (field === 'relationship') {
              const target = String(op.target || 'owner').slice(0, 60) || 'owner';
              const rels = { ...(g.relationships || {}), [target]: { text, confidence, evidence, updatedAt: at } };
              const keys = Object.keys(rels);
              if (keys.length > 20) { for (const k of keys.slice(0, keys.length - 20)) delete rels[k]; }
              g.relationships = rels;
            } else { res.skipped += 1; continue; }
            g.history = [...(g.history || []), { at, field, text }].slice(-30);
            count += 1;
            res.applied += 1;
          } catch {
            res.skipped += 1;
          }
        }
        if (res.applied > 0) {
          g.updatedAt = at;
          writeGrowth(g);
        }
        return res;
      }
      function growthData() {
        return { ok: true, enabled: core.config.advanced?.memoryCard?.growth?.enabled !== false, growth: readGrowth() };
      }
      function growthReset() {
        if (!getDir()) return { ok: false, error: '当前没有激活角色' };
        const g = emptyGrowth();
        g.updatedAt = new Date().toISOString();
        writeGrowth(g);
        return { ok: true, growth: g };
      }
      function getGrowthPrompt(maxChars = 400) {
        if (!getDir() || core.config.advanced?.memoryCard?.growth?.enabled === false) return '';
        const g = readGrowth();
        const parts = [];
        const prefs = g.preferences.slice(-4).map((x) => String(x.text || '').trim()).filter(Boolean);
        if (prefs.length) parts.push(`偏好：${prefs.join('；')}`);
        const habits = g.habits.slice(-4).map((x) => String(x.text || '').trim()).filter(Boolean);
        if (habits.length) parts.push(`习惯：${habits.join('；')}`);
        if (g.phase?.text) parts.push(`最近阶段：${String(g.phase.text).trim()}`);
        const rels = Object.entries(g.relationships || {}).filter(([, v]) => v?.text).slice(0, 4);
        if (rels.length) parts.push(`关系：${rels.map(([k, v]) => `${k}：${String(v.text).trim()}`).join('；')}`);
        return parts.join('\n').slice(0, Math.max(0, Number(maxChars) || 400));
      }

      // 短期情绪：独立存储，几小时衰减，只影响语气，不写入长期人格/成长。
      const MOOD_LABELS = { happy: '开心', calm: '平静', tired: '累', wronged: '委屈', excited: '兴奋', quiet: '想安静' };
      function moodPath() { return getDir() ? path.join(getDir(), 'memory', 'mood.json') : ''; }
      function moodConfig() {
        const m = core.config.advanced?.memoryCard?.mood || {};
        return { enabled: m.enabled !== false, decayHours: Math.max(1, Math.min(24, Number(m.decayHours) || 4)) };
      }
      function emptyMood() { return { mood: 'calm', intensity: 0, reason: '', updatedAt: '', expiresAt: 0 }; }
      function readMoodRaw() {
        const raw = readJsonOptional(moodPath());
        if (!raw || typeof raw !== 'object') return emptyMood();
        return {
          mood: MOOD_LABELS[raw.mood] ? raw.mood : 'calm',
          intensity: Math.max(0, Math.min(1, Number(raw.intensity) || 0)),
          reason: String(raw.reason || '').slice(0, 120),
          updatedAt: String(raw.updatedAt || ''),
          expiresAt: Number(raw.expiresAt) || 0,
        };
      }
      function writeMood(m) {
        if (!getDir()) return;
        const file = moodPath();
        fs.mkdirSync(path.dirname(file), { recursive: true });
        const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
        fs.writeFileSync(tmp, `${JSON.stringify(m, null, 2)}\n`, 'utf8');
        fs.renameSync(tmp, file);
      }
      function currentMood(now = Date.now()) {
        const m = readMoodRaw();
        if (!m.expiresAt || m.expiresAt <= now || m.intensity <= 0) return emptyMood();
        const left = Math.max(0, (m.expiresAt - now) / Math.max(1, m.expiresAt - (Date.parse(m.updatedAt) || now)));
        return { ...m, intensity: Math.round(m.intensity * Math.max(0, Math.min(1, left)) * 100) / 100 };
      }
      function setMood({ mood = 'calm', intensity = 0.5, reason = '' } = {}, now = Date.now()) {
        const cfg = moodConfig();
        if (!cfg.enabled) return { ok: false, error: '短期情绪未启用' };
        const key = MOOD_LABELS[mood] ? mood : 'calm';
        const m = {
          mood: key,
          intensity: Math.max(0, Math.min(1, Number(intensity) || 0)),
          reason: String(reason || '').slice(0, 120),
          updatedAt: new Date(now).toISOString(),
          expiresAt: now + cfg.decayHours * 60 * 60 * 1000,
        };
        writeMood(m);
        return { ok: true, mood: m };
      }
      function moodData() {
        const cfg = moodConfig();
        return { ok: true, enabled: cfg.enabled, decayHours: cfg.decayHours, mood: currentMood(), labels: MOOD_LABELS };
      }
      function moodReset() {
        if (!getDir()) return { ok: false, error: '当前没有激活角色' };
        writeMood(emptyMood());
        return { ok: true, mood: emptyMood() };
      }
      function getMoodPrompt(maxChars = 100) {
        if (!getDir() || !moodConfig().enabled) return '';
        const m = currentMood();
        if (!m.mood || m.mood === 'calm' || m.intensity < 0.1) return '';
        const label = MOOD_LABELS[m.mood] || m.mood;
        const reason = m.reason ? `（${m.reason}）` : '';
        return `当前心情：${label}${reason}`.slice(0, Math.max(0, Number(maxChars) || 100));
      }
      function observeMood({ text = '', fromOwner = false } = {}) {
        if (!fromOwner || !getDir() || !moodConfig().enabled) return;
        const t = String(text || '').trim();
        if (!t) return;
        let mood = '';
        let reason = '';
        let intensity = 0.5;
        if (/(闭嘴|滚开|滚|讨厌你|烦死|失望|生气|不准|别说了|笨死|蠢死|垃圾)/.test(t)) {
          mood = 'wronged'; reason = '被主人说了重话'; intensity = 0.6;
        } else if (/(真棒|好棒|厉害|聪明|可爱|喜欢你|谢谢|辛苦|乖|抱抱|摸摸|爱你|晚安)/.test(t)) {
          mood = 'happy'; reason = '被主人夸/关心'; intensity = 0.5;
        } else if (/(好困|累了|想睡|去睡|休息)/.test(t)) {
          mood = 'tired'; reason = '有点累'; intensity = 0.4;
        }
        if (mood) setMood({ mood, intensity, reason });
      }

      // B站见闻/成长卡：独立存储，不塞主记忆卡；供周反思与 QQ 检索引用。
      const BILI_GROWTH_THEMES = ['审美', '情感', '生活', '价值观', '表达'];
      function biliGrowthPath() { return getDir() ? path.join(getDir(), 'memory', 'bili-growth.json') : ''; }
      function readBiliGrowth() {
        const raw = readJsonOptional(biliGrowthPath());
        return { version: 1, items: Array.isArray(raw?.items) ? raw.items.filter((x) => x && x.text) : [] };
      }
      function writeBiliGrowth(data) {
        if (!getDir()) return;
        const file = biliGrowthPath();
        fs.mkdirSync(path.dirname(file), { recursive: true });
        const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
        fs.writeFileSync(tmp, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
        fs.renameSync(tmp, file);
      }
      function addBiliGrowth({ text = '', theme = '生活', bvid = '', title = '', up = '', confidence = 0.7 } = {}, now = Date.now()) {
        if (!getDir()) return { ok: false, error: '当前没有激活角色' };
        const body = String(text || '').trim().slice(0, 300);
        if (body.length < 4) return { ok: false, error: '见闻卡内容太短' };
        const th = BILI_GROWTH_THEMES.includes(String(theme)) ? String(theme) : '生活';
        const bv = String(bvid || '').trim().slice(0, 32);
        const data = readBiliGrowth();
        const existing = data.items.find((x) => x.text === body && (!bv || x.bvid === bv));
        if (existing) {
          existing.updatedAt = new Date(now).toISOString();
          existing.confidence = Math.max(Number(existing.confidence) || 0, Math.max(0, Math.min(1, Number(confidence) || 0.7)));
          writeBiliGrowth(data);
          return { ok: true, item: existing, deduped: true };
        }
        const item = {
          id: `bg-${now.toString(36)}-${crypto.randomBytes(2).toString('hex')}`,
          theme: th, text: body,
          bvid: bv, title: String(title || '').trim().slice(0, 100), up: String(up || '').trim().slice(0, 60),
          confidence: Math.max(0, Math.min(1, Number(confidence) || 0.7)),
          createdAt: new Date(now).toISOString(), updatedAt: new Date(now).toISOString(),
        };
        data.items.push(item);
        if (data.items.length > 100) data.items = data.items.slice(-100);
        writeBiliGrowth(data);
        return { ok: true, item };
      }
      function getBiliGrowthContext(limit = 10, maxChars = 1500) {
        if (!getDir()) return '';
        const data = readBiliGrowth();
        const items = data.items.slice(-Math.max(1, Number(limit) || 10)).reverse();
        return items.map((x) => `- [${x.theme}] ${x.text}${x.title || x.up || x.bvid ? `（来源：${[x.title, x.up, x.bvid].filter(Boolean).join(' / ')}）` : ''}`).join('\n').slice(0, Math.max(0, Number(maxChars) || 1500));
      }
      function biliGrowthData() {
        const data = readBiliGrowth();
        return { ok: true, items: data.items.slice(-50).reverse() };
      }
      function biliGrowthReset() {
        if (!getDir()) return { ok: false, error: '当前没有激活角色' };
        writeBiliGrowth({ version: 1, items: [] });
        return { ok: true, items: [] };
      }
  return {
    applyGrowthOps, growthData, growthReset, getGrowthPrompt,
    moodConfig, readMoodRaw, currentMood, setMood, moodData, moodReset, getMoodPrompt, observeMood,
    addBiliGrowth, getBiliGrowthContext, biliGrowthData, biliGrowthReset,
    readBiliGrowth,
  };
}
