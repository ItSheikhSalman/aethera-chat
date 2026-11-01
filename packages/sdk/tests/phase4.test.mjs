import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHash } from 'node:crypto';
import { AttachmentTransfers, MessageInteractions, MediaCalls } from '../dist/index.js';
import sodium from 'libsodium-wrappers';
await sodium.ready;

test('interaction authorship, peer-scoped IDs, monotonic revisions and read receipts reject forgery', () => {
  const events = [], sent = [];
  const chat = new MessageInteractions({ send: (...args) => sent.push(args), emit: e => events.push(e) });
  chat.remember('message', 'alice', false); chat.remember('message', 'bob', true);
  assert.throws(() => chat.edit('alice', 'message', 'forged'), { code: 'message_unknown' });
  assert.throws(() => chat.handle('bob', { action: 'edit', id: 'message', revision: 1, text: 'forged' }), { code: 'message_unknown' });
  chat.handle('alice', { action: 'edit', id: 'message', revision: 1, text: 'authentic' });
  assert.throws(() => chat.handle('alice', { action: 'edit', id: 'message', revision: 1, text: 'replay' }), { code: 'message_revision' });
  chat.handle('bob', { action: 'read', id: 'message' }); chat.handle('bob', { action: 'read', id: 'message' });
  assert.equal(events.filter(e => e.action === 'read').length, 1);
  chat.handle('alice', { action: 'delete', id: 'message', revision: 2 });
  assert.throws(() => chat.react('alice', 'message', 'like'), { code: 'message_deleted' });
  chat.cleanup(); assert.throws(() => chat.read('alice', 'message'), { code: 'message_unknown' });
});

test('attachments require approval and reject reordered, wrong-peer, MIME and integrity attacks', async () => {
  const events = [], outgoing = [];
  const files = new AttachmentTransfers({ active() {}, send: (...args) => outgoing.push(args), emit: e => events.push(e) });
  const bytes = Buffer.from('sample text'), digest = createHash('sha256').update(bytes).digest('base64url');
  const offer = id => ({ version: 1, id, action: 'offer', name: 'safe.txt', mime: 'text/plain', size: bytes.length, digest });
  const chunk = id => ({ version: 1, id, action: 'chunk', index: 0, data: bytes.toString('base64url') });
  await files.handle('alice', 'attachment', offer('unapproved'));
  await assert.rejects(files.handle('alice', 'attachment', chunk('unapproved')), { code: 'attachment_not_accepted' });
  await files.handle('alice', 'attachment', offer('valid')); files.accept('valid');
  await assert.rejects(files.handle('bob', 'attachment', chunk('valid')), { code: 'attachment_missing' });
  await files.handle('alice', 'attachment', chunk('valid'));
  await files.handle('alice', 'attachment', { version: 1, id: 'valid', action: 'finish' });
  assert.equal(await files.download('valid').blob.text(), 'sample text'); files.release('valid');
  await files.handle('alice', 'attachment', { ...offer('tampered'), digest: createHash('sha256').update('different').digest('base64url') }); files.accept('tampered');
  await files.handle('alice', 'attachment', chunk('tampered'));
  await assert.rejects(files.handle('alice', 'attachment', { version: 1, id: 'tampered', action: 'finish' }), { code: 'attachment_integrity' });
  assert.throws(() => files.download('tampered'), { code: 'attachment_missing' });
  await files.handle('alice', 'attachment', offer('order')); files.accept('order');
  await assert.rejects(files.handle('alice', 'attachment', { ...chunk('order'), index: 1 }), { code: 'attachment_chunk' });
  await files.handle('alice', 'attachment', { ...offer('mime'), mime: 'application/pdf' }); files.accept('mime');
  await files.handle('alice', 'attachment', chunk('mime'));
  await assert.rejects(files.handle('alice', 'attachment', { version: 1, id: 'mime', action: 'finish' }), { code: 'attachment_mime_mismatch' });
  files.cleanup(); assert.ok(events.some(e => e.state === 'completed'));
});

test('cancelling before asynchronous file read settles resolves once and prevents late offers', async () => {
  const sent = [], events = [];
  const files = new AttachmentTransfers({ active() {}, send: (...args) => sent.push(args), emit: e => events.push(e) });
  const file = new File(['text'], 'x.txt', { type: 'text/plain' });
  let release;
  file.arrayBuffer = () => new Promise(resolve => { release = resolve; });
  const receipt = await files.send('peer', file); receipt.cancel();
  assert.equal((await receipt.completion).state, 'cancelled');
  release(new TextEncoder().encode('text').buffer); await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(sent.some(([, , body]) => body.action === 'offer'), false);
  assert.equal(events.length, 1); files.cleanup();
});

test('media without encoded transform support fails before requesting capture', async () => {
  const calls = new MediaCalls({ active() {}, send() {}, emit() {}, localPeerId: () => 'self', ice: () => ({}) });
  await assert.rejects(calls.call('peer'), { code: 'media_encryption_unavailable' });
  assert.equal(calls.calls.length, 0);
});
