import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { freshOwnerRecords, preparationConfig, independentRecoveryProof, sealRecoveryArchive, openRecoveryArchive } from './ownerStatePreparation.mjs';
import { acquireRemoteBotState } from './remoteState.mjs';
import { memoryDatabase } from './remoteFixtures.mjs';
import { snapshotDigest, verifyRecoveryReceipt } from './ownerRecovery.mjs';

function fixture() {
  const {privateKey,publicKey}=crypto.generateKeyPairSync('ed25519');
  return {NODE_ENV:'test',MUVLK_BOT_SUPABASE_PROJECT_REF:'eurbslkwzxlluwgmwtjs',MUVLK_BOT_SUPAVISOR_HOST:'synthetic.pooler.supabase.com',WHATSAPP_BOT_NUMBER:'12025550101',WHATSAPP_ADMIN_NUMBERS:'12025550102',WHATSAPP_STATE_SECRET:crypto.randomBytes(32).toString('base64url'),MUVLK_BOT_BACKUP_KEY:crypto.randomBytes(32).toString('base64url'),WHATSAPP_BRIDGE_SECRET:crypto.randomBytes(32).toString('base64url'),MUVLK_API_URL:'https://example.test',MUVLK_BOT_STORAGE_POLICY:'supabase-postgres-v1',MUVLK_BILLING_DURABILITY_CONFIRMED:'1',MUVLK_BOT_OWNER_CONTROL_ENABLED:'1',MUVLK_BOT_RECOVERY_SIGNING_KEY:privateKey.export({type:'pkcs8',format:'pem'}),MUVLK_BOT_RECOVERY_PUBLIC_KEY:publicKey.export({type:'spki',format:'pem'})};
}
test('Fresh setup stores real unregistered encrypted credentials; setup guard survives restart and legacy runtime still refuses unpaired state',async()=>{
  const env=fixture(),records=await freshOwnerRecords(env),db=memoryDatabase(records);
  assert.equal(records.length,4);assert(!JSON.stringify(records).includes(env.WHATSAPP_BOT_NUMBER));
  const rejected=memoryDatabase(records);await assert.rejects(acquireRemoteBotState(env,{backend:rejected.backend()}));
  const state=await acquireRemoteBotState(env,{backend:db.backend(),setup:true});assert.equal(state.registered,false);
  const auth=await state.remoteState.loadAuth();assert.equal(auth.state.creds.registered,false);
  // Simulate only a credential update, never a WhatsApp connection.
  auth.state.creds.registered=true;auth.state.creds.me={id:env.WHATSAPP_BOT_NUMBER+'@s.whatsapp.net'};
  await auth.state.keys.set({session:{synthetic:{data:Buffer.from('synthetic')}}});await auth.saveCreds();await auth.drain();
  const before=snapshotDigest(await state.snapshot());await state.release();
  const restarted=await acquireRemoteBotState(env,{backend:db.backend(),setup:true});assert.equal(restarted.registered,true);assert.equal(snapshotDigest(await restarted.snapshot()),before);await restarted.release();
});

test('Same-number setup opens encrypted state without a bot-control feature flag',async()=>{
  const env=fixture();env.WHATSAPP_ADMIN_NUMBERS=env.WHATSAPP_BOT_NUMBER;
  delete env.MUVLK_BOT_OWNER_CONTROL_ENABLED;
  delete env.MUVLK_BILLING_DURABILITY_CONFIRMED;
  delete env.MUVLK_BOT_STORAGE_POLICY;
  const records=await freshOwnerRecords(env),db=memoryDatabase(records);
  const state=await acquireRemoteBotState(env,{backend:db.backend(),setup:true});
  assert.equal(state.registered,false);
  assert.equal(state.remoteState.settings().adminNumbers,env.WHATSAPP_BOT_NUMBER);
  await state.release();
});
test('Independent backup round-trip requires matching downloaded ciphertext and a verified isolated restore before issuing a receipt',async()=>{
  const env=fixture(),records=await freshOwnerRecords(env),config=preparationConfig(env);let uploaded;
  const adapters={upload:async bytes=>{uploaded=Buffer.from(bytes);},download:async()=>uploaded,isolatedRestore:async rows=>({isolatedPostgres:true,snapshot:snapshotDigest(rows)})};
  const {receipt,bytes}=await independentRecoveryProof(records,env,adapters);env.MUVLK_BOT_RECOVERY_RECEIPT=JSON.stringify(receipt);
  assert(verifyRecoveryReceipt(env,config,records));assert.deepEqual(openRecoveryArchive(bytes,env,config),records);
  assert.throws(()=>openRecoveryArchive(bytes,{...env,MUVLK_BOT_BACKUP_KEY:'wrong'.repeat(10)},config));
  const tampered=Buffer.from(bytes);tampered[tampered.length-20]^=1;assert.throws(()=>openRecoveryArchive(tampered,env,config));
  await assert.rejects(independentRecoveryProof(records,env,{...adapters,download:async()=>tampered}));
  await assert.rejects(independentRecoveryProof(records,env,{...adapters,isolatedRestore:async()=>({isolatedPostgres:false})}));
  await assert.rejects(independentRecoveryProof(records,env,{...adapters,isolatedRestore:async()=>({isolatedPostgres:true,snapshot:'wrong'})}));
  assert.throws(()=>sealRecoveryArchive(records,{...env,MUVLK_BOT_BACKUP_KEY:env.WHATSAPP_STATE_SECRET},config));
});
test('Partially paired unregistered state is preserved and cannot be automatically treated as fresh',async()=>{
  const env=fixture(),db=memoryDatabase(await freshOwnerRecords(env));
  const state=await acquireRemoteBotState(env,{backend:db.backend(),setup:true});
  const auth=await state.remoteState.loadAuth();await auth.state.keys.set({session:{partial:{data:Buffer.from('synthetic')}}});await auth.drain();await state.release();
  const before=snapshotDigest([...db.rows.values()]);
  await assert.rejects(acquireRemoteBotState(env,{backend:db.backend(),setup:true}));assert(db.lease);assert.equal(snapshotDigest([...db.rows.values()]),before);
});
