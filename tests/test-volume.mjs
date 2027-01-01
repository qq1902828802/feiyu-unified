import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createUnifiedCore } from '../lib/core.js';
import { normalizeConfig } from '../lib/config.js';
import { createVoiceModule } from '../lib/modules/voice.js';
import { createQQSingService } from '../lib/modules/qq-sing.js';
import { parseVolumeDb, clampVolumeDb, dbToGain, gainCachePath, resolveFfmpeg, isPcm16Wav } from '../lib/audio-gain.js';

assert.equal(parseVolumeDb(0), 0);
assert.equal(parseVolumeDb('3'), 3);
assert.equal(parseVolumeDb(3.2), 3);
assert.equal(parseVolumeDb(-12), -12);
assert.equal(parseVolumeDb(12), 12);
assert.equal(parseVolumeDb(12.5), NaN);
assert.equal(parseVolumeDb(-12.5), NaN);
assert.equal(parseVolumeDb(''), NaN);
assert.equal(parseVolumeDb(null), NaN);
assert.equal(parseVolumeDb('abc'), NaN);
assert.equal(Object.is(parseVolumeDb(-0.1), 0), true);

assert.equal(clampVolumeDb(undefined), 0);
assert.equal(clampVolumeDb('bad'), 0);
assert.equal(clampVolumeDb(99), 12);
assert.equal(clampVolumeDb(-99), -12);
assert.equal(clampVolumeDb(2.3), 2.5);
assert.ok(Math.abs(dbToGain(0) - 1) < 1e-9);
assert.ok(Math.abs(dbToGain(6) - 1.995262315) < 1e-6);
assert.ok(Math.abs(dbToGain(-12) - 0.251188643) < 1e-6);

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'surfcore-unified-volume-'));
try {
  assert.equal(gainCachePath(path.join(tmp, 'abc.wav'), 3), path.join(tmp, 'abc.vol3.wav'));
  assert.equal(gainCachePath(path.join(tmp, 'abc.wav'), -0.5), path.join(tmp, 'abc.vol-0.5.wav'));
  const mkHeader = (format, bits) => {
    const h = Buffer.alloc(44);
    h.write('RIFF', 0); h.writeUInt32LE(36, 4); h.write('WAVE', 8); h.write('fmt ', 12);
    h.writeUInt32LE(16, 16); h.writeUInt16LE(format, 20); h.writeUInt16LE(1, 22);
    h.writeUInt32LE(24000, 24); h.writeUInt32LE(48000, 28); h.writeUInt16LE(2, 32);
    h.writeUInt16LE(bits, 34); h.write('data', 36); h.writeUInt32LE(0, 40);
    return h;
  };
  const pcm16File = path.join(tmp, 'pcm16.wav');
  const ext24File = path.join(tmp, 'ext24.wav');
  fs.writeFileSync(pcm16File, mkHeader(1, 16));
  fs.writeFileSync(ext24File, mkHeader(65534, 24));
  assert.equal(isPcm16Wav(pcm16File), true, 'plain PCM16 wav should be accepted');
  assert.equal(isPcm16Wav(ext24File), false, 'WAVE_FORMAT_EXTENSIBLE 24-bit wav must be rejected/regenerated');

  const fakeFfmpeg = path.join(tmp, 'fake-ffmpeg.exe');
  fs.writeFileSync(fakeFfmpeg, 'not a real executable');
  assert.equal(resolveFfmpeg({ config: { advanced: { socialV2: { voice: { ffmpegPath: fakeFfmpeg } } } } }), fakeFfmpeg);

  // TTS 合成：raw 始终不加音量；非 0 dB 失败要给出可读错误，不能静默发原始音频。
  const voiceData = path.join(tmp, 'voice-data');
  fs.mkdirSync(path.join(voiceData, 'voice'), { recursive: true });
  fs.writeFileSync(path.join(voiceData, 'voice', 'config.toml'), '[server]\nport = 8765\n[voice]\ndefault = "klee-gsv"\n');
  function tinyWav() {
    const samples = Buffer.alloc(4800 * 2);
    const h = Buffer.alloc(44);
    h.write('RIFF', 0); h.writeUInt32LE(36 + samples.length, 4); h.write('WAVE', 8); h.write('fmt ', 12);
    h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(24000, 24);
    h.writeUInt32LE(48000, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36);
    h.writeUInt32LE(samples.length, 40);
    return Buffer.concat([h, samples]);
  }
  const fakeFetch = async (url) => {
    if (String(url).endsWith('/v1/health')) return new Response(JSON.stringify({ ok: true, engines: [{ name: 'gsv', loaded: true }] }), { status: 200, headers: { 'content-type': 'application/json' } });
    if (String(url).endsWith('/docs')) return new Response('<html>gsv docs</html>', { status: 200, headers: { 'content-type': 'text/html' } });
    if (String(url).endsWith('/v1/speak/file')) return new Response(tinyWav(), { status: 200, headers: { 'content-type': 'audio/wav', 'x-duration-ms': '100' } });
    return new Response('not found', { status: 404 });
  };
  const cfg = normalizeConfig({ advanced: { socialV2: { voice: { volumeDb: 3, ffmpegPath: fakeFfmpeg } } } });
  cfg.advanced.socialV2.voice.volumeDb = 3;
  cfg.advanced.socialV2.voice.ffmpegPath = fakeFfmpeg;
  const voiceCore = createUnifiedCore({ ctx: {}, config: cfg, dataDir: voiceData, modules: [createVoiceModule({ fetchImpl: fakeFetch })] });
  await voiceCore.start();
  assert.equal(voiceCore.voice.volumeDb(), 3, 'voice.volumeDb should read configured dB');
  const raw = await voiceCore.voice.synthesize('试听不加音量', { raw: true });
  assert.ok(!raw.path.includes('.vol'), 'raw preview must not use gained cache file');
  await assert.rejects(() => voiceCore.voice.synthesize('发送要加音量'), /语音音量处理失败（\+3 dB）/);
  voiceCore.config.advanced.socialV2.voice.volumeDb = 0;
  const plain = await voiceCore.voice.synthesize('零增益直接原始');
  assert.ok(fs.existsSync(plain.path));
  await voiceCore.stop();

  // 唱歌试听 raw 模式：即使配置了 volumeDb 也返回原始试听。
  const singData = path.join(tmp, 'sing-data');
  const prevDir = path.join(singData, 'sing-previews');
  fs.mkdirSync(prevDir, { recursive: true });
  const sample = tinyWav();
  fs.writeFileSync(path.join(prevDir, 'klee.wav'), sample);
  const singCore = {
    dataDir: singData,
    log: () => {},
    config: { advanced: { socialV2: { sing: { volumeDb: 6 } } } },
    state: { kvGet: (_k, f) => f, kvSet: () => {} },
  };
  const sing = createQQSingService({ coreRef: singCore });
  const rawPreview = sing.preview('klee', { raw: true });
  assert.equal(rawPreview.ok, true);
  assert.equal(rawPreview.raw, true);
  assert.equal(rawPreview.volumeDb, 0);
  assert.equal(rawPreview.audio, sample.toString('base64'));

  console.log('volume controls OK');
} finally {
  try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); } catch {}
}
