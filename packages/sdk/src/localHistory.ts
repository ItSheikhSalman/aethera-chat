import { request, transact } from './indexedDb.js';
import { check, encode, decode } from './validation.js';
import type { StorageScopeV1 } from './types.js';
import type { HistoryEnvelopeV1, HistoryQuery, PersistenceStatus } from './storageTypes.js';
import { validateHistory } from './historyEnvelope.js';
export const storageScopeKey = (s: StorageScopeV1): string => JSON.stringify([s.appId, s.accountId, s.conversationId, s.deviceId]);
export interface LocalRecord {
  key: string; scope: string; owner: StorageScopeV1; id: string; createdAt: number; retainUntil: number;
  envelope: HistoryEnvelopeV1; uploads: HistoryEnvelopeV1[]; status: PersistenceStatus; bytes: number; reason?: string;
  outbox: 0 | 1;
}
interface Checkpoint { scope: string; bytes: number; count: number; cursor?: string }
export function queryChecked(query: HistoryQuery): { limit: number; direction: 'older' | 'newer'; cursor?: string } {
  const limit = query.limit ?? 50, direction = query.direction ?? 'older';
  check(Number.isSafeInteger(limit) && limit >= 1 && limit <= 50 && ['older', 'newer'].includes(direction));
  check(query.cursor === undefined || (typeof query.cursor === 'string' && query.cursor.length <= 2048), 'history_cursor');
  return { limit, direction, ...(query.cursor ? { cursor: query.cursor } : {}) };
}
export class LocalHistoryStore {
  readonly key: string;
  constructor(readonly owner: StorageScopeV1, private expired: (id: string) => void = () => {}) { this.key = storageScopeKey(owner); }
  async put(envelope: HistoryEnvelopeV1, uploads: HistoryEnvelopeV1[], status: PersistenceStatus, equal: (left: HistoryEnvelopeV1, right: HistoryEnvelopeV1) => boolean): Promise<boolean> {
    validateHistory(envelope); uploads.forEach(validateHistory);
    check(envelope.appId === this.owner.appId && envelope.conversationId === this.owner.conversationId && envelope.recipient.deviceId === this.owner.deviceId, 'history_scope');
    await this.prune();
    const key = JSON.stringify([this.key, envelope.id]), bytes = new TextEncoder().encode(JSON.stringify([envelope, uploads])).length;
    return transact(['messages', 'sync'], 'readwrite', async tx => {
      const messages = tx.objectStore('messages'), previous = await request(messages.get(key)) as LocalRecord | undefined;
      if (previous) {
        check(equal(previous.envelope, envelope), 'storage_conflict');
        if (status === 'synced' && !previous.uploads.length) { previous.status = 'synced'; await request(messages.put(previous)); }
        return false;
      }
      const checkpoint = (await request(tx.objectStore('sync').get(this.key)) || { scope: this.key, bytes: 0, count: 0 }) as Checkpoint;
      check(checkpoint.count < 10000 && checkpoint.bytes + bytes <= 16777216, 'storage_capacity');
      if (uploads.length) {
        const records = await this.scanTx(tx, 129, 'next', r => r.uploads.length > 0);
        check(records.length < 128 && records.reduce((n, r) => n + r.bytes, bytes) <= 2097152, 'outbox_capacity');
      }
      await request(messages.add({ key, scope: this.key, owner: this.owner, id: envelope.id, createdAt: envelope.createdAt, retainUntil: envelope.retainUntil, envelope, uploads, status, bytes, outbox: uploads.length ? 1 : 0 } satisfies LocalRecord));
      checkpoint.bytes += bytes; checkpoint.count++; await request(tx.objectStore('sync').put(checkpoint)); return true;
    });
  }
  private scanTx(tx: IDBTransaction, limit: number, direction: IDBCursorDirection, filter: (row: LocalRecord) => boolean): Promise<LocalRecord[]> {
    const cursor = tx.objectStore('messages').index('outbox').openCursor(IDBKeyRange.only([this.key, 1]), direction), rows: LocalRecord[] = [];
    return new Promise((resolve, reject) => { cursor.onerror = () => reject(cursor.error); cursor.onsuccess = () => {
      const c = cursor.result; if (!c || rows.length >= limit) { resolve(rows); return; }
      if (filter(c.value)) rows.push(c.value); c.continue();
    }; });
  }
  async list(query: HistoryQuery): Promise<{ records: LocalRecord[]; cursor?: string }> {
    await this.prune(); const q = queryChecked(query);
    let edge: [number, string] | undefined;
    if (q.cursor) { const value = JSON.parse(new TextDecoder().decode(decode(q.cursor))); check(value.scope === this.key && value.direction === q.direction && Number.isSafeInteger(value.time) && typeof value.id === 'string', 'history_cursor'); edge = [value.time, value.id]; }
    const lower: IDBValidKey = edge && q.direction === 'newer' ? [this.key, ...edge] : [this.key, 0, ''];
    const upper: IDBValidKey = edge && q.direction === 'older' ? [this.key, ...edge] : [this.key, Number.MAX_SAFE_INTEGER, '\uffff'];
    const records = await transact(['messages'], 'readonly', tx => {
      const cursor = tx.objectStore('messages').index('history').openCursor(IDBKeyRange.bound(lower, upper, Boolean(edge && q.direction === 'newer'), Boolean(edge && q.direction === 'older')), q.direction === 'older' ? 'prev' : 'next');
      const rows: LocalRecord[] = [];
      return new Promise<LocalRecord[]>((resolve, reject) => { cursor.onerror = () => reject(cursor.error); cursor.onsuccess = () => {
        const c = cursor.result; if (!c || rows.length > q.limit) { resolve(rows); return; } rows.push(c.value); c.continue();
      }; });
    });
    const more = records.length > q.limit; records.splice(q.limit); const last = records.at(-1);
    return { records, ...(more && last ? { cursor: encode(new TextEncoder().encode(JSON.stringify({ scope: this.key, direction: q.direction, time: last.createdAt, id: last.id }))) } : {}) };
  }
  async pending(): Promise<LocalRecord[]> { await this.prune(); return transact(['messages'], 'readonly', tx => this.scanTx(tx, 25, 'next', row => row.uploads.length > 0)); }
  async pendingCount(): Promise<number> { await this.prune(); return transact(['messages'], 'readonly', tx => request(tx.objectStore('messages').index('outbox').count(IDBKeyRange.only([this.key, 1])))); }
  async state(record: LocalRecord, status: PersistenceStatus, reason?: string): Promise<void> {
    await transact(['messages', 'sync'], 'readwrite', async tx => {
      const store = tx.objectStore('messages'), current = await request(store.get(record.key)) as LocalRecord | undefined;
      if (!current) return;
      const checkpoint = await request(tx.objectStore('sync').get(this.key)) as Checkpoint;
      if (status === 'synced') { current.uploads = []; current.outbox = 0; const size = new TextEncoder().encode(JSON.stringify([current.envelope, []])).length; checkpoint.bytes -= current.bytes - size; current.bytes = size; }
      current.status = status; if (reason) current.reason = reason; else delete current.reason;
      await request(store.put(current)); await request(tx.objectStore('sync').put(checkpoint));
    });
  }
  async checkpoint(cursor?: string): Promise<string | undefined> {
    return transact(['sync'], cursor ? 'readwrite' : 'readonly', async tx => {
      const store = tx.objectStore('sync'), state = (await request(store.get(this.key)) || { scope: this.key, bytes: 0, count: 0 }) as Checkpoint;
      if (cursor) { state.cursor = cursor; await request(store.put(state)); } return state.cursor;
    });
  }
  async resetCheckpoint(): Promise<void> {
    await transact(['sync'], 'readwrite', async tx => {
      const store = tx.objectStore('sync'), state = await request(store.get(this.key)) as Checkpoint | undefined;
      if (state) { delete state.cursor; await request(store.put(state)); }
    });
  }
  async prune(): Promise<void> {
    const expiredOutbox: string[] = [];
    await transact(['messages', 'sync'], 'readwrite', async tx => {
      const checkpoint = await request(tx.objectStore('sync').get(this.key)) as Checkpoint | undefined;
      if (!checkpoint) return;
      const cursor = tx.objectStore('messages').index('retention').openCursor(IDBKeyRange.bound([this.key, 0, ''], [this.key, Date.now(), '\uffff']));
      await new Promise<void>((resolve, reject) => { cursor.onerror = () => reject(cursor.error); cursor.onsuccess = () => {
        const c = cursor.result; if (!c) { resolve(); return; } if (c.value.uploads.length) expiredOutbox.push(c.value.id); checkpoint.bytes -= c.value.bytes; checkpoint.count--; c.delete(); c.continue();
      }; });
      await request(tx.objectStore('sync').put(checkpoint));
    });
    expiredOutbox.forEach(id => this.expired(id));
  }
  async clear(discardPending = false): Promise<void> {
    await transact(['messages', 'sync'], 'readwrite', async tx => {
      check(discardPending || !await request(tx.objectStore('messages').index('outbox').count(IDBKeyRange.only([this.key, 1]))), 'unsynchronized_history');
      const cursor = tx.objectStore('messages').index('scope').openCursor(IDBKeyRange.only(this.key));
      await new Promise<void>((resolve, reject) => { cursor.onerror = () => reject(cursor.error); cursor.onsuccess = () => { const c = cursor.result; if (!c) { resolve(); return; } c.delete(); c.continue(); }; });
      await request(tx.objectStore('sync').delete(this.key));
    });
  }
}
