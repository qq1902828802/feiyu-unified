import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  biliConfigPath, characterBiliMemoryPath, characterMemoryCardPath,
  characterBiliGrowthPath, characterGrowthPath, characterMoodPath,
  resolveBiliMemoryPath,
} from '../lib/paths.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'scu-paths-'));
try {
  assert.equal(characterBiliMemoryPath(tmp, 'char-a'), path.join(tmp, 'characters', 'char-a', 'bili', 'bili-memory.json'));
  assert.equal(characterMemoryCardPath(tmp, 'char-a'), path.join(tmp, 'characters', 'char-a', 'memory', 'memory-card.json'));
  assert.equal(characterBiliGrowthPath(tmp, 'char-a'), path.join(tmp, 'characters', 'char-a', 'memory', 'bili-growth.json'));
  assert.equal(characterGrowthPath(tmp, 'char-a'), path.join(tmp, 'characters', 'char-a', 'memory', 'growth.json'));
  assert.equal(characterMoodPath(tmp, 'char-a'), path.join(tmp, 'characters', 'char-a', 'memory', 'mood.json'));
  assert.equal(biliConfigPath(tmp), path.join(tmp, 'bili.config.json'));

  const legacy = path.join(tmp, 'bili-memory.json');
  assert.equal(resolveBiliMemoryPath(tmp, 'char-a'), legacy, 'missing character memory falls back to legacy root');
  fs.mkdirSync(path.dirname(characterBiliMemoryPath(tmp, 'char-a')), { recursive: true });
  fs.writeFileSync(characterBiliMemoryPath(tmp, 'char-a'), '{}');
  assert.equal(resolveBiliMemoryPath(tmp, 'char-a'), characterBiliMemoryPath(tmp, 'char-a'), 'character memory wins when present');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
console.log('paths test OK');
