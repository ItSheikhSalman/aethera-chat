import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createOwnerAuth, digest, totp } from '../src/lib/server/ownerAuth.mjs';
import { poolerHostname, actionPayload } from '../src/lib/owner/protocol.mjs';
import { signPacket, verifyPacket, sanitizedStatus, channelKey } from '../services/whatsapp-bot/ownerChannel.mjs';

const password = 'synthetic-owner-test-password-only';
const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
function fixture() {
  let clock = 1800000000000, document = { sessions: { preserved: true } }, tail = Promise.resolve();
  const token = crypto.randomBytes(32).toString('base64url');
  const env = { MUVLK_OWNER_BOOTSTRAP_SHA256: digest(token), MUVLK_OWNER_BOOTSTRAP_EXPIRES_AT: String(clock + 600000) };
  const mutate = callback => { const result = tail.then(async () => { const draft = structuredClone(document), result = await callback(draft); document = draft; return result; }); tail = result.catch(()=>{}); return result; };
  const manager = () => createOwnerAuth({ mutate, env, now:()=>clock });
  return { manager, env, token, code:()=>totp(secret,Math.floor(clock/30000)), advance:(ms=30000)=>{clock+=ms;}, document:()=>document,
    enroll:(input={})=>manager().bootstrap({token,password,secret,code:totp(secret,Math.floor(clock/30000)),...input}) };
}
test('Supavisor host parser normalizes case/whitespace but rejects URLs, ports, credentials and non-Supabase hosts', () => {
  assert.equal(poolerHostname('  SYNTHETIC-1.pooler.supabase.com  '), 'synthetic-1.pooler.supabase.com');
  for (const value of ['https://synthetic.pooler.supabase.com','user:pass@synthetic.pooler.supabase.com','synthetic.pooler.supabase.com:6543','synthetic.pooler.supabase.com/x','synthetic.pooler.supabase.com?x','synthetic.pooler.supabase.com.evil.test','-bad.pooler.supabase.com','bad-.pooler.supabase.com','a.b.pooler.supabase.com','https://example.test']) assert.throws(()=>poolerHostname(value));
  const shared={botNumber:'12025550101',adminNumber:'12025550101',hostname:'synthetic.pooler.supabase.com'};
  assert.deepEqual(actionPayload('configure',{...shared,botNumber:'+1 (202) 555-0101'}),shared);
  assert.deepEqual(actionPayload('configure',{botNumber:'+1 (202) 555-0101',hostname:shared.hostname}),shared);
  assert.equal(actionPayload('configure',{...shared,adminNumber:'12025550102'}).adminNumber,'12025550102');
  assert.throws(()=>actionPayload('configure',{...shared,adminNumber:''}));
});
test('TOTP matches RFC 6238 truncation and bootstrap is single-use with persistent owner identity', async () => {
  assert.equal(totp(secret,1),'287082');
  const f=fixture(), session=await f.enroll();
  assert.equal((await f.manager().info(session.token)).authenticated,true);
  await assert.rejects(f.enroll(),{code:'AUTHENTICATION_FAILED'});
  assert.deepEqual(f.document().sessions,{preserved:true});
  assert(!JSON.stringify(f.document()).includes(password));
  assert(!JSON.stringify(f.document()).includes(f.token));
});

