import assert from 'node:assert/strict';
import { diaryScheduleDue } from '../lib/modules/diary.js';

const before = new Date(2026, 11, 24, 21, 59);
const at = new Date(2026, 11, 24, 22, 0);
const after = new Date(2026, 11, 24, 23, 30);

assert.equal(diaryScheduleDue(before, '22:00', '2026-12-23'), false);
assert.equal(diaryScheduleDue(at, '22:00', '2026-12-23'), true);
assert.equal(diaryScheduleDue(after, '22:00', '2026-12-23'), true);
assert.equal(diaryScheduleDue(after, '22:00', '2026-12-24'), false);
assert.equal(diaryScheduleDue(at, '8:00', '2026-12-23'), true);
assert.equal(diaryScheduleDue(at, 'bad', '2026-12-23'), false);
assert.equal(diaryScheduleDue(at, '25:00', '2026-12-23'), false);
console.log('diary schedule ok');
