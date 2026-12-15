import { privacyLog } from '../privacyLog.js';
// ============================================================
// MUVLK Phase 6 — Signaling Client
// WebSocket client for MUVLK self-hosted signaling server.
// Handles room rendezvous, SDP/ICE forwarding, heartbeat.
// ============================================================

import {
  SignalingMessageType,
  VALID_SIGNALING_TYPES,
  REJECTED_APP_MESSAGE_SET,
  SIGNALING_PING_INTERVAL_MS,
  SIGNALING_PONG_TIMEOUT_MS,
  SIGNALING_RECONNECT_BASE_MS,
  SIGNALING_RECONNECT_MAX_MS,
  SignalingSizeLimits,
  getSignalingSizeLimit,
  SIGNALING_PROTOCOL_VERSION,
} from './transportTypes.js';

import {
  generateTransportPeerId,
  transportPeerIdToHex,
  hexToTransportPeerId,
  createSignalSession,
  SignalingReplayGuard,
  encryptSignalingPayload,
  decryptSignalingPayload,
  serializeSignalingEnvelope,
  deserializeSignalingEnvelope,
  deriveSignalingRoot,
  deriveSignalingSessionKey,
  parseOuterHeader,
} from './signalingCrypto.js';
import { randomBytes } from '@noble/hashes/utils.js';
const PRIVATE_SIGNAL_TYPES = new Set([SignalingMessageType.OFFER, SignalingMessageType.ANSWER, SignalingMessageType.ICE_CANDIDATE]);

/**
 * SignalingClient — connects to MUVLK self-hosted signaling server.
 *
 * Responsibilities:
 *   - WebSocket lifecycle (connect, reconnect, heartbeat)
 *   - Room join/leave
 *   - SDP offer/answer forwarding (encrypted)
 *   - ICE candidate forwarding (encrypted)
 *   - TURN credential requests
 *
 * Does NOT:
 *   - Store chat messages
 *   - Relay application-layer messages (Correction #12)
 *   - Verify peer identity
 */
export class SignalingClient {
  /**
   * @param {string} signalingUrl - e.g., 'wss://muvlk.onrender.com/v1'
   * @param {object} options
   * @param {Uint8Array} options.transportPeerId - our ephemeral transport peer ID
   * @param {Uint8Array} options.rendezvousId - derived opaque room ID
   * @param {Uint8Array} [options.signalingKey] - derived encryption key for payloads
   * @param {Uint8Array} [options.signalingRoot] - master signaling root (Point 3)
   * @param {Uint8Array} [options.roomAuthSecret]
   * @param {Uint8Array} [options.roomInstanceId]
   */
  constructor(signalingUrl, options = {}) {
    const target = new URL(signalingUrl);
    if (target.username || target.password || (target.protocol !== 'wss:' && !(target.protocol === 'ws:' && ['localhost', '127.0.0.1', '[::1]'].includes(target.hostname)))) throw new Error('Signaling requires WSS outside local testing');
    this.signalingUrl = signalingUrl;
    this.transportPeerId = options.transportPeerId || generateTransportPeerId();
    this.rendezvousId = options.rendezvousId || randomBytes(32);
    this.signalingRoot = options.signalingRoot || null;
    this.signalingKey = options.signalingKey || null;

    if (options.roomAuthSecret && options.roomInstanceId && !this.signalingRoot) {
      this.signalingRoot = deriveSignalingRoot(options.roomAuthSecret, options.roomInstanceId);
    }

    this.ws = null;
    this.connected = false;
    this.destroyed = false;

    // Signal session state (Correction #4)
    this.signalSession = createSignalSession();
    this.replayGuard = new SignalingReplayGuard();

    // Heartbeat
    this._pingInterval = null;
    this._pongTimeout = null;
    this._lastPong = 0;

    // Reconnect
    this._reconnectAttempt = 0;
    this._reconnectTimer = null;

    // Event callbacks
    this.onConnected = null;           // () => void
    this.onDisconnected = null;        // () => void
    this.onError = null;               // (Error) => void
    this.onPeerJoined = null;          // (peerIdHex) => void
    this.onPeerLeft = null;            // (peerIdHex) => void
    this.onPeerList = null;            // (peerIdHex[]) => void
    this.onOffer = null;               // (fromPeerHex, sdp) => void
    this.onAnswer = null;              // (fromPeerHex, sdp) => void
    this.onIceCandidate = null;        // (fromPeerHex, candidate) => void
    this.onIceComplete = null;         // (fromPeerHex) => void
    this.onRenegotiate = null;         // (fromPeerHex) => void
    this.onIceRestart = null;          // (fromPeerHex) => void
    this.onTurnCredentials = null;     // (credentials) => void
    this.onTurnUnavailable = null;     // (errorMsg) => void — server refused TURN
    this.onSignalingError = null;      // (errorMsg) => void
  }

