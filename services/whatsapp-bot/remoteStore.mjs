import crypto from 'node:crypto';
import { checkServerIdentity } from 'node:tls';
import { X509Certificate } from 'node:crypto';
import { remoteCodec, REMOTE_LIMITS, REMOTE_NAMESPACE, BotStorageUnavailable } from './remoteCodec.mjs';

export function botDatabaseOptions(env = process.env, { importer = false } = {}) {
  try {
    const url = new URL(env.MUVLK_BOT_DATABASE_URL);
    const expected = importer ? 'muvlk_bot_import' : 'muvlk_bot_runtime';
    if (!['postgres:','postgresql:'].includes(url.protocol) || url.search || url.hash || !url.password) throw new Error();
    const local = env.NODE_ENV === 'test' && env.MUVLK_BOT_TEST_DATABASE === '1' && !env.RENDER && !env.VERCEL && ['127.0.0.1','[::1]'].includes(url.hostname);
    if (local) {
      if (decodeURIComponent(url.username) !== expected || !/^\/muvlk_bot_test_[a-z0-9_]+$/.test(url.pathname)) throw new Error();
    } else {
      const project = env.MUVLK_BOT_SUPABASE_PROJECT_REF;
      if (!/^[a-z0-9]{20}$/.test(project || '') || url.pathname !== '/postgres') throw new Error();
      const direct = url.hostname === 'db.' + project + '.supabase.co';
      const pooler = /^[a-z0-9-]+\.pooler\.supabase\.com$/.test(url.hostname);
      if (!direct && !pooler) throw new Error();
      if (decodeURIComponent(url.username) !== expected + (pooler ? '.' + project : '')) throw new Error();
      if (!(direct ? ['5432'] : ['5432','6543']).includes(url.port || '5432')) throw new Error();
    }
    let ca;
    if (env.MUVLK_BOT_DATABASE_CA_PEM_BASE64) {
      const raw = env.MUVLK_BOT_DATABASE_CA_PEM_BASE64;
      if (raw.length > 131072 || Buffer.from(raw,'base64').toString('base64') !== raw) throw new Error();
      ca = Buffer.from(raw,'base64').toString('utf8');
      const certificates = ca.match(/-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/g);
      if (!certificates?.length || ca.replace(/-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/g,'').trim()) throw new Error();
      for (const certificate of certificates) new X509Certificate(certificate);
    }
    return { connectionString:url.href, ssl:local ? false : {rejectUnauthorized:true, ...(ca ? {ca} : {}), checkServerIdentity:(_host,cert)=>checkServerIdentity(url.hostname,cert)},
      max:1, connectionTimeoutMillis:5000, idleTimeoutMillis:10000, query_timeout:15000, application_name:'muvlk-private-bot' };
  } catch { throw new BotStorageUnavailable(); }
}

// All function calls are unnamed and transaction-independent: Supavisor transaction
// pooling is supported. Ownership is a durable row, never a session advisory lock.
export function postgresBackend(pool) {
  async function call(sql,values) {
    const client = await pool.connect(); let broken = false;
    try {
      await client.query('BEGIN');
      await client.query("SET LOCAL statement_timeout='10s'");
      await client.query("SET LOCAL lock_timeout='3s'");
      await client.query("SET LOCAL idle_in_transaction_session_timeout='15s'");
      const result = await client.query(sql,values);
      await client.query('COMMIT'); return result;
    } catch { broken = true; await client.query('ROLLBACK').catch(()=>{}); throw new BotStorageUnavailable(); }
    finally { client.release(broken); }
  }
  return {
    async claim(token) { await call('SELECT muvlk_bot_state.claim($1::uuid)',[token]); },
    async probe(token) { await call('SELECT muvlk_bot_state.probe($1::uuid)',[token]); },
    async page(token, after) { return (await call('SELECT * FROM muvlk_bot_state.read_page($1::uuid,$2::text)',[token,after])).rows; },
    async put(token, record, expected) { await call('SELECT muvlk_bot_state.put($1::uuid,$2::text,$3::bigint,$4::text)',[token,record.id,expected,record.envelope]); },
    async release(token) { await call('SELECT muvlk_bot_state.release($1::uuid)',[token]); },
    async seed(records) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query("SET LOCAL statement_timeout='15s'");
        await client.query("SET LOCAL lock_timeout='5s'");
        await client.query('SELECT muvlk_bot_state.begin_import()');
        for (const record of records) await client.query('SELECT muvlk_bot_state.import_record($1::text,$2::text)',[record.id,record.envelope]);
        await client.query('SELECT muvlk_bot_state.finish_import($1::integer)',[records.length]);
        await client.query('COMMIT');
      } catch { await client.query('ROLLBACK').catch(()=>{}); throw new BotStorageUnavailable(); }
      finally { client.release(); }
    },
    close:()=>pool.end(),
  };
}

