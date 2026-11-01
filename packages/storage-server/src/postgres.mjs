import { assert, checkSignal, CursorCodec, digest } from './security.mjs';

export const POSTGRES_SCHEMA = `
CREATE TABLE IF NOT EXISTS muvlk_conversations (
  app_id text NOT NULL, conversation_id text NOT NULL, deleted boolean NOT NULL DEFAULT false,
  records integer NOT NULL DEFAULT 0 CHECK(records >= 0), bytes bigint NOT NULL DEFAULT 0 CHECK(bytes >= 0),
  PRIMARY KEY(app_id, conversation_id)
);
CREATE TABLE IF NOT EXISTS muvlk_ciphertext (
  id text PRIMARY KEY, app_id text NOT NULL, conversation_id text NOT NULL,
  account_id text NOT NULL, device_id text NOT NULL, sequence bigserial NOT NULL UNIQUE,
  retain_until bigint NOT NULL, bytes integer NOT NULL, hash text NOT NULL, envelope jsonb NOT NULL,
  FOREIGN KEY(app_id, conversation_id) REFERENCES muvlk_conversations(app_id, conversation_id)
);
CREATE INDEX IF NOT EXISTS muvlk_history_scope ON muvlk_ciphertext(app_id,conversation_id,account_id,device_id,sequence);
CREATE INDEX IF NOT EXISTS muvlk_retention_scope ON muvlk_ciphertext(app_id,conversation_id,retain_until);
CREATE TABLE IF NOT EXISTS muvlk_storage_streams (
  app_id text NOT NULL, conversation_id text NOT NULL, stream_id text NOT NULL,
  deleted_before bigint NOT NULL, PRIMARY KEY(app_id,conversation_id,stream_id),
  FOREIGN KEY(app_id,conversation_id) REFERENCES muvlk_conversations(app_id,conversation_id)
);
`;

