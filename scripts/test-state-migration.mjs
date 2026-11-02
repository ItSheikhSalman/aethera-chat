import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { STATE_DEFAULTS, validateState } from '../src/lib/server/stateSchema.js';
import { reconcileRecords } from './state/reconcile.mjs';
import { sealStore, openStore } from '../src/lib/server/storeEnvelope.js';
import { exportFiles, writeBackup, readBackup } from './state/transfer.mjs';

await fs.mkdir(path.resolve('artifacts'), { recursive: true });
const folder = await fs.mkdtemp(path.resolve('artifacts/state-migration-'));
process.env.MUVLK_STORAGE_SECRET = crypto.randomBytes(32).toString('hex');
const input = path.join(folder, 'offline'); await fs.mkdir(input);
const fixtures = {};
for (const [name, value] of Object.entries(STATE_DEFAULTS)) {
  const data = structuredClone(value);
  if (name === 'billing') data.orders.push({ orderId: 'SYNTHETIC', status: 'SUBMITTED', transactionId: 'TEST-REFERENCE' });
  fixtures[name] = sealStore(name, data);
  await fs.writeFile(path.join(input,name+'.json'), JSON.stringify(fixtures[name]));
}
await assert.rejects(exportFiles(input));
await assert.rejects(exportFiles(input,{quiesced:true,newInstall:true}),/empty state source/);
const backup=await exportFiles(input,{quiesced:true});
const conflicts = [
  ['billing', data => data.orders.push({...data.orders[0]})],
  ['billing', data => data.orders.push({...data.orders[0],orderId:'OTHER'})],
  ['billing', data => {data.subscriptions.user={status:'active',orderId:'MISSING'};}],
  ['billing', data => {data.whatsappNotifications=[{id:'notice',orderId:'MISSING'}];}],
  ['api_keys', data => {data.keys=[{id:'same',hash:'a'.repeat(64),active:true,email:'test'},{id:'same',hash:'b'.repeat(64),active:true,email:'test'}];}],
];
for(const [name,mutate]of conflicts){const changed=structuredClone(backup.records);const row=changed.find(x=>x.name===name),data=openStore(name,row.envelope);mutate(data);row.envelope=sealStore(name,data);assert.throws(()=>reconcileRecords(changed),/reconciliation/);}
assert.throws(()=>validateState('billing',{...structuredClone(STATE_DEFAULTS.billing),subscriptions:{user:{status:'active',expiresAt:'not-a-date'}}}));
assert.throws(()=>validateState('api_keys',{keys:[{hash:'a'.repeat(64),email:'test',active:'false'}]}));
assert.throws(()=>validateState('otp',{codes:{},issued:{},attempts:{test:{count:-1,expiresAt:Date.now()}}}));
assert.equal(reconcileRecords(backup.records).activePaymentReferences,1);
await fs.rename(path.join(input,'otp.json'),path.join(folder,'held-otp.json'));
await assert.rejects(exportFiles(input,{quiesced:true}),/historical state missing/);
assert.deepEqual((await exportFiles(input,{quiesced:true,initializeStores:['otp']})).initializedStores,['otp']);
await fs.rename(path.join(folder,'held-otp.json'),path.join(input,'otp.json'));
for(const row of backup.records)assert.deepEqual(row.envelope,fixtures[row.name]);
const output=path.join(folder,'protected.muvlk-state-backup');
await writeBackup(output,backup);assert.deepEqual(await readBackup(output),backup);
await assert.rejects(writeBackup(output,backup),/EEXIST/);
const good=await fs.readFile(output,'utf8'), tampered=JSON.parse(good);tampered.tag=crypto.randomBytes(16).toString('base64');
await fs.writeFile(output,JSON.stringify(tampered));await assert.rejects(readBackup(output));await fs.writeFile(output,good);
const key=process.env.MUVLK_STORAGE_SECRET;process.env.MUVLK_STORAGE_SECRET=crypto.randomBytes(32).toString('hex');await assert.rejects(readBackup(output));process.env.MUVLK_STORAGE_SECRET=key;
await fs.writeFile(path.join(input,'billing.json'),'');await assert.rejects(exportFiles(input,{quiesced:true}));
await fs.writeFile(path.join(input,'billing.json'),JSON.stringify(openStore('billing',fixtures.billing)));
await assert.rejects(exportFiles(input,{quiesced:true}),/plaintext/);
const converted=await exportFiles(input,{quiesced:true,allowPlaintext:true});
assert.deepEqual(openStore('billing',converted.records.find(x=>x.name==='billing').envelope),openStore('billing',fixtures.billing));
await fs.writeFile(path.join(input,'unknown.json'),'{}');await assert.rejects(exportFiles(input,{quiesced:true,allowPlaintext:true}),/Unrecognized/);
await fs.writeFile(path.join(folder,'result.json'),JSON.stringify({passed:true,checks:22,envelopesPreserved:9,syntheticOnly:true},null,2));
console.log('PASS: 22 offline migration/backup/reconciliation guards; 9 envelopes preserved. '+folder);
