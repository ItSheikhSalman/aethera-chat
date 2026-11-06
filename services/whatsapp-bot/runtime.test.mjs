import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { randomBytes } from 'node:crypto';

const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'muvlk-runtime-'));
process.env.MUVLK_BOT_SETTINGS_FILE = path.join(folder, 'settings.json');
process.env.WHATSAPP_PASSWORD_FILE = path.join(folder, 'password.txt');
process.env.WHATSAPP_CONTROL_PASSWORD = randomBytes(32).toString('hex');
process.env.WHATSAPP_STATE_SECRET = randomBytes(32).toString('hex');
delete process.env.RENDER_EXTERNAL_URL;
delete process.env.WHATSAPP_CONTROL_ORIGIN;
const { createBotRuntime } = await import('./runtime.mjs');
const connectionFactory = () => ({ status: () => ({ connected: false, state: 'disconnected' }), connect: () => assert.fail('No real account connection'),
  disconnect() {}, drain: async () => {}, setError() {}, sendContent: () => assert.fail('No message delivery'), send: () => assert.fail('No message delivery') });

test('Runtime starts once, prevents duplicate instances and shuts down without account traffic', async () => {
  const runtime = createBotRuntime({ connectionFactory, probeStorage: async () => true, monitorEnabled: true });
  assert.throws(() => createBotRuntime({ connectionFactory }), /one bot runtime/);
  await runtime.start(); await runtime.start(); await new Promise(resolve => setImmediate(resolve));
  assert.equal(runtime.health().initialized, true); assert.equal(runtime.health().connected, false);
  await runtime.stop(); await runtime.stop(); assert.equal(runtime.health().status, 'stopped');
  const restarted = createBotRuntime({ connectionFactory, probeStorage: async () => true }); await restarted.start(); await restarted.stop();
});
test('Runtime fails closed on missing durable storage and releases singleton after cleanup', async () => {
  const runtime = createBotRuntime({ connectionFactory, probeStorage: async () => false });
  await assert.rejects(runtime.start(), /storage/); await runtime.stop();
});
test('Private background runtime has no HTTP control server or account traffic', async () => {
  const runtime = createBotRuntime({ controlEnabled: false, connectionFactory, probeStorage: async () => true });
  assert.equal(runtime.server, null);
  await runtime.start(); await runtime.stop();
});
test('Unknown senders cannot dispatch administrator commands; allowlisted review still reaches the authenticated bridge', async () => {
  let callbacks, requests = 0;
  const previousFetch = globalThis.fetch, previousAdmins = process.env.WHATSAPP_ADMIN_NUMBERS, previousApi = process.env.MUVLK_API_URL;
  process.env.WHATSAPP_ADMIN_NUMBERS = '12025550101';
  process.env.MUVLK_API_URL = 'https://example.test';
  globalThis.fetch = async (url, options) => {
    requests++;
    assert.equal(url, 'https://example.test/api/wa/webhook');
    assert.equal(JSON.parse(options.body).from, '12025550101');
    return new Response(JSON.stringify({ ok:true, replies:[], notifications:[] }), { status:200 });
  };
  const runtime = createBotRuntime({ controlEnabled:false, probeStorage:async()=>true, connectionFactory: options => { callbacks=options; return connectionFactory(); } });
  const client = { sendMessage: () => assert.fail('No real or synthetic message send needed') };
  const message = phone => ({ key:{remoteJid:phone+'@s.whatsapp.net',id:'review-'+phone}, message:{extendedTextMessage:{text:'done',contextInfo:{stanzaId:'SYNTHETIC_REVIEW'}}} });
  try {
    await runtime.start();
    await callbacks.onMessages(client,{type:'notify',messages:[message('12025550102')]});
    assert.equal(requests,0);
    await callbacks.onMessages(client,{type:'notify',messages:[message('12025550101')]});
    assert.equal(requests,1);
  } finally {
    await runtime.stop(); globalThis.fetch=previousFetch;
    if(previousAdmins===undefined)delete process.env.WHATSAPP_ADMIN_NUMBERS;else process.env.WHATSAPP_ADMIN_NUMBERS=previousAdmins;
    if(previousApi===undefined)delete process.env.MUVLK_API_URL;else process.env.MUVLK_API_URL=previousApi;
  }
});

