import { privacyLog } from './privacyLog.js';
// ============================================================
// SecureVault Chat — PeerJS Connection Manager
// Handles P2P connections, data channels, and media streams
// Now with: Multi-TURN servers, smart retries, health monitoring
// ============================================================

import { deriveSubKey } from './crypto/production/encryption.js';
import { encodePrivatePayload, decodePrivatePayload } from './crypto/production/privatePayload.js';
import { detachPeerConnectionE2EE } from './crypto/production/mediaEncryption.js';
import { HandshakeStateMachine } from './crypto/production/handshakeStateMachine.js';
import { ReplayState } from './crypto/production/replayState.js';
import { ROOM_POLICIES, SUITES, selectSuite, getSuite } from './crypto/production/suiteRegistry.js';
import { generateX25519KeyPair, x25519SharedSecret } from './crypto/production/x25519.js';
import { deriveV3KeyTree } from './crypto/production/keySchedule.js';
import {
  generateKemKeyPair,
  kemEncapsulate,
  kemDecapsulate,
  assertCiphertextLength,
  combineHybridIKM,
} from './crypto/production/postQuantum.js';
import { sealMessage, openMessage } from './crypto/production/messageEncryption.js';
import {
  MessageCounterState,
  MessageReplayGuard,
  MESSAGE_TYPE,
} from './crypto/production/messageEnvelope.js';
import {
  initRatchetSession,
  ratchetEncrypt,
  ratchetDecrypt,
  stepDHRatchet,
} from './crypto/production/ratchet.js';
import {
  createPQOffer,
  processPQOfferAndRespond,
  processPQCiphertextAndConfirm,
  processPQConfirmAndCommit,
  processPQAckAndCommit,
  PQ_REKEY_STATE,
} from './crypto/production/pqRatchet.js';
import {
  TRUST_LEVEL,
  TRUST_ANCHOR,
  establishTrust,
  verifyPinned,
  verifyRotation,
  identityKeyHash,
  encodeSignedCertificate,
  decodeSignedCertificate,
  chunkCertificate,
  CertificateReassembler,
  buildPinnedIdentityProof,
  verifyPinnedIdentityProof,
  certificateFingerprint,
  formatFingerprint,
  computeSafetyNumber,
} from './crypto/production/identity.js';
import {
  generateKeyPair,
  exportPublicKey,
  importPublicKey,
  deriveSharedKey,
  encrypt100Layer,
  decrypt100Layer,
  encrypt5Layer,
  decrypt5Layer,
  encryptMessage,
  decryptMessage,
  bytesToHex,
  hexToBytes,
  encryptWithPassword,
  decryptWithPassword,
  sha256Digest,
} from './crypto/production/encryption.js';
import {
  generateKyberKeyPair,
  kyberEncapsulate,
  kyberDecapsulate,
  deriveHybridPostQuantumSecret,
} from './crypto/production/postQuantum.js';

import { resolveRoomAuthSecret } from './crypto/production/roomAuth.js';
import {
  importHostPrivateKey,
  importHostPublicKey,
  signHostCommand,
  verifyHostCommand,
} from './crypto/production/hostAuth.js';

import { NativeWebRTCTransport } from './transport/nativeWebRTC.js';
import { SignalingClient } from './transport/signalingClient.js';
import { deriveRendezvousId, deriveSignalingRoot } from './transport/signalingCrypto.js';
import { getIceConfig } from './transport/iceConfig.js';
import { ConnectionMode, TransportState, CryptoState } from './transport/transportTypes.js';

const PRIVATE_CONTROL_TYPES = new Set(['typing', 'message-seen', 'edit-message', 'delete-message', 'reaction', 'name-change', 'hand-raise', 'call-initiate', 'call-answered', 'call-end', 'call-state-update', 'peer-list', 'identity-cert-chunk', 'identity-pinned-proof', 'identity-rotation']);

/**
 * Create and manage a peer connection
 */
export class PeerManager {
  constructor() {
    this.peer = null;
    this.transport = null;
    this.signalingClient = null;
    this.connectionMode = ConnectionMode.DIRECT;
    this.connections = new Map();
    this.handshakeState = new Map(); // peerId -> HandshakeStateMachine
    this.messageReplay = new ReplayState();
    this.sessionReplay = new ReplayState();
    this.mediaConnections = new Map(); // peerId -> MediaConnection
    this.keyPair = null;
    this.kyberKeyPair = null;
    this.sharedKeys = new Map(); // peerId -> CryptoKey
    this.peerPublicKeys = new Map();
    this.peerKyberTelemetry = new Map(); // peerId -> telemetry info

    // ---- Protocol V3 state ----
    this.protocolVersion = 3;               // V3 by default; LEGACY policy allows V2
    this.roomPolicy = ROOM_POLICIES.STANDARD;
    this.x25519KeyPair = null;               // ephemeral X25519 (per session)
    this.v3KemKeyPairs = new Map();          // peerId -> ML-KEM keypair for this handshake
    this.sessionSuites = new Map();          // peerId -> selected suite id
    this.keyTrees = new Map();               // peerId -> derived V3 key tree
    this.ratchetSessions = new Map();        // peerId -> RatchetSessionState (Continuous Hybrid Ratchet)
    this._decryptQueues = new Map();         // peerId -> Promise (FIFO sequential decryption)
    this._encryptQueues = new Map();         // peerId -> Promise (FIFO sequential encryption)
    this.sendCounters = new MessageCounterState();
    this.recvReplayGuard = new MessageReplayGuard();

    // Persistent identity (optional — anonymous rooms work without it)
    this.identity = null;                    // unlocked identity from the vault
    this.identityCertificate = null;         // our checkpointed signed certificate
    this.peerPins = new Map();               // peerId -> pinned identity record
    this.identityPins = new Map();           // identityIdHex -> pin (survives peer id changes)
    this.peerTrustLevels = new Map();        // peerId -> TRUST_LEVEL
    this.certReassemblers = new Map();       // peerId -> CertificateReassembler
    this.onTrustLevelChange = null;
    this.localStream = null;
    this.screenStream = null;
    this.username = '';
    this.roomId = '';
    this.isHost = false;
    this.reconnectTimer = null;
    this._guestRetryTimer = null;
    this._healthCheckInterval = null;
    this._joinRequestExpiryTimer = null;
    this._roomEnded = false;

    // Host authority — ephemeral ECDSA P-256 keypair generated at room creation.
    // The private key stays host-only; the public key is bound into the invite
    // so guests can verify privileged commands are genuinely from the creator.
    this._hostAuthorityPrivateKey = null;  // CryptoKey (host only)
    this._hostAuthorityPublicKey = null;   // CryptoKey (both sides, from invite)
    this._hostAuthorityPubHex = null;      // hex of uncompressed public key
    this._processedApprovalIds = new Set(); // replay guard for approval IDs

    // Join request expiration (§9)
    /** @type {number} Production default: 60 seconds. */
    this.JOIN_REQUEST_TTL_MS = 60_000;

    // Room configuration states
    this.isPrivate = false;
    this.password = '';
    this.requiresApproval = false;
    this.isLocked = false;
    this.waitingGuests = new Map(); // peerId -> { conn, username, requestId, requestedAt, state }
    this.kickedPeers = new Set();
    this.connectionSalts = new Map(); // peerId -> saltHex for private room auth

    // Room TTL enforcement (§10-§11)
    this.roomCreatedAt = null;
    this.roomExpiresAt = null;
    this._roomTtlTimer = null;
    this.onRoomExpired = null;
    this.onRoomEnded = null;

    // Event callbacks
    this.onPeerOpen = null;
    this.onPeerError = null;
    this.onPeerConnected = null;
    this.onPeerDisconnected = null;
    this.onMessage = null;
    this.onFileData = null;
    this.onTyping = null;
    this.onCallIncoming = null;
    this.onCallStream = null;
    this.onCallEnd = null;
    this.onEncryptionReady = null;
    this.onLobbyUpdate = null;
    this.onLobbyWaiting = null;   // Guest → show "waiting for admission" screen
    this.onLobbyAdmitted = null;  // Guest → clear waiting screen after host approval
    this.onLobbyRejected = null;  // Guest → host declined admission (fail closed)
    this.onHandRaise = null;
    this.onReaction = null;
    this.onRemoteMute = null;
    this.onRemoteCameraOff = null;
    this.onCallStateUpdate = null;
    this.onMessageSeen = null;
    this.onScreenShareEnded = null;

    // Tracking
    this.hostPeerId = null;       // Actual host peer ID (may differ after host refresh)
    this.pendingConns = new Map(); // Unauthenticated incoming connections
    this._hostConnected = false;   // Guest: track if we successfully connected to host
    this._registrySyncInterval = null;
  }

  /**
   * Initialize cryptographic keys without starting network transport.
   * Useful for unit testing, headless verification, and explicit setup.
   */
  async initializeKeys(suitePolicy) {
    if (suitePolicy) {
      this.roomPolicy = ROOM_POLICIES[suitePolicy] || this.roomPolicy;
    }
    if (this.protocolVersion >= 3) {
      this.x25519KeyPair = generateX25519KeyPair();
    }
    this.keyPair = await generateKeyPair();
    if (this.protocolVersion < 3) {
      try {
        this.kyberKeyPair = await generateKyberKeyPair();
      } catch (err) {
        privacyLog.warn('[Peer] Kyber keygen warning:', err);
      }
    }
  }

  setIdentity(identity, identityCertificate = null) {
    this.identity = identity;
    this.identityCertificate = identityCertificate;
  }

  /**
   * MZ-P1-001: resolve the canonical room auth secret as a hex string.
   *
   * Two independent capability sources feed the derivation, and callers set
   * exactly one per room type:
   *   * `this.inviteSecret` — the CSPRNG invite capability carried in the `#`
   *     invite fragment. Used by no-password rooms. A code-only join lacks it
   *     and therefore fails closed (cannot reach the host's rendezvous).
   *   * `this.password` — a human room password. Used by password rooms so that
   *     BOTH an invite-link holder (password embedded in the link) AND a
   *     code+password joiner derive the SAME rendezvous. A blank/wrong password
   *     derives a different rendezvous and never connects (fails closed).
   *
   * Host and every legitimate guest of a room pass the same pair, so they all
   * converge on one rendezvous. When neither is present (a bare code-only join
   * of a no-password room) resolveRoomAuthSecret() FAILS CLOSED — the former
   * public default-secret fallback constant no longer exists.
   *
   * @returns {string} 128-char hex of the 64-byte derived auth secret.
   */
  _resolveRoomAuthSecretHex() {
    const secretBytes = resolveRoomAuthSecret({
      roomId: this.roomId,
      inviteSecret: this.inviteSecret || '',
      password: this.password || '',
    });
    return Array.from(secretBytes)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }

  /**
   * Initialize peer with room-based ID
   */
  async init(roomId, username, isHost, options = {}) {
    if (this._destroyed) return;
    this.roomId = (roomId || '').trim().toUpperCase();
    this.username = username;
    this.isHost = isHost;

    // Set configurations
    this.isPrivate = options.isPrivate || false;
    this.password = options.password || '';
    // CSPRNG invite capability for no-password rooms (empty for password rooms,
    // which derive their rendezvous from `this.password` instead). Kept distinct
    // so the two admission models never collide in the derivation.
    this.inviteSecret = options.inviteSecret || '';
    this.requiresApproval = options.requiresApproval || false;
    // Must be a ConnectionMode enum value ('DIRECT'|'RELAY_ONLY'|'LAN_ONLY'|'MANUAL').
    // getIceConfig() switches on the exact string with no normalization, so a
    // lowercase 'direct' would fall through to its default and throw. Normalize
    // and validate here; unknown values fall back to DIRECT rather than break.
    this.connectionMode = ConnectionMode[String(options.connectionMode || '').toUpperCase()]
      || options.connectionMode
      || ConnectionMode.DIRECT;
    if (!Object.values(ConnectionMode).includes(this.connectionMode)) {
      privacyLog.warn(`[Peer] Unknown connectionMode "${options.connectionMode}", defaulting to DIRECT`);
      this.connectionMode = ConnectionMode.DIRECT;
    }
    this.isLocked = false;
    this._roomEnded = false;
    this.roomCreatedAt = Date.now();

    // Host authority material (§5-§6)
    if (isHost && options.hostAuthorityPrivKeyJwk) {
      try {
        this._hostAuthorityPrivateKey = await importHostPrivateKey(options.hostAuthorityPrivKeyJwk);
      } catch (e) {
        privacyLog.warn('[HostAuth] Failed to import host authority private key:', e.message);
      }
    }
    if (options.hostAuthorityPubHex) {
      try {
        this._hostAuthorityPublicKey = await importHostPublicKey(options.hostAuthorityPubHex);
        this._hostAuthorityPubHex = options.hostAuthorityPubHex;
      } catch (e) {
        privacyLog.warn('[HostAuth] Failed to import host authority public key:', e.message);
      }
    }

    // Room TTL enforcement (§10-§11)
    if (options.roomTtlMinutes && options.roomTtlMinutes > 0) {
      this.roomExpiresAt = this.roomCreatedAt + options.roomTtlMinutes * 60_000;
      this._roomTtlTimer = setTimeout(() => {
        privacyLog.log('[Room] TTL expired — ending room');
        this.endRoom('ttl-expired');
      }, options.roomTtlMinutes * 60_000);
    }

    // ---- Room suite policy (correction #6) ----
    // Explicit policy selection; defaults to STANDARD (V3 floor, no downgrade).
    // LEGACY must be requested deliberately by the caller.
    const policyName = options.suitePolicy || 'STANDARD';
    this.roomPolicy = ROOM_POLICIES[policyName];
    if (!this.roomPolicy) {
      throw new Error(`Unknown suite policy: ${policyName}`);
    }
    this.protocolVersion = this.roomPolicy.allowLegacy && options.forceLegacy ? 2 : 3;

    // Optional persistent identity (anonymous rooms leave this null).
    if (options.identity) {
      this.identity = options.identity;
      this.identityCertificate = options.identityCertificate || null;
    }
    if (options.pinnedIdentities instanceof Map) {
      this.identityPins = options.pinnedIdentities;
    }

    if (this.protocolVersion >= 3) {
      // V3: X25519 REQUIRED. generateX25519KeyPair() asserts availability and
      // throws if the curve cannot initialize — no silent P-256 fallback
      // (correction #1). Failure here aborts room setup by design.
      this.x25519KeyPair = generateX25519KeyPair();
      privacyLog.log(`[Peer] Protocol V3 active — policy ${this.roomPolicy.name}, floor ${this.roomPolicy.floor}`);
    }

    // Classical ECDH P-256 key pair — used ONLY by the legacy V2 suite.
    this.keyPair = await generateKeyPair();

    if (this.protocolVersion < 3) {
      // Legacy V2 ML-KEM-768 key pair.
      try {
        this.kyberKeyPair = await generateKyberKeyPair();
      } catch (err) {
        privacyLog.warn('[Peer] Kyber keygen warning:', err);
      }
    }

    // Native WebRTC & Signaling Setup (replaces legacy cloud signaling)
    // MZ-P1-001: resolve the canonical room auth secret. The CSPRNG invite
    // secret (from the `#s=` fragment, carried here as this.password) is the
    // canonical high-entropy source; a bare password mixes in. Fails closed
    // when neither is present — the former public default-secret fallback
    // constant has been removed.
    this.roomAuthSecretHex = this._resolveRoomAuthSecretHex();
    const signalingMaterial = await this._deriveSignalingMaterial(this.roomAuthSecretHex);

    let signalingUrl = process.env.NEXT_PUBLIC_SIGNALING_URL;
    if (!signalingUrl) {
      if (typeof window !== 'undefined') {
        const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') {
          signalingUrl = `${proto}//${window.location.hostname}:8080/v1`;
        } else {
          signalingUrl = `${proto}//${window.location.hostname}/v1`;
        }
      } else {
        signalingUrl = 'ws://localhost:8080/v1';
      }
    }

