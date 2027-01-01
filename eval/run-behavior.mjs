/**
 * 行为评测运行器（开发验收用，不参与插件运行时）。
 *
 * 运行：npm run eval
 * 结果：控制台逐条输出 + eval/reports/behavior-时间.md + latest.md + latest.json
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { cases } from './behavior-cases.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const reportsDir = path.join(here, 'reports');
const startedAt = new Date();
const t0 = Date.now();
const results = [];
let passed = 0;
let failed = 0;

function pad(n) { return String(n).padStart(2, '0'); }
function stamp(d = new Date()) {
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}
function gitCommit() {
  try { return execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: path.join(here, '..'), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return ''; }
}

for (const c of cases) {
  const ct0 = Date.now();
  try {
    await c.check();
    passed += 1;
    results.push({ ...c, ok: true, ms: Date.now() - ct0, error: '' });
    console.log(`通过 [${c.category}] ${c.description} (${c.id})`);
  } catch (error) {
    failed += 1;
    const message = String(error?.message ?? error);
    results.push({ ...c, ok: false, ms: Date.now() - ct0, error: message });
    console.log(`失败 [${c.category}] ${c.description} (${c.id})：${message}`);
  }
}

const total = cases.length;
const elapsed = Date.now() - t0;
const commit = gitCommit();
const categories = [...new Set(results.map((r) => r.category))];
const categoryLines = categories.map((cat) => {
  const list = results.filter((r) => r.category === cat);
  const p = list.filter((r) => r.ok).length;
  return `- ${cat}：${p}/${list.length}`;
});
const failLines = results.filter((r) => !r.ok).map((r) =>
  `### 失败：${r.id}\n- 分类：${r.category}\n- 说明：${r.description}\n- 为什么重要：${r.why || ''}\n- 错误：\`${String(r.error).replace(/`/g, "'")}\`\n`);
const report = [
  '# SurfCore 行为评测报告',
  '',
  `- 时间：${startedAt.toLocaleString('zh-CN', { hour12: false })}`,
  `- 耗时：${elapsed}ms`,
  `- Node：${process.version}`,
  `- 系统：${os.platform()} ${os.release()}`,
  `- Git：${commit || '（未取到）'}`,
  `- 结果：**${passed}/${total} 通过**，失败 ${failed}`,
  '',
  '## 分类汇总',
  ...categoryLines,
  '',
  '## 逐条结果',
  ...results.map((r) => `- ${r.ok ? '通过' : '失败'} [${r.category}] ${r.description}（${r.id}，${r.ms}ms）`),
  '',
  ...(failLines.length ? ['## 失败详情', '', ...failLines] : ['## 失败详情', '', '无。']),
  '',
  '## 说明',
  '- 本评测只检查提示词/记忆/成长/B站/定时/路径/配置契约，不调用真实模型、不联网、不读写用户真实数据。',
  '- 评测报告只写入 `eval/reports/`，不参与插件运行。',
  '',
].join('\n');

fs.mkdirSync(reportsDir, { recursive: true });
const reportFile = path.join(reportsDir, `behavior-${stamp(startedAt)}.md`);
fs.writeFileSync(reportFile, report, 'utf8');
fs.writeFileSync(path.join(reportsDir, 'latest.md'), report, 'utf8');
fs.writeFileSync(path.join(reportsDir, 'latest.json'), JSON.stringify({
  at: startedAt.toISOString(), elapsedMs: elapsed, total, passed, failed,
  node: process.version, git: commit,
  results: results.map((r) => ({ id: r.id, category: r.category, description: r.description, why: r.why || '', ok: r.ok, ms: r.ms, error: r.error })),
}, null, 2) + '\n', 'utf8');
console.log(`\n行为评测：${passed}/${total} 通过，失败 ${failed}；报告：${reportFile}`);
process.exitCode = failed ? 1 : 0;