  /**
   * Connect to the signaling server.
   * @returns {Promise<void>}
   */
  connect() {
    return new Promise((resolve, reject) => {
      if (this.destroyed) {
        reject(new Error('SignalingClient has been destroyed'));
        return;
      }

      try {
        this.ws = new WebSocket(this.signalingUrl);
        this.ws.binaryType = 'arraybuffer';
      } catch (err) {
        reject(err);
        return;
      }

      this.ws.onopen = () => {
        this.connected = true;
        this._reconnectAttempt = 0;
        // Start fresh signal session on each connection
        this.signalSession = createSignalSession();
        this._startHeartbeat();
        if (this.onConnected) this.onConnected();
        resolve();
      };

      this.ws.onmessage = (event) => {
        this._handleMessage(event.data);
      };

      this.ws.onclose = () => {
        this.connected = false;
        this._stopHeartbeat();
        if (this.onDisconnected) this.onDisconnected();
        if (!this.destroyed) {
          this._scheduleReconnect();
        }
      };

      this.ws.onerror = (err) => {
        if (this.onError) this.onError(new Error('WebSocket error'));
        if (!this.connected) {
          reject(new Error('WebSocket connection failed'));
        }
      };
    });
  }

  /**
   * Join a room on the signaling server.
   */
  joinRoom() {
    this._sendControlMessage({
      type: SignalingMessageType.ROOM_JOIN,
      rendezvousId: transportPeerIdToHex(this.rendezvousId),
      peerId: transportPeerIdToHex(this.transportPeerId),
      protocolVersion: SIGNALING_PROTOCOL_VERSION,
    });
  }

  /**
   * Leave the current room.
   */
  leaveRoom() {
    this._sendControlMessage({
      type: SignalingMessageType.ROOM_LEAVE,
      rendezvousId: transportPeerIdToHex(this.rendezvousId),
      peerId: transportPeerIdToHex(this.transportPeerId),
    });
  }

  /**
   * Send an SDP offer to a specific peer.
   * The SDP is encrypted if signalingKey is available.
   *
   * @param {string} toPeerHex - target peer transport ID (hex)
   * @param {RTCSessionDescription} sdp
   */
  sendOffer(toPeerHex, sdp) {
    this._sendSignalingPayload(
      SignalingMessageType.OFFER,
      toPeerHex,
      JSON.stringify({ type: sdp.type, sdp: sdp.sdp })
    );
  }

  /**
   * Send an SDP answer to a specific peer.
   *
   * @param {string} toPeerHex
   * @param {RTCSessionDescription} sdp
   */
  sendAnswer(toPeerHex, sdp) {
    this._sendSignalingPayload(
      SignalingMessageType.ANSWER,
      toPeerHex,
      JSON.stringify({ type: sdp.type, sdp: sdp.sdp })
    );
  }

  /**
   * Send an ICE candidate to a specific peer.
   *
   * @param {string} toPeerHex
   * @param {RTCIceCandidate} candidate
   */
  sendIceCandidate(toPeerHex, candidate) {
    this._sendSignalingPayload(
      SignalingMessageType.ICE_CANDIDATE,
      toPeerHex,
      JSON.stringify({
        candidate: candidate.candidate,
        sdpMid: candidate.sdpMid,
        sdpMLineIndex: candidate.sdpMLineIndex,
        usernameFragment: candidate.usernameFragment,
      })
    );
  }

