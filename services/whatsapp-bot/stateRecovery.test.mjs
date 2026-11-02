import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { inspectBotMetadata, restoreBotState, stateManifest, validAuthName, RECOVERY_LIMITS } from './stateRecovery.mjs';
import { createPrivateDirectory, assertPrivateTree, readBoundedFile } from './protectedFiles.mjs';
import { acquireBotState } from './stateGuard.mjs';

const secret = crypto.randomBytes(32).toString('hex');
const key = Buffer.from(crypto.hkdfSync('sha256',Buffer.from(secret),Buffer.from('muvlk-server-v1'),Buffer.from('whatsapp-auth'),32));
function encrypted(name, value = { synthetic:true }) {
  const nonce = crypto.randomBytes(12), cipher = crypto.createCipheriv('aes-256-gcm',key,nonce);
  cipher.setAAD(Buffer.from('muvlk-wa-auth-v1:' + name));
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(value)),cipher.final()]);
  return JSON.stringify({format:'muvlk-wa-auth-v1',nonce:nonce.toString('base64'),tag:cipher.getAuthTag().toString('base64'),ciphertext:ciphertext.toString('base64')});
}
async function fixture(count = 1) {
  const parent = await fs.mkdtemp(path.join(os.tmpdir(),'muvlk-bounded-restore-'));
  const source = await createPrivateDirectory(path.join(parent,'source'));
  await fs.mkdir(path.join(source,'auth_session'),{mode:0o700});
  const names = ['creds.json',...Array.from({length:count-1},(_,i)=>`session-synthetic-${i}.json`)];
  let cursor=0;
  await Promise.all(Array.from({length:8},async()=> { while(cursor<names.length) { const name=names[cursor++]; await fs.writeFile(path.join(source,'auth_session',name),encrypted(name,name==='creds.json'?{registered:true,synthetic:true}:undefined),{flag:'wx',mode:0o600}); } }));
  await fs.writeFile(path.join(source,'settings.json'),JSON.stringify({autoConnect:true}),{mode:0o600});
  await fs.writeFile(path.join(source,'notification-delivery.json'),JSON.stringify({held:{state:'uncertain',attempts:1},acked:{messageId:'SYNTHETIC',state:'acknowledged'}}),{mode:0o600});
  await fs.writeFile(path.join(source,'event-inbox.json'),JSON.stringify({['a'.repeat(64)]:{state:'processing',at:1}}),{mode:0o600});
  return {parent,source,destination:path.join(parent,'restored')};
}

test('12,302 synthetic encrypted records restore without loss and enforce a two-process lease', {timeout:600000}, async()=> {
  const {parent,source,destination}=await fixture(12302);
  await assert.rejects(inspectBotMetadata(source),/entry budget/);
  const metadata=await inspectBotMetadata(source,{profile:'large-session-v1'});
  assert.equal(metadata.authFiles,12302);
  const before=await stateManifest(source,secret,{profile:'large-session-v1'});
  const result=await restoreBotState(source,destination,secret,{quiesced:true,profile:'large-session-v1'});
  assert.equal(result.authFiles,12302); assert.equal(result.filesVerified,12305); assert.equal(result.digest,before.digest);
  assert.equal((await stateManifest(source,secret,{profile:'large-session-v1'})).digest,before.digest);
  await assertPrivateTree(destination);
  for(const name of ['notification-delivery.json','event-inbox.json']) assert.deepEqual(await fs.readFile(path.join(destination,name)),await fs.readFile(path.join(source,name)));
  const env={NODE_ENV:'test',MUVLK_BOT_STATE_DIR:destination,MUVLK_API_URL:'https://example.test',WHATSAPP_STATE_SECRET:secret,WHATSAPP_CONTROL_PASSWORD:secret,WHATSAPP_BRIDGE_SECRET:secret,WHATSAPP_HEALTH_TOKEN:secret};
  const lease=await acquireBotState(env); assert.equal(await lease.probe(),true);
  const worker=path.join(parent,'lease-check.mjs');
  await fs.writeFile(worker,`import { acquireBotState } from ${JSON.stringify(new URL('./stateGuard.mjs',import.meta.url).href)}; try { const lease=await acquireBotState(process.env); await lease.release(); process.exitCode=1; } catch (error) { if (!/already locked/.test(error.message)) throw error; console.log('Exclusive lease refused'); }`);
  const child=spawn(process.execPath,[worker],{env:{...process.env,...env},windowsHide:true,stdio:['ignore','pipe','pipe']});
  const output=[]; child.stdout.on('data',chunk=>output.push(chunk)); child.stderr.resume();
  assert.equal(await new Promise(resolve=>child.once('exit',resolve)),0); assert.match(Buffer.concat(output).toString(),/Exclusive lease/);
  await lease.release(); const restart=await acquireBotState(env); assert.equal(await restart.probe(),true); await restart.release();
  await assert.rejects(restoreBotState(source,destination,secret,{quiesced:true,profile:'large-session-v1'}),/EEXIST/);
});