test('Explicit authenticator-only enrollment needs a private bootstrap and allows code-only login and action approval', async () => {
  const f=fixture();
  await assert.rejects(f.enroll({method:'authenticator',password:undefined,token:'untrusted'}),{code:'AUTHENTICATION_FAILED'});
  await assert.rejects(f.enroll({method:'arbitrary'}),{code:'AUTHENTICATION_FAILED'});
  const enrolled=await f.enroll({method:'authenticator',password:undefined});
  assert.equal(enrolled.loginMethod,'authenticator');
  assert.equal(f.document().ownerControl.credential.hash,undefined);
  assert.equal((await f.manager().info(enrolled.token)).loginMethod,'authenticator');
  await assert.rejects(f.enroll({method:'authenticator'}),{code:'AUTHENTICATION_FAILED'});
  await assert.rejects(f.manager().login({code:f.code()}),{code:'AUTHENTICATION_FAILED'});
  f.advance();
  const attempts=await Promise.allSettled([f.manager().login({code:f.code()}),f.manager().login({code:f.code()})]);
  assert.equal(attempts.filter(item=>item.status==='fulfilled').length,1);
  const session=attempts.find(item=>item.status==='fulfilled').value;
  assert.equal((await f.manager().info(enrolled.token)).authenticated,false);
  f.advance();
  const approval=await f.manager().reauthenticate(session.token,session.csrf,{action:'disconnect',payload:{},code:f.code()});
  await assert.rejects(f.manager().authorized(session.token,session.csrf,(_s,r)=>f.manager().consume(r,approval.ticket,'pair',{})),{code:'REAUTHENTICATION_REQUIRED'});
  await f.manager().authorized(session.token,session.csrf,(_s,r)=>f.manager().consume(r,approval.ticket,'disconnect',{}));
  await assert.rejects(f.manager().authorized(session.token,session.csrf,(_s,r)=>f.manager().consume(r,approval.ticket,'disconnect',{})),{code:'REAUTHENTICATION_REQUIRED'});
  await f.manager().logout(session.token,session.csrf);
  await assert.rejects(f.manager().authorized(session.token,session.csrf,()=>{}),{code:'OWNER_REQUIRED'});
});

test('Existing password/TOTP credentials cannot be downgraded by request fields or missing passwords', async () => {
  const f=fixture(), enrolled=await f.enroll();f.advance();
  delete f.document().ownerControl.credential.method; // Existing pre-change record.
  assert.equal((await f.manager().info(enrolled.token)).loginMethod,'password-totp');
  await assert.rejects(f.manager().login({method:'authenticator',code:f.code()}),{code:'AUTHENTICATION_FAILED'});
  await assert.rejects(f.manager().reauthenticate(enrolled.token,enrolled.csrf,{action:'disconnect',payload:{},method:'authenticator',code:f.code()}),{code:'AUTHENTICATION_FAILED'});
  assert.equal((await f.manager().login({password,code:f.code()})).loginMethod,'password-totp');
  f.document().ownerControl.credential.method='invalid';
  await assert.rejects(f.manager().info(''),{code:'UNAVAILABLE'});
});

test('Authenticator-only attempts are persistently limited across fresh manager instances and time windows', async () => {
  const f=fixture();await f.enroll({method:'authenticator',password:undefined});
  for(let i=0;i<20;i++) {
    if(i>0 && i%7===0)f.advance(5*60000);
    await assert.rejects(f.manager().login({code:'invalid'}),{code:'AUTHENTICATION_FAILED'});
  }
  f.advance(5*60000);
  await assert.rejects(f.manager().login({code:f.code()}),{code:'RATE_LIMITED'});
  assert.equal(f.document().ownerControl.buckets['authenticator-hour'].count,21);
  f.advance(60*60000);
  assert.equal((await f.manager().login({code:f.code()})).loginMethod,'authenticator');
  const audit=JSON.stringify(f.document().ownerControl.audit);
  assert(!audit.includes(secret));assert(!audit.includes('invalid'));
});

test('Expired first-time setup never becomes a login form or consumes login attempts', async () => {
  const f=fixture();f.advance(600001);
  const info=await f.manager().info('');
  assert.equal(info.setupRequired,true);assert.equal(info.bootstrapAvailable,false);
  assert.equal(info.bootstrapExpiresInSeconds,0);
  for(let i=0;i<10;i++)await assert.rejects(f.manager().login({code:f.code()}),{code:'OWNER_SETUP_REQUIRED'});
  await assert.rejects(f.enroll({method:'authenticator'}),{code:'BOOTSTRAP_UNAVAILABLE'});
  assert.deepEqual(f.document().ownerControl.buckets,{});
  assert.equal(f.document().ownerControl.credential,undefined);
});

