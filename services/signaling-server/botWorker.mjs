import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { WORKER_REASONS } from '../whatsapp-bot/ownerChannel.mjs';

// A bot failure cannot throw into signaling's event loop. There is deliberately
// no automatic respawn: a failed send or crash lease requires reconciliation.
export function createBotWorker({ env = process.env, spawn = fork, shutdownMs = 10000, report = () => {} } = {}) {
  let child, closing, finished, resolveFinished, started = false, exited = false, status = 'disabled', reason = '';
  const setStatus = (value, detail = '') => { status = value; reason = WORKER_REASONS.includes(detail) ? detail : ''; report(value, reason); };
  const worker = {
    status: () => status,
    diagnostic: () => ({ state: status, reason }),
    wake() {
      if (closing) return worker.diagnostic();
      const previousReason = reason;
      // Only an authenticated owner wake may restart an exited worker. Stored
      // leases and delivered commands still prevent uncertain work from replaying.
      if (exited) { started = false; child = undefined; }
      worker.start();
      return { ...worker.diagnostic(), reason: reason || previousReason };
    },
    start() {
      if (started || closing) return;
      started = true;
      exited = false;
      finished = new Promise(resolve => { resolveFinished = resolve; });
      setStatus('starting');
      try {
        child = spawn(fileURLToPath(new URL('../whatsapp-bot/ownerWorker.mjs', import.meta.url)), [], {
          env, windowsHide: true, execArgv: ['--max-old-space-size=128'],
          // Never forward account details, QR codes or raw worker exceptions.
          stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
        });
        const spawned = child, finish = resolveFinished;
        child.on('message', message => {
          if (child !== spawned) return;
          if (!closing && message?.type === 'ready') setStatus('running');
          if (!closing && message?.type === 'blocked') setStatus('blocked', message.reason);
        });
        child.once('error', () => { if (child !== spawned) return; exited = !spawned.pid; setStatus('blocked', 'WORKER_START_FAILED'); if (exited) finish(); });
        child.once('exit', () => { if (child !== spawned) return; exited = true; setStatus(closing ? 'stopped' : 'blocked', closing ? '' : reason || 'WORKER_EXITED'); finish(); });
      } catch { exited = true; setStatus('blocked', 'WORKER_START_FAILED'); resolveFinished(); }
    },
    stop() {
      if (closing) return closing;
      closing = (async () => {
        if (!child) return;
        if (child.connected) child.send({ type: 'stop' }, () => {});
        let deadline;
        try {
          const drained = await Promise.race([finished.then(() => true), new Promise(resolve => { deadline = setTimeout(() => resolve(false), shutdownMs); })]);
          if (!drained) {
            // Kill only this owned worker. Its unreleased lease remains intact.
            child.kill('SIGKILL');
            await finished;
          }
        } finally { clearTimeout(deadline); }
      })();
      return closing;
    },
  };
  return worker;
}
