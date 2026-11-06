import crypto from 'node:crypto';
import { botDatabaseOptions, postgresBackend, openRemoteStore } from './remoteStore.mjs';
import { BotStorageUnavailable } from './remoteCodec.mjs';
import { useEncryptedAuthState } from './authState.mjs';
import { createEventInbox } from './inbox.mjs';

export async function acquireRemoteBotState(env, {backend, onFailure = ()=>{}, setup = false} = {}) {
  let store, pool;
  try {
    if (env.MUVLK_BOT_STORAGE_POLICY && env.MUVLK_BOT_STORAGE_POLICY !== 'supabase-postgres-v1') throw new Error();
    for (const key of ['WHATSAPP_STATE_SECRET','WHATSAPP_BRIDGE_SECRET']) if (typeof env[key] !== 'string' || env[key].length < 32) throw new Error();
    const api = new URL(env.MUVLK_API_URL);
    if (api.protocol !== 'https:' || api.username || api.password || api.search || api.hash || api.pathname !== '/') throw new Error();
    if (!/^[1-9][0-9]{7,14}$/.test(env.WHATSAPP_BOT_NUMBER || '') || !/^[1-9][0-9]{7,14}(,[1-9][0-9]{7,14})*$/.test(env.WHATSAPP_ADMIN_NUMBERS || '')) throw new Error();
    // Reject mixed local/remote authority, including inherited legacy path overrides.
    for (const key of ['MUVLK_BOT_STATE_DIR','MUVLK_BOT_SETTINGS_FILE','WHATSAPP_AUTH_DIR','WHATSAPP_PASSWORD_FILE','MUVLK_BOT_DELIVERY_FILE','MUVLK_BOT_INBOX_FILE']) if (env[key]) throw new Error();
    if (!backend) {
      const { default:pg } = await import('pg');
      pool = new pg.Pool(botDatabaseOptions(env));
      pool.on('error',()=>{ void store?.abandon().finally(onFailure); });
      backend = postgresBackend(pool);
    }
    store = await openRemoteStore({backend,secret:env.WHATSAPP_STATE_SECRET,onFailure});
    if (store.authNames().length > 16384) throw new Error();
    const settings = await store.document('settings.json').read();
    if ((!setup && (settings?.autoConnect !== true || settings.botNumber !== env.WHATSAPP_BOT_NUMBER || settings.adminNumbers !== env.WHATSAPP_ADMIN_NUMBERS)) ||
        (setup && typeof settings?.autoConnect !== 'boolean')) throw new Error();
    const authStorage = { names:store.authNames,
      read:name=>store.document('auth_session/'+name).read(),
      write:(name,value)=>store.document('auth_session/'+name).write(value),
      remove:name=>store.document('auth_session/'+name).write(null),
    };
    const getKey = ()=>Buffer.from(crypto.hkdfSync('sha256',Buffer.from(env.WHATSAPP_STATE_SECRET),Buffer.from('muvlk-server-v1'),Buffer.from('whatsapp-auth'),32));
    let requireRegistered = !setup;
    const loadAuth = ()=>useEncryptedAuthState('remote-auth-not-a-directory',getKey,{storage:authStorage,requireRegistered});
    const checked = await loadAuth();
    const registered = checked.state.creds.registered === true;
    if (registered) requireRegistered = true;
    const fresh = !registered && !checked.state.creds.me && store.authNames().length === 1 && settings.setupProfile === 'owner-web-fresh-v1';
    const registeredNumber = checked.state.creds.me?.id?.split('@')[0]?.split(':')[0];
    await checked.drain();
    if (setup && (registered ? registeredNumber !== env.WHATSAPP_BOT_NUMBER || settings.botNumber !== registeredNumber : settings.autoConnect !== false)) throw new Error();
    if (setup && !registered && !fresh) throw new Error();
    const inbox = store.document('event-inbox.json'), delivery = store.document('notification-delivery.json');
    await createEventInbox(null,inbox).load();
    const ledger = await delivery.read();
    if (setup && fresh && (Object.keys(await inbox.read()).length || Object.keys(ledger || {}).length)) throw new Error();
    if (!ledger || Array.isArray(ledger) || typeof ledger !== 'object' || Object.keys(ledger).length > 5000 ||
      Object.entries(ledger).some(([id,item])=>!/^[a-zA-Z0-9_.:-]{1,200}$/.test(id) || !item || typeof item !== 'object' ||
        (item.messageId ? !/^[a-zA-Z0-9_.:-]{1,200}$/.test(item.messageId) : !['sending','uncertain'].includes(item.state)))) throw new Error();
    // Only owner-authorized setup can update account settings. Registered auth
    // must still belong to that number; its credentials and history are retained.
    if (setup && (settings.botNumber !== env.WHATSAPP_BOT_NUMBER || settings.adminNumbers !== env.WHATSAPP_ADMIN_NUMBERS)) {
      settings.botNumber = env.WHATSAPP_BOT_NUMBER; settings.adminNumbers = env.WHATSAPP_ADMIN_NUMBERS;
      await store.document('settings.json').write(settings);
    }
    return {overrides:{},probe:store.probe,release:store.release,abandon:store.abandon,
      ...(setup ? {registered,snapshot:store.snapshot} : {}),
      remoteState:{settings:()=>structuredClone(settings),loadAuth,inbox,delivery}};
  } catch {
    if (store) await store.abandon().catch(()=>{}); else if (pool) await pool.end().catch(()=>{});
    throw new BotStorageUnavailable();
  }
}
