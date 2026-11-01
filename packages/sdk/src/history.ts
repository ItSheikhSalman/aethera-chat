import type { ApprovedDevice, ParticipantGrant, StorageScopeV1 } from './types.js';
import type { Content } from './envelope.js';
import { randomId, textSize } from './envelope.js';
import { check, SdkError } from './validation.js';
import { UnlockedDeviceVault } from './vault.js';
import { LocalHistoryStore, queryChecked, storageScopeKey } from './localHistory.js';
import { authorizeEnvelope, deviceTuple, openHistory, sealHistory, verifyHistoryAccess } from './historyEnvelope.js';
import type { HistoryAuthorizationV1, HistoryEnvelopeV1, HistoryMessage, HistoryPage, HistoryQuery, StorageConfiguration, StorageReceipt } from './storageTypes.js';

type Persistent = Exclude<StorageConfiguration, { mode: 'ephemeral' }>;
function cancelable<T>(operation: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const abort = () => reject(new SdkError('storage_cancelled', 'History operation cancelled.'));
    signal.addEventListener('abort', abort, { once: true });
    operation.then(v => { signal.removeEventListener('abort', abort); resolve(v); }, e => { signal.removeEventListener('abort', abort); reject(e); });
    if (signal.aborted) abort();
  });
}
export class MessageHistory {
  readonly scope: StorageScopeV1;
  #local?: LocalHistoryStore;
  #access?: HistoryAuthorizationV1;
  #deadline = 0;
  #closed = false;
  #controller = new AbortController();
  #jobs = 0;
  #work: Promise<void> = Promise.resolve();
  #syncing = false;
  #unlockListener: () => void;
  #failed = new Map<string, { envelopes: HistoryEnvelopeV1[]; own: HistoryEnvelopeV1; bytes: number }>();
  constructor(private config: Persistent, private notify: (event: StorageReceipt) => void) {
    check(['local', 'external', 'hybrid'].includes(config.mode) && config.vault instanceof UnlockedDeviceVault && config.vault.unlocked, 'storage_configuration');
    check(Object.keys(config).every(k => ['mode', 'vault', 'conversationId', 'authorize', 'adapter', 'retentionSeconds'].includes(k)), 'storage_configuration');
    check(/^[A-Za-z0-9_-]{1,64}$/.test(config.conversationId) && typeof config.authorize === 'function');
    check(config.mode === 'local' ? !config.adapter : config.adapter?.version === 2, 'storage_adapter_required');
    if (config.adapter) check(['save', 'list', 'delete', 'close'].every(method => typeof config.adapter![method as keyof typeof config.adapter] === 'function'), 'storage_configuration');
    check(config.retentionSeconds === undefined || (Number.isSafeInteger(config.retentionSeconds) && config.retentionSeconds >= 1 && config.retentionSeconds <= 31536000));
    this.scope = Object.freeze({ version: 1, appId: config.vault.scope.appId, accountId: config.vault.scope.accountId, conversationId: config.conversationId, deviceId: config.vault.scope.deviceId });
    if (config.mode !== 'external') this.#local = new LocalHistoryStore(this.scope, id => this.notify({ id, status: 'failed', reason: 'retention_expired' }));
    this.config = Object.freeze({ ...config });
    this.#unlockListener = config.vault.onLock(() => { this.invalidate(); this.#failed.clear(); });
  }
  #valid(): HistoryAuthorizationV1 {
    check(!this.#closed && this.config.vault.unlocked, 'vault_locked');
    check(this.#access && this.#access.expiresAt > Date.now() && this.#deadline > performance.now(), 'history_authorization_expired'); return this.#access;
  }
  async #authorize(cached = false): Promise<HistoryAuthorizationV1> {
    if (cached) return this.#valid();
    check(!this.#closed && this.config.vault.unlocked, 'vault_locked');
    const signal = AbortSignal.any([this.#controller.signal, AbortSignal.timeout(10000)]);
    const access = structuredClone(await cancelable(this.config.authorize(this.scope, { ...this.config.vault.identity.enrollment }, signal), signal));
    check(!signal.aborted && !this.#closed, 'storage_cancelled');
    await verifyHistoryAccess(access, this.scope, this.config.vault.identity, this.config.vault.pins);
    await this.config.vault.savePins(); check(!signal.aborted && !this.#closed, 'storage_cancelled');
    this.#access = access; this.#deadline = performance.now() + access.expiresAt - Date.now(); return access;
  }
  async prepare(grant: ParticipantGrant): Promise<void> {
    const access = await this.#authorize(); check(access.sessions.some(s => s.sessionId === grant.sessionId), 'history_session');
    if (this.#local) await this.#local.prune();
  }
  #copies(content: Content, sender: ApprovedDevice, target: ApprovedDevice): HistoryEnvelopeV1[] {
    const access = this.#valid(); check(access.permissions.includes('write'), 'history_write_denied');
    const retention = Math.min(this.config.retentionSeconds ?? access.retentionSeconds, access.retentionSeconds);
    const metadata = { appId: content.appId, conversationId: this.scope.conversationId, sessionId: content.sessionId, id: content.id,
      sender, target, createdAt: content.createdAt, liveExpiresAt: content.expiresAt, retainUntil: content.createdAt + retention * 1000 };
    const recipient = sealHistory(this.config.vault.identity, { ...metadata, recipient: target, copy: 'recipient' }, content.body);
    authorizeEnvelope(recipient, access, false);
    const self = sealHistory(this.config.vault.identity, { ...metadata, recipient: sender, copy: 'sender' }, content.body);
    authorizeEnvelope(self, access, false); return [recipient, self];
  }
  #equivalent = (left: HistoryEnvelopeV1, right: HistoryEnvelopeV1): boolean => {
    const access = this.#valid();
    const semantic = (e: HistoryEnvelopeV1) => [e.appId, e.conversationId, e.sessionId, e.id, deviceTuple(e.sender), deviceTuple(e.recipient), deviceTuple(e.target), e.copy, e.createdAt, openHistory(this.config.vault.identity, e, access)];
    return JSON.stringify(semantic(left)) === JSON.stringify(semantic(right));
  };
  #submit(envelopes: HistoryEnvelopeV1[], own: HistoryEnvelopeV1, upload: boolean): Promise<StorageReceipt> {
    check(this.#jobs < 128, 'outbox_capacity'); this.#jobs++;
    if (this.config.mode === 'external' && upload && !this.#failed.has(own.id)) {
      const bytes = new TextEncoder().encode(JSON.stringify(envelopes)).length;
      if (this.#failed.size >= 128 || [...this.#failed.values()].reduce((n, entry) => n + entry.bytes, bytes) > 2097152) {
        this.#jobs--; throw new SdkError('outbox_capacity', 'Encrypted retry queue is full.');
      }
      this.#failed.set(own.id, { envelopes, own, bytes });
    }
    this.notify({ id: own.id, status: 'pending' });
    let result!: StorageReceipt;
    const job = this.#work.then(async () => {
      let localSaved = false;
      try {
        const access = this.#valid();
        if (this.#local) {
          const inserted = await this.#local.put(own, upload && this.config.mode === 'hybrid' ? envelopes : [], upload && this.config.mode === 'hybrid' ? 'pending' : 'local', this.#equivalent);
          result = { id: own.id, status: upload && this.config.mode === 'hybrid' ? 'pending' : 'local', inserted };
          localSaved = true; this.notify({ id: own.id, status: 'local', inserted, localSaved: true });
        } else result = { id: own.id, status: 'pending' };
        if (upload && this.config.adapter) {
          try {
            const receipt = await this.#retry(signal => this.config.adapter!.save(this.scope, envelopes, access, signal));
            this.#valid();
            if (this.#local) {
              const pending = (await this.#local.pending()).find(r => r.id === own.id); if (pending) await this.#local.state(pending, 'synced');
            }
            result = { id: own.id, status: 'synced', inserted: receipt.value.inserted, attempts: receipt.attempts };
            this.#failed.delete(own.id);
          } catch (error) {
            if (this.#local) { const pending = (await this.#local.pending()).find(r => r.id === own.id); if (pending) await this.#local.state(pending, 'failed', this.#reason(error)); }
            throw error;
          }
        }
      } catch (error) { result = { id: own.id, status: 'failed', reason: this.#reason(error), ...(localSaved ? { localSaved: true } : {}) }; }
      finally { this.#jobs--; this.notify(result); }
    });
    this.#work = job.catch(() => {}); return job.then(() => result);
  }
  #reason(error: unknown): string { return error instanceof SdkError ? error.code : 'storage_failed'; }
  #signal(): AbortSignal { return AbortSignal.any([this.#controller.signal, AbortSignal.timeout(10000)]); }
  async #retry<T>(operation: (signal: AbortSignal) => Promise<T>): Promise<{ value: T; attempts: number }> {
    for (let attempts = 1; ; attempts++) {
      this.#valid();
      const signal = this.#signal();
      try { return { value: await cancelable(operation(signal), signal), attempts }; }
      catch (error) {
        const code = this.#reason(error), transient = code === 'storage_network' || /^storage_http_(5\d\d|429)$/.test(code);
        if (!transient || attempts >= 3 || this.#controller.signal.aborted) throw error;
        await new Promise(resolve => setTimeout(resolve, attempts * 100));
      }
    }
  }
  persistSent(content: Content, sender: ApprovedDevice, recipient: ApprovedDevice): Promise<StorageReceipt> {
    try { const envelopes = this.#copies(content, sender, recipient); return this.#submit(envelopes, envelopes[1]!, true); }
    catch (error) { const receipt: StorageReceipt = { id: content.id, status: 'failed', reason: this.#reason(error) }; this.notify(receipt); return Promise.resolve(receipt); }
  }
  persistReceived(content: Content, sender: ApprovedDevice, self: ApprovedDevice): Promise<StorageReceipt> {
    if (!this.#local) return Promise.resolve({ id: content.id, status: 'pending' });
    try {
      const access = this.#valid(), retention = Math.min(this.config.retentionSeconds ?? access.retentionSeconds, access.retentionSeconds);
      const own = sealHistory(this.config.vault.identity, { appId: content.appId, conversationId: this.scope.conversationId,
        sessionId: content.sessionId, id: content.id, sender, recipient: self, target: self, copy: 'recipient',
        createdAt: content.createdAt, liveExpiresAt: content.expiresAt, retainUntil: content.createdAt + retention * 1000 }, content.body);
      authorizeEnvelope(own, access, true); return this.#submit([], own, false);
    } catch (error) { const receipt: StorageReceipt = { id: content.id, status: 'failed', reason: this.#reason(error) }; this.notify(receipt); return Promise.resolve(receipt); }
  }
  async saveOfflineText(sessionId: string, recipientPeerId: string, text: string, options: { cachedAuthorization?: boolean } = {}): Promise<StorageReceipt> {
    textSize(text); const access = await this.#authorize(Boolean(options.cachedAuthorization));
    check(access.canSend && access.activeSessionId === sessionId && access.permissions.includes('write'), 'offline_send_denied');
    const session = access.sessions.find(s => s.sessionId === sessionId); check(session, 'history_session');
    const sender = session.devices.find(d => d.participantId === access.participantId && d.deviceId === this.scope.deviceId), target = session.devices.find(d => d.peerId === recipientPeerId);
    check(sender && target && sender.peerId !== target.peerId, 'history_device');
    const now = Date.now();
    return this.persistSent({ version: 1, kind: 'text', appId: this.scope.appId, sessionId, sender, recipient: target, id: randomId(), createdAt: now, expiresAt: now, body: text }, sender, target);
  }
  #message(e: HistoryEnvelopeV1, access: HistoryAuthorizationV1, status: HistoryMessage['persistence']): HistoryMessage {
    this.#valid(); check(access.expiresAt > Date.now(), 'history_authorization_expired');
    return { id: e.id, text: openHistory(this.config.vault.identity, e, access), sessionId: e.sessionId, createdAt: e.createdAt,
      retainUntil: e.retainUntil, sender: e.sender, recipient: e.target, copy: e.copy, persistence: status };
  }
  async load(query: HistoryQuery & { localOnly?: boolean; cachedAuthorization?: boolean } = {}): Promise<HistoryPage> {
    queryChecked(query);
    const access = await this.#authorize(Boolean(query.cachedAuthorization));
    const messages: HistoryMessage[] = [], failures: HistoryPage['failures'] = [];
    let cursor: string | undefined;
    if (this.config.mode === 'local' || query.localOnly) {
      check(this.#local, 'local_history_disabled'); const page = await this.#local.list(query); cursor = page.cursor;
      for (const r of page.records) { try { messages.push(this.#message(r.envelope, access, r.status)); } catch (error) { failures.push({ id: r.id, reason: this.#reason(error) }); } }
    } else {
      check(this.config.adapter); const signal = this.#signal(); const page = await cancelable(this.config.adapter.list(this.scope, query, access, signal), signal); cursor = page.cursor;
      for (const e of page.envelopes) { try { messages.push(this.#message(e, access, 'synced')); } catch (error) { failures.push({ id: e.id, reason: this.#reason(error) }); } }
    }
    this.#valid(); check(access.expiresAt > Date.now(), 'history_authorization_expired');
    return { messages, failures, ...(cursor ? { cursor } : {}) };
  }
  async pendingCount(): Promise<number> {
    this.#valid(); return this.#local ? this.#local.pendingCount() : this.#failed.size;
  }
  async retryFailed(id: string): Promise<StorageReceipt> {
    check(this.config.mode === 'external', 'retry_unavailable');
    const access = await this.#authorize(), record = this.#failed.get(id); check(record, 'persistence_missing');
    record.envelopes.forEach(e => authorizeEnvelope(e, access, false));
    check(access.permissions.includes('write'), 'history_write_denied');
    return this.#submit(record.envelopes, record.own, true);
  }
  async sync(): Promise<{ uploaded: number; downloaded: number; failed: number; pending: number }> {
    check(!this.#syncing && this.config.mode === 'hybrid' && this.#local && this.config.adapter, 'sync_unavailable');
    this.#syncing = true;
    try {
      const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
      if (locks) return await locks.request('muvlk-history-sync:' + storageScopeKey(this.scope), { mode: 'exclusive', signal: this.#signal() }, () => this.#syncWork());
      return await this.#syncWork();
    } finally { this.#syncing = false; }
  }
  async #syncWork(): Promise<{ uploaded: number; downloaded: number; failed: number; pending: number }> {
    check(this.#local && this.config.adapter, 'sync_unavailable');
    let uploaded = 0, downloaded = 0, failed = 0;
    try {
      await this.#work; let access = await this.#authorize();
      for (const record of await this.#local.pending()) {
        try {
          record.uploads.forEach(e => authorizeEnvelope(e, access, false)); check(access.permissions.includes('write'), 'history_write_denied');
          const receipt = await this.#retry(signal => this.config.adapter!.save(this.scope, record.uploads, access, signal));
          this.#valid();
          await this.#local.state(record, 'synced'); uploaded++; this.notify({ id: record.id, status: 'synced', attempts: receipt.attempts });
        } catch (error) { failed++; await this.#local.state(record, 'failed', this.#reason(error)); this.notify({ id: record.id, status: 'failed', reason: this.#reason(error) }); }
      }
      let cursor = await this.#local.checkpoint(), reset = false;
      for (let pages = 0; pages < 4; pages++) {
        const signal = this.#signal();
        let page;
        try { page = await cancelable(this.config.adapter.list(this.scope, { ...(cursor ? { cursor } : {}), direction: 'newer', limit: 50 }, access, signal), signal); }
        catch (error) {
          // Only an authenticated adapter's explicit obsolete-cursor response
          // permits reset. Authorization failures and malformed cursors never do.
          if (cursor && !reset && error instanceof SdkError && error.code === 'storage_cursor_expired') {
            access = await this.#authorize(); this.#valid(); await this.#local.resetCheckpoint();
            cursor = undefined; reset = true; continue;
          }
          throw error;
        }
        for (const envelope of page.envelopes) {
          this.#message(envelope, access, 'synced');
          if (await this.#local.put(envelope, [], 'synced', this.#equivalent)) downloaded++;
        }
        if (page.cursor) { cursor = page.cursor; await this.#local.checkpoint(cursor); }
        if (page.envelopes.length < 50 || !page.cursor) break;
      }
      this.#valid(); return { uploaded, downloaded, failed, pending: await this.#local.pendingCount() };
    } finally { /* The public wrapper retains the cross-tab lock until work settles. */ }
  }
  async deleteLocal(options: { discardUnsynchronized?: boolean; cachedAuthorization?: boolean } = {}): Promise<void> {
    await this.#work; await this.#authorize(Boolean(options.cachedAuthorization)); check(this.#local, 'local_history_disabled'); await this.#local.clear(Boolean(options.discardUnsynchronized));
  }
  async deleteExternal(): Promise<void> { const access = await this.#authorize(); check(this.config.adapter && access.permissions.includes('delete'), 'history_delete_denied'); await this.config.adapter.delete(this.scope, access, this.#signal()); }
  invalidate(): void { this.#access = undefined; this.#controller.abort(); this.#controller = new AbortController(); }
  #closing?: Promise<void>;
  close(): Promise<void> {
    if (!this.#closing) {
      this.#closed = true; this.#unlockListener(); this.invalidate();
      this.#closing = this.#work.then(async () => { this.#failed.clear(); await this.config.adapter?.close(); });
    }
    return this.#closing;
  }
}
