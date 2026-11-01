import { assert, checkSignal, CursorCodec, digest } from './security.mjs';

export class MongoEncryptedStorage {
  constructor({ client, db, cursors, maxRecords = 10000, maxBytes = 33554432 }) {
    assert(client?.startSession && db?.collection && Number.isSafeInteger(maxRecords) && maxRecords > 0 && Number.isSafeInteger(maxBytes) && maxBytes > 0, 'storage_configuration');
    this.client = client; this.conversations = db.collection('muvlk_conversations'); this.messages = db.collection('muvlk_ciphertext');
    this.streams = db.collection('muvlk_storage_streams');
    this.cursors = new CursorCodec(cursors); this.maxRecords = maxRecords; this.maxBytes = maxBytes;
  }
  async initialize() {
    await this.conversations.createIndex({ appId: 1, conversationId: 1 }, { unique: true });
    await this.messages.createIndex({ appId: 1, conversationId: 1, accountId: 1, deviceId: 1, sequence: 1 });
    await this.messages.createIndex({ appId: 1, conversationId: 1, retainUntil: 1 });
  }
  async createConversation(appId, conversationId) {
    assert(/^[A-Za-z0-9_-]{1,64}$/.test(appId) && /^[A-Za-z0-9_-]{1,64}$/.test(conversationId));
    await this.conversations.updateOne({ appId, conversationId }, { $setOnInsert: { appId, conversationId, deleted: false, records: 0, bytes: 0, sequence: 0 } }, { upsert: true });
  }
  async #transaction(signal, work, access) {
    checkSignal(signal); const session = this.client.startSession();
    try {
      session.startTransaction({ readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' }, maxCommitTimeMS: 10000 });
      const value = await work(session); checkSignal(signal); if (access) assert(access.expiresAt > Date.now(), 'storage_authorization', 403); await session.commitTransaction(); return value;
    }
    catch (error) { await session.abortTransaction().catch(() => {}); throw error; } finally { await session.endSession(); }
  }
  #options(session, signal) { return { session, signal, maxTimeMS: 10000 }; }
  async #conversation(access, session, signal) {
    const row = await this.conversations.findOne({ appId: access.appId, conversationId: access.conversationId }, this.#options(session, signal));
    assert(row && !row.deleted, 'storage_conversation_deleted', 404); return row;
  }
  async save(access, records, signal) {
    return this.#transaction(signal, async session => {
      const row = await this.#conversation(access, session, signal), scope = { appId: access.appId, conversationId: access.conversationId }, options = this.#options(session, signal), now = Date.now();
      const expired = await this.messages.find({ ...scope, retainUntil: { $lte: now } }, options).project({ bytes: 1 }).toArray();
      await this.messages.deleteMany({ ...scope, retainUntil: { $lte: now } }, options);
      let count = row.records - expired.length, bytes = row.bytes - expired.reduce((n, r) => n + r.bytes, 0), sequence = row.sequence, inserted = false;
      for (const record of records) {
        checkSignal(signal); const existing = await this.messages.findOne({ _id: record.key }, options);
        if (existing) { assert(existing.hash === record.hash, 'storage_conflict', 409); continue; }
        const tombstone = await this.streams.findOne({ _id: digest([access.appId, access.conversationId, record.accountId, record.deviceId]) }, options);
        assert(record.envelope.createdAt > (tombstone?.deletedBefore ?? 0), 'storage_deleted', 409);
        assert(count + 1 <= this.maxRecords && bytes + record.bytes <= this.maxBytes && Number.isSafeInteger(sequence + 1), 'storage_capacity', 429);
        await this.messages.insertOne({ ...record, _id: record.key, sequence: ++sequence }, options); count++; bytes += record.bytes; inserted = true;
      }
      // Every writer touches the same conversation document. Concurrent snapshot
      // transactions conflict and fail; caller's bounded idempotent retry resumes.
      await this.conversations.updateOne({ ...scope, deleted: false }, { $set: { records: count, bytes, sequence } }, options);
      return { inserted };
    }, access);
  }
  async list(access, query, signal) {
    const edge = this.cursors.decode(query.cursor, access, query.direction);
    return this.#transaction(signal, async session => {
      await this.#conversation(access, session, signal);
      const rows = await this.messages.find({ appId: access.appId, conversationId: access.conversationId, accountId: access.accountId, deviceId: access.deviceId,
        retainUntil: { $gt: Date.now() }, sequence: { [query.direction === 'older' ? '$lt' : '$gt']: edge } }, this.#options(session, signal))
        .sort({ sequence: query.direction === 'older' ? -1 : 1 }).limit(query.limit + 1).project({ envelope: 1, sequence: 1, hash: 1 }).toArray();
      return this.cursors.page(access, query, rows);
    }, access);
  }
  async delete(access, signal) {
    return this.#transaction(signal, async session => {
      await this.#conversation(access, session, signal); const options = this.#options(session, signal);
      const scope = { appId: access.appId, conversationId: access.conversationId, accountId: access.accountId, deviceId: access.deviceId };
      await this.streams.updateOne({ _id: digest([access.appId, access.conversationId, access.accountId, access.deviceId]) }, { $max: { deletedBefore: Date.now() + 5000 } }, { ...options, upsert: true });
      const rows = await this.messages.find(scope, options).project({ bytes: 1 }).toArray(); await this.messages.deleteMany(scope, options);
      await this.conversations.updateOne({ appId: access.appId, conversationId: access.conversationId }, { $inc: { records: -rows.length, bytes: -rows.reduce((n, r) => n + r.bytes, 0) } }, options);
      return { deleted: true };
    }, access);
  }
  async deleteConversation(appId, conversationId, signal) {
    return this.#transaction(signal, async session => {
      const options = this.#options(session, signal), scope = { appId, conversationId };
      await this.conversations.updateOne(scope, { $set: { deleted: true, records: 0, bytes: 0 } }, options); await this.messages.deleteMany(scope, options);
    });
  }
  async close() { await this.client.close(); }
}
