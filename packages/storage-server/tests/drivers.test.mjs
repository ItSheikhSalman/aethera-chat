import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { randomBytes } from 'node:crypto';
import { PostgresEncryptedStorage, MongoEncryptedStorage, POSTGRES_SCHEMA } from '../src/index.mjs';
import { DeviceIdentity } from '../../sdk/dist/index.js';
import { sealHistory } from '../../sdk/dist/history-validation.js';
import { digest } from '../src/security.mjs';

const cursors = { currentKeyId: 'key1', keys: { key1: randomBytes(32).toString('base64url') } };
const access = { appId: 'app', accountId: 'account', conversationId: 'booking', deviceId: 'phone', expiresAt: Date.now() + 60000 };
const record = { key: 'key', appId: 'app', conversationId: 'booking', accountId: 'account', deviceId: 'phone', retainUntil: Date.now() + 60000, hash: 'digest', bytes: 300, envelope: { ciphertext: 'ciphertext-fixture' } };
before(async () => {
  const alice = await DeviceIdentity.generate('alice', 'phone', 'https://application.example'), bob = await DeviceIdentity.generate('bob', 'phone', 'https://application.example');
  const a = { ...alice.enrollment, peerId: 'a'.repeat(32) }, b = { ...bob.enrollment, peerId: 'b'.repeat(32) }, now = Date.now();
  record.envelope = sealHistory(alice, { appId: 'app', conversationId: 'booking', sessionId: 's'.repeat(43), id: randomBytes(24).toString('base64url'), sender: a, recipient: b, target: b, copy: 'recipient', createdAt: now, liveExpiresAt: now + 60000, retainUntil: now + 3600000 }, 'Ciphertext driver fixture');
  record.hash = digest(record.envelope);
  alice.destroy(); bob.destroy();
});
function pg(responses) {
  const calls = [], replies = responses.slice(); let released = 0;
  const client = { query: async (sql, params) => { calls.push({ sql, params }); if (['BEGIN', 'COMMIT', 'ROLLBACK'].includes(sql) || sql.startsWith('SET LOCAL')) return { rows: [] }; const value = replies.shift(); if (value instanceof Error) throw value; return value ?? { rows: [] }; }, release: () => { released++; } };
  const pool = { connect: async () => client, query: client.query, end: async () => {} };
  return { adapter: new PostgresEncryptedStorage({ pool, cursors }), calls, get released() { return released; } };
}
test('PostgreSQL driver uses locked transactions, parameterized writes and commits before receipt', async () => {
  const h = pg([{ rows: [{ deleted: false, records: 0, bytes: '0' }] }, { rows: [] }, { rows: [] }]);
  assert.deepEqual(await h.adapter.save(access, [record]), { inserted: true });
  assert.equal(h.calls[0].sql, 'BEGIN'); assert.ok(h.calls.some(c => c.sql.includes('FOR UPDATE'))); assert.equal(h.calls.at(-1).sql, 'COMMIT'); assert.equal(h.released, 1);
  const insertion = h.calls.find(c => c.sql.startsWith('INSERT')); assert.equal(insertion.params.at(-1), JSON.stringify(record.envelope)); assert.equal(insertion.sql.includes(record.hash), false);
  assert.ok(POSTGRES_SCHEMA.includes('PRIMARY KEY') && POSTGRES_SCHEMA.includes('muvlk_history_scope') && POSTGRES_SCHEMA.includes('muvlk_retention_scope'));
});
test('PostgreSQL duplicate hashes deduplicate, conflicting bytes roll back and release connection', async () => {
  const duplicate = pg([{ rows: [{ deleted: false, records: 1, bytes: '300' }] }, { rows: [] }, { rows: [{ hash: record.hash }] }]);
  assert.deepEqual(await duplicate.adapter.save(access, [record]), { inserted: false }); assert.equal(duplicate.calls.some(c => c.sql.startsWith('INSERT')), false);
  const conflict = pg([{ rows: [{ deleted: false, records: 1, bytes: '300' }] }, { rows: [] }, { rows: [{ hash: 'different' }] }]);
  await assert.rejects(conflict.adapter.save(access, [record]), { code: 'storage_conflict' }); assert.equal(conflict.calls.at(-1).sql, 'ROLLBACK'); assert.equal(conflict.released, 1);
});
test('PostgreSQL scoped pages use indexed insertion order, bounds and durable cursors', async () => {
  const h = pg([{ rows: [{ deleted: false }] }, { rows: [{ sequence: '12', envelope: record.envelope, hash: record.hash }] }]);
  const page = await h.adapter.list(access, { direction: 'newer', limit: 10 }); assert.equal(page.envelopes.length, 1);
  const query = h.calls.find(c => c.sql.startsWith('SELECT sequence'));
  assert.deepEqual(query.params.slice(0, 4), ['app', 'booking', 'account', 'phone']); assert.equal(query.params.at(-1), 11);
  assert.ok(query.sql.includes('ORDER BY sequence ASC') && query.sql.includes('retain_until >'));
  assert.equal(h.adapter.cursors.decode(page.cursor, access, 'newer'), 12);
});
test('PostgreSQL deleted conversations and capacity failures never commit new writes', async () => {
  const deleted = pg([{ rows: [{ deleted: true }] }]); await assert.rejects(deleted.adapter.list(access, { direction: 'older', limit: 1 }), { code: 'storage_conversation_deleted' });
  const full = pg([{ rows: [{ deleted: false, records: 10000, bytes: '0' }] }, { rows: [] }, { rows: [] }]); await assert.rejects(full.adapter.save(access, [record]), { code: 'storage_capacity' });
  assert.equal(full.calls.at(-1).sql, 'ROLLBACK'); assert.equal(full.calls.some(c => c.sql.startsWith('INSERT')), false);
});

