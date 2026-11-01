import { runtimeConfig } from './runtimeConfig.mjs';
const { port, host } = runtimeConfig();
let state;
if (process.env.NODE_ENV === 'production' || process.env.RENDER || process.env.MUVLK_BOT_STATE_DIR) {
  try {
    const { acquireBotState } = await import('./stateGuard.mjs');
    state = await acquireBotState(); Object.assign(process.env, state.overrides);
  } catch {
    console.error('[Muvlk bot] Startup refused: verified persistent state and billing storage are required.');
    process.exit(1);
  }
}
const { createBotRuntime } = await import('./runtime.mjs');
let runtime;
try { runtime = createBotRuntime(state ? { probeStorage: state.probe } : {}); }
catch { await state?.release(); console.error('[Muvlk bot] Runtime configuration failed.'); process.exit(1); }
let stopping = false;
async function stop(code = 0) {
  if (stopping) return; stopping = true;
  const deadline = setTimeout(() => process.exit(1), 15000); deadline.unref();
  runtime.server.close(); runtime.server.closeIdleConnections();
  try { await runtime.stop(); await state?.release(); process.exitCode = code; }
  catch { process.exitCode = 1; }
  finally { clearTimeout(deadline); runtime.server.closeAllConnections(); }
}
runtime.server.once('error', () => { console.error('[Muvlk bot] Control server could not start.'); void stop(1); });
runtime.server.listen(port, host, () => {
  console.log('[Muvlk bot] Administrator control server listening.');
  void runtime.start().catch(() => { console.error('[Muvlk bot] Startup failed.'); void stop(1); });
});
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => { void stop(); });
