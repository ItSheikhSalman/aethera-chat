import {test} from 'node:test';
import assert from 'node:assert/strict';
import {sendEvent,isBotCommand} from './bridge.mjs';
import {createNotificationDelivery} from './delivery.mjs';
import {botDatabaseOptions} from './remoteStore.mjs';
import {verifyBotDatabaseConnection} from './verify-database-connection.mjs';

test('Developer commands are accepted while outsider reviews and invalid allowlists are rejected before HTTP',async()=>{
  for(const text of ['login','otp','LOGIN',' OTP ','plans','buy developer month'])assert.equal(isBotCommand({conversation:text}),true);
  const event={id:'event',from:'12025550101',text:'done',replyTo:'review'};
  const config={apiUrl:'https://example.test',bridgeSecret:'synthetic',adminNumbers:'12025550101'};
  for(const [item,settings] of [
    [{...event,text:'otp 12025550109'},config],[{...event,text:'login now'},config],
    [{...event,from:'12025550109'},config],[event,{...config,adminNumbers:''}],
    [event,{...config,adminNumbers:'12025550101,invalid'}],[{...event,replyTo:''},config],
  ])await assert.rejects(sendEvent(item,settings,()=>assert.fail('Forbidden command made an HTTP request')));
  for (const text of ['otp','login','plans','methods','buy developer month','orders','account','keys']) {
    await sendEvent({...event,from:'12025550109',text},config,async()=>Response.json({ok:true,replies:[]}));
  }
  await assert.rejects(sendEvent(event,config,async()=>Response.json({ok:true,replies:['valid'],notifications:[{to:'12025550109',text:'never sent'}]})),/administrator recipient/);
});

test('Restricted credential probe verifies TLS and exact metadata without invoking state functions',async()=>{
  for(const importer of [false,true])for(const failure of [null,'tls','certificate','identity','role','grant','table']) {
    const expected=importer?'muvlk_bot_import':'muvlk_bot_runtime',queries=[];
    let ended=false;
    const env={MUVLK_BOT_SUPABASE_PROJECT_REF:'eurbslkwzxlluwgmwtjs'};
    const url=new URL('postgresql://'+expected+'.'+env.MUVLK_BOT_SUPABASE_PROJECT_REF+'@aws-0-example-region.pooler.supabase.com:6543/postgres');
    url.password='synthetic-fixture-only';env.MUVLK_BOT_DATABASE_URL=url.href;
    class Client {
      constructor(options){assert.equal(options.ssl.rejectUnauthorized,true);this.connection={stream:{encrypted:failure!=='tls',authorized:failure!=='certificate'}};}
      async connect(){}
      async query(sql) {
        queries.push(sql);
        if(sql.startsWith('SELECT session_user'))return {rows:[{session_role:failure==='identity'?'postgres':expected,effective_role:expected,database:'postgres',read_only:'on'}]};
        if(sql.includes('FROM pg_roles'))return {rows:[{rolcanlogin:true,rolinherit:false,rolsuper:failure==='role',rolcreaterole:false,rolcreatedb:false,rolreplication:false,rolbypassrls:false,rolconnlimit:importer?1:2,memberships:false}]};
        if(sql.includes('FROM pg_proc'))return {rows:(failure==='grant'?[]:importer?['begin_import()','finish_import(integer)','import_record(text, text)']:['claim(uuid)','probe(uuid)','put(uuid, text, bigint, text)','read_page(uuid, text)','release(uuid)']).map(signature=>({signature}))};
        if(sql.includes('SELECT has_schema_privilege'))return {rows:[{usage:true,create:false,table_access:failure==='table'}]};
        assert(['BEGIN READ ONLY',"SET LOCAL statement_timeout='10s'",'ROLLBACK'].includes(sql));return {rows:[]};
      }
      async end(){ended=true;}
    }
    if(failure)await assert.rejects(verifyBotDatabaseConnection(env,importer,Client));
    else {
      const result=await verifyBotDatabaseConnection(env,importer,Client);assert.equal(result.tlsVerified,true);assert.equal(result.leaseClaimed,false);
      assert.equal(queries[0],'BEGIN READ ONLY');assert.equal(queries.at(-1),'ROLLBACK');
    }
    assert(ended);assert(queries.every(sql=>!/^(INSERT|UPDATE|DELETE|CREATE|ALTER|SELECT muvlk_bot_state\.)/.test(sql)));
  }
});

test('Outbox delivers approved service notifications but never OTPs, unknown types or outsider payment reviews',async()=>{
  let ledger={};const sent=[],acked=[];
  const items=[{id:'good',to:'12025550101',type:'payment_review',text:'review'},
    {id:'otp',to:'12025550101',type:'otp',text:'synthetic'},
    {id:'outsider',to:'12025550109',type:'payment_review',text:'review'},
    {id:'login',to:'12025550109',type:'login_success',text:'signed in'},
    {id:'activation',to:'12025550109',type:'plan_activation',text:'active'},
    {id:'rejection',to:'12025550109',type:'plan_rejected',text:'rejected'},
    {id:'unknown',to:'12025550109',type:'arbitrary',text:'never send'}];
  const delivery=createNotificationDelivery({config:()=>({apiUrl:'https://example.test',adminNumbers:'12025550101'}),connected:()=>true,
    storage:{read:async()=>ledger,write:async v=>{ledger=structuredClone(v);}},
    send:async to=>{sent.push(to);return {key:{id:'MESSAGE'}};},
    fetcher:async(_url,options)=>options?.method==='POST'?(acked.push(JSON.parse(options.body).id),{ok:true}):{ok:true,json:async()=>({notifications:items})}});
  await assert.rejects(delivery.pump(),/reconciliation/);
  assert.deepEqual(sent,['12025550101','12025550109','12025550109','12025550109']);assert.deepEqual(acked,['good','login','activation','rejection']);assert.deepEqual(Object.keys(ledger),acked);
});

test('Supavisor session/transaction URLs bind the dedicated role to the expected project and enforce TLS',()=>{
  const project='eurbslkwzxlluwgmwtjs';
  for(const importer of [false,true])for(const port of ['5432','6543']){
    const role=importer?'muvlk_bot_import':'muvlk_bot_runtime';
    const url=new URL('postgresql://'+role+'.'+project+'@aws-0-example-region.pooler.supabase.com:'+port+'/postgres');url.password='synthetic-fixture-only';
    const env={MUVLK_BOT_DATABASE_URL:url.href,MUVLK_BOT_SUPABASE_PROJECT_REF:project};
    const config=botDatabaseOptions(env,{importer});assert.equal(config.ssl.rejectUnauthorized,true);assert.equal(config.max,1);
    assert(config.ssl.checkServerIdentity('',{subject:{CN:'wrong.example'},subjectaltname:'DNS:wrong.example'}));
    for(const patch of [url.href+'?sslmode=disable',url.href.replace(project,'wrongprojectabcdefgh'),url.href.replace(':'+port,':1234'),url.href.replace(role+'.'+project,role)]){
      assert.throws(()=>botDatabaseOptions({...env,MUVLK_BOT_DATABASE_URL:patch},{importer}));
    }
    assert.throws(()=>botDatabaseOptions({MUVLK_BOT_DATABASE_URL:url.href},{importer}));
  }
});