function mongo({ existing, rows = [], error, deleted = false, deletedBefore = 0 } = {}) {
  const calls = []; let ended = false, aborted = false, committed = false;
  const session = { startTransaction: opts => calls.push(['startTransaction', opts]), commitTransaction: async () => { committed = true; }, abortTransaction: async () => { aborted = true; }, endSession: async () => { ended = true; } };
  const conversations = { createIndex: async (...args) => calls.push(['conversationIndex', ...args]), findOne: async (filter, options) => { calls.push(['conversationRead', filter, options]); return { deleted, records: existing ? 1 : 0, bytes: existing ? 300 : 0, sequence: 4 }; }, updateOne: async (...args) => { calls.push(['conversationWrite', ...args]); if (error) throw error; } };
  const messages = { createIndex: async (...args) => calls.push(['messageIndex', ...args]), findOne: async () => existing,
    find: (filter, options) => { calls.push(['messageRead', filter, options]); const cursor = { project: () => cursor, sort: value => { calls.push(['sort', value]); return cursor; }, limit: value => { calls.push(['limit', value]); return cursor; }, toArray: async () => filter.retainUntil?.$lte ? [] : rows }; return cursor; },
    deleteMany: async (...args) => calls.push(['delete', ...args]), insertOne: async (...args) => calls.push(['insert', ...args]) };
  const streams = { findOne: async () => ({ deletedBefore }), updateOne: async (...args) => calls.push(['streamDelete', ...args]) };
  const adapter = new MongoEncryptedStorage({ client: { startSession: () => session, close: async () => {} }, db: { collection: name => name === 'muvlk_conversations' ? conversations : name === 'muvlk_storage_streams' ? streams : messages }, cursors });
  return { adapter, calls, get state() { return { ended, aborted, committed }; } };
}
test('MongoDB driver creates scope indexes and uses snapshot majority transactions with bounded commit', async () => {
  const h = mongo(); await h.adapter.initialize(); assert.ok(h.calls.some(c => c[0] === 'conversationIndex' && c[2].unique));
  assert.deepEqual(await h.adapter.save(access, [record]), { inserted: true });
  const options = h.calls.find(c => c[0] === 'startTransaction')[1]; assert.equal(options.readConcern.level, 'snapshot'); assert.equal(options.writeConcern.w, 'majority'); assert.equal(options.maxCommitTimeMS, 10000);
  assert.deepEqual(h.state, { ended: true, aborted: false, committed: true });
  const insert = h.calls.find(c => c[0] === 'insert'); assert.equal(insert[1]._id, record.key); assert.equal(insert[1].sequence, 5);
  assert.ok(h.calls.some(c => c[0] === 'conversationWrite'));
});
test('MongoDB duplicate hashes do not insert and conflicting hashes abort atomic batch', async () => {
  const duplicate = mongo({ existing: { hash: record.hash } }); assert.deepEqual(await duplicate.adapter.save(access, [record]), { inserted: false }); assert.equal(duplicate.calls.some(c => c[0] === 'insert'), false);
  const conflict = mongo({ existing: { hash: 'conflicting' } }); await assert.rejects(conflict.adapter.save(access, [record]), { code: 'storage_conflict' }); assert.deepEqual(conflict.state, { ended: true, aborted: true, committed: false });
});
test('MongoDB scope filtering and insertion cursor exclude foreign account/device and expired data', async () => {
  const h = mongo({ rows: [{ sequence: 9, envelope: record.envelope, hash: record.hash }] }); const page = await h.adapter.list(access, { direction: 'newer', limit: 10 });
  const query = h.calls.find(c => c[0] === 'messageRead')[1]; assert.equal(query.accountId, access.accountId); assert.equal(query.deviceId, access.deviceId); assert.equal(query.conversationId, access.conversationId); assert.ok(query.retainUntil.$gt); assert.equal(query.sequence.$gt, 0);
  assert.equal(h.adapter.cursors.decode(page.cursor, access, 'newer'), 9); assert.deepEqual(h.calls.find(c => c[0] === 'limit'), ['limit', 11]);
});
test('MongoDB transaction write failures abort and do not return a successful storage receipt', async () => {
  const h = mongo({ error: new Error('Injected write conflict') }); await assert.rejects(h.adapter.save(access, [record]), /Injected/); assert.deepEqual(h.state, { ended: true, aborted: true, committed: false });
});
test('database adapters reject retry resurrection after device history deletion', async () => {
  const sql = pg([{ rows: [{ deleted: false, records: 0, bytes: '0' }] }, { rows: [] }, { rows: [] }, { rows: [{ deleted_before: Date.now() + 5000 }] }]);
  await assert.rejects(sql.adapter.save(access, [record]), { code: 'storage_deleted' });
  assert.equal(sql.calls.at(-1).sql, 'ROLLBACK');
  const document = mongo({ deletedBefore: Date.now() + 5000 });
  await assert.rejects(document.adapter.save(access, [record]), { code: 'storage_deleted' });
  assert.equal(document.state.committed, false);
});
test('expired authorization and corrupted database payloads never produce success', async () => {
  const expired = { ...access, expiresAt: 1 };
  const sql = pg([{ rows: [{ deleted: false, records: 0, bytes: '0' }] }]);
  await assert.rejects(sql.adapter.save(expired, [record]), { code: 'storage_authorization' });
  assert.equal(sql.calls.at(-1).sql, 'ROLLBACK');
  const document = mongo(); await assert.rejects(document.adapter.save(expired, [record]), { code: 'storage_authorization' });
  assert.equal(document.state.committed, false);
  const corrupt = mongo({ rows: [{ sequence: 9, envelope: record.envelope, hash: 'corrupt' }] });
  await assert.rejects(corrupt.adapter.list(access, { direction: 'newer', limit: 10 }), { code: 'storage_record_corrupt' });
});
test('PostgreSQL rollback failure discards the unsafe pooled connection', async () => {
  let discarded;
  const connection = { query: async sql => {
    if (sql === 'BEGIN' || sql.startsWith('SET LOCAL')) return { rows: [] };
    throw new Error('Connection failure');
  }, release: value => { discarded = value; } };
  const adapter = new PostgresEncryptedStorage({ pool: { connect: async () => connection }, cursors });
  await assert.rejects(adapter.save(access, [record]), /Connection failure/);
  assert.equal(discarded, true);
});
test('MongoDB transaction startup failure still releases the session', async () => {
  let ended = false;
  const adapter = new MongoEncryptedStorage({ client: { startSession: () => ({ startTransaction() { throw new Error('Unavailable'); }, abortTransaction: async () => {}, endSession: async () => { ended = true; } }) }, db: { collection: () => ({}) }, cursors });
  await assert.rejects(adapter.save(access, [record]), /Unavailable/); assert.equal(ended, true);
});
