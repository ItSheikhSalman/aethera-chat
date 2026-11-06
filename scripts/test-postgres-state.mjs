import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import pg from 'pg';
import { exportFiles, writeBackup, readBackup, exportDatabase, restoreDatabase, verifyRestoredDatabase } from './state/transfer.mjs';
import { databaseOptions, closeStatePool, statePool, checkStateReadiness } from '../src/lib/server/postgresState.js';
import { readStore, updateStore, withStoreTransaction } from '../src/lib/server/sharedStore.js';
import { openStore, sealStore } from '../src/lib/server/storeEnvelope.js';

// A real, disposable loopback PostgreSQL database is mandatory; never use production.
const adminUrl = new URL(process.env.MUVLK_STATE_TEST_ADMIN_URL || 'invalid:');
assert.ok(['127.0.0.1', '[::1]'].includes(adminUrl.hostname) && /^\/muvlk_test_[a-z0-9_]+$/.test(adminUrl.pathname), 'Explicit disposable muvlk_test_* loopback database required');
assert.equal(process.env.MUVLK_STATE_TEST_DATABASE, '1');
const folder = await fs.mkdtemp(path.resolve('artifacts/postgres-state-'));
Object.assign(process.env, {
  NODE_ENV: 'test', MUVLK_STATE_BACKEND: 'postgres', MUVLK_STORAGE_SECRET: crypto.randomBytes(32).toString('hex'), SESSION_SECRET: crypto.randomBytes(32).toString('hex'),
  MUVLK_BOT_SETTINGS_FILE: path.join(folder, 'unused-settings.json'), WHATSAPP_BOT_NUMBER: '12025550100', WHATSAPP_ADMIN_NUMBERS: '12025550101',
  WHATSAPP_BRIDGE_SECRET: crypto.randomBytes(32).toString('hex'), MANUAL_PAYMENT_METHODS: JSON.stringify([{ id: 'test', name: 'Synthetic', instructions: 'No real payments' }]),
});
delete process.env.VERCEL;
let owner = new pg.Client({ connectionString: adminUrl.href, ssl: false });
const checks = [];
const metrics = {};
async function check(name, fn) {
  await fn(); checks.push(name); console.log('PASS: ' + name);
  await fs.writeFile(path.join(folder,'progress.json'),JSON.stringify({checks,syntheticOnly:true},null,2));
}
const runtimeRole = 'muvlk_test_app_' + crypto.randomBytes(5).toString('hex');
let backup;
const { createWhatsAppOTP, verifyWhatsAppOTP } = await import('../src/lib/server/whatsappAuth.js');
const { createManualOrder, submitPaymentProof, reviewPayment } = await import('../src/lib/server/manualBilling.js');
const { getSubscription } = await import('../src/lib/server/billing.js');
const { issueKey, verifyKey, revokeKey, listKeys } = await import('../src/lib/server/apiKeys.js');
const { signSession, verifySession, revokeSession } = await import('../src/lib/server/session.js');
const { processBotEvent } = await import('../src/lib/server/botEvents.js');
const { claimWhatsAppNotifications, markWhatsAppNotificationDelivered, pendingWhatsAppNotifications } = await import('../src/lib/server/whatsappOutbox.js');
const { registerRoom, joinDirectoryRoom, manageDirectoryRoom, publicRoom } = await import('../src/lib/server/roomDirectory.js');