test('Developer OTP uses direct or verified LID sender identity, never body, group, self echo or unresolved LID', async () => {
  let callbacks;
  const requests = [], replies = [], previousFetch = globalThis.fetch;
  const previousAdmins = process.env.WHATSAPP_ADMIN_NUMBERS, previousApi = process.env.MUVLK_API_URL;
  process.env.WHATSAPP_ADMIN_NUMBERS = '12025550101'; process.env.MUVLK_API_URL = 'https://example.test';
  globalThis.fetch = async (url, options) => {
    assert.equal(url,'https://example.test/api/wa/webhook');
    requests.push(JSON.parse(options.body));
    return Response.json({ok:true,replies:['Synthetic sender-bound response']});
  };
  const makeRuntime = () => createBotRuntime({controlEnabled:false,probeStorage:async()=>true,connectionFactory: options => {callbacks=options;return connectionFactory();}});
  let runtime = makeRuntime();
  const client = {signalRepository:{lidMapping:{getPNForLID:async jid=>jid==='known@lid'?'12025550103@s.whatsapp.net':undefined}},
    sendMessage:async(jid,content)=>{replies.push({jid,content});}};
  const message = (id,jid,text='otp',extra={}) => ({key:{id,remoteJid:jid,...extra},message:{conversation:text},pushName:'12025550199'});
  const direct=message('developer-direct','12025550102@s.whatsapp.net');
  try {
    await runtime.start();
    await callbacks.onMessages(client,{type:'notify',messages:[
      message('group','test@g.us'),message('unknown','unknown@lid'),message('self','12025550102@s.whatsapp.net','otp',{fromMe:true}),
      message('spoof','12025550102@s.whatsapp.net','otp 12025550199'),message('no-id','12025550102@s.whatsapp.net','otp',{id:undefined}),
    ]});
    assert.equal(requests.length,0);
    await callbacks.onMessages(client,{type:'notify',messages:[direct,direct,message('developer-lid','known@lid','login')]});
    assert.deepEqual(requests.map(event=>event.from),['12025550102','12025550103']);
    assert.deepEqual(replies.map(reply=>reply.jid),['12025550102@s.whatsapp.net','known@lid']);
    await runtime.stop(); runtime=makeRuntime(); await runtime.start();
    await callbacks.onMessages(client,{type:'notify',messages:[direct]});
    assert.equal(requests.length,2,'Durable inbox suppresses the same OTP command after restart');
  } finally {
    await runtime.stop(); globalThis.fetch=previousFetch;
    if(previousAdmins===undefined)delete process.env.WHATSAPP_ADMIN_NUMBERS;else process.env.WHATSAPP_ADMIN_NUMBERS=previousAdmins;
    if(previousApi===undefined)delete process.env.MUVLK_API_URL;else process.env.MUVLK_API_URL=previousApi;
  }
});

test('One bot/admin number handles self-chat OTP and approvals without processing outgoing customer messages', async () => {
  const own = '12025550101', customer = '12025550108', events = [], replies = [];
  const previous = { ...process.env }, originalFetch = globalThis.fetch;
  Object.assign(process.env, { WHATSAPP_BOT_NUMBER: own, WHATSAPP_ADMIN_NUMBERS: own, MUVLK_API_URL: 'https://example.test' });
  globalThis.fetch = async (url, options) => {
    if (url.endsWith('/api/wa/outbox')) return Response.json({ notifications: [] });
    events.push(JSON.parse(options.body));
    return Response.json({ ok: true, replies: ['Synthetic reply for the verified sender.'] });
  };
  const docs = {};
  const document = name => ({ read: async () => structuredClone(docs[name] || {}), write: async value => { docs[name] = structuredClone(value); } });
  let callbacks;
  const runtime = createBotRuntime({ controlEnabled: false, probeStorage: async () => true,
    remoteState: { settings: () => ({ autoConnect: false }), inbox: document('inbox'), delivery: document('delivery') },
    connectionFactory: options => { callbacks = options; return { ...connectionFactory(), status: () => ({ connected: true, state: 'connected', phone: own }) }; },
  });
  const client = { signalRepository: { lidMapping: { getPNForLID: async jid => jid === 'self@lid' ? own + '@s.whatsapp.net' : undefined } },
    sendMessage: async (jid, content) => { replies.push({ jid, content }); } };
  const message = (id, jid, text, fromMe = true, replyTo) => ({ key: { id, remoteJid: jid, fromMe },
    message: replyTo ? { extendedTextMessage: { text, contextInfo: { stanzaId: replyTo } } } : { conversation: text } });
  const selfOtp = message('self-otp', own + '@s.whatsapp.net', 'otp');
  const selfReview = message('self-review', own + '@s.whatsapp.net', 'done', true, 'SYNTHETIC_REVIEW');
  try {
    await runtime.start();
    await callbacks.onMessages(client, { type: 'notify', messages: [selfOtp, selfOtp,
      message('self-plan', 'self@lid', 'plans'), selfReview, selfReview,
      message('customer-otp', customer + '@s.whatsapp.net', 'otp', false),
      message('outgoing-otp', customer + '@s.whatsapp.net', 'otp'),
      message('outgoing-review', customer + '@s.whatsapp.net', 'done', true, 'SYNTHETIC_REVIEW'),
      message('forged-review', customer + '@s.whatsapp.net', 'done', false, 'SYNTHETIC_REVIEW'),
      message('unresolved', 'unknown@lid', 'otp'),
      message('bot-reply-echo', own + '@s.whatsapp.net', 'Your login code: *12345678*'),
    ] });
    assert.deepEqual(events.map(event => [event.from, event.text]), [[own, 'otp'], [own, 'plans'], [own, 'done'], [customer, 'otp']]);
    assert.deepEqual(replies.map(reply => reply.jid), [own + '@s.whatsapp.net', 'self@lid', own + '@s.whatsapp.net', customer + '@s.whatsapp.net']);
  } finally {
    await runtime.stop(); globalThis.fetch = originalFetch;
    for (const key of Object.keys(process.env)) if (!(key in previous)) delete process.env[key];
    Object.assign(process.env, previous);
  }
});
