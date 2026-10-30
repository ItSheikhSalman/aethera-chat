import assert from 'node:assert/strict';
import { encodePrivatePayload, decodePrivatePayload } from './privatePayload.js';

const prefix = 'muvlk-private-v1:', block = 512, maxBytes = 256 * 1024;
let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log('PASS: ' + name); };
const frameFor = value => {
  const body = Buffer.from(JSON.stringify(value));
  const bytes = Buffer.alloc(Math.ceil((body.length + 4) / block) * block);
  bytes.writeUInt32BE(body.length); body.copy(bytes, 4);
  return prefix + bytes.toString('base64');
};

for (const kind of ['chat', 'control']) {
  check(`${kind} preserves Unicode, nested data and empty text`, () => {
    const data = { text: '\u0645\u0631\u062d\u0628\u0627 \ud83d\ude00', nested: { empty: '', values: [null, true, 42] } };
    assert.deepEqual(decodePrivatePayload(encodePrivatePayload(data, kind)), { kind, data });
  });
}
check('Equal padding buckets hide small differences in text length', () => {
  assert.equal(encodePrivatePayload({ text: 'a' }).length, encodePrivatePayload({ text: 'a'.repeat(100) }).length);
  assert.notEqual(encodePrivatePayload({ text: 'a' }), encodePrivatePayload({ text: 'a' }));
});
check('The largest supported frame round-trips without exceeding 256 KiB', () => {
  const overhead = Buffer.byteLength(JSON.stringify({ kind: 'chat', data: { text: '' } }));
  const data = { text: 'a'.repeat(maxBytes - 4 - overhead) };
  const wire = encodePrivatePayload(data);
  assert.equal(Buffer.from(wire.slice(prefix.length), 'base64').length, maxBytes);
  assert.deepEqual(decodePrivatePayload(wire).data, data);
  assert.throws(() => encodePrivatePayload({ text: data.text + 'a' }), /too large/);
});
check('Size limits count UTF-8 bytes', () => {
  assert.throws(() => encodePrivatePayload({ text: '\ud83d\ude00'.repeat(70000) }), /too large/);
});
check('Invalid outbound payload shapes fail before encoding', () => {
  for (const data of [null, undefined, [], 'text', 1, true]) assert.throws(() => encodePrivatePayload(data), /Invalid private payload data/);
  assert.throws(() => encodePrivatePayload({}, 'other'), /kind/);
  const cyclic = {}; cyclic.self = cyclic;
  assert.throws(() => encodePrivatePayload(cyclic));
});
check('Invalid inbound payload shapes and kinds are rejected', () => {
  for (const value of [null, [], {}, { kind: 'chat', data: [] }, { kind: 'chat', data: null }, { kind: 'other', data: {} }]) {
    assert.throws(() => decodePrivatePayload(frameFor(value)), /Invalid private payload data/);
  }
});
check('Missing prefix, empty frames and oversized frames are rejected', () => {
  for (const value of [null, 'plaintext', prefix, prefix + Buffer.alloc(maxBytes + block).toString('base64')]) assert.throws(() => decodePrivatePayload(value));
});
check('Truncation and noncanonical base64 are rejected', () => {
  const wire = encodePrivatePayload({ text: 'boundary' });
  const bytes = Buffer.from(wire.slice(prefix.length), 'base64');
  assert.throws(() => decodePrivatePayload(prefix + bytes.subarray(0, -1).toString('base64')));
  assert.throws(() => decodePrivatePayload(wire + '\n'));
  assert.throws(() => decodePrivatePayload(wire.replace(/=$/, '')));
});
check('Forged length headers and invalid UTF-8 are rejected', () => {
  const wire = frameFor({ kind: 'chat', data: { text: 'valid' } });
  const bytes = Buffer.from(wire.slice(prefix.length), 'base64');
  bytes.writeUInt32BE(block);
  assert.throws(() => decodePrivatePayload(prefix + bytes.toString('base64')), /frame size/);
  const utf8 = Buffer.from(wire.slice(prefix.length), 'base64'); utf8[4] = 255;
  assert.throws(() => decodePrivatePayload(prefix + utf8.toString('base64')));
});
console.log(`Private Payload Results: ${passed} passed, 0 failed`);
