import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sendEvent } from './bridge.mjs';

const config = { apiUrl: 'https://example.test', bridgeSecret: 'synthetic-bridge-secret', adminNumbers: '12025550199' };
const event = { id: 'synthetic-event', from: '12025550199', text: 'done', replyTo: 'SYNTHETIC_REVIEW' };
const dispatch = response => sendEvent(event, config, async () => response);

test('Bridge preserves current response fields and accepts omitted optional arrays', async () => {
  const payload = { ok: true, replies: ['Synthetic review acknowledgement.'], notifications: [{ to: '12025550199', text: 'Synthetic notification' }], forwardProofTo: [] };
  assert.deepEqual(await dispatch(Response.json(payload)), payload);
  assert.deepEqual(await dispatch(Response.json({ ok: true, replies: [] })), { ok: true, replies: [] });
  const atLimit = { ok: true, replies: Array(20).fill('x'.repeat(4000)) };
  assert.deepEqual(await dispatch(Response.json(atLimit)), atLimit);
});

test('Bridge refuses oversized content lengths and cancels without reading the body', async () => {
  let cancelled = 0;
  const response = new Response(new ReadableStream({ cancel() { cancelled++; } }), { headers: { 'Content-Length': '262145' } });
  await assert.rejects(dispatch(response), /exceeds its bound/);
  assert.equal(cancelled, 1);
});

test('Bridge bounds chunked bytes independently of the declared length and cancels', async () => {
  for (const headers of [{}, { 'Content-Length': '1' }]) {
    let cancelled = 0;
    const response = new Response(new ReadableStream({ pull(controller) { controller.enqueue(new Uint8Array(65536)); }, cancel() { cancelled++; } }), { headers });
    await assert.rejects(dispatch(response), /exceeds its bound/);
    assert.equal(cancelled, 1);
    assert.equal(response.body.locked, false);
  }
});

test('Bridge rejects malformed JSON and UTF-8 without echoing private response data', async () => {
  for (const body of ['{"private":"sensitive-value",', new Uint8Array([0xc3, 0x28])]) {
    await assert.rejects(dispatch(new Response(body)), error => {
      assert.equal(error.message, 'Invalid website bridge response.');
      assert(!error.message.includes('sensitive-value'));
      return true;
    });
  }
});

test('Bridge validates every reply and notification before exposing any send work', async () => {
  const invalid = [null, [], true, {}, { ok: false }, { ok: true, replies: null },
    { ok: true, replies: ['Valid first reply', 123] }, { ok: true, replies: [''] },
    { ok: true, replies: ['x'.repeat(4001)] }, { ok: true, replies: Array(21).fill('x') },
    { ok: true, notifications: {} }, { ok: true, notifications: [null] },
    { ok: true, notifications: [{ to: 12025550199, text: 'x' }] },
    { ok: true, notifications: [{ to: 'recipient12025550199', text: 'x' }] },
    { ok: true, notifications: [{ to: '12025550199', text: {} }] },
    { ok: true, notifications: [{ to: '12025550199', text: 'x'.repeat(4001) }] },
    { ok: true, notifications: Array(21).fill({ to: '12025550199', text: 'x' }) },
    { ok: true, forwardProofTo: '12025550199' }, { ok: true, forwardProofTo: ['invalid'] }];
  let calls = 0, sends = 0;
  for (const payload of invalid) {
    await assert.rejects(async () => {
      const result = await sendEvent(event, config, async () => { calls++; return Response.json(payload); });
      sends += result.replies?.length || 0;
    }, /Invalid website bridge response/);
  }
  assert.equal(sends, 0);
  assert.equal(calls, invalid.length, 'Rejected events must not be retried automatically');
});

test('Bridge cancels non-success bodies and never retries ambiguous HTTP failures', async () => {
  let cancelled = 0, calls = 0;
  await assert.rejects(sendEvent(event, config, async () => {
    calls++;
    return new Response(new ReadableStream({ cancel() { cancelled++; } }), { status: 503 });
  }), /Website bridge returned 503/);
  assert.equal(cancelled, 1);
  assert.equal(calls, 1);
});

test('Bridge propagates interrupted reads without returning partial replies or leaking reader locks', async () => {
  const response = new Response(new ReadableStream({ start(controller) { controller.enqueue(new TextEncoder().encode('{"ok":true,"replies":["partial"')); controller.error(new Error('Synthetic connection failure')); } }));
  await assert.rejects(dispatch(response), /Synthetic connection failure/);
  assert.equal(response.body.locked, false);
});