test('Enrollment diagnoses a mismatched authenticator only after verifying the private token', async () => {
  const f=fixture(), wrongCode=String((Number(f.code())+1)%1000000).padStart(6,'0');
  await assert.rejects(f.enroll({token:'untrusted',code:wrongCode}),{code:'AUTHENTICATION_FAILED'});
  await assert.rejects(f.enroll({code:wrongCode}),{code:'ENROLLMENT_CODE_INVALID'});
  const session=await f.enroll({method:'authenticator',token:' '+f.token+'\r\n',code:' '+f.code()+' '});
  assert.equal((await f.manager().info(session.token)).authenticated,true);
  await assert.rejects(f.enroll(),{code:'AUTHENTICATION_FAILED'});
});

test('Bootstrap cooldown survives recreation and status reads without extending its deadline', async () => {
  const f=fixture();
  for(let i=0;i<5;i++)await assert.rejects(f.enroll({token:'untrusted'}),{code:'AUTHENTICATION_FAILED'});
  await assert.rejects(f.enroll(),{code:'RATE_LIMITED',retryAfterSeconds:300});
  const bucket=structuredClone(f.document().ownerControl.buckets.bootstrap);
  assert.equal((await f.manager().info('')).retryAfterSeconds,300);
  assert.deepEqual(f.document().ownerControl.buckets.bootstrap,bucket);
  f.advance(120000);
  await assert.rejects(f.enroll(),{code:'RATE_LIMITED',retryAfterSeconds:180});
  f.advance(180000);assert.equal((await f.manager().info('')).retryAfterSeconds,0);
  assert.equal((await f.enroll({method:'authenticator'})).loginMethod,'authenticator');
});

