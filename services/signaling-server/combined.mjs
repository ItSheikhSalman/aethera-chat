import { createSignalingServer } from './server.js';
import { createBotRoutes } from './botRoutes.mjs';
import { createBotWorker } from './botWorker.mjs';

let worker, signaling;
try {
  worker = createBotWorker({ report: (status, reason) => {
    if (status === 'blocked') console.error('[Muvlk] Private bot unavailable (' + reason + '); signaling remains active. Check the website/worker bridge settings.');
  } });
  signaling = createSignalingServer({ handleHttp: createBotRoutes({ worker }), beforeClose: async () => { await worker?.stop(); } });
  signaling.httpServer.once('listening', () => { worker?.start(); });
  signaling.httpServer.once('error', () => {
    console.error('[Muvlk] Public listener failed.');
    void signaling.close().finally(() => { process.exitCode = 1; });
  });
} catch {
  console.error('[Muvlk] Startup refused. Check the listener and bot connection configuration.');
  await worker?.stop().catch(() => {}); process.exitCode = 1;
}
