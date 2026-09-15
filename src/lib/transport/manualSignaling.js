import { getIceConfig } from './iceConfig.js';
import {
  ConnectionMode,
  MANUAL_SIGNAL_MAGIC,
  MANUAL_SIGNAL_VERSION,
  MANUAL_BUNDLE_EXPIRY_MS,
} from './transportTypes.js';
import { generateTransportPeerId, transportPeerIdToHex, hexToTransportPeerId } from './signalingCrypto.js';
import { hkdf } from '@noble/hashes/hkdf.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { randomBytes } from '@noble/hashes/utils.js';
import { xchacha20poly1305 } from '@noble/ciphers/chacha.js';

/**
 * Derive a dedicated manual signaling encryption key from RoomAuthSecret (Point 14).
 *
 * @param {Uint8Array|string} roomAuthSecret
 * @param {Uint8Array|string} [roomInstanceId]
 * @returns {Uint8Array} 32-byte key
 */
export function deriveManualSignalKey(roomAuthSecret, roomInstanceId) {
  const secretBytes = typeof roomAuthSecret === 'string' ? new TextEncoder().encode(roomAuthSecret) : roomAuthSecret;
  const instanceBytes = roomInstanceId
    ? (typeof roomInstanceId === 'string' ? _hexToBytes(roomInstanceId) : roomInstanceId)
    : new Uint8Array(16);
  const info = new TextEncoder().encode('muvlk-v3/manual-signal/v1');
  return hkdf(sha256, secretBytes, instanceBytes, info, 32);
}

/**
 * Build canonical binary AAD for manual signaling bundles (Point 14).
 * Binds: ProtocolVersion(2) + ManualSignalVersion(2) + BundleType(1) +
 * RoomInstanceID(16) + SenderPeerID(16) + Expiry(8) + BundleID(16) = 61 bytes.
 *
 * @param {object} fields
 * @returns {Uint8Array} 61-byte canonical AAD
 */
export function buildManualBundleAad(fields) {
  const aad = new Uint8Array(61);
  const view = new DataView(aad.buffer);
  let offset = 0;
  view.setUint16(offset, fields.protocolVersion ?? 1, false); offset += 2;
  view.setUint16(offset, fields.manualSignalVersion ?? 1, false); offset += 2;
  view.setUint8(offset, fields.bundleType === 'offer' ? 1 : 2); offset += 1;

  const roomInst = fields.roomInstanceId
    ? (typeof fields.roomInstanceId === 'string' ? _hexToBytes(fields.roomInstanceId) : fields.roomInstanceId)
    : new Uint8Array(16);
  aad.set(roomInst.slice(0, 16), offset); offset += 16;

  const senderId = fields.senderTransportPeerId
    ? (typeof fields.senderTransportPeerId === 'string' ? _hexToBytes(fields.senderTransportPeerId) : fields.senderTransportPeerId)
    : new Uint8Array(16);
  aad.set(senderId.slice(0, 16), offset); offset += 16;

  view.setBigUint64(offset, BigInt(fields.expiry || 0), false); offset += 8;

  const bId = fields.bundleId
    ? (typeof fields.bundleId === 'string' ? _hexToBytes(fields.bundleId) : fields.bundleId)
    : new Uint8Array(16);
  aad.set(bId.slice(0, 16), offset); offset += 16;

  return aad;
}

/**
 * ManualSignaling — Facilitates WebRTC connection without a signaling server.
 *
 * Flow:
 *   Initiator:
 *     1. createOffer() → waits for ICE gathering complete → exports bundle
 *     2. User copies/QR-encodes offer bundle
 *     3. importAnswer(answerBundle) → connection established
 *
 *   Responder:
 *     1. importOffer(offerBundle) → processes offer, gathers ICE → exports answer bundle
 *     2. User copies/QR-encodes answer bundle
 *     3. Connection established
 */
