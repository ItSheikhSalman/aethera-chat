import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// A bot failure cannot throw into signaling's event loop. There is deliberately
// no automatic respawn: a failed send or crash lease requires reconciliation.
export function createBotWorker({ env = process.env, spawn = fork, shutdownMs = 10000, report = () => {} } = {}) {
  let child, closing, finished, resolveFinished, started = false, status = 'disabled';
  const setStatus = value => { status = value; report(value); };
  return {
    status: () => status,
    start() {
      if (started || closing) return;
      started = true;
      finished = new Promise(resolve => { resolveFinished = resolve; });
      setStatus('starting');
      try {
        child = spawn(fileURLToPath(new URL(env.MUVLK_BOT_OWNER_CONTROL_ENABLED === '1' ? '../whatsapp-bot/ownerWorker.mjs' : '../whatsapp-bot/worker.mjs', import.meta.url)), [], {
          env, windowsHide: true, execArgv: ['--max-old-space-size=128'],
          // Never forward account details, QR codes or raw worker exceptions.
          stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
        });
        child.on('message', message => {
          if (!closing && message?.type === 'ready') setStatus('running');
          if (!closing && message?.type === 'blocked') setStatus('blocked');
        });
        child.once('error', () => { setStatus('blocked'); resolveFinished(); });
        child.once('exit', () => { setStatus(closing ? 'stopped' : 'blocked'); resolveFinished(); });
      } catch { setStatus('blocked'); resolveFinished(); }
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
}
