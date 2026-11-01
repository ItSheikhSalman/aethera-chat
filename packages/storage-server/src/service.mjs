import { assert, checkedAccess, checkedQuery, checkSignal, exact, prepareRecords, StorageError } from './security.mjs';

function bounded(operation, signal) {
  return new Promise((resolve, reject) => {
    const abort = () => reject(new StorageError('storage_cancelled', 408));
    signal.addEventListener('abort', abort, { once: true });
    operation.then(value => { signal.removeEventListener('abort', abort); resolve(value); }, error => { signal.removeEventListener('abort', abort); reject(error); });
    if (signal.aborted) abort();
  });
}

// Authentication and membership callbacks execute on the developer backend.
export class EncryptedStorageService {
  #inflight = 0;
  #rates = new Map();
  constructor({ adapter, authenticate, authorize, allowedOrigin, audit = () => {} }) {
    assert(adapter && typeof authenticate === 'function' && typeof authorize === 'function' && typeof audit === 'function', 'storage_configuration');
    const url = new URL(allowedOrigin); assert(url.origin === allowedOrigin && (url.protocol === 'https:' || (url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))), 'storage_origin_configuration');
    this.adapter = adapter; this.authenticate = authenticate; this.authorize = authorize; this.allowedOrigin = allowedOrigin; this.audit = audit;
  }
  async handle(request, action) {
    let admitted = false;
    try {
      assert(this.#inflight < 64, 'storage_capacity', 429); this.#inflight++; admitted = true;
      request = new Request(request, { signal: AbortSignal.any([request.signal, AbortSignal.timeout(10000)]) });
      assert(['save', 'list', 'delete'].includes(action), 'storage_not_found', 404);
      assert(request.method === 'POST', 'storage_method', 405);
      assert(request.headers.get('origin') === this.allowedOrigin && request.headers.get('sec-fetch-site') !== 'cross-site', 'storage_origin', 403);
      assert(request.headers.get('content-type')?.split(';')[0] === 'application/json', 'storage_media_type', 415);
      assert(!new URL(request.url).search, 'storage_request');
      checkSignal(request.signal);
      const principal = await bounded(Promise.resolve(this.authenticate(request)), request.signal); assert(principal, 'storage_authentication', 401);
      const reader = request.body?.getReader(); assert(reader, 'storage_request');
      const chunks = []; let length = 0;
      try { for (;;) { const part = await bounded(reader.read(), request.signal); if (part.done) break; length += part.value.length; assert(length <= 147456, 'storage_payload_size', 413); chunks.push(part.value); } }
      finally { await reader.cancel().catch(() => {}); }
      let body; try { body = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks))); } catch { throw new StorageError('storage_json'); }
      assert(exact(body, action === 'save' ? ['scope', 'envelopes'] : action === 'list' ? ['scope', 'query'] : ['scope']));
      const permission = action === 'save' ? 'write' : action === 'list' ? 'read' : 'delete';
      const access = checkedAccess(await bounded(Promise.resolve(this.authorize(principal, body.scope?.conversationId, permission, request)), request.signal), body.scope, permission);
      const now = Date.now();
      for (const [key, rate] of this.#rates) if (now - rate.start >= 60000) this.#rates.delete(key);
      const key = JSON.stringify([access.appId, access.accountId, access.deviceId]);
      let rate = this.#rates.get(key);
      if (!rate) { assert(this.#rates.size < 4096, 'storage_capacity', 429); rate = { start: now, count: 0 }; this.#rates.set(key, rate); }
      assert(++rate.count <= 240, 'storage_rate_limit', 429);
      checkSignal(request.signal);
      const operation = action === 'save' ? this.adapter.save(access, prepareRecords(body.envelopes, access), request.signal)
        : action === 'list' ? this.adapter.list(access, checkedQuery(body.query), request.signal)
        : this.adapter.delete(access, request.signal);
      const value = await bounded(Promise.resolve(operation), request.signal);
      checkSignal(request.signal); assert(access.expiresAt > Date.now(), 'storage_authorization', 403);
      this.#audit({ action, appId: access.appId, conversationId: access.conversationId, deviceId: access.deviceId, count: action === 'save' ? body.envelopes.length : action === 'list' ? value.envelopes.length : 0, status: 200 });
      return Response.json(value ?? { deleted: true }, { headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
    } catch (error) {
      const known = error instanceof StorageError;
      const code = known ? error.code : 'storage_unavailable', status = known ? error.status : 503;
      this.#audit({ action, code, status });
      return Response.json({ error: code }, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
    } finally { if (admitted) this.#inflight--; }
  }
  #audit(event) { try { this.audit(Object.freeze(event)); } catch {} }
}