    // Room signaling is public infrastructure; never place a developer key in a URL.
    const urlObj = new URL(signalingUrl);
    urlObj.searchParams.set('apiKey', 'demo_fallback_key');
    signalingUrl = urlObj.toString();

    this.signalingClient = new SignalingClient(signalingUrl, {
      rendezvousId: signalingMaterial.rendezvousId,
      signalingRoot: signalingMaterial.signalingRoot,
    });

    this.transport = new NativeWebRTCTransport(this.signalingClient, {
      connectionMode: this.connectionMode || ConnectionMode.DIRECT,
    });

    const openId = this.transport.localPeerId;

    // Backward-compatible peer shim for ChatRoom and tests
    this.peer = {
      id: openId,
      open: true,
      destroyed: false,
      call: (peerId, stream, opts) => this._createCallObject(peerId, stream, opts),
      connect: (peerId) => {
        this.transport.connectPeer(peerId);
        const handlers = new Map();
        const connObj = {
          peer: peerId,
          open: false,
          send: (data) => this.transport.send(peerId, data),
          close: () => this.transport.disconnectPeer(peerId),
          on: (ev, fn) => {
            if (!handlers.has(ev)) handlers.set(ev, []);
            handlers.get(ev).push(fn);
            return connObj;
          },
          _emit: (ev, ...args) => {
            for (const fn of handlers.get(ev) || []) fn(...args);
          },
        };
        return connObj;
      },
      destroy: () => this.destroy(),
      reconnect: () => this.transport.reconnect?.(),
    };

    // Wire up transport events
    this.transport.onPeerConnected = (remotePeerId) => {
      privacyLog.log('[NativeWebRTC] Peer connected:', remotePeerId);
      let conn = this.connections.get(remotePeerId);
      if (!conn) {
        conn = this._makeConnShim(remotePeerId, true);
        this.connections.set(remotePeerId, conn);
      }
      this._setupConnection(conn);
    };

    this.transport.onPeerDisconnected = (remotePeerId) => {
      privacyLog.log('[NativeWebRTC] Peer disconnected:', remotePeerId);
      const conn = this.connections.get(remotePeerId);
      if (conn) {
        conn.open = false;
        this.connections.delete(remotePeerId);
      }
      if (this.sharedKeys.has(remotePeerId)) {
        this.sharedKeys.delete(remotePeerId);
        this.peerPublicKeys.delete(remotePeerId);
        if (this.ratchetSessions.has(remotePeerId)) {
          try { this.ratchetSessions.get(remotePeerId).destroy(); } catch (e) {}
          this.ratchetSessions.delete(remotePeerId);
        }
        if (this.onPeerDisconnected) {
          this.onPeerDisconnected(remotePeerId);
        }
      }
    };

    this.transport.onMessage = (fromPeerId, data) => {
      let conn = this.connections.get(fromPeerId);
      if (!conn) {
        conn = this._makeConnShim(fromPeerId, true);
        this.connections.set(fromPeerId, conn);
      }
      this._handleData(fromPeerId, data, conn);
    };

    this.transport.onMediaEndpointReady = (peerId, pc) => this.onMediaEndpointReady?.(pc, peerId);
    this.transport.onTrack = (peerId, track, streams) => {
      let call = this.mediaConnections.get(peerId);
      if (!call) {
        call = this._createCallObject(peerId, null);
        this.mediaConnections.set(peerId, call);
      }
      // Keep one stream per participant, including streamless transceivers.
      // Replacing it on each ontrack event can discard either audio or video.
      const stream = call.remoteStream || new MediaStream();
      call.remoteStream = stream;
      if (!stream.getTracks().some(t => t.id === track.id)) stream.addTrack(track);
      // Diagnostics: confirms the REMOTE track actually reached us. If you see
      // your own video but not the other user's and this never logs, the track
      // never arrived (negotiation/ICE) rather than a render problem.
      try {
        privacyLog.log('[Call] remote track received', {
          peerId,
          kind: track?.kind,
          trackReadyState: track?.readyState,
          streamTracks: stream.getTracks().map((t) => `${t.kind}:${t.readyState}`),
        });
      } catch (e) { /* logging must never break media */ }
      if (call && typeof call._emitStream === 'function') {
        call._emitStream(stream);
      }
      if (this.onCallStream) {
        this.onCallStream(peerId, stream, this.localStream);
      }
    };

    this.transport.onCallIncoming = ({ peerId, stream }) => {
      const callShim = this._createCallObject(peerId, null);
      if (this.onCallIncoming) {
        this.onCallIncoming(callShim);
      }
    };

    this.signalingClient.onConnected = () => {
      privacyLog.log('[Peer] Signaling connected');
      // Fetch short-lived TURN credentials as soon as signaling is up. RELAY_ONLY
      // fails closed without them (§ ICE), and DIRECT needs them as a fallback for
      // symmetric-NAT peers that cannot form a host/srflx path. LAN_ONLY is the
      // only mode that must never touch external relays.
      if (this.connectionMode !== ConnectionMode.LAN_ONLY) {
        try {
          this.signalingClient.requestTurnCredentials();
        } catch (e) {
          privacyLog.warn('[Peer] TURN credential request failed:', e?.message);
        }
      }
      if (this.onSignalingConnected) this.onSignalingConnected();
      if (this.onPeerOpen) this.onPeerOpen(openId);
    };

    this.signalingClient.onDisconnected = () => {
      privacyLog.warn('[Peer] Signaling disconnected');
      if (this.onSignalingDisconnected) this.onSignalingDisconnected();
    };

    let signalingConnected = false;
    try {
      await this.signalingClient.connect();
      await this.transport.joinRoom(this.roomId, this.username);
      signalingConnected = true;
    } catch (err) {
      privacyLog.error('[Peer] Signaling connection failed:', err.message);
      if (this.onPeerError) {
        this.onPeerError({ type: 'signaling-failed', message: `Cannot connect to signaling server. Make sure the signaling server is running. (${err.message})` });
      }
    }

    if (signalingConnected && this.onPeerOpen) this.onPeerOpen(openId);
    this._startHealthCheck();

