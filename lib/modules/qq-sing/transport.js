// QQ 唱歌：成品运输转换（调用 make_transport_parts.py）。
import path from 'node:path';
import { spawn } from 'node:child_process';
import { transportFailed, transportTimeout } from './errors.js';
import { parseTransportStdout, fileNameFor } from './parse.js';

export const TRANSPORT_TIMEOUT_MS = 10 * 60 * 1000;
const VOICE_LUFS = -13;
// SILK 转码会把真峰值抬高（实测前级 -3.5 dBTP 解码后 0.0）；语音前级留 -4 dBTP 余量。
const VOICE_TRUE_PEAK = -4;
const FILE_LUFS = -14;
const FILE_TRUE_PEAK = -1;

export function createTransportParts({ cfgOf, ffmpegPath, snowlumaHome }) {
  return function transportParts(jobId, cover) {
    return new Promise((resolve, reject) => {
      const c = cfgOf();
      const pipelineDir = path.dirname(c.script);
      const script = path.join(pipelineDir, 'tools', 'make_transport_parts.py');
      const outdir = path.join(path.dirname(cover), 'transport_surfcore');
      const args = [
        script, cover, outdir,
        '--delivery', c.sendAs,
        '--voice-lufs', String(VOICE_LUFS),
        '--voice-tp', String(VOICE_TRUE_PEAK),
        '--voice-boost-db', String(c.volumeDb),
        '--file-lufs', String(FILE_LUFS),
        '--file-tp', String(FILE_TRUE_PEAK),
        '--ffmpeg', ffmpegPath(),
        '--node', process.execPath,
      ];
      try {
        const home = String(snowlumaHome?.() ?? '').trim();
        if (home) args.push('--snowluma-home', home);
      } catch {}
      const ch = spawn(c.python, args, {
        cwd: pipelineDir, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
        env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONPATH: pipelineDir },
      });
      let out = '';
      let err = '';
      let timedOut = false;
      ch.stdout?.on('data', (d) => { out += d.toString('utf8'); });
      ch.stderr?.on('data', (d) => { err += d.toString('utf8'); });
      const timer = setTimeout(() => {
        timedOut = true;
        try { ch.kill(); } catch {}
        reject(new Error(transportTimeout(TRANSPORT_TIMEOUT_MS)));
      }, TRANSPORT_TIMEOUT_MS);
      timer.unref?.();
      ch.on('error', (error) => { clearTimeout(timer); reject(error); });
      ch.on('exit', (code) => {
        clearTimeout(timer);
        if (timedOut) return;
        if (code === 0) {
          const parsed = parseTransportStdout(out);
          if (parsed) { resolve(parsed); return; }
        }
        reject(new Error(transportFailed(code, err.slice(-300))));
      });
    });
  };
}

export { fileNameFor };