export async function openRemoteStore({backend, secret, onFailure = ()=>{}, token = crypto.randomUUID()}) {
  const codec = remoteCodec(secret), records = new Map();
  let poisoned = false, closed = false, tail = Promise.resolve(), claimed = false;
  const fail = () => { if (!poisoned) { poisoned = true; queueMicrotask(onFailure); } return new BotStorageUnavailable(); };
  const assertOpen = () => { if (closed || poisoned) throw new BotStorageUnavailable(); };
  const queue = fn => {
    const result = tail.then(async()=>{ assertOpen(); try { return await fn(); } catch { throw fail(); } });
    tail = result.catch(()=>{}); return result;
  };
  try {
    await backend.claim(token); claimed = true;
    let after = '', count = 0, bytes = 0;
    for (;;) {
      const page = await backend.page(token,after);
      if (!Array.isArray(page) || page.length > 64) throw new Error();
      if (!page.length) break;
      for (const record of page) {
        if (typeof record.id !== 'string' || record.id <= after || ++count > REMOTE_LIMITS.records) throw new Error();
        bytes += record.envelope?.length || 0; if (bytes > REMOTE_LIMITS.totalBytes) throw new Error();
        const value = codec.open(record);
        records.set(value.name,{...record,revision:Number(record.revision),value:value.value}); after = record.id;
      }
    }
    for (const name of ['settings.json','event-inbox.json','notification-delivery.json','auth_session/creds.json']) if (!records.get(name)?.value) throw new Error();
  } catch {
    // Never release an ambiguous claim or partially loaded state automatically.
    codec.close(); await backend.close().catch(()=>{}); throw new BotStorageUnavailable();
  }
  return {
    document(name) {
      codec.id(name);
      return {
        read:()=>queue(async()=>structuredClone(records.get(name)?.value ?? null)),
        write(value) { const snapshot = structuredClone(value); return queue(async()=>{
          const previous = records.get(name), expected = previous?.revision || 0;
          const record = codec.seal(name,snapshot,expected+1);
          if (!previous && records.size >= REMOTE_LIMITS.records) throw new Error();
          const bytes = [...records.values()].reduce((sum,r)=>sum+r.envelope.length,0) - (previous?.envelope.length || 0) + record.envelope.length;
          if (bytes > REMOTE_LIMITS.totalBytes) throw new Error();
          await backend.put(token,record,expected);
          records.set(name,{...record,value:snapshot});
        }); },
      };
    },
    authNames:()=>[...records].filter(([name,r])=>name.startsWith('auth_session/') && r.value !== null).map(([name])=>name.slice(13)),
    snapshot:()=>queue(async()=>[...records.values()].map(({id,revision,envelope})=>({id,revision,envelope})).sort((a,b)=>a.id.localeCompare(b.id))),
    async probe() { try { await queue(()=>backend.probe(token)); return true; } catch { return false; } },
    drain:()=>tail,
    async release() {
      await tail; if (closed) return; closed = true;
      try { if (claimed && !poisoned) await backend.release(token); }
      catch { throw fail(); }
      finally { codec.close(); records.clear(); await backend.close(); }
    },
    async abandon() { poisoned = true; await tail; closed = true; codec.close(); records.clear(); await backend.close(); },
  };
}

export { REMOTE_NAMESPACE };
