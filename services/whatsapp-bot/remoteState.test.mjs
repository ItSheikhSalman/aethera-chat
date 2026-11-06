import {test} from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import {remoteCodec} from './remoteCodec.mjs';
import {openRemoteStore,botDatabaseOptions} from './remoteStore.mjs';
import {acquireRemoteBotState} from './remoteState.mjs';
import {createEventInbox} from './inbox.mjs';
import {createNotificationDelivery} from './delivery.mjs';
import {fixture,memoryDatabase} from './remoteFixtures.mjs';

test('Remote encryption authenticates namespace, record identity, revision and ciphertext; indices hide names',()=>{
  const f=fixture(),codec=remoteCodec(f.secret),record=codec.seal('settings.json',{private:'synthetic-canary'},7);
  assert(!JSON.stringify(record).includes('synthetic-canary'));assert(!JSON.stringify(record).includes('settings.json'));
  assert.deepEqual(codec.open(record),{name:'settings.json',value:{private:'synthetic-canary'}});
  for(const changed of [{...record,revision:8},{...record,id:'f'.repeat(64)},{...record,envelope:record.envelope.slice(0,-8)+'AAAAAAAA'}])assert.throws(()=>codec.open(changed));
  assert.throws(()=>remoteCodec('wrong-key'.repeat(8)).open(record));assert.throws(()=>remoteCodec(f.secret,'another-namespace'));
  assert.throws(()=>codec.seal('../settings.json',{},1));assert.throws(()=>codec.seal('settings.json',{x:'x'.repeat(2*1024*1024)},1));codec.close();
});
test('Database credentials enforce dedicated roles, Supabase host and certificate/hostname verification',()=>{
  const configured=new URL('postgresql://muvlk_bot_runtime@db.eurbslkwzxlluwgmwtjs.supabase.co/postgres');
  configured.password=crypto.randomBytes(32).toString('hex');const url=configured.href;
  const options=botDatabaseOptions({MUVLK_BOT_SUPABASE_PROJECT_REF:'eurbslkwzxlluwgmwtjs',MUVLK_BOT_DATABASE_URL:url});assert.equal(options.ssl.rejectUnauthorized,true);assert.equal(options.max,1);
  assert.equal(typeof options.ssl.checkServerIdentity,'function');
  for(const bad of [url.replace('muvlk_bot_runtime','postgres'),url+'?sslmode=disable',url.replace('db.eurbslkwzxlluwgmwtjs.supabase.co','example.test'),url.replace('muvlk_bot_runtime','muvlk_bot_import')])assert.throws(()=>botDatabaseOptions({MUVLK_BOT_SUPABASE_PROJECT_REF:'eurbslkwzxlluwgmwtjs',MUVLK_BOT_DATABASE_URL:bad}));
  assert.throws(()=>botDatabaseOptions({MUVLK_BOT_SUPABASE_PROJECT_REF:'eurbslkwzxlluwgmwtjs',MUVLK_BOT_DATABASE_URL:url,MUVLK_BOT_DATABASE_CA_PEM_BASE64:'not-a-cert'}));
  assert.throws(()=>botDatabaseOptions({NODE_ENV:'test',RENDER:'true',MUVLK_BOT_TEST_DATABASE:'1',MUVLK_BOT_SUPABASE_PROJECT_REF:'eurbslkwzxlluwgmwtjs',MUVLK_BOT_DATABASE_URL:url.replace('db.eurbslkwzxlluwgmwtjs.supabase.co','127.0.0.1')}));
});
test('Complete process/local-filesystem loss retains pairing, key deletions and inbox after clean remote restart',async()=>{
  const f=fixture(),db=memoryDatabase(f.records);
  const state=await acquireRemoteBotState(f.env,{backend:db.backend()});
  const auth=await state.remoteState.loadAuth();assert.equal(auth.state.creds.registered,true);
  await auth.state.keys.set({session:{'synthetic-key':{data:Buffer.from('synthetic')}}});
  assert.deepEqual((await auth.state.keys.get('session',['synthetic-key']))['synthetic-key'].data,Buffer.from('synthetic'));
  await auth.state.keys.set({session:{'synthetic-key':null}});await auth.saveCreds();await auth.drain();
  await createEventInbox(null,state.remoteState.inbox).processEvent('synthetic-event',async()=>{});
  await assert.rejects(acquireRemoteBotState(f.env,{backend:db.backend()}));await state.release();
  const restarted=await acquireRemoteBotState(f.env,{backend:db.backend()});
  assert.equal(await createEventInbox(null,restarted.remoteState.inbox).processEvent('synthetic-event',()=>assert.fail('replayed')),false);
  const auth2=await restarted.remoteState.loadAuth();assert.equal(auth2.state.creds.registered,true);
  assert.equal((await auth2.state.keys.get('session',['synthetic-key']))['synthetic-key'],null);await auth2.drain();await restarted.release();
  assert.equal(fs.existsSync('remote-auth-not-a-directory'),false);
});
test('Remote guard rejects missing state, changed identity, mixed paths and unregistered credentials without pairing',async()=>{
  const f=fixture();
  for(const patch of [{WHATSAPP_BOT_NUMBER:'12025550109'},{MUVLK_BOT_STATE_DIR:'/tmp/fake'},{MUVLK_BOT_STORAGE_POLICY:'unsupported'},{WHATSAPP_STATE_SECRET:''},{MUVLK_API_URL:'http://example.test'}]) {
    const db=memoryDatabase(f.records);await assert.rejects(acquireRemoteBotState({...f.env,...patch},{backend:db.backend()}));
  }
  const db=memoryDatabase(f.records.slice(1));await assert.rejects(acquireRemoteBotState(f.env,{backend:db.backend()}));
  const codec=remoteCodec(f.secret),db2=memoryDatabase(f.records);
  const id=codec.id('auth_session/creds.json');db2.rows.set(id,codec.seal('auth_session/creds.json',{registered:false},1));codec.close();
  await assert.rejects(acquireRemoteBotState(f.env,{backend:db2.backend()}));assert(db2.lease);
});

