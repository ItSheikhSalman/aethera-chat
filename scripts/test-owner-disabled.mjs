import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ownerWebEnabled, ownerControlEnabled, ownerSecureContext } from '../src/lib/server/ownerPolicy.mjs';

fs.mkdirSync('artifacts',{recursive:true});
const directory=fs.mkdtempSync(path.resolve('artifacts/owner-disabled-'));
Object.assign(process.env,{NODE_ENV:'production',MUVLK_DATA_DIR:path.join(directory,'must-not-exist'),MUVLK_STATE_BACKEND:'postgres'});
delete process.env.MUVLK_OWNER_WEB_ENABLED;delete process.env.MUVLK_OWNER_CONTROL_ENABLED;
const {ownerRequest}=await import('../src/lib/server/ownerControl.js');
test('Production owner APIs refuse access by default before storage, credentials or network are touched',async()=>{
  const original=globalThis.fetch;globalThis.fetch=()=>assert.fail('Disabled feature cannot contact a service');
  try {
    for(const flag of [undefined,'0','true','false','']) {
      if(flag===undefined)delete process.env.MUVLK_OWNER_WEB_ENABLED;else process.env.MUVLK_OWNER_WEB_ENABLED=flag;
      for(const operation of ['session','status','billing','bootstrap','login','reauthenticate','action','worker','wake']) {
        const method=['session','status','billing'].includes(operation)?'GET':'POST';
        const response=await ownerRequest(new Request('https://muvlk.vercel.app/api/owner/'+operation,{method}),operation);
        assert.equal(response.status,503);assert.deepEqual(await response.json(),{error:'SETUP_NOT_ENABLED'});
        assert.match(response.headers.get('cache-control'),/no-store/);assert.equal(response.headers.get('set-cookie'),null);
      }
    }
    assert.equal(fs.existsSync(process.env.MUVLK_DATA_DIR),false);
  }finally{globalThis.fetch=original;delete process.env.MUVLK_OWNER_WEB_ENABLED;}
});
test('Owner website, website worker APIs and secure hosted sessions have independent explicit gates',()=>{
  assert.equal(ownerWebEnabled({}),false);assert.equal(ownerControlEnabled({}),false);
  assert.equal(ownerControlEnabled({MUVLK_OWNER_WEB_ENABLED:'1',MUVLK_OWNER_CONTROL_SECRET:'installed'}),false);
  assert.equal(ownerControlEnabled({MUVLK_OWNER_WEB_ENABLED:'1',MUVLK_OWNER_CONTROL_ENABLED:'1'}),true);
  assert.equal(ownerSecureContext({NODE_ENV:'development',VERCEL:'1'}),true);
  assert.equal(ownerSecureContext({NODE_ENV:'development',RENDER:'true'}),true);
  assert.equal(ownerSecureContext({NODE_ENV:'test'}),false);
});
