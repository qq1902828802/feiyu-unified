import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { listSnowLumaCandidates, getSnowLumaCandidates } from '../lib/snowluma-onebot.js';
import { readSnowLumaWebui, getSnowLumaWebuiUrl, ensureSnowLumaStarted } from '../lib/adapters/snowluma.js';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'scu-snowluma-test-'));
try {
  fs.mkdirSync(path.join(root, 'config'), { recursive: true });
  fs.writeFileSync(path.join(root, 'config', 'runtime.json'), JSON.stringify({ webuiPort: 5123, webuiHost: '127.0.0.1' }));
  fs.writeFileSync(path.join(root, 'config', 'onebot_12345678.json'), JSON.stringify({
    networks: {
      wsServers: [{ host: '127.0.0.1', port: 3101, path: '/', accessToken: 'secret-token' }],
      httpServers: [{ host: '0.0.0.0', port: 3100, path: '/', accessToken: 'secret-token' }],
    },
  }));
  const qq = { snowlumaHome: root, wsUrl: 'ws://127.0.0.1:3101/', httpUrl: 'http://127.0.0.1:3100/', accessToken: 'secret-token' };
  const core = { config: { qq } };

  assert.deepEqual(readSnowLumaWebui(qq), { host: '127.0.0.1', port: 5123 });
  assert.equal(getSnowLumaWebuiUrl(qq), 'http://127.0.0.1:5123/');

  const list = listSnowLumaCandidates(core);
  assert.equal(list.length, 1);
  assert.equal(list[0].uin, '12345678');
  assert.equal(list[0].wsUrl, 'ws://127.0.0.1:3101/');
  assert.equal(list[0].httpUrl, 'http://127.0.0.1:3100/');
  assert.equal(list[0].active, true);
  assert.equal(list[0].accessToken, 'secret-token');

  const view = await getSnowLumaCandidates(core);
  assert.equal(view.length, 1);
  assert.equal(view[0].accessToken, undefined);
  assert.equal(view[0].hasToken, true);
  assert.equal(typeof view[0].wsOnline, 'boolean');

  const p1 = ensureSnowLumaStarted(qq, () => {});
  const p2 = ensureSnowLumaStarted(qq, () => {});
  assert.equal(p1, p2);
  const result = await p1;
  assert.equal(result.ok, false);
  assert.match(result.error, /SnowLuma 文件不存在/);
  console.log('snowluma-onebot ok');
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}
