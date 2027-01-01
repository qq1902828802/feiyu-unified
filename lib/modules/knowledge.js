import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { claimFeedbackToken, feedbackStatus, submitFeedback } from './knowledge-feedback.js';
import { dataPath } from '../paths.js';

function snippet(row) {
  if (!row) return '';
  const parts = [`【${row.title}】`];
  if (row.summary) parts.push(`摘要：${row.summary}`);
  if (row.origin) parts.push(`来源：${row.origin}`);
  if (row.usage) parts.push(`用法：${row.usage}`);
  return parts.join('\n');
}

export function createKnowledgeModule() {
  let db = null;
  let dbPath = null;
  let count = 0;
  let error = null;
  let toolDisposers = [];
  let nameIndex = new Map();
  return {
    id: 'knowledge',
    title: '梗百科',
    description: '词库、自动预查、查词与反馈；只保留一套匹配和注入实现。',
    settings: [
      { key: 'modules.knowledge.enabled', label: '启用梗百科', kind: 'switch' },
      { key: 'knowledge.feedbackContact', label: '梗维基联系方式', kind: 'text' },
      { key: 'knowledge.feedbackNickname', label: '梗维基提交昵称', kind: 'text' },
    ],
    async init(core) {
      if (core.config.modules?.knowledge?.enabled === false) return () => {};
      dbPath = dataPath(core.dataDir, 'knowledge', 'memes.db');
      try {
        if (fs.existsSync(dbPath)) {
          db = new DatabaseSync(dbPath, { readOnly: true });
          count = Number(db.prepare('SELECT COUNT(*) AS n FROM memes').get()?.n ?? 0);
          nameIndex = new Map();
          for (const row of db.prepare('SELECT title, aliases FROM memes').all()) {
            if (row.title) nameIndex.set(String(row.title).toLowerCase(), String(row.title));
            for (const alias of String(row.aliases ?? '').split(/[,，]/)) {
              const name = alias.trim();
              if (name) nameIndex.set(name.toLowerCase(), String(row.title));
            }
          }
        }
        error = null;
      } catch (err) {
        db = null;
        count = 0;
        error = String(err?.message ?? err);
        core.log(`[knowledge] load failed: ${error}`);
      }
      const lookup = (rawQuery) => {
        const query = String(rawQuery ?? '').trim();
        if (!query || !db) return null;
        const exact = db.prepare('SELECT * FROM memes WHERE title = ? LIMIT 1').get(query);
        if (exact) return { ...exact, snippet: snippet(exact) };
        const alias = db.prepare("SELECT * FROM memes WHERE aliases = ? OR aliases LIKE ? OR aliases LIKE ? OR aliases LIKE ? LIMIT 1")
          .get(query, `${query},%`, `%,${query},%`, `%,${query}`);
        if (alias) return { ...alias, snippet: snippet(alias) };
        const like = db.prepare('SELECT * FROM memes WHERE title LIKE ? OR aliases LIKE ? ORDER BY length(title) LIMIT 8')
          .all(`%${query}%`, `%${query}%`);
        return like.length ? like.map((row) => ({ title: row.title, snippet: snippet(row) })) : null;
      };
      core.knowledge = {
        lookup,
        count: () => count,
        dbPath,
        feedbackStatus: () => feedbackStatus(core.dataDir),
        claimFeedback: (opts) => claimFeedbackToken(core.dataDir, opts),
        prefetch: (text, max = 2) => {
          if (!db) return [];
          const lower = String(text ?? '').toLowerCase();
          if (!lower) return [];
          const hits = [];
          const seen = new Set();
          for (const [name, title] of [...nameIndex.entries()].sort((a, b) => b[0].length - a[0].length)) {
            if (name.length < 2 || !lower.includes(name) || seen.has(title)) continue;
            seen.add(title);
            const row = db.prepare('SELECT * FROM memes WHERE title = ? LIMIT 1').get(title);
            if (row) hits.push({ title, snippet: snippet(row).slice(0, 1200) });
            if (hits.length >= max) break;
          }
          return hits;
        },
      };
      const tools = core.ctx?.tools;
      if (tools?.register && db) {
        try {
          let exists = false;
          try { exists = Boolean(tools.get?.('search_meme_wiki')); } catch {}
          if (!exists) {
            toolDisposers.push(tools.register({
              name: 'search_meme_wiki',
              description: '查网络梗、缩写、黑话的意思。本地词库查询；不确定含义时先查再答。',
              parameters: {
                type: 'object',
                properties: { query: { type: 'string', description: '要查的词' } },
                required: ['query'],
                additionalProperties: false,
              },
              output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: String(value ?? '') }] },
              async execute(args) {
                const result = lookup(args?.query);
                if (!result) return '词库里没有查到。';
                if (Array.isArray(result)) return result.map((item) => item.snippet).join('\n\n');
                return result.snippet;
              },
            }));
          }
          let feedbackExists = false;
          try { feedbackExists = Boolean(tools.get?.('feedback_meme_wiki')); } catch {}
          if (!feedbackExists) {
            toolDisposers.push(tools.register({
              name: 'feedback_meme_wiki',
              description: '把用户对某条梗的纠正反馈给梗维基（cnmeme.wiki）。只在用户明确同意后调用；只给要补的那一小段话。',
              parameters: {
                type: 'object',
                properties: {
                  title: { type: 'string', description: '梗名（词库里的标题，需精确一致）' },
                  addition: { type: 'string', description: '要追加的 Markdown 段落' },
                  reason: { type: 'string', description: '为什么补（1–2000 字）' },
                  section: { type: 'string', description: '追加到哪个小节，默认「用法」' },
                },
                required: ['title', 'addition', 'reason'],
                additionalProperties: false,
              },
              output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: String(value ?? '') }] },
              async execute(args) {
                const r = await submitFeedback(core.dataDir, args ?? {});
                if (!r.ok) return `没提交上：${r.error}`;
                return `提交好了，梗维基已收下（请求号 ${r.requestId}）。会先经过审核，结果不一定马上出来。`;
              },
            }));
          }
        } catch (err) {
          core.log(`[knowledge] tool registration skipped: ${String(err?.message ?? err)}`);
        }
      }
      return () => {
        for (const dispose of toolDisposers.splice(0).reverse()) { try { dispose?.(); } catch {} }
        try { db?.close(); } catch {}
        db = null;
        nameIndex = new Map();
        core.knowledge = null;
      };
    },
    status(core) {
      if (core.config.modules?.knowledge?.enabled === false) return { state: 'disabled', entries: 0 };
      if (error) return { state: 'error', entries: 0, error };
      return {
        state: count ? 'ready' : 'pending',
        entries: count,
        source: dbPath,
        detail: count ? '词库已加载，可查询、自动预查并提交反馈。' : '尚未导入梗百科词库。',
      };
    },
  };
}