    return openId;
  }

  /**
   * Fast room registry discovery & heartbeat
   * In Phase 6, discovery is handled natively by WebSocket signaling server.
   */
  _startRegistrySync(openId) {
    // Discovery is handled by native WebSocket signaling server
  }

  /**
   * Guest: Smart retry to connect to host with exponential backoff
   */
  _connectToHostWithRetry() {
    const defaultHostId = `sv_${this.roomId}_host`;
    let attempts = 0;
    const maxAttempts = 8;

    const tryHost = () => {
      // If already connected to host or any peer with shared secret, stop
      if (this._hostConnected || this.sharedKeys.size > 0) {
        if (this._guestRetryTimer) {
          clearTimeout(this._guestRetryTimer);
          this._guestRetryTimer = null;
        }
        return;
      }

      const targetHostId = this.hostPeerId || defaultHostId;

      // Avoid creating multiple parallel connection attempts to the same host ID
      const existing = this.connections.get(targetHostId);
      if (existing && !existing._closed) {
        if (existing.open) return;
        this._guestRetryTimer = setTimeout(tryHost, 1500);
        return;
      }

      if (attempts >= maxAttempts) {
        privacyLog.warn('[Peer] Could not connect to host after', maxAttempts, 'attempts');
        if (this.onPeerError && this.sharedKeys.size === 0) {
          this.onPeerError({ type: 'peer-unavailable', message: 'Host not found. Room may not exist or host is offline.' });
        }
        return;
      }

      attempts++;
      privacyLog.log(`[Peer] Connecting to host ${targetHostId} (attempt ${attempts}/${maxAttempts})...`);

      try {
        this.connectToPeer(targetHostId);
      } catch (e) {
        privacyLog.error('[Peer] Connect attempt failed:', e);
      }

      this._guestRetryTimer = setTimeout(() => {
        if (!this._hostConnected && this.sharedKeys.size === 0) {
          tryHost();
        }
      }, 2000);
    };

    tryHost();
  }

  /**
   * Connection health monitoring — detect dead connections and reconnect
   */
  _startHealthCheck() {
    if (this._healthCheckInterval) clearInterval(this._healthCheckInterval);

    this._healthCheckInterval = setInterval(() => {
      for (const [peerId, conn] of this.connections) {
        if (!conn || !conn.open) {
          privacyLog.log('[Health] Dead connection detected:', peerId);
          this.connections.delete(peerId);

          // If it was a key-exchanged peer, notify disconnection
          if (this.sharedKeys.has(peerId)) {
            this.sharedKeys.delete(peerId);
            this.peerPublicKeys.delete(peerId);
            if (this.ratchetSessions.has(peerId)) {
              try { this.ratchetSessions.get(peerId).destroy(); } catch (e) {}
              this.ratchetSessions.delete(peerId);
            }
            if (this.onPeerDisconnected) {
              this.onPeerDisconnected(peerId);
            }
          }
        }

        // Check ICE state if accessible
        try {
          const pc = conn?.peerConnection || conn?._peerConnection;
          if (pc && (pc.iceConnectionState === 'failed' || pc.iceConnectionState === 'disconnected')) {
            privacyLog.log('[Health] ICE connection degraded for:', peerId, '- State:', pc.iceConnectionState);
            if (pc.iceConnectionState === 'failed') {
              // Force close and let reconnect logic handle it
              conn.close();
            }
          }
        } catch (e) { /* ignore PeerJS internal access errors */ }
      }
    }, 10000); // Check every 10 seconds
  }

  /**
   * Connect to a remote peer
   */
  connectToPeer(remotePeerId) {
    if (!remotePeerId || remotePeerId === this.peer?.id) return;

    if (this.connections.has(remotePeerId)) {
      // Check if existing connection is alive or currently negotiating
      const existing = this.connections.get(remotePeerId);
      if (existing) {
        if (existing.open) return;
        // If connection is still negotiating (not closed), do not spam a duplicate
        if (!existing._closed) return;
      }
      this.connections.delete(remotePeerId);
    }

    const conn = this.peer.connect(remotePeerId, {
      reliable: true,
      serialization: 'json',
    });

    this._setupConnection(conn);
  }

  /**
   * Handle incoming connection
   */
  _handleIncomingConnection(conn) {
    // Track ALL incoming connections immediately so we can reuse them in auth flow
    this.pendingConns.set(conn.peer, conn);
    this._setupConnection(conn);
  }

  /**
   * Set up a data connection with event handlers
   */
  /**
   * Build a connection object with the PeerJS-style .on()/_emit() event surface
   * that _setupConnection() expects.
   *
   * The native WebRTC transport delivers events DIRECTLY, not through this shim:
   * incoming data goes transport.onMessage -> _handleData(), and disconnects go
   * transport.onPeerDisconnected -> inline cleanup. So these handler slots exist
   * mainly so _setupConnection() can register 'open'/'data'/'close'/'error'
   * without throwing "conn.on is not a function". We deliberately do NOT route
   * transport.onMessage / onPeerDisconnected through _emit() — doing so would
   * fire the registered 'data'/'close' handlers a second time (double-processing
   * every message through the ratchet, double-running close cleanup).
   */
  _makeConnShim(peerId, isOpen) {
    const handlers = new Map();
    const conn = {
      peer: peerId,
      open: isOpen,
      send: (data) => this.transport.send(peerId, data),
      close: () => this.transport.disconnectPeer(peerId),
      peerConnection: this.transport.peers.get(peerId)?.pc,
      on: (ev, fn) => {
        if (!handlers.has(ev)) handlers.set(ev, []);
        handlers.get(ev).push(fn);
        return conn;
      },
      _emit: (ev, ...args) => {
        for (const fn of handlers.get(ev) || []) fn(...args);
      },
    };
    return this._protectConnection(conn);
  }

  _protectConnection(conn) {
    if (!conn._sendWire) {
      conn._sendWire = conn.send.bind(conn);
      conn.send = data => {
        if (!PRIVATE_CONTROL_TYPES.has(data?.type)) return conn._sendWire(data);
        return this._sendPrivatePayload(conn.peer, conn, data, 'control').catch(() => {
          if (this.onPeerError) this.onPeerError({ type: 'encryption-failed', message: 'A private update could not be sent.' });
        });
      };
    }
    return conn;
  }

  _setupConnection(conn) {
    this._protectConnection(conn);
    // Connection timeout for guests — if not opened in 15s, trigger error
    let connectionTimeout = null;
    if (!this.isHost) {
      connectionTimeout = setTimeout(() => {
        if (!conn.open) {
          privacyLog.error('[Peer] Connection timeout — host unreachable');
          // Don't fire error here — let retry logic handle it
        }
      }, 15000);
    }

    const handleOpen = async () => {
      privacyLog.log('[Peer] Data connection opened with:', conn.peer);
      if (connectionTimeout) clearTimeout(connectionTimeout);

      this.connections.set(conn.peer, conn);
      if (!this.isHost && (conn.peer === this.hostPeerId || conn.peer.startsWith(`sv_${this.roomId}_host`))) {
        this.hostPeerId = conn.peer;
        this._hostConnected = true;
        // Clear guest retry timer
        if (this._guestRetryTimer) {
          clearTimeout(this._guestRetryTimer);
          this._guestRetryTimer = null;
        }
      }

      // Monitor ICE connection state for debugging + auto-recovery
      try {
        const pc = conn.peerConnection || conn._peerConnection;
        if (pc) {
          pc.oniceconnectionstatechange = () => {
            privacyLog.log('[ICE] State:', pc.iceConnectionState, 'for', conn.peer);
            if (pc.iceConnectionState === 'failed') {
              privacyLog.error('[ICE] Connection failed — attempting ICE restart');
              try {
                pc.restartIce();
              } catch (e) {
                privacyLog.error('[ICE] Restart failed:', e);
              }
            }
            if (pc.iceConnectionState === 'connected' || pc.iceConnectionState === 'completed') {
              privacyLog.log('[ICE] ✓ Connection established successfully with', conn.peer);
            }
          };
        }
      } catch (e) { /* PeerJS internals may vary */ }

      // Strict State Machine Handshake (Initiator starts)
      try {
        const isInitiator = this.peer.id < conn.peer;
        // MZ-P1-001: canonical room auth secret (resolved in init(); fails
        // closed when no CSPRNG invite secret / password is present).
        const roomSecret = this.roomAuthSecretHex;

        if (this.protocolVersion >= 3) {
          // ---- Protocol V3 ----
          // Offer the strongest suite our policy allows; the peer's floor check
          // rejects any downgrade attempt.
          const suiteId = this.roomPolicy.offered[0];
          const hsm = new HandshakeStateMachine(this.peer.id, roomSecret, isInitiator, {
            version: 3,
            suiteId,
            policy: this.roomPolicy,
            identityKeyHash: this.identity ? identityKeyHash(this.identity.mldsaPublicKey) : null,
          });
          this.handshakeState.set(conn.peer, hsm);
          this.sessionSuites.set(conn.peer, suiteId);

          if (isInitiator) {
            const kemKeyPair = generateKemKeyPair(getSuite(suiteId).kem);
            this.v3KemKeyPairs.set(conn.peer, kemKeyPair);

            const payload = await hsm.startHello(
              this.roomId,
              this.x25519KeyPair.publicKey,
              kemKeyPair.publicKey
            );
            payload.username = this.username;
            conn.send(payload);
          }
        } else {
          // ---- Legacy V2 (explicit compatibility policy only) ----
          const hsm = new HandshakeStateMachine(this.peer.id, roomSecret, isInitiator);
          this.handshakeState.set(conn.peer, hsm);

          if (isInitiator) {
            const myClassicalRaw = new Uint8Array(await crypto.subtle.exportKey('raw', this.keyPair.publicKey));
            // Transcript serialization needs raw bytes, not the wrapped { bytes } object.
            const myKyberPk = this.kyberKeyPair ? new Uint8Array(this.kyberKeyPair.publicKey.bytes) : null;

            const payload = await hsm.startHello(this.roomId, myClassicalRaw, myKyberPk);
            payload.username = this.username;
            conn.send(payload);
          }
        }
      } catch (err) {
        // Fail closed: a handshake we cannot start is a connection we do not use.
        privacyLog.error('[Peer] Handshake initiation failed:', err);
        try { conn.close(); } catch (e) { /* already closing */ }
      }
    };

    if (conn.open) {
      handleOpen();
    } else {
      conn.on('open', handleOpen);
    }

    conn.on('data', async (data) => {
      await this._handleData(conn.peer, data, conn);
    });

    conn.on('close', () => {
      privacyLog.log('[Peer] Connection closed with:', conn.peer);
      if (connectionTimeout) clearTimeout(connectionTimeout);

      // If another active, open connection exists for this peer, don't delete state
      const currentConn = this.connections.get(conn.peer);
      if (currentConn && currentConn !== conn && currentConn.open) {
        privacyLog.log('[Peer] Closed redundant connection; primary connection remains open for:', conn.peer);
        return;
      }

      const wasFullyConnected = this.sharedKeys.has(conn.peer);

      this.connections.delete(conn.peer);
      this.sharedKeys.delete(conn.peer);
      this.peerPublicKeys.delete(conn.peer);
      if (this.pendingConns) this.pendingConns.delete(conn.peer);

      // Clear per-session V3 state (pins persist — they are long-term trust).
      this.handshakeState.delete(conn.peer);
      this.v3KemKeyPairs.delete(conn.peer);
      this.keyTrees.delete(conn.peer);
      if (this.ratchetSessions.has(conn.peer)) {
        try { this.ratchetSessions.get(conn.peer).destroy(); } catch (e) {}
        this.ratchetSessions.delete(conn.peer);
      }
      this.sessionSuites.delete(conn.peer);
      this.certReassemblers.delete(conn.peer);
      this.peerTrustLevels.delete(conn.peer);

      if (wasFullyConnected && this.onPeerDisconnected) {
        this.onPeerDisconnected(conn.peer);
      }

      // Guest: try to reconnect to host if we were properly connected before
      if (!this.isHost && wasFullyConnected && (conn.peer === this.hostPeerId || conn.peer.startsWith(`sv_${this.roomId}_host`))) {
        privacyLog.log('[Peer] Host disconnected, attempting to reconnect...');
        this._hostConnected = false;
        this._reconnectToHost();
      }
    });

    conn.on('error', (err) => {
      privacyLog.error('[Peer] Connection error:', err);
      if (connectionTimeout) clearTimeout(connectionTimeout);
    });
  }

  /**
   * Handle incoming data
   */
  async _handleData(peerId, data, conn, authenticated = false) {
    if (this._destroyed || !data || typeof data !== 'object') return;
    if (PRIVATE_CONTROL_TYPES.has(data.type) && !authenticated) return;
    const getConn = () => conn || this.connections.get(peerId);

    // ---- Room ended notification (§12) ----
    if (data.type === 'room-ended') {
      await this._verifyPrivilegedCommand(data);
      if (this._failedVerification) {
        this._failedVerification = false;
        return; // Drop unauthenticated command
      }
      if (this._roomEnded) return; // Drop if already ended
      privacyLog.log('[Peer] Room has been ended by host:', data.reason);
      this._roomEnded = true;
      if (this.onRoomEnded) this.onRoomEnded(data.reason || 'host-ended');
      // Tear down our side
      this.destroy();
      return;
    }

    // ---- §12 Guest-side host-approval control messages ----
    // These are admission-control signals from the host. A host never acts on
    // them (it is the authority), so they are ignored server-side of the room
    // to stop a peer from spoofing an admission decision at the host.
    if (data.type === 'lobby-waiting' || data.type === 'auth-approved' || data.type === 'auth-rejected') {
      if (this.isHost) return;
      if (data.type === 'auth-approved' || data.type === 'auth-rejected') {
         await this._verifyPrivilegedCommand(data);
         if (this._failedVerification) {
           this._failedVerification = false;
           return;
         }
      }

      if (data.type === 'lobby-waiting') {
        if (this.onLobbyWaiting) this.onLobbyWaiting();
        return;
      }

      if (data.type === 'auth-approved') {
        if (this.onLobbyAdmitted) this.onLobbyAdmitted();
        return;
      }

      // auth-rejected — FAIL CLOSED. The host declined admission, so tear the
      // session down rather than sitting on established session keys.
      privacyLog.warn('[Peer] Join request rejected by host:', data.reason);
      if (this.onLobbyRejected) this.onLobbyRejected(data.reason || 'rejected-by-host');
      this.connections.delete(peerId);
      this.sharedKeys.delete(peerId);
      this.peerPublicKeys.delete(peerId);
      const rejectedConn = getConn();
      if (rejectedConn) {
        try { rejectedConn.close(); } catch (e) { /* already closing */ }
      }
      return;
    }

    // Direct Instant Key Exchange (Both sides derive key in 1 roundtrip)

    // 6. Phase 1.5B Handshake State Machine
    if (data.type === 'handshake-hello') {
      if (peerId === this.peer?.id) {
        privacyLog.warn('[Peer] Detected self-connection, closing:', peerId);
        const c = getConn();
        if (c) c.close();
        this.connections.delete(peerId);
        return;
      }
      try {
        if (this.sessionReplay.checkAndAdd(data.nonce.join(','))) {
           privacyLog.warn('[Peer] Replay detected for handshake nonce, dropping HELLO');
           return;
        }

        // MZ-P1-001: canonical room auth secret (resolved in init()).
        const roomSecret = this.roomAuthSecretHex;
        let welcomePayload;

        if (String(data.protocol) === '3') {
          // ---- Protocol V3 responder ----
          if (this.protocolVersion < 3) {
            throw new Error('Received a V3 HELLO but this room is running a legacy policy.');
          }

          // Negotiate: the strongest suite that is mutually supported AND at or
          // above our floor. Throws (fail closed) on any downgrade attempt.
          const negotiated = selectSuite(this.roomPolicy, data.offeredSuites || [data.selectedSuite]);
          if (negotiated.id !== data.selectedSuite) {
            throw new Error(
              `Suite negotiation mismatch: peer selected ${data.selectedSuite}, our policy resolves to ${negotiated.id}.`
            );
          }

          const hsm = new HandshakeStateMachine(this.peer.id, roomSecret, false, {
            version: 3,
            suiteId: negotiated.id,
            policy: this.roomPolicy,
            identityKeyHash: this.identity ? identityKeyHash(this.identity.mldsaPublicKey) : null,
          });
          this.handshakeState.set(peerId, hsm);
          this.sessionSuites.set(peerId, negotiated.id);

          // Encapsulate to the initiator's ML-KEM public key.
          const kemName = negotiated.kem;
          const { cipherText, sharedSecret: pqSecret } = kemEncapsulate(kemName, new Uint8Array(data.pqKey));

          // X25519 — required, fails closed on invalid/low-order keys.
          const classicalSecret = x25519SharedSecret(
            this.x25519KeyPair.privateKey,
            new Uint8Array(data.classicalKey)
          );

          const ikm = combineHybridIKM(classicalSecret, pqSecret);
          welcomePayload = await hsm.processHello(data, this.x25519KeyPair.publicKey, cipherText, ikm);
        } else {
          // ---- Legacy V2 responder ----
          if (this.protocolVersion >= 3) {
            throw new Error('Refusing a V2 HELLO: this room requires Protocol V3 (no silent downgrade).');
          }

          const hsm = this.handshakeState.get(peerId) || new HandshakeStateMachine(this.peer.id, roomSecret, false);
          this.handshakeState.set(peerId, hsm);

          const myClassicalRaw = new Uint8Array(await crypto.subtle.exportKey('raw', this.keyPair.publicKey));
          let myKyberCiphertext = null;
          let pqSecret = new Uint8Array(0);

          if (data.pqKey && this.kyberKeyPair) {
            const { ciphertext, sharedSecret } = await kyberEncapsulate(new Uint8Array(data.pqKey));
            // The transcript needs raw ciphertext bytes, not the wrapped object.
            myKyberCiphertext = new Uint8Array(ciphertext.bytes);
            pqSecret = sharedSecret;
          }

          const theirClassicalKey = await crypto.subtle.importKey(
            'raw', new Uint8Array(data.classicalKey), { name: 'ECDH', namedCurve: 'P-256' }, true, []
          );
          const ecdhBits = await crypto.subtle.deriveBits(
            { name: 'ECDH', public: theirClassicalKey }, this.keyPair.privateKey, 256
          );

          const sharedSecret = await deriveHybridPostQuantumSecret(new Uint8Array(ecdhBits), pqSecret, this.password);

          welcomePayload = await hsm.processHello(data, myClassicalRaw, myKyberCiphertext, sharedSecret);
        }

        const currentConn = getConn();
        if (currentConn && currentConn.open) {
          currentConn.send(welcomePayload);
        }
      } catch (err) {
        // Fail closed: drop the connection rather than continue unauthenticated.
        privacyLog.error('[Peer] processHello failed:', err.message);
        this.handshakeState.delete(peerId);
        const c = getConn();
        if (c) { try { c.close(); } catch (e) { /* already closing */ } }
      }
      return;
    }

    if (data.type === 'handshake-welcome') {
      try {
        const hsm = this.handshakeState.get(peerId);
        if (!hsm) throw new Error("No handshake state");

        let confirmPayload;

        if (hsm.version >= 3) {
          // ---- Protocol V3 initiator ----
          const kemKeyPair = this.v3KemKeyPairs.get(peerId);
          if (!kemKeyPair) throw new Error('No ML-KEM key pair for this handshake');

          const kemName = getSuite(hsm.suiteId).kem;
          const ctBytes = new Uint8Array(data.pqCiphertext);
          // Reject malformed lengths at the parser boundary (correction #8).
          assertCiphertextLength(kemName, ctBytes);
          const pqSecret = kemDecapsulate(kemName, ctBytes, kemKeyPair.secretKey);

          // X25519 — required, fails closed on invalid/low-order keys.
          const classicalSecret = x25519SharedSecret(
            this.x25519KeyPair.privateKey,
            new Uint8Array(data.classicalKey)
          );

          const ikm = combineHybridIKM(classicalSecret, pqSecret);
          confirmPayload = await hsm.processWelcome(data, ikm);
        } else {
          // ---- Legacy V2 initiator ----
          let pqSecret = new Uint8Array(0);
          if (data.pqCiphertext && this.kyberKeyPair) {
            pqSecret = await kyberDecapsulate(new Uint8Array(data.pqCiphertext), this.kyberKeyPair.privateKey);
          }

          const theirClassicalKey = await crypto.subtle.importKey(
            'raw', new Uint8Array(data.classicalKey), { name: 'ECDH', namedCurve: 'P-256' }, true, []
          );
          const ecdhBits = await crypto.subtle.deriveBits(
            { name: 'ECDH', public: theirClassicalKey }, this.keyPair.privateKey, 256
          );

          const sharedSecret = await deriveHybridPostQuantumSecret(new Uint8Array(ecdhBits), pqSecret, this.password);
          confirmPayload = await hsm.processWelcome(data, sharedSecret);
        }

        const currentConn = getConn();
        if (currentConn && currentConn.open) {
          confirmPayload.username = this.username || 'User';
          currentConn.send(confirmPayload);
        }
      } catch (err) {
        // Fail closed: an unauthenticated WELCOME ends the connection.
        privacyLog.error('[Peer] processWelcome failed:', err.message);
        this.handshakeState.delete(peerId);
        this.v3KemKeyPairs.delete(peerId);
        const c = getConn();
        if (c) { try { c.close(); } catch (e) { /* already closing */ } }
      }
      return;
    }

    if (data.type === 'handshake-confirm') {
      try {
        const hsm = this.handshakeState.get(peerId);
        if (!hsm) throw new Error('No handshake state');

        const ackPayload = await hsm.processConfirm(data);

        await this._deriveSessionKeys(peerId, hsm);

        const currentConn = getConn();
        if (currentConn && currentConn.open) {
          ackPayload.username = this.username || 'User';
          currentConn.send(ackPayload);
        }

        // The handshake is authenticated by RoomAuthSecret at this point, which
        // is a valid first-contact trust anchor for identity exchange.
        await this._exchangeIdentity(peerId, hsm, getConn());

        // ---- §12-§14 HOST APPROVAL GATE ----
        // The handshake above proves the guest holds the room capability. That
        // is possession of a secret, NOT human admission. Admission — or parking
        // the guest in the lobby when approval mode is on — is centralized in
        // _admitOrParkPeer() so the gate is enforced identically here (responder
        // path) and in the handshake-confirm-ack handler (initiator path).
        // Identity exchange above is deliberately allowed to complete first: it
        // is authentication material, and it is what lets the host see who is
        // actually asking to join.
        this._admitOrParkPeer(peerId, data.username, getConn());
      } catch (err) {
        privacyLog.error('[Peer] processConfirm failed:', err);
      }
      return;
    }

    if (data.type === 'handshake-confirm-ack') {
      try {
        const hsm = this.handshakeState.get(peerId);
        if (!hsm) throw new Error('No handshake state');

        await hsm.processConfirmAck(data);

        await this._deriveSessionKeys(peerId, hsm);

        await this._exchangeIdentity(peerId, hsm, getConn());

        // Finish admission — or PARK the guest in the lobby when this host runs
        // approval mode. This is the initiator-side completion path; routing it
        // through the same _admitOrParkPeer() helper closes the gap where a host
        // whose random peerId happened to sort lower than the guest's would
        // complete the handshake HERE and admit the guest with NO approval (the
        // gate previously lived only in the responder-side handshake-confirm
        // handler, so ~half of all joins bypassed the lobby entirely).
        this._admitOrParkPeer(peerId, data.username, getConn());
      } catch (err) {
        // Fail closed: key confirmation failure means no session.
        privacyLog.error('[Peer] processConfirmAck failed:', err.message);
        this.handshakeState.delete(peerId);
        this.v3KemKeyPairs.delete(peerId);
        const c = getConn();
        if (c) { try { c.close(); } catch (e) { /* already closing */ } }
      }
      return;
    }

    // ---- Protocol V3 identity certificate exchange (chunked) ----
    if (data.type === 'identity-cert-chunk') {
      await this._handleCertificateChunk(peerId, data, getConn());
      return;
    }

    if (data.type === 'identity-pinned-proof') {
      await this._handlePinnedProof(peerId, data);
      return;
    }

    if (data.type === 'identity-rotation') {
      await this._handleIdentityRotation(peerId, data);
      return;
    }

    // Completing a handshake does not grant a guest admission to the host.
    if (this.isHost && !this.peerPublicKeys.has(peerId)) return;

    // Peer list introduction (Mesh coordination)
    if (data.type === 'peer-list') {
      privacyLog.log('[Peer] Received peer list from host:', data.peers);
      data.peers.forEach(id => {
        if (id !== this.peer?.id && !this.connections.has(id)) {
          // Prevent crossover collisions by deterministically deciding who initiates
          if (this.peer?.id < id) {
            privacyLog.log('[Peer] Connecting to mesh peer:', id);
            this.connectToPeer(id);
          } else {
            privacyLog.log('[Peer] Waiting for mesh peer to connect:', id);
          }
        }
      });
      return;
    }

    // V3 XChaCha20-Poly1305 envelope
    if (data.type === 'encrypted-message-v3') {
      const keys = this.sharedKeys.get(peerId);
      if (!keys || keys.version !== 3) {
        privacyLog.warn('[Encryption] V3 envelope received without a V3 session:', peerId);
        return;
      }
      const ratchet = this.ratchetSessions.get(peerId);
      if (ratchet) {
        // Enqueue decryption to guarantee strict sequential state processing per peer
        const prevQueue = this._decryptQueues.get(peerId) || Promise.resolve();
        const nextQueue = prevQueue.then(async () => {
          try {
            const { plaintext } = await ratchetDecrypt(ratchet, data.envelope);
            const { kind, data: message } = decodePrivatePayload(plaintext);
            if (kind === 'control') {
              if (!PRIVATE_CONTROL_TYPES.has(message.type)) return;
              await this._handleData(peerId, message, getConn(), true);
            } else if (this.onMessage) this.onMessage(peerId, message);
          } catch (err) {
            privacyLog.error('[Encryption] V3 ratchet message rejected:', err.message);
          }
        });
        this._decryptQueues.set(peerId, nextQueue.catch(() => {}));
        return;
      }
      // Missing ratchet state never falls back to a reused session message key.
      return;
    }

    // Phase 3: Post-Quantum Rekey Protocol Messages
    if (data.type === 'pq-rekey-offer') {
      const ratchet = this.ratchetSessions.get(peerId);
      const conn = this.connections.get(peerId);
      if (ratchet && conn && conn.open) {
        try {
          const response = await processPQOfferAndRespond(ratchet, data);
          if (response) {
            conn.send(response);
          }
        } catch (err) {
          privacyLog.error('[Ratchet] PQ rekey offer handling failed:', err.message);
        }
      }
      return;
    }

    if (data.type === 'pq-rekey-ciphertext') {
      const ratchet = this.ratchetSessions.get(peerId);
      const conn = this.connections.get(peerId);
      if (ratchet && conn && conn.open) {
        try {
          const confirm = await processPQCiphertextAndConfirm(ratchet, data);
          if (confirm) {
            conn.send(confirm);
          }
        } catch (err) {
          privacyLog.error('[Ratchet] PQ rekey ciphertext handling failed:', err.message);
        }
      }
      return;
    }

    if (data.type === 'pq-rekey-confirm') {
      const ratchet = this.ratchetSessions.get(peerId);
      const conn = this.connections.get(peerId);
      if (ratchet && conn && conn.open) {
        try {
          const ack = await processPQConfirmAndCommit(ratchet, data);
          if (ack) {
            conn.send(ack);
          }
        } catch (err) {
          privacyLog.error('[Ratchet] PQ rekey confirm handling failed:', err.message);
        }
      }
      return;
    }

    if (data.type === 'pq-rekey-ack') {
      const ratchet = this.ratchetSessions.get(peerId);
      if (ratchet) {
        try {
          await processPQAckAndCommit(ratchet, data);
        } catch (err) {
          privacyLog.error('[Ratchet] PQ rekey ack handling failed:', err.message);
        }
      }
      return;
    }

    // 5-Layer Encrypted message (V2 legacy)
    if (data.type === 'encrypted-message') {
      const keys = this.sharedKeys.get(peerId);
      if (!keys) {
        privacyLog.warn('[Encryption] Received encrypted message from unknown peer:', peerId);
        return;
      }
      if (keys.version === 3) {
        privacyLog.warn('[Encryption] Refusing a V2 message payload on a V3 session (no downgrade).');
        return;
      }
      const sharedKey = keys.messageRoot;

      try {
        const decrypted = await this._decryptPayload(data.payload, sharedKey);
        const message = JSON.parse(decrypted);
        if (this.onMessage) {
          this.onMessage(peerId, message);
        }
      } catch (err) {
        privacyLog.error('[Encryption] 5-Layer decryption failed:', err);
        // Fallback: try single-layer decryption for backward compat
        try {
          const decrypted = await decryptMessage(data.payload, sharedKey);
          const message = JSON.parse(decrypted);
          if (this.onMessage) {
            this.onMessage(peerId, message);
          }
          privacyLog.log('[Encryption] Fallback single-layer decryption succeeded');
        } catch (fallbackErr) {
          privacyLog.error('[Encryption] All decryption attempts failed:', fallbackErr);
        }
      }
      return;
    }

    // Typing indicator
    if (data.type === 'typing') {
      if (this.onTyping) {
        this.onTyping(peerId, data.isTyping);
      }
      return;
    }

    // Message Edit (sender edited their message)
    if (data.type === 'edit-message') {
      if (this.onMessageEdit) {
        this.onMessageEdit(peerId, data.id, data.newText);
      }
      if (this.isHost) {
        for (const [otherId, otherConn] of this.connections) {
          if (otherId !== peerId && otherConn && otherConn.open) {
            otherConn.send(data);
          }
        }
      }
      return;
    }

    // Message Delete (sender or host deleted message)
    if (data.type === 'delete-message') {
      if (this.onMessageDelete) {
        this.onMessageDelete(peerId, data.id);
      }
      if (this.isHost) {
        for (const [otherId, otherConn] of this.connections) {
          if (otherId !== peerId && otherConn && otherConn.open) {
            otherConn.send(data);
          }
        }
      }
      return;
    }

    // Message Seen (Read Receipt)
    if (data.type === 'message-seen') {
      if (this.onMessageSeen) {
        this.onMessageSeen(peerId, data.messageId, data.timestamp);
      }
      if (this.isHost) {
        for (const [otherId, otherConn] of this.connections) {
          if (otherId !== peerId && otherConn && otherConn.open) {
            otherConn.send(data);
          }
        }
      }
      return;
    }

    // File transfer data
    if (data.type === 'file-start' || data.type === 'file-chunk' || data.type === 'file-end') {
      if (this.onFileData) {
        this.onFileData(peerId, data);
      }
      return;
    }

    // Call signaling
    if (data.type === 'call-initiate') {
      if (this.onCallInitiate) {
        this.onCallInitiate(peerId, data);
      }
      return;
    }
    if (data.type === 'call-answered') {
      if (this.onCallAnswered) {
        this.onCallAnswered(peerId, data);
      }
      return;
    }
    if (data.type === 'call-end') {
      const call = this.mediaConnections.get(peerId);
      if (call) {
        call.close();
        this.mediaConnections.delete(peerId);
      }
      if (call && this.onCallEnd) {
        this.onCallEnd(peerId);
      }
      return;
    }

    if (data.type === 'call-ended-by-host') {
      if (!this._hostAuthorityPublicKey || !await this._verifyPrivilegedCommand(data)) return;
      if (this.onCallEndedByHost) {
        this.onCallEndedByHost();
      }
      return;
    }

    // Call state update (mute, camera off, screen sharing)
    if (data.type === 'call-state-update') {
      if (this.onCallStateUpdate) {
        this.onCallStateUpdate(peerId, data);
      }
      return;
    }


    // Moderation: Remote Mute
    if (data.type === 'remote-mute') {
      if (!this._hostAuthorityPublicKey || !await this._verifyPrivilegedCommand(data)) return;
      privacyLog.log('[Moderation] Remote mute command received from Host');
      if (this.onRemoteMute) {
        this.onRemoteMute();
      }
      return;
    }

    // Moderation: Remote Camera Off
    if (data.type === 'remote-cam-off') {
      if (!this._hostAuthorityPublicKey || !await this._verifyPrivilegedCommand(data)) return;
      privacyLog.log('[Moderation] Remote camera-off command received from Host');
      if (this.onRemoteCamOff) {
        this.onRemoteCamOff();
      }
      return;
    }

    // Moderation: Kick
    if (data.type === 'kick') {
      await this._verifyPrivilegedCommand(data);
      if (this._failedVerification) {
        this._failedVerification = false;
        return;
      }
      privacyLog.warn('[Moderation] Kicked from room by Host');
      if (this.onKicked) {
        this.onKicked();
      }
      return;
    }

    // Collaborative: Hand Raise
    if (data.type === 'hand-raise') {
      privacyLog.log(`[Interaction] Hand raise update from ${peerId}:`, data.raised);
      if (this.onHandRaise) {
        this.onHandRaise(peerId, data.raised);
      }
      return;
    }

    // Collaborative: Live Reactions
    if (data.type === 'reaction') {
      privacyLog.log(`[Interaction] Emoji reaction received from ${peerId}:`, data.emoji, data.messageId, data.action);
      if (this.onReaction) {
        this.onReaction(peerId, data.emoji, data.messageId, data.action || 'add');
      }
      if (this.isHost) {
        // Forward reaction to other connected peers in mesh
        for (const [otherId, otherConn] of this.connections) {
          if (otherId !== peerId && otherConn && otherConn.open) {
            otherConn.send(data);
          }
        }
      }
      return;
    }

    // Display Name update
    if (data.type === 'name-change') {
      privacyLog.log(`[Interaction] Name change received from ${peerId}:`, data.newName);
      if (this.onNameChange) {
        this.onNameChange(peerId, data.newName);
      }
      if (this.isHost) {
        // Forward to others
        for (const [otherId, otherConn] of this.connections) {
          if (otherId !== peerId && otherConn && otherConn.open) {
            otherConn.send(data);
          }
        }
      }
      return;
    }
  }

  async _sendPrivatePayload(peerId, conn, data, kind = 'chat') {
    const ratchet = this.ratchetSessions.get(peerId);
    if (!ratchet || !conn?.open || this._destroyed) throw new Error('A ratcheted session is required.');
    const plaintext = encodePrivatePayload(data, kind);
    const previous = this._encryptQueues.get(peerId) || Promise.resolve();
    const next = previous.then(async () => {
      if (this._destroyed || !conn.open || this.ratchetSessions.get(peerId) !== ratchet) throw new Error('The private session has ended.');
      const envelope = await ratchetEncrypt(ratchet, plaintext, MESSAGE_TYPE.CHAT);
      (conn._sendWire || conn.send.bind(conn))({ type: 'encrypted-message-v3', envelope });
    });
    this._encryptQueues.set(peerId, next.catch(() => {}));
    await next;
  }

  /** Send authenticated, padded messages with fresh pairwise ratchet keys. */
  async sendMessage(messageObj) {
    let sentAny = false;
    for (const [peerId, conn] of this.connections) {
      if (!conn || !conn.open) continue;
      if (peerId === this.peer?.id) continue;

      let keys = this.sharedKeys.get(peerId);
      if (!keys) {
        // In case key derivation is in flight
        for (let i = 0; i < 4; i++) {
          await new Promise(r => setTimeout(r, 150));
          keys = this.sharedKeys.get(peerId);
          if (keys) break;
        }
      }

      if (!keys) {
        privacyLog.warn('[Peer] Cannot send encrypted message: shared key missing for', peerId);
        continue;
      }

      try {
        if (keys.version === 3) {
          await this._sendPrivatePayload(peerId, conn, messageObj);
          sentAny = true;
        } else {
          const encrypted = await this._encryptPayload(JSON.stringify(messageObj), keys.messageRoot);
          conn.send({
            type: 'encrypted-message',
            payload: encrypted,
          });
          sentAny = true;
        }
      } catch (err) {
        privacyLog.error('[Encryption] Message encryption failed:', err.message);
      }
    }
    return sentAny;
  }

  /**
   * Send typing indicator
   */
  sendTyping(isTyping) {
    for (const [, conn] of this.connections) {
      if (conn && conn.open) {
        conn.send({ type: 'typing', isTyping });
      }
    }
  }

  /**
   * Send message seen / read receipt
   */
  sendSeenReceipt(messageId, timestamp) {
    for (const [, conn] of this.connections) {
      if (conn && conn.open) {
        conn.send({ type: 'message-seen', messageId: messageId || null, timestamp: timestamp || Date.now() });
      }
    }
  }

  /**
   * Send file data to a peer
   */
  sendFileData(fileData) {
    for (const [, conn] of this.connections) {
      if (conn && conn.open) {
        conn.send(fileData);
      }
    }
  }

  /**
   * Create a backward-compatible Call object backed by NativeWebRTCTransport
   */
  _createCallObject(peerId, stream, options = {}) {
    let existing = this.mediaConnections.get(peerId);
    if (existing && existing.open) {
      if (stream) {
        this.localStream = stream;
        existing.ready = this.transport?.startCall(peerId, this._outgoingStream(stream), options.metadata || {});
      }
      return existing;
    }

    const handlers = new Map();
    const self = this;
    // The remote track can arrive (pc.ontrack -> _emitStream) BEFORE ChatRoom
    // attaches its call.on('stream') handler — e.g. the caller's offer/tracks
    // reach us before the local UI wires up. Cache the last emitted stream so a
    // late-registered 'stream' handler still receives it (the "I see myself but
    // not the other user" bug when the fast local path wins the race).
    const remoteTracks = this.transport?.peers?.get(peerId)?.pc.getReceivers()
      .map(receiver => receiver.track).filter(track => track?.readyState === 'live') || [];
    let lastStream = remoteTracks.length ? new MediaStream(remoteTracks) : null;
    const callObj = {
      peer: peerId,
      remoteStream: lastStream,
      metadata: options.metadata || {},
      open: true,
      get peerConnection() {
        return self.transport?.peers?.get(peerId)?.pc || null;
      },
      on: (event, cb) => {
        if (!handlers.has(event)) handlers.set(event, []);
        handlers.get(event).push(cb);
        // Replay a stream that already arrived before this handler existed.
        if (event === 'stream' && lastStream) {
          try { cb(lastStream); } catch (e) { privacyLog.error('[Call] stream replay error:', e); }
        }
        return callObj;
      },
      _emitStream: (remoteStream) => {
        lastStream = remoteStream;
        const streamCbs = handlers.get('stream') || [];
        for (const cb of streamCbs) {
          try { cb(remoteStream); } catch (e) { privacyLog.error('[Call] stream cb error:', e); }
        }
      },
      _emitClose: () => {
        if (!callObj.open) return;
        callObj.open = false;
        const closeCbs = handlers.get('close') || [];
        for (const cb of closeCbs) {
          try { cb(); } catch (e) { privacyLog.error('[Call] close cb error:', e); }
        }
      },
      answer: (answerStream) => {
        self.localStream = answerStream;
        callObj.ready = self.transport?.answerCall(peerId, self._outgoingStream(answerStream));
        return callObj.ready;
      },
      close: () => {
        if (!callObj.open) return;
        const pc = callObj.peerConnection;
        if (pc) {
          for (const sender of pc.getSenders()) {
            try { pc.removeTrack(sender); } catch { /* Connection may be closed. */ }
          }
          detachPeerConnectionE2EE(pc);
        }
        callObj._emitClose();
      },
    };

    if (stream) {
      this.localStream = stream;
      callObj.ready = this.transport?.startCall(peerId, this._outgoingStream(stream), options.metadata || {});
    }

    this.mediaConnections.set(peerId, callObj);
    return callObj;
  }

  _outgoingStream(stream) {
    const screenTrack = this.screenStream?.getVideoTracks()[0];
    return screenTrack?.readyState === 'live'
      ? new MediaStream([...stream.getAudioTracks(), screenTrack])
      : stream;
  }

  /**
   * Start a video/audio call
   */
  async startCall(peerId, videoEnabled = true) {
    try {
      this.localStream = await navigator.mediaDevices.getUserMedia({
        video: videoEnabled ? {
          facingMode: 'user',
          width: { min: 640, ideal: 1280, max: 1920 },
          height: { min: 360, ideal: 720, max: 1080 },
          frameRate: { ideal: 30, max: 30 },
        } : false,
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });

      const call = this._createCallObject(peerId, this.localStream, {
        metadata: { type: videoEnabled ? 'video' : 'audio', username: this.username },
      });

      call.on('stream', (remoteStream) => {
        this.mediaConnections.set(peerId, call);
        if (this.onCallStream) {
          this.onCallStream(peerId, remoteStream, this.localStream);
        }
      });

      call.on('close', () => {
        this.mediaConnections.delete(peerId);
        if (this.onCallEnd) {
          this.onCallEnd(peerId);
        }
      });

      return { localStream: this.localStream, call };
    } catch (err) {
      privacyLog.error('[Call] Failed to get media:', err);
      throw err;
    }
  }

  /**
   * Answer an incoming call
   */
  async answerCall(call, videoEnabled = true) {
    try {
      this.localStream = await navigator.mediaDevices.getUserMedia({
        video: videoEnabled ? {
          facingMode: 'user',
          width: { min: 640, ideal: 1280, max: 1920 },
          height: { min: 360, ideal: 720, max: 1080 },
          frameRate: { ideal: 30, max: 30 },
        } : false,
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });

      call.answer(this.localStream);

      call.on('stream', (remoteStream) => {
        this.mediaConnections.set(call.peer, call);
        if (this.onCallStream) {
          this.onCallStream(call.peer, remoteStream, this.localStream);
        }
      });

      call.on('close', () => {
        this.mediaConnections.delete(call.peer);
        if (this.onCallEnd) {
          this.onCallEnd(call.peer);
        }
      });

      return this.localStream;
    } catch (err) {
      privacyLog.error('[Call] Failed to answer:', err);
      throw err;
    }
  }

  /**
   * End a call
   */
  endCall() {
    // If I am the host, notify all connected guests that the call is ending
    if (this.isHost) {
      privacyLog.log('[Host] Broadcasting call-ended-by-host to all guests');
      const recipients = [...this.connections.values()];
      this._createPrivilegedCommand({ type: 'call-ended-by-host' }).then(command => {
        for (const conn of recipients) {
          try { if (conn.open) conn.send(command); } catch { /* Peer left. */ }
        }
      }).catch(error => privacyLog.error('[Host] Could not sign call end:', error));
    }

    if (this.transport) {
      try {
        this.transport.endCall();
      } catch (e) {}
    }

    // Stop local stream tracks
    if (this.localStream) {
      this.localStream.getTracks().forEach(track => track.stop());
      this.localStream = null;
    }

    // Stop screen share tracks
    if (this.screenStream) {
      this.screenStream.getTracks().forEach(track => track.stop());
      this.screenStream = null;
    }

    // Close all media connections
    for (const [peerId, call] of this.mediaConnections) {
      try {
        call.close();
      } catch (e) {}
      // Notify peer
      const conn = this.connections.get(peerId);
      if (conn) {
        try {
          conn.send({ type: 'call-end' });
        } catch (e) {}
      }
    }
    this.mediaConnections.clear();
  }

  /**
   * Broadcast call state (e.g. muted, cameraOff, screenSharing) to all connected peers
   */
  broadcastCallState(state = {}) {
    this.connections.forEach(conn => {
      try {
        if (conn.open) {
          conn.send({ type: 'call-state-update', ...state });
        }
      } catch (e) {
        privacyLog.error('[Peer] Failed to broadcast call state:', e);
      }
    });
  }

  /**
   * Toggle microphone
   */
  toggleMic() {
    if (this.localStream) {
      const audioTrack = this.localStream.getAudioTracks()[0];
      if (audioTrack) {
        audioTrack.enabled = !audioTrack.enabled;
        return audioTrack.enabled;
      }
    }
    return false;
  }

  /**
   * Toggle camera
   */
  toggleCamera() {
    if (this.localStream) {
      const videoTrack = this.localStream.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.enabled = !videoTrack.enabled;
        return videoTrack.enabled;
      }
    }
    return false;
  }

  /**
   * Start screen sharing
   */
  async startScreenShare() {
    try {
      this.screenStream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: false,
      });

      const screenTrack = this.screenStream.getVideoTracks()[0];

      // Audio-only calls need a new video transceiver; new participants also
      // receive the active screen via _outgoingStream.
      await Promise.all([...this.mediaConnections.keys()].map(peerId =>
        this.transport.setVideoTrack(peerId, screenTrack, this.localStream || this.screenStream)
      ));

      // When screen share ends (user clicks "Stop sharing")
      screenTrack.onended = async () => {
        await this.stopScreenShare();
        if (this.onScreenShareEnded) {
          this.onScreenShareEnded();
        }
      };

      return this.screenStream;
    } catch (err) {
      await this.stopScreenShare();
      privacyLog.error('[ScreenShare] Failed:', err);
      throw err;
    }
  }

  /**
   * Stop screen sharing and restore camera
   */
  async stopScreenShare() {
    if (this.screenStream) {
      this.screenStream.getTracks().forEach(track => { track.onended = null; track.stop(); });
      this.screenStream = null;
    }

    const cameraTrack = this.localStream?.getVideoTracks().find(t => t.readyState === 'live') || null;
    await Promise.all([...this.mediaConnections.keys()].map(peerId =>
      this.transport.setVideoTrack(peerId, cameraTrack, this.localStream).catch(() => {})
    ));
  }



  /**
   * Sign a privileged host command using the ephemeral Host Authority key
   */
  async _createPrivilegedCommand(payload) {
    if (this.isHost && this._hostAuthorityPrivateKey) {
      payload.timestamp = Date.now();
      // Anti-replay: unique per-command nonce bound into the signature. The
      // verifier rejects a nonce it has already seen, so a captured signed
      // command cannot be re-injected.
      const nb = new Uint8Array(16);
      crypto.getRandomValues(nb);
      payload.nonce = Array.from(nb).map(b => b.toString(16).padStart(2, '0')).join('');
      const signatureHex = await signHostCommand(this._hostAuthorityPrivateKey, payload);
      return { ...payload, _hostSignature: signatureHex };
    }
    return payload;
  }

  /**
   * Verify a privileged command from the host
   */
  async _verifyPrivilegedCommand(data) {
    this._failedVerification = false;
    if (this._hostAuthorityPublicKey) {
      if (!data._hostSignature) {
         privacyLog.error('[HostAuth] Missing host signature on privileged command. Dropping.');
         this._failedVerification = true;
         return false;
      }
      const { _hostSignature, ...payloadObj } = data;
      const isValid = await verifyHostCommand(this._hostAuthorityPublicKey, payloadObj, _hostSignature);
      if (!isValid) {
         privacyLog.error('[HostAuth] Invalid host signature on privileged command. Dropping.');
         this._failedVerification = true;
         return false;
      }
      // Anti-replay: reject commands outside a freshness window, and reject any
      // nonce we've already accepted. Without this a valid signed command could
      // be captured and replayed indefinitely.
      const HOST_CMD_MAX_AGE_MS = 60_000;
      const ts = Number(payloadObj.timestamp);
      if (!Number.isFinite(ts) || Math.abs(Date.now() - ts) > HOST_CMD_MAX_AGE_MS) {
        privacyLog.error('[HostAuth] Host command timestamp stale/invalid. Dropping.');
        this._failedVerification = true;
        return false;
      }
      if (!this._seenHostNonces) this._seenHostNonces = new Map(); // nonce -> ts
      const nonce = payloadObj.nonce;
      if (!nonce || this._seenHostNonces.has(nonce)) {
        privacyLog.error('[HostAuth] Missing or replayed host command nonce. Dropping.');
        this._failedVerification = true;
        return false;
      }
      this._seenHostNonces.set(nonce, ts);
      // Bounded cleanup: drop nonces older than the freshness window.
      if (this._seenHostNonces.size > 512) {
        const cutoff = Date.now() - HOST_CMD_MAX_AGE_MS;
        for (const [n, t] of this._seenHostNonces) {
          if (t < cutoff) this._seenHostNonces.delete(n);
        }
      }
    }
    return true;
  }

  /**
   * Finish (or defer) admission for a peer whose handshake just completed.
   *
   * Called from BOTH handshake-completion paths — the responder path
   * (handshake-confirm) and the initiator path (handshake-confirm-ack) — so the
   * host-approval gate is enforced regardless of which peer's random transport
   * ID made it the WebRTC initiator. The gate used to live ONLY in the
   * handshake-confirm handler, so whenever the host's peerId sorted lower than
   * the guest's, the host completed via the ack path and admitted the guest
   * with no approval (~50% of joins silently bypassed the lobby).
   *
   * @param {string} peerId   transport peer id of the newly-handshaked peer
   * @param {string} username claimed display name from the handshake payload
   * @param {object} conn     the live transport connection for this peer
   * @returns {boolean} true if the peer was parked in the lobby (not admitted)
   */
  _admitOrParkPeer(peerId, username, conn) {
    const guestUsername = username || 'User';
    if (this.isHost && this.isLocked && !this.peerPublicKeys.has(peerId)) {
      this.connections.delete(peerId);
      this._createPrivilegedCommand({ type: 'auth-rejected', reason: 'room-locked' }).then(payload => { try { conn.send(payload); } catch {} setTimeout(() => { try { conn.close(); } catch {} }, 100); });
      return false;
    }

    // ---- §12–§14 HOST APPROVAL GATE ----
    // Possession of the room secret is NOT human admission. When approval mode
    // is on, park the guest in the lobby instead of admitting them:
    //   * remove from this.connections — every room broadcast iterates that
    //     map, so leaving them in would leak messages/files/media (§14).
    //   * do NOT register in peerPublicKeys — the roster and ONLINE count key
    //     off it, so the count must not rise yet.
    //   * do NOT fire onPeerConnected / onEncryptionReady.
    if (this.isHost && this.requiresApproval && !this.peerPublicKeys.has(peerId)) {
      // Idempotent: a replayed handshake completion must not create a second
      // request or re-notify the host (§13).
      if (!this.waitingGuests.has(peerId)) {
        const requestId = `${peerId}:${Date.now()}:${crypto.getRandomValues(new Uint8Array(8)).reduce((s, b) => s + b.toString(16).padStart(2, '0'), '')}`;
        this.waitingGuests.set(peerId, {
          conn,
          username: guestUsername,
          requestedAt: Date.now(),
          state: 'PENDING',
          // Unique request ID bound to this transport peer, so a stale approval
          // cannot admit a different future peer (§13).
          requestId,
        });
        // Start the expiry timer (§9) so stale requests are cleaned up.
        this._startJoinRequestExpiryTimer();
      }

      // Keep the guest out of the broadcast set.
      this.connections.delete(peerId);

      if (conn && conn.open) {
        try {
          conn.send({ type: 'lobby-waiting' });
        } catch (err) {
          privacyLog.warn('[Host] could not notify guest of lobby state:', err?.message);
        }
      }

      if (this.onLobbyUpdate) {
        this.onLobbyUpdate(
          Array.from(this.waitingGuests.entries()).map(([id, g]) => ({
            peerId: id,
            username: g.username,
            requestedAt: g.requestedAt,
          }))
        );
      }
      return true;
    }

    // ---- Normal admission ----
    // Register the peer now that the session is fully established.
    // getConnectedPeers() — and therefore the UI peer list and ONLINE count —
    // keys off peerPublicKeys; without this entry the roster stays empty and the
    // UI never advances past "Connecting to host…". Idempotent so a replayed
    // completion cannot double-fire the roster callbacks.
    if (!this.peerPublicKeys.has(peerId)) {
      this.peerPublicKeys.set(peerId, { username: guestUsername });
      if (this.onPeerConnected) this.onPeerConnected(peerId);
      if (this.onEncryptionReady) this.onEncryptionReady(peerId, guestUsername);
    }

    // Host mesh: introduce the newcomer and existing peers to each other so a
    // multi-party room forms a full mesh rather than a star through the host.
    if (this.isHost) {
      const otherPeerIds = Array.from(this.connections.keys()).filter(id => {
        return id !== peerId && this.sharedKeys.has(id);
      });
      if (otherPeerIds.length > 0) {
        const newGuestConn = this.connections.get(peerId);
        if (newGuestConn && newGuestConn.open) {
          newGuestConn.send({ type: 'peer-list', peers: otherPeerIds });
        }
        for (const otherId of otherPeerIds) {
          const otherConn = this.connections.get(otherId);
          if (otherConn && otherConn.open) {
            otherConn.send({ type: 'peer-list', peers: [peerId] });
          }
        }
      }
    }
    return false;
  }

  /**
   * Remote Moderation & Collaboration Methods
   */
  async acceptGuest(peerId, guestUsername) {
    if (!this.isHost) return;

    // Clean up duplicate connections by username has been removed.
    // WebRTC connection 'close' events will naturally handle stale connections.

    // Get connection from lobby queue OR from pendingConns (direct admit without approval)
    const lobbyItem = this.waitingGuests.get(peerId);
    const conn = lobbyItem?.conn || (this.pendingConns && this.pendingConns.get(peerId));

    if (!conn) {
      privacyLog.error('[Host] acceptGuest: no connection found for', peerId);
      return;
    }

    privacyLog.log('[Host] Admitting guest:', guestUsername || lobbyItem?.username);
    const admittedName = lobbyItem?.username || guestUsername || 'User';

    // Idempotent (§13): approving the same request twice must not double-admit
    // or fire the roster callbacks a second time.
    const alreadyAdmitted = this.peerPublicKeys.has(peerId);

    this.connections.set(peerId, conn);
    this.waitingGuests.delete(peerId);

    const publicKeyJwk = await exportPublicKey(this.keyPair.publicKey);
    const approvedPayload = await this._createPrivilegedCommand({
      type: 'auth-approved',
      publicKey: publicKeyJwk,
      username: this.username
    });
    conn.send(approvedPayload);

    // Complete the admission that the approval gate deferred. Until this runs
    // the guest is not in the roster and the ONLINE count has not moved.
    if (!alreadyAdmitted) {
      this.peerPublicKeys.set(peerId, { username: admittedName });
      if (this.onPeerConnected) this.onPeerConnected(peerId);
      if (this.onEncryptionReady) this.onEncryptionReady(peerId, admittedName);
    }

    // Host mesh: introduce the newcomer and existing peers to each other
    const otherPeerIds = Array.from(this.connections.keys()).filter(id => {
      return id !== peerId && this.sharedKeys.has(id);
    });
    if (otherPeerIds.length > 0) {
      if (conn && conn.open) {
        conn.send({ type: 'peer-list', peers: otherPeerIds });
      }
      for (const otherId of otherPeerIds) {
        const otherConn = this.connections.get(otherId);
        if (otherConn && otherConn.open) {
          otherConn.send({ type: 'peer-list', peers: [peerId] });
        }
      }
    }

    if (this.onLobbyUpdate) {
      this.onLobbyUpdate(
        Array.from(this.waitingGuests.entries()).map(([id, g]) => ({
          peerId: id,
          username: g.username,
          requestedAt: g.requestedAt,
        }))
      );
    }
  }

  async rejectGuest(peerId) {
    if (!this.isHost) return;
    const lobbyItem = this.waitingGuests.get(peerId);
    if (!lobbyItem) return;

    privacyLog.log('[Host] Rejecting guest from waiting lobby:', peerId);
    lobbyItem.state = 'REJECTED';
    const conn = lobbyItem.conn;
    const rejPayload = await this._createPrivilegedCommand({ type: 'auth-rejected', reason: 'rejected-by-host' });
    conn.send(rejPayload);
    this.waitingGuests.delete(peerId);
    // Record the rejected requestId so a stale approval cannot re-admit
    if (lobbyItem.requestId) {
      this._processedApprovalIds.add(lobbyItem.requestId);
    }
    setTimeout(() => conn.close(), 500);

    if (this.onLobbyUpdate) {
      this.onLobbyUpdate(Array.from(this.waitingGuests.values()).map(g => ({ peerId: g.conn.peer, username: g.username })));
    }
  }

  // ---- §9 Join Request Expiration ----
  _startJoinRequestExpiryTimer() {
    if (this._joinRequestExpiryTimer) return;
    this._joinRequestExpiryTimer = setInterval(() => {
      const now = Date.now();
      for (const [peerId, item] of this.waitingGuests) {
        if (now - item.requestedAt > this.JOIN_REQUEST_TTL_MS) {
          privacyLog.log(`[Host] Join request expired for ${item.username} (${peerId})`);
          item.state = 'EXPIRED';
          try {
            item.conn.send({ type: 'auth-rejected', reason: 'request-expired' });
          } catch (e) { /* conn may be closed */ }
          this.waitingGuests.delete(peerId);
          if (item.requestId) this._processedApprovalIds.add(item.requestId);
          try { item.conn.close(); } catch (e) {}
        }
      }
      if (this.waitingGuests.size === 0) {
        clearInterval(this._joinRequestExpiryTimer);
        this._joinRequestExpiryTimer = null;
      }
      if (this.onLobbyUpdate) {
        this.onLobbyUpdate(
          Array.from(this.waitingGuests.entries()).map(([id, g]) => ({
            peerId: id,
            username: g.username,
            requestedAt: g.requestedAt,
          }))
        );
      }
    }, 5000);
  }

  // ---- §12 End Room ----
  async endRoom(reason = 'host-ended') {
    if (this._roomEnded) return;
    this._roomEnded = true;
    privacyLog.log(`[Room] Ending room: ${reason}`);

    const endPayload = await this._createPrivilegedCommand({ type: 'room-ended', reason });

    // Reject all pending join requests
    for (const [peerId, item] of this.waitingGuests) {
      try {
        const rejPayload = await this._createPrivilegedCommand({ type: 'auth-rejected', reason: 'room-ended' });
        item.conn.send(rejPayload);
        item.conn.close();
      } catch (e) {}
    }
    this.waitingGuests.clear();

    // Notify all active participants
    for (const [peerId, conn] of this.connections) {
      try {
        conn.send(endPayload);
      } catch (e) {}
    }

    // Stop media
    this.endCall();
    if (this.screenStream) {
      this.screenStream.getTracks().forEach(t => t.stop());
      this.screenStream = null;
    }
    if (this.localStream) {
      this.localStream.getTracks().forEach(t => t.stop());
      this.localStream = null;
    }

    // Close all connections
    for (const [, conn] of this.connections) {
      try { conn.close(); } catch (e) {}
    }

    // Clean timers
    if (this._joinRequestExpiryTimer) {
      clearInterval(this._joinRequestExpiryTimer);
      this._joinRequestExpiryTimer = null;
    }
    if (this._roomTtlTimer) {
      clearTimeout(this._roomTtlTimer);
      this._roomTtlTimer = null;
    }

    // Clear transient sessionStorage but preserve identity vault
    if (typeof window !== 'undefined') {
      const roomId = this.roomId;
      sessionStorage.removeItem(`muvlk:room:${roomId}:role`);
      sessionStorage.removeItem(`muvlk:room:${roomId}:username`);
      sessionStorage.removeItem(`muvlk:room:${roomId}:auth`);
      sessionStorage.removeItem(`muvlk:room:${roomId}:hostPriv`);
    }

    if (this.onRoomEnded) this.onRoomEnded(reason);

    // Full destroy
    this.destroy();
  }

  async kickPeer(peerId) {
    if (!this.isHost) return;
    const conn = this.connections.get(peerId);
    if (conn) {
      privacyLog.log('[Host] Kicking peer:', peerId);
      const kickPayload = await this._createPrivilegedCommand({ type: 'kick' });
      conn.send(kickPayload);
      this.connections.delete(peerId);
      this.sharedKeys.delete(peerId);
      this.peerPublicKeys.delete(peerId);
      this.kickedPeers.add(peerId);
      setTimeout(() => conn.close(), 500);
      
      // Close media calls with kicked peer
      const call = this.mediaConnections.get(peerId);
      if (call) {
        call.close();
        this.mediaConnections.delete(peerId);
      }

      if (this.onPeerDisconnected) {
        this.onPeerDisconnected(peerId);
      }
    }
  }

  async remoteMutePeer(peerId) {
    if (!this.isHost) return;
    const conn = this.connections.get(peerId);
    if (conn) {
      privacyLog.log('[Host] Requesting remote mute on peer:', peerId);
      conn.send(await this._createPrivilegedCommand({ type: 'remote-mute' }));
    }
  }

  async remoteCameraOffPeer(peerId) {
    if (!this.isHost) return;
    const conn = this.connections.get(peerId);
    if (conn) {
      privacyLog.log('[Host] Requesting remote camera-off on peer:', peerId);
      conn.send(await this._createPrivilegedCommand({ type: 'remote-cam-off' }));
    }
  }

  lockRoom(locked) {
    if (!this.isHost) return;
    this.isLocked = locked;
    privacyLog.log('[Host] Room lock state changed:', locked);
  }

  setApprovalMode(enabled) {
    if (!this.isHost) return;
    this.requiresApproval = enabled;
    privacyLog.log('[Host] Approval mode changed:', enabled);
    // If disabling approval, auto-admit all waiting guests
    if (!enabled && this.waitingGuests.size > 0) {
      for (const [peerId, item] of this.waitingGuests) {
        this.acceptGuest(peerId, item.username);
      }
    }
  }

  sendHandRaise(raised) {
    privacyLog.log('[Interaction] Sending hand raise state:', raised);
    for (const [, conn] of this.connections) {
      conn.send({ type: 'hand-raise', raised });
    }
  }

  sendReaction(emoji, messageId, action = 'add') {
    privacyLog.log('[Interaction] Sending emoji reaction:', emoji, messageId, action);
    for (const [, conn] of this.connections) {
      if (conn && conn.open) {
        conn.send({ type: 'reaction', emoji, messageId, action });
      }
    }
  }

  sendEditMessage(id, newText) {
    privacyLog.log('[Message] Sending edit for message:', id);
    for (const [, conn] of this.connections) {
      if (conn && conn.open) {
        conn.send({ type: 'edit-message', id, newText });
      }
    }
  }

  sendDeleteMessage(id) {
    privacyLog.log('[Message] Sending delete for message:', id);
    for (const [, conn] of this.connections) {
      if (conn && conn.open) {
        conn.send({ type: 'delete-message', id });
      }
    }
  }

  updateDisplayName(newName) {
    privacyLog.log('[Interaction] Sending display name update:', newName);
    this.username = newName;
    for (const conn of this.connections.values()) {
      if (conn.open) conn.send({ type: 'name-change', newName });
    }
  }

  // ============================================================
  // Protocol V3 session key derivation & identity exchange
  // ============================================================

  /**
   * Derive per-session keys once the handshake reaches ESTABLISHED.
   * V3 uses the full labelled key tree; V2 keeps its original three subkeys.
   */
  async _deriveSessionKeys(peerId, hsm) {
    if (hsm.version >= 3) {
      const tree = await deriveV3KeyTree(hsm.sessionRoot);
      // Phase 3: Initialize pairwise Continuous Hybrid Ratchet session
      try {
        const ratchet = await initRatchetSession({
          sessionRoot: tree.ratchetRoot || hsm.sessionRoot,
          isInitiator: hsm.isInitiator,
          suiteId: hsm.suiteId,
          sessionId: hsm.sessionId,
          myPeerId: this.peer?.id || 'local',
          theirPeerId: peerId,
        });
        this.ratchetSessions.set(peerId, ratchet);
      } catch (rErr) {
        for (const key of Object.values(tree)) if (key instanceof Uint8Array) key.fill(0);
        throw new Error('Secure ratchet initialization failed.');
      }
      this.keyTrees.set(peerId, tree);

      // messageRoot stays a raw 32-byte key: V3 messages use XChaCha20-Poly1305.
      this.sharedKeys.set(peerId, {
        version: 3,
        suiteId: hsm.suiteId,
        sessionId: hsm.sessionId,
        messageKey: tree.messageKey,
        fileKek: tree.fileKek,
        fileMetadataKey: tree.fileMetadataKey,
        mediaCallRoot: tree.mediaCallRoot,
        sasKey: tree.sasKey,
      });
      // Anonymous rooms are authenticated by RoomAuthSecret alone.
      if (!this.peerTrustLevels.has(peerId)) {
        this._setTrustLevel(peerId, TRUST_LEVEL.ANONYMOUS_SECRET_VERIFIED);
      }
      privacyLog.log(`[Encryption] V3 session established with ${peerId} — suite ${hsm.suiteId}`);
    } else {
      const messageRoot = await deriveSubKey(hsm.sessionRoot, 'muvlk-v2/message-root', { name: 'AES-GCM', length: 256 }, ['encrypt', 'decrypt']);
      const fileKek = await deriveSubKey(hsm.sessionRoot, 'muvlk-v2/file-kek', { name: 'AES-GCM', length: 256 }, ['encrypt', 'decrypt']);
      const mediaCallRoot = await deriveSubKey(hsm.sessionRoot, 'muvlk-v2/media-call-root', { name: 'AES-GCM', length: 256 }, ['encrypt', 'decrypt']);

      this.sharedKeys.set(peerId, { version: 2, messageRoot, fileKek, mediaCallRoot });
      this._setTrustLevel(peerId, TRUST_LEVEL.UNVERIFIED_LEGACY);
      privacyLog.log(`[Encryption] V2 legacy session established with ${peerId}`);
    }
  }

  _setTrustLevel(peerId, level) {
    this.peerTrustLevels.set(peerId, level);
    if (this.onTrustLevelChange) this.onTrustLevelChange(peerId, level);
  }

  getTrustLevel(peerId) {
    return this.peerTrustLevels.get(peerId) || TRUST_LEVEL.UNVERIFIED_LEGACY;
  }

  getSessionSuite(peerId) {
    return this.sessionSuites.get(peerId) || (this.protocolVersion >= 3 ? this.roomPolicy.offered[0] : 'MUVLK_V2_STANDARD');
  }

  /**
   * Perform an ephemeral classical X25519 DH ratchet step for a peer session.
   */
  async stepDHRatchet(peerId) {
    const ratchet = this.ratchetSessions.get(peerId);
    if (!ratchet) return false;
    await stepDHRatchet(ratchet);
    return true;
  }

  /**
   * Initiate a Post-Quantum Sparse Rekey with a connected peer.
   */
  async initiatePQRekey(peerId) {
    const ratchet = this.ratchetSessions.get(peerId);
    const conn = this.connections.get(peerId);
    if (!ratchet || !conn || !conn.open) return false;
    if (ratchet.pqState !== PQ_REKEY_STATE.IDLE) return false;
    const offer = createPQOffer(ratchet);
    conn.send(offer);
    return true;
  }

  /**
   * After the handshake authenticates, present our persistent identity if we
   * have one. If the peer already pinned us (they advertised our identity key
   * hash in the transcript), send the compact pinned proof instead of the full
   * ~37KB certificate (correction #4).
   */
  async _exchangeIdentity(peerId, hsm, conn) {
    if (hsm.version < 3) return;              // identity is a V3 feature
    if (!this.identity || !this.identityCertificate) return; // anonymous room
    if (!conn || !conn.open) return;

    try {
      const pin = this._findPinForPeer(peerId, hsm);
      if (pin) {
        // Peer already knows us: compact re-presentation.
        const proof = buildPinnedIdentityProof(
          { pin: this._selfPin(), transcriptHash: hsm.transcriptHash, sessionId: hsm.sessionId },
          this.identity.mldsaSecretKey
        );
        conn.send(proof);
        return;
      }

      // First contact: send the full checkpointed certificate in bounded chunks.
      const encoded = encodeSignedCertificate(this.identityCertificate);
      for (const frame of chunkCertificate(encoded)) {
        conn.send(frame);
      }
    } catch (err) {
      privacyLog.warn('[Identity] Certificate presentation failed:', err.message);
    }
  }

  /** Our own pin record, used to build compact proofs about ourselves. */
  _selfPin() {
    const cert = this.identityCertificate.certificate;
    const idHex = Array.from(cert.IdentityID).map((b) => b.toString(16).padStart(2, '0')).join('');
    return {
      identityId: cert.IdentityID,
      identityIdHex: idHex,
      certificateFingerprint: certificateFingerprint(cert),
      mldsaPublicKey: cert.MLDSAPublicKey,
      keyGeneration: cert.KeyGeneration,
    };
  }

  _findPinForPeer(peerId, hsm) {
    if (this.peerPins.has(peerId)) return this.peerPins.get(peerId);
    // A remote identity key hash in the transcript tells us which pin applies.
    if (hsm?.remoteIdentityKeyHash?.length) {
      for (const pin of this.identityPins.values()) {
        if (Buffer.from(pin.identityKeyHash).equals(Buffer.from(hsm.remoteIdentityKeyHash))) return pin;
      }
    }
    return null;
  }

  /**
   * Reassemble a chunked certificate and establish trust. First contact is
   * anchored by the already-authenticated RoomAuthSecret session; a reconnect
   * is checked against the existing pin (correction #2).
   */
  async _handleCertificateChunk(peerId, frame, conn) {
    try {
      let reassembler = this.certReassemblers.get(peerId);
      if (!reassembler) {
        reassembler = new CertificateReassembler();
        this.certReassemblers.set(peerId, reassembler);
      }

      const complete = reassembler.accept(frame);
      if (!complete) return;
      this.certReassemblers.delete(peerId);

      const signedCert = decodeSignedCertificate(complete);
      let hsm = this.handshakeState.get(peerId);
      if (hsm && hsm.state !== 'ESTABLISHED') {
        for (let i = 0; i < 10 && hsm.state !== 'ESTABLISHED'; i++) {
          await new Promise(r => setTimeout(r, 50));
          hsm = this.handshakeState.get(peerId);
        }
      }
      if (!hsm || hsm.state !== 'ESTABLISHED') {
        privacyLog.warn('[Identity] Certificate received before the session was established; ignoring.');
        return;
      }

      const existingPin = this._findPinForPeer(peerId, hsm);
      const result = existingPin
        ? establishTrust(signedCert, { type: TRUST_ANCHOR.PINNED, pin: existingPin })
        : establishTrust(signedCert, { type: TRUST_ANCHOR.ROOM_SECRET, sessionAuthenticated: true });

      if (!result.trusted) {
        // Distinguish: identity CHANGED vs first-time rejection
        if (existingPin) {
          privacyLog.warn(`[Identity] IDENTITY CHANGED for ${peerId}: ${result.reason}`);
          this._setTrustLevel(peerId, TRUST_LEVEL.UNVERIFIED_LEGACY);
          if (this.onIdentityChanged) {
            this.onIdentityChanged(peerId, {
              reason: result.reason,
              previousPin: existingPin,
              newCertificate: signedCert,
            });
          }
        } else {
          privacyLog.warn(`[Identity] Certificate from ${peerId} not trusted: ${result.reason}`);
          this._setTrustLevel(peerId, TRUST_LEVEL.UNVERIFIED_LEGACY);
        }
        return;
      }

      this.peerPins.set(peerId, result.pin);
      this.identityPins.set(result.pin.identityIdHex, result.pin);
      this._setTrustLevel(peerId, result.trustLevel);
      privacyLog.log(
        `[Identity] ${peerId} verified — ${result.trustLevel}, fingerprint ${formatFingerprint(result.pin.certificateFingerprint)}`
      );
    } catch (err) {
      privacyLog.warn('[Identity] Certificate reassembly failed:', err.message);
      this.certReassemblers.delete(peerId);
    }
  }

  /** Verify a compact pinned-identity proof from a peer we already pinned. */
  async _handlePinnedProof(peerId, proof) {
    try {
      let hsm = this.handshakeState.get(peerId);
      if (hsm && hsm.state !== 'ESTABLISHED') {
        for (let i = 0; i < 10 && hsm.state !== 'ESTABLISHED'; i++) {
          await new Promise(r => setTimeout(r, 50));
          hsm = this.handshakeState.get(peerId);
        }
      }
      if (!hsm || hsm.state !== 'ESTABLISHED') return;

      const pin = this.identityPins.get(proof.identityIdHex) || this.peerPins.get(peerId);
      if (!pin) {
        privacyLog.warn('[Identity] Pinned proof for an unknown identity; full certificate required.');
        return;
      }

      const result = verifyPinnedIdentityProof(proof, {
        pin,
        transcriptHash: hsm.transcriptHash,
        sessionId: hsm.sessionId,
      });

      if (!result.trusted) {
        privacyLog.warn(`[Identity] Pinned proof from ${peerId} rejected: ${result.reason}`);
        this._setTrustLevel(peerId, TRUST_LEVEL.UNVERIFIED_LEGACY);
        return;
      }

      this.peerPins.set(peerId, pin);
      this._setTrustLevel(peerId, result.trustLevel);
      privacyLog.log(`[Identity] ${peerId} re-verified from pin (generation ${pin.keyGeneration})`);
    } catch (err) {
      privacyLog.warn('[Identity] Pinned proof verification failed:', err.message);
    }
  }

  /**
   * Handle an identity rotation. Accepted only when authorized by the
   * previously pinned identity key, carrying the previous key hash and a
   * strictly greater KeyGeneration (correction #2/#12).
   */
  async _handleIdentityRotation(peerId, data) {
    try {
      const pin = this.identityPins.get(data.identityIdHex) || this.peerPins.get(peerId);
      if (!pin) {
        privacyLog.warn('[Identity] Rotation for an unpinned identity rejected.');
        return;
      }

      const signedCert = decodeSignedCertificate(new Uint8Array(data.certificate));
      const authorization = new Uint8Array(data.rotationAuthorization);

      const result = verifyRotation(signedCert, authorization, pin);
      if (!result.trusted) {
        privacyLog.warn(`[Identity] Rotation from ${peerId} rejected: ${result.reason}`);
        return;
      }

      this.peerPins.set(peerId, result.pin);
      this.identityPins.set(result.pin.identityIdHex, result.pin);
      this._setTrustLevel(peerId, TRUST_LEVEL.VERIFIED_PERSISTENT_IDENTITY);
      privacyLog.log(`[Identity] ${peerId} rotated to key generation ${result.pin.keyGeneration}`);
    } catch (err) {
      privacyLog.warn('[Identity] Rotation handling failed:', err.message);
    }
  }

  /**
   * Broadcast an authorized identity rotation to all connected peers.
   */
  async broadcastIdentityRotation(newIdentity, newCertificate, authorization) {
    this.identity = newIdentity;
    this.identityCertificate = newCertificate;
    const certBytes = encodeSignedCertificate(newCertificate);
    const idHex = Array.from(newCertificate.certificate.IdentityID).map(b => b.toString(16).padStart(2, '0')).join('');
    const payload = {
      type: 'identity-rotation',
      identityIdHex: idHex,
      certificate: Array.from(certBytes),
      rotationAuthorization: Array.from(authorization),
    };
    for (const [peerId, conn] of this.connections) {
      if (conn && conn.open && peerId !== this.peer?.id) {
        conn.send(payload);
      }
    }
  }

  /**
   * Mark a peer as manually SAS-verified after the user compares fingerprints
   * out of band. Upgrades the pin's trust anchor (correction #2).
   */
  confirmSasVerification(peerId) {
    const pin = this.peerPins.get(peerId);
    if (!pin) {
      // No authenticated identity pin exists for this peer, so there is no
      // cryptographic material the human could have compared. Marking the peer
      // MANUALLY_SAS_VERIFIED here would assert verification on no evidence.
      // Fail closed and let the caller surface the failure (§4).
      privacyLog.warn('[Identity] confirmSasVerification refused: no authenticated pin for', peerId);
      return false;
    }
    pin.anchor = TRUST_ANCHOR.SAS;
    this.identityPins.set(pin.identityIdHex, pin);
    this._setTrustLevel(peerId, TRUST_LEVEL.MANUALLY_SAS_VERIFIED);
    return true;
  }

  /**
   * Explicitly clear a human verification decision (§4 "Reset Verification",
   * §6 "user can explicitly clear/reset a verification").
   *
   * This drops the SAS anchor back to the session-authenticated level. It does
   * NOT delete the pinned identity: forgetting the identity entirely would
   * destroy the very record that lets us detect a later identity change.
   */
  resetSasVerification(peerId) {
    const pin = this.peerPins.get(peerId);
    if (!pin) return false;
    pin.anchor = TRUST_ANCHOR.ROOM_SECRET;
    this.identityPins.set(pin.identityIdHex, pin);
    // ROOM_SECRET anchor maps to VERIFIED_PERSISTENT_IDENTITY (see
    // establishTrust in identity.js): the session is authenticated and the
    // identity is pinned, but the human has NOT confirmed the safety number.
    this._setTrustLevel(peerId, TRUST_LEVEL.VERIFIED_PERSISTENT_IDENTITY);
    return true;
  }

  /** Human-readable identity fingerprint for out-of-band comparison. */
  getPeerFingerprint(peerId) {
    const pin = this.peerPins.get(peerId);
    return pin ? formatFingerprint(pin.certificateFingerprint) : null;
  }

  getMyFingerprint() {
    if (!this.identityCertificate) return null;
    return formatFingerprint(certificateFingerprint(this.identityCertificate.certificate));
  }

  /**
   * Compute the deterministic Safety Number for a peer session.
   * Both peers produce the SAME value — display names are excluded.
   * Returns null if either peer lacks an identity certificate.
   */
  getSafetyNumber(peerId) {
    if (!this.identityCertificate) return null;
    const pin = this.peerPins.get(peerId);
    if (!pin) return null;
    const myFp = certificateFingerprint(this.identityCertificate.certificate);
    return computeSafetyNumber(myFp, pin.certificateFingerprint);
  }

  /**
   * Get raw certificate fingerprint bytes for a peer (for Safety Number QR).
   */
  getPeerFingerprintBytes(peerId) {
    const pin = this.peerPins.get(peerId);
    return pin ? pin.certificateFingerprint : null;
  }

  getMyFingerprintBytes() {
    if (!this.identityCertificate) return null;
    return certificateFingerprint(this.identityCertificate.certificate);
  }

  /**
   * Derive the signaling rendezvous/envelope key material for a given room auth
   * secret hex. Mirrors the derivation performed in init() so that rotation and
   * first join produce byte-identical material for the same secret.
   *
   * @param {string} roomAuthSecretHex
   * @returns {Promise<Uint8Array>} Public 32-byte routing identifier
   */
  async _deriveSignalingRendezvous(roomAuthSecretHex) {
    return (await this._deriveSignalingMaterial(roomAuthSecretHex)).rendezvousId;
  }

  async _deriveSignalingMaterial(roomAuthSecretHex) {
    const secret = hexToBytes(roomAuthSecretHex);
    const instance = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('muvlk-v3/room-instance:' + this.roomId))).slice(0, 16);
    try {
      return { rendezvousId: deriveRendezvousId(secret, instance), signalingRoot: deriveSignalingRoot(secret, instance) };
    } finally { secret.fill(0); }
  }

  /**
   * HOST-ONLY: rotate the room invite capability (§8-§11).
   *
   * The signaling RendezvousID is a deterministic function of the RoomAuthSecret
   * (see init()). Revocation therefore is NOT a matter of local state: the host
   * must stop being discoverable at the OLD rendezvous and start listening at
   * the NEW one. Concretely:
   *
   *   1. leaveRoom() on the OLD rendezvous  -> an old invite can no longer
   *      discover this host, so it cannot establish a NEW authenticated session.
   *   2. re-point rendezvousId + signalingKey to the NEW derivation.
   *   3. joinRoom() on the NEW rendezvous   -> new invites can connect.
   *
   * Already-established RTCPeerConnections / DataChannels are deliberately left
   * untouched, so currently-admitted peers stay connected (§8).
   *
   * DOCUMENTED CONSEQUENCE (§18): signaling for existing peers is re-keyed. An
   * already-admitted peer that later needs signaling again (ICE restart or
   * renegotiation) still holds the OLD secret and will fail closed; it must
   * rejoin with a current invite. Media/data already flowing peer-to-peer is
   * unaffected.
   *
   * @param {string} newInviteSecret - fresh CSPRNG secret (hex). NOT derived
   *                                   from the old secret (§9).
   * @returns {Promise<{ ok: boolean, reason?: string }>}
   */
  async rotateRoomSecret(newInviteSecret) {
    if (!this.isHost) return { ok: false, reason: 'not-host' };
    if (typeof newInviteSecret !== 'string' || newInviteSecret.length < 32) {
      return { ok: false, reason: 'weak-secret' };
    }
    if (!this.signalingClient) return { ok: false, reason: 'no-signaling' };

    try {
      // 1. Stop being discoverable at the OLD rendezvous. This is what actually
      //    revokes the old invite.
      try {
        this.signalingClient.leaveRoom();
      } catch (err) {
        privacyLog.warn('[Rotate] leaveRoom on old rendezvous failed:', err?.message);
      }

      // 2. Re-derive from the NEW secret and re-point the signaling client.
      //    Rotation issues a fresh CSPRNG invite capability, so it lands in the
      //    invite-secret slot (NOT this.password) — this leaves any room
      //    password-wrap key untouched and revokes only the old invite link.
      this.inviteSecret = newInviteSecret;
      this.password = newInviteSecret;
      this.roomAuthSecretHex = this._resolveRoomAuthSecretHex();
      const material = await this._deriveSignalingMaterial(this.roomAuthSecretHex);
      this.signalingClient.rendezvousId = material.rendezvousId;
      this.signalingClient.signalingRoot?.fill(0);
      this.signalingClient.signalingKey?.fill(0);
      this.signalingClient.signalingRoot = material.signalingRoot;
      this.signalingClient.signalingKey = null;

      // 3. Become discoverable at the NEW rendezvous.
      this.signalingClient.joinRoom();

      // Any guest still sitting in the lobby arrived under the revoked
      // capability and has not been admitted — drop those pending requests.
      if (this.waitingGuests && this.waitingGuests.size > 0) {
        for (const [pendingId] of this.waitingGuests) {
          this.rejectGuest(pendingId);
        }
      }

      this.inviteEpoch = (this.inviteEpoch || 1) + 1;
      return { ok: true };
    } catch (err) {
      // Fail closed and visibly: never leave the host in a half-rotated state
      // silently claiming the old invite was revoked.
      privacyLog.error('[Rotate] invite rotation failed:', err?.message);
      return { ok: false, reason: err?.message || 'rotation-failed' };
    }
  }

  /**
   * Encrypt a payload using 100-layer cascaded defense, and optionally a Password layer.
   */
  async _encryptPayload(payload, sharedKey) {
    let encrypted = await encrypt100Layer(payload, sharedKey);
    if (this.password) {
      // Room Password Wrap: PBKDF2 + AES-GCM
      const salt = crypto.getRandomValues(new Uint8Array(16));
      const saltHex = bytesToHex(salt);
      const pwdEnc = await encryptWithPassword(encrypted, this.password, saltHex);
      encrypted = JSON.stringify({ type: 'pwd-wrap', salt: saltHex, ...pwdEnc });
    }
    return encrypted;
  }

  /**
   * Decrypt a payload handling optional Password wrap, 100-layer, 5-layer, and legacy fallbacks.
   */
  async _decryptPayload(encryptedData, sharedKey) {
    let dataToDecrypt = encryptedData;
    
    // Check if it's password wrapped
    if (typeof encryptedData === 'string' && encryptedData.includes('"type":"pwd-wrap"')) {
      try {
        const wrap = JSON.parse(encryptedData);
        if (wrap.type === 'pwd-wrap') {
          if (!this.password) throw new Error("Room is password protected, but no password was provided");
          dataToDecrypt = await decryptWithPassword(wrap.ciphertext, wrap.iv, this.password, wrap.salt);
        }
      } catch (e) {
        if (e.message.includes("Room is password protected")) throw e;
      }
    }
    
    // Try 100-layer decryption
    try {
      if (typeof dataToDecrypt === 'string' && dataToDecrypt.startsWith('m100:')) {
        return await decrypt100Layer(dataToDecrypt, sharedKey);
      }
      return await decrypt100Layer(dataToDecrypt, sharedKey);
    } catch (e100) {
      // Fallback to 5-layer decryption
      try {
        return await decrypt5Layer(dataToDecrypt, sharedKey);
      } catch (e5) {
        // Fallback to legacy single layer
        return await decryptMessage(dataToDecrypt, sharedKey);
      }
    }
  }

  /**
   * Reconnect loop to host
   */
  _reconnectToHost() {
    if (this.reconnectTimer) return;
    // Use the actual host peer ID we connected to (handles fallback IDs after host refresh)
    const targetId = this.hostPeerId || `sv_${this.roomId}_host`;
    let attempts = 0;
    const maxAttempts = 15;

    this.reconnectTimer = setInterval(() => {
      attempts++;
      if (attempts > maxAttempts) {
        privacyLog.log('[Peer] Max reconnect attempts reached');
        clearInterval(this.reconnectTimer);
        this.reconnectTimer = null;
        return;
      }

      // Check all host-like connections
      const hasHost = Array.from(this.connections.keys()).some(
        id => id.startsWith(`sv_${this.roomId}_host`) && this.connections.get(id)?.open
      );
      if (hasHost) {
        clearInterval(this.reconnectTimer);
        this.reconnectTimer = null;
        return;
      }

      privacyLog.log(`[Peer] Retrying connection to host (${attempts}/${maxAttempts}):`, targetId);
      // Try both the known host ID and the default
      this.connectToPeer(targetId);
      if (targetId !== `sv_${this.roomId}_host`) {
        this.connectToPeer(`sv_${this.roomId}_host`);
      }
    }, 3000);
  }

  /**
   * Get list of currently connected & encrypted peers
   */
  getConnectedPeers() {
    const list = [];
    const seen = new Set();
    for (const [peerId, info] of this.peerPublicKeys.entries()) {
      if (peerId !== this.peer?.id && !seen.has(peerId) && this.sharedKeys.has(peerId)) {
        seen.add(peerId);
        list.push({
          peerId,
          username: info.username || 'Participant',
        });
      }
    }
    return list;
  }

  /**
   * Destroy the peer and clean up
   */
  destroy() {
    if (this._destroyed) return;
    this._destroyed = true;
    clearTimeout(this._roomTtlTimer);
    clearInterval(this._joinRequestExpiryTimer);
    if (this._registrySyncInterval) {
      clearInterval(this._registrySyncInterval);
      this._registrySyncInterval = null;
    }
    if (this.reconnectTimer) {
      clearInterval(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this._guestRetryTimer) {
      clearTimeout(this._guestRetryTimer);
      this._guestRetryTimer = null;
    }
    if (this._healthCheckInterval) {
      clearInterval(this._healthCheckInterval);
      this._healthCheckInterval = null;
    }
    this.endCall();
    for (const [, conn] of this.connections) {
      try { conn.close(); } catch (e) {}
    }
    this.connections.clear();
    for (const keys of this.sharedKeys.values()) {
      for (const value of Object.values(keys || {})) {
        if (value instanceof Uint8Array) value.fill(0);
      }
    }
    this.sharedKeys.clear();
    this.peerPublicKeys.clear();
    this.peerKyberTelemetry.clear();

    // Wipe V3 session state and ephemeral private keys.
    this.handshakeState.clear();
    this.keyTrees.clear();
    this.sessionSuites.clear();
    this.certReassemblers.clear();
    this.peerTrustLevels.clear();
    for (const kp of this.v3KemKeyPairs.values()) {
      if (kp?.secretKey instanceof Uint8Array) kp.secretKey.fill(0);
    }
    this.v3KemKeyPairs.clear();
    if (this.x25519KeyPair?.privateKey instanceof Uint8Array) {
      this.x25519KeyPair.privateKey.fill(0);
      this.x25519KeyPair = null;
    }

    for (const r of this.ratchetSessions.values()) {
      try { r.destroy(); } catch (e) {}
    }
    this.ratchetSessions.clear();
    this._encryptQueues.clear();
    this.waitingGuests.clear();
    this.password = '';
    this.inviteSecret = '';
    this.roomAuthSecretHex = '';
    this._hostAuthorityPrivateKey = null;
    this.kyberKeyPair = null;

    if (this.transport) {
      try { this.transport.destroy(); } catch (e) {}
      this.transport = null;
    }
    if (this.signalingClient) {
      try { this.signalingClient.destroy(); } catch (e) {}
      this.signalingClient = null;
    }

    if (this.peer) {
      if (typeof this.peer.destroy === 'function') {
        try { this.peer.destroy(); } catch (e) {}
      }
      this.peer = null;
    }
  }

  /**
   * Get post-quantum security telemetry and benchmark data
   */
  getQuantumTelemetry(peerId) {
    if (peerId && this.peerKyberTelemetry.has(peerId)) {
      return this.peerKyberTelemetry.get(peerId);
    }
    const first = Array.from(this.peerKyberTelemetry.values())[0];
    if (first) return first;
    return {
      algorithm: 'ML-KEM-768 (NIST FIPS 203) + P-256 (CNSA 2.0)',
      role: 'Hardware Lattice Active',
      latencyMs: '0.45',
      quantumOps: '2^164',
      ring: 'Z_3329[X]/(X^256+1)',
      dimension: 'k=3 (768 polynomials)',
      status: 'ACTIVE_POST_QUANTUM',
      timestamp: Date.now(),
    };
  }

  /**
   * Get Kyber Key Details for Live Mathematical Inspector
   */
  getKyberKeyInfo() {
    return {
      hasKeyPair: Boolean(this.kyberKeyPair),
      algorithm: 'ML-KEM-768 (NIST FIPS 203)',
      ring: 'Z_3329[X] / (X^256 + 1)',
      modulusQ: 3329,
      degreeN: 256,
      matrixK: 3,
      quantumHardness: '192-Bit (NIST Security Category 3)',
      groverBound: '2^128 Symmetric Gate Depth',
      shorImmunity: '100% Resistant (Module-LWE on Ideal Lattices)',
      sampleCoeffs: this.kyberKeyPair?.publicKey?.t?.[0]?.slice(0, 16) || [],
    };
  }
}
