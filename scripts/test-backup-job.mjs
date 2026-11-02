import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import http from 'node:http';
import { createPrivateDirectory } from '../services/whatsapp-bot/protectedFiles.mjs';
import { exportFiles, readBackup } from './state/transfer.mjs';
import { validatePolicy, pinnedDatabase, remoteStore, runBackupJob, recoveryStatus, retentionPlan, pruneBackups } from './state/backup-job.mjs';

process.env.MUVLK_STORAGE_SECRET=crypto.randomBytes(32).toString('hex');
const fixtures=await fs.mkdtemp(path.join(os.tmpdir(),'muvlk-backup-jobs-'));
const empty=path.join(fixtures,'empty'); await fs.mkdir(empty);
const backup=await exportFiles(empty,{newInstall:true,quiesced:true});
const exporter=async()=>structuredClone(backup);
async function setup() {
  const directory=await createPrivateDirectory(path.join(fixtures,crypto.randomUUID()));
  const policy={version:1,directory,sourceId:'synthetic-only',keyRecoveryId:'synthetic-test-key',intervalMinutes:15,rpoMinutes:60,rtoMinutes:240,retentionDays:2,minimumCopies:2,maxBytes:1048576};
  const objects=new Map();
  const remote={put:async(id,bytes)=>{assert(!objects.has(id));objects.set(id,Buffer.from(bytes));},get:async(id)=>{if(!objects.has(id)) throw Error('Unavailable');return Buffer.from(objects.get(id));}};
  return {policy,remote,objects};
}
test('Authenticated backups require successful independent read-back and survive restored-file verification',async()=>{
  const {policy,remote,objects}=await setup();
  const result=await runBackupJob(policy,{remote,exporter});
  assert.equal(result.remoteVerified,true);
  const restored=path.join(fixtures,crypto.randomUUID()+'.backup'); await fs.writeFile(restored,objects.get(result.id));
  assert.deepEqual((await readBackup(restored)).records,backup.records);
  assert.equal((await recoveryStatus(policy,remote)).offMachineReadBack,true);
  const changed=Buffer.from(objects.get(result.id));changed[changed.length-4]^=1;objects.set(result.id,changed);
  await assert.rejects(recoveryStatus(policy,remote),/Off-machine/);
  await assert.rejects(readBackup(restored+'.missing'));
});
test('Missing/wrong keys, corrupt receipts and failed uploads never report durable success',async()=>{
  const {policy,remote}=await setup(); const key=process.env.MUVLK_STORAGE_SECRET;
  delete process.env.MUVLK_STORAGE_SECRET;
  await assert.rejects(runBackupJob(policy,{remote,exporter}),/storage root/); process.env.MUVLK_STORAGE_SECRET=key;
  await assert.rejects(runBackupJob(policy,{exporter,remote:{...remote,put:async()=>{throw Error('Down');}}}));
  assert.equal((await fs.readdir(policy.directory)).filter(name=>name.endsWith('.receipt.json')).length,0);
  const result=await runBackupJob(policy,{remote,exporter}); process.env.MUVLK_STORAGE_SECRET=crypto.randomBytes(32).toString('hex');
  await assert.rejects(recoveryStatus(policy,remote)); process.env.MUVLK_STORAGE_SECRET=key;
  const receipt=path.join(policy.directory,result.id+'.receipt.json');const envelope=JSON.parse(await fs.readFile(receipt));envelope.tag=Buffer.alloc(16).toString('base64');await fs.writeFile(receipt,JSON.stringify(envelope));
  await assert.rejects(retentionPlan(policy));
});
test('Retention preserves minimum copies and unknown files; stale or unavailable recovery blocks deletion',async()=>{
  const {policy,remote}=await setup(),now=Date.now();
  const old=await runBackupJob(policy,{exporter,remote,now:now-4*86400000});
  await runBackupJob(policy,{exporter,remote,now:now-60000}); await runBackupJob(policy,{exporter,remote,now});
  const unknown=path.join(policy.directory,'operator-backup.keep');await fs.writeFile(unknown,'preserve',{mode:0o600});
  assert.deepEqual((await retentionPlan(policy,{now})).remove.map(item=>item.id),[old.id]);
  await assert.rejects(pruneBackups(policy,remote),/approval/);
  await assert.rejects(pruneBackups(policy,{...remote,get:async()=>{throw Error('Offline');}},{approved:true,now}));
  const result=await pruneBackups(policy,remote,{approved:true,now}); assert.equal(result.deleted,1);assert.equal(result.kept,2);assert.equal(result.remoteDeleted,0);assert.equal(await fs.readFile(unknown,'utf8'),'preserve');
  await assert.rejects(recoveryStatus(policy,remote,{now:now+61*60000}),/objective exceeded/);
});
test('Backup worker uses an exclusive lock and refuses insufficient copies or unsafe policy',async()=>{
  const {policy,remote}=await setup();
  assert.throws(()=>validatePolicy({...policy,intervalMinutes:60}),/headroom/);
  assert.throws(()=>validatePolicy({...policy,maxBytes:Infinity}),/bounded/);
  let release,entered;const started=new Promise(resolve=>{entered=resolve;});
  const first=runBackupJob(policy,{remote,exporter:async()=>{entered();await new Promise(resolve=>{release=resolve;});return exporter();}});
  await started;await assert.rejects(runBackupJob(policy,{remote,exporter}),/EEXIST/);release();await first;
  await assert.rejects(pruneBackups(policy,remote,{approved:true}),/Minimum/);
});
test('HTTP transport sends ciphertext only and enforces auth, overwrite prevention, redirects and size limits',async()=>{
  const token=crypto.randomBytes(32).toString('hex'),objects=new Map();let requests=0;
  const server=http.createServer(async(req,res)=>{
    requests++;assert.equal(req.headers.authorization,'Bearer '+token);
    if(req.url==='/redirect/backup-1700000000000-00000000-0000-0000-0000-000000000000'){res.writeHead(302,{Location:'http://127.0.0.1:1/'});res.end();return;}
    if(req.method==='PUT'){assert.equal(req.headers['if-none-match'],'*');const chunks=[];for await(const chunk of req)chunks.push(chunk);const bytes=Buffer.concat(chunks);assert.equal(JSON.parse(bytes).format,'muvlk-store-v1');if(objects.has(req.url)){res.writeHead(412);res.end();return;}objects.set(req.url,bytes);res.writeHead(201);res.end();}
    else {res.writeHead(objects.has(req.url)?200:404);res.end(objects.get(req.url));}
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const baseUrl='http://127.0.0.1:'+server.address().port;
  try {
    assert.throws(()=>remoteStore({baseUrl,token}),/HTTPS/);
    const remote=remoteStore({baseUrl,token,testLoopback:true});const {policy}=await setup();const result=await runBackupJob(policy,{remote,exporter});
    const bytes=await remote.get(result.id,policy.maxBytes);await assert.rejects(remote.put(result.id,bytes));await assert.rejects(remote.get(result.id,1),/bound/);
    await assert.rejects(remoteStore({baseUrl:baseUrl+'/redirect',token,testLoopback:true}).get('backup-1700000000000-00000000-0000-0000-0000-000000000000',1024));
    assert(requests>=5);
  }finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
});

test('Shared pooler host requires exact database, role and port identity',()=>{
  const env={MUVLK_STATE_MIGRATION_DATABASE_URL:'postgresql://reader.synthetic@pooler.example.test:5432/postgres'};
  const policy={expectedDatabaseHost:'pooler.example.test',expectedDatabaseUser:'reader.synthetic',expectedDatabaseName:'postgres',expectedDatabasePort:5432};
  assert.equal(pinnedDatabase(policy,env).ssl.rejectUnauthorized,true);
  for(const field of ['expectedDatabaseUser','expectedDatabaseName','expectedDatabasePort']) assert.throws(()=>pinnedDatabase({...policy,[field]:'different'},env),/pinned/);
});
