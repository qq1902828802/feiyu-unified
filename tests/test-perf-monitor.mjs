import assert from 'node:assert/strict';
import { createPerfMonitor } from '../lib/advanced/perf-monitor.js';

const logs = [];
const p = createPerfMonitor({ log: (m) => logs.push(m), lagThresholdMs: 100, intervalMs: 20 });
p.record('x', 5);
p.record('x', 250);
let s = p.stats();
assert.equal(s.samples.x.n, 2);
assert.equal(s.samples.x.max, 250);
assert.equal(s.samples.x.avg, 128);
assert.ok(logs.some((l) => l.includes('[perf] x 250ms')), 'long task should log');

p.start();
await new Promise((r) => setTimeout(r, 30));
const end = Date.now() + 150;
while (Date.now() < end) { /* block the loop to create lag */ }
await new Promise((r) => setTimeout(r, 60));
s = p.stats();
assert.ok(s.lag.count >= 1, 'event loop lag should be detected');
p.stop();

console.log('perf-monitor tests OK');
