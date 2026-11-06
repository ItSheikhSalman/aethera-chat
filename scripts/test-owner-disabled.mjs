import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ownerWebEnabled, ownerControlEnabled, ownerSecureContext } from '../src/lib/server/ownerPolicy.mjs';

fs.mkdirSync('artifacts',{recursive:true});
const directory=fs.mkdtempSync(path.resolve('artifacts/owner-always-on-'));
Object.assign(process.env,{NODE_ENV:'production',MUVLK_DATA_DIR:path.join(directory,'must-not-exist'),MUVLK_STATE_BACKEND:'postgres',MUVLK_STATE_DATABASE_URL:'',MUVLK_OWNER_ORIGIN:'https://muvlk.vercel.app'});
const {ownerRequest}=await import('../src/lib/server/ownerControl.js');
test('Always-available owner APIs still reject a foreign origin before private state or network access',async()=>{
  const original=globalThis.fetch;globalThis.fetch=()=>assert.fail('Rejected request cannot contact a service');
  try {
    for(const flag of [undefined,'0','true','false','1']) {
      if(flag===undefined){delete process.env.MUVLK_OWNER_WEB_ENABLED;delete process.env.MUVLK_OWNER_CONTROL_ENABLED;}
      else {process.env.MUVLK_OWNER_WEB_ENABLED=flag;process.env.MUVLK_OWNER_CONTROL_ENABLED=flag;}
      for(const operation of ['session','status','billing','bootstrap','login','reauthenticate','action','worker','wake']) {
        const method=['session','status','billing'].includes(operation)?'GET':'POST';
        const response=await ownerRequest(new Request('https://foreign.example/api/owner/'+operation,{method}),operation);
        assert.equal(response.status,403);assert.deepEqual(await response.json(),{error:'ORIGIN_REJECTED'});
        assert.match(response.headers.get('cache-control'),/no-store/);assert.equal(response.headers.get('set-cookie'),null);
      }
    }
    assert.equal(fs.existsSync(process.env.MUVLK_DATA_DIR),false);
  } finally {globalThis.fetch=original;delete process.env.MUVLK_OWNER_WEB_ENABLED;delete process.env.MUVLK_OWNER_CONTROL_ENABLED;}
});
test('Owner sign-in and controls are always enabled regardless of legacy feature flags',()=>{
  for(const value of [undefined,'0','1','false','invalid']) {
    const env={MUVLK_OWNER_WEB_ENABLED:value,MUVLK_OWNER_CONTROL_ENABLED:value};
    assert.equal(ownerWebEnabled(env),true);assert.equal(ownerControlEnabled(env),true);
  }
  assert.equal(ownerSecureContext({NODE_ENV:'development',VERCEL:'1'}),true);
  assert.equal(ownerSecureContext({NODE_ENV:'development',RENDER:'true'}),true);
  assert.equal(ownerSecureContext({NODE_ENV:'test'}),false);
});
