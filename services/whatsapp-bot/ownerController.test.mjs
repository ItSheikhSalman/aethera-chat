import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createOwnerBotController } from './ownerController.mjs';
import { recoveryBinding, verifyRecoveryReceipt } from './ownerRecovery.mjs';

function fixture({recovery=true, registered=false, acquireFailure=false, persistedRegistered=true, sameNumber=false}={}) {
  const config={botNumber:'12025550101',adminNumber:sameNumber?'12025550101':'12025550102',hostname:'synthetic.pooler.supabase.com'};
  const databaseURL=new URL('postgresql://muvlk_bot_runtime.eurbslkwzxlluwgmwtjs@synthetic.pooler.supabase.com:6543/postgres');databaseURL.password=crypto.randomBytes(32).toString('hex');
  const env={MUVLK_BOT_DATABASE_URL:databaseURL.href,MUVLK_BOT_SUPABASE_PROJECT_REF:'eurbslkwzxlluwgmwtjs',WHATSAPP_BOT_NUMBER:config.botNumber,WHATSAPP_ADMIN_NUMBERS:config.adminNumber,WHATSAPP_STATE_SECRET:'synthetic-state-root'.repeat(4),MUVLK_BOT_STORAGE_POLICY:'supabase-postgres-v1',MUVLK_BILLING_DURABILITY_CONFIRMED:'1',MUVLK_BOT_WEB_PAIRING_APPROVED:'1',MUVLK_BOT_ENABLED:'0'};
  let clock=1800000000000, reads=0, claims=0, releases=0, connects=0, drains=0, callbacks, runtimeStarts=0, abandoned=0;
  const timers=[];
  const controller=createOwnerBotController({env,now:()=>clock,database:async()=>{reads++;},acquire:async()=>{claims++;if(acquireFailure)throw new Error('SYNTHETIC_SECRET');return {registered,snapshot:async()=>[],probe:async()=>true,release:async()=>{releases++;},abandon:async()=>{abandoned++;},remoteState:{settings:()=>({autoConnect:false}),loadAuth:async()=>({state:{creds:{registered:persistedRegistered,me:{id:config.botNumber+'@s.whatsapp.net'}}},drain:async()=>{}})}};},verifyRecovery:()=>recovery,
    connectionFactory:options=>{callbacks=options;return {connect:()=>{connects++;},disconnect:()=>{},drain:async()=>{drains++;},status:()=>({state:'pairing',qrImage:'data:image/png;base64,AAAA'})};},
    runtimeFactory:()=>({start:async()=>{runtimeStarts++;},stop:async()=>{},health:()=>({connected:true})}),schedule:(fn,ms)=>{const timer={fn,ms};timers.push(timer);return timer;},cancel:()=>{}});
  const command=action=>({id:crypto.randomUUID(),action,config,expiresAt:clock+90000});
  return {controller,env,config,command,timers,advance:ms=>{clock+=ms;},counts:()=>({reads,claims,releases,connects,drains,runtimeStarts}),abandoned:()=>abandoned,callbacks:()=>callbacks};
}
test('No startup traffic; a direct legacy pairing call still needs automatic account and storage verification',async()=>{
  const f=fixture();assert.deepEqual(f.counts(),{reads:0,claims:0,releases:0,connects:0,drains:0,runtimeStarts:0});
  assert.equal(await f.controller.execute(f.command('pair'),true),false);assert.equal(f.counts().connects,0);
  assert.equal(await f.controller.execute(f.command('verify'),true),true);assert.equal(f.controller.status().status.canPair,true);
  assert.equal(await f.controller.execute(f.command('pair'),true),true);assert.equal(f.counts().connects,1);
  await f.controller.stop();
});

test('Connect performs checks and private QR pairing under one expiring owner command',async()=>{
  const f=fixture();
  assert.equal(await f.controller.execute(f.command('connect'),true),true);
  assert.equal(f.counts().reads,1);assert.equal(f.counts().connects,1);assert.equal(f.counts().runtimeStarts,0);
  await f.controller.stop();assert.equal(f.counts().claims,f.counts().releases);
});

test('An authenticated owner configuration overrides stale deployment numbers before pairing',async()=>{
  const f=fixture({sameNumber:true});
  f.env.WHATSAPP_BOT_NUMBER='12025550108';f.env.WHATSAPP_ADMIN_NUMBERS='12025550109';
  assert.equal(await f.controller.execute(f.command('connect'),true),true);
  assert.equal(f.counts().connects,1);
  assert.equal(f.controller.status().status.qr,'data:image/png;base64,AAAA');
  await f.controller.stop();
});