test('Wrong/missing key, tampering and malformed encoding cannot certify a copy', {timeout:60000}, async()=> {
  const {source,destination}=await fixture();
  await assert.rejects(restoreBotState(source,destination,undefined,{quiesced:true}),/key/);
  await assert.rejects(restoreBotState(source,destination,'x'.repeat(64),{quiesced:true}));
  const file=path.join(source,'auth_session','creds.json'), bytes=await fs.readFile(file);
  const record=JSON.parse(bytes); record.tag=Buffer.alloc(16).toString('base64'); await fs.writeFile(file,JSON.stringify(record));
  await assert.rejects(restoreBotState(source,destination,secret,{quiesced:true}));
  record.tag=JSON.parse(bytes).tag; record.nonce+='\n'; await fs.writeFile(file,JSON.stringify(record));
  await assert.rejects(stateManifest(source,secret));
  await assert.rejects(fs.access(destination));
});

test('Path aliases, symlinks, hardlinks, archives, unbounded profiles and sizes are refused', {timeout:60000}, async()=> {
  for(const name of ['../creds.json','a/b.json','C:creds.json','CON.json','.hidden.json','a\\b.json','x.json/..']) assert.equal(validAuthName(name),false);
  const {source,parent,destination}=await fixture();
  await assert.rejects(inspectBotMetadata(source,{profile:'unlimited'}),/profile/);
  await assert.rejects(restoreBotState(source,destination,secret),/quiesced/);
  await assert.rejects(restoreBotState(source,path.join(source,'nested'),secret,{quiesced:true}),/Separate/);
  const archive=path.join(parent,'source.zip'); await fs.writeFile(archive,'PK synthetic'); await assert.rejects(inspectBotMetadata(archive));
  const linked=path.join(parent,'linked'); await fs.symlink(source,linked,process.platform==='win32'?'junction':'dir'); await assert.rejects(inspectBotMetadata(linked),/linked/);
  const alias=path.join(source,'auth_session','CREDS.json');
  if(process.platform!=='win32') { await fs.writeFile(alias,encrypted('CREDS.json')); await assert.rejects(inspectBotMetadata(source),/colliding/); await fs.unlink(alias); }
  const hard=path.join(source,'auth_session','hard.json'); await fs.link(path.join(source,'auth_session','creds.json'),hard); await assert.rejects(inspectBotMetadata(source),/Unsafe/); await fs.unlink(hard);
  const oversized=path.join(source,'auth_session','oversized.json'); const handle=await fs.open(oversized,'wx',0o600); await handle.truncate(RECOVERY_LIMITS.fileBytes+1); await handle.close();
  await assert.rejects(inspectBotMetadata(source),/oversized/); await assert.rejects(readBoundedFile(oversized),/oversized/);
});

test('Directory iteration stops at the explicit large profile cap', {timeout:120000}, async()=> {
  const {source}=await fixture(1); const auth=path.join(source,'auth_session');
  let cursor=0;
  await Promise.all(Array.from({length:8},async()=>{while(cursor<16384){const index=cursor++;await fs.writeFile(path.join(auth,`entry-${index}.json`),'{}',{flag:'wx',mode:0o600});}}));
  await assert.rejects(inspectBotMetadata(source,{profile:'large-session-v1'}),/entry budget/);
});

test('Aggregate byte bound and record-name authentication fail closed', {timeout:60000}, async()=> {
  const {source}=await fixture();
  const auth=path.join(source,'auth_session');
  await fs.copyFile(path.join(auth,'creds.json'),path.join(auth,'swapped.json'));
  await assert.rejects(stateManifest(source,secret));
  await fs.unlink(path.join(auth,'swapped.json'));
  for(let index=0;index<65;index++) {
    const handle=await fs.open(path.join(auth,`large-${index}.json`),'wx',0o600);
    try { await handle.truncate(RECOVERY_LIMITS.fileBytes); } finally { await handle.close(); }
  }
  await assert.rejects(inspectBotMetadata(source),/total byte budget/);
});

test('Explicit legacy source layout selects state only and restores a strict private tree', {timeout:60000}, async()=> {
  const {source,destination}=await fixture();
  const code=path.join(source,'server.mjs');await fs.writeFile(code,'synthetic source, not state',{mode:0o600});
  await assert.rejects(inspectBotMetadata(source),/Unexpected/);
  const options={quiesced:true,sourceLayout:'legacy-service',allowUnprotectedSource:true};
  assert.equal((await restoreBotState(source,destination,secret,options)).verified,true);
  await assert.rejects(fs.access(path.join(destination,'server.mjs')));
  assert.equal(await fs.readFile(code,'utf8'),'synthetic source, not state');
  await assertPrivateTree(destination);
  await fs.unlink(path.join(source,'event-inbox.json'));
  await assert.rejects(stateManifest(source,secret,{sourceLayout:'legacy-service',allowUnprotectedSource:true}),/event inbox missing/);
});
