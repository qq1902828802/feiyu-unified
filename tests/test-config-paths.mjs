// 路径解析契约：voice.runtimeDir 的三种形态（空/相对/绝对）必须统一走 voiceRuntimeDir。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { voiceRuntimeDir } from '../lib/paths.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = path.resolve(root, '.tmp-config-paths');

assert.equal(voiceRuntimeDir(dataDir, {}), path.join(dataDir, 'runtime', 'voice-local'));
assert.equal(voiceRuntimeDir(dataDir, { voice: { runtimeDir: '' } }), path.join(dataDir, 'runtime', 'voice-local'));
assert.equal(voiceRuntimeDir(dataDir, { voice: { runtimeDir: 'runtime/voice-runtime' } }), path.resolve(dataDir, 'runtime/voice-runtime'));
const abs = path.resolve(root, 'some-abs-runtime');
assert.equal(voiceRuntimeDir(dataDir, { voice: { runtimeDir: abs } }), abs);

// 消费方必须统一调用 voiceRuntimeDir，不能再各写一份 runtime/voice-local
for (const rel of ['lib/modules/voice.js', 'lib/api.js', 'scripts/real-smoke.mjs']) {
  const text = fs.readFileSync(path.join(root, rel), 'utf8');
  assert.ok(/voiceRuntimeDir/.test(text), `${rel} 应使用 voiceRuntimeDir()`);
  const code = text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  assert.ok(!/(?:dataPath|path\.join|path\.resolve)\([^)]*['"]runtime['"]\s*,\s*['"]voice-local['"]/.test(code), `${rel} 不应再自己拼 runtime/voice-local`);
}

console.log('config paths OK: voiceRuntimeDir handles empty/relative/absolute and consumers use it');
