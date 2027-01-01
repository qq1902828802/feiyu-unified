import assert from 'node:assert/strict';
import { shouldFallbackSend, stripPurposeMemo } from '../lib/qq-send-fallback.js';

assert.equal(shouldFallbackSend({ text: '（没有新消息，不重复回复）', fallbackEnabled: true }), false);
assert.equal(shouldFallbackSend({ text: '（本轮无新消息，不发送）', fallbackEnabled: true }), false);
assert.equal(shouldFallbackSend({ text: '这轮就到这里', fallbackEnabled: true }), false);
assert.equal(shouldFallbackSend({ text: '画好啦～', fallbackEnabled: true }), true);
assert.equal(shouldFallbackSend({ text: '画好啦～', fallbackEnabled: false }), false);
// 零宽空格占位（模型不想发言时）不能被兜底发成空白群消息。
assert.equal(shouldFallbackSend({ text: '\u200b', fallbackEnabled: true }), false);
assert.equal(shouldFallbackSend({ text: '\u200b\u200d \ufeff', fallbackEnabled: true }), false);
assert.equal(shouldFallbackSend({ text: '\u200b已回复', fallbackEnabled: true }), false);
assert.equal(shouldFallbackSend({ text: '好\u200b的', fallbackEnabled: true }), true);
assert.equal(stripPurposeMemo('好的～【目的】a【需求】b'), '好的～');
console.log('qq send fallback ok');
