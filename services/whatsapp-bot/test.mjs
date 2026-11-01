import assert from 'node:assert/strict';
import { eventFromMessage, sendEvent } from './bridge.mjs';
import './connection.test.mjs';
import './delivery.test.mjs';
import './bridge.test.mjs';
const event = eventFromMessage({key:{id:'login'},pushName:'Ali Test'},'923001234567',{conversation:'OTP'});
assert.equal(event.text,'OTP');assert.equal(event.name,'Ali Test');
for(const text of ['hello','login now','otp please','buy developer month','done','!login']) assert.equal(eventFromMessage({key:{id:'ignored'}},'923001234567',{conversation:text}),null);
const reply = eventFromMessage({key:{id:'approval'}},'923001234567',{extendedTextMessage:{text:'done',contextInfo:{stanzaId:'BOTREVIEW'}}});
assert.equal(reply.replyTo,'BOTREVIEW');
assert.equal(eventFromMessage({key:{id:'caption'}},'923001234567',{imageMessage:{caption:'login'}}),null);
assert.equal(eventFromMessage({key:{id:'unsupported'}},'923001234567',undefined),null);
assert.equal(eventFromMessage({key:{id:'reaction'}},'923001234567',{reactionMessage:{text:'otp'}}),null);
await sendEvent(event, { apiUrl: 'https://example.test', bridgeSecret: 'test-secret' }, async (url, options) => {
  assert.equal(url, 'https://example.test/api/wa/webhook');
  assert.equal(options.headers.Authorization, 'Bearer test-secret');
  return Response.json({ ok: true, replies: [] });
});
console.log('PASS: only single-word login/OTP and contextual done replies reach the authenticated website bridge.');
