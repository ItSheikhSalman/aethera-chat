import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { STATE_DEFAULTS } from '../src/lib/server/stateSchema.js';
import { sealStore, openStore } from '../src/lib/server/storeEnvelope.js';
import { exportFiles, writeBackup, readBackup } from './state/transfer.mjs';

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
await fs.writeFile(path.join(folder,'result.json'),JSON.stringify({passed:true,checks:11,envelopesPreserved:9,syntheticOnly:true},null,2));
console.log('PASS: 11 offline migration/backup guards; 9 envelopes preserved. '+folder);
