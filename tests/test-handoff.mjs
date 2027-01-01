import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { readSessionDigest, writeHandoff } from '../lib/handoff.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'scu-handoff-'));
try {
  const sid = 'session-test-handoff';
  const dir = path.join(tmp, 'workspace-test', sid);
  fs.mkdirSync(dir, { recursive: true });
  const now = Date.parse('2027-01-01T08:00:00Z');
  const events = [
    { type: 'session', version: 4, id: sid, createdAt: now, cwd: 'C:\\work\\demo', agentPreset: 'standard' },
    { type: 'user/message', seq: 1, time: now + 1000, data: { content: [{ type: 'text', text: '帮我做个交接功能' }], source: { kind: 'user' } } },
    { type: 'session/title', seq: 2, time: now + 2000, data: { title: '交接功能测试' } },
    { type: 'assistant/message', seq: 3, time: now + 3000, data: { message: { content: [{ type: 'reasoning', text: '思考' }, { type: 'text', text: '好，我来做。' }] } } },
    { type: 'tool/call', seq: 4, time: now + 4000, data: { name: 'read' } },
    { type: 'tool/call', seq: 5, time: now + 5000, data: { name: 'write' } },
    { type: 'turn/end', seq: 6, time: now + 6000, data: { turn: 1 } },
  ];
  const jsonl = `${events.map((e) => JSON.stringify(e)).join('\n')}\n`;
  fs.writeFileSync(path.join(dir, 'session.v4.jsonl.zstd'), zlib.zstdCompressSync(Buffer.from(jsonl, 'utf8')));

  const digest = readSessionDigest(sid, { sessionsRoot: tmp });
  assert.equal(digest.ok, true);
  assert.equal(digest.title, '交接功能测试');
  assert.equal(digest.cwd, 'C:\\work\\demo');
  assert.deepEqual(digest.counts, { turns: 1, userMessages: 1, assistantMessages: 1, toolCalls: 2 });
  assert.equal(digest.userMessages[0].text, '帮我做个交接功能');
  assert.equal(digest.assistantMessages[0].text, '好，我来做。');
  assert.deepEqual(digest.toolCalls, ['read', 'write']);

  const out = path.join(tmp, 'out', 'handoff.md');
  const result = await writeHandoff({
    sessionId: sid, sessionsRoot: tmp, dataDir: path.join(tmp, 'data'), out, includeHealth: false, todo: '测试待办', now: new Date(now),
  });
  assert.equal(result.ok, true);
  assert.equal(result.path, out);
  const md = fs.readFileSync(out, 'utf8');
  assert.match(md, /## 交接的会话/);
  assert.match(md, new RegExp(sid));
  assert.match(md, /交接功能测试/);
  assert.match(md, /帮我做个交接功能/);
  assert.match(md, /好，我来做。/);
  assert.match(md, /测试待办/);
  assert.match(md, /不包含任何 token\/cookie/);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
console.log('handoff tests OK');
