/**
 * 角色导出（2026-12-31）：把 characters/<id>/ 整个目录（人格 + 记忆 + 状态 + 身份对齐）
 * 打成 tar.gz，附 manifest.json（文件清单 + sha256）和 README.md（恢复步骤）。
 * 纯 Node 实现（自写 ustar 头 + zlib.gzipSync），不依赖外部工具。
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { charactersDir, characterDir } from '../paths.js';

function tarHeader(name, size, mtime = 0, mode = 0o644) {
  const buf = Buffer.alloc(512, 0);
  const write = (str, off, len) => { Buffer.from(String(str), 'utf8').copy(buf, off, 0, Math.min(len, Buffer.byteLength(String(str), 'utf8'))); };
  write(name, 0, 100);
  write(mode.toString(8).padStart(7, '0'), 100, 8);
  write('0000000', 108, 8);
  write('0000000', 116, 8);
  write(size.toString(8).padStart(11, '0'), 124, 12);
  write(Math.max(0, Math.floor(mtime / 1000)).toString(8).padStart(11, '0'), 136, 12);
  buf.fill(0x20, 148, 156);
  buf[156] = 0x30; // '0' file
  write('ustar', 257, 6);
  write('00', 263, 2);
  let sum = 0;
  for (let i = 0; i < 512; i += 1) sum += buf[i];
  write(sum.toString(8).padStart(6, '0') + '\0 ', 148, 8);
  return buf;
}

function tarAppend(parts, name, data, mtime) {
  const content = Buffer.isBuffer(data) ? data : Buffer.from(String(data), 'utf8');
  parts.push(tarHeader(name, content.length, mtime));
  parts.push(content);
  const pad = (512 - (content.length % 512)) % 512;
  if (pad) parts.push(Buffer.alloc(pad, 0));
}

function listFiles(root, base) {
  const out = [];
  const walk = (dir) => {
    let entries = [];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) walk(full);
      else if (e.isFile()) out.push({ full, rel: path.relative(base, full).split(path.sep).join('/') });
    }
  };
  walk(root);
  return out;
}

/**
 * @param {{dataDir: string, out?: string, id?: string, now?: number}} opts
 * @returns {{ok: boolean, out?: string, bytes?: number, files?: number, characterId?: string, error?: string}}
 */
export function exportCharacter({ dataDir, out = '', id = '', now = Date.now(), skipBackups = false, dir = '' } = {}) {
  let cid = String(id || '').trim();
  if (!cid) {
    try {
      const cur = JSON.parse(fs.readFileSync(path.join(charactersDir(dataDir), 'current.json'), 'utf8'));
      cid = String(cur?.id || '');
    } catch {}
  }
  if (!cid) return { ok: false, error: '没有当前角色（characters/current.json）' };
  const charDir = characterDir(dataDir, cid);
  if (!fs.existsSync(charDir)) return { ok: false, error: `角色目录不存在：${charDir}` };
  const charInfo = (() => { try { return JSON.parse(fs.readFileSync(path.join(charDir, 'character.json'), 'utf8')); } catch { return {}; } })();
  let files = listFiles(charDir, dataDir).sort((a, b) => a.rel.localeCompare(b.rel));
  if (skipBackups) files = files.filter((f) => !/\.bak|persona-backups\/|persona-backup-|vector-backup-|\/backups\//.test(f.rel));
  const manifest = {
    format: 'surfcore-character-bundle',
    version: 1,
    createdAt: new Date(now).toISOString(),
    character: { id: cid, name: String(charInfo?.name || charInfo?.nickname || '') },
    files: [],
    counts: { files: 0, bytes: 0 },
  };
  const parts = [];
  for (const f of files) {
    const data = fs.readFileSync(f.full);
    manifest.files.push({ path: f.rel, size: data.length, sha256: crypto.createHash('sha256').update(data).digest('hex') });
    manifest.counts.files += 1;
    manifest.counts.bytes += data.length;
    tarAppend(parts, f.rel, data, fs.statSync(f.full).mtimeMs);
  }
  const readme = [
    `# 角色包：${manifest.character.name || cid}（${cid}）`,
    '',
    `导出时间：${manifest.createdAt}`,
    `文件数：${manifest.counts.files}，共 ${(manifest.counts.bytes / 1024 / 1024).toFixed(2)} MB`,
    '',
    '## 恢复步骤',
    '1. 把压缩包解压到 SurfCore 数据目录（`%USERPROFILE%\\.dsh\\surfcore-unified\\`），保持 `characters/<id>/...` 的目录结构；',
    '2. 确认 `characters/current.json` 的 `id` 指向该角色（或解压后把里面的 current.json 覆盖过去）；',
    '3. 重启 / 重载 DSH 的 SurfCore 插件（`plugin_manager set_plugin include:surfcore-unified false→true`）；',
    '4. 若解压的是旧版（没有 state/alignment 子目录）的包，也兼容：旧版代码会从 state.db / 根目录读。',
    '',
    '## 包里有什么',
    '- `persona*.md`、`persona.scenes/`、`persona-presets/`、`character.json`：人格',
    '- `memory/`：记忆卡（json/md/full）、highlights、growth、向量记忆与索引',
    '- `bili/`：B站记忆/日记/观看历史',
    '- `state/`：轻量记忆、收尾摘要、桌宠对话状态（2026-12-31 起从 state.db kv 整合进来）',
    '- `alignment/`：身份对齐（2026-12-31 起从数据根目录整合进来）',
    '- `manifest.json`：文件清单 + sha256（校验用）',
    '',
  ].join('\n');
  const mtime = now;
  // manifest 与 README 放最前面
  tarAppend(parts, 'manifest.json', `${JSON.stringify(manifest, null, 2)}\n`, mtime);
  tarAppend(parts, 'README.md', readme, mtime);
  parts.push(Buffer.alloc(1024, 0));
  const tar = Buffer.concat(parts);
  const gz = zlib.gzipSync(tar, { level: 6 });
  const outFile = out || path.join(dir || path.join(dataDir, 'backups'), `${cid}-${new Date(now).toISOString().replace(/[-:T]/g, '').slice(0, 14)}.tar.gz`);
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, gz);
  return { ok: true, out: outFile, bytes: gz.length, files: manifest.counts.files + 2, characterId: cid };
}