  /**
   * Signal ICE gathering complete.
   * @param {string} toPeerHex
   */
  sendIceComplete(toPeerHex) {
    this._sendControlMessage({
      type: SignalingMessageType.ICE_COMPLETE,
      rendezvousId: transportPeerIdToHex(this.rendezvousId),
      from: transportPeerIdToHex(this.transportPeerId),
      to: toPeerHex,
    });
  }

  /**
   * Request renegotiation with a peer.
   * @param {string} toPeerHex
   */
  sendRenegotiate(toPeerHex) {
    this._sendControlMessage({
      type: SignalingMessageType.RENEGOTIATE,
      rendezvousId: transportPeerIdToHex(this.rendezvousId),
      from: transportPeerIdToHex(this.transportPeerId),
      to: toPeerHex,
    });
  }

  /**
   * Request ICE restart coordination.
   * @param {string} toPeerHex
   */
  sendIceRestart(toPeerHex) {
    this._sendControlMessage({
      type: SignalingMessageType.ICE_RESTART,
      rendezvousId: transportPeerIdToHex(this.rendezvousId),
      from: transportPeerIdToHex(this.transportPeerId),
      to: toPeerHex,
    });
  }

  /**
   * Request TURN credentials from the signaling server.
   */
  requestTurnCredentials() {
    this._sendControlMessage({
      type: SignalingMessageType.TURN_CREDENTIALS,
      rendezvousId: transportPeerIdToHex(this.rendezvousId),
      peerId: transportPeerIdToHex(this.transportPeerId),
    });
  }

  /**
   * Close the signaling client and clean up.
   */
  destroy() {
    this.destroyed = true;
    this._stopHeartbeat();
    if (this._reconnectTimer) {
      clearTimeout(this._reconnectTimer);
      this._reconnectTimer = null;
    }
    if (this.ws) {
      try {
        this.leaveRoom();
      } catch (e) { /* ignore */ }
      try {
        this.ws.close();
      } catch (e) { /* ignore */ }
      this.ws = null;
    }
    this.connected = false;
    this.replayGuard.clear();
  }

  // ---- Internal: Message Handling ----

  _handleMessage(rawData) {
    try {
      let msg;
      if (rawData instanceof ArrayBuffer) {
        // Binary message — may be encrypted signaling envelope
        const envelope = new Uint8Array(rawData);
        msg = this._decryptIncomingEnvelope(envelope);
      } else {
        // Text/JSON control message
        msg = JSON.parse(rawData);
        if (PRIVATE_SIGNAL_TYPES.has(msg?.type)) throw new Error('Unencrypted SDP/ICE signaling rejected');
      }

      if (!msg || !msg.type) return;

      // Reject application message types (Correction #12)
      if (REJECTED_APP_MESSAGE_SET.has(msg.type)) {
        privacyLog.warn('[Signaling] Rejected application message type from server:', msg.type);
        return;
      }

      // Validate message type
      if (!VALID_SIGNALING_TYPES.has(msg.type)) {
        privacyLog.warn('[Signaling] Unknown message type:', msg.type);
        return;
      }

      switch (msg.type) {
        case SignalingMessageType.PEER_LIST:
          if (this.onPeerList && Array.isArray(msg.peers)) {
            this.onPeerList(msg.peers);
          }
          break;

        case SignalingMessageType.ROOM_JOIN:
          if (this.onPeerJoined && msg.peerId) {
            this.onPeerJoined(msg.peerId);
          }
          break;

        case SignalingMessageType.ROOM_LEAVE:
          if (this.onPeerLeft && msg.peerId) {
            this.onPeerLeft(msg.peerId);
          }
          break;

        case SignalingMessageType.OFFER:
          if (this.onOffer && msg.from && msg.payload) {
            this.onOffer(msg.from, JSON.parse(msg.payload));
          }
          break;

        case SignalingMessageType.ANSWER:
          if (this.onAnswer && msg.from && msg.payload) {
            this.onAnswer(msg.from, JSON.parse(msg.payload));
          }
          break;

        case SignalingMessageType.ICE_CANDIDATE:
          if (this.onIceCandidate && msg.from && msg.payload) {
            this.onIceCandidate(msg.from, JSON.parse(msg.payload));
          }
          break;

        case SignalingMessageType.ICE_COMPLETE:
          if (this.onIceComplete && msg.from) {
            this.onIceComplete(msg.from);
          }
          break;

        case SignalingMessageType.RENEGOTIATE:
          if (this.onRenegotiate && msg.from) {
            this.onRenegotiate(msg.from);
          }
          break;

        case SignalingMessageType.ICE_RESTART:
          if (this.onIceRestart && msg.from) {
            this.onIceRestart(msg.from);
          }
          break;

        case SignalingMessageType.TURN_CREDENTIALS:
          if (this.onTurnCredentials && msg.credentials) {
            this.onTurnCredentials(msg.credentials);
          }
          break;

        case SignalingMessageType.PONG:
          this._lastPong = Date.now();
          if (this._pongTimeout) {
            clearTimeout(this._pongTimeout);
            this._pongTimeout = null;
          }
          break;

        case SignalingMessageType.ERROR:
          if (msg.message && /turn credential|credential limit|credential service/i.test(msg.message)) {
            if (/not configured/i.test(msg.message)) {
              privacyLog.warn('[Signaling] TURN is not configured on the signaling server: peers on different networks may not connect (set TURN_HOST and TURN_SHARED_SECRET)');
            } else {
              privacyLog.warn('[Signaling] TURN credentials refused:', msg.message);
            }
            if (this.onTurnUnavailable) this.onTurnUnavailable(msg.message);
          } else {
            privacyLog.error('[Signaling] Server error:', msg.message);
          }
          if (this.onSignalingError) this.onSignalingError(msg.message);
          break;

        default:
          break;
      }
    } catch (err) {
      privacyLog.error('[Signaling] Message handling error:', err.message);
    }
  }

