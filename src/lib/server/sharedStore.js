import { AsyncLocalStorage } from 'node:async_hooks';
import * as files from './store.js';
import { readPostgresStore, mutatePostgresStore, postgresTransaction, StateUnavailable } from './postgresState.js';

export function stateBackend() {
  const backend = process.env.MUVLK_STATE_BACKEND || 'file';
  if (!['file', 'postgres'].includes(backend) || ((process.env.VERCEL || process.env.RENDER) && backend !== 'postgres')) throw new StateUnavailable();
  return backend;
}
export async function readStore(name, fallback = {}) {
  try { return stateBackend() === 'postgres' ? await readPostgresStore(name) : files.readStore(name, fallback); }
  catch { throw new StateUnavailable(); }
}
export async function updateStore(name, fallback, mutator) {
  if (stateBackend() === 'postgres') return mutatePostgresStore(name, mutator);
  return withStoreTransaction([name], () => files.updateStore(name, fallback, mutator));
}

// File compatibility remains single-process only; serialize multi-store operations.
const fileContext = new AsyncLocalStorage();
let tail = Promise.resolve();
export async function withStoreTransaction(names, callback) {
  if (stateBackend() === 'postgres') return postgresTransaction(names, callback);
  if (fileContext.getStore()) return callback();
  const prior = tail; let release;
  tail = new Promise(resolve => { release = resolve; });
  await prior;
  try { return await fileContext.run(true, callback); } finally { release(); }
}
