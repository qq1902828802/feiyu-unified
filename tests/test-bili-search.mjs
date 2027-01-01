import assert from 'node:assert/strict';
import { withJLRSExclusion } from '../lib/modules/bili-tools.js';
import { filterSearchResults } from '../vendor/bili-tools/lib/search-filter.mjs';

assert.equal(withJLRSExclusion('雨爱 杨丞琳'), '雨爱 杨丞琳 -JLRS');
assert.equal(withJLRSExclusion('  雨爱 杨丞琳  '), '雨爱 杨丞琳 -JLRS');
assert.equal(withJLRSExclusion('雨爱 杨丞琳 -JLRS'), '雨爱 杨丞琳 -JLRS');
assert.equal(withJLRSExclusion('雨爱 杨丞琳 -jlrs'), '雨爱 杨丞琳 -jlrs');
assert.equal(withJLRSExclusion(''), '');

const rows = [
  { title: '在百万豪装录音棚大声听 <em>雨爱</em>', author: 'JLRS-LeoFM', bvid: 'BV1' },
  { title: '雨爱 杨丞琳', author: '普通UP', bvid: 'BV2' },
  { title: '雨爱 钢琴版', author: '某某音乐', bvid: 'BV3' },
];
const { kept, removed } = filterSearchResults(rows, ['JLRS']);
assert.equal(removed, 1);
assert.deepEqual(kept.map((r) => r.bvid), ['BV2', 'BV3']);
assert.equal(filterSearchResults(rows, []).kept.length, 3);
assert.equal(filterSearchResults(rows, ['']).removed, 0);

console.log('bili search helper OK');
