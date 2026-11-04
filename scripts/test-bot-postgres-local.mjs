import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import net from 'node:net';
import {execFileSync,spawn} from 'node:child_process';
import pg from 'pg';
if(process.env.RENDER||process.env.VERCEL||!path.isAbsolute(process.env.MUVLK_TEST_PG_BIN||''))throw new Error('An existing local PostgreSQL installation is required.');
const root=fs.mkdtempSync(path.resolve('artifacts/bot-postgres-test-'));
const binary=name=>path.join(process.env.MUVLK_TEST_PG_BIN,name+(process.platform==='win32'?'.exe':''));
const data=path.join(root,'data'),log=fs.openSync(path.join(root,'setup.log'),'wx');
const run=(name,args)=>execFileSync(binary(name),args,{windowsHide:true,stdio:['ignore',log,log],timeout:60000});
const port=await new Promise(resolve=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>resolve(p));});});
const password=crypto.randomBytes(32).toString('hex'),pass=path.join(root,'synthetic-password');fs.writeFileSync(pass,password,{flag:'wx',mode:0o600});
let started=false,server;
try {
  run('initdb',['-D',data,'-A','scram-sha-256','-U','postgres','--pwfile',pass,'--no-locale','-E','UTF8']);
  // Use PostgreSQL's normal server entry under the SAME restricted identity.
  // pg_ctl's additional Windows token creation fails inside an existing sandbox.
  server=spawn(binary('postgres'),['-D',data,'-h','127.0.0.1','-p',String(port),'-c','shared_buffers=32MB','-c','max_connections=20'],{windowsHide:true,stdio:['ignore',log,log]});
  let serverError;server.once('error',error=>{serverError=error;});
  const deadline=Date.now()+20000;
  for(;;){
    if(serverError||server.exitCode!==null)throw new Error('Local synthetic PostgreSQL server failed');
    const probe=new pg.Client({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',connectionTimeoutMillis:500});
    try{await probe.connect();started=true;break;}catch{if(Date.now()>deadline)throw new Error('Local PostgreSQL readiness timeout');await new Promise(resolve=>setTimeout(resolve,200));}finally{await probe.end().catch(()=>{});}
  }
  const admin=new pg.Client({host:'127.0.0.1',port,user:'postgres',password,database:'postgres'});
  await admin.connect();await admin.query('CREATE DATABASE muvlk_bot_test_local');await admin.end();
  const url=new URL(`postgresql://postgres@127.0.0.1:${port}/muvlk_bot_test_local`);url.password=password;
  const child=spawn(process.execPath,['--test','services/whatsapp-bot/remotePostgres.test.mjs'],{env:{...process.env,MUVLK_BOT_TEST_ADMIN_URL:url.href},windowsHide:true,stdio:['ignore','pipe','pipe']});
  let output='';for(const stream of [child.stdout,child.stderr])stream.on('data',chunk=>{output+=chunk;});
  const exit=await new Promise((resolve,reject)=>{child.once('error',reject);child.once('exit',resolve);});
  fs.writeFileSync(path.join(root,'tests.log'),output);fs.writeFileSync(path.join(root,'result.json'),JSON.stringify({exitCode:exit,syntheticOnly:true,loopbackOnly:true,productionActions:0})+'\n');
  console.log(output);console.log('Evidence: '+root);process.exitCode=exit||0;
} finally {if(started)run('pg_ctl',['-D',data,'-w','stop','-m','fast']);else if(server?.pid&&server.exitCode===null)server.kill();fs.closeSync(log);}