  /**
   * Send a plaintext control message (non-sensitive routing).
   * @param {object} msg
   */
  _sendControlMessage(msg) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;

    const serialized = JSON.stringify(msg);
    // Enforce per-type size limit (Correction #5)
    const limit = getSignalingSizeLimit(msg.type);
    if (serialized.length > limit) {
      throw new Error(`Signaling control message exceeds size limit: ${serialized.length} > ${limit}`);
    }
    if (serialized.length > SignalingSizeLimits.ABSOLUTE_MAX_BYTES) {
      throw new Error(`Signaling message exceeds absolute maximum: ${serialized.length}`);
    }

    this.ws.send(serialized);
  }

  /**
   * Send a sensitive signaling payload (encrypted if key available).
   * @param {string} messageType
   * @param {string} toPeerHex
   * @param {string} payloadJson
   */
  _sendSignalingPayload(messageType, toPeerHex, payloadJson) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;

    // Enforce per-type size limit BEFORE encryption (Correction #5)
    const limit = getSignalingSizeLimit(messageType);
    if (payloadJson.length > limit) {
      throw new Error(`Signaling ${messageType} payload exceeds size limit: ${payloadJson.length} > ${limit}`);
    }

    const keyToUse = this.signalingRoot
      ? deriveSignalingSessionKey(
          this.signalingRoot,
          this.signalSession.signalSessionId,
          this.transportPeerId,
          SIGNALING_PROTOCOL_VERSION,
          1
        )
      : this.signalingKey;

    if (keyToUse) {
      // Encrypted path: SDP/ICE encrypted with XChaCha20-Poly1305
      const plaintext = new TextEncoder().encode(payloadJson);
      const recipientPeerId = hexToTransportPeerId(toPeerHex);
      const expiry = Math.floor(Date.now() / 1000) + 300; // 5 min expiry

      const headerFields = {
        protocolVersion: SIGNALING_PROTOCOL_VERSION,
        signalingVersion: 1,
        rendezvousId: this.rendezvousId,
        senderTransportPeerId: this.transportPeerId,
        recipientTransportPeerId: recipientPeerId,
        messageType,
        signalSessionId: this.signalSession.signalSessionId,
        expiry,
      };

      const { outerHeader, nonce, ciphertext } = encryptSignalingPayload(
        plaintext,
        keyToUse,
        headerFields,
        this.signalSession
      );

      const envelope = serializeSignalingEnvelope(outerHeader, nonce, ciphertext);

      // Check absolute limit
      if (envelope.length > SignalingSizeLimits.ABSOLUTE_MAX_BYTES) {
        throw new Error(`Encrypted signaling envelope exceeds absolute maximum: ${envelope.length}`);
      }

      // Send as binary
      this.ws.send(envelope.buffer);
    } else {
      throw new Error('A secret signaling encryption key is required');
    }
  }

  /**
   * Decrypt an incoming binary signaling envelope.
   * @param {Uint8Array} envelope
   * @returns {object} parsed message
   */
  _decryptIncomingEnvelope(envelope) {
    const { outerHeader, nonce, ciphertext } = deserializeSignalingEnvelope(envelope);
    const parsed = parseOuterHeader(outerHeader);
    if (transportPeerIdToHex(parsed.rendezvousId) !== transportPeerIdToHex(this.rendezvousId) || transportPeerIdToHex(parsed.recipientTransportPeerId) !== transportPeerIdToHex(this.transportPeerId)) throw new Error('Signaling room or recipient mismatch');

    // Derive sender's generation-specific session key (Point 3)
    const sessionKey = this.signalingRoot
      ? deriveSignalingSessionKey(
          this.signalingRoot,
          parsed.signalSessionId,
          parsed.senderTransportPeerId,
          parsed.protocolVersion,
          parsed.signalingVersion
        )
      : this.signalingKey;

    if (!sessionKey) {
      throw new Error('Received encrypted signaling envelope but no signalingKey/signalingRoot configured');
    }

    // Decrypt with canonical AAD and deterministic nonce validation (Point 4)
    const plaintext = decryptSignalingPayload(ciphertext, sessionKey, outerHeader, nonce);

    // Replay check (Correction #4 & Point 3)
    const valid = this.replayGuard.check(
      parsed.senderTransportPeerId,
      parsed.signalSessionId,
      parsed.sessionNoncePrefix,
      parsed.sequenceNumber,
      parsed.expiry
    );
    if (!valid) {
      throw new Error('Signaling replay/expired/superseded message rejected');
    }

    const payloadStr = new TextDecoder().decode(plaintext);

    return {
      type: parsed.messageType,
      from: transportPeerIdToHex(parsed.senderTransportPeerId),
      payload: payloadStr,
    };
  }

  // ---- Heartbeat ----

  _startHeartbeat() {
    this._stopHeartbeat();
    this._pingInterval = setInterval(() => {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this._sendControlMessage({ type: SignalingMessageType.PING });

        // Set pong timeout
        this._pongTimeout = setTimeout(() => {
          privacyLog.warn('[Signaling] Pong timeout — connection may be dead');
          if (this.ws) {
            try { this.ws.close(); } catch (e) { /* ignore */ }
          }
        }, SIGNALING_PONG_TIMEOUT_MS);
      }
    }, SIGNALING_PING_INTERVAL_MS);
  }

  _stopHeartbeat() {
    if (this._pingInterval) {
      clearInterval(this._pingInterval);
      this._pingInterval = null;
    }
    if (this._pongTimeout) {
      clearTimeout(this._pongTimeout);
      this._pongTimeout = null;
    }
  }

  // ---- Reconnect ----

  _scheduleReconnect() {
    if (this.destroyed) return;

    const delay = Math.min(
      SIGNALING_RECONNECT_BASE_MS * Math.pow(2, this._reconnectAttempt),
      SIGNALING_RECONNECT_MAX_MS
    );
    this._reconnectAttempt++;

    privacyLog.log(`[Signaling] Reconnecting in ${delay}ms (attempt ${this._reconnectAttempt})...`);

    this._reconnectTimer = setTimeout(async () => {
      if (this.destroyed) return;
      try {
        await this.connect();
        // Re-join room after reconnect
        this.joinRoom();
      } catch (err) {
        privacyLog.error('[Signaling] Reconnect failed:', err.message);
        this._scheduleReconnect();
      }
    }, delay);
  }
}

// ---- Internal Helpers ----

function _bytesToHex(bytes) {
  return Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join('');
}

function _hexToBytes(hex) {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < hex.length; i += 2) {
    bytes[i / 2] = parseInt(hex.substr(i, 2), 16);
  }
  return bytes;
}
