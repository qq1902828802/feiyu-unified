// QQ 唱歌：唱歌音色（RVC 模型）列表 / 切换 / 试听。
import fs from 'node:fs';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { voiceUnknown, voiceNotReady, previewMissing, previewVolumeFailed } from './errors.js';

export const SING_VOICES = [
  { id: 'hualing', label: '可莉+德丽莎（同CV·合训）', desc: '586 片 · 24 分钟 · 可莉+德丽莎同 CV 合训（v2 / 48k）', model: 'hualing.pth', index: 'hualing/added_IVF2275_Flat_nprobe_1_hualing_v2.index' },
  { id: 'delisa', label: '德丽莎', desc: '237 片 · 13 分钟 · 德丽莎单独训练（v2 / 48k）', model: 'delisa.pth', index: 'delisa/added_IVF994_Flat_nprobe_1_delisa_v2.index' },
  { id: 'klee', label: '可莉', desc: '349 片 · 16.9 分钟 · 可莉语音包 + 可莉剧情合并（v2 / 48k）', model: 'klee.pth', index: 'klee/added_IVF1280_Flat_nprobe_1_klee_v2.index' },
  { id: 'klee_full', label: '可莉（全音域）', desc: '可莉原素材×2 + 保共振峰升调 +2/+3/+4 + 德丽莎高音补充 · 86 分钟 · v2 / 48k', model: 'klee_full.pth', index: 'klee_full/added_IVF6549_Flat_nprobe_1_klee_full_v2.index' },
  { id: 'hualing_sing', label: '花铃（唱歌）', desc: '花铃唱歌素材 30 分钟 · v2 / 48k · 120 epoch', model: 'hualing_sing.pth', index: 'hualing_sing/added_IVF1796_Flat_nprobe_1_hualing_sing_v2.index' },
];

export function createVoices({ core, cfgOf, log, ffmpegPath }) {
  function voiceCtx() {
    const c = cfgOf();
    const pipelineDir = path.dirname(c.script);
    const repoDir = path.resolve(pipelineDir, '..');
    const cfgFile = path.join(pipelineDir, 'config.local.json');
    let local = {};
    try { local = JSON.parse(fs.readFileSync(cfgFile, 'utf8')); } catch {}
    const rvcHome = String(local.rvcHome || 'D:/RVC');
    return { c, pipelineDir, repoDir, cfgFile, local, rvcHome };
  }

  function voices() {
    const { local, rvcHome } = voiceCtx();
    const list = SING_VOICES.map((v) => ({
      id: v.id, label: v.label, desc: v.desc,
      available: fs.existsSync(path.join(rvcHome, 'assets', 'weights', v.model)) && fs.existsSync(path.join(rvcHome, 'logs', v.index)),
    }));
    return { ok: true, voices: list, current: String(local.voiceId || ''), default: String(local.voiceId || ''), volumeDb: cfgOf().volumeDb };
  }

  async function setVoice(id) {
    const v = SING_VOICES.find((x) => x.id === id);
    if (!v) throw new Error(voiceUnknown(id));
    const { c, repoDir, cfgFile, local, rvcHome } = voiceCtx();
    const modelPath = path.join(rvcHome, 'assets', 'weights', v.model);
    const indexPath = path.join(rvcHome, 'logs', v.index);
    if (!fs.existsSync(modelPath) || !fs.existsSync(indexPath)) throw new Error(voiceNotReady(v.label));
    local.voiceId = v.id;
    local.voiceLabel = v.label;
    local.rvcModel = v.model;
    local.rvcIndex = v.index;
    fs.writeFileSync(cfgFile, JSON.stringify(local, null, 2) + '\n', 'utf8');
    // models.lock.json 跟着换（hash-models --force）；不等它也能用，但等它完再返回更稳。
    await new Promise((resolve) => {
      try {
        const ch = spawn(c.python, [path.join(repoDir, 'scripts', 'hash-models.py'), '--force'], {
          cwd: repoDir, windowsHide: true, stdio: 'ignore',
          env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
        });
        ch.on('exit', () => resolve());
        ch.on('error', () => resolve());
      } catch { resolve(); }
    });
    log(`[qq-sing] 唱歌音色 → ${v.id}（${v.model}）`);
    return voices();
  }

  function previewDir() { return path.join(String(core()?.dataDir || ''), 'sing-previews'); }

  function preview(id, opts = {}) {
    const v = SING_VOICES.find((x) => x.id === id);
    if (!v) throw new Error(voiceUnknown(id));
    const p = path.join(previewDir(), `${id}.wav`);
    if (!fs.existsSync(p)) throw new Error(previewMissing(v.label));
    const db = cfgOf().volumeDb;
    const raw = opts.raw === true;
    let out = p;
    if (!raw && db !== 0) {
      out = path.join(previewDir(), `${id}.vol${db}.wav`);
      if (!fs.existsSync(out)) {
        try {
          execFileSync(ffmpegPath(), ['-y', '-hide_banner', '-loglevel', 'error', '-i', p,
            '-af', `volume=${db}dB,alimiter=limit=0.891:attack=5:release=50:level=disabled`,
            '-c:a', 'pcm_s24le', out], { windowsHide: true, timeout: 120000 });
        } catch (error) {
          try { if (fs.existsSync(out)) fs.unlinkSync(out); } catch {}
          throw new Error(previewVolumeFailed(String(error?.message ?? error)));
        }
      }
    }
    const buf = fs.readFileSync(out);
    return { ok: true, voice: id, voiceLabel: v.label, bytes: buf.length, volumeDb: raw ? 0 : db, raw, audio: buf.toString('base64') };
  }

  return { voiceCtx, voices, setVoice, preview, previewDir };
}
