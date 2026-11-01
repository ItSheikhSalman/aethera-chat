import sodium from 'libsodium-wrappers';
import { DeviceIdentity, IdentityPins } from './identity.js';
import { MessageHistory } from './history.js';
import { DeviceVault } from './vault.js';
import { MediaCalls } from './media.js';
import { AttachmentTransfers } from './attachments.js';
import { MessageInteractions } from './interactions.js';
import { NativeTransport } from './transport.js';
import type { NativePort } from './transport.js';
import { IntegrationSignaling } from './signaling.js';
import { assignedPeerId, check, decode, id, origin, peerId, sessionId, SdkError } from './validation.js';
import { open, seal, randomId, reference, textSize } from './envelope.js';
import type { Content } from './envelope.js';
import type { ApprovedDevice, Authorization, ClientOptions, ConnectionStatus, DeliveryEvent, EncryptedEnvelopeV1, MessageStatus, ParticipantGrant, SdkEvents, SendReceipt, SessionSnapshot } from './types.js';

interface Pending {
  envelope: EncryptedEnvelopeV1; size: number; status: MessageStatus; attempts: number;
  resolve: (value: DeliveryEvent) => void; timer: ReturnType<typeof setTimeout>;
}
function abortable<T>(operation: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const abort = () => reject(new SdkError('connection_cancelled', 'Connection authorization cancelled.'));
    signal.addEventListener('abort', abort, { once: true });
    operation.then(value => { signal.removeEventListener('abort', abort); resolve(value); },
      error => { signal.removeEventListener('abort', abort); reject(error); });
    if (signal.aborted) abort();
  });
}
export class MuvlkClient {
  readonly history: MessageHistory | undefined;
  readonly media: MediaCalls;
  readonly attachments: AttachmentTransfers;
  readonly interactions: MessageInteractions;
  #unlockListener?: () => void;
  #controls = new Map<string, { work: Promise<void>; pending: number }>();
  #controlRates = new Map<string, { start: number; count: number }>();
  #status: ConnectionStatus = 'idle';
  #listeners = new Map<keyof SdkEvents, Set<(value: never) => void>>();
  #options: ClientOptions;
  #pins: IdentityPins;
  #devices = new Map<string, ApprovedDevice>();
  #grant: ParticipantGrant | undefined;
  #transport: NativePort | undefined;
  #signal: IntegrationSignaling | undefined;
  #controller: AbortController | undefined;
  #epoch = 0;
  #deadline = 0;
  #expires: ReturnType<typeof setTimeout> | undefined;
  #sweep: ReturnType<typeof setInterval> | undefined;
  #pending = new Map<string, Pending>();
  #pendingBytes = 0;
  #seen = new Map<string, { until: number; ack?: EncryptedEnvelopeV1 }>();
  // Only opaque IDs/deadlines survive reconnect; plaintext, tokens and boxes do not.
  #replayTombstones = new Map<string, number>();
  #readyReject: ((error: Error) => void) | undefined;