test('Owner setup updates the administrator while retaining the registered WhatsApp identity and history',async()=>{
  const f=fixture(),db=memoryDatabase(f.records);
  const original=await acquireRemoteBotState(f.env,{backend:db.backend()});
  const auth=await original.remoteState.loadAuth();auth.state.creds.me={id:f.env.WHATSAPP_BOT_NUMBER+'@s.whatsapp.net'};
  await auth.saveCreds();await auth.drain();
  await createEventInbox(null,original.remoteState.inbox).processEvent('saved-event',async()=>{});await original.release();
  const codec=remoteCodec(f.secret),before=new Map(db.rows);
  const configured=await acquireRemoteBotState({...f.env,WHATSAPP_ADMIN_NUMBERS:f.env.WHATSAPP_BOT_NUMBER},{backend:db.backend(),setup:true});
  assert.equal(configured.remoteState.settings().adminNumbers,f.env.WHATSAPP_BOT_NUMBER);
  assert.equal(configured.registered,true);await configured.release();
  for(const [id,row] of before)if(id!==codec.id('settings.json'))assert.deepEqual(db.rows.get(id),row);
  const snapshot=structuredClone([...db.rows]);
  await assert.rejects(acquireRemoteBotState({...f.env,WHATSAPP_BOT_NUMBER:'12025550109'},{backend:db.backend(),setup:true}));
  assert.deepEqual([...db.rows],snapshot,'Different registered account must never be overwritten');codec.close();
});
for(const position of ['before','after'])test('A '+position+'-commit failure prevents send, poisons the worker and retains its durable lease',async()=>{
  const f=fixture(),db=memoryDatabase(f.records);let failures=0,sends=0;
  const store=await openRemoteStore({backend:db.backend(),secret:f.secret,onFailure:()=>failures++});db.failPut=position;
  await assert.rejects(createEventInbox(null,store.document('event-inbox.json')).processEvent('event',async()=>sends++));
  assert.equal(sends,0);assert.equal(await store.probe(),false);await store.release();assert(db.lease);assert.equal(failures,1);
  await assert.rejects(openRemoteStore({backend:db.backend(),secret:f.secret}));
});
test('Uncertain sends survive restart and are never automatically resent; ACK retries do not resend',async()=>{
  const f=fixture(),db=memoryDatabase(f.records);let store=await openRemoteStore({backend:db.backend(),secret:f.secret});let sends=0,ackFails=true;
  const item={id:'synthetic-review',to:'12025550102',type:'payment_review',text:'synthetic'};
  const options=()=>({config:()=>({apiUrl:'https://example.test',bridgeSecret:'synthetic',adminNumbers:'12025550102'}),connected:()=>true,storage:store.document('notification-delivery.json'),
    send:async()=>{sends++;return {key:{id:'synthetic-msg'}};},fetcher:async(_url,opts)=>opts?.method==='POST'?{ok:!ackFails}:{ok:true,json:async()=>({notifications:[item]})}});
  await assert.rejects(createNotificationDelivery(options()).pump());await store.release();
  store=await openRemoteStore({backend:db.backend(),secret:f.secret});ackFails=false;await createNotificationDelivery(options()).pump();assert.equal(sends,1);
  item.id='uncertain';const bad=options();bad.send=async()=>{sends++;throw new Error('ambiguous');};await assert.rejects(createNotificationDelivery(bad).pump());await store.release();
  store=await openRemoteStore({backend:db.backend(),secret:f.secret});await assert.rejects(createNotificationDelivery(options()).pump(),/reconciliation/);assert.equal(sends,2);await store.release();
});
test('Stale writer is rejected by its next probe/write; crash leases have no automatic expiry',async()=>{
  const f=fixture(),db=memoryDatabase(f.records),store=await openRemoteStore({backend:db.backend(),secret:f.secret});
  db.lease=crypto.randomUUID();assert.equal(await store.probe(),false);
  await assert.rejects(store.document('event-inbox.json').write({}));await store.release();assert(db.lease);
});
