import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { test } from 'node:test';
import { availablePort, prepareLocalSettings } from './local-bootstrap.mjs';

test('A live wildcard listener is never mistaken for an available local port', async () => {
  const server = net.createServer(socket => socket.end());
  await new Promise(resolve => server.listen(0, '0.0.0.0', resolve));
  try {
    const occupied = server.address().port;
    if (occupied <= 65485) assert.notEqual(await availablePort(occupied), occupied);
  } finally { await new Promise(resolve => server.close(resolve)); }
});

test('Relocated startup creates independent local secrets once and preserves existing settings', () => {
  fs.mkdirSync('artifacts', { recursive: true });
  const root = fs.mkdtempSync(path.resolve('artifacts/local-settings-test-'));
  const file = prepareLocalSettings(root, 43101, 43102, {}), bytes = fs.readFileSync(file);
  const saved = JSON.parse(bytes);
  assert.equal(saved.autoConnect, false); assert.equal(saved.apiUrl, 'http://127.0.0.1:43101');
  assert.equal(saved.sessionSecret.length, 64); assert.equal(saved.bridgeSecret.length, 64);
  assert.notEqual(saved.sessionSecret, saved.bridgeSecret);
  prepareLocalSettings(root, 43201, 43202, {});
  assert.deepEqual(fs.readFileSync(file), bytes);
});
