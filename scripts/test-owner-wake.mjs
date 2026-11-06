import {test} from 'node:test';
import assert from 'node:assert/strict';
import {wakeConnection} from '../src/lib/owner/wakeConnection.mjs';

test('A cold service retries until a real worker heartbeat arrives, not just HTTP health',async()=>{
  let requests=0;const states=[],waits=[];
  const result=await wakeConnection({request:async()=>({available:++requests>1,workerState:requests>1?'starting':'unreachable'}),
    readStatus:async()=>({workerOnline:requests===3}),onUpdate:state=>states.push(state),wait:async ms=>waits.push(ms)});
  assert.equal(result,'ready');assert.equal(requests,3);assert.deepEqual(waits,[15000,15000]);assert.deepEqual(states,['unreachable','starting','ready']);
});
test('Awake service without a worker stops at a bounded deadline',async()=>{
  let requests=0;const states=[];
  assert.equal(await wakeConnection({request:async()=>{requests++;return {available:true,workerState:'starting'};},readStatus:async()=>({workerOnline:false}),onUpdate:state=>states.push(state),wait:async()=>{}}),'timeout');
  assert.equal(requests,8);assert.equal(states.at(-1),'timeout');
});
test('Wake rate limits wait and retry without becoming an owner authentication failure',async()=>{
  let requests=0;const waits=[];
  assert.equal(await wakeConnection({request:async()=>{if(++requests===1)throw Object.assign(new Error(),{code:'RATE_LIMITED',retryAfterSeconds:40});return {workerState:'running'};},
    readStatus:async()=>({workerOnline:true}),onUpdate:()=>{},wait:async ms=>waits.push(ms)}),'ready');assert.deepEqual(waits,[40000]);
});
test('Deployment and connection failures surface immediately instead of endless waiting',async()=>{
  for(const workerState of ['deployment_required','authentication_failed','configuration_required','blocked']) {
    let requests=0;
    assert.equal(await wakeConnection({request:async()=>{requests++;return {workerState};},readStatus:async()=>({workerOnline:false}),onUpdate:()=>{},wait:()=>assert.fail('Do not retry a configuration failure')}),workerState);
    assert.equal(requests,1);
  }
});
test('Leaving the page cancels wake work and cannot publish a late success',async()=>{
  const controller=new AbortController();let finish;const updates=[];
  const pending=wakeConnection({signal:controller.signal,request:()=>new Promise(resolve=>{finish=resolve;}),readStatus:()=>assert.fail('Cancelled request'),onUpdate:state=>updates.push(state)});
  controller.abort();finish({workerState:'running'});await assert.rejects(pending,{name:'AbortError'});assert.deepEqual(updates,[]);
});
