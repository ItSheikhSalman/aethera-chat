import {test} from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {parseEnv} from 'node:util';
import {createRequire} from 'node:module';
import {prepareTurn,writeTurnBundle} from './prepare.mjs';
import {assertPrivateTree} from '../../services/whatsapp-bot/protectedFiles.mjs';
const require=createRequire(import.meta.url);
const {generateTurnCredentials}=require('../../services/signaling-server/turnCredentials.js');
// Synthetic policy only; these tests never connect to the host or address.
const policy={host:'relay.fixture.edu',publicIp:'93.184.216.34'};
test('matching private server files, public-only frontend and coturn REST credentials',()=>{
  const secret=crypto.randomBytes(32).toString('hex'),bundle=prepareTurn(policy,secret),env=parseEnv(bundle.render);
  assert.equal(env.TURN_SHARED_SECRET,secret);assert.ok(bundle.configuration.includes('static-auth-secret='+secret));
  assert.equal(env.TURN_HOST,env.TURN_REALM);assert.deepEqual(parseEnv(bundle.vercel),{NEXT_PUBLIC_TURN_HOST:policy.host});
  assert.ok(!bundle.vercel.includes(secret));assert.ok(!JSON.stringify(bundle.manifest).includes(secret));
  const creds=generateTurnCredentials(env.TURN_HOST,env.TURN_SHARED_SECRET,Number(env.TURN_CREDENTIAL_TTL_SECONDS),env.TURN_REALM,'a'.repeat(32));
  assert.equal(creds.credential,crypto.createHmac('sha1',secret).update(creds.username).digest('base64'));
  assert.ok(creds.expiresAt>Date.now()&&creds.expiresAt<=Date.now()+1800000);
  assert.ok(bundle.configuration.includes('min-port=49160\nmax-port=49259'));
  for(const value of ['use-auth-secret','no-cli','no-tcp-relay','no-tlsv1_1','denied-peer-ip=10.0.0.0-10.255.255.255'])assert.ok(bundle.configuration.includes(value));
  assert.ok(!bundle.configuration.includes('no-auth'));assert.equal(bundle.manifest.allocationVerified,false);
});
test('unsafe endpoints, injection, ranges, lifetimes and missing/weak secrets fail closed',()=>{
  const secret=crypto.randomBytes(32).toString('hex');
  for(const host of ['localhost','turn.example.com','https://relay.fixture.edu','relay.fixture.edu\nno-auth','relay.fixture.edu:3478'])assert.throws(()=>prepareTurn({...policy,host},secret));
  for(const publicIp of ['127.0.0.1','10.1.1.1','100.64.0.1','192.168.1.1','203.0.113.1','224.0.0.1'])assert.throws(()=>prepareTurn({...policy,publicIp},secret));
  for(const invalid of [{relayMinPort:3478},{relayMaxPort:65535},{ttlSeconds:0},{ttlSeconds:3601},{privateIp:'8.8.8.8'},{unknown:true}])assert.throws(()=>prepareTurn({...policy,...invalid},secret));
  for(const invalid of ['', 'a'.repeat(64),'CHANGE_ME_GENERATE_WITH_OPENSSL_RAND',secret+'\nno-auth'])assert.throws(()=>prepareTurn(policy,invalid));
  assert.ok(prepareTurn({...policy,privateIp:'192.168.1.2'},secret).configuration.includes('/192.168.1.2'));
});
test('new protected bundle refuses overwrites and preserves existing files',async()=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'muvlk-turn-')),target=path.join(root,'bundle');
  const bundle=prepareTurn(policy,crypto.randomBytes(32).toString('hex'));
  try{await writeTurnBundle(target,bundle);await assertPrivateTree(target);await assert.rejects(writeTurnBundle(target,bundle));
    assert.equal(await fs.readFile(path.join(target,'turnserver.conf'),'utf8'),bundle.configuration);
  }finally{await fs.rm(root,{recursive:true,force:true});}
});
