import { authorization, backendFailure, checkSignal, configuration, conversationKey, pageResult, queryOptions, recordsForSave, requireValue, streamKey, validateScope } from './common.mjs';

// Inject an official MongoClient and Db. Transactions require a replica set or sharded cluster.
export class MongoDBHistoryBackend {
  #client; #db; #config;
  constructor(options) {
    requireValue(options.client && typeof options.client.startSession === 'function' && options.db && typeof options.db.collection === 'function', 'history_mongodb_client');
    this.#client = options.client; this.#db = options.db; this.#config = configuration(options);
  }
  async initialize() {
    await this.#db.collection('muvlk_history_records').createIndex({ appId: 1, conversationId: 1, accountId: 1, deviceId: 1, sequence: 1 }, { name: 'recipient_page', unique: true });
    await this.#db.collection('muvlk_history_records').createIndex({ appId: 1, conversationId: 1, expiresAt: 1 }, { name: 'retention' });
    await this.#db.collection('muvlk_history_conversations').createIndex({ appId: 1, conversationId: 1 }, { name: 'conversation', unique: true });
    await this.#db.collection('muvlk_history_streams').createIndex({ appId: 1, conversationId: 1, accountId: 1, deviceId: 1 }, { name: 'stream', unique: true });
  }
  async #transaction(context, operation, scope, signal, work) {
    const checked = validateScope(scope);
    for (let attempt = 0; attempt < 3; attempt++) {
      checkSignal(signal); const session = this.#client.startSession();
      try {
        session.startTransaction({ readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' }, maxCommitTimeMS: this.#config.timeoutMs });
        const options = { session, maxTimeMS: this.#config.timeoutMs };
        const access = await authorization(this.#config, context, operation, checked, { driver: 'mongodb', db: this.#db, session }, signal);
        const result = await work(options, checked, access);
        requireValue(access.expiresAt > Date.now(), 'history_authorization', 403); checkSignal(signal);
        // Retry only the same commit for an unknown outcome. Never replay the body here.
        for (let commit = 0; ; commit++) {
          try { await session.commitTransaction(); break; }
          catch (error) { if (commit >= 2 || !error.hasErrorLabel?.('UnknownTransactionCommitResult')) throw error; }
        }
        return result;
      } catch (error) {
        try { if (session.inTransaction()) await session.abortTransaction(); } catch { /* The driver discards aborted state. */ }
        if (attempt >= 2 || !error.hasErrorLabel?.('TransientTransactionError') || error.hasErrorLabel?.('UnknownTransactionCommitResult')) throw backendFailure(error);
      } finally { await session.endSession(); }
    }
  }
  async #lock(options, scope) {
    const collection = this.#db.collection('muvlk_history_conversations'), _id = conversationKey(scope);
    // A write conflict serializes commits within one conversation; bounded retry restarts the snapshot.
    await collection.updateOne({ _id }, { $setOnInsert: { appId: scope.appId, conversationId: scope.conversationId, next: 0, count: 0, bytes: 0 }, $inc: { fence: 1 } }, { ...options, upsert: true });
    const state = await collection.findOne({ _id }, options); requireValue(state, 'history_corrupt', 500); return state;
  }
  async #prune(options, scope, state) {
    const records = this.#db.collection('muvlk_history_records');
    const rows = await records.find({ appId: scope.appId, conversationId: scope.conversationId, expiresAt: { $lte: new Date() } }, { ...options, projection: { _id: 1, bytes: 1 } }).sort({ expiresAt: 1 }).limit(1000).toArray();
    if (rows.length) await records.deleteMany({ _id: { $in: rows.map(r => r._id) } }, options);
    state.count -= rows.length; state.bytes -= rows.reduce((sum, row) => sum + row.bytes, 0); return rows.length;
  }
  async #state(options, state) {
    requireValue(Number.isSafeInteger(state.next) && state.next < Number.MAX_SAFE_INTEGER && state.count >= 0 && state.bytes >= 0, 'history_corrupt', 500);
    await this.#db.collection('muvlk_history_conversations').updateOne({ _id: state._id }, { $set: { next: state.next, count: state.count, bytes: state.bytes } }, options);
  }
  async save(context, scope, envelopes, { signal } = {}) {
    return this.#transaction(context, 'write', scope, signal, async (options, checked, access) => {
      const records = recordsForSave(checked, envelopes, access), state = await this.#lock(options, checked); let inserted = false;
      await this.#prune(options, checked, state);
      const collection = this.#db.collection('muvlk_history_records');
      for (const row of records) {
        const previous = await collection.findOne({ _id: row.key }, options);
        if (previous) { requireValue(previous.digest === row.digest, 'history_conflict', 409); continue; }
        const stream = await this.#db.collection('muvlk_history_streams').findOne({ _id: streamKey(checked, row.accountId, row.deviceId) }, options);
        requireValue(row.envelope.createdAt > (stream?.deletedBefore ?? 0), 'history_deleted', 409);
        requireValue(state.count + 1 <= this.#config.maxRecords && state.bytes + row.bytes <= this.#config.maxBytes, 'history_capacity', 429);
        state.next++; state.count++; state.bytes += row.bytes;
        requireValue(Number.isSafeInteger(state.next) && state.next < Number.MAX_SAFE_INTEGER, 'history_capacity', 429);
        await collection.insertOne({ _id: row.key, appId: checked.appId, conversationId: checked.conversationId, accountId: row.accountId, deviceId: row.deviceId, sequence: state.next, expiresAt: new Date(row.expiresAt), bytes: row.bytes, digest: row.digest, envelope: row.envelope }, options);
        inserted = true;
      }
      await this.#state(options, state); return { inserted };
    });
  }
  async list(context, scope, query = {}, { signal } = {}) {
    return this.#transaction(context, 'read', scope, signal, async (options, checked) => {
      const q = queryOptions(query, checked, this.#config.cursors), ascending = q.direction === 'newer';
      const rows = await this.#db.collection('muvlk_history_records').find({ appId: checked.appId, conversationId: checked.conversationId, accountId: checked.accountId, deviceId: checked.deviceId, expiresAt: { $gt: new Date() }, sequence: { [ascending ? '$gt' : '$lt']: q.edge } }, options).sort({ sequence: ascending ? 1 : -1 }).limit(q.limit + 1).toArray();
      return pageResult(rows, q, checked, this.#config.cursors);
    });
  }
  async delete(context, scope, { signal } = {}) {
    return this.#transaction(context, 'delete', scope, signal, async (options, checked) => {
      const state = await this.#lock(options, checked), filter = { appId: checked.appId, conversationId: checked.conversationId, accountId: checked.accountId, deviceId: checked.deviceId };
      await this.#db.collection('muvlk_history_streams').updateOne({ _id: streamKey(checked) }, { $setOnInsert: filter, $max: { deletedBefore: Date.now() + 5000 } }, { ...options, upsert: true });
      const records = this.#db.collection('muvlk_history_records');
      const summary = await records.aggregate([{ $match: filter }, { $group: { _id: null, count: { $sum: 1 }, bytes: { $sum: '$bytes' } } }], options).toArray();
      await records.deleteMany(filter, options);
      state.count -= summary[0]?.count ?? 0; state.bytes -= summary[0]?.bytes ?? 0;
      await this.#state(options, state); return { deleted: summary[0]?.count ?? 0 };
    });
  }
  async prune(context, scope, { signal } = {}) {
    return this.#transaction(context, 'delete', scope, signal, async (options, checked) => {
      const state = await this.#lock(options, checked), deleted = await this.#prune(options, checked, state);
      await this.#state(options, state); return { deleted, morePossible: deleted === 1000 };
    });
  }
  // The integrating application owns and closes its shared MongoClient.
  async close() {}
}
