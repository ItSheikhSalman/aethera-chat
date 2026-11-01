import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { randomBytes } from 'node:crypto';

const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'muvlk-runtime-'));
process.env.MUVLK_BOT_SETTINGS_FILE = path.join(folder, 'settings.json');
process.env.WHATSAPP_PASSWORD_FILE = path.join(folder, 'password.txt');
process.env.WHATSAPP_CONTROL_PASSWORD = randomBytes(32).toString('hex');
process.env.WHATSAPP_STATE_SECRET = randomBytes(32).toString('hex');
delete process.env.RENDER_EXTERNAL_URL;
delete process.env.WHATSAPP_CONTROL_ORIGIN;
const { createBotRuntime } = await import('./runtime.mjs');
const connectionFactory = () => ({ status: () => ({ connected: false, state: 'disconnected' }), connect: () => assert.fail('No real account connection'),
  disconnect() {}, drain: async () => {}, setError() {}, sendContent: () => assert.fail('No message delivery'), send: () => assert.fail('No message delivery') });

test('Runtime starts once, prevents duplicate instances and shuts down without account traffic', async () => {
  const runtime = createBotRuntime({ connectionFactory, probeStorage: async () => true, monitorEnabled: true });
  assert.throws(() => createBotRuntime({ connectionFactory }), /one bot runtime/);
  await runtime.start(); await runtime.start(); await new Promise(resolve => setImmediate(resolve));
  assert.equal(runtime.health().initialized, true); assert.equal(runtime.health().connected, false);
  await runtime.stop(); await runtime.stop(); assert.equal(runtime.health().status, 'stopped');
  const restarted = createBotRuntime({ connectionFactory, probeStorage: async () => true }); await restarted.start(); await restarted.stop();
});
test('Runtime fails closed on missing durable storage and releases singleton after cleanup', async () => {
  const runtime = createBotRuntime({ connectionFactory, probeStorage: async () => false });
  await assert.rejects(runtime.start(), /storage/); await runtime.stop();
});