/** 文字版导出（2026-12-31）：人格 + 记忆 + 状态 + 对齐 → 一份可读的 Markdown。 */
export function exportCharacterText({ dataDir, out = '', id = '', now = Date.now(), dir = '' } = {}) {
  let cid = String(id || '').trim();
  if (!cid) {
    try {
      const cur = JSON.parse(fs.readFileSync(path.join(charactersDir(dataDir), 'current.json'), 'utf8'));
      cid = String(cur?.id || '');
    } catch {}
  }
  if (!cid) return { ok: false, error: '没有当前角色（characters/current.json）' };
  const charDir = characterDir(dataDir, cid);
  if (!fs.existsSync(charDir)) return { ok: false, error: `角色目录不存在：${charDir}` };
  const charInfo = (() => { try { return JSON.parse(fs.readFileSync(path.join(charDir, 'character.json'), 'utf8')); } catch { return {}; } })();
  const read = (rel) => { try { return fs.readFileSync(path.join(charDir, rel), 'utf8').trim(); } catch { return ''; } };
  const readAny = (...rels) => { for (const r of rels) { const v = read(r); if (v) return v; } return ''; };
  const name = String(charInfo?.name || charInfo?.nickname || cid);
  const parts = [];
  parts.push(`# ${name} · 人格与记忆（文字版）`);
  parts.push(`导出时间：${new Date(now).toISOString()}\n角色：${name}（${cid}）`);
  const persona = readAny('persona.full.md', 'persona.md');
  if (persona) parts.push(`## 一、人格（整卡）\n\n${persona}`);
  const daily = read('persona.daily.md');
  if (daily) parts.push(`## 二、日常\n\n${daily}`);
  const tone = read('persona.tone.md');
  if (tone) parts.push(`## 三、语气\n\n${tone}`);
  let sceneFiles = [];
  try { sceneFiles = fs.readdirSync(path.join(charDir, 'persona.scenes')).filter((n) => n.endsWith('.md')).sort(); } catch {}
  if (sceneFiles.length) {
    parts.push('## 四、场景');
    for (const n of sceneFiles) {
      const c = read(`persona.scenes/${n}`);
      if (c) parts.push(`### 场景：${n.replace(/\.md$/, '')}\n\n${c}`);
    }
  }
  const memory = readAny('memory/memory-card.md', 'memory/memory-card-full.md');
  if (memory) parts.push(`## 五、长期记忆\n\n${memory}`);
  const biliMem = read('bili/bili-memory.md');
  if (biliMem) parts.push(`## 六、B站记忆\n\n${biliMem}`);
  const growth = read('memory/growth.json');
  if (growth) parts.push(`## 七、成长\n\n\`\`\`json\n${growth}\n\`\`\``);
  const biliGrowth = read('memory/bili-growth.json');
  if (biliGrowth) parts.push(`### B站见闻\n\n\`\`\`json\n${biliGrowth}\n\`\`\``);
  const align = readAny('alignment/alignment-brief.md', 'alignment-brief.md');
  if (align) parts.push(`## 八、身份对齐\n\n${align}`);
  const light = read('state/light-memory.json');
  if (light) parts.push(`## 九、轻量记忆（state/light-memory.json）\n\n\`\`\`json\n${light}\n\`\`\``);
  const sums = read('state/summaries.json');
  if (sums) parts.push(`## 十、收尾摘要（state/summaries.json）\n\n\`\`\`json\n${sums}\n\`\`\``);
  const text = parts.join('\n\n') + '\n';
  const outFile = out || path.join(dir || path.join(dataDir, 'backups'), `${cid}-${new Date(now).toISOString().replace(/[-:T]/g, '').slice(0, 14)}-text.md`);
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, text, 'utf8');
  return { ok: true, out: outFile, bytes: Buffer.byteLength(text), characterId: cid };
}
