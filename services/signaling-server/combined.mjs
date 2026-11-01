import { createSignalingServer } from './server.js';
import { createBotRoutes } from './botRoutes.mjs';

let runtime, state, signaling;
async function stopBot() {
  if (runtime) await runtime.stop();
  if (state) await state.release();
}
try {
  if (!['0', '1', undefined].includes(process.env.MUVLK_BOT_ENABLED)) throw new Error('Invalid bot setting.');
  if (process.env.MUVLK_BOT_ENABLED === '1') {
    const { acquireBotState } = await import('../whatsapp-bot/stateGuard.mjs');
    state = await acquireBotState();
    Object.assign(process.env, state.overrides);
    const { createBotRuntime } = await import('../whatsapp-bot/runtime.mjs');
    runtime = createBotRuntime({ basePath: '/bot', probeStorage: state.probe, monitorEnabled: true });
    await runtime.start();
  }
  signaling = createSignalingServer({ handleHttp: createBotRoutes({ runtime, healthToken: process.env.WHATSAPP_HEALTH_TOKEN }), beforeClose: stopBot });
  signaling.httpServer.once('error', () => {
    console.error('[Muvlk] Public listener failed.');
    void signaling.close().finally(() => { process.exitCode = 1; });
  });
} catch {
  console.error('[Muvlk] Startup refused. Verify protected storage, restore receipt, secrets and deployment configuration.');
  await stopBot().catch(() => {}); process.exitCode = 1;
}
