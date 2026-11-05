// Offline custodian tooling, never loaded by the website or background worker.
// Existing private paths are only inspected; output always uses a new directory.
import fs from 'node:fs/promises';
import path from 'node:path';
import pg from 'pg';
import { createPrivateDirectory, assertPrivateTree, readBoundedFile } from './protectedFiles.mjs';
import { freshOwnerRecords, preparationConfig, checkSnapshot, independentRecoveryProof } from './ownerStatePreparation.mjs';
import { acquireRemoteBotState } from './remoteState.mjs';
import { botDatabaseOptions, postgresBackend } from './remoteStore.mjs';
import { snapshotDigest } from './ownerRecovery.mjs';

async function writeNew(directory, name, bytes) {
  const handle = await fs.open(path.join(directory,name),'wx',0o600);
  try { await handle.writeFile(bytes); await handle.sync(); } finally { await handle.close(); }
}
async function sourceRecords(file, env, config) {
  await assertPrivateTree(path.dirname(path.resolve(file)));
  const records = JSON.parse((await readBoundedFile(file,24*1024*1024)).toString('utf8'));
  checkSnapshot(records,env,config); return records;
}
function remoteBackupURLs(env) {
  const put = new URL(env.MUVLK_BOT_BACKUP_PUT_URL), get = new URL(env.MUVLK_BOT_BACKUP_GET_URL);
  for(const url of [put,get]) if(url.protocol!=='https:' || url.hostname!==env.MUVLK_BOT_BACKUP_AUTHORIZED_HOST || url.username || url.password || url.hash || url.port || /(?:supabase\.co|supabase\.com|onrender\.com|vercel\.app)$/.test(url.hostname) || ['localhost','127.0.0.1','[::1]'].includes(url.hostname))throw new Error();
  if(put.origin+put.pathname!==get.origin+get.pathname)throw new Error();
  return {put,get};
}
async function download(url) {
  const response=await fetch(url,{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(60000)});
  if(!response.ok||!response.body)throw new Error();
  let size=0;const chunks=[],reader=response.body.getReader();
  for(;;){const part=await reader.read();if(part.done)break;if((size+=part.value.length)>24*1024*1024){await reader.cancel();throw new Error();}chunks.push(Buffer.from(part.value));}
  return Buffer.concat(chunks);
}
async function isolatedRestore(records, env) {
  const adminURL = new URL(env.MUVLK_BOT_RESTORE_ADMIN_URL), runtimeURL = new URL(env.MUVLK_BOT_RESTORE_RUNTIME_URL);
  for(const url of [adminURL,runtimeURL]) if(!['postgres:','postgresql:'].includes(url.protocol)||!['127.0.0.1','[::1]'].includes(url.hostname)||!/^\/muvlk_bot_test_[a-z0-9_]+$/.test(url.pathname)||url.search||url.hash)throw new Error('Isolated loopback restore database required.');
  if(adminURL.host+adminURL.pathname!==runtimeURL.host+runtimeURL.pathname||decodeURIComponent(runtimeURL.username)!=='muvlk_bot_runtime')throw new Error();
  const client = new pg.Client({connectionString:adminURL.href,ssl:false,connectionTimeoutMillis:5000,query_timeout:15000});
  try {
    await client.connect();await client.query('BEGIN');
    await client.query("SET LOCAL statement_timeout='10s'");
    const state=(await client.query('SELECT initialized,lease,record_count FROM muvlk_bot_state.namespace WHERE id=1 FOR UPDATE')).rows;
    if(state.length!==1||state[0].initialized||state[0].lease||state[0].record_count!==0||(await client.query('SELECT count(*)::int AS n FROM muvlk_bot_state.records')).rows[0].n!==0)throw new Error('Restore destination must be pristine.');
    for(const record of records)await client.query('INSERT INTO muvlk_bot_state.records(id,revision,envelope) VALUES($1,$2,$3)',[record.id,record.revision,record.envelope]);
    await client.query('UPDATE muvlk_bot_state.namespace SET initialized=true,record_count=$1,total_bytes=$2 WHERE id=1',[records.length,records.reduce((n,r)=>n+r.envelope.length,0)]);
    await client.query('COMMIT');
  } catch(error) {await client.query('ROLLBACK').catch(()=>{});throw error;} finally {await client.end();}
  const testEnv={...env,NODE_ENV:'test',RENDER:'',VERCEL:'',MUVLK_BOT_TEST_DATABASE:'1',MUVLK_BOT_DATABASE_URL:runtimeURL.href,MUVLK_BOT_OWNER_CONTROL_ENABLED:'1'};
  const state=await acquireRemoteBotState(testEnv,{setup:true});
  try {return {isolatedPostgres:true,snapshot:snapshotDigest(await state.snapshot())};}finally{await state.release();}
}
try {
  const env=process.env, config=preparationConfig(env), [command,source,destination]=process.argv.slice(2);
  if(!['prepare','capture','import','recovery'].includes(command))throw new Error();
  if(['prepare','capture'].includes(command)) {
    if(!source||destination)throw new Error();
    const output=await createPrivateDirectory(source);
    let records;
    if(command==='prepare') records=await freshOwnerRecords(env);
    else {
      if(env.MUVLK_BOT_REMOTE_VERIFY_APPROVED!=='1')throw new Error();
      const state=await acquireRemoteBotState({...env,MUVLK_BOT_OWNER_CONTROL_ENABLED:'1'},{setup:true});
      try {records=await state.snapshot();await writeNew(output,'state-records.json',JSON.stringify(records));}finally{await state.release();}
    }
    if(command==='prepare')await writeNew(output,'state-records.json',JSON.stringify(records));
    await assertPrivateTree(output);
  } else if(command==='import') {
    if(!source||destination||env.MUVLK_BOT_REMOTE_IMPORT_APPROVED!=='1')throw new Error();
    const records=await sourceRecords(source,env,config);
    if(records.some(r=>r.revision!==1))throw new Error('Only an initial snapshot can be imported.');
    const options=botDatabaseOptions(env,{importer:true});
    if(new URL(options.connectionString).hostname!==config.hostname)throw new Error();
    const backend=postgresBackend(new pg.Pool(options));
    try {await backend.seed(records);}finally{await backend.close();}
  } else {
    if(!source||!destination||env.MUVLK_BOT_OFF_MACHINE_BACKUP_APPROVED!=='1'||env.MUVLK_BOT_ISOLATED_RESTORE_APPROVED!=='1')throw new Error();
    const records=await sourceRecords(source,env,config),output=await createPrivateDirectory(destination),urls=remoteBackupURLs(env);
    const result=await independentRecoveryProof(records,env,{
      upload:async bytes=>{const result=await fetch(urls.put,{method:'PUT',body:bytes,headers:{'Content-Type':'application/octet-stream','If-None-Match':'*'},redirect:'error',signal:AbortSignal.timeout(60000)});if(!result.ok)throw new Error();},
      download:()=>download(urls.get),isolatedRestore:rows=>isolatedRestore(rows,env),
    });
    await writeNew(output,'state.muvlk-owner-backup',result.bytes);
    await writeNew(output,'recovery-receipt.json',JSON.stringify(result.receipt));
    await assertPrivateTree(output);
  }
  console.log(JSON.stringify({completed:true,privateValuesLogged:false,whatsappConnected:false}));
} catch {console.error(JSON.stringify({completed:false,category:'OWNER_STATE_PREPARATION_REFUSED',privateValuesLogged:false,whatsappConnected:false}));process.exitCode=1;}
