/**
 * npm test 入口的薄封装：复用 eval/behavior-cases.mjs，避免用例维护两份。
 * 真正的评测运行器和报告在 eval/run-behavior.mjs。
 */
import { cases } from '../eval/behavior-cases.mjs';

for (const c of cases) {
  await c.check();
}
console.log(`behavior eval wrapper OK (${cases.length} cases)`);
