import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { exportDatabase, readBackup, writeBackup } from './transfer.mjs';
import { databaseOptions } from '../../src/lib/server/postgresState.js';
import { sealStore, openStore } from '../../src/lib/server/storeEnvelope.js';
import { assertPrivateTree, createPrivateDirectory, plainDirectory, readBoundedFile, parseJSON } from '../../services/whatsapp-bot/protectedFiles.mjs';

const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const idPattern = /^backup-[0-9]{13}-[a-f0-9-]{36}$/;
const day = 86400000;
function requireKey() {
  if (typeof process.env.MUVLK_STORAGE_SECRET !== 'string' || process.env.MUVLK_STORAGE_SECRET.length < 32) throw new Error('An explicitly configured storage root is required.');
}
export function validatePolicy(policy) {
  if (policy?.version !== 1 || !path.isAbsolute(policy.directory || '') || !/^[a-zA-Z0-9_.-]{1,100}$/.test(policy.sourceId || '') || !/^[a-zA-Z0-9_.-]{1,100}$/.test(policy.keyRecoveryId || '')) throw new Error('Invalid backup identity or private directory.');
  for (const [name,min,max] of [['intervalMinutes',5,720],['rpoMinutes',10,1440],['rtoMinutes',1,1440],['retentionDays',2,3650],['minimumCopies',2,100],['maxBytes',1048576,134217728]]) {
    if (!Number.isSafeInteger(policy[name]) || policy[name] < min || policy[name] > max) throw new Error('Invalid bounded recovery policy.');
  }
  if (policy.intervalMinutes * 2 > policy.rpoMinutes) throw new Error('Backup cadence must leave at least one interval of retry headroom inside RPO.');
  if (Math.ceil(policy.retentionDays*1440/policy.intervalMinutes)+policy.minimumCopies > 4500) throw new Error('Retention and cadence exceed the bounded catalog capacity.');
  return policy;
}
export function pinnedDatabase(policy, env = process.env) {
  const config = databaseOptions(env, { migration:true });
  const url = new URL(env.MUVLK_STATE_MIGRATION_DATABASE_URL);
  if (!policy.expectedDatabaseHost || !policy.expectedDatabaseUser || !policy.expectedDatabaseName ||
      url.hostname !== policy.expectedDatabaseHost || decodeURIComponent(url.username) !== policy.expectedDatabaseUser ||
      decodeURIComponent(url.pathname.slice(1)) !== policy.expectedDatabaseName ||
      String(url.port || '5432') !== String(policy.expectedDatabasePort)) throw new Error('Database identity is not pinned to the approved policy.');
  return { ...config, application_name:'muvlk-state-backup' };
}
export function remoteStore({ baseUrl, token, fetcher = fetch, testLoopback = false }) {
  const base = new URL(baseUrl);
  const loopback = ['127.0.0.1','[::1]'].includes(base.hostname);
  if (process.env.NODE_TLS_REJECT_UNAUTHORIZED === '0' || (base.protocol !== 'https:' && !(testLoopback && loopback && base.protocol === 'http:')) || base.username || base.password || base.search || base.hash || typeof token !== 'string' || token.length < 32) throw new Error('A private verified-HTTPS backup destination is required.');
  const target = id => { if (!idPattern.test(id)) throw new Error('Invalid backup object ID.'); return base.href.replace(/\/$/,'') + '/' + id; };
  const options = { redirect:'error', headers:{Authorization:'Bearer ' + token}, signal:undefined };
  return {
    async put(id,bytes) {
      const response = await fetcher(target(id),{...options,signal:AbortSignal.timeout(30000),method:'PUT',headers:{...options.headers,'Content-Type':'application/octet-stream','If-None-Match':'*'},body:bytes});
      await response.body?.cancel();
      if (![200,201,204].includes(response.status)) throw new Error('Encrypted backup upload was not acknowledged.');
    },
    async get(id,maxBytes) {
      const response = await fetcher(target(id),{...options,signal:AbortSignal.timeout(30000)});
      if (response.status !== 200 || !response.body) { await response.body?.cancel(); throw new Error('Backup retrieval failed.'); }
      const reader=response.body.getReader(), chunks=[]; let size=0;
      try {
        for (;;) { const {value,done}=await reader.read(); if(done) break; size+=value.length; if(size>maxBytes) throw new Error('Remote backup exceeds its bound.'); chunks.push(Buffer.from(value)); }
      } finally { await reader.cancel(); reader.releaseLock(); }
      return Buffer.concat(chunks,size);
    }
  };
}
async function locked(directory, action) {
  const root = await plainDirectory(directory); await assertPrivateTree(root);
  const lock = await fs.open(path.join(root,'.backup-job.lock'),'wx',0o600);
  try { await lock.writeFile(JSON.stringify({pid:process.pid,at:Date.now()})); await lock.sync(); return await action(root); }
  finally { await lock.close(); await fs.unlink(path.join(root,'.backup-job.lock')); }
}
function receiptPath(directory,id) { if(!idPattern.test(id)) throw new Error('Invalid backup object ID.'); return path.join(directory,id+'.receipt.json'); }
async function readReceipt(directory,name,policy) {
  const value=openStore('backup_receipt',parseJSON(await readBoundedFile(path.join(directory,name),65536)));
  if (value.version !== 1 || !idPattern.test(value.id) || name !== value.id+'.receipt.json' || value.sourceId !== policy.sourceId || value.keyRecoveryId !== policy.keyRecoveryId || !Number.isSafeInteger(value.createdAt) || !Number.isSafeInteger(value.verifiedAt) || value.verifiedAt < value.createdAt || value.verifiedAt > Date.now()+60000 || !/^[a-f0-9]{64}$/.test(value.sha256) || !/^[a-f0-9]{64}$/.test(value.sourceDigest) || value.remoteVerified !== true) throw new Error('Invalid authenticated backup receipt.');
  return value;
}
async function listReceipts(policy) {
  const receipts=[]; let count=0;
  for await (const entry of await fs.opendir(policy.directory)) {
    if(++count>10000) throw new Error('Backup catalog requires reconciliation.');
    if(entry.name.endsWith('.receipt.json')) receipts.push(await readReceipt(policy.directory,entry.name,policy));
  }
  return receipts.sort((a,b)=>b.createdAt-a.createdAt || a.id.localeCompare(b.id));
}
async function verifyCopy(policy,receipt,remote) {
  const file=path.join(policy.directory,receipt.id+'.muvlk-state-backup');
  const local=await readBoundedFile(file,policy.maxBytes);
  if(sha(local)!==receipt.sha256) throw new Error('Local backup differs from its authenticated receipt.');
  await readBackup(file);
  const fetched=await remote.get(receipt.id,policy.maxBytes);
  if(sha(fetched)!==receipt.sha256) throw new Error('Off-machine backup verification failed.');
  return true;
}
export async function runBackupJob(policy, { exporter, remote, now = Date.now() }) {
  validatePolicy(policy); requireKey();
  return locked(policy.directory,async root=> {
    const id=`backup-${now}-${crypto.randomUUID()}`;
    const destination=path.join(root,id+'.muvlk-state-backup');
    const backup=await exporter();
    // Bound before sealing/writing; read-back also bounds the encrypted representation.
    if(Buffer.byteLength(JSON.stringify(backup)) > Math.floor(policy.maxBytes * 0.7)) throw new Error('Backup exceeds the configured memory/storage budget.');
    await writeBackup(destination,backup);
    const bytes=await readBoundedFile(destination,policy.maxBytes); await readBackup(destination);
    await remote.put(id,bytes);
    const retrieved=await remote.get(id,policy.maxBytes);
    if(sha(bytes)!==sha(retrieved)) throw new Error('Uploaded backup cannot be verified by retrieval.');
    const receipt={version:1,id,sourceId:policy.sourceId,keyRecoveryId:policy.keyRecoveryId,createdAt:now,verifiedAt:Date.now(),sha256:sha(bytes),bytes:bytes.length,sourceDigest:backup.digest,remoteVerified:true};
    const handle=await fs.open(receiptPath(root,id),'wx',0o600);
    try { await handle.writeFile(JSON.stringify(sealStore('backup_receipt',receipt))); await handle.sync(); } finally { await handle.close(); }
    return {status:'verified',id,sha256:receipt.sha256,bytes:receipt.bytes,remoteVerified:true,sourceDigest:backup.digest};
  });
}
export async function recoveryStatus(policy,remote,{now=Date.now()}={}) {
  validatePolicy(policy); requireKey(); await assertPrivateTree(policy.directory);
  const receipts=await listReceipts(policy);
  if(!receipts.length) throw new Error('No verified recovery point.');
  const latest=receipts[0];
  if(latest.createdAt>now || now-latest.createdAt>policy.rpoMinutes*60000) throw new Error('Recovery point objective exceeded.');
  await verifyCopy(policy,latest,remote);
  return {status:'verified',latest:latest.id,ageSeconds:Math.ceil((now-latest.createdAt)/1000),offMachineReadBack:true,retainedVerifiedCopies:receipts.length};
}
export async function retentionPlan(policy,{now=Date.now()}={}) {
  validatePolicy(policy); requireKey(); await assertPrivateTree(policy.directory);
  const receipts=await listReceipts(policy);
  const keep=receipts.filter((item,index)=>index<policy.minimumCopies || item.createdAt>=now-policy.retentionDays*day);
  const keepIds=new Set(keep.map(item=>item.id));
  return {keep,remove:receipts.filter(item=>!keepIds.has(item.id))};
}
export async function pruneBackups(policy,remote,{approved=false,now=Date.now()}={}) {
  if(!approved) throw new Error('Explicit retention execution approval is required.');
  validatePolicy(policy); requireKey();
  return locked(policy.directory,async()=> {
    const plan=await retentionPlan(policy,{now});
    if(plan.keep.length<policy.minimumCopies) throw new Error('Minimum recovery copies unavailable.');
    await recoveryStatus(policy,remote,{now});
    for(const receipt of plan.keep.slice(0,policy.minimumCopies)) await verifyCopy(policy,receipt,remote);
    let deleted=0;
    for(const receipt of plan.remove) {
      const file=path.join(policy.directory,receipt.id+'.muvlk-state-backup');
      if(sha(await readBoundedFile(file,policy.maxBytes))!==receipt.sha256) throw new Error('Retention candidate changed.');
      await fs.unlink(file); await fs.unlink(receiptPath(policy.directory,receipt.id)); deleted++;
    }
    return {deleted,kept:plan.keep.length,remoteDeleted:0};
  });
}
async function main() {
  const [command,...args]=process.argv.slice(2), index=args.indexOf('--policy');
  if(index<0) throw new Error('Explicit operator policy required.');
  const policy=validatePolicy(parseJSON(await readBoundedFile(args[index+1],65536)));
  if(command==='init-directory') {
    if(!args.includes('--approved-directory')) throw new Error('Directory creation approval required.');
    await createPrivateDirectory(policy.directory); console.log(JSON.stringify({created:true})); return;
  }
  requireKey();
  const remote=remoteStore({baseUrl:policy.remoteBaseUrl,token:process.env.MUVLK_BACKUP_UPLOAD_TOKEN});
  let result;
  if(command==='run' && args.includes('--approved-production')) {
    const config=pinnedDatabase(policy);
    result=await runBackupJob(policy,{remote,exporter:async()=>{
      const client=new pg.Client(config); client.on('error',()=>{});
      try { await client.connect(); return await exportDatabase(client); } finally { await client.end(); }
    }});
  } else if(command==='status') result=await recoveryStatus(policy,remote);
  else if(command==='retention-plan') { const plan=await retentionPlan(policy); result={keep:plan.keep.map(item=>item.id),remove:plan.remove.map(item=>item.id),executed:false}; }
  else if(command==='prune') result=await pruneBackups(policy,remote,{approved:args.includes('--approved-prune')});
  else throw new Error('Operation not approved or unknown.');
  console.log(JSON.stringify(result));
}
if(process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) main().catch(()=> {
  console.error(JSON.stringify({status:'failed',code:'BACKUP_RECOVERY_REQUIRES_ATTENTION',remoteDurabilityVerified:false}));
  process.exitCode=1;
});
