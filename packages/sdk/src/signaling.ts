import { BaseSignaling } from './transport.js';
import type { DeviceIdentity } from './identity.js';
import type { ApprovedDevice, ParticipantGrant } from './types.js';
import type { Content } from './envelope.js';
import { decode, check, SdkError } from './validation.js';

export interface SignalingHooks {
  registry(): Promise<void>;
  device(peer: string): ApprovedDevice;
  encrypt(peer: string, kind: 'signal', body: string): unknown;
  decrypt(peer: string, envelope: unknown): Content;
  joined(): void;
  participant(peer: string, state: 'joined' | 'left'): void;
  fail(code: string): void;
}
const signals = new Set(['OFFER', 'ANSWER', 'ICE_CANDIDATE', 'ICE_COMPLETE', 'ICE_RESTART', 'RENEGOTIATE']);
export class IntegrationSignaling extends BaseSignaling {
  #grant: ParticipantGrant | undefined;
  #queue: Promise<void> = Promise.resolve();
  #waiting = 0;
  #challengeSeen = false;
  #joined = false;
  constructor(url: string, grant: ParticipantGrant, private identity: DeviceIdentity, private hooks: SignalingHooks) {
    super(url, { transportPeerId: Uint8Array.from(grant.peerId.match(/../g)!.map(x => parseInt(x, 16))) });
    this.#grant = grant;
    this.onDisconnected = () => hooks.fail('control_lost');
    this.onError = () => hooks.fail('signaling_error');
  }
  joinRoom(signature?: string): void {
    const grant = this.#grant; check(grant && !this.destroyed && Date.now() < grant.expiresAt, 'grant_expired');
    super._sendControlMessage({ type: 'ROOM_JOIN', rendezvousId: grant.rendezvousId, peerId: grant.peerId,
      integration: { token: grant.token, ...(signature ? { signature } : {}) } });
  }
  leaveRoom(): void {
    if (this.#grant) super._sendControlMessage({ type: 'ROOM_LEAVE' });
  }
  _scheduleReconnect(): void { /* Fresh backend authorization is owned by MuvlkClient. */ }
  destroy(): void {
    this.#joined = false;
    super.destroy(); this.#grant = undefined;
  }
  _sendControlMessage(msg: Record<string, unknown>): void {
    if (signals.has(msg.type as string)) {
      this._sendSignalingPayload(msg.type as string, msg.to as string, '{}'); return;
    }
    super._sendControlMessage(msg);
  }
  _sendSignalingPayload(type: string, to: string, payload: string): void {
    check(this.#joined && this.#grant && Date.now() < this.#grant.expiresAt && this.#grant.operations.includes('signaling:send'), 'not_authorized');
    this.hooks.device(to);
    super._sendControlMessage({ type, to, box: this.hooks.encrypt(to, 'signal', JSON.stringify({ type, payload })) });
  }
  _handleMessage(raw: string | ArrayBuffer): void {
    if (this.destroyed) return;
    if (++this.#waiting > 128) { this.hooks.fail('signaling_capacity'); return; }
    this.#queue = this.#queue.then(() => this.#receive(raw)).catch(() => {
      if (!this.destroyed) this.hooks.fail('signaling_rejected');
    }).finally(() => { this.#waiting--; });
  }
  async #receive(raw: string | ArrayBuffer): Promise<void> {
    if (this.destroyed) return;
    check(typeof raw === 'string' && raw.length <= 65536);
    const msg: Record<string, unknown> = JSON.parse(raw);
    const grant = this.#grant; check(grant && Date.now() < grant.expiresAt, 'grant_expired');
    if (msg.type === 'INTEGRATION_REVOKED') { this.hooks.fail('revoked'); return; }
    if (msg.type === 'INTEGRATION_CHALLENGE') {
      check(!this.#challengeSeen && !this.#joined); this.#challengeSeen = true;
      const bytes = decode(msg.proof); check(bytes.length <= 2048);
      const proof = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
      const tokenHash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(grant.token)))).map(v => v.toString(16).padStart(2, '0')).join('');
      for (const key of ['appId', 'sessionId', 'participantId', 'deviceId', 'peerId', 'origin'] as const) check(proof[key] === grant[key]);
      check(proof.domain === 'muvlk-integration-device-proof-v1' && proof.tokenHash === tokenHash &&
        Number.isSafeInteger(proof.expiresAt) && proof.expiresAt === msg.expiresAt && proof.expiresAt > Date.now() &&
        proof.expiresAt <= Math.min(grant.expiresAt, grant.sessionExpiresAt, Date.now() + 10000));
      const signature = await this.identity.signProof(bytes);
      if (!this.destroyed) this.joinRoom(signature);
      return;
    }
    if (msg.type === 'PEER_LIST') {
      check(this.#challengeSeen && !this.#joined && Array.isArray(msg.peers) && msg.peers.length <= 64);
      await this.hooks.registry(); if (this.destroyed) return;
      const peers = msg.peers as string[]; for (const peer of peers) this.hooks.device(peer);
      this.#joined = true; this.onPeerList?.(peers); this.hooks.joined(); return;
    }
    if (msg.type === 'ERROR') throw new SdkError('signaling_rejected', 'Signaling operation was rejected.');
    check(this.#joined || msg.type === 'PONG');
    if (msg.type === 'ROOM_JOIN') {
      await this.hooks.registry(); if (this.destroyed) return;
      const peer = msg.peerId as string; this.hooks.device(peer);
      this.hooks.participant(peer, 'joined'); this.onPeerJoined?.(peer); return;
    }
    if (msg.type === 'ROOM_LEAVE') {
      const peer = msg.peerId as string;
      this.onPeerLeft?.(peer); this.hooks.participant(peer, 'left'); return;
    }
    if (signals.has(msg.type as string)) {
      const peer = msg.from as string; this.hooks.device(peer);
      const content = this.hooks.decrypt(peer, msg.box);
      check(content.kind === 'signal');
      const payload = JSON.parse(content.body);
      check(payload.type === msg.type && typeof payload.payload === 'string');
      if (msg.type === 'OFFER') await this.onOffer?.(peer, JSON.parse(payload.payload));
      else if (msg.type === 'ANSWER') await this.onAnswer?.(peer, JSON.parse(payload.payload));
      else if (msg.type === 'ICE_CANDIDATE') await this.onIceCandidate?.(peer, JSON.parse(payload.payload));
      else if (msg.type === 'ICE_COMPLETE') this.onIceComplete?.(peer);
      else if (msg.type === 'ICE_RESTART') this.onIceRestart?.(peer);
      else this.onRenegotiate?.(peer);
      return;
    }
    check(msg.type === 'PONG' || msg.type === 'TURN_CREDENTIALS');
    super._handleMessage(raw);
  }
}
