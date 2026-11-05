import { createSignalingServer } from './server.js';
import { createBotRoutes } from './botRoutes.mjs';
import { createBotWorker } from './botWorker.mjs';

let worker, signaling;
try {
  if (!['0', '1', undefined].includes(process.env.MUVLK_BOT_ENABLED)) throw new Error('Invalid bot setting.');
  if (!['0', '1', undefined].includes(process.env.MUVLK_BOT_OWNER_CONTROL_ENABLED)) throw new Error('Invalid owner control setting.');
  if (process.env.MUVLK_BOT_ENABLED === '1' || process.env.MUVLK_BOT_OWNER_CONTROL_ENABLED === '1') {
    worker = createBotWorker({ report: status => {
      if (status === 'blocked') console.error('[Muvlk] Private bot unavailable; signaling remains active. Review protected state and operator logs.');
    } });
  }
  signaling = createSignalingServer({ handleHttp: createBotRoutes(), beforeClose: async () => { await worker?.stop(); } });
  signaling.httpServer.once('listening', () => { worker?.start(); });
  signaling.httpServer.once('error', () => {
    console.error('[Muvlk] Public listener failed.');
    void signaling.close().finally(() => { process.exitCode = 1; });
  });
} catch {
  console.error('[Muvlk] Startup refused. Verify protected storage, restore receipt, secrets and deployment configuration.');
  await worker?.stop().catch(() => {}); process.exitCode = 1;
}