test('A refused bridge cannot remain hidden as initial configuration-required status',async()=>{
  const f=fixture();
  assert.equal(await f.controller.execute(f.command('connect'),false),false);
  assert.equal(f.controller.status().status.error,'BRIDGE_CONFIGURATION_MISMATCH');
  assert.equal(f.counts().connects,0);await f.controller.stop();
});

test('Connect rejects unavailable storage, a mismatched bridge or identity, and expired requests',async()=>{
  for(const options of [{acquireFailure:true}]) {
    const f=fixture(options);assert.equal(await f.controller.execute(f.command('connect'),true),false);
    assert.equal(f.counts().connects,0);assert.equal(f.counts().runtimeStarts,0);await f.controller.stop();
  }
  for(const failure of ['bridge','host','identity','expired']) {
    const f=fixture(),command=f.command('connect');
    if(failure==='host')f.config.hostname='other.pooler.supabase.com';
    if(failure==='identity')f.config.botNumber='invalid';
    if(failure==='expired')f.advance(90001);
    assert.equal(await f.controller.execute(command,failure!=='bridge'),false);assert.equal(f.counts().connects,0);await f.controller.stop();
  }
});

test('Connect reuses a registered account without a receipt or a second activation flag',async()=>{
  const f=fixture({registered:true,recovery:false});f.env.MUVLK_BOT_ENABLED='0';f.env.MUVLK_BOT_WEB_PAIRING_APPROVED='0';
  assert.equal(await f.controller.execute(f.command('connect'),true),true);
  assert.equal(f.counts().connects,0);assert.equal(f.counts().runtimeStarts,1);await f.controller.stop();
});

test('Connect refuses a failed database probe and expiry during verification before making a socket',async()=>{
  const f=fixture();let clock=1800000000000,finishDatabase,releases=0;
  const controller=createOwnerBotController({env:f.env,now:()=>clock,database:()=>new Promise(resolve=>{finishDatabase=resolve;}),
    acquire:async()=>({registered:false,snapshot:async()=>[],release:async()=>{releases++;}}),verifyRecovery:()=>true,
    connectionFactory:()=>assert.fail('Expired connect must not create a socket')});
  const operation=controller.execute(f.command('connect'),true);clock+=90001;finishDatabase();
  assert.equal(await operation,false);await controller.stop();assert.equal(releases,1);
  const denied=createOwnerBotController({env:f.env,now:()=>1800000000000,database:async()=>{throw Error('Synthetic role denial');},
    acquire:()=>assert.fail('Failed database probe must not acquire state'),connectionFactory:()=>assert.fail('No socket on role denial')});
  assert.equal(await denied.execute(f.command('connect'),true),false);assert.equal(denied.status().status.database,'blocked');await denied.stop();
});
test('Stale verification, account mismatch and unavailable storage never create a WhatsApp socket',async()=>{
  for(const options of [{acquireFailure:true}]) {const f=fixture(options);await f.controller.execute(f.command('verify'),true);assert.equal(await f.controller.execute(f.command('pair'),true),false);assert.equal(f.counts().connects,0);await f.controller.stop();}
  const f=fixture();await f.controller.execute(f.command('verify'),true);f.advance(300001);assert.equal(await f.controller.execute(f.command('pair'),true),false);
  f.config.botNumber='invalid';assert.equal(await f.controller.execute(f.command('verify'),true),false);assert.equal(f.counts().connects,0);await f.controller.stop();
});
test('Private auth-only pairing ignores messages, refuses archive, expires and drains its state',async()=>{
  const f=fixture();await f.controller.execute(f.command('verify'),true);
  assert.equal(await f.controller.execute(f.command('pair'),false),false);
  await f.controller.execute(f.command('verify'),true);assert.equal(await f.controller.execute(f.command('pair'),true),true);
  await f.callbacks().onMessages({},{});await assert.rejects(f.callbacks().archiveAuth());
  await assert.rejects(f.callbacks().onConnected({user:{id:'12025550109@s.whatsapp.net'}}));
  assert.equal(f.controller.status().status.error,'IDENTITY_MISMATCH');
  f.timers.find(t=>t.ms===90000).fn();await new Promise(resolve=>setImmediate(resolve));
  assert.equal(f.counts().drains,1);assert.equal(f.counts().releases,f.counts().claims);await f.controller.stop();
});
test('Registered reconnect uses the existing runtime after account and storage checks',async()=>{
  const f=fixture({registered:true});await f.controller.execute(f.command('verify'),true);assert.equal(f.controller.status().status.canPair,false);
  assert.equal(await f.controller.execute(f.command('recover'),true),true);
  assert.equal(f.counts().runtimeStarts,1);await f.controller.stop();assert.equal(f.counts().releases,f.counts().claims);
});
test('Pairing success is not reported until encrypted registered credentials can be reopened; failure retains the lease',async()=>{
  for(const persistedRegistered of [true,false]) {
    const f=fixture({persistedRegistered});await f.controller.execute(f.command('verify'),true);await f.controller.execute(f.command('pair'),true);
    await f.callbacks().onConnected({user:{id:f.config.botNumber+'@s.whatsapp.net'}});f.timers.find(t=>t.ms===0).fn();await new Promise(resolve=>setImmediate(resolve));
    assert.equal(f.controller.status().status.registered,persistedRegistered);
    assert.equal(f.counts().runtimeStarts,persistedRegistered?1:0);
    assert.equal(f.controller.status().status.connection,persistedRegistered?'connected':'disconnected');
    assert.equal(f.abandoned(),persistedRegistered?0:1);assert.equal(f.counts().drains,1);
    await f.controller.stop();
  }
});
test('Shutdown during prerequisite acquisition cannot race into a live connection',async()=>{
  const f=fixture();let continueDatabase,releases=0;
  const controller=createOwnerBotController({env:f.env,now:()=>1800000000000,database:()=>new Promise(resolve=>{continueDatabase=resolve;}),
    acquire:async()=>({snapshot:async()=>[],release:async()=>{releases++;}}),connectionFactory:()=>assert.fail('No connection during shutdown')});
  const operation=controller.execute(f.command('verify'),true),stop=controller.stop();continueDatabase();
  assert.equal(await operation,false);await stop;assert.equal(releases,1);
});
test('Independent recovery receipts reject tampering, expired evidence and mismatched state, identity or root',()=>{
  const f=fixture(), records=[{id:'a'.repeat(64),revision:1,envelope:'synthetic'}], now=1800000000000;
  const {privateKey,publicKey}=crypto.generateKeyPairSync('ed25519');
  const proof={version:1,...recoveryBinding(f.env,f.config,records),verifiedAt:now,expiresAt:now+60000,offMachineReadBack:true,isolatedRestore:true};
  f.env.MUVLK_BOT_RECOVERY_PUBLIC_KEY=publicKey.export({type:'spki',format:'pem'});
  f.env.MUVLK_BOT_RECOVERY_RECEIPT=JSON.stringify({proof,signature:crypto.sign(null,Buffer.from(JSON.stringify(proof)),privateKey).toString('base64url')});
  assert.equal(verifyRecoveryReceipt(f.env,f.config,records,now),true);
  assert.equal(verifyRecoveryReceipt(f.env,f.config,records,now+60000),false);
  assert.equal(verifyRecoveryReceipt(f.env,f.config,[{...records[0],revision:2}],now),false);
  assert.equal(verifyRecoveryReceipt(f.env,{...f.config,botNumber:'12025550109'},records,now),false);
  assert.equal(verifyRecoveryReceipt({...f.env,WHATSAPP_STATE_SECRET:'wrong'.repeat(10)},f.config,records,now),false);
});

