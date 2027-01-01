import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

function json(value) {
  try { return JSON.stringify(value ?? null); } catch { return 'null'; }
}

function parse(value, fallback = null) {
  try { return JSON.parse(value); } catch { return fallback; }
}

export function createStateStore(file) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  let closed = false;
  db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON;');
  db.exec(`
    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      dedupe_key TEXT NOT NULL UNIQUE,
      key TEXT NOT NULL,
      message_id TEXT,
      payload TEXT,
      state TEXT NOT NULL DEFAULT 'received',
      attempts INTEGER NOT NULL DEFAULT 0,
      error TEXT,
      next_at INTEGER,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_messages_state ON messages(state, next_at, id);
    CREATE TABLE IF NOT EXISTS outbox (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      idempotency_key TEXT NOT NULL UNIQUE,
      key TEXT NOT NULL,
      kind TEXT NOT NULL,
      payload TEXT,
      state TEXT NOT NULL DEFAULT 'queued',
      attempts INTEGER NOT NULL DEFAULT 0,
      error TEXT,
      external_id TEXT,
      next_at INTEGER,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_outbox_state ON outbox(state, next_at, id);
    CREATE TABLE IF NOT EXISTS conversations (
      key TEXT PRIMARY KEY,
      session_id TEXT,
      preset TEXT,
      last_turn INTEGER,
      data TEXT,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS kv (
      key TEXT PRIMARY KEY,
      value TEXT,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      at INTEGER NOT NULL,
      type TEXT NOT NULL,
      data TEXT
    );
    CREATE TABLE IF NOT EXISTS usage_daily (
      day TEXT NOT NULL,
      scope TEXT NOT NULL,
      cost REAL NOT NULL DEFAULT 0,
      tokens INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (day, scope)
    );
  `);

  const insertMessageStmt = db.prepare(`
    INSERT OR IGNORE INTO messages (dedupe_key, key, message_id, payload, state, created_at, updated_at)
    VALUES (?, ?, ?, ?, 'received', ?, ?)
  `);
  const getMessageStmt = db.prepare('SELECT * FROM messages WHERE dedupe_key = ?');
  const getMessageByIdStmt = db.prepare('SELECT * FROM messages WHERE id = ?');
  const updateMessageStmt = db.prepare('UPDATE messages SET state = ?, attempts = ?, error = ?, next_at = ?, updated_at = ? WHERE id = ?');
  const listMessageStmt = db.prepare('SELECT * FROM messages WHERE state = ? ORDER BY id LIMIT ?');
  const listDueMessageStmt = db.prepare("SELECT * FROM messages WHERE state = 'received' AND (next_at IS NULL OR next_at <= ?) ORDER BY id LIMIT ?");
  const listMessageByKeyStmt = db.prepare('SELECT * FROM messages WHERE key = ? ORDER BY id DESC LIMIT ?');
  const insertOutboxStmt = db.prepare(`
    INSERT OR IGNORE INTO outbox (idempotency_key, key, kind, payload, state, created_at, updated_at)
    VALUES (?, ?, ?, ?, 'queued', ?, ?)
  `);
  const getOutboxStmt = db.prepare('SELECT * FROM outbox WHERE idempotency_key = ?');
  const getOutboxByIdStmt = db.prepare('SELECT * FROM outbox WHERE id = ?');
  const updateOutboxStmt = db.prepare('UPDATE outbox SET state = ?, attempts = ?, error = ?, external_id = ?, next_at = ?, updated_at = ? WHERE id = ?');
  // 最近优先：调用方要的是「最近发出/最近入队」的消息，不是最早那批。
  const listOutboxStmt = db.prepare('SELECT * FROM outbox WHERE state = ? ORDER BY id DESC LIMIT ?');
  const listOutboxByKeyStmt = db.prepare('SELECT * FROM outbox WHERE key = ? AND state = ? ORDER BY id DESC LIMIT ?');
  const listDueOutboxStmt = db.prepare("SELECT * FROM outbox WHERE state = 'queued' AND (next_at IS NULL OR next_at <= ?) ORDER BY id LIMIT ?");
  const listOutboxForInboxStmt = db.prepare("SELECT * FROM outbox WHERE json_extract(payload, '$.inboxId') = ? ORDER BY id");
  const deferOutboxAfterStmt = db.prepare("UPDATE outbox SET next_at = CASE WHEN next_at IS NULL OR next_at < ? THEN ? ELSE next_at END, updated_at = ? WHERE key = ? AND id > ? AND state = 'queued'");
  const kvGetStmt = db.prepare('SELECT value FROM kv WHERE key = ?');
  const kvSetStmt = db.prepare('INSERT INTO kv (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at');
  const convGetStmt = db.prepare('SELECT * FROM conversations WHERE key = ?');
  const convGetBySessionStmt = db.prepare('SELECT * FROM conversations WHERE session_id = ?');
  const convSetStmt = db.prepare('INSERT INTO conversations (key, session_id, preset, last_turn, data, updated_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(key) DO UPDATE SET session_id = excluded.session_id, preset = excluded.preset, last_turn = excluded.last_turn, data = excluded.data, updated_at = excluded.updated_at');
  const eventStmt = db.prepare('INSERT INTO events (at, type, data) VALUES (?, ?, ?)');
  const pruneEventsStmt = db.prepare('DELETE FROM events WHERE at < ?');
  const usageStmt = db.prepare('INSERT INTO usage_daily (day, scope, cost, tokens) VALUES (?, ?, ?, ?) ON CONFLICT(day, scope) DO UPDATE SET cost = cost + excluded.cost, tokens = tokens + excluded.tokens');
  const usageGetStmt = db.prepare('SELECT day, scope, cost, tokens FROM usage_daily WHERE day = ? ORDER BY scope');

  return {
    db,
    insertInbox({ dedupeKey, key, messageId = '', payload = {}, at = Date.now() }) {
      const result = insertMessageStmt.run(dedupeKey, key, String(messageId ?? ''), json(payload), at, at);
      const row = getMessageStmt.get(dedupeKey);
      return { inserted: result.changes > 0, id: row?.id, row };
    },
    getInbox(id) {
      return getMessageByIdStmt.get(id) ?? null;
    },
    updateInbox(id, { state, attempts, error = null, nextAt = null, at = Date.now() }) {
      const current = getMessageByIdStmt.get(id);
      const nextAttempts = attempts === undefined ? (Number(current?.attempts) || 0) : attempts;
      updateMessageStmt.run(state, nextAttempts, error, nextAt, at, id);
      return getMessageByIdStmt.get(id) ?? null;
    },
    listInbox(state = 'received', limit = 100) {
      return listMessageStmt.all(state, limit);
    },
    listDueInbox(at = Date.now(), limit = 1) {
      return listDueMessageStmt.all(at, limit);
    },
    listInboxByKey(key, limit = 50) {
      return listMessageByKeyStmt.all(key, Math.max(1, Math.min(500, Number(limit) || 50)));
    },
    enqueueOutbox({ idempotencyKey, key, kind, payload = {}, at = Date.now() }) {
      const result = insertOutboxStmt.run(idempotencyKey, key, kind, json(payload), at, at);
      const row = getOutboxStmt.get(idempotencyKey);
      return { inserted: result.changes > 0, id: row?.id, row };
    },
    getOutbox(id) {
      return getOutboxByIdStmt.get(id) ?? null;
    },
    updateOutbox(id, { state, attempts, error = null, externalId = null, nextAt = null, at = Date.now() }) {
      const current = getOutboxByIdStmt.get(id);
      const nextAttempts = attempts === undefined ? (Number(current?.attempts) || 0) : attempts;
      updateOutboxStmt.run(state, nextAttempts, error, externalId, nextAt, at, id);
      return getOutboxByIdStmt.get(id) ?? null;
    },
    listOutbox(state = 'queued', limit = 100) {
      return listOutboxStmt.all(state, limit);
    },
    listOutboxByKey(key, state = 'sent', limit = 200) {
      return listOutboxByKeyStmt.all(key, state, Math.max(1, Math.min(1000, Number(limit) || 200)));
    },
    listDueOutbox(at = Date.now(), limit = 100) {
      return listDueOutboxStmt.all(at, limit);
    },
    listOutboxForInbox(inboxId) {
      return listOutboxForInboxStmt.all(Number(inboxId));
    },
    deferOutboxAfter(key, afterId, nextAt, at = Date.now()) {
      deferOutboxAfterStmt.run(nextAt, nextAt, at, key, afterId);
    },
    kvGet(key, fallback = null) {
      const row = kvGetStmt.get(key);
      return row ? parse(row.value, fallback) : fallback;
    },
    kvSet(key, value, at = Date.now()) {
      kvSetStmt.run(key, json(value), at);
      return value;
    },
    getConversation(key) {
      const row = convGetStmt.get(key);
      return row ? {
        key: row.key,
        sessionId: row.session_id,
        preset: row.preset,
        lastTurn: row.last_turn,
        data: parse(row.data, {}),
        updatedAt: row.updated_at,
      } : null;
    },
    getConversationBySession(sessionId) {
      const row = convGetBySessionStmt.get(sessionId);
      return row ? {
        key: row.key,
        sessionId: row.session_id,
        preset: row.preset,
        lastTurn: row.last_turn,
        data: parse(row.data, {}),
        updatedAt: row.updated_at,
      } : null;
    },
    listConversations() {
      return db.prepare('SELECT key, session_id, preset, last_turn, updated_at FROM conversations').all().map((row) => ({
        key: row.key,
        sessionId: row.session_id,
        preset: row.preset,
        lastTurn: row.last_turn,
        updatedAt: row.updated_at,
      }));
    },
    setConversation(key, value = {}) {
      const at = value.updatedAt ?? Date.now();
      convSetStmt.run(key, value.sessionId ?? null, value.preset ?? null, value.lastTurn ?? null, json(value.data ?? {}), at);
      return this.getConversation(key);
    },
    appendEvent(type, data = {}, at = Date.now()) {
      eventStmt.run(at, type, json(data));
    },
    pruneEvents(beforeAt) {
      pruneEventsStmt.run(Number(beforeAt) || 0);
    },
    recordUsage(day, scope, cost, tokens) {
      usageStmt.run(day, scope, Number(cost) || 0, Math.round(Number(tokens) || 0));
    },
    usageForDay(day) {
      return usageGetStmt.all(day);
    },
    counts() {
      const inbox = db.prepare('SELECT COUNT(*) AS n FROM messages').get()?.n ?? 0;
      const outbox = db.prepare('SELECT COUNT(*) AS n FROM outbox').get()?.n ?? 0;
      const queued = db.prepare("SELECT COUNT(*) AS n FROM outbox WHERE state = 'queued'").get()?.n ?? 0;
      const received = db.prepare("SELECT COUNT(*) AS n FROM messages WHERE state = 'received'").get()?.n ?? 0;
      return { inbox, outbox, queuedOutbox: queued, receivedInbox: received };
    },
    get closed() { return closed; },
    close() {
      if (closed) return;
      try { db.close(); closed = true; } catch {}
    },
  };
}