export class ManualSignaling {
  /**
   * @param {object} options
   * @param {string} [options.connectionMode] - ConnectionMode.MANUAL or ConnectionMode.LAN_ONLY
   * @param {object} [options.turnCredentials] - optional TURN credentials for NAT traversal
   * @param {Uint8Array|string} [options.roomAuthSecret] - optional room secret for encrypted bundles
   * @param {Uint8Array|string} [options.roomInstanceId] - optional 16-byte room instance ID
   * @param {Uint8Array} [options.manualSignalKey] - pre-derived 32-byte key
   */
  constructor(options = {}) {
    this.connectionMode = options.connectionMode || ConnectionMode.MANUAL;
    this.turnCredentials = options.turnCredentials || null;
    this.roomInstanceId = options.roomInstanceId || randomBytes(16);
    this.roomAuthSecret = options.roomAuthSecret || null;
    this.manualSignalKey = options.manualSignalKey || null;

    if (this.roomAuthSecret && !this.manualSignalKey) {
      this.manualSignalKey = deriveManualSignalKey(this.roomAuthSecret, this.roomInstanceId);
    }

    this.transportPeerId = generateTransportPeerId();
    this.localPeerId = transportPeerIdToHex(this.transportPeerId);
    this.pc = null;
    this.dataChannel = null;
    this.seenBundleIds = new Set();

    // Events
    this.onDataChannelOpen = null;
    this.onMessage = null;
    this.onTrack = null;
    this.onConnectionStateChange = null;
  }

  /**
   * Create an offer bundle for manual exchange.
   * Waits until ICE gathering completes for one-shot signaling.
   *
   * @returns {Promise<string>} base64-encoded offer bundle
   */
  async createOffer() {
    const iceConfig = getIceConfig(this.connectionMode, this.turnCredentials);
    this.pc = new RTCPeerConnection(iceConfig);
    this._bindPcEvents();

    // Create data channel as initiator
    this.dataChannel = this.pc.createDataChannel('muvlk-control-v3', { ordered: true });
    this._bindDcEvents(this.dataChannel);

    const offer = await this.pc.createOffer();
    await this.pc.setLocalDescription(offer);

    // Wait for ICE gathering to complete
    await this._waitForIceGatheringComplete();

    const bundle = this._createBundle('offer', this.pc.localDescription);
    return this._encodeBundle(bundle);
  }

  /**
   * Import a remote offer and create an answer bundle.
   *
   * @param {string} encodedOffer - base64-encoded offer bundle
   * @returns {Promise<string>} base64-encoded answer bundle
   */
  async importOffer(encodedOffer) {
    const bundle = this._decodeBundle(encodedOffer);
    this._validateBundle(bundle, 'offer');

    const iceConfig = getIceConfig(this.connectionMode, this.turnCredentials);
    this.pc = new RTCPeerConnection(iceConfig);
    this._bindPcEvents();

    this.pc.ondatachannel = (event) => {
      if (event.channel.label === 'muvlk-control-v3') {
        this.dataChannel = event.channel;
        this._bindDcEvents(this.dataChannel);
      }
    };

    // Set remote offer
    const remoteSdp = new RTCSessionDescription(bundle.sdp);
    await this.pc.setRemoteDescription(remoteSdp);

    // Add remote ICE candidates
    for (const candidate of bundle.candidates) {
      await this.pc.addIceCandidate(new RTCIceCandidate(candidate));
    }

    // Create answer
    const answer = await this.pc.createAnswer();
    await this.pc.setLocalDescription(answer);

    // Wait for ICE gathering to complete
    await this._waitForIceGatheringComplete();

    const answerBundle = this._createBundle('answer', this.pc.localDescription);
    return this._encodeBundle(answerBundle);
  }

  /**
   * Import a remote answer to complete the connection.
   *
   * @param {string} encodedAnswer - base64-encoded answer bundle
   */
  async importAnswer(encodedAnswer) {
    const bundle = this._decodeBundle(encodedAnswer);
    this._validateBundle(bundle, 'answer');

    const remoteSdp = new RTCSessionDescription(bundle.sdp);
    await this.pc.setRemoteDescription(remoteSdp);

    for (const candidate of bundle.candidates) {
      await this.pc.addIceCandidate(new RTCIceCandidate(candidate));
    }
  }

  /**
   * Send data over the data channel.
   * @param {any} data
   */
  send(data) {
    if (!this.dataChannel || this.dataChannel.readyState !== 'open') {
      throw new Error('DataChannel not open');
    }
    if (typeof data === 'string') {
      this.dataChannel.send(data);
    } else if (data instanceof Uint8Array) {
      this.dataChannel.send(data.buffer);
    } else {
      this.dataChannel.send(JSON.stringify(data));
    }
  }

