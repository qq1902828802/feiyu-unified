import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SETTINGS_TABS } from '../lib/settings-schema.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const client = fs.readFileSync(path.join(root, 'client.js'), 'utf8');
const host = fs.readFileSync(path.join(root, 'index.js'), 'utf8');
const patch = fs.readFileSync(path.join(root, 'cordis.patch.yml'), 'utf8');

for (const label of ['概览', '角色', 'QQ', '语音', '桌宠', 'B站', 'Token 额度', '观看历史', '记忆', '全部参数', '诊断', '日记', '豆包']) {
  assert.ok(SETTINGS_TABS.some((t) => t.label === label), `settings tab missing: ${label}`);
}
const schemaText = fs.readFileSync(path.join(root, 'lib/settings-schema.js'), 'utf8');
for (const label of ['管理员与白名单', '唤醒、潜水与补历史', '鱼群保护', 'Token 防爆破', '全部参数', '高级设置', '外部运行', '一键检查全部', '一键拉起全部']) {
  assert.ok(client.includes(label) || schemaText.includes(label), `settings section missing: ${label}`);
}
assert.ok(client.includes('settings.section'), 'settings section registration missing');
assert.ok(client.includes('shell.overlay') && client.includes('PetOverlay'), 'pet overlay registration missing');
assert.ok(client.includes('SurfCore 一体版'), 'visible plugin title missing');
assert.ok(client.includes('/settings') && client.includes('保存配置'), 'settings editor missing');
assert.ok(client.includes('保存后将重新连接 SnowLuma 消息通道（WebSocket），当前正在进行的 QQ 回复会被打断。'), 'connection reconnect confirmation missing');
assert.ok(client.includes('人格卡版本') && client.includes('另存当前为新预设'), 'persona preset switcher missing');
assert.ok(client.includes('modelSyncPickedRef.current'), 'model sync picked state ref missing');
assert.ok(!client.includes('setModelSyncPicked((prev) => ({ ...prev, [t.id]: e.target.checked }))'), 'model sync checkbox must capture checked value before state update');
assert.ok(!client.includes('情绪状态机、语气注入'), 'diary tab should not expose mood state');
for (const label of ['唱歌音量', '说话语音音量', 'scu-volume-range', 'AudioContext', '/voice/volume', '/sing/volume', 'setTargetAtTime']) {
  assert.ok(client.includes(label), `volume slider implementation missing: ${label}`);
}
assert.ok(host.includes("export const inject = ['webServer', 'connection', 'sessionController', 'tools', 'workingDirectory', 'agentDefaultModel', 'credentials', 'llm', 'commands', 'workspaceController']"), 'host injection missing');
assert.ok(patch.includes('surfcore-unified') && patch.includes('@local/surfcore-unified'), 'bundle patch missing');
assert.ok(!host.includes('bridge.js') && !host.includes('3100'), 'host must not depend on old bridge');
console.log('client/host contract test OK');
