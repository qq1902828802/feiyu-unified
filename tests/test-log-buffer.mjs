// 持久日志契约：dataDir/logs/plugin-YYYYMMDD.log、5MB×5 轮转、内存+文件合并、最近错误摘要、语音输出落盘。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { configureLogFile, recordLog, getLogs, getRecentErrors, getLogInfo, logFilePath } from '../lib/log-buffer.js';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'surfcore-unified-logs-'));
try {
  // 1) 未配置目录：只进内存
  recordLog('before configure');
  assert.ok(getLogs(10).some((l) => l.includes('before configure')), 'memory-only logs should work before configure');

  // 2) 配置目录后：同时写 dataDir/logs/plugin-YYYYMMDD.log
  const dataDir = path.join(tmp, 'data');
  configureLogFile(dataDir);
  recordLog('plugin started');
  recordLog('voice probe failed: fetch failed');
  recordLog('TTS 服务不可用，自动重启 voxd');
  const file = logFilePath();
  assert.match(path.basename(file), /^plugin-\d{8}\.log$/, 'log filename should be plugin-YYYYMMDD.log');
  assert.ok(file.startsWith(path.join(dataDir, 'logs')), 'log file should live under dataDir/logs');
  const content = fs.readFileSync(file, 'utf8');
  assert.ok(content.includes('plugin started'));
  assert.ok(content.includes('voice probe failed: fetch failed'));
  assert.equal(content.split(/\r?\n/).filter(Boolean).length, 3, 'one log entry per line');

  // 3) getLogs 合并内存 + 文件尾部
  const merged = getLogs(100);
  assert.ok(merged.some((l) => l.includes('before configure')), 'merged logs should keep memory-only lines');
  assert.ok(merged.some((l) => l.includes('plugin started')), 'merged logs should include file lines');
  assert.equal(new Set(merged).size, merged.length, 'merged logs should not duplicate the same line');

  // 4) 最近错误摘要
  const errors = getRecentErrors(10);
  assert.ok(errors.some((l) => l.includes('fetch failed')), 'recent errors should include failed probe');
  assert.ok(errors.some((l) => l.includes('不可用')), 'recent errors should include Chinese failure lines');
  assert.ok(!errors.some((l) => l.includes('plugin started')), 'recent errors should exclude normal lines');

  // 5) 日志信息（路径/大小/轮转）
  const info = getLogInfo();
  assert.equal(info.file, file);
  assert.equal(info.dir, path.join(dataDir, 'logs'));
  assert.ok(info.size > 0);
  assert.equal(info.maxFiles, 5, '5 files total (active + 4 rotations)');
  assert.equal(info.maxFileBytes, 5 * 1024 * 1024);

  // 6) 5MB 轮转：超过阈值后当前文件归零，旧文件变 .1，最多保留 5 份
  const dataDir2 = path.join(tmp, 'rotate');
  configureLogFile(dataDir2);
  const big = 'x'.repeat(2000);
  for (let i = 0; i < 2800; i += 1) recordLog(`rotate-line-${i} ${big}`);
  const file2 = logFilePath();
  const size2 = fs.statSync(file2).size;
  assert.ok(size2 <= 5 * 1024 * 1024, 'active log should stay under 5MB after rotation');
  assert.ok(fs.existsSync(`${file2}.1`), 'rotation should create .1 backup');
  assert.ok(!fs.existsSync(`${file2}.5`), 'rotation should keep at most 4 backups');
  const info2 = getLogInfo();
  assert.ok(info2.rotated.length >= 1 && info2.rotated.length <= 4);

  // 7) 静态契约：语音输出落盘 + API/诊断页暴露最近错误与日志路径
  const voice = fs.readFileSync(path.join(root, 'lib', 'modules', 'voice.js'), 'utf8');
  assert.ok(voice.includes('voxd.out.log') && voice.includes('voxd.err.log'), 'voxd stdout/stderr should be written to log files');
  assert.ok(voice.includes("'gsv.bat'"), 'voice module should still launch gsv.bat for GSV recovery');
  assert.ok(!/spawn\('cmd', \['\/c', 'gsv\.bat'\][^;]*detached: true/.test(voice), 'gsv.bat must not be spawned detached (Windows drops batch redirection output)');
  assert.ok(voice.includes('asr-server.out.log') && voice.includes('asr-server.err.log'), 'ASR logs should be written to log files');
  const gsvBat = fs.readFileSync(path.join(root, 'packaging', 'overlays', 'voice', 'gsv.bat'), 'utf8');
  assert.ok(gsvBat.includes('api.out.log') && gsvBat.includes('api.err.log'), 'gsv.bat should redirect GSV output into logs/gsv');
  const api = fs.readFileSync(path.join(root, 'lib', 'api.js'), 'utf8');
  assert.ok(api.includes('getRecentErrors') && api.includes('getLogInfo'), 'diagnostics API should expose recent errors and log path');
  const client = fs.readFileSync(path.join(root, 'client.js'), 'utf8');
  assert.ok(client.includes('最近错误') && client.includes('日志文件：'), 'diagnostics page should show recent errors and log path');

  console.log('log buffer OK: persistent file, merge, recent errors, 5MB rotation, voice logs');
} finally {
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
}
