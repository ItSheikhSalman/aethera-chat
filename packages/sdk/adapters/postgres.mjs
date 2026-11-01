import { authorization, backendFailure, checkSignal, configuration, pageResult, queryOptions, recordsForSave, requireValue, validateScope } from './common.mjs';

// Inject a pg Pool configured with finite connectionTimeoutMillis/query_timeout.
export class PostgreSQLHistoryBackend {
  #pool; #config;
  constructor(options) {
    requireValue(options.pool && typeof options.pool.connect === 'function', 'history_postgres_pool');
    this.#pool = options.pool; this.#config = configuration(options);
  }
  async #transaction(context, operation, scope, signal, work) {
    const checked = validateScope(scope); checkSignal(signal);
    let db;
    try {
      db = await this.#pool.connect(); checkSignal(signal);
      const query = (text, values = []) => db.query({ text, values, query_timeout: this.#config.timeoutMs });
      await query('BEGIN');
      await query("SELECT set_config('statement_timeout', $1, true), set_config('lock_timeout', $2, true)", [String(this.#config.timeoutMs), String(Math.min(this.#config.timeoutMs, 2000))]);
      const access = await authorization(this.#config, context, operation, checked, { driver: 'postgres', client: db }, signal);
      const result = await work(query, checked, access);
      requireValue(access.expiresAt > Date.now(), 'history_authorization', 403); checkSignal(signal);
      await query('COMMIT'); return result;
    } catch (error) {
      if (db) { try { await db.query({ text: 'ROLLBACK', query_timeout: this.#config.timeoutMs }); } catch { db.release(true); db = undefined; } }
      throw backendFailure(error);
    } finally { db?.release(); }
  }
  async #lock(query, scope) {
    await query('INSERT INTO muvlk_history_conversations (app_id, conversation_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [scope.appId, scope.conversationId]);
    const { rows } = await query('SELECT next_seq, record_count, record_bytes FROM muvlk_history_conversations WHERE app_id=$1 AND conversation_id=$2 FOR UPDATE', [scope.appId, scope.conversationId]);
    requireValue(rows.length === 1, 'history_corrupt', 500);
    return { next: Number(rows[0].next_seq), count: Number(rows[0].record_count), bytes: Number(rows[0].record_bytes) };
  }
  async #prune(query, scope, state) {
    const { rows } = await query('DELETE FROM muvlk_history_records WHERE record_key IN (SELECT record_key FROM muvlk_history_records WHERE app_id=$1 AND conversation_id=$2 AND expires_at<=$3 ORDER BY expires_at LIMIT 1000) RETURNING byte_size', [scope.appId, scope.conversationId, Date.now()]);
    state.count -= rows.length; state.bytes -= rows.reduce((sum, row) => sum + Number(row.byte_size), 0); return rows.length;
  }
  async #state(query, scope, state) {
    requireValue(Number.isSafeInteger(state.next) && state.next < Number.MAX_SAFE_INTEGER && state.count >= 0 && state.bytes >= 0, 'history_corrupt', 500);
    await query('UPDATE muvlk_history_conversations SET next_seq=$3, record_count=$4, record_bytes=$5 WHERE app_id=$1 AND conversation_id=$2', [scope.appId, scope.conversationId, state.next, state.count, state.bytes]);
  }
  async save(context, scope, envelopes, { signal } = {}) {
    return this.#transaction(context, 'write', scope, signal, async (query, checked, access) => {
      const records = recordsForSave(checked, envelopes, access), state = await this.#lock(query, checked); let inserted = false;
      await this.#prune(query, checked, state);
      for (const row of records) {
        const { rows: previous } = await query('SELECT digest FROM muvlk_history_records WHERE record_key=$1', [row.key]);
        if (previous.length) { requireValue(previous[0].digest === row.digest, 'history_conflict', 409); continue; }
        const { rows: stream } = await query('SELECT deleted_before FROM muvlk_history_streams WHERE app_id=$1 AND conversation_id=$2 AND account_id=$3 AND device_id=$4', [checked.appId, checked.conversationId, row.accountId, row.deviceId]);
        requireValue(row.envelope.createdAt > Number(stream[0]?.deleted_before ?? 0), 'history_deleted', 409);
        requireValue(state.count + 1 <= this.#config.maxRecords && state.bytes + row.bytes <= this.#config.maxBytes, 'history_capacity', 429);
        state.next++; state.count++; state.bytes += row.bytes;
        requireValue(Number.isSafeInteger(state.next) && state.next < Number.MAX_SAFE_INTEGER, 'history_capacity', 429);
        await query('INSERT INTO muvlk_history_records (record_key,app_id,conversation_id,account_id,device_id,sequence,expires_at,byte_size,digest,envelope) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb)', [row.key, checked.appId, checked.conversationId, row.accountId, row.deviceId, state.next, row.expiresAt, row.bytes, row.digest, JSON.stringify(row.envelope)]);
        inserted = true;
      }
      await this.#state(query, checked, state); return { inserted };
    });
  }
  async list(context, scope, options = {}, { signal } = {}) {
    return this.#transaction(context, 'read', scope, signal, async (query, checked) => {
      const q = queryOptions(options, checked, this.#config.cursors), ascending = q.direction === 'newer';
      const { rows } = await query(`SELECT sequence, digest, envelope FROM muvlk_history_records WHERE app_id=$1 AND conversation_id=$2 AND account_id=$3 AND device_id=$4 AND expires_at>$5 AND sequence${ascending ? '>' : '<'}$6 ORDER BY sequence ${ascending ? 'ASC' : 'DESC'} LIMIT $7`, [checked.appId, checked.conversationId, checked.accountId, checked.deviceId, Date.now(), q.edge, q.limit + 1]);
      return pageResult(rows, q, checked, this.#config.cursors);
    });
  }
  async delete(context, scope, { signal } = {}) {
    return this.#transaction(context, 'delete', scope, signal, async (query, checked) => {
      const state = await this.#lock(query, checked);
      // Five seconds covers accepted sender clock skew and prevents retry resurrection.
      await query('INSERT INTO muvlk_history_streams (app_id,conversation_id,account_id,device_id,deleted_before) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (app_id,conversation_id,account_id,device_id) DO UPDATE SET deleted_before=GREATEST(muvlk_history_streams.deleted_before,EXCLUDED.deleted_before)', [checked.appId, checked.conversationId, checked.accountId, checked.deviceId, Date.now() + 5000]);
      const { rows } = await query('DELETE FROM muvlk_history_records WHERE app_id=$1 AND conversation_id=$2 AND account_id=$3 AND device_id=$4 RETURNING byte_size', [checked.appId, checked.conversationId, checked.accountId, checked.deviceId]);
      state.count -= rows.length; state.bytes -= rows.reduce((sum, row) => sum + Number(row.byte_size), 0);
      await this.#state(query, checked, state); return { deleted: rows.length };
    });
  }
  async prune(context, scope, { signal } = {}) {
    return this.#transaction(context, 'delete', scope, signal, async (query, checked) => {
      const state = await this.#lock(query, checked), deleted = await this.#prune(query, checked, state);
      await this.#state(query, checked, state); return { deleted, morePossible: deleted === 1000 };
    });
  }
  // The integrating application owns and closes its shared Pool.
  async close() {}
}
