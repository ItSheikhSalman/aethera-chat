import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createSignalingServer } from './server.js';
import { createBotRoutes } from './botRoutes.mjs';
import { wakeOwnerWorker } from '../../src/lib/server/ownerWake.mjs';
import { WORKER_WAKE_PATH, channelKey, signPacket, packetHeaders } from '../whatsapp-bot/ownerChannel.mjs';

test('Owner wake uses the existing bridge to authenticate, starts only one worker and rejects forged/replayed requests', async () => {
  const env={WHATSAPP_BRIDGE_SECRET:crypto.randomBytes(32).toString('base64url')};
  const key=channelKey(env);let wakes=0;
  const server=createSignalingServer({listen:false,signals:false,handleHttp:createBotRoutes({env,worker:{wake:()=>{wakes++;return {state:'starting',reason:''};}}})});
  await new Promise(resolve=>server.httpServer.listen(0,'127.0.0.1',resolve));
  const base='http://127.0.0.1:'+server.httpServer.address().port;
  const call=(url,options)=>{assert.equal(url,'https://muvlk.onrender.com'+WORKER_WAKE_PATH);return fetch(base+WORKER_WAKE_PATH,options);};
  const packet=(direction='owner-wake',time=Date.now())=>signPacket(key,direction,{action:'wake'},crypto.randomBytes(24).toString('base64url'),time);
  const send=(p,extra={})=>fetch(base+WORKER_WAKE_PATH,{method:'POST',headers:{...packetHeaders(p),...extra},body:p.body});
  try {
    assert.equal((await fetch(base+WORKER_WAKE_PATH,{method:'POST'})).status,401);assert.equal(wakes,0);
    assert.deepEqual(await wakeOwnerWorker(env,call),{requested:true,available:true,workerState:'starting',reason:''});assert.equal(wakes,1);
    const valid=packet();assert.equal((await send(valid)).status,200);assert.equal((await send(valid)).status,409);
    assert.equal((await send(packet('worker'))).status,401);
    assert.equal((await send(packet('owner-wake',Date.now()-31000))).status,401);
    assert.equal((await send(packet(),{Origin:'https://evil.test'})).status,401);
    const forged=packet();forged.body='{"action":"connect"}';assert.equal((await send(forged)).status,401);assert.equal(wakes,2);
    const huge=packet();huge.body='x'.repeat(2049);assert.equal((await send(huge)).status,413);
    const wrongEnv={WHATSAPP_BRIDGE_SECRET:crypto.randomBytes(32).toString('base64url')};
    assert.equal((await wakeOwnerWorker(wrongEnv,call)).workerState,'authentication_failed');assert.equal(wakes,2);
    assert.deepEqual(await (await fetch(base+'/health')).json(),{status:'ok'});
  } finally {await server.close();}
});

test('Wake distinguishes cold starts, old deployments and missing credentials from a healthy worker',async()=>{
  const env={WHATSAPP_BRIDGE_SECRET:crypto.randomBytes(32).toString('base64url')};
  for(const [status,state,available] of [[404,'deployment_required',true],[401,'authentication_failed',true],[503,'unreachable',false]]) {
    const result=await wakeOwnerWorker(env,async()=>new Response('{}',{status}));
    assert.equal(result.workerState,state);assert.equal(result.available,available);
  }
  const cold=await wakeOwnerWorker(env,async()=>{throw new Error('Synthetic timeout');});assert.equal(cold.available,false);
  const unsigned=await wakeOwnerWorker(env,async()=>Response.json({state:'running'}));assert.equal(unsigned.workerState,'unreachable');
  const missing=await wakeOwnerWorker({},async(url)=>{assert.equal(url,'https://muvlk.onrender.com/healthz');return Response.json({status:'ok'});});
  assert.equal(missing.workerState,'configuration_required');assert.equal(missing.available,true);
});

test('Matching bridge credentials wake the worker even when old control overrides differ',async()=>{
  const bridge=crypto.randomBytes(32).toString('base64url');
  const renderEnv={WHATSAPP_BRIDGE_SECRET:bridge,MUVLK_OWNER_CONTROL_SECRET:crypto.randomBytes(32).toString('base64url')};
  const websiteEnv={WHATSAPP_BRIDGE_SECRET:bridge,MUVLK_OWNER_CONTROL_SECRET:crypto.randomBytes(32).toString('base64url')};
  let wakes=0;
  const server=createSignalingServer({listen:false,signals:false,handleHttp:createBotRoutes({env:renderEnv,worker:{wake:()=>{wakes++;return {state:'starting',reason:''};}}})});
  await new Promise(resolve=>server.httpServer.listen(0,'127.0.0.1',resolve));
  const url='http://127.0.0.1:'+server.httpServer.address().port+WORKER_WAKE_PATH;
  try {
    const call=(_url,options)=>fetch(url,options);
    assert.equal((await wakeOwnerWorker(websiteEnv,call)).workerState,'starting');assert.equal(wakes,1);
    const wrongBridge={...renderEnv,WHATSAPP_BRIDGE_SECRET:crypto.randomBytes(32).toString('base64url')};
    assert.equal((await wakeOwnerWorker(wrongBridge,call)).workerState,'authentication_failed');assert.equal(wakes,1);
  } finally {await server.close();}
});