test('One Connect pairs and starts OTP/plan runtime without manual recovery or release flags',async()=>{
  const f=fixture({recovery:false});f.env.MUVLK_BOT_WEB_PAIRING_APPROVED='0';f.env.MUVLK_BOT_ENABLED='0';
  assert.equal(await f.controller.execute(f.command('connect'),true),true);
  await f.callbacks().onConnected({user:{id:f.config.botNumber+'@s.whatsapp.net'}});
  f.timers.find(t=>t.ms===0).fn();await new Promise(resolve=>setImmediate(resolve));
  assert.equal(f.counts().runtimeStarts,1);assert.equal(f.controller.status().status.connection,'connected');
  assert.equal(f.controller.status().pairingId,null);assert.equal(f.controller.status().status.qr,undefined);
  await f.controller.stop();assert.equal(f.counts().claims,f.counts().releases);
});

test('A shared bot/admin number can pair and reconnect under the same verified identity',async()=>{
  for (const registered of [false,true]) {
    const f=fixture({sameNumber:true,registered});
    assert.equal(f.config.botNumber,f.config.adminNumber);
    assert.equal(await f.controller.execute(f.command('connect'),true),true);
    if (!registered) {
      await f.callbacks().onConnected({user:{id:f.config.botNumber+'@s.whatsapp.net'}});
      f.timers.find(t=>t.ms===0).fn();await new Promise(resolve=>setImmediate(resolve));
    }
    assert.equal(f.counts().runtimeStarts,1);assert.equal(f.controller.status().status.connection,'connected');
    await f.controller.stop();assert.equal(f.counts().claims,f.counts().releases);
  }
});