  constructor(options: ClientOptions) {
    check(options.enabled === true && options.identity instanceof DeviceIdentity && id(options.appId), 'integration_disabled');
    check(Object.keys(options).every(key => ['enabled', 'appId', 'signalingUrl', 'identity', 'pins', 'authorize', 'fetchSession', 'iceServers', 'iceTransportPolicy', 'storage'].includes(key)), 'unsupported_configuration');
    check(typeof options.authorize === 'function' && typeof options.fetchSession === 'function');
    const url = new URL(options.signalingUrl);
    check(!url.search && !url.hash && !url.username && !url.password && url.pathname === '/v1' &&
      (url.protocol === 'wss:' || (url.protocol === 'ws:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))), 'invalid_signaling_url');
    const policy = options.iceTransportPolicy || 'all'; check(policy === 'all' || policy === 'relay');
    if (policy === 'relay') check(options.iceServers?.some(server => Boolean(server.username && server.credential) &&
      (Array.isArray(server.urls) ? server.urls : [server.urls]).some(url => /^turns?:/.test(url))), 'relay_required');
    this.#options = { ...options, iceServers: structuredClone(options.iceServers || []) };
    const active = (peer: string) => {
      const grant = this.#active(); this.#device(peer);
      check(peer !== grant.peerId && this.connectedPeerIds.includes(peer), 'peer_unavailable');
    };
    const send = (peer: string, topic: string, body: unknown) => this.#sendControl(peer, topic, body);
    this.media = new MediaCalls({ send, active, localPeerId: () => this.#active().peerId,
      ice: () => structuredClone({ iceServers: this.#options.iceServers, iceTransportPolicy: this.#options.iceTransportPolicy || 'all', bundlePolicy: 'max-bundle' }),
      emit: event => this.#emit('media', event) });
    this.attachments = new AttachmentTransfers({ send, active, emit: event => this.#emit('attachment', event) });
    this.interactions = new MessageInteractions({ send, emit: event => this.#emit('chat', event) });
    if (options.storage && options.storage.mode !== 'ephemeral') {
      const storage = options.storage;
      check(storage.vault?.identity === options.identity && storage.vault.scope.appId === options.appId &&
        (!options.pins || options.pins === storage.vault.pins), 'storage_identity');
      this.#pins = storage.vault.pins;
      this.history = new MessageHistory(storage, event => this.#emit('persistence', event));
      this.#unlockListener = storage.vault.onLock(() => this.#stop('disconnected', 'vault_locked'));
    } else {
      if (options.storage) check(Object.keys(options.storage).length === 1 && options.storage.mode === 'ephemeral', 'storage_configuration');
      this.#pins = options.pins || new IdentityPins();
    }
  }
  get status(): ConnectionStatus { return this.#status; }
  get participants(): readonly ApprovedDevice[] { return [...this.#devices.values()]; }
  get connectedPeerIds(): readonly string[] { return this.#transport?.getConnectedPeerIds() || []; }
  on<K extends keyof SdkEvents>(event: K, listener: (value: SdkEvents[K]) => void): () => void {
    const listeners = this.#listeners.get(event) || new Set();
    listeners.add(listener as (value: never) => void); this.#listeners.set(event, listeners);
    return () => { listeners.delete(listener as (value: never) => void); };
  }
  #emit<K extends keyof SdkEvents>(event: K, value: SdkEvents[K]): void {
    for (const fn of this.#listeners.get(event) || []) {
      try { fn(value as never); } catch { /* Consumer exceptions cannot interrupt cleanup or acknowledgments. */ }
    }
  }
  #set(status: ConnectionStatus): void { if (this.#status !== status) { this.#status = status; this.#emit('status', status); } }
  #active(): ParticipantGrant {
    const grant = this.#grant;
    if (grant && (Date.now() >= Math.min(grant.expiresAt, grant.sessionExpiresAt) || performance.now() >= this.#deadline)) this.#stop('expired', 'grant_expired');
    check(this.#grant && ['joined', 'connected'].includes(this.#status), 'not_authorized');
    return this.#grant;
  }
  #device(peer: string): ApprovedDevice {
    const device = this.#devices.get(peer); check(device && peerId(peer), 'unknown_device'); return device;
  }
  async #snapshot(session: SessionSnapshot, grant: ParticipantGrant): Promise<Map<string, ApprovedDevice>> {
    check(session && session.appId === this.#options.appId && session.sessionId === grant.sessionId && session.rendezvousId === grant.rendezvousId && session.state === 'active', 'session_mismatch');
    check(session.expiresAt === grant.sessionExpiresAt && session.expiresAt > Date.now() && Number.isSafeInteger(session.maxParticipants) && session.maxParticipants > 0 && session.maxParticipants <= 64 && Array.isArray(session.devices) && session.devices.length <= session.maxParticipants);
    const devices = new Map<string, ApprovedDevice>(), slots = new Set<string>();
    for (const input of session.devices) {
      check(id(input.participantId) && id(input.deviceId) && peerId(input.peerId)); origin(input.origin);
      decode(input.authenticationPublicKey, 32); decode(input.encryptionPublicKey, 32);
      check(input.peerId === await assignedPeerId(session.appId, session.sessionId, input), 'device_mismatch');
      const slot = JSON.stringify([input.participantId, input.deviceId]);
      check(!slots.has(slot) && !devices.has(input.peerId)); slots.add(slot);
      devices.set(input.peerId, Object.freeze({ ...input }));
    }
    const self = devices.get(grant.peerId), local = this.#options.identity.enrollment;
    check(self && self.participantId === grant.participantId && self.deviceId === grant.deviceId && self.origin === grant.origin &&
      self.authenticationPublicKey === local.authenticationPublicKey && self.encryptionPublicKey === local.encryptionPublicKey, 'device_mismatch');
    for (const device of devices.values()) this.#pins.verify(session.appId, device);
    return devices;
  }
  async #authorization(auth: Authorization, epoch: number): Promise<void> {
    const grant = auth?.grant;
    check(grant && grant.appId === this.#options.appId && sessionId(grant.sessionId) && grant.rendezvousId === `muvlk-integration:v1:${grant.sessionId}` && peerId(grant.peerId) && sessionId(grant.token));
    const local = this.#options.identity.enrollment;
    check(grant.participantId === local.participantId && grant.deviceId === local.deviceId && grant.origin === local.origin, 'device_mismatch');
    if (typeof location !== 'undefined') check(location.origin === grant.origin, 'origin_mismatch');
    check(Number.isSafeInteger(grant.expiresAt) && Number.isSafeInteger(grant.sessionExpiresAt) && grant.expiresAt > Date.now() &&
      grant.expiresAt <= Math.min(grant.sessionExpiresAt, Date.now() + 600000) && Array.isArray(grant.operations) &&
      grant.operations.includes('signaling:join') && grant.operations.includes('signaling:send') &&
      grant.operations.every(op => ['signaling:join', 'signaling:send', 'turn:credentials'].includes(op)), 'grant_expired');
    const devices = await this.#snapshot(auth.session, grant);
    check(epoch === this.#epoch && !this.#controller?.signal.aborted, 'connection_cancelled');
    this.#devices = devices;
    this.#grant = Object.freeze({ ...grant, operations: [...grant.operations] });
    this.#deadline = performance.now() + Math.min(grant.expiresAt, grant.sessionExpiresAt) - Date.now();
  }
  async connect(): Promise<void> {
    check(this.#status !== 'destroyed', 'client_destroyed');
    check(!['authorizing', 'connecting', 'joined', 'connected'].includes(this.#status), 'already_connected');
    const epoch = ++this.#epoch, controller = new AbortController(); this.#controller = controller;
    this.#set('authorizing');
    const timeout = setTimeout(() => controller.abort(), 15000);
    const abort = () => { if (epoch === this.#epoch) this.#stop('disconnected', 'authorization_timeout'); };
    controller.signal.addEventListener('abort', abort, { once: true });
    try {
      await sodium.ready;
      check(epoch === this.#epoch && !controller.signal.aborted, 'connection_cancelled');
      const auth = await abortable(this.#options.authorize({ ...this.#options.identity.enrollment }, controller.signal), controller.signal);
      check(epoch === this.#epoch && !controller.signal.aborted, 'connection_cancelled');
      await this.#authorization(structuredClone(auth), epoch);
      if (this.history) await this.history.prepare(this.#grant!);
      check(epoch === this.#epoch && !controller.signal.aborted, 'connection_cancelled');
      this.#expires = setTimeout(() => this.#stop('expired', 'grant_expired'), Math.max(0, Math.min(this.#grant!.expiresAt, this.#grant!.sessionExpiresAt) - Date.now()));
      const signal = new IntegrationSignaling(this.#options.signalingUrl, this.#grant!, this.#options.identity, {
        registry: async () => {
          const grant = this.#grant; check(grant && epoch === this.#epoch);
          const registrySignal = AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]);
          const metadata = await abortable(this.#options.fetchSession(grant.sessionId, registrySignal), registrySignal);
          check(epoch === this.#epoch && !controller.signal.aborted);
          const devices = await this.#snapshot(metadata, grant);
          check(epoch === this.#epoch && !controller.signal.aborted);
          for (const peer of this.#devices.keys()) if (!devices.has(peer)) { this.#cleanupPeer(peer); this.#transport?.disconnectPeer(peer); }
          this.#devices = devices;
          if (this.history) await this.history.prepare(grant);
        },
        device: peer => this.#device(peer),
        encrypt: (peer, kind, body) => this.#encrypt(peer, kind, body),
        decrypt: (peer, envelope) => this.#decrypt(peer, envelope, true),
        joined: () => {
          if (epoch === this.#epoch) { this.#set('joined'); readyResolve(); }
        },
        participant: (peer, state) => {
          const device = this.#devices.get(peer);
          if (device) this.#emit('participant', { device, state });
          if (state === 'left') {
            this.#cleanupPeer(peer);
            this.#devices.delete(peer);
            for (const p of this.#pending.values()) if (p.envelope.recipientPeerId === peer) this.#delivery(p, 'failed', 'peer_left');
          }
        },
        fail: code => { if (epoch === this.#epoch) this.#stop(code === 'revoked' ? 'revoked' : 'disconnected', code); },
      });
      this.#signal = signal;
      const transport = new NativeTransport(signal, { iceConfig: { iceServers: this.#options.iceServers, iceTransportPolicy: this.#options.iceTransportPolicy || 'all', bundlePolicy: 'max-bundle' } });
      this.#transport = transport;
      transport.onPeerConnected = peer => {
        if (epoch !== this.#epoch) return;
        try { this.#active(); this.#device(peer); } catch { return; }
        this.#set('connected');
        this.#emit('participant', { device: this.#device(peer), state: 'connected' }); this.#flush(peer);
      };
      transport.onPeerDisconnected = peer => {
        if (epoch !== this.#epoch) return;
        this.#cleanupPeer(peer);
        for (const p of this.#pending.values()) if (p.envelope.recipientPeerId === peer) this.#delivery(p, 'failed', 'peer_disconnected');
        if (!transport.getConnectedPeerIds().length && this.#grant) this.#set('joined');
      };
      transport.onConnectionStateChange = (peer, state) => {
        if (epoch === this.#epoch && ['FAILED', 'CLOSED'].includes(state)) transport.disconnectPeer(peer);
      };
      transport.onMessage = (peer, envelope) => { if (epoch === this.#epoch) this.#receive(peer, envelope); };
      let readyResolve!: () => void;
      const ready = new Promise<void>((resolve, reject) => { readyResolve = resolve; this.#readyReject = reject; });
      // Observe rejection before the WebSocket connect promise settles.
      ready.catch(() => {});
      this.#set('connecting'); await abortable(signal.connect(), controller.signal);
      check(epoch === this.#epoch && !controller.signal.aborted);
      signal.joinRoom(); await ready;
      this.#readyReject = undefined;
      this.#sweep = setInterval(() => this.#prune(), 1000);
      if (this.#options.storage?.mode === 'hybrid') void this.history!.sync().catch(error => this.#emit('error', { code: error instanceof SdkError ? error.code : 'storage_failed', message: 'Encrypted history synchronization failed.' }));
    } catch (error) {
      if (epoch === this.#epoch) this.#stop('disconnected', error instanceof SdkError ? error.code : 'connection_failed');
      throw new SdkError(error instanceof SdkError ? error.code : 'connection_failed', 'Connection authorization failed.');
    } finally {
      clearTimeout(timeout); controller.signal.removeEventListener('abort', abort);
    }
  }
  async reconnect(): Promise<void> { this.disconnect(); await this.connect(); }
  async refresh(): Promise<void> { this.disconnect(); await this.connect(); }
  disconnect(): void { if (this.#status !== 'destroyed') this.#stop('disconnected', 'disconnected'); }
  destroy(): void { this.#stop('destroyed', 'client_destroyed'); this.#unlockListener?.(); this.#unlockListener = undefined; void this.history?.close().catch(() => {}); this.#replayTombstones.clear(); this.#listeners.clear(); }
  async logout(options: { removeLocalDevice?: 'delete-local-device-and-history' } = {}): Promise<void> {
    this.destroy(); await this.history?.close();
    const storage = this.#options.storage;
    if (storage && storage.mode !== 'ephemeral') {
      storage.vault.lock();
      if (options.removeLocalDevice) await DeviceVault.remove(storage.vault.scope, options.removeLocalDevice);
    } else this.#options.identity.destroy();
  }
  #stop(status: ConnectionStatus, code: string): void {
    if (status === 'revoked' || code === 'vault_locked') this.history?.invalidate();
    ++this.#epoch;
    this.media.cleanup(); this.attachments.cleanup(); this.interactions.cleanup();
    this.#controls.clear(); this.#controlRates.clear();
    const reject = this.#readyReject; this.#readyReject = undefined;
    const controller = this.#controller; this.#controller = undefined;
    this.#grant = undefined;
    if (this.#expires) clearTimeout(this.#expires); this.#expires = undefined;
    if (this.#sweep) clearInterval(this.#sweep); this.#sweep = undefined;
    const transport = this.#transport; this.#transport = undefined;
    this.#signal?.destroy(); this.#signal = undefined;
    transport?.close(); controller?.abort();
    for (const p of this.#pending.values()) { clearTimeout(p.timer); this.#delivery(p, 'failed', code); }
    this.#pending.clear(); this.#pendingBytes = 0; this.#seen.clear(); this.#devices.clear();
    reject?.(new SdkError(code, 'Connection ended.'));
    this.#set(status);
    if (!['disconnected', 'client_destroyed'].includes(code)) this.#emit('error', { code, message: 'SDK connection or authorization ended.' });
  }
  #content(peer: string, kind: Content['kind'], body: string, messageId = randomId()): Content {
    const grant = this.#active(); const now = Date.now();
    return { version: 1, kind, appId: grant.appId, sessionId: grant.sessionId,
      sender: reference(this.#device(grant.peerId)), recipient: reference(this.#device(peer)), id: messageId,
      createdAt: now, expiresAt: Math.min(now + 60000, grant.expiresAt, grant.sessionExpiresAt), body };
  }
  #encrypt(peer: string, kind: Content['kind'], body: string): EncryptedEnvelopeV1 {
    return seal(this.#options.identity, this.#device(peer), this.#content(peer, kind, body));
  }
  #decrypt(peer: string, envelope: unknown, signaling = false): Content {
    const grant = this.#active();
    const content = open(this.#options.identity, this.#device(peer), this.#device(grant.peerId), envelope, grant.appId, grant.sessionId);
    check(content.expiresAt <= grant.sessionExpiresAt);
    if (signaling) {
      const key = `signal:${peer}:${content.id}`; this.#prune();
      check(!this.#replayTombstones.has(this.#replayKey(content)), 'replay');
      this.#remember(content, key);
    }
    return content;
  }
  sendText(recipientPeerId: string, text: string): SendReceipt {
    const grant = this.#active(); textSize(text); this.#prune();
    check(recipientPeerId !== grant.peerId, 'invalid_recipient');
    const content = this.#content(recipientPeerId, 'text', text);
    const envelope = seal(this.#options.identity, this.#device(recipientPeerId), content);
    const selfContent = { ...content, recipient: reference(this.#device(grant.peerId)) };
    const senderCopy = seal(this.#options.identity, this.#device(grant.peerId), selfContent);
    const size = new TextEncoder().encode(JSON.stringify(envelope)).length;
    check(this.#pending.size < 128 && this.#pendingBytes + size <= 1048576, 'queue_full');
    let resolve!: (value: DeliveryEvent) => void;
    const completion = new Promise<DeliveryEvent>(r => { resolve = r; });
    const p: Pending = { envelope, size, status: 'queued', attempts: 0, resolve,
      timer: setTimeout(() => this.#delivery(p, 'failed', 'ack_timeout'), 15000) };
    this.#pending.set(envelope.id, p); this.#pendingBytes += size;
    this.interactions.remember(envelope.id, recipientPeerId, true);
    this.#emit('delivery', { id: envelope.id, recipientPeerId, status: 'queued' });
    this.#emit('envelope', { direction: 'outbound', envelope }); this.#emit('envelope', { direction: 'sender-copy', envelope: senderCopy });
    const persistence = this.history?.persistSent(content, this.#device(grant.peerId), this.#device(recipientPeerId));
    this.#send(p); return { id: envelope.id, recipientPeerId, senderCopy, completion, ...(persistence ? { persistence } : {}) };
  }
  #delivery(p: Pending, status: MessageStatus, reason?: string): void {
    if (['failed', 'delivered'].includes(p.status)) return;
    p.status = status;
    const event: DeliveryEvent = { id: p.envelope.id, recipientPeerId: p.envelope.recipientPeerId, status, ...(reason ? { reason } : {}) };
    if (status === 'failed' || status === 'delivered') {
      clearTimeout(p.timer); this.#pending.delete(p.envelope.id); this.#pendingBytes -= p.size; p.resolve(event);
    }
    this.#emit('delivery', event);
  }
  #send(p: Pending): void {
    if (!this.#pending.has(p.envelope.id) || !this.#transport) return;
    this.#active();
    try { this.#transport.send(p.envelope.recipientPeerId, p.envelope, () => {
      if (this.#pending.has(p.envelope.id)) { p.attempts++; this.#delivery(p, 'sent'); }
    }); } catch { this.#delivery(p, 'failed', 'transport_queue_full'); }
  }
  #flush(peer: string): void { for (const p of this.#pending.values()) if (p.envelope.recipientPeerId === peer && p.status === 'queued') this.#send(p); }
  #prune(): void {
    const now = Date.now();
    if (this.#grant && (performance.now() >= this.#deadline || now >= this.#grant.expiresAt)) { this.#stop('expired', 'grant_expired'); return; }
    for (const [key, until] of this.#replayTombstones) if (until <= performance.now()) this.#replayTombstones.delete(key);
    for (const [key, value] of this.#seen) if (value.until <= now) this.#seen.delete(key);
    for (const p of this.#pending.values()) if (p.envelope.expiresAt <= now) this.#delivery(p, 'failed', 'message_expired');
  }
  #replayKey(content: Content): string { return JSON.stringify([content.appId, content.sessionId, content.kind, content.sender.peerId, content.id]); }
  #cleanupPeer(peer: string): void {
    this.media.cleanup(peer); this.attachments.cleanup(peer); this.interactions.cleanup(peer); this.#controls.delete(peer);
  }
  #controlRate(peer: string, direction: string): void {
    const key = direction + ':' + peer, now = performance.now();
    let rate = this.#controlRates.get(key);
    if (!rate || now - rate.start >= 1000) { rate = { start: now, count: 0 }; this.#controlRates.set(key, rate); }
    check(++rate.count <= 256, 'control_rate_limit');
  }
  #sendControl(peer: string, topic: string, body: unknown): void {
    const grant = this.#active(); this.#device(peer);
    check(peer !== grant.peerId && this.connectedPeerIds.includes(peer), 'peer_unavailable');
    check(['chat', 'media', 'attachment'].includes(topic), 'control_topic');
    const value = JSON.stringify({ version: 1, topic, body }); textSize(value); this.#controlRate(peer, 'out');
    check(this.#transport?.send(peer, this.#encrypt(peer, 'control', value)), 'transport_unavailable');
  }
  #receiveControl(peer: string, content: Content): void {
    this.#controlRate(peer, 'in');
    const value = JSON.parse(content.body);
    check(value && typeof value === 'object' && Object.keys(value).length === 3 &&
      value.version === 1 && ['chat', 'media', 'attachment'].includes(value.topic) && Object.hasOwn(value, 'body'), 'control_format');
    const epoch = this.#epoch, queue = this.#controls.get(peer) || { work: Promise.resolve(), pending: 0 };
    check(queue.pending < 64, 'control_capacity'); queue.pending++; this.#controls.set(peer, queue);
    queue.work = queue.work.then(async () => {
      if (epoch !== this.#epoch || this.#controls.get(peer) !== queue) return;
      this.#active(); this.#device(peer);
      if (value.topic === 'chat') this.interactions.handle(peer, value.body);
      else if (value.topic === 'media') await this.media.handle(peer, value.topic, value.body);
      else await this.attachments.handle(peer, value.topic, value.body);
    }).catch(error => {
      if (epoch === this.#epoch) this.#emit('error', { code: error instanceof SdkError ? error.code : 'control_rejected', message: 'Encrypted control was rejected.' });
    }).finally(() => { queue.pending--; if (!queue.pending && this.#controls.get(peer) === queue) this.#controls.delete(peer); });
  }
  #remember(content: Content, key: string, ack?: EncryptedEnvelopeV1): void {
    check(this.#replayTombstones.size < 10000 && this.#seen.size < 10000, 'replay_capacity');
    this.#replayTombstones.set(this.#replayKey(content), performance.now() + Math.max(0, content.expiresAt - Date.now()));
    this.#seen.set(key, { until: content.expiresAt, ...(ack ? { ack } : {}) });
  }
  #receive(peer: string, envelope: unknown): void {
    try {
      const content = this.#decrypt(peer, envelope); this.#prune();
      check(content.kind !== 'signal');
      const key = `${peer}:${content.id}`, previous = this.#seen.get(key);
      if (previous) { if (previous.ack) this.#transport?.send(peer, previous.ack); return; }
      if (this.#replayTombstones.has(this.#replayKey(content))) return;
      if (content.kind === 'control') { this.#remember(content, key); this.#receiveControl(peer, content); return; }
      if (content.kind === 'ack') {
        const pending = this.#pending.get(content.body);
        check(pending && pending.envelope.recipientPeerId === peer, 'unexpected_ack');
        this.#remember(content, key); this.#delivery(pending, 'delivered'); return;
      }
      const ack = this.#encrypt(peer, 'ack', content.id);
      this.#remember(content, key, ack);
      this.interactions.remember(content.id, peer, false);
      void this.history?.persistReceived(content, this.#device(peer), this.#device(this.#grant!.peerId));
      this.#emit('message', { id: content.id, text: content.body, sender: content.sender, recipient: content.recipient,
        createdAt: content.createdAt, receivedAt: Date.now() });
      this.#transport?.send(peer, ack);
    } catch (error) {
      this.#emit('error', { code: error instanceof SdkError ? error.code : 'message_rejected', message: 'Encrypted input was rejected.' });
    }
  }
}
