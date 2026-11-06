import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createOwnerPoll, retryablePollError } from './ownerPoll.mjs';

const flush = () => new Promise(resolve => setImmediate(resolve));
function fixture(exchange) {
  let stops = 0, executions = 0, blocked = 0;
  const timers = [], inputs = [];
  const poll = createOwnerPoll({
    exchange: input => { inputs.push(input); return exchange(input, inputs.length); },
    controller: { status: () => ({ status: {}, pairingId: null }), execute: async () => { executions++; return true; }, stop: async () => { stops++; } },
    blocked: () => { blocked++; }, schedule: (fn, ms) => { const timer = { fn, ms }; timers.push(timer); return timer; }, cancel: timer => { if (timer) timer.cancelled = true; },
  });
  return { poll, timers, inputs, counts: () => ({ stops, executions, blocked }), tick: async () => { timers.shift().fn(); await flush(); } };
}

test('Temporary website failures retry with bounded backoff without stopping WhatsApp', async () => {
  const f = fixture(async (_input, count) => { if (count <= 5) throw retryablePollError(); return {}; });
  f.poll.start(); await flush();
  for (const ms of [5000, 10000, 20000, 30000, 30000]) { assert.equal(f.timers[0].ms, ms); await f.tick(); }
  assert.deepEqual(f.counts(), { stops: 0, executions: 0, blocked: 0 });
  assert.equal(f.timers[0].ms, 15000); await f.poll.stop(); assert(f.timers[0].cancelled);
});

test('Completion survives failed acknowledgement and a command runs once', async () => {
  const f = fixture(async (_input, count) => {
    if (count === 1) return { command: { id: 'command-1' }, bridgeVerified: true };
    if (count === 2) throw retryablePollError();
    return {};
  });
  f.poll.start(); await flush(); assert.equal(f.timers[0].ms, 3000);
  await f.tick(); await f.tick();
  assert.equal(f.inputs[1].completed, 'command-1'); assert.equal(f.inputs[2].completed, 'command-1');
  assert.equal(f.inputs[2].ok, true); assert.equal(f.counts().executions, 1);
  await f.poll.stop();
});

test('Rejected authentication or invalid control data stops the worker', async () => {
  const f = fixture(async () => { throw new Error('invalid signature'); });
  f.poll.start(); await flush();
  assert.deepEqual(f.counts(), { stops: 1, executions: 0, blocked: 1 }); assert.equal(f.timers.length, 0);
  await f.poll.stop();
});

test('Shutdown during a request cannot execute a late connect command', async () => {
  let finish;
  const f = fixture(() => new Promise(resolve => { finish = resolve; }));
  f.poll.start(); const stopped = f.poll.stop();
  finish({ command: { id: 'late' }, bridgeVerified: true }); await stopped;
  assert.equal(f.counts().executions, 0); assert.equal(f.timers.length, 0);
});

test('Shutdown marks an executing controller stopped before waiting for it to drain', async () => {
  let finish, stopped = false;
  const poll = createOwnerPoll({ exchange: async () => ({ command: { id: 'connecting' }, bridgeVerified: true }),
    controller: { status: () => ({}), execute: () => new Promise(resolve => { finish = resolve; }), stop: async () => { stopped = true; } },
    blocked: () => assert.fail('Unexpected blocked worker'), schedule: () => assert.fail('Shutdown must not schedule another poll'),
  });
  poll.start(); await flush();
  const closing = poll.stop(); assert.equal(stopped, true);
  finish(false); await closing;
});
