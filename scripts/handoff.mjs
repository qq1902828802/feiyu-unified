/**
 * 一键交接脚本：只生成交接文档，不继续任务、不改代码、不提交、不发布。
 *
 * 用法：
 *   node scripts/handoff.mjs [--todo "下一步待办"] [--note "补充说明"] [--session <会话ID>] [--out <文件>] [--desktop]
 *
 * 默认输出：桌面\surfcore-handoff\HANDOFF-<YYYYMMDD-HHmm>[-标题].md
 * 内容：会话摘要（可选）、仓库/提交状态、DSH 模块健康、当前角色/数据概况、最近完成、待办、脱敏配置、常用命令、注意事项。
 * 不读取/不输出 secrets.json、bili 凭据、accessToken、cookie 等凭据内容。
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { writeHandoff, optArg } from '../lib/handoff.js';

const flag = (name) => process.argv.includes(name);
const log = (msg) => console.log(`[handoff] ${msg}`);

const sessionId = optArg('--session', '');
const todo = optArg('--todo', '');
const note = optArg('--note', '');
const out = optArg('--out', '');
const includeHealth = !flag('--no-health');

const result = await writeHandoff({ sessionId, todo, note, out, includeHealth });
log(`交接文档已生成：${result.path}`);
if (result.session?.ok === false) log(`注意：${result.session.error || '会话日志不可读'}`);
log('（只生成文档，未改代码、未提交、未发布、未继续任务）');

if (flag('--desktop') && !result.path.toLowerCase().includes(`${path.sep}desktop${path.sep}`)) {
  const dst = path.join(os.homedir(), 'Desktop', path.basename(result.path));
  try { fs.copyFileSync(result.path, dst); log(`已复制到桌面：${dst}`); } catch {}
}
