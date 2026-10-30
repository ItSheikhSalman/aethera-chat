import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runtimeConfig } from './runtimeConfig.mjs';

test('Hosted bot uses platform PORT, public bind and validated HTTPS origin', () => {
  assert.deepEqual(runtimeConfig({}), { port: 3001, host: '127.0.0.1', publicOrigin: null });
  assert.deepEqual(runtimeConfig({ PORT: '10000', WHATSAPP_PORT: '3001', RENDER_EXTERNAL_URL: 'https://bot.onrender.com' }), { port: 10000, host: '0.0.0.0', publicOrigin: 'https://bot.onrender.com' });
  assert.equal(runtimeConfig({ PORT: '8080', WHATSAPP_HOST: '127.0.0.1', WHATSAPP_CONTROL_ORIGIN: 'https://admin.example.com', RENDER_EXTERNAL_URL: 'https://bot.onrender.com' }).publicOrigin, 'https://admin.example.com');
  for (const PORT of ['0', '-1', '65536', '8080x', 'NaN']) assert.throws(() => runtimeConfig({ PORT }), /valid TCP port/);
  for (const WHATSAPP_CONTROL_ORIGIN of ['http://remote.example.com', 'https://user:pass@example.com', 'https://example.com/admin', 'https://example.com/?token=x']) assert.throws(() => runtimeConfig({ WHATSAPP_CONTROL_ORIGIN }), /HTTPS origin/);
});