export class PostgresEncryptedStorage {
  constructor({ pool, cursors, maxRecords = 10000, maxBytes = 33554432 }) {
    assert(pool?.connect && Number.isSafeInteger(maxRecords) && maxRecords > 0 && Number.isSafeInteger(maxBytes) && maxBytes > 0, 'storage_configuration');
    this.pool = pool; this.cursors = new CursorCodec(cursors); this.maxRecords = maxRecords; this.maxBytes = maxBytes;
  }
  async initialize() { await this.pool.query(POSTGRES_SCHEMA); }
  async createConversation(appId, conversationId) {
    assert(/^[A-Za-z0-9_-]{1,64}$/.test(appId) && /^[A-Za-z0-9_-]{1,64}$/.test(conversationId));
    await this.pool.query('INSERT INTO muvlk_conversations(app_id,conversation_id) VALUES($1,$2) ON CONFLICT DO NOTHING', [appId, conversationId]);
  }
  async #transaction(signal, work, access) {
    checkSignal(signal); const client = await this.pool.connect();
    let discard = false;
    try {
      checkSignal(signal); await client.query('BEGIN'); await client.query("SET LOCAL statement_timeout = '10000ms'");
      const value = await work(client); checkSignal(signal);
      if (access) assert(access.expiresAt > Date.now(), 'storage_authorization', 403);
      await client.query('COMMIT'); return value;
    } catch (error) { await client.query('ROLLBACK').catch(() => { discard = true; }); throw error; } finally { client.release(discard); }
  }
  async #conversation(client, access, lock = false) {
    const result = await client.query('SELECT deleted, records, bytes FROM muvlk_conversations WHERE app_id=$1 AND conversation_id=$2' + (lock ? ' FOR UPDATE' : ''), [access.appId, access.conversationId]);
    const row = result.rows[0]; assert(row && !row.deleted, 'storage_conversation_deleted', 404); return row;
  }
  async save(access, records, signal) {
    return this.#transaction(signal, async client => {
      const scope = await this.#conversation(client, access, true), values = [access.appId, access.conversationId];
      const expired = await client.query('DELETE FROM muvlk_ciphertext WHERE app_id=$1 AND conversation_id=$2 AND retain_until <= $3 RETURNING bytes', [...values, Date.now()]);
      let count = Number(scope.records) - expired.rows.length, bytes = Number(scope.bytes) - expired.rows.reduce((n, r) => n + r.bytes, 0), inserted = false;
      for (const record of records) {
        checkSignal(signal); const existing = await client.query('SELECT hash FROM muvlk_ciphertext WHERE id=$1', [record.key]);
        if (existing.rows.length) { assert(existing.rows[0].hash === record.hash, 'storage_conflict', 409); continue; }
        const tombstone = await client.query('SELECT deleted_before FROM muvlk_storage_streams WHERE app_id=$1 AND conversation_id=$2 AND stream_id=$3', [...values, digest([record.accountId, record.deviceId])]);
        assert(record.envelope.createdAt > Number(tombstone.rows[0]?.deleted_before ?? 0), 'storage_deleted', 409);
        assert(count + 1 <= this.maxRecords && bytes + record.bytes <= this.maxBytes, 'storage_capacity', 429);
        await client.query('INSERT INTO muvlk_ciphertext(id,app_id,conversation_id,account_id,device_id,retain_until,bytes,hash,envelope) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)', [record.key, ...values, record.accountId, record.deviceId, record.retainUntil, record.bytes, record.hash, JSON.stringify(record.envelope)]);
        count++; bytes += record.bytes; inserted = true;
      }
      await client.query('UPDATE muvlk_conversations SET records=$3,bytes=$4 WHERE app_id=$1 AND conversation_id=$2', [...values, count, bytes]);
      return { inserted };
    }, access);
  }
  async list(access, query, signal) {
    const edge = this.cursors.decode(query.cursor, access, query.direction), comparison = query.direction === 'older' ? '<' : '>', order = query.direction === 'older' ? 'DESC' : 'ASC';
    return this.#transaction(signal, async client => {
      await this.#conversation(client, access);
      const { rows } = await client.query(`SELECT sequence,envelope,hash FROM muvlk_ciphertext WHERE app_id=$1 AND conversation_id=$2 AND account_id=$3 AND device_id=$4 AND retain_until > $5 AND sequence ${comparison} $6 ORDER BY sequence ${order} LIMIT $7`, [access.appId, access.conversationId, access.accountId, access.deviceId, Date.now(), edge, query.limit + 1]);
      assert(rows.every(r => Number.isSafeInteger(Number(r.sequence))), 'storage_sequence');
      return this.cursors.page(access, query, rows);
    }, access);
  }
  async delete(access, signal) {
    return this.#transaction(signal, async client => {
      await this.#conversation(client, access, true);
      await client.query('INSERT INTO muvlk_storage_streams(app_id,conversation_id,stream_id,deleted_before) VALUES($1,$2,$3,$4) ON CONFLICT(app_id,conversation_id,stream_id) DO UPDATE SET deleted_before=GREATEST(muvlk_storage_streams.deleted_before,EXCLUDED.deleted_before)', [access.appId, access.conversationId, digest([access.accountId, access.deviceId]), Date.now() + 5000]);
      const { rows } = await client.query('DELETE FROM muvlk_ciphertext WHERE app_id=$1 AND conversation_id=$2 AND account_id=$3 AND device_id=$4 RETURNING bytes', [access.appId, access.conversationId, access.accountId, access.deviceId]);
      await client.query('UPDATE muvlk_conversations SET records=records-$3,bytes=bytes-$4 WHERE app_id=$1 AND conversation_id=$2', [access.appId, access.conversationId, rows.length, rows.reduce((n, r) => n + r.bytes, 0)]);
      return { deleted: true };
    }, access);
  }
  async deleteConversation(appId, conversationId, signal) {
    return this.#transaction(signal, async client => {
      await client.query('UPDATE muvlk_conversations SET deleted=true, records=0,bytes=0 WHERE app_id=$1 AND conversation_id=$2', [appId, conversationId]);
      await client.query('DELETE FROM muvlk_ciphertext WHERE app_id=$1 AND conversation_id=$2', [appId, conversationId]);
    });
  }
  async close() { await this.pool.end(); }
}