test('Cooldown reflects the longest exhausted login window and existing TOTP replay stays rejected', async () => {
  const f=fixture();await f.enroll({method:'authenticator'});
  for(let i=0;i<20;i++) {
    if(i>0&&i%7===0)f.advance(300000);
    await assert.rejects(f.manager().login({code:'invalid'}),{code:'AUTHENTICATION_FAILED'});
  }
  const info=await f.manager().info('');assert.equal(info.setupRequired,false);assert.equal(info.retryAfterSeconds,3000);
  await assert.rejects(f.manager().login({code:f.code()}),{code:'RATE_LIMITED',retryAfterSeconds:3000});
  f.advance(3000000);assert.equal((await f.manager().info('')).retryAfterSeconds,0);
  await f.manager().login({code:f.code()});
  await assert.rejects(f.manager().login({code:f.code()}),{code:'AUTHENTICATION_FAILED'});
});
test('Developer cookie/random sessions, wrong CSRF and expired sessions never authorize owner operations', async () => {
  const f=fixture(), session=await f.enroll(); let called=false;
  await assert.rejects(f.manager().authorized('developer-session',undefined,()=>{called=true;}),{code:'OWNER_REQUIRED'});
  await assert.rejects(f.manager().authorized(session.token,'wrong',()=>{called=true;}),{code:'CSRF_REJECTED'});
  assert.equal(called,false);f.advance(1800000);
  await assert.rejects(f.manager().authorized(session.token,session.csrf,()=>{}),{code:'OWNER_REQUIRED'});
});
test('Fresh MFA approvals bind the exact action/payload, expire, and can be consumed only once', async () => {
  const f=fixture(), session=await f.enroll();f.advance();
  const input={action:'disconnect',payload:{},password,code:f.code()};
  const grant=await f.manager().reauthenticate(session.token,session.csrf,input);
  await assert.rejects(f.manager().reauthenticate(session.token,session.csrf,input),{code:'AUTHENTICATION_FAILED'});
  await assert.rejects(f.manager().authorized(session.token,session.csrf,(_s,r)=>f.manager().consume(r,grant.ticket,'pair',{})),{code:'REAUTHENTICATION_REQUIRED'});
  await f.manager().authorized(session.token,session.csrf,(_s,r)=>f.manager().consume(r,grant.ticket,'disconnect',{}));
  await assert.rejects(f.manager().authorized(session.token,session.csrf,(_s,r)=>f.manager().consume(r,grant.ticket,'disconnect',{})),{code:'REAUTHENTICATION_REQUIRED'});
  f.advance();const next=await f.manager().reauthenticate(session.token,session.csrf,{...input,code:f.code()});f.advance(90000);
  await assert.rejects(f.manager().authorized(session.token,session.csrf,(_s,r)=>f.manager().consume(r,next.ticket,'disconnect',{})),{code:'REAUTHENTICATION_REQUIRED'});
});
test('Login and logout invalidate sessions; concurrent MFA replay yields at most one login', async () => {
  const f=fixture(), first=await f.enroll();f.advance();
  const attempts=await Promise.allSettled([f.manager().login({password,code:f.code()}),f.manager().login({password,code:f.code()})]);
  assert.equal(attempts.filter(v=>v.status==='fulfilled').length,1);
  assert.equal((await f.manager().info(first.token)).authenticated,false);
  const session=attempts.find(v=>v.status==='fulfilled').value;
  await f.manager().logout(session.token,session.csrf);
  assert.equal((await f.manager().info(session.token)).authenticated,false);
});
test('Failed authentication budgets survive process recreation; audit records contain no submitted secrets', async () => {
  const f=fixture();await f.enroll();
  for(let i=0;i<8;i++) await assert.rejects(f.manager().login({password:'synthetic-private-canary',code:'000000'}),{code:'AUTHENTICATION_FAILED'});
  await assert.rejects(f.manager().login({password,code:f.code()}),{code:'RATE_LIMITED'});
  assert(!JSON.stringify(f.document().ownerControl.audit).includes('synthetic-private-canary'));
  assert(!JSON.stringify(f.document().ownerControl.audit).includes(secret));
});
test('Control signatures bind direction, request nonce, body and expiry; status drops arbitrary private fields', () => {
  const key=crypto.randomBytes(32).toString('base64url'), nonce=crypto.randomBytes(24).toString('base64url'), clock=1800000000000;
  const packet=signPacket(key,'worker',{status:{connection:'disabled'}},nonce,clock);
  assert.deepEqual(verifyPacket(key,'worker',packet,clock),{status:{connection:'disabled'}});
  for(const changed of [{...packet,body:'{}'},{...packet,nonce:crypto.randomBytes(24).toString('base64url')},{...packet,time:String(clock+31000)}]) assert.throws(()=>verifyPacket(key,'worker',changed,clock));
  assert.throws(()=>verifyPacket(key,'website',packet,clock));assert.throws(()=>verifyPacket(key,'worker',packet,clock+31000));
  const derived=channelKey({WHATSAPP_BRIDGE_SECRET:key});
  assert.match(derived,/^[A-Za-z0-9_-]{43}$/);assert.notEqual(derived,key);
  assert.equal(channelKey({WHATSAPP_BRIDGE_SECRET:key}),derived);
  assert.notEqual(channelKey({WHATSAPP_BRIDGE_SECRET:key+'different'}),derived);
  assert.throws(()=>channelKey({MUVLK_OWNER_CONTROL_SECRET:key}));
  assert.throws(()=>channelKey({WHATSAPP_BRIDGE_SECRET:'short'}));
  for(const override of [undefined,'',key,'invalid',crypto.randomBytes(32).toString('base64url')]) {
    assert.equal(channelKey({MUVLK_OWNER_CONTROL_SECRET:override,WHATSAPP_BRIDGE_SECRET:key}),derived);
  }
  const clean=sanitizedStatus({password:'private',phone:'private',error:'private',qr:'https://evil.test/qr',connection:'connected'});
  assert.equal(clean.connection,'connected');assert(!JSON.stringify(clean).includes('private'));assert(!clean.qr);
});
