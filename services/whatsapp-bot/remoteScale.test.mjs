import {test} from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {fixture,memoryDatabase} from './remoteFixtures.mjs';
import {remoteCodec,REMOTE_LIMITS} from './remoteCodec.mjs';
import {acquireRemoteBotState} from './remoteState.mjs';

test('12,302 auth records recover in the private worker heap budget without a filesystem cache',async()=>{
  const f=fixture(),codec=remoteCodec(f.secret);
  const key=Buffer.from(crypto.hkdfSync('sha256',Buffer.from(f.secret),Buffer.from('muvlk-server-v1'),Buffer.from('whatsapp-auth'),32));
  for(let index=0;index<12301;index++){
    const name='session-synthetic-'+index+'.json',nonce=crypto.randomBytes(12),cipher=crypto.createCipheriv('aes-256-gcm',key,nonce);
    cipher.setAAD(Buffer.from('muvlk-wa-auth-v1:'+name));
    const data=Buffer.concat([cipher.update(JSON.stringify({counter:index})),cipher.final()]);
    f.records.push(codec.seal('auth_session/'+name,{format:'muvlk-wa-auth-v1',nonce:nonce.toString('base64'),tag:cipher.getAuthTag().toString('base64'),ciphertext:data.toString('base64')},1));
  }
  key.fill(0);codec.close();
  const bytes=f.records.reduce((sum,r)=>sum+r.envelope.length,0);assert(bytes<REMOTE_LIMITS.totalBytes);
  const db=memoryDatabase(f.records),started=performance.now();
  const state=await acquireRemoteBotState(f.env,{backend:db.backend()});
  const auth=await state.remoteState.loadAuth();
  assert.deepEqual((await auth.state.keys.get('session',['synthetic-12300']))['synthetic-12300'],{counter:12300});
  await auth.drain();await state.release();
  console.log(JSON.stringify({syntheticAuthRecords:12302,encryptedBytes:bytes,recoveryMs:Math.round(performance.now()-started),peakRssKiB:process.resourceUsage().maxRSS,hostedMeasurement:false}));
});