function child(code, input = {}, overrides = {}) {
  return new Promise((resolve, reject) => {
    const worker = spawn(process.execPath, ['--input-type=module', '-e', `let input='';for await(const chunk of process.stdin)input+=chunk;input=JSON.parse(input);${code};await (await import('./src/lib/server/postgresState.js')).closeStatePool();`], { env: {...process.env,...overrides}, windowsHide: true, stdio: ['pipe','pipe','pipe'] });
    let out = ''; worker.stdout.on('data', data => { out += data; }); worker.stderr.resume();
    worker.stdin.end(JSON.stringify(input));
    const timer = setTimeout(() => { worker.kill(); reject(new Error('Worker timeout')); }, 30000);
    worker.on('error', reject); worker.on('exit', code => { clearTimeout(timer); code === 0 ? resolve(out.trim()) : reject(new Error('Isolated worker failed')); });
  });
}
try {
  await owner.connect();
  // Synthetic role/password values never appear in reports or command arguments.
  const password = crypto.randomBytes(32).toString('hex');
  await owner.query(`CREATE ROLE "${runtimeRole}" LOGIN PASSWORD '${password}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS`);
  const runtimeUrl = new URL(adminUrl.href); runtimeUrl.username = runtimeRole; runtimeUrl.password = password;
  process.env.MUVLK_STATE_DATABASE_URL = runtimeUrl.href;
  await check('TLS cannot be disabled by a production URL or test flag', async () => {
    assert.equal(databaseOptions({ MUVLK_STATE_DATABASE_URL: runtimeUrl.href, NODE_ENV: 'production', MUVLK_STATE_TEST_DATABASE: '1' }).ssl.rejectUnauthorized, true);
    assert.throws(() => databaseOptions({ MUVLK_STATE_DATABASE_URL: runtimeUrl.href + '?sslmode=disable' }));
    for(const host of ['VERCEL','RENDER'])assert.equal(databaseOptions({MUVLK_STATE_DATABASE_URL:runtimeUrl.href,NODE_ENV:'test',MUVLK_STATE_TEST_DATABASE:'1',[host]:'1'}).ssl.rejectUnauthorized,true);
  });
  if(process.env.MUVLK_TEST_PG_SCRAM==='1')await check('Database authentication rejects an incorrect runtime password',async()=>{
    const wrong=new URL(runtimeUrl.href);wrong.password=crypto.randomBytes(32).toString('hex');
    const denied=new pg.Client({connectionString:wrong.href,ssl:false});
    try{await assert.rejects(denied.connect(),error=>error.code==='28P01');}finally{await denied.end();}
  });
  await check('No runtime schema creation or empty-state fallback', async () => { await assert.rejects(readStore('billing', {}), /unavailable/); });
  await check('Migration requires quiescence and explicit new-install acknowledgement', async () => {
    const empty = path.join(folder, 'empty'); await fs.mkdir(empty);
    await assert.rejects(exportFiles(empty)); await assert.rejects(exportFiles(empty, { quiesced: true }));
    backup = await exportFiles(empty, { quiesced: true, newInstall: true });
    await writeBackup(path.join(folder, 'baseline.encrypted.json'), backup);
    await assert.rejects(writeBackup(path.join(folder, 'baseline.encrypted.json'), backup), /EEXIST/);
    backup = await readBackup(path.join(folder, 'baseline.encrypted.json'));
    await owner.query(`ALTER ROLE "${runtimeRole}" NOLOGIN`);
    await assert.rejects(restoreDatabase(owner,backup,runtimeRole),/Unsafe runtime role/);
    await owner.query(`ALTER ROLE "${runtimeRole}" LOGIN`);
    await restoreDatabase(owner, backup, runtimeRole);
    await checkStateReadiness();
    await assert.rejects(restoreDatabase(owner, backup, runtimeRole));
  });
  await check('Least privilege denies insertion, deletion, checkpoint mutation and DDL', async () => {
    for (const sql of ["DELETE FROM muvlk_state.records", "INSERT INTO muvlk_state.records SELECT * FROM muvlk_state.records", 'UPDATE muvlk_state.checkpoint SET version = 1', 'CREATE TABLE muvlk_state.unexpected(id int)']) await assert.rejects(statePool().query(sql), /permission denied/);
  });
  await check('Operator CLI uses separate credentials and verifies the encrypted restore', async () => {
    const baseline = path.join(folder, 'baseline.encrypted.json');
    const result = await promisify(execFile)(process.execPath, ['scripts/state/transfer.mjs', 'verify-restored-db', '--input', baseline], {
      windowsHide: true, timeout: 30000,
      env: { ...process.env, MUVLK_STATE_MIGRATION_DATABASE_URL: adminUrl.href, MUVLK_STATE_MIGRATION_DATABASE_MODE: 'direct' },
    });
    assert.ok(result.stdout.includes('"verified":true'));
  });
  await check('Transaction-local deadlines apply to reads and writes without leaking backend settings', async () => {
    await closeStatePool();
    const priorMode = process.env.MUVLK_STATE_DATABASE_MODE;
    process.env.MUVLK_STATE_DATABASE_MODE = 'transaction';
    const original = pg.Client.prototype.query, observations = [];
    pg.Client.prototype.query = async function(sql, ...args) {
      if (this.connectionParameters.application_name === 'muvlk-website-state' && typeof sql === 'string' && sql.startsWith('SELECT') && sql.includes('muvlk_state.')) {
        const settings = await original.call(this, "SELECT current_setting('statement_timeout') AS statement, current_setting('lock_timeout') AS lock, current_setting('idle_in_transaction_session_timeout') AS idle");
        observations.push(settings.rows[0]);
      }
      return original.call(this, sql, ...args);
    };
    try {
      await readStore('billing'); await checkStateReadiness();
      await updateStore('billing', {}, () => {});
      assert.ok(observations.length >= 4);
      for (const settings of observations) assert.deepEqual(settings, { statement: '15s', lock: '5s', idle: '30s' });
      assert.equal((await statePool().query('SHOW statement_timeout')).rows[0].statement_timeout, '0');
    } finally {
      pg.Client.prototype.query = original; await closeStatePool();
      if (priorMode === undefined) delete process.env.MUVLK_STATE_DATABASE_MODE;
      else process.env.MUVLK_STATE_DATABASE_MODE = priorMode;
    }
  });
  await check('Exhausted application pool times out safely and recovers without replay', async () => {
    const held = [], current = statePool(); let calls = 0;
    try {
      for (let i = 0; i < current.options.max; i++) held.push(await current.connect());
      await assert.rejects(updateStore('billing', {}, () => { calls++; }), /unavailable/);
      assert.equal(calls, 0); assert.equal(current.totalCount, current.options.max);
    } finally { for (const client of held) client.release(); }
    await checkStateReadiness();
  });
  if (process.env.MUVLK_TEST_PG_CA) await check('Production TLS handshake verifies a trusted certificate and rejects an untrusted server', async () => {
    const code="const {statePool}=await import('./src/lib/server/postgresState.js');try{await statePool().query('SELECT 1');console.log('verified')}catch(e){console.log(e.code||e.name)}";
    const trusted=await child(code,{}, {NODE_ENV:'production',MUVLK_STATE_DATABASE_CA_FILE:process.env.MUVLK_TEST_PG_CA});
    if(trusted!=='verified')console.log('Synthetic TLS failure code: '+trusted.replace(/[^A-Z_]/g,''));
    assert.equal(trusted,'verified');
    const caBase64 = Buffer.from(await fs.readFile(process.env.MUVLK_TEST_PG_CA)).toString('base64');
    assert.equal(await child(code, {}, { NODE_ENV: 'production', MUVLK_STATE_DATABASE_CA_FILE: '', MUVLK_STATE_DATABASE_CA_PEM_BASE64: caBase64 }), 'verified');
    const { probeConnection } = await import('./state/probe-supabase.mjs');
    const probe = await probeConnection(databaseOptions({ ...process.env, NODE_ENV: 'production', MUVLK_STATE_DATABASE_CA_FILE: process.env.MUVLK_TEST_PG_CA }), runtimeRole, true);
    assert.equal(probe.verifiedTLS, true); assert.equal(probe.runtimeGrantsChecked, true);
    assert.notEqual(await child(code,{}, {NODE_ENV:'production',MUVLK_STATE_DATABASE_CA_FILE:''}), 'verified');
  });
  await check('Concurrent transactions do not lose updates; deterministic multi-store locks', async () => {
    await Promise.all(Array.from({length:24}, (_, i) => withStoreTransaction(i % 2 ? ['api_keys','billing'] : ['billing','api_keys'], () => updateStore('billing', {}, data => { data.audit.push({synthetic:i}); }))));
    assert.equal((await readStore('billing')).audit.length,24);
    await Promise.all(Array.from({length:4}, (_,i) => child(`const {updateStore}=await import('./src/lib/server/sharedStore.js');for(let i=0;i<5;i++)await updateStore('billing',{},data=>{data.audit.push({worker:input.id});});`,{id:i})));
    assert.equal((await readStore('billing')).audit.length,44);
  });
  await check('Whole transaction rollback and nested mutation rollback preserve records', async () => {
    const before = await readStore('billing');
    await assert.rejects(withStoreTransaction(['billing','api_keys'], async()=>{await updateStore('billing',{},d=>{d.audit.push({bad:true});});throw new Error('rollback');}));
    assert.deepEqual(await readStore('billing'),before);
    await withStoreTransaction(['billing'], async()=>{await assert.rejects(updateStore('billing',{},d=>{d.audit.push({bad:true});throw new Error('rollback');}));});
    assert.deepEqual(await readStore('billing'),before);
    await assert.rejects(withStoreTransaction(['billing'],()=>updateStore('billing',{},async()=>updateStore('billing',{},()=>{}))),/must be sequential/);
    assert.deepEqual(await readStore('billing'),before);
    await withStoreTransaction(['billing'],async()=>{
      await assert.rejects(withStoreTransaction(['billing'],async()=>{await updateStore('billing',{},d=>d.audit.push({nested:true}));throw new Error('nested rollback');}));
      assert.deepEqual(await readStore('billing'),before);
      let release;const gate=new Promise(resolve=>{release=resolve;});
      const nested=withStoreTransaction(['billing'],()=>gate);
      try{await assert.rejects(updateStore('billing',{},()=>{}),/must be sequential/);}finally{release();await nested;}
    });
  });
  await check('Lock contention times out without running or replaying the callback', async () => {
    let called=false;
    await owner.query('BEGIN');await owner.query("SELECT name FROM muvlk_state.records WHERE name='billing' FOR UPDATE");
    try { await assert.rejects(updateStore('billing',{},()=>{called=true;}),/unavailable/); }
    finally { await owner.query('ROLLBACK'); }
    assert.equal(called,false);
  });
  await check('OTP issue throttling and cross-process atomic single-use verification', async () => {
    const attempts = await Promise.allSettled(Array.from({length:8},()=>createWhatsAppOTP({phone:'12025550102',name:'Test'})));
    assert.equal(attempts.filter(r=>r.status==='fulfilled').length,1);
    const otp = attempts.find(r=>r.status==='fulfilled').value;
    const results = await Promise.all(Array.from({length:4},(_,i)=>child(`const {verifyWhatsAppOTP}=await import('./src/lib/server/whatsappAuth.js');try{await verifyWhatsAppOTP(input);console.log('accepted')}catch{console.log('rejected')}`,{phone:otp.phone,code:otp.code,rateKey:'worker-'+i})));
    assert.equal(results.filter(x=>x==='accepted').length,1);
    assert.ok(!JSON.stringify(await readStore('otp')).includes(otp.code));
    for(let i=0;i<10;i++)await assert.rejects(verifyWhatsAppOTP({phone:otp.phone,code:'invalid',rateKey:'budget'}));
    await assert.rejects(verifyWhatsAppOTP({phone:otp.phone,code:'invalid',rateKey:'budget'}),/Too many/);
    assert.equal(await child(`const {verifyWhatsAppOTP}=await import('./src/lib/server/whatsappAuth.js');try{await verifyWhatsAppOTP(input)}catch(e){console.log(/Too many/.test(e.message))}`,{phone:otp.phone,code:'invalid',rateKey:'budget'}),'true');
  });
  let order, raw, token;
  await check('Payment ownership, reference uniqueness, duplicate approval and key quota', async () => {
    order = await createManualOrder({phone:'12025550103',planId:'developer',methodId:'test'});
    await assert.rejects(submitPaymentProof({phone:'12025550999',orderId:order.orderId,transactionId:'MOCK-PAYMENT'}));
    await submitPaymentProof({phone:order.phone,orderId:order.orderId,transactionId:'MOCK-PAYMENT'});
    await assert.rejects(reviewPayment({admin:'12025550999',orderId:order.orderId,approve:true}));
    await Promise.all(Array.from({length:12},()=>reviewPayment({admin:'12025550101',orderId:order.orderId,approve:true})));
    const before = await getSubscription(order.email);
    assert.equal((await readStore('billing')).audit.filter(x=>x.action==='PAYMENT_APPROVED').length,1);
    await child(`const {reviewPayment}=await import('./src/lib/server/manualBilling.js');await reviewPayment(input)`,{admin:'12025550101',orderId:order.orderId,approve:true});
    assert.equal((await getSubscription(order.email)).expiresAt,before.expiresAt);
    const other = await createManualOrder({phone:'12025550104',planId:'developer',methodId:'test'});
    await assert.rejects(submitPaymentProof({phone:other.phone,orderId:other.orderId,transactionId:'MOCK-PAYMENT'}),/already/);
    const results=await Promise.allSettled(Array.from({length:12},()=>issueKey({name:'Test',email:order.email})));
    const keys=await listKeys(order.email); assert.equal(keys.length,before.apiKeyQuota);
    raw=results.find(x=>x.status==='fulfilled').value.raw; assert.ok(await verifyKey(raw));
    await assert.rejects(issueKey({name:'unpaid',email:'12025550999@whatsapp.muvlk.io'}));
  });
  await check('Outbox claims exclude simultaneous pollers; ACKs and dedup persist across restart', async () => {
    const groups=await Promise.all([claimWhatsAppNotifications(),claimWhatsAppNotifications()]);
    const all=groups.flat();assert.equal(new Set(all.map(x=>x.id)).size,all.length);assert.ok(all.length>0);
    await updateStore('billing',{},d=>{for(const item of d.whatsappNotifications)item.leaseUntil=0;});
    const retried=await claimWhatsAppNotifications();assert.equal(retried.length,all.length);assert.ok(retried.every(x=>x.deliveryAttempts===2));
    for(const notice of all)await markWhatsAppNotificationDelivered({id:notice.id,messageId:'MOCK_'+crypto.randomBytes(5).toString('hex')});
    await assert.rejects(markWhatsAppNotificationDelivered({id:all[0].id,messageId:'different_message_id'}),/already/);
    assert.equal((await pendingWhatsAppNotifications()).length,0);
    const input={id:'synthetic-event-1',from:'12025550105',text:'otp',name:'Test'};
    const results=await Promise.all(Array.from({length:6},()=>processBotEvent(input)));
    assert.equal(results.filter(result=>result.replies.length>0).length,1);
    const suppressed={ok:true,replies:[],notifications:[],forwardProofTo:[]};
    assert.equal(await child(`const {processBotEvent}=await import('./src/lib/server/botEvents.js');console.log(JSON.stringify(await processBotEvent(input)))`,input),JSON.stringify(suppressed));
  });
  await check('Session and API-key revocations survive a fresh process and pool restart', async () => {
    token=signSession({phone:order.phone,email:order.email,authMethod:'whatsapp'});assert.ok(await verifySession(token));await revokeSession(token);assert.equal(await verifySession(token),null);
    const keys=await listKeys(order.email);for(const k of keys)await revokeKey(k.id,order.email);
    await closeStatePool();assert.equal(await verifyKey(raw),null);
    assert.equal(await child(`const {verifySession}=await import('./src/lib/server/session.js');console.log(await verifySession(input.token)===null)`,{token}),'true');
  });
  if (process.env.MUVLK_TEST_PG_CTL && process.env.MUVLK_TEST_PG_DATA) await check('PostgreSQL server restart preserves subscriptions, revocations and outbox ACKs', async () => {
    const data = path.resolve(process.env.MUVLK_TEST_PG_DATA);
    assert.ok(data.startsWith(path.resolve('artifacts') + path.sep), 'Only the isolated artifacts cluster may restart');
    const setting = (await owner.query('SHOW data_directory')).rows[0].data_directory;
    assert.equal(path.resolve(setting).toLowerCase(), data.toLowerCase());
    await closeStatePool(); await owner.end();
    await promisify(execFile)(process.env.MUVLK_TEST_PG_CTL, ['-D', data, '-l', path.join(data,'server.log'), '-w', '-t', '30', 'restart'], { windowsHide: true, timeout: 40000 });
    owner = new pg.Client({ connectionString: adminUrl.href, ssl: false }); await owner.connect();
    assert.equal((await getSubscription(order.email)).status, 'active');
    assert.equal(await verifySession(token), null);assert.equal((await pendingWhatsAppNotifications()).length,0);
  });
  await check('Room metadata uses shared storage without storing message history', async () => {
    const room=await registerRoom({hostPub:'04'+'11'.repeat(64),customCode:'PGTEST',password:'synthetic-password'});
    await updateStore('rooms',{},data=>{data.rooms.push({...data.rooms[0],roomId:'OLD123',expiresAt:1});});
    assert.equal(await publicRoom('OLD123'),null);
    assert.equal((await readStore('rooms')).rooms.some(item=>item.roomId==='OLD123'),false);
    assert.equal(await child(`const {publicRoom}=await import('./src/lib/server/roomDirectory.js');console.log((await publicRoom(input.id)).roomId)`,{id:room.roomId}),room.roomId);
    await assert.rejects(joinDirectoryRoom({roomId:room.roomId,password:'wrong'}));
    assert.equal((await joinDirectoryRoom({roomId:room.roomId,password:'synthetic-password'})).roomId,room.roomId);
    await manageDirectoryRoom(room.roomId,room.manageToken,{end:true});assert.equal(await publicRoom(room.roomId),null);
  });
  await check('Snapshot restore validates envelopes; corruption, missing rows and wrong keys fail closed', async () => {
    const dbBackup=await exportDatabase(owner);await writeBackup(path.join(folder,'after.encrypted.json'),dbBackup);assert.equal((await readBackup(path.join(folder,'after.encrypted.json'))).digest,dbBackup.digest);
    const saved=(await owner.query("SELECT envelope FROM muvlk_state.records WHERE name='billing'")).rows[0].envelope;
    await owner.query("UPDATE muvlk_state.records SET envelope=$1 WHERE name='billing'",[sealStore('api_keys',{keys:[]})]);
    await assert.rejects(readStore('billing'),/unavailable/);await assert.rejects(checkStateReadiness(),/unavailable/);
    await owner.query("UPDATE muvlk_state.records SET envelope=$1 WHERE name='billing'",[saved]);
    const key=process.env.MUVLK_STORAGE_SECRET;process.env.MUVLK_STORAGE_SECRET=crypto.randomBytes(32).toString('hex');await assert.rejects(readStore('billing'));await assert.rejects(checkStateReadiness());process.env.MUVLK_STORAGE_SECRET=key;
    await owner.query("DELETE FROM muvlk_state.records WHERE name='rooms'");await assert.rejects(readStore('rooms',{rooms:[]}));
    // Target is the uniquely named disposable test database created by the harness.
    await closeStatePool();await owner.query('DROP SCHEMA muvlk_state CASCADE');
    const originalQuery=owner.query.bind(owner);let dropped=false;
    owner.query=async (...args)=>{const result=await originalQuery(...args);if(args[0]==='COMMIT'&&!dropped){dropped=true;throw new Error('Synthetic lost restore acknowledgement');}return result;};
    try{await assert.rejects(restoreDatabase(owner,dbBackup,runtimeRole),error=>error.code==='STATE_RESTORE_UNCERTAIN');}finally{owner.query=originalQuery;}
    assert.equal((await verifyRestoredDatabase(owner,dbBackup)).verified,true);
    await assert.rejects(restoreDatabase(owner,dbBackup,runtimeRole));
    assert.equal((await getSubscription(order.email)).status,'active');assert.equal(await verifySession(token),null);assert.equal((await pendingWhatsAppNotifications()).length,0);
  });
  await check('Connection loss mid-transaction rolls back; pool recovers without callback replay', async () => {
    const before=await readStore('billing');let calls=0;
    await assert.rejects(withStoreTransaction(['billing'],async()=>{calls++;await updateStore('billing',{},d=>{d.audit.push({lost:true});});await owner.query("SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname=current_database() AND application_name='muvlk-website-state'");}),/unavailable/);
    assert.equal(calls,1);await closeStatePool();assert.deepEqual(await readStore('billing'),before);
  });
  await check('Lost commit response is explicit and never replays the committed callback',async()=>{
    const original=pg.Client.prototype.query;let dropped=false,calls=0;
    pg.Client.prototype.query=async function(...args){const result=await original.apply(this,args);if(args[0]==='COMMIT'&&this.connectionParameters.application_name==='muvlk-website-state'&&!dropped){dropped=true;throw new Error('Synthetic lost commit acknowledgement');}return result;};
    try{await assert.rejects(updateStore('billing',{},data=>{calls++;data.audit.push({ambiguous:'test'});}),error=>error.code==='STATE_COMMIT_UNCERTAIN');}
    finally{pg.Client.prototype.query=original;}
    assert.equal(calls,1);assert.equal((await readStore('billing')).audit.filter(x=>x.ambiguous==='test').length,1);
    await assert.rejects(verifyRestoredDatabase(owner,backup),/differs/);
  });
  await check('Bounded database latency, contention and connection measurements',async()=>{
    const samples=[];for(let i=0;i<24;i++){const start=performance.now();await readStore('billing');samples.push(performance.now()-start);}
    samples.sort((a,b)=>a-b);const start=performance.now();await Promise.all(Array.from({length:24},()=>updateStore('billing',{},()=>{})));
    metrics.readMs={median:samples[12],p95:samples[22]};metrics.transactions24Ms=performance.now()-start;
    metrics.connections=Number((await owner.query("SELECT count(*) FROM pg_stat_activity WHERE datname=current_database() AND application_name='muvlk-website-state'")).rows[0].count);
    assert.ok(metrics.connections<=4);
  });
  await check('Vercel refuses the filesystem fallback', async()=>{
    process.env.VERCEL='1';process.env.MUVLK_STATE_BACKEND='file';await assert.rejects(readStore('billing'),/unavailable/);delete process.env.VERCEL;process.env.MUVLK_STATE_BACKEND='postgres';
  });
  if(process.env.MUVLK_TEST_PG_HTTP==='1')await check('Production Next HTTP billing, OTP, outbox, revocation, readiness and safe outage responses over PostgreSQL TLS',async()=>{
    const {testPostgresHTTP}=await import('./test-postgres-http.mjs');
    metrics.http=await testPostgresHTTP({owner,runtimeRole,folder});
  });
  if(process.env.MUVLK_TEST_PG_HISTORY==='1')await check('Optional ciphertext adapter real PostgreSQL concurrency, cursor restart, isolation, rollback and retention',async()=>{
    const {testPostgresHistory}=await import('./test-postgres-history.mjs');
    metrics.history=await testPostgresHistory({owner,runtimeRole,connectionString:process.env.MUVLK_STATE_DATABASE_URL});
  });
  await fs.writeFile(path.join(folder,'result.json'),JSON.stringify({passed:true,checks,metrics,postgres:(await owner.query('SHOW server_version')).rows[0].server_version,databaseMode:process.env.MUVLK_STATE_DATABASE_MODE||'direct',supabaseHosted:false,syntheticOnly:true,productionTouched:false},null,2));
  console.log('Evidence: '+folder);
} catch(error) {
  await fs.writeFile(path.join(folder,'result.json'),JSON.stringify({passed:false,checks,error:error.name,syntheticOnly:true},null,2));
  console.error('FAIL: '+error.name+'; checks completed: '+checks.length+'; '+folder);
  console.error(String(error.stack).split('\n').filter(line=>line.trim().startsWith('at ')).join('\n'));
  process.exitCode=1;
} finally { await closeStatePool();await owner.end(); }
