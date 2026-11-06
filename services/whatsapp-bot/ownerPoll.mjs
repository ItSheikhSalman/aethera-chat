export function createOwnerPoll({ exchange, controller, blocked, schedule = setTimeout, cancel = clearTimeout } = {}) {
  let timer, stopped = true, running, failures = 0, completed = null, ok = false;
  async function poll() {
    if (stopped) return;
    let delay = 15000;
    try {
      const input = await exchange({ ...controller.status(), completed, ok });
      if (stopped) return;
      failures = 0; completed = null;
      if (input.command) {
        ok = await controller.execute(input.command, input.bridgeVerified);
        completed = input.command.id;
      }
      delay = controller.status().pairingId || completed ? 3000 : 15000;
    } catch (error) {
      if (stopped) return;
      if (error?.retryable) {
        // Preserve completion until acknowledged; never re-execute a command.
        delay = Math.min(5000 * 2 ** Math.min(failures++, 3), 30000);
      } else {
        stopped = true;
        await controller.stop().catch(() => {});
        blocked(error);
      }
    } finally {
      if (!stopped) timer = schedule(() => { running = poll(); }, delay);
    }
  }
  return {
    start() { if (!stopped || running) return; stopped = false; running = poll(); },
    async stop() { stopped = true; cancel(timer); await Promise.all([running, controller.stop()]); },
  };
}

export function retryablePollError() {
  const error = new Error('Connection service temporarily unavailable.');
  error.retryable = true;
  return error;
}
