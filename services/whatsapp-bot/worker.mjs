// Private child of the combined service. No TCP server or pairing endpoint.
let state, runtime, closing, stopRequested = false, finishStartup;
const startupFinished = new Promise(resolve => { finishStartup = resolve; });
async function stop(code = 0) {
  stopRequested = true;
  if (closing) return closing;
  closing = (async () => {
    const deadline = setTimeout(() => process.exit(1), 12000); deadline.unref();
    try { await startupFinished; await runtime?.stop(); await state?.release(); process.exitCode = code; }
    catch { process.exitCode = 1; }
    finally { clearTimeout(deadline); if (process.connected) process.disconnect(); }
  })();
  return closing;
}
process.on('message', message => { if (message?.type === 'stop') void stop(); });
process.once('disconnect', () => { void stop(); });
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => { void stop(); });
let failed = false;
try {
  const { acquireBotState } = await import('./stateGuard.mjs');
  state = await acquireBotState(process.env, { background: true, onFailure:()=>{ void stop(1); } });
  if (!stopRequested && process.connected) {
    Object.assign(process.env, state.overrides);
    const { createBotRuntime } = await import('./runtime.mjs');
    if (!stopRequested && process.connected) {
      runtime = createBotRuntime({ controlEnabled: false, probeStorage: state.probe, monitorEnabled: true, remoteState:state.remoteState });
      await runtime.start();
      if (!stopRequested && process.connected) process.send({ type: 'ready' }, () => {});
    }
  } else stopRequested = true;
} catch {
  failed = true;
  if (process.connected) process.send({ type: 'blocked' }, () => {});
} finally { finishStartup(); }
if (failed || stopRequested) await stop(failed ? 1 : 0);