  /**
   * Close the connection.
   */
  destroy() {
    if (this.dataChannel) {
      try { this.dataChannel.close(); } catch (e) { /* ignore */ }
    }
    if (this.pc) {
      try { this.pc.close(); } catch (e) { /* ignore */ }
    }
  }

  /**
   * Check whether an encoded bundle is small enough for standard QR code display.
   * Standard QR Version 40 (L) max binary capacity is ~2,953 bytes.
   * Recommended safe limit for reliable optical camera scanning is <= 2,500 chars.
   * @param {string} encodedBundle
   * @returns {{ safeForQr: boolean, length: number, warning?: string }}
   */
  checkQrSafety(encodedBundle) {
    const len = encodedBundle.length;
    const QR_MAX_RELIABLE_CHARS = 2500;
    if (len > QR_MAX_RELIABLE_CHARS) {
      return {
        safeForQr: false,
        length: len,
        warning: `Bundle length (${len}) exceeds reliable QR threshold (${QR_MAX_RELIABLE_CHARS}). Use copy-paste instead.`,
      };
    }
    return { safeForQr: true, length: len };
  }

  /**
   * Get remote peer's transport ID from an imported bundle.
   * @param {string} encodedBundle
   * @returns {string} hex peer ID
   */
  getRemotePeerId(encodedBundle) {
    const bundle = this._decodeBundle(encodedBundle);
    return bundle.transportPeerId;
  }

  // ---- Internal ----

  _createBundle(type, localDescription) {
    // Collect all gathered ICE candidates from the local description
    const candidates = [];
    const sdpLines = localDescription.sdp.split('\n');
    for (const line of sdpLines) {
      if (line.startsWith('a=candidate:')) {
        candidates.push({
          candidate: line.replace('a=', '').trim(),
          sdpMid: '0',
          sdpMLineIndex: 0,
        });
      }
    }

    const expiry = Date.now() + MANUAL_BUNDLE_EXPIRY_MS;
    const bundleId = randomBytes(16);
    const roomInstHex = transportPeerIdToHex(this.roomInstanceId);
    const bundleIdHex = transportPeerIdToHex(bundleId);

    const bundle = {
      magic: MANUAL_SIGNAL_MAGIC,
      version: MANUAL_SIGNAL_VERSION,
      bundleType: type,
      transportPeerId: this.localPeerId,
      roomInstanceId: roomInstHex,
      bundleId: bundleIdHex,
      created: Date.now(),
      expiry,
    };

    if (this.manualSignalKey) {
      // Encrypt sensitive SDP and candidates with XChaCha20-Poly1305 and canonical binary AAD (Point 14)
      const nonce = randomBytes(24);
      const aad = buildManualBundleAad({
        protocolVersion: 1,
        manualSignalVersion: MANUAL_SIGNAL_VERSION,
        bundleType: type,
        roomInstanceId: this.roomInstanceId,
        senderTransportPeerId: this.transportPeerId,
        expiry,
        bundleId,
      });
      const sensitivePayload = JSON.stringify({
        sdp: { type: localDescription.type, sdp: localDescription.sdp },
        candidates,
      });
      const cipher = xchacha20poly1305(this.manualSignalKey, nonce, aad);
      const ciphertext = cipher.encrypt(new TextEncoder().encode(sensitivePayload));

      bundle.encrypted = true;
      bundle.nonce = transportPeerIdToHex(nonce);
      bundle.ciphertext = _bytesToBase64(ciphertext);
    } else {
      bundle.sdp = { type: localDescription.type, sdp: localDescription.sdp };
      bundle.candidates = candidates;
    }

    return bundle;
  }

  _encodeBundle(bundle) {
    const json = JSON.stringify(bundle);
    // Base64 encode for copy-paste / QR safety
    if (typeof btoa === 'function') {
      return btoa(unescape(encodeURIComponent(json)));
    }
    return Buffer.from(json).toString('base64');
  }

  _decodeBundle(encoded) {
    let json;
    if (typeof atob === 'function') {
      json = decodeURIComponent(escape(atob(encoded)));
    } else {
      json = Buffer.from(encoded, 'base64').toString('utf8');
    }
    return JSON.parse(json);
  }

