export function createBotMonitor({ inspect, probeStorage, worker, recover, now = Date.now,
  schedule = setTimeout, cancel = clearTimeout, intervalMs = 300000, maxRecoveryAttempts = 5 } = {}) {
  if (!Number.isInteger(intervalMs) || intervalMs < 1000 || intervalMs > 3600000) throw new Error('Invalid bot monitor interval.');
  if (!Number.isInteger(maxRecoveryAttempts) || maxRecoveryAttempts < 0 || maxRecoveryAttempts > 10) throw new Error('Invalid recovery budget.');
  let timer, stopped = true, checking = false, attempts = 0, nextRecoveryAt = 0;
  let lastConnectedAt = null, lastEventAt = null, eventStartedAt = null, lastCheckAt = null;
  let snapshot = { status: 'initializing', initialized: false, authentication: 'unknown', connected: false,
    lastConnectedAt, lastAuthorizedEventAt: lastEventAt, billingReady: false, queue: { pending: 0, uncertain: 0 },
    storageAvailable: false, diagnostics: [], recoveryAttempts: 0 };
  function plan() { if (!stopped) { timer = schedule(() => { void check().finally(plan); }, intervalMs); timer?.unref?.(); } }
  async function check() {
    if (checking || stopped) return;
    checking = true;
    try {
      const storageAvailable = await probeStorage().catch(() => false);
      if (stopped) return;
      const state = inspect(), billing = worker();
      const at = now(); lastCheckAt = at;
      if (state.connected) { attempts = 0; nextRecoveryAt = 0; lastConnectedAt ??= at; }
      const authentication = state.authentication || (state.connected ? 'authenticated' : state.state === 'pairing' ? 'pairing-required' : 'unknown');
      const diagnostics = [];
      if (!storageAvailable) diagnostics.push('storage-unavailable');
      if (authentication === 'expired') diagnostics.push('authentication-expired');
      if (authentication === 'blocked') diagnostics.push('account-blocked');
      if (eventStartedAt !== null && at - eventStartedAt > 120000) diagnostics.push('event-processing-stalled');
      if (billing.running && at - billing.startedAt > 60000) diagnostics.push('billing-worker-stalled');
      if (billing.uncertain) diagnostics.push('delivery-reconciliation-required');
      if (billing.lastError) diagnostics.push('billing-worker-error');
      const mayRecover = storageAvailable && !state.connected && state.recoverable && !state.retryPending && state.state === 'disconnected' &&
        !['expired', 'blocked', 'pairing-required'].includes(authentication) && !diagnostics.includes('event-processing-stalled');
      if (!stopped && mayRecover && attempts < maxRecoveryAttempts && at >= nextRecoveryAt) {
        attempts++; nextRecoveryAt = at + Math.min(intervalMs * 2 ** (attempts - 1), 3600000);
        try { await recover(); } catch { diagnostics.push('recovery-failed'); }
      }
      if (stopped) return;
      if (attempts >= maxRecoveryAttempts) diagnostics.push('recovery-budget-exhausted');
      const ready = storageAvailable && state.connected && !diagnostics.length;
      snapshot = { status: ready ? 'ready' : 'degraded', initialized: true, authentication, connected: Boolean(state.connected),
        lastConnectedAt, lastAuthorizedEventAt: lastEventAt, lastCheckAt, billingReady: ready,
        queue: { pending: Number(billing.pending) || 0, uncertain: Number(billing.uncertain) || 0 },
        storageAvailable, diagnostics, recoveryAttempts: attempts };
    } catch {
      snapshot = { ...snapshot, status: 'degraded', billingReady: false, diagnostics: ['monitor-check-failed'] };
    } finally { checking = false; }
  }
  return {
    start() { if (!stopped) return; stopped = false; void check().finally(plan); },
    stop() { stopped = true; cancel(timer); snapshot = { ...snapshot, status: 'stopped', billingReady: false }; },
    check,
    health: () => structuredClone(snapshot),
    connected() { lastConnectedAt = now(); attempts = 0; nextRecoveryAt = 0; },
    eventStarted() { eventStartedAt = now(); },
    eventFinished(success) { eventStartedAt = null; if (success) lastEventAt = now(); },
  };
}
