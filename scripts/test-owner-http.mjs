import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { digest, totp } from '../src/lib/server/ownerAuth.mjs';
import { WORKER_WAKE_PATH, channelKey, signPacket, packetHeaders, verifyPacket, packetFrom, bridgeProof } from '../services/whatsapp-bot/ownerChannel.mjs';

// No listener, production files, remote database, provider API or WhatsApp.
fs.mkdirSync('artifacts',{recursive:true});
const directory=fs.mkdtempSync(path.resolve('artifacts/owner-http-synthetic-'));
const clockOriginal=Date.now;let clock=1800000000000;Date.now=()=>clock;
const advance=()=>{clock+=30000;};
const origin='http://127.0.0.1:43219', bootstrap=crypto.randomBytes(32).toString('base64url'), bridgeKey=crypto.randomBytes(32).toString('base64url');
const controlKey=channelKey({WHATSAPP_BRIDGE_SECRET:bridgeKey});
const password='synthetic-owner-http-password', secret='GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
Object.assign(process.env,{NODE_ENV:'test',VERCEL:'',RENDER:'',MUVLK_OWNER_WEB_ENABLED:'1',MUVLK_OWNER_CONTROL_ENABLED:'1',MUVLK_OWNER_ORIGIN:origin,MUVLK_DATA_DIR:directory,MUVLK_STATE_BACKEND:'file',MUVLK_STORAGE_SECRET:crypto.randomBytes(32).toString('hex'),SESSION_SECRET:crypto.randomBytes(32).toString('hex'),
  MUVLK_OWNER_BOOTSTRAP_SHA256:digest(bootstrap),MUVLK_OWNER_BOOTSTRAP_EXPIRES_AT:String(clock+600000),MUVLK_OWNER_CONTROL_SECRET:'ignored-legacy-override',WHATSAPP_BRIDGE_SECRET:bridgeKey,WHATSAPP_ADMIN_NUMBERS:'12025550101',WHATSAPP_BOT_NUMBER:'12025550101'});
