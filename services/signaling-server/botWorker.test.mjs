import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createBotWorker } from './botWorker.mjs';
import { createSignalingServer } from './server.js';
import { createBotRoutes } from './botRoutes.mjs';

function mockWorker() {
  const child = new EventEmitter(); child.connected = true;
  child.send = message => { assert.deepEqual(message, { type: 'stop' }); queueMicrotask(() => child.emit('exit', 0)); };
  child.kill = () => assert.fail('Unexpected forced stop');
  return child;
}
test('One background worker has bounded heap, no public port/stdio, and idempotent graceful stop', async () => {
  const child = mockWorker(); let starts = 0;
  const worker = createBotWorker({ env: { SYNTHETIC: 'yes' }, spawn: (file, args, options) => {
    starts++; assert.match(file, /whatsapp-bot[\\/]ownerWorker\.mjs$/); assert.deepEqual(args, []);
    assert.deepEqual(options.execArgv, ['--max-old-space-size=128']); assert.deepEqual(options.stdio, ['ignore','ignore','ignore','ipc']);
    return child;
  } });
  worker.start(); worker.start(); assert.equal(starts, 1);
  child.emit('message', { type: 'ready' }); assert.equal(worker.status(), 'running');
  await Promise.all([worker.stop(), worker.stop()]); assert.equal(worker.status(), 'stopped');
  worker.start(); assert.equal(starts, 1);
});
test('Crash and spawn failure do not respawn a potentially uncertain sender', async () => {
  const child = mockWorker(); let starts = 0;
  const worker = createBotWorker({ spawn: () => { starts++; return child; } });
  worker.start(); child.emit('exit', 1); worker.start(); assert.equal(starts, 1); assert.equal(worker.status(), 'blocked');
  await worker.stop();
  const failed = createBotWorker({ spawn: () => { throw new Error('SYNTHETIC_PRIVATE'); } });
  failed.start(); assert.equal(failed.status(), 'blocked'); await failed.stop();
});
test('An unresponsive owned worker is terminated after the drain deadline', async () => {
  const child = mockWorker(); let killed = 0;
  child.send = () => {};
  child.kill = signal => { assert.equal(signal, 'SIGKILL'); killed++; queueMicrotask(() => child.emit('exit', null)); };
  const worker = createBotWorker({ spawn: () => child, shutdownMs: 10 });
  worker.start(); await worker.stop(); assert.equal(killed, 1);
});

test('Owner wake restarts an exited worker once without replacing a live sender or reviving shutdown', async () => {
  const children=[];
  const worker=createBotWorker({spawn:()=>{const child=mockWorker();children.push(child);return child;}});
  worker.start();assert.equal(worker.wake().state,'starting');assert.equal(children.length,1);
  children[0].emit('message',{type:'blocked',reason:'WEBSITE_AUTH_REJECTED'});
  assert.equal(worker.diagnostic().reason,'WEBSITE_AUTH_REJECTED');
  worker.wake();assert.equal(children.length,1,'Wait for the old process to exit');
  children[0].emit('exit',1);assert.equal(children.length,1,'No automatic respawn');
  assert.equal(worker.wake().state,'starting');worker.wake();assert.equal(children.length,2);
  children[0].emit('message',{type:'blocked',reason:'PRIVATE'});assert.equal(worker.status(),'starting');
  children[1].emit('message',{type:'ready'});assert.deepEqual(worker.diagnostic(),{state:'running',reason:''});
  await worker.stop();worker.wake();assert.equal(children.length,2);
});
test('Real production worker rejects missing durable state while signaling remains healthy', async () => {
  let resolveBlocked;
  const blocked = new Promise(resolve => { resolveBlocked = resolve; });
  const worker = createBotWorker({ env: { ...process.env, NODE_ENV:'production', RENDER:'true', MUVLK_OWNER_CONTROL_SECRET:'', WHATSAPP_BRIDGE_SECRET:'', MUVLK_BOT_STATE_DIR:'', MUVLK_BOT_STORAGE_POLICY:'', WHATSAPP_STATE_SECRET:'SYNTHETIC_DO_NOT_PRINT' }, report: status => { if (status === 'blocked') resolveBlocked(); } });
  const signal = createSignalingServer({ listen:false, signals:false, handleHttp:createBotRoutes(), beforeClose: () => worker.stop() });
  await new Promise(resolve => signal.httpServer.listen(0,'127.0.0.1',resolve));
  worker.start();
  let deadline;
  try {
    await Promise.race([blocked, new Promise((_,reject) => { deadline=setTimeout(() => reject(new Error('Worker did not refuse')),10000); })]);
    const base='http://127.0.0.1:'+signal.httpServer.address().port;
    assert.equal((await fetch(base+'/healthz')).status,200);
    assert.deepEqual(await (await fetch(base+'/health')).json(),{status:'ok'});
    assert.equal((await fetch(base+'/bot')).status,404);
  } finally {clearTimeout(deadline); await signal.close();}
});
