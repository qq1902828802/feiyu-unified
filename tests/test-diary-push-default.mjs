// 回归：手动生成日记不传 push 时应默认跟随 config.diary.pushToQQ（之前 UI 手动生成没带 push → 不推 QQ）
import assert from 'node:assert/strict';
import { createApi } from '../lib/api.js';

function fakeRes() {
  return {
    statusCode: 200, headers: {}, body: '',
    setHeader(k, v) { this.headers[k] = v; },
    end(v = '') { this.body += v; },
  };
}

const calls = [];
const core = {
  config: { diary: { pushToQQ: true } },
  diary: {
    async generate(opts) { calls.push(opts); return { entry: { date: opts.date || '2026-12-27', text: 'x' }, pushed: Boolean(opts.push) }; },
    count: () => 1,
  },
};
const api = createApi(core);
const req = (body) => ({
  method: 'POST',
  url: '/dsh-surfcore-unified/api/diary/generate',
  headers: { 'content-type': 'application/json', host: '127.0.0.1:1', origin: 'http://127.0.0.1:1' },
  socket: { remoteAddress: '127.0.0.1' },
  body,
});

let res = fakeRes();
await api.handle(req({ date: '2026-12-27' }), res);
assert.equal(res.statusCode, 200);
assert.equal(calls.at(-1).push, true, '未传 push 时应跟随 diary.pushToQQ=true');

res = fakeRes();
await api.handle(req({ date: '2026-12-27', push: false }), res);
assert.equal(calls.at(-1).push, false, '显式 push=false 应生效');

core.config.diary.pushToQQ = false;
res = fakeRes();
await api.handle(req({ date: '2026-12-27' }), res);
assert.equal(calls.at(-1).push, false, 'pushToQQ=false 时默认不推');

res = fakeRes();
await api.handle(req({ date: '2026-12-27', push: true }), res);
assert.equal(calls.at(-1).push, true, '显式 push=true 应生效');

console.log('diary push default tests OK');
