import { actionPayload } from './ownerProtocol.mjs';
import { botDatabaseOptions } from './remoteStore.mjs';
import { acquireRemoteBotState } from './remoteState.mjs';
import { verifyBotDatabaseConnection } from './verify-database-connection.mjs';
import { sanitizedStatus } from './ownerChannel.mjs';

export function checkedConfiguration(env, input) {
  const config = actionPayload('configure', input);
  const options = botDatabaseOptions(env), url = new URL(options.connectionString);
  if (env.MUVLK_BOT_SUPABASE_PROJECT_REF !== 'eurbslkwzxlluwgmwtjs' || url.hostname !== config.hostname ||
      (env.MUVLK_BOT_STORAGE_POLICY && env.MUVLK_BOT_STORAGE_POLICY !== 'supabase-postgres-v1')) throw new Error('Configuration mismatch.');
  return config;
}
export function createOwnerBotController({ env = process.env, now = Date.now, database = verifyBotDatabaseConnection, acquire = acquireRemoteBotState,
  connectionFactory, runtimeFactory, schedule = setTimeout, cancel = clearTimeout } = {}) {
  let state, connection, runtime, pairTimer, pairId = null, stopped = false, busy = false, poisoned = false;
  let status = sanitizedStatus({ error: 'CONFIGURATION_REQUIRED' });
  let verifiedConfig, verifiedAt = 0, accountEnv = env;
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
  async function open() {
    let acquired;
    try { acquired = await acquire(accountEnv, { setup: true, onFailure: () => { poisoned = true; void stopActive().catch(()=>{}); status = sanitizedStatus({ connection: 'blocked', storage: 'blocked', error: 'STATE_UNAVAILABLE' }); } }); }
    catch { status.storage = 'blocked'; status.error = 'STATE_UNAVAILABLE'; throw new Error('State unavailable.'); }
    state = acquired;
    if (stopped) throw new Error('Controller stopped.');
    status.registered = acquired.registered; status.storage = 'verified';
  }
  async function startRuntime() {
    const factory = runtimeFactory || (await import('./runtime.mjs')).createBotRuntime;
    if (stopped) throw new Error('Controller stopped.');
    const remoteState = { ...state.remoteState, settings: () => ({ ...state.remoteState.settings(), autoConnect: true }) };
    runtime = factory({ controlEnabled: false, monitorEnabled: true, probeStorage: state.probe, remoteState });
    await runtime.start();
    status.connection = 'connecting'; status.error = '';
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
      pairId = null; delete status.qr;
      status.registered = true;
      await startRuntime();
    } catch {
      poisoned = true; await runtime?.stop().catch(()=>{}); runtime = null;
      await state?.abandon?.().catch(()=>{}); state = null;
      pairId = null; delete status.qr; status.storage = 'blocked'; status.error = 'STATE_UNAVAILABLE';
    }
    })();
    try { await finishing; } finally { finishing = null; }
  }
  async function inspect(config) {
    if (connection || runtime || state) throw new Error('Stop before verifying.');
    status = sanitizedStatus({ connection: 'disconnected' });
    let checked;
    try { checked = checkedConfiguration(env, config); }
    catch { status.error = 'CONFIGURATION_REQUIRED'; throw new Error('Configuration unavailable.'); }
    accountEnv = { ...env, WHATSAPP_BOT_NUMBER: checked.botNumber, WHATSAPP_ADMIN_NUMBERS: checked.adminNumber };
    try { await database(env, false); status.database = 'verified'; }
    catch { status.database = 'blocked'; status.error = 'DATABASE_UNAVAILABLE'; throw new Error('Database unavailable.'); }
    await open();
    status.canPair = !state.registered;
    status.canRecover = state.registered;
    status.error = '';
    verifiedConfig = JSON.stringify(checked); verifiedAt = now();
    await state.release(); state = null;
  }
  return {
    status() {
      const result = { ...status };
      if (connection) {
        const live = connection.status(); result.connection = live.state;
        if (live.qrImage) result.qr = live.qrImage; else delete result.qr;
        if (live.lastError && !result.error) result.error = 'WHATSAPP_CONNECTION_FAILED';
      }
      if (runtime) result.connection = runtime.connectionStatus?.().state || (runtime.health().connected ? 'connected' : 'connecting');
      if (now() - verifiedAt > 5 * 60000 || busy || poisoned) { result.canPair = false; result.canRecover = false; }
      return { status: sanitizedStatus(result), pairingId: pairId };
    },
    async execute(command, bridgeVerified) {
      if (stopped || busy || poisoned || !command || command.expiresAt <= now() || command.expiresAt > now() + 90000) return false;
      busy = true;
      inFlight = new Promise(resolve => { finishOperation = resolve; });
      try {
        if (['cancel', 'disconnect'].includes(command.action)) { await stopActive(); status.canPair = false; status.canRecover = false; verifiedAt = 0; return true; }
        if (!bridgeVerified) { status.error = 'BRIDGE_CONFIGURATION_MISMATCH'; throw new Error('Bridge unavailable.'); }
        if (command.action === 'verify') { await inspect(command.config); return true; }
        // A failed transport can leave an inactive connection object behind.
        if (command.action === 'connect' && connection?.status().state === 'disconnected') await stopActive();
        if (!['connect', 'pair', 'recover'].includes(command.action) || connection || runtime || state) { status.error = 'ACTION_REFUSED'; throw new Error('Action refused.'); }
        // Owner sign-in and the authenticated bridge authorize connect. Storage
        // and account checks run automatically, with no manual recovery receipt.
        if (command.action === 'connect') {
          await inspect(command.config);
          if (!(status.registered ? status.canRecover : status.canPair) || stopped || command.expiresAt <= now()) throw new Error('Connection prerequisites required.');
        }
        const action = command.action === 'connect' ? (status.registered ? 'recover' : 'pair') : command.action;
        const config = checkedConfiguration(env, command.config);
        if (verifiedConfig !== JSON.stringify(config) || now() - verifiedAt > 5 * 60000 || status.database !== 'verified') throw new Error('Verification expired.');
        await open();
        if (action === 'pair') {
          if (state.registered) throw new Error('Pairing refused.');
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
          if (!state.registered) throw new Error('Saved connection unavailable.');
          if (stopped || command.expiresAt <= now()) throw new Error('Controller stopped or authorization expired.');
          await startRuntime(); status.canPair = false; status.canRecover = false;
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
