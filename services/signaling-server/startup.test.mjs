import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

async function refused(script, environment) {
  const child = spawn(process.execPath, [fileURLToPath(new URL('../../' + script, import.meta.url))], { env: { ...process.env, ...environment }, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  let output = ''; for (const stream of [child.stdout, child.stderr]) stream.on('data', data => { output += data; });
  const timeout = setTimeout(() => child.kill(), 5000);
  const code = await new Promise((resolve, reject) => { child.once('error', reject); child.once('exit', resolve); });
  clearTimeout(timeout); assert.equal(code, 1); assert.match(output, /Startup refused/); assert(!output.includes('Listening'));
}
test('Production combined and standalone bot refuse ephemeral/unverified state before listening', async () => {
  const environment = { NODE_ENV: 'production', RENDER: 'true', MUVLK_BOT_ENABLED: '1', MUVLK_BOT_STATE_DIR: '', MUVLK_BOT_STORAGE_POLICY: '', WHATSAPP_STATE_SECRET: 'DO-NOT-PRINT-THIS' };
  await refused('services/signaling-server/combined.mjs', environment);
  await refused('services/whatsapp-bot/server.mjs', environment);
});
