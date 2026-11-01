import { check, SdkError } from './validation.js';
import { validateHistory } from './historyEnvelope.js';
import { queryChecked } from './localHistory.js';
import type { StorageScopeV1 } from './types.js';
import type { EncryptedMessageStorageAdapter, EncryptedHistoryPage, HistoryAuthorizationV1, HistoryEnvelopeV1, HistoryQuery } from './storageTypes.js';

export class HttpEncryptedStorageAdapter implements EncryptedMessageStorageAdapter {
  readonly version = 2 as const;
  #closed = false;
  constructor(private endpoint: string) {
    const url = new URL(endpoint, typeof location !== 'undefined' ? location.origin : undefined);
    check(!url.username && !url.password && !url.search && !url.hash && (url.protocol === 'https:' || (url.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))), 'storage_endpoint');
    this.endpoint = url.href.replace(/\/$/, '');
  }
  async #request(action: string, scope: StorageScopeV1, access: HistoryAuthorizationV1, body: unknown, signal: AbortSignal): Promise<unknown> {
    check(!this.#closed && access.expiresAt > Date.now(), 'history_authorization_expired');
    let response: Response;
    try { response = await fetch(this.endpoint + '/' + action, { method: 'POST', credentials: 'same-origin', redirect: 'error', signal,
      headers: { 'Content-Type': 'application/json', 'X-Muvlk-History': access.token }, body: JSON.stringify({ scope, ...body as object }) }); }
    catch { throw new SdkError('storage_network', 'External encrypted storage is unavailable.'); }
    if (!response.ok) {
      // Error bodies are untrusted. Read only a small bounded diagnostic and
      // expose one supported cursor-expiry code, never server exception text.
      let code: unknown;
      const reader = response.body?.getReader();
      if (reader) {
        try {
          const chunks: Uint8Array[] = []; let length = 0;
          for (;;) { const part = await reader.read(); if (part.done) break; length += part.value.length; if (length > 1024) break; chunks.push(part.value); }
          if (length <= 1024) {
            const bytes = new Uint8Array(length); let offset = 0;
            for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
            try { code = JSON.parse(new TextDecoder().decode(bytes)).error; } catch {}
          }
        } finally { await reader.cancel().catch(() => {}); }
      }
      if ([409, 410].includes(response.status) && code === 'storage_cursor_expired') throw new SdkError('storage_cursor_expired', 'History cursor requires authenticated restart.');
      throw new SdkError(`storage_http_${response.status}`, 'External encrypted storage rejected the operation.');
    }
    const reader = response.body?.getReader(); check(reader); const chunks: Uint8Array[] = []; let length = 0;
    try { for (;;) { const part = await reader.read(); if (part.done) break; length += part.value.length; check(length <= 4194304, 'storage_response_size'); chunks.push(part.value); } }
    finally { await reader.cancel().catch(() => {}); }
    const bytes = new Uint8Array(length); let position = 0; for (const chunk of chunks) { bytes.set(chunk, position); position += chunk.length; }
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  }
  async save(scope: StorageScopeV1, envelopes: HistoryEnvelopeV1[], access: HistoryAuthorizationV1, signal: AbortSignal): Promise<{ inserted: boolean }> {
    check(envelopes.length >= 1 && envelopes.length <= 2); envelopes.forEach(validateHistory);
    const value = await this.#request('save', scope, access, { envelopes }, signal) as { inserted: boolean };
    check(typeof value.inserted === 'boolean'); return value;
  }
  async list(scope: StorageScopeV1, query: HistoryQuery, access: HistoryAuthorizationV1, signal: AbortSignal): Promise<EncryptedHistoryPage> {
    const value = await this.#request('list', scope, access, { query: queryChecked(query) }, signal) as EncryptedHistoryPage;
    check(value.version === 1 && Array.isArray(value.envelopes) && value.envelopes.length <= (query.limit ?? 50)); value.envelopes.forEach(validateHistory);
    check(value.cursor === undefined || (typeof value.cursor === 'string' && value.cursor.length <= 2048)); return value;
  }
  async delete(scope: StorageScopeV1, access: HistoryAuthorizationV1, signal: AbortSignal): Promise<void> { await this.#request('delete', scope, access, {}, signal); }
  async close(): Promise<void> { this.#closed = true; }
}