const {ownerRequest}=await import('../src/lib/server/ownerControl.js');
const {updateStore}=await import('../src/lib/server/sharedStore.js');
function request(operation,{method='GET',cookie='',csrf,body,originHeader=origin,headers={}}={}) {
  return ownerRequest(new Request(origin+'/api/owner/'+operation,{method,headers:{...(cookie?{cookie}:{}),...(method==='POST'?{'Content-Type':'application/json',Origin:originHeader}:{}),...(csrf?{'X-Muvlk-Owner-CSRF':csrf}:{}),...headers},...(body!==undefined?{body:JSON.stringify(body)}:{})}),operation);
}
test('Real owner handlers enforce MFA/CSRF, encrypted persistence, replay-safe worker dispatch, private QR and billing reuse',async()=>{
  const unauth=await request('status',{cookie:'muvlk_dev_session=synthetic-developer'});assert.equal(unauth.status,401);assert.match(unauth.headers.get('cache-control'),/no-store/);
  const originalFetch=globalThis.fetch;let wakes=0;
  globalThis.fetch=async(url,options)=>{assert.equal(url,'https://muvlk.onrender.com'+WORKER_WAKE_PATH);assert.equal(options.redirect,'error');wakes++;
    const packet=packetFrom(new Headers(options.headers),options.body);assert.deepEqual(verifyPacket(controlKey,'owner-wake',packet),{action:'wake'});
    const reply=signPacket(controlKey,'worker-wake',{state:'starting',reason:''},packet.nonce);
    return new Response(reply.body,{status:200,headers:packetHeaders(reply)});};
  assert.equal((await request('wake',{method:'POST',body:{}})).status,401);assert.equal(wakes,0);
  const first=await request('session'), info=await first.json(), preauth=first.headers.get('set-cookie').split(';')[0];
  assert.equal(info.bootstrapAvailable,true);
  assert.equal(info.setupRequired,true);
  const premature=await request('login',{method:'POST',cookie:preauth,csrf:info.csrf,body:{code:'123456'}});
  assert.equal(premature.status,409);assert.equal((await premature.json()).error,'OWNER_SETUP_REQUIRED');
  assert.equal((await request('bootstrap',{method:'POST',cookie:preauth,csrf:info.csrf,originHeader:'https://evil.test',body:{}})).status,403);
  for(let i=0;i<5;i++)assert.equal((await request('bootstrap',{method:'POST',cookie:preauth,csrf:info.csrf,body:{token:'untrusted'}})).status,401);
  const limited=await request('bootstrap',{method:'POST',cookie:preauth,csrf:info.csrf,body:{token:bootstrap,password,secret,code:totp(secret,Math.floor(clock/30000))}});
  assert.equal(limited.status,429);assert.equal(limited.headers.get('retry-after'),'300');assert.match(limited.headers.get('cache-control'),/no-store/);
  assert.deepEqual(await limited.json(),{error:'RATE_LIMITED',retryAfterSeconds:300});
  assert.equal((await (await request('session')).json()).retryAfterSeconds,300);
  clock+=300000;
  const enrolled=await request('bootstrap',{method:'POST',cookie:preauth,csrf:info.csrf,body:{token:bootstrap,password,secret,code:totp(secret,Math.floor(clock/30000))}});
  assert.equal(enrolled.status,200);const session=await enrolled.json(), cookie=enrolled.headers.get('set-cookie').split(';')[0];
  assert.match(enrolled.headers.get('set-cookie'),/HttpOnly; SameSite=Strict/);
  for(let i=0;i<6;i++) {const response=await request('wake',{method:'POST',cookie,csrf:session.csrf,body:{}});assert.equal(response.status,202);assert.equal((await response.json()).workerState,'starting');}
  assert.equal((await request('wake',{method:'POST',cookie,csrf:session.csrf,body:{}})).status,429);assert.equal(wakes,6);globalThis.fetch=originalFetch;
  const config={botNumber:'12025550101',adminNumber:'12025550101',hostname:'synthetic.pooler.supabase.com'};
  async function action(name,payload={}) {advance();const result=await request('reauthenticate',{method:'POST',cookie,csrf:session.csrf,body:{action:name,payload,password,code:totp(secret,Math.floor(clock/30000))}});assert.equal(result.status,200);const {ticket}=await result.json();await worker();return request('action',{method:'POST',cookie,csrf:session.csrf,body:{action:name,payload,ticket}});}
  assert.equal((await request('action',{method:'POST',cookie,body:{action:'configure',payload:config}})).status,403);
  assert.equal((await request('action',{method:'POST',cookie,csrf:session.csrf,body:{action:'configure',payload:config}})).status,200);
  assert.equal((await action('configure',config)).status,200);
  const stored=fs.readFileSync(path.join(directory,'bot_sessions.json'),'utf8');
  for(const value of [config.botNumber,config.adminNumber,password,secret,bootstrap])assert(!stored.includes(value));
  let command;
  async function worker(extra={}) {
    const nonce=crypto.randomBytes(24).toString('base64url');
    const packet=signPacket(controlKey,'worker',{status:{database:'verified',storage:'verified',recovery:'verified',connection:'disconnected',canPair:true},bridgeProof:bridgeProof(process.env.WHATSAPP_BRIDGE_SECRET,nonce),...extra},nonce,clock);
    const make=()=>ownerRequest(new Request(origin+'/api/owner/worker',{method:'POST',headers:packetHeaders(packet),body:packet.body}),'worker');
    const result=await make();assert.equal(result.status,200);const data=verifyPacket(controlKey,'website',packetFrom(result.headers,await result.text()),clock);
    assert.equal((await make()).status,409);return data;
  }
  assert.equal((await request('worker',{method:'POST',body:{}})).status,401);
  process.env.WHATSAPP_ADMIN_NUMBERS='12025550102';
  process.env.WHATSAPP_BOT_NUMBER='12025550103';
  assert.equal((await worker()).bridgeVerified,true,'Saved owner numbers must not invalidate a matching bridge secret');
  const {getBotNumber,adminNumbers,botLink}=await import('../src/lib/server/whatsappAuth.js');
  assert.equal(await getBotNumber(),config.botNumber);
  assert.deepEqual(await adminNumbers(),[config.adminNumber]);
  assert.match(await botLink(),new RegExp(config.botNumber));
  await worker();assert.equal((await action('verify')).status,200);
  command=(await worker()).command;assert.equal(command.action,'verify');assert.equal((await worker()).command,null,'Delivered work is never redelivered');
  await worker({completed:command.id,ok:true});
  assert.equal((await request('action',{method:'POST',cookie,csrf:session.csrf,body:{action:'connect',payload:{}}})).status,200);command=(await worker()).command;assert.equal(command.action,'connect');
  const {createOwnerBotController}=await import('../services/whatsapp-bot/ownerController.mjs');
  const {createWhatsAppConnection}=await import('../services/whatsapp-bot/connection.mjs');
  const {freshOwnerRecords}=await import('../services/whatsapp-bot/ownerStatePreparation.mjs');
  const {acquireRemoteBotState}=await import('../services/whatsapp-bot/remoteState.mjs');
  const {memoryDatabase}=await import('../services/whatsapp-bot/remoteFixtures.mjs');
  const workerEnv={MUVLK_BOT_SUPABASE_PROJECT_REF:'eurbslkwzxlluwgmwtjs',MUVLK_BOT_SUPAVISOR_HOST:config.hostname,
    MUVLK_BOT_DATABASE_URL:'postgresql://muvlk_bot_runtime.eurbslkwzxlluwgmwtjs@'+config.hostname+':6543/postgres',
    WHATSAPP_STATE_SECRET:crypto.randomBytes(32).toString('hex'),WHATSAPP_BRIDGE_SECRET:bridgeKey,MUVLK_API_URL:'https://example.test',
    WHATSAPP_BOT_NUMBER:'12025550103',WHATSAPP_ADMIN_NUMBERS:'12025550102'};
  const workerURL=new URL(workerEnv.MUVLK_BOT_DATABASE_URL);workerURL.password=crypto.randomBytes(32).toString('hex');workerEnv.MUVLK_BOT_DATABASE_URL=workerURL.href;
  const db=memoryDatabase(await freshOwnerRecords(workerEnv)), events=new EventEmitter();
  const controller=createOwnerBotController({env:workerEnv,database:async()=>{},
    acquire:(env,options)=>acquireRemoteBotState(env,{...options,backend:db.backend()}),
    connectionFactory:options=>createWhatsAppConnection({...options,fetchVersion:async()=>({version:[2,3000,1]}),
      makeSocket:()=>({ev:events,end:()=>events.removeAllListeners()})})});
  let generatedQR;
  try {
    assert.equal(await controller.execute(command,true),true,JSON.stringify(controller.status()));
    for(let i=0;i<200&&!events.listenerCount('connection.update');i++)await new Promise(resolve=>setTimeout(resolve,10));
    assert(events.listenerCount('connection.update'),'Connect must reach the WhatsApp transport');
    events.emit('connection.update',{qr:'synthetic-whatsapp-transport-pairing-challenge'});
    for(let i=0;i<200&&!controller.status().status.qr;i++)await new Promise(resolve=>setTimeout(resolve,10));
    generatedQR=controller.status().status.qr;assert.match(generatedQR,/^data:image\/png;base64,/);
    await worker({completed:command.id,ok:true,...controller.status()});
  } finally {await controller.stop();}
  const ownerView=await (await request('status',{cookie})).json();assert.equal(ownerView.status.qr,generatedQR);
  assert(!JSON.stringify(ownerView).includes(config.botNumber));assert(!JSON.stringify(ownerView).includes(secret));
  assert.equal((await request('status',{cookie:'muvlk_dev_session=synthetic-developer'})).status,401);
  process.env.MUVLK_OWNER_CONTROL_ENABLED='0';
  const alwaysOn=await (await request('status',{cookie})).json();
  assert.equal(alwaysOn.controlsEnabled,true);assert.equal(alwaysOn.config.accountsDistinct,false);
  assert.equal(alwaysOn.status.qr,generatedQR);
  assert.equal((await request('worker',{method:'POST',body:{}})).status,401);
  await worker({status:{connection:'pairing',qr:'data:image/png;base64,AAAA'},pairingId:command.id});
  delete process.env.MUVLK_OWNER_CONTROL_ENABLED;
  clock+=90001;assert.equal((await (await request('status',{cookie})).json()).status.qr,undefined);
  await updateStore('billing',{orders:[],subscriptions:{},audit:[],whatsappNotifications:[]},data=>{data.orders.push({orderId:'MV0123456789ABCDEF',provider:'whatsapp',status:'SUBMITTED',planId:'synthetic',amount:1,currency:'USD',transactionId:'SYNTHETIC',phone:'12025550109'});});
  const reviews=await (await request('billing',{cookie})).json();assert.equal(reviews.orders.length,1);assert(!JSON.stringify(reviews).includes('12025550109'));
  assert.equal((await action('billing',{orderId:'MV0123456789ABCDEF',approve:false,reason:'Synthetic review'})).status,200);
  assert.equal((await (await request('billing',{cookie})).json()).orders.length,0);
  assert.equal((await request('logout',{method:'POST',cookie,csrf:session.csrf,body:{}})).status,200);
  assert.equal((await request('status',{cookie})).status,401);
  Date.now=clockOriginal;
});
