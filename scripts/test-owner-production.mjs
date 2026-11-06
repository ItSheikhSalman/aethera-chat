import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';

// Test only the already-built application on loopback, with every feature flag
// absent. No database URL, private file or remote service is used.
fs.mkdirSync('artifacts',{recursive:true});
const folder=fs.mkdtempSync(path.resolve('artifacts/owner-production-'));
const probe=net.createServer();await new Promise(resolve=>probe.listen(0,'127.0.0.1',resolve));
const port=probe.address().port;await new Promise(resolve=>probe.close(resolve));
const origin='http://127.0.0.1:'+port;
const env={...process.env,NODE_ENV:'production',VERCEL:'',RENDER:'',MUVLK_OWNER_ORIGIN:'https://muvlk.vercel.app',MUVLK_DATA_DIR:path.join(folder,'must-not-exist'),MUVLK_STATE_BACKEND:'postgres',MUVLK_STATE_DATABASE_URL:'',MUVLK_BOT_DATABASE_URL:'',MUVLK_STORAGE_SECRET:crypto.randomBytes(32).toString('hex'),SESSION_SECRET:crypto.randomBytes(32).toString('hex')};
for(const name of ['MUVLK_OWNER_WEB_ENABLED','MUVLK_OWNER_CONTROL_ENABLED','MUVLK_BOT_OWNER_CONTROL_ENABLED','MUVLK_BOT_ENABLED','MUVLK_BOT_WEB_PAIRING_APPROVED','MUVLK_OWNER_CONTROL_SECRET','MUVLK_OWNER_BOOTSTRAP_SHA256','MUVLK_OWNER_BOOTSTRAP_EXPIRES_AT'])delete env[name];
const server=spawn(process.execPath,['node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port',String(port)],{env,windowsHide:true,stdio:['ignore','pipe','pipe']});
const exited=new Promise(resolve=>server.once('exit',resolve));
for(const stream of [server.stdout,server.stderr])stream.on('data',bytes=>fs.appendFileSync(path.join(folder,'server.log'),bytes));
try {
  let ready=false;for(let i=0;i<60;i++){try{if((await fetch(origin+'/api/owner/session')).status===403){ready=true;break;}}catch{}await new Promise(resolve=>setTimeout(resolve,250));}
  assert(ready,'Production loopback server unavailable');
  const page=await fetch(origin+'/owner/whatsapp');assert.equal(page.status,200);assert.match(page.headers.get('cache-control'),/no-store/);
  const html=await page.text();assert(html.includes('Sign in to your bot'));assert(!html.includes('Your bot workspace is here'));assert(!html.includes('Private activation token'));assert(!html.includes('Owner password'));assert(!html.includes('Private WhatsApp Linked Devices QR'));assert(!html.includes('WhatsApp number (bot and admin)'));assert(!html.includes('Reveal pairing QR'));
  for(const route of ['/','/developer','/docs']){const response=await fetch(origin+route);assert.equal(response.status,200);assert(!(await response.text()).includes('href="/owner/whatsapp"'));}
  for(const operation of ['session','status','worker','bootstrap','login','action','wake']) {
    const response=await fetch(origin+'/api/owner/'+operation,{method:['session','status'].includes(operation)?'GET':'POST'});
    assert.equal(response.status,403);assert.deepEqual(await response.json(),{error:'ORIGIN_REJECTED'});assert.equal(response.headers.get('set-cookie'),null);
  }
  assert.equal(fs.existsSync(env.MUVLK_DATA_DIR),false);
  fs.writeFileSync(path.join(folder,'result.json'),JSON.stringify({passed:true,ownerEntry:200,dashboardExposed:false,ownerApis:403,publicPages:200,privateStoreCreated:false,remoteServicesContacted:false},null,2));
  console.log('PASS: owner sign-in opens without feature flags; foreign-origin API calls are rejected before private state and public pages remain available.');
}finally{server.kill();await exited;}