  _validateBundle(bundle, expectedType) {
    if (bundle.magic !== MANUAL_SIGNAL_MAGIC) {
      throw new Error('Invalid manual signal bundle: wrong magic');
    }
    if (bundle.bundleType !== expectedType) {
      throw new Error(`Expected ${expectedType} bundle, got ${bundle.bundleType}`);
    }
    if (bundle.expiry && Date.now() > bundle.expiry) {
      throw new Error('Manual signal bundle has expired');
    }
    if (bundle.bundleId) {
      if (this.seenBundleIds.has(bundle.bundleId)) {
        throw new Error('Manual signal bundle replay detected');
      }
      this.seenBundleIds.add(bundle.bundleId);
    }

    // If bundle is encrypted, decrypt with canonical AAD
    if (bundle.encrypted) {
      if (!this.manualSignalKey) {
        throw new Error('Manual signal bundle is encrypted, but no manualSignalKey or roomAuthSecret configured');
      }
      const nonce = _hexToBytes(bundle.nonce);
      const ciphertext = _base64ToBytes(bundle.ciphertext);
      const aad = buildManualBundleAad({
        protocolVersion: 1,
        manualSignalVersion: bundle.version || MANUAL_SIGNAL_VERSION,
        bundleType: bundle.bundleType,
        roomInstanceId: bundle.roomInstanceId,
        senderTransportPeerId: bundle.transportPeerId,
        expiry: bundle.expiry,
        bundleId: bundle.bundleId,
      });
      const cipher = xchacha20poly1305(this.manualSignalKey, nonce, aad);
      const decryptedBytes = cipher.decrypt(ciphertext);
      const decryptedJson = JSON.parse(new TextDecoder().decode(decryptedBytes));
      bundle.sdp = decryptedJson.sdp;
      bundle.candidates = decryptedJson.candidates;
    }

    if (!bundle.sdp || !bundle.sdp.sdp) {
      throw new Error('Manual signal bundle missing SDP');
    }
    // Warn about bundle size
    const encoded = JSON.stringify(bundle);
    if (encoded.length > 10000) {
      console.warn(`[ManualSignaling] Bundle is large (${encoded.length} chars). QR encoding may be difficult.`);
    }
  }

  _waitForIceGatheringComplete() {
    return new Promise((resolve, reject) => {
      if (this.pc.iceGatheringState === 'complete') {
        resolve();
        return;
      }

      const timeout = setTimeout(() => {
        console.warn('[ManualSignaling] ICE gathering timeout — using partial candidates');
        resolve();
      }, 30000);

      this.pc.onicegatheringstatechange = () => {
        if (this.pc.iceGatheringState === 'complete') {
          clearTimeout(timeout);
          resolve();
        }
      };
    });
  }

  _bindPcEvents() {
    this.pc.onconnectionstatechange = () => {
      if (this.onConnectionStateChange) {
        this.onConnectionStateChange(this.pc.connectionState);
      }
    };

    this.pc.ontrack = (event) => {
      if (this.onTrack) {
        this.onTrack(event.track, event.streams);
      }
    };
  }

  _bindDcEvents(dc) {
    dc.onopen = () => {
      console.log('[ManualSignaling] DataChannel open');
      if (this.onDataChannelOpen) this.onDataChannelOpen();
    };

    dc.onmessage = (event) => {
      if (this.onMessage) {
        let data;
        if (typeof event.data === 'string') {
          try { data = JSON.parse(event.data); } catch (e) { data = event.data; }
        } else {
          data = new Uint8Array(event.data);
        }
        this.onMessage(data);
      }
    };

    dc.onclose = () => {
      console.log('[ManualSignaling] DataChannel closed');
    };

    dc.onerror = (event) => {
      console.error('[ManualSignaling] DataChannel error:', event);
    };
  }
}

function _hexToBytes(hex) {
  if (typeof hex !== 'string') return new Uint8Array(hex);
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < hex.length; i += 2) {
    bytes[i / 2] = parseInt(hex.substr(i, 2), 16);
  }
  return bytes;
}

function _bytesToBase64(bytes) {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function _base64ToBytes(base64) {
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(base64, 'base64'));
  }
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}
