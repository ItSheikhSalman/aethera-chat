import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { createNotificationDelivery } from './delivery.mjs';

test('A failed delivery acknowledgement is retried after restart without sending twice', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'muvlk-delivery-'));
  let sent = 0, failAck = true;
  const options = { ledgerFile: path.join(directory, 'delivery.json'), config: () => ({ apiUrl: 'https://example.test', bridgeSecret: 'test', adminNumbers: '12025550197,12025550198,12025550199' }), connected: () => true, send: async () => { sent++; return { key: { id: 'MESSAGE1' } }; }, fetcher: async (url, request) => request?.method === 'POST' ? { ok: !failAck, status: failAck ? 503 : 200 } : { ok: true, json: async () => ({ notifications: [{ id: 'notice', to: '12025550199', type: 'payment_review', text: 'Plan purchase' }] }) } };
  await assert.rejects(createNotificationDelivery(options).pump(), /acknowledgement/);
  assert.equal(sent, 1); failAck = false;
  await createNotificationDelivery(options).pump(); assert.equal(sent, 1);
});

test('A failed recipient does not prevent other notifications from being delivered', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'muvlk-delivery-'));
  const sent = [], acked = [];
  const delivery = createNotificationDelivery({ ledgerFile: path.join(directory, 'delivery.json'), config: () => ({ apiUrl: 'https://example.test', bridgeSecret: 'test', adminNumbers: '12025550197,12025550198,12025550199' }), connected: () => true, send: async to => { if (to === '12025550198') throw new Error('Recipient unavailable'); sent.push(to); return { key: { id: 'GOODMESSAGE' } }; }, fetcher: async (url, request) => {
    if (request?.method === 'POST') { acked.push(JSON.parse(request.body).id); return { ok: true }; }
    return { ok: true, json: async () => ({ notifications: [{ id: 'bad', to: '12025550198', type: 'payment_review', text: 'Plan purchase' }, { id: 'good', to: '12025550199', type: 'payment_review', text: 'Plan purchase' }] }) };
  } });
  await assert.rejects(delivery.pump(), /Recipient unavailable/); assert.deepEqual(sent, ['12025550199']); assert.deepEqual(acked, ['good']);
});

test('A fast admin reply records its review while the original acknowledgement is pending', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'muvlk-delivery-'));
  let announceAck, releaseAck, sent = 0;
  const ackStarted = new Promise(resolve => { announceAck = resolve; });
  const ackPending = new Promise(resolve => { releaseAck = resolve; });
  const acked = [];
  const delivery = createNotificationDelivery({
    ledgerFile: path.join(directory, 'delivery.json'),
    config: () => ({ apiUrl: 'https://example.test', bridgeSecret: 'test', adminNumbers: '12025550197,12025550198,12025550199' }), connected: () => true,
    send: async () => { sent++; return { key: { id: 'REVIEW1' } }; },
    fetcher: async (url, request) => {
      if (request?.method !== 'POST') return { ok: true, json: async () => ({ notifications: [{ id: 'order1:review:admin', to: '12025550197', type: 'payment_review', text: 'Plan purchase' }] }) };
      acked.push(JSON.parse(request.body));
      if (acked.length === 1) { announceAck(); await ackPending; }
      return { ok: true };
    },
  });
  const pumping = delivery.pump();
  await ackStarted;
  await delivery.acknowledgeReply('12025550198', 'REVIEW1');
  await delivery.acknowledgeReply('12025550197', 'ANOTHERREVIEW');
  assert.equal(acked.length, 1);
  await delivery.acknowledgeReply('12025550197', 'REVIEW1');
  assert.deepEqual(acked, [{ id: 'order1:review:admin', messageId: 'REVIEW1' }, { id: 'order1:review:admin', messageId: 'REVIEW1' }]);
  releaseAck(); await pumping;
  assert.equal(sent, 1);
});

test('After restart a reply acknowledges only its matching review, never customer messages', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'muvlk-delivery-'));
  const ledgerFile = path.join(directory, 'delivery.json'), acked = [];
  await fs.writeFile(ledgerFile, JSON.stringify({
    first: { to: '12025550197', messageId: 'REVIEW1', type: 'payment_review' },
    second: { to: '12025550197', messageId: 'REVIEW2', type: 'payment_review' },
    customer: { to: '12025550199', messageId: 'ACTIVATED', type: 'plan_activation' },
  }));
  const delivery = createNotificationDelivery({
    ledgerFile, config: () => ({ apiUrl: 'https://example.test', bridgeSecret: 'test', adminNumbers: '12025550197,12025550198,12025550199' }), connected: () => true,
    send: async () => { assert.fail('Reply acknowledgement must not resend a message'); },
    fetcher: async (url, request) => { acked.push(JSON.parse(request.body)); return { ok: true }; },
  });
  await delivery.acknowledgeReply('12025550199', 'ACTIVATED');
  await delivery.acknowledgeReply('12025550199', 'REVIEW2');
  await delivery.acknowledgeReply('12025550197', 'REVIEW2');
  assert.deepEqual(acked, [{ id: 'second', messageId: 'REVIEW2' }]);
});
