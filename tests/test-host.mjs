import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { apply, name, inject } from '../index.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'surfcore-unified-host-'));
try {
  const dataDir = path.join(tmp, 'data');
  fs.mkdirSync(dataDir, { recursive: true });
  fs.writeFileSync(path.join(dataDir, 'config.json'), JSON.stringify({ modules: { qq: { enabled: false } } }), 'utf8');
  const routes = [];
  const cleanups = [];
  const ctx = {
    webServer: { register(route) { routes.push(route); return () => {}; } },
    connection: { requestRejection: () => false },
    sessionController: { inspect: async () => ({}), create: async () => ({}), prompt: async () => ({ accepted: true }) },
    on() { return () => {}; },
    get(name) {
      if (name === 'connection') return this.connection;
      if (name === 'sessionController') return this.sessionController;
      return undefined;
    },
    effect(fn) { cleanups.push(fn() ?? (() => {})); return () => {}; },
  };
  const core = apply(ctx, { dataDir });
  await core.ready;
  assert.equal(name, 'surfcore-unified');
  assert.deepEqual(inject, ['webServer', 'connection', 'sessionController', 'tools', 'workingDirectory', 'agentDefaultModel', 'credentials', 'llm', 'commands', 'workspaceController']);
  assert.equal(routes.length, 4);
  assert.ok(routes.some((route) => route.path === '/dsh-surfcore-unified/api'));
  assert.ok(routes.some((route) => route.path === '/dsh-surfcore-unified/pet-client.js'));
  assert.equal(routes.find((route) => route.path === '/dsh-surfcore-unified/api').auth, 'required', 'control API must require authentication');
  for (const petPath of ['/dsh-surfcore-unified/api/pet/chat', '/dsh-surfcore-unified/api/pet/voice/transcribe']) {
    const route = routes.find((r) => r.path === petPath);
    assert.ok(route, `missing pet voice route ${petPath}`);
    assert.equal(route.kind, 'exact');
    assert.equal(route.auth, 'anonymous', `${petPath} must be reachable by the pet Electron helper without DSH cookie`);
  }
  assert.equal(core.status().started, true);
  assert.equal(core.status().modules.length, 9);
  assert.equal(core.status().modules.find((m) => m.id === 'qq').state, 'disabled');
  assert.equal(core.status().modules.find((m) => m.id === 'diary').state, 'pending');
  for (const cleanup of cleanups) cleanup();
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(core.state.closed, true, 'disposing the plugin must close unified state');
  console.log('host apply/cleanup test OK');
} finally {
  try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); } catch {}
}
