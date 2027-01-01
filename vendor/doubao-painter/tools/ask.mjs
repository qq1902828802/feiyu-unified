#!/usr/bin/env node
/**
 * 豆包问答 · 命令行入口（纯文字聊天，不画画）。
 *
 * 用法：
 *   node tools/ask.mjs "今天吃了吗？"
 *   node tools/ask.mjs --timeout 90000 "帮我查一下……"
 *   echo '{"prompt":"...","timeoutMs":90000}' | node tools/ask.mjs --stdin-json --json
 */
import { DoubaoBridge, DEFAULT_APP_EXE, DEFAULT_CDP_PORT } from '../lib/bridge.mjs'

const argv = process.argv.slice(2)
const positional = []
const opts = { cdp: DEFAULT_CDP_PORT, exe: DEFAULT_APP_EXE, timeout: 120000, json: false, stdinJson: false, noFixed: false }

for (let i = 0; i < argv.length; i++) {
  const a = argv[i]
  switch (a) {
    case '--cdp': opts.cdp = Number(argv[++i]); break
    case '--exe': opts.exe = argv[++i]; break
    case '--timeout': opts.timeout = Number(argv[++i]); break
    case '--stdin-json': opts.stdinJson = true; break
    case '--json': opts.json = true; break
    case '--no-fixed-session': opts.noFixed = true; break
    case '-h': case '--help':
      console.log('用法: node tools/ask.mjs "<问题>" [--timeout ms] [--json]')
      console.log('   或: echo \'{"prompt":"..."}\' | node tools/ask.mjs --stdin-json --json')
      process.exit(0)
    default:
      if (a.startsWith('--')) throw new Error('未知参数: ' + a)
      positional.push(a)
  }
}

let req = {
  prompt: opts.promptArg || positional.join(' '),
  timeoutMs: opts.timeout,
  cdpPort: opts.cdp,
  appExe: opts.exe,
  useFixedSession: !opts.noFixed,
}

if (opts.stdinJson) {
  const chunks = []
  for await (const c of process.stdin) chunks.push(c)
  const raw = Buffer.concat(chunks).toString('utf8').trim()
  if (raw) {
    const j = JSON.parse(raw)
    req = {
      prompt: j.prompt ?? j.question ?? req.prompt,
      timeoutMs: j.timeoutMs ?? req.timeoutMs,
      cdpPort: j.cdpPort ?? req.cdpPort,
      appExe: j.appExe ?? req.appExe,
      useFixedSession: j.useFixedSession ?? req.useFixedSession,
    }
  }
}

const question = String(req.prompt ?? '').trim()
if (!question) {
  const msg = '缺少问题'
  if (opts.json) console.log(JSON.stringify({ ok: false, error: msg }))
  else console.error(msg + '。用法: node tools/ask.mjs "<问题>"')
  process.exit(2)
}

const bridge = new DoubaoBridge({
  port: Number(req.cdpPort) || DEFAULT_CDP_PORT,
  appExe: req.appExe || DEFAULT_APP_EXE,
  reuseSession: true,
})
const started = Date.now()
try {
  await bridge.connect()
  const res = await bridge.ask({
    prompt: question,
    timeoutMs: Number(req.timeoutMs) || 120000,
    useFixedSession: req.useFixedSession !== false,
  })
  const ms = Date.now() - started
  if (opts.json) {
    console.log(JSON.stringify({ ok: true, ms, text: res.text, conversationId: res.conversationId || null, reply: res.text }, null, 2))
  } else {
    console.log(res.text)
  }
} catch (e) {
  if (opts.json) console.log(JSON.stringify({ ok: false, error: String(e?.message || e) }, null, 2))
  else console.error('❌ ' + (e?.message || e))
  process.exitCode = 1
} finally {
  bridge.close()
}
