import { check, SdkError } from './validation.js';

export const DATABASE_NAME = 'muvlk-sdk-v1';
export function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => { req.onsuccess = () => resolve(req.result); req.onerror = () => reject(storageError(req.error)); });
}
export function storageError(error: unknown): SdkError {
  return new SdkError(error instanceof DOMException && error.name === 'QuotaExceededError' ? 'storage_quota' : 'storage_unavailable', 'Browser storage operation failed.');
}
export async function database(): Promise<IDBDatabase> {
  check(typeof indexedDB !== 'undefined', 'storage_unavailable');
  const open = indexedDB.open(DATABASE_NAME, 3);
  open.onupgradeneeded = () => {
    const db = open.result;
    if (!db.objectStoreNames.contains('vaults')) db.createObjectStore('vaults', { keyPath: 'key' });
    if (!db.objectStoreNames.contains('markers')) db.createObjectStore('markers', { keyPath: 'key' });
    const messages = db.objectStoreNames.contains('messages') ? open.transaction!.objectStore('messages') : db.createObjectStore('messages', { keyPath: 'key' });
    if (!messages.indexNames.contains('history')) messages.createIndex('history', ['scope', 'createdAt', 'id'], { unique: true });
    if (!messages.indexNames.contains('scope')) messages.createIndex('scope', 'scope');
    if (!messages.indexNames.contains('retention')) messages.createIndex('retention', ['scope', 'retainUntil', 'id']);
    if (!messages.indexNames.contains('outbox')) {
      messages.createIndex('outbox', ['scope', 'outbox']);
      const cursor = messages.openCursor(); cursor.onsuccess = () => {
        const row = cursor.result; if (!row) return; const value = row.value; value.outbox = value.uploads?.length ? 1 : 0; row.update(value); row.continue();
      };
    }
    if (!db.objectStoreNames.contains('sync')) db.createObjectStore('sync', { keyPath: 'scope' });
  };
  return new Promise((resolve, reject) => {
    let abandoned = false;
    const timer = setTimeout(() => { abandoned = true; reject(new SdkError('storage_blocked', 'Browser storage is blocked.')); }, 5000);
    open.onerror = () => { clearTimeout(timer); reject(storageError(open.error)); };
    open.onblocked = () => { abandoned = true; clearTimeout(timer); reject(new SdkError('storage_blocked', 'Close other SDK database connections.')); };
    open.onsuccess = () => { clearTimeout(timer); if (abandoned) { open.result.close(); return; } open.result.onversionchange = () => open.result.close(); resolve(open.result); };
  });
}
export async function transact<T>(stores: string[], mode: IDBTransactionMode, work: (tx: IDBTransaction) => Promise<T>): Promise<T> {
  const db = await database();
  try {
    const tx = db.transaction(stores, mode);
    const complete = new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve(); tx.onabort = () => reject(storageError(tx.error)); tx.onerror = () => {};
    });
    complete.catch(() => {});
    try { const value = await work(tx); await complete; return value; }
    catch (error) { try { tx.abort(); } catch {} throw error instanceof SdkError ? error : storageError(error); }
  } finally { db.close(); }
}
