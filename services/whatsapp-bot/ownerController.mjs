import { actionPayload } from '../../src/lib/owner/protocol.mjs';
import { botDatabaseOptions } from './remoteStore.mjs';
import { acquireRemoteBotState } from './remoteState.mjs';
import { verifyBotDatabaseConnection } from './verify-database-connection.mjs';
import { verifyRecoveryReceipt } from './ownerRecovery.mjs';
import { sanitizedStatus } from './ownerChannel.mjs';

export function checkedConfiguration(env, input) {
  const config = actionPayload('configure', input);
  const options = botDatabaseOptions(env), url = new URL(options.connectionString);
  if (env.MUVLK_BOT_SUPABASE_PROJECT_REF !== 'eurbslkwzxlluwgmwtjs' || url.hostname !== config.hostname ||
      config.botNumber !== env.WHATSAPP_BOT_NUMBER || config.adminNumber !== env.WHATSAPP_ADMIN_NUMBERS ||
      env.MUVLK_BOT_STORAGE_POLICY !== 'supabase-postgres-v1' || env.MUVLK_BILLING_DURABILITY_CONFIRMED !== '1') throw new Error('Configuration mismatch.');
  return config;
}
export function createOwnerBotController({ env = process.env, now = Date.now, database = verifyBotDatabaseConnection, acquire = acquireRemoteBotState,
  verifyRecovery = verifyRecoveryReceipt, connectionFactory, runtimeFactory, schedule = setTimeout, cancel = clearTimeout } = {}) {
  let state, connection, runtime, pairTimer, pairId = null, stopped = false, busy = false, poisoned = false;
  let status = sanitizedStatus({ error: 'CONFIGURATION_REQUIRED' });
  let verifiedConfig, verifiedAt = 0;
  let inFlight = Promise.resolve(), finishOperation, cleanup, finishing;
  async function stopActive() {
    if (cleanup) return cleanup;
    pairId = null; delete status.qr;
    cleanup = (async () => {
    await finishing;
    cancel(pairTimer); pairTimer = null;
    connection?.disconnect();
    await connection?.drain(); connection = null;
    await runtime?.stop(); runtime = null;
    await state?.release(); state = null;
    pairId = null; delete status.qr;
    status.connection = 'disconnected';
    })();
    try { await cleanup; } finally { cleanup = null; }
  }
  async function open(config, receipt) {
    const acquired = await acquire(env, { setup: true, onFailure: () => { poisoned = true; void stopActive().catch(()=>{}); status = sanitizedStatus({ connection: 'blocked', storage: 'blocked', error: 'STATE_UNAVAILABLE' }); } });
    state = acquired;
    if (stopped) throw new Error('Controller stopped.');
    const records = await state.snapshot();
    const recovery = verifyRecovery(receipt ? { ...env, MUVLK_BOT_RECOVERY_RECEIPT: receipt } : env, config, records, now());
    status.registered = acquired.registered; status.storage = 'verified'; status.recovery = recovery ? 'verified' : 'required';
    return recovery;
  }
  async function finishPairing(config) {
    if (finishing) return finishing;
    finishing = (async () => {
    cancel(pairTimer); pairTimer = null;
    try {
      connection.disconnect(); await connection.drain(); connection = null;
      const checked = await state.remoteState.loadAuth();
      const valid = checked.state.creds.registered === true && checked.state.creds.me?.id?.split('@')[0]?.split(':')[0] === config.botNumber;
      await checked.drain();
      if (!valid) throw new Error('Durable registered identity required.');
      await state.release(); state = null; pairId = null; delete status.qr;
      status.connection = 'disconnected'; status.registered = true; status.recovery = 'required'; status.error = 'RECOVERY_REQUIRED';
    } catch {
      poisoned = true; await state?.abandon?.().catch(()=>{}); state = null;
      pairId = null; delete status.qr; status.storage = 'blocked'; status.error = 'STATE_UNAVAILABLE';
    }
    })();
    try { await finishing; } finally { finishing = null; }
  }
  async function inspect(config, receipt) {
    if (connection || runtime || state) throw new Error('Stop before verifying.');
    status = sanitizedStatus({ connection: 'disconnected' });
    const checked = checkedConfiguration(env, config);
    try { await database(env, false); status.database = 'verified'; }
    catch { status.database = 'blocked'; status.error = 'DATABASE_UNAVAILABLE'; throw new Error('Database unavailable.'); }
    const recovery = await open(checked, receipt);
    status.canPair = recovery && !state.registered && env.MUVLK_BOT_WEB_PAIRING_APPROVED === '1';
    status.canRecover = recovery && state.registered && env.MUVLK_BOT_ENABLED === '1';
    status.error = recovery ? '' : 'RECOVERY_REQUIRED';
    verifiedConfig = JSON.stringify(checked); verifiedAt = now();
    await state.release(); state = null;
  }
  return {
    status() {
      const result = { ...status };
      if (connection) { const live = connection.status(); result.connection = live.state; if (live.qrImage) result.qr = live.qrImage; else delete result.qr; }
      if (runtime) result.connection = runtime.health().connected ? 'connected' : 'connecting';
      if (now() - verifiedAt > 5 * 60000 || busy || poisoned) { result.canPair = false; result.canRecover = false; }
      return { status: sanitizedStatus(result), pairingId: pairId };
    },
    async execute(command, bridgeVerified) {
      if (stopped || busy || poisoned || !command || command.expiresAt <= now() || command.expiresAt > now() + 90000) return false;
      busy = true;
      inFlight = new Promise(resolve => { finishOperation = resolve; });
      try {
        if (['cancel', 'disconnect'].includes(command.action)) { await stopActive(); status.canPair = false; status.canRecover = false; verifiedAt = 0; return true; }
        if (command.action === 'verify') { await inspect(command.config, command.receipt); return true; }
        if (!['connect', 'pair', 'recover'].includes(command.action) || !bridgeVerified || connection || runtime || state) throw new Error('Action refused.');
        // One owner approval performs the existing checks before opening a QR.
        // Pairing and registered recovery retain their separate release flags.
        if (command.action === 'connect') {
          if (env.MUVLK_BOT_WEB_PAIRING_APPROVED !== '1' && env.MUVLK_BOT_ENABLED !== '1') throw new Error('Connection refused.');
          await inspect(command.config, command.receipt);
          if (!(status.registered ? status.canRecover : status.canPair) || stopped || command.expiresAt <= now()) throw new Error('Connection prerequisites required.');
        }
        const action = command.action === 'connect' ? (status.registered ? 'recover' : 'pair') : command.action;
        const config = checkedConfiguration(env, command.config);
        if (verifiedConfig !== JSON.stringify(config) || now() - verifiedAt > 5 * 60000 || status.database !== 'verified') throw new Error('Verification expired.');
        if (!await open(config, command.receipt)) throw new Error('Recovery required.');
        if (action === 'pair') {
          if (state.registered || env.MUVLK_BOT_WEB_PAIRING_APPROVED !== '1') throw new Error('Pairing refused.');
          const factory = connectionFactory || (await import('./connection.mjs')).createWhatsAppConnection;
          const { default: pino } = await import('pino');
          if (stopped || command.expiresAt <= now()) throw new Error('Controller stopped or authorization expired.');
          pairId = command.id;
          connection = factory({ authDir: 'remote-auth-not-a-directory', logger: pino({ level: 'silent' }), loadAuth: state.remoteState.loadAuth,
            archiveAuth: async () => { throw new Error('Existing state must be preserved.'); }, onMessages: async () => {},
            onConnected: async client => {
              if (stopped || pairId !== command.id || command.expiresAt <= now()) throw new Error('Pairing authorization expired.');
              if (client.user?.id?.split('@')[0]?.split(':')[0] !== config.botNumber) { status.error = 'IDENTITY_MISMATCH'; throw new Error('Account mismatch.'); }
              // End auth-only pairing after connection processing has completed.
              schedule(() => { if (!stopped && pairId === command.id) void finishPairing(config); }, 0);
              return config.botNumber;
            },
          });
          pairTimer = schedule(() => { void stopActive().then(() => { status.error = 'PAIRING_EXPIRED'; }).catch(() => { poisoned = true; status.error = 'STATE_UNAVAILABLE'; }); }, command.expiresAt - now());
          connection.connect(); status.canPair = false; status.canRecover = false;
        } else {
          if (!state.registered || env.MUVLK_BOT_ENABLED !== '1') throw new Error('Recovery refused.');
          const factory = runtimeFactory || (await import('./runtime.mjs')).createBotRuntime;
          if (stopped || command.expiresAt <= now()) throw new Error('Controller stopped or authorization expired.');
          // Reuse the private runtime; a stopped setup snapshot is only enabled
          // in memory under this fresh owner approval and the release flag.
          const remoteState = { ...state.remoteState, settings: () => ({ ...state.remoteState.settings(), autoConnect: true }) };
          runtime = factory({ controlEnabled: false, monitorEnabled: true, probeStorage: state.probe, remoteState });
          await runtime.start(); status.canPair = false; status.canRecover = false;
        }
        return true;
      } catch {
        if (!status.error) status.error = 'ACTION_REFUSED';
        status.canPair = false; status.canRecover = false;
        try { await stopActive(); } catch { poisoned = true; status.storage = 'blocked'; status.error = 'STATE_UNAVAILABLE'; }
        return false;
      } finally { busy = false; finishOperation(); }
    },
    async stop() { stopped = true; await inFlight; await stopActive(); },
  };
}
