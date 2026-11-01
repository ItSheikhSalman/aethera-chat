import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import pg from 'pg';
import { DeviceIdentity } from '../packages/sdk/dist/index.js';
import { sealHistory } from '../packages/sdk/dist/history-validation.js';
import { PostgresEncryptedStorage, POSTGRES_SCHEMA, EncryptedStorageService } from '../packages/storage-server/src/index.mjs';
import { prepareRecords } from '../packages/storage-server/src/security.mjs';

// Only invoked by the explicitly guarded disposable PostgreSQL harness.
export async function testPostgresHistory({ owner, runtimeRole, connectionString }) {
  const cursors = { currentKeyId: 'test', keys: { test: randomBytes(32).toString('base64url') } };
  const alice = await DeviceIdentity.generate('alice', 'phone', 'https://application.example');
  const bob = await DeviceIdentity.generate('bob', 'phone', 'https://application.example');
  const a = { ...alice.enrollment, peerId: 'a'.repeat(32) }, b = { ...bob.enrollment, peerId: 'b'.repeat(32) };
  const now = Date.now(), sessionId = 's'.repeat(43);
  const scope = { version: 1, appId: 'historytest', accountId: 'account-a', conversationId: 'booking', deviceId: 'phone' };
  const access = { ...scope, participantId: 'alice', device: a, expiresAt: now + 60000, permissions: ['read', 'write', 'delete'], retentionSeconds: 3600,
    accounts: { alice: 'account-a', bob: 'account-b' }, sessions: [{ sessionId, devices: [a, b], createdAt: now - 1000, expiresAt: now + 60000 }] };
  const recipient = { ...access, accountId: 'account-b', participantId: 'bob', device: b };
  const record = () => prepareRecords([sealHistory(alice, { appId: scope.appId, conversationId: scope.conversationId, sessionId, id: randomBytes(24).toString('base64url'),
    sender: a, recipient: b, target: b, copy: 'recipient', createdAt: Date.now(), liveExpiresAt: now + 60000, retainUntil: now + 3600000 }, 'Synthetic encrypted history')], access)[0];
  const options = { connectionString, ssl: false, max: 4, connectionTimeoutMillis: 3000, statement_timeout: 5000 };
  let pool = new pg.Pool(options), adapter = new PostgresEncryptedStorage({ pool, cursors, maxRecords: 3 });
  let checks = 0;
  try {
    await owner.query(POSTGRES_SCHEMA);
    await owner.query(`GRANT USAGE ON SCHEMA public TO "${runtimeRole}"`);
    await owner.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON muvlk_conversations, muvlk_ciphertext, muvlk_storage_streams TO "${runtimeRole}"`);
    await owner.query(`GRANT USAGE ON SEQUENCE muvlk_ciphertext_sequence_seq TO "${runtimeRole}"`);
    await adapter.createConversation(scope.appId, scope.conversationId);
    const first = record(), second = record();
    const writes = await Promise.all(Array.from({ length: 12 }, () => adapter.save(access, [first])));
    assert.equal(writes.filter(value => value.inserted).length, 1);
    assert.equal((await owner.query('SELECT records FROM muvlk_conversations')).rows[0].records, 1); checks++;
    await assert.rejects(adapter.save(access, [{ ...first, hash: 'conflicting' }]), { code: 'storage_conflict' });
    await adapter.save(access, [second]);
    await assert.rejects(adapter.save(access, [record(), record()]), { code: 'storage_capacity' });
    assert.equal((await owner.query('SELECT records FROM muvlk_conversations')).rows[0].records, 2); checks++;
    const page = await adapter.list(recipient, { direction: 'newer', limit: 1 });
    assert.equal(page.envelopes.length, 1); assert.ok(page.cursor);
    assert.equal((await adapter.list(access, { direction: 'newer', limit: 10 })).envelopes.length, 0);
    await assert.rejects(adapter.list(access, { direction: 'newer', limit: 1, cursor: page.cursor }), { code: 'storage_cursor_scope' });
    await adapter.close(); pool = new pg.Pool(options); adapter = new PostgresEncryptedStorage({ pool, cursors, maxRecords: 3 });
    assert.equal((await adapter.list(recipient, { direction: 'newer', limit: 1, cursor: page.cursor })).envelopes[0].id, second.envelope.id); checks++;
    const service = new EncryptedStorageService({ allowedOrigin: 'https://application.example', adapter,
      authenticate: request => request.headers.get('authorization') === 'Bearer synthetic' ? {} : undefined, authorize: () => recipient });
    const request = (requested, authorization = 'Bearer synthetic') => new Request('https://application.example/api/history/list', { method: 'POST',
      headers: { Origin: 'https://application.example', 'Content-Type': 'application/json', authorization }, body: JSON.stringify({ scope: requested, query: {} }) });
    const recipientScope = { ...scope, accountId: 'account-b' };
    assert.equal((await service.handle(request(recipientScope), 'list')).status, 200);
    assert.equal((await service.handle(request(recipientScope, ''), 'list')).status, 401);
    assert.equal((await service.handle(request({ ...recipientScope, appId: 'other' }), 'list')).status, 403);
    assert.equal((await service.handle(request(scope), 'list')).status, 403); checks++;
    await owner.query('UPDATE muvlk_ciphertext SET hash=$1 WHERE id=$2', ['corrupt', first.key]);
    await assert.rejects(adapter.list(recipient, { direction: 'newer', limit: 10 }), { code: 'storage_record_corrupt' });
    await owner.query('UPDATE muvlk_ciphertext SET hash=$1, retain_until=1 WHERE id=$2', [first.hash, first.key]);
    assert.equal((await adapter.list(recipient, { direction: 'newer', limit: 10 })).envelopes.length, 1);
    await assert.rejects(adapter.save({ ...access, expiresAt: 1 }, [record()]), { code: 'storage_authorization' });
    assert.equal((await owner.query('SELECT records FROM muvlk_conversations')).rows[0].records, 2); checks++;
    await adapter.delete(recipient);
    assert.equal((await adapter.list(recipient, { direction: 'newer', limit: 10 })).envelopes.length, 0);
    await assert.rejects(adapter.save(access, [second]), { code: 'storage_deleted' });
    const quota = (await owner.query('SELECT records, bytes FROM muvlk_conversations')).rows[0];
    assert.equal(quota.records, 0); assert.equal(Number(quota.bytes), 0); checks++;
    await adapter.deleteConversation(scope.appId, scope.conversationId);
    await assert.rejects(adapter.list(recipient, { direction: 'newer', limit: 10 }), { code: 'storage_conversation_deleted' });
    const rows = (await owner.query('SELECT envelope FROM muvlk_state.records')).rows;
    assert.ok(!JSON.stringify(rows).includes('Synthetic encrypted history')); checks++;
    return { passed: true, checks, engine: 'PostgreSQL', syntheticOnly: true, poolLimit: 4 };
  } finally { await adapter.close(); alice.destroy(); bob.destroy(); }
}
