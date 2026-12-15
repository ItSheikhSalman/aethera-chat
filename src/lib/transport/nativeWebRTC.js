import { privacyLog } from '../privacyLog.js';
// ============================================================
// MUVLK Phase 6 — Native WebRTC Transport
// Replaces PeerJS with browser-native RTCPeerConnection.
// Perfect negotiation pattern. Flow-controlled data channels.
//
// Corrections applied:
//   #6  — maxMessageSize inspection, conservative chunking
//   #7  — Ratchet-safe retry (encrypt once, retry envelope)
//   #10 — Separate transport/crypto states
//   #11 — Real relay verification via stats
// ============================================================

import { TransportAdapter } from './transportAdapter.js';
import { getIceConfig, verifyConnectionType } from './iceConfig.js';
import {
  TransportState,
  CryptoState,
  ConnectionMode,
  TransportFrameType,
  encodeTransportFrame,
  decodeTransportFrame,
  TRANSPORT_CHUNK_FALLBACK_SIZE,
  TRANSPORT_SEND_QUEUE_HIGH_WATERMARK,
  TRANSPORT_SEND_QUEUE_LOW_WATERMARK,
  TRANSPORT_SEND_QUEUE_MAX_BYTES,
  MAX_ICE_RESTARTS,
  ICE_RESTART_BACKOFF_BASE_MS,
  DISCONNECTED_RECOVERY_WINDOW_MS,
  SignalingSizeLimits,
  MAX_LOGICAL_FRAME_BYTES,
  MAX_CHUNK_BYTES,
  MAX_TOTAL_CHUNKS,
  MAX_CONCURRENT_REASSEMBLIES_PER_PEER,
  MAX_REASSEMBLY_BYTES_PER_PEER,
  REASSEMBLY_TIMEOUT_MS,
  TRANSPORT_FRAME_HEADER_SIZE_V2,
} from './transportTypes.js';
import { generateTransportPeerId, transportPeerIdToHex } from './signalingCrypto.js';
import { randomBytes } from '@noble/hashes/utils.js';

const DATA_CHANNEL_LABEL = 'muvlk-control-v3';

// DIRECT mode briefly holds new peer connections until TURN credentials arrive,
// so peers behind different NATs get a relay candidate. If TURN is slow or not
// configured, connections continue with STUN/host candidates after this window.
const TURN_WAIT_MS = 4000;
// Refresh TURN credentials this long before they expire.
const TURN_REFRESH_MARGIN_MS = 120000;
// Bound on ICE candidates buffered for an offer that is waiting on TURN.
const MAX_DEFERRED_CANDIDATES = 64;

/**
 * Per-peer connection state managed by NativeWebRTCTransport.
 */
class PeerConnectionState {
  constructor(peerIdHex, pc, isPolite) {
    this.peerIdHex = peerIdHex;
    this.pc = pc;
    this.dataChannel = null;
    this.isPolite = isPolite;

    // Ephemeral 128-bit transport session ID bound to this connection (Point 15)
    this.transportSessionId = randomBytes(16);

    // Perfect negotiation state
    this.makingOffer = false;
    this.ignoreOffer = false;
    this.isSettingRemoteAnswerPending = false;

    // ICE restart tracking
    this.iceRestartCount = 0;
    this.iceRestartTimer = null;

    // Disconnected recovery
    this.disconnectedTimer = null;

    // ICE candidate queue (before remote description)
    this.pendingCandidates = [];
    this.remoteDescriptionSet = false;

    // Send queue with flow control (Correction #6)
    this.sendQueue = [];
    this.sendQueueHead = 0;
    this.sendRetryTimer = null;
    this.sendQueueBytes = 0;
    this.sendPaused = false;

    // Max message size (Correction #6 & Point 17)
    this.maxMessageSize = TRANSPORT_CHUNK_FALLBACK_SIZE;

    // Monotonic uint64 Frame ID counter per transport session (Point 15)
    this.nextFrameId = 0n;

    // Transport frame deduplication (Correction #7)
    this.receivedFrameIds = new Set();
    this.receivedFrameIdLimit = 10000;

    // Reassembly DoS Controls (Point 16)
    this.activeReassemblies = new Map(); // frameKey -> { frameId, frameType, totalChunks, transportSessionId, createdAt, chunks, received, totalSize }
    this.activeReassemblyBytes = 0;

    // Media senders
    this.mediaSenders = new Map(); // trackId -> RTCRtpSender
  }

  destroy() {
    if (this.sendRetryTimer) clearTimeout(this.sendRetryTimer);
    this.sendRetryTimer = null;
    if (this.iceRestartTimer) clearTimeout(this.iceRestartTimer);
    if (this.disconnectedTimer) clearTimeout(this.disconnectedTimer);
    this.sendQueue = [];
    this.sendQueueHead = 0;
    this.sendQueueBytes = 0;
    this.sendCompletions?.clear();
    this.sendPaused = false;
    this.pendingCandidates = [];
    this.receivedFrameIds.clear();
    this.activeReassemblies.clear();
    this.activeReassemblyBytes = 0;
    try {
      if (this.dataChannel) this.dataChannel.close();
    } catch (e) { /* ignore */ }
    try {
      this.pc.close();
    } catch (e) { /* ignore */ }
  }
}

/**
 * NativeWebRTCTransport — Production transport using browser-native WebRTC.
 */
export class NativeWebRTCTransport extends TransportAdapter {
  /**
   * @param {import('./signalingClient.js').SignalingClient} signalingClient
   * @param {object} options
   * @param {string} options.connectionMode - ConnectionMode value
   * @param {object} [options.turnCredentials] - { username, credential, urls, expiresAt }
   * @param {RTCConfiguration} [options.iceConfig] - explicit integration ICE policy
   */
  constructor(signalingClient, options = {}) {
    super();
    this.signalingClient = signalingClient;
    this.connectionMode = options.connectionMode || ConnectionMode.DIRECT;
    this.turnCredentials = options.turnCredentials || null;
    this.iceConfig = options.iceConfig || null;

    /** @type {Uint8Array} */
    this.transportPeerId = signalingClient.transportPeerId;
    this.localPeerId = transportPeerIdToHex(this.transportPeerId);

    /** @type {Map<string, PeerConnectionState>} peerHex -> state */
    this.peers = new Map();

    // Media streams
    this.localStream = null;
    this.screenStream = null;

    this._destroyed = false;

    // RELAY_ONLY fail-closed queues: peers we must connect to but cannot until
    // TURN credentials arrive. Flushed by onTurnCredentials. Without this, any
    // peer discovered before the credential round-trip completes is dropped
    // permanently and RELAY_ONLY calls never connect.
    this._pendingConnects = new Set();     // peerHex we should initiate to
    this._pendingOffers = new Map();        // peerHex -> latest deferred offer sdp
    this._pendingRemoteCandidates = new Map(); // peerHex -> candidates for a deferred offer
    // Peers that reached CONNECTED. disconnectPeer reports a departure for
    // these even if the link had already degraded (RECONNECTING/FAILED), so
    // the room's member list does not keep ghosts.
    this._connectedPeers = new Set();

    // TURN credential lifecycle. Credentials can only be requested after the
    // server has accepted ROOM_JOIN (it rejects requests from sockets that are
    // not in a room), so the request is sent when PEER_LIST arrives.
    this._awaitingTurn = false;
    this._turnWaitTimer = null;
    this._turnRefreshTimer = null;
    this._turnUnavailable = false;

    // Wire up signaling events
    this._bindSignalingEvents();
  }

  /** True when the current mode requires TURN credentials we don't yet have. */
  _blockedOnTurn() {
    if (this.turnCredentials) return false;
    if (this.connectionMode === ConnectionMode.RELAY_ONLY) return true;
    return this.connectionMode === ConnectionMode.DIRECT && this._awaitingTurn;
  }

  _usesSignaledTurn() {
    return !this.iceConfig
      && (this.connectionMode === ConnectionMode.DIRECT || this.connectionMode === ConnectionMode.RELAY_ONLY);
  }

  _hasFreshTurnCredentials() {
    const creds = this.turnCredentials;
    if (!creds) return false;
    if (!creds.expiresAt) return true;
    return creds.expiresAt - Date.now() > TURN_REFRESH_MARGIN_MS / 2;
  }

  /** Ask the signaling server for TURN credentials. Call only after the room join is accepted. */
  _requestTurnAfterJoin() {
    if (this._destroyed || !this._usesSignaledTurn() || this._turnUnavailable) return;
    if (this._hasFreshTurnCredentials()) return;
    if (this._awaitingTurn) return;
    this._awaitingTurn = true;
    try {
      this.signalingClient.requestTurnCredentials();
    } catch (e) {
      privacyLog.warn('[NativeWebRTC] TURN credential request failed:', e?.message);
      this._stopAwaitingTurn();
      return;
    }
    clearTimeout(this._turnWaitTimer);
    this._turnWaitTimer = setTimeout(() => {
      this._turnWaitTimer = null;
      if (!this._awaitingTurn) return;
      privacyLog.warn('[NativeWebRTC] TURN credentials did not arrive in time; continuing without relay');
      this._stopAwaitingTurn();
    }, TURN_WAIT_MS);
  }

  _stopAwaitingTurn() {
    this._awaitingTurn = false;
    clearTimeout(this._turnWaitTimer);
    this._turnWaitTimer = null;
    this._flushTurnDeferred();
  }

  _scheduleTurnRefresh() {
    clearTimeout(this._turnRefreshTimer);
    this._turnRefreshTimer = null;
    const expiresAt = this.turnCredentials?.expiresAt;
    if (!expiresAt) return;
    const delay = expiresAt - Date.now() - TURN_REFRESH_MARGIN_MS;
    if (delay < 60000) return;
    this._turnRefreshTimer = setTimeout(() => {
      this._turnRefreshTimer = null;
      if (this._destroyed || !this.signalingClient.connected) return;
      try { this.signalingClient.requestTurnCredentials(); }
      catch (e) { privacyLog.warn('[NativeWebRTC] TURN refresh failed:', e?.message); }
    }, delay);
  }

  /** Give existing connections the new relay servers; restart ones that already failed. */
  _applyTurnToExistingPeers() {
    for (const [peerHex, state] of this.peers) {
      const pc = state.pc;
      if (!pc || pc.connectionState === 'closed') continue;
      try {
        const current = pc.getConfiguration();
        pc.setConfiguration({ ...current, iceServers: getIceConfig(this.connectionMode, this.turnCredentials).iceServers });
      } catch (e) {
        privacyLog.warn('[NativeWebRTC] Could not apply TURN to existing peer:', e?.message);
        continue;
      }
      if (pc.iceConnectionState === 'failed' || pc.iceConnectionState === 'disconnected') {
        this.restartIce(peerHex);
      }
    }
  }

  /** Replay connects/offers that were held while waiting for TURN. */
  _flushTurnDeferred() {
    if (this._destroyed || this._blockedOnTurn()) return;
    if (this._pendingConnects.size > 0) {
      const toConnect = [...this._pendingConnects];
      this._pendingConnects.clear();
      for (const peerHex of toConnect) this.connectPeer(peerHex);
    }
    if (this._pendingOffers.size > 0) {
      const offers = [...this._pendingOffers.entries()];
      this._pendingOffers.clear();
      for (const [peerHex, sdp] of offers) {
        const candidates = this._pendingRemoteCandidates.get(peerHex) || [];
        this._pendingRemoteCandidates.delete(peerHex);
        // _handleRemoteOffer creates the peer state synchronously, so buffered
        // candidates queued afterwards land in its pendingCandidates list.
        const replay = this._handleRemoteOffer(peerHex, sdp);
        for (const candidate of candidates) {
          this._handleRemoteIceCandidate(peerHex, candidate).catch(() => {});
        }
        replay.catch((e) =>
          privacyLog.warn('[NativeWebRTC] Deferred offer replay failed:', e?.message)
        );
      }
    }
    this._pendingRemoteCandidates.clear();
  }

  // ---- Room Lifecycle ----

  async createRoom(roomId, username, options = {}) {
    this.signalingClient.joinRoom();
    return this.localPeerId;
  }

  async joinRoom(roomId, username, options = {}) {
    this.signalingClient.joinRoom();
    return this.localPeerId;
  }

  // ---- Peer Connection ----

  connectPeer(remotePeerHex) {
    if (this.peers.has(remotePeerHex) || remotePeerHex === this.localPeerId) return;
    // RELAY_ONLY before credentials: defer instead of failing closed forever.
    if (this._blockedOnTurn()) {
      this._pendingConnects.add(remotePeerHex);
      return;
    }
    this._createPeerConnection(remotePeerHex, true);
  }

  send(peerIdHex, data, onSent) {
    const state = this.peers.get(peerIdHex);
    if (!state || !state.dataChannel || state.dataChannel.readyState !== 'open') {
      return false;
    }

    let payload;
    if (data instanceof Uint8Array || data instanceof ArrayBuffer) {
      payload = data instanceof Uint8Array ? data : new Uint8Array(data);
    } else {
      // JSON control messages
      payload = new TextEncoder().encode(JSON.stringify(data));
    }

    // Chunk and send with flow control (Correction #6)
    this._sendWithFlowControl(state, payload, TransportFrameType.CONTROL, onSent);
    return true;
  }

  broadcast(data) {
    for (const peerHex of this.peers.keys()) {
      this.send(peerHex, data);
    }
  }

  disconnectPeer(peerIdHex) {
    const state = this.peers.get(peerIdHex);
    const transportState = this.peerTransportStates.get(peerIdHex);
    // Drop any deferred (TURN-blocked) work for a peer that has now left.
    this._pendingConnects.delete(peerIdHex);
    this._pendingOffers.delete(peerIdHex);
    this._pendingRemoteCandidates.delete(peerIdHex);
    if (state) {
      state.destroy();
      this.peers.delete(peerIdHex);
    }
    this.peerTransportStates.delete(peerIdHex);
    this.peerCryptoStates.delete(peerIdHex);
    const wasConnected = this._connectedPeers.delete(peerIdHex) || transportState === TransportState.CONNECTED;
    if (wasConnected) {
      if (this.onPeerDisconnected) this.onPeerDisconnected(peerIdHex);
    }
  }

  close() {
    this._destroyed = true;
    for (const [peerHex, state] of this.peers) {
      state.destroy();
      this.peerTransportStates.delete(peerHex);
      this.peerCryptoStates.delete(peerHex);
    }
    this.peers.clear();
    this._connectedPeers.clear();
    this._pendingConnects.clear();
    this._pendingOffers.clear();
    this._pendingRemoteCandidates.clear();
    clearTimeout(this._turnWaitTimer);
    clearTimeout(this._turnRefreshTimer);
    this._turnWaitTimer = null;
    this._turnRefreshTimer = null;
    this._awaitingTurn = false;
    this._stopLocalMedia();
    this.signalingClient.destroy();
  }

  destroy() {
    this.close();
  }

  disconnect() {
    this.close();
  }

  // ---- Media ----

  _secureMediaEndpoints(state) {
    try { this.onMediaEndpointReady?.(state.peerIdHex, state.pc); }
    catch (error) {
      for (const sender of state.pc.getSenders()) {
        try { state.pc.removeTrack(sender); } catch { /* Already closed. */ }
      }
      throw error;
    }
  }

  startCall(peerIdHex, localStream, metadata = {}) {
    const state = this.peers.get(peerIdHex);
    if (!state || state.pc.signalingState === 'closed') throw new Error('Participant is disconnected');

    this._secureMediaEndpoints(state);

    this.localStream = localStream;
    const updates = [];
    for (const track of localStream.getTracks()) {
      if (track.readyState === 'ended') continue;
      const existing = state.pc.getSenders().find(sender => sender.track === track);
      if (existing) continue;
      const reusable = state.pc.getTransceivers?.().find(t =>
        !t.stopped && t.receiver.track.kind === track.kind &&
        (!t.sender.track || t.sender.track.kind === track.kind)
      );
      if (reusable) {
        this._secureMediaEndpoints(state);
        reusable.direction = 'sendrecv';
        updates.push(reusable.sender.replaceTrack(track));
        reusable.sender.setStreams?.(localStream);
        state.mediaSenders.set(track.kind, reusable.sender);
        continue;
      }
      const sender = state.pc.addTrack(track, localStream);
      state.mediaSenders.set(track.kind, sender);
      this._secureMediaEndpoints(state);
    }
    return Promise.all(updates);
  }

  answerCall(peerIdHex, localStream) {
    // In native WebRTC, answering just means adding tracks — negotiation is automatic
    return this.startCall(peerIdHex, localStream);
  }

  endCall() {
    for (const [, state] of this.peers) {
      for (const [trackId, sender] of state.mediaSenders) {
        try {
          state.pc.removeTrack(sender);
        } catch (e) { /* ignore */ }
      }
      state.mediaSenders.clear();
    }
    this._stopLocalMedia();
  }

  async replaceTrack(peerIdHex, oldTrack, newTrack) {
    const state = this.peers.get(peerIdHex);
    if (!state) return;

    for (const sender of state.pc.getSenders()) {
      if (sender.track === oldTrack || (oldTrack && sender.track?.kind === oldTrack.kind)) {
        this._secureMediaEndpoints(state);
        await sender.replaceTrack(newTrack);
        if (newTrack) {
          state.mediaSenders.set(newTrack.kind, sender);
        }
        break;
      }
    }
  }

  async setVideoTrack(peerIdHex, track, stream) {
    const state = this.peers.get(peerIdHex);
    if (!state) throw new Error('Participant is disconnected');
    const transceiver = state.pc.getTransceivers().find(t => !t.stopped && t.receiver.track.kind === 'video');
    this._secureMediaEndpoints(state);
    if (transceiver) {
      await transceiver.sender.replaceTrack(track);
      transceiver.direction = track ? 'sendrecv' : 'recvonly';
      if (stream) transceiver.sender.setStreams?.(stream);
      state.mediaSenders.set('video', transceiver.sender);
    } else if (track) {
      state.mediaSenders.set('video', state.pc.addTrack(track, stream));
      this._secureMediaEndpoints(state);
    }
  }

  // ---- ICE Management ----

  restartIce(peerIdHex) {
    const state = this.peers.get(peerIdHex);
    if (!state) return;

    if (state.iceRestartCount >= MAX_ICE_RESTARTS) {
      privacyLog.error(`[NativeWebRTC] Max ICE restarts reached for ${peerIdHex}`);
      this._setTransportState(peerIdHex, TransportState.FAILED);
      return;
    }

    state.iceRestartCount++;
    const delay = ICE_RESTART_BACKOFF_BASE_MS * Math.pow(2, state.iceRestartCount - 1);

    privacyLog.log(`[NativeWebRTC] ICE restart ${state.iceRestartCount}/${MAX_ICE_RESTARTS} for ${peerIdHex} (delay ${delay}ms)`);

    state.iceRestartTimer = setTimeout(() => {
      if (state.pc.connectionState !== 'closed') {
        state.pc.restartIce();
        this._setTransportState(peerIdHex, TransportState.RECONNECTING);
      }
    }, delay);
  }

  // ---- Stats (Correction #11) ----

  async getConnectionStats(peerIdHex) {
    const state = this.peers.get(peerIdHex);
    if (!state) {
      return { connectionType: 'UNKNOWN', rtt: null, localCandidateType: 'unknown', remoteCandidateType: 'unknown' };
    }

    const stats = await verifyConnectionType(state.pc);

    // Get RTT from stats
    let rtt = null;
    try {
      const rtcStats = await state.pc.getStats();
      for (const [, report] of rtcStats) {
        if (report.type === 'candidate-pair' && report.nominated && report.state === 'succeeded') {
          rtt = report.currentRoundTripTime ? report.currentRoundTripTime * 1000 : null;
          break;
        }
      }
    } catch (e) { /* ignore */ }

    return { ...stats, rtt };
  }

  isDataChannelOpen(peerIdHex) {
    const state = this.peers.get(peerIdHex);
    return state?.dataChannel?.readyState === 'open';
  }

  getConnectedPeerIds() {
    const ids = [];
    for (const [peerHex, state] of this.peers) {
      if (state.dataChannel?.readyState === 'open') {
        ids.push(peerHex);
      }
    }
    return ids;
  }

  // ---- Private: Peer Connection Setup ----

  _createPeerConnection(remotePeerHex, initiator) {
    if (this._destroyed) return null;
    const iceConfig = this.iceConfig || getIceConfig(this.connectionMode, this.turnCredentials);

    // Relay-only fail closed: if no TURN credentials, refuse connection
    if (this.connectionMode === ConnectionMode.RELAY_ONLY && !this.turnCredentials) {
      privacyLog.error('[NativeWebRTC] Relay-only mode requires TURN credentials. Failing closed.');
      if (this.onError) {
        this.onError(new Error('Privacy relay unavailable: TURN credentials missing'));
      }
      return null;
    }

    const pc = new RTCPeerConnection(iceConfig);

    // Determine negotiation role: POLITE vs IMPOLITE
    // Lexicographic comparison of ephemeral transport peer IDs
    const isPolite = this.localPeerId < remotePeerHex;

    const state = new PeerConnectionState(remotePeerHex, pc, isPolite);
    this.peers.set(remotePeerHex, state);
    this._setTransportState(remotePeerHex, TransportState.NEGOTIATING);

    // ---- Perfect Negotiation ----

    pc.onnegotiationneeded = async () => {
      try {
        state.makingOffer = true;
        await pc.setLocalDescription();
        this.signalingClient.sendOffer(remotePeerHex, pc.localDescription);
      } catch (err) {
        privacyLog.error('[NativeWebRTC] onnegotiationneeded error:', err);
      } finally {
        state.makingOffer = false;
      }
    };

    pc.onicecandidate = ({ candidate }) => {
      if (candidate) {
        this.signalingClient.sendIceCandidate(remotePeerHex, candidate);
      } else {
        this.signalingClient.sendIceComplete(remotePeerHex);
      }
    };

    pc.oniceconnectionstatechange = () => {
      const iceState = pc.iceConnectionState;
      privacyLog.log(`[NativeWebRTC] ICE state: ${iceState} for ${remotePeerHex}`);

      switch (iceState) {
        case 'connected':
        case 'completed':
          state.iceRestartCount = 0;
          if (state.disconnectedTimer) {
            clearTimeout(state.disconnectedTimer);
            state.disconnectedTimer = null;
          }
          break;

        case 'disconnected':
          // Allow short recovery window before treating as failure
          state.disconnectedTimer = setTimeout(() => {
            if (pc.iceConnectionState === 'disconnected') {
              privacyLog.warn(`[NativeWebRTC] Peer ${remotePeerHex} disconnected recovery timeout`);
              this.restartIce(remotePeerHex);
            }
          }, DISCONNECTED_RECOVERY_WINDOW_MS);
          break;

        case 'failed':
          this.restartIce(remotePeerHex);
          break;

        case 'closed':
          this._setTransportState(remotePeerHex, TransportState.CLOSED);
          break;
      }
    };

    pc.onconnectionstatechange = () => {
      const connState = pc.connectionState;
      privacyLog.log(`[NativeWebRTC] Connection state: ${connState} for ${remotePeerHex}`);

      switch (connState) {
        case 'connecting':
          this._setTransportState(remotePeerHex, TransportState.ICE_CONNECTING);
          break;
        case 'connected':
          this._setTransportState(remotePeerHex, TransportState.CONNECTED);
          this._detectMaxMessageSize(state);
          break;
        case 'disconnected':
          this._setTransportState(remotePeerHex, TransportState.RECONNECTING);
          break;
        case 'failed':
          this._setTransportState(remotePeerHex, TransportState.FAILED);
          break;
        case 'closed':
          this._setTransportState(remotePeerHex, TransportState.CLOSED);
          this.disconnectPeer(remotePeerHex);
          break;
      }
    };

    // ---- Media Track Handling ----

    pc.ontrack = (event) => {
      try { this._secureMediaEndpoints(state); }
      catch {
        event.track.stop();
        return;
      }
      if (this.onTrack) {
        this.onTrack(remotePeerHex, event.track, event.streams);
      }
    };

    // ---- Data Channel ----

    if (initiator) {
      const dc = pc.createDataChannel(DATA_CHANNEL_LABEL, {
        ordered: true,
      });
      this._setupDataChannel(state, dc);
    }

    pc.ondatachannel = (event) => {
      if (event.channel.label === DATA_CHANNEL_LABEL) {
        this._setupDataChannel(state, event.channel);
      }
    };

    return state;
  }

  _setupDataChannel(state, dc) {
    state.dataChannel = dc;
    dc.binaryType = 'arraybuffer';

    // Flow control (Correction #6)
    dc.bufferedAmountLowThreshold = TRANSPORT_SEND_QUEUE_LOW_WATERMARK;

    dc.onopen = () => {
      privacyLog.log(`[NativeWebRTC] DataChannel open with ${state.peerIdHex}`);
      this._detectMaxMessageSize(state);
      this._drainSendQueue(state);
      // Flush any pending candidates
      this._flushCandidateQueue(state);
      // Transport is connected — but crypto is NOT yet verified (Correction #10)
      this._setTransportState(state.peerIdHex, TransportState.CONNECTED);
      this.setCryptoState(state.peerIdHex, CryptoState.TRANSPORT_CONNECTED);
      if (this.onPeerConnected) this.onPeerConnected(state.peerIdHex);
    };

    dc.onmessage = (event) => {
      this._handleDataChannelMessage(state, event.data);
    };

    dc.onclose = () => {
      if (state.sendRetryTimer) clearTimeout(state.sendRetryTimer);
      state.sendRetryTimer = null;
      privacyLog.log(`[NativeWebRTC] DataChannel closed with ${state.peerIdHex}`);
      if (this.peers.get(state.peerIdHex) === state) this.disconnectPeer(state.peerIdHex);
    };

    dc.onerror = (event) => {
      privacyLog.error(`[NativeWebRTC] DataChannel error with ${state.peerIdHex}:`, event);
    };

    dc.onbufferedamountlow = () => {
      state.sendPaused = false;
      this._drainSendQueue(state);
    };
  }

  // ---- Flow Control & Chunking (Correction #6) ----

  _detectMaxMessageSize(state) {
    try {
      // Inspect SCTP max message size where browser supports it
      if (state.pc.sctp && state.pc.sctp.maxMessageSize) {
        state.maxMessageSize = Math.min(
          state.pc.sctp.maxMessageSize,
          TRANSPORT_CHUNK_FALLBACK_SIZE
        );
      }
    } catch (e) {
      // Browser may not expose this — use conservative fallback
      state.maxMessageSize = TRANSPORT_CHUNK_FALLBACK_SIZE;
    }
  }

  /**
   * Send data with flow control and chunking.
   * Correction #7: The payload passed here is ALREADY encrypted.
   * Transport chunking happens AFTER encryption. Never re-encrypt on retry.
   * Point 15: Uses monotonic uint64 FrameID and V2 framing bound to TransportSessionID.
   * Point 17: Uses min(safe fallback, pc.sctp.maxMessageSize).
   */
  _sendWithFlowControl(state, payload, frameType, onSent) {
    const maxSctp = (state.pc?.sctp?.maxMessageSize && state.pc.sctp.maxMessageSize > 0)
      ? state.pc.sctp.maxMessageSize
      : TRANSPORT_CHUNK_FALLBACK_SIZE;
    const safeMax = Math.min(TRANSPORT_CHUNK_FALLBACK_SIZE, maxSctp);
    const chunkSize = Math.floor(safeMax) - TRANSPORT_FRAME_HEADER_SIZE_V2;
    if (chunkSize < 1) throw new Error('SCTP message limit is too small for a transport frame.');

    const totalChunks = Math.max(1, Math.ceil(payload.length / chunkSize));
    if (payload.length > MAX_LOGICAL_FRAME_BYTES || totalChunks > MAX_TOTAL_CHUNKS) {
      throw new Error('Message exceeds transport reassembly limits.');
    }
    const wireBytes = payload.length + totalChunks * TRANSPORT_FRAME_HEADER_SIZE_V2;
    if (state.sendQueueBytes + wireBytes > TRANSPORT_SEND_QUEUE_MAX_BYTES) throw new Error('Participant message queue is full. Wait for delivery before retrying.');
    const frameId = state.nextFrameId++;

    for (let i = 0; i < totalChunks; i++) {
      const start = i * chunkSize;
      const end = Math.min(start + chunkSize, payload.length);
      const chunk = payload.slice(start, end);
      const frame = encodeTransportFrame(
        frameType,
        frameId,
        i,
        totalChunks,
        chunk,
        state.transportSessionId
      );

      state.sendQueue.push(frame);
      state.sendQueueBytes += frame.length;
      if (onSent && i === totalChunks - 1) {
        // Report transport acceptance only after the final encrypted frame drains.
        (state.sendCompletions ||= new Map()).set(frame, onSent);
      }
    }
    this._drainSendQueue(state);
  }

  _sendFrame(state, frame) {
    if (!state.dataChannel || state.dataChannel.readyState !== 'open') return false;

    try {
      if (state.dataChannel.bufferedAmount + frame.length > TRANSPORT_SEND_QUEUE_HIGH_WATERMARK) {
        return false;
      }
      state.dataChannel.send(frame.buffer);
      return true;
    } catch (err) {
      privacyLog.error('[NativeWebRTC] Send error:', err);
      return false;
    }
  }

  _drainSendQueue(state) {
    if (state.sendRetryTimer) { clearTimeout(state.sendRetryTimer); state.sendRetryTimer = null; }
    while (state.sendQueueHead < state.sendQueue.length) {
      const frame = state.sendQueue[state.sendQueueHead];
      if (!this._sendFrame(state, frame)) {
        state.sendPaused = true;
        if (state.dataChannel?.readyState === 'open') state.sendRetryTimer = setTimeout(() => this._drainSendQueue(state), 50);
        break;
      }
      state.sendQueue[state.sendQueueHead++] = null;
      state.sendQueueBytes -= frame.length;
      const completed = state.sendCompletions?.get(frame);
      state.sendCompletions?.delete(frame);
      try { completed?.(); } catch { /* Application callbacks cannot stop draining. */ }
    }
    if (state.sendQueueHead === state.sendQueue.length) {
      state.sendQueue = []; state.sendQueueHead = 0; state.sendPaused = false;
    } else if (state.sendQueueHead >= 1024 && state.sendQueueHead * 2 >= state.sendQueue.length) {
      state.sendQueue = state.sendQueue.slice(state.sendQueueHead); state.sendQueueHead = 0;
    }
  }

  // ---- Data Channel Message Handling ----

  _handleDataChannelMessage(state, rawData) {
    try {
      let data;
      if (rawData instanceof ArrayBuffer) {
        const buf = new Uint8Array(rawData);
        // Supports V1 (14 bytes) and V2 (34 bytes) framing
        if (buf.length >= 14 && (buf[0] === 1 || buf[0] === 2)) {
          const frame = decodeTransportFrame(buf);

          // Deduplicate transport frames (Correction #7 & Point 15)
          const sessHex = frame.transportSessionId ? _bytesToHex(frame.transportSessionId) : '';
          const frameKey = `${sessHex}:${String(frame.frameId)}:${frame.chunkIndex}`;
          if (state.receivedFrameIds.has(frameKey)) {
            return; // Duplicate frame — safe to ignore
          }
          state.receivedFrameIds.add(frameKey);
          if (state.receivedFrameIds.size > state.receivedFrameIdLimit) {
            const entries = Array.from(state.receivedFrameIds);
            state.receivedFrameIds = new Set(entries.slice(entries.length - state.receivedFrameIdLimit / 2));
          }

          // For single-chunk frames, deliver immediately
          if (frame.totalChunks === 1) {
            data = this._parsePayload(frame.payload);
          } else {
            data = this._reassembleChunkedFrame(state, frame);
            if (!data) return; // Not all chunks received yet
          }
        } else {
          // Raw binary — pass through
          data = this._parsePayload(buf);
        }
      } else if (typeof rawData === 'string') {
        data = JSON.parse(rawData);
      } else {
        return;
      }

      if (data && this.onMessage) {
        this.onMessage(state.peerIdHex, data);
      }
    } catch (err) {
      privacyLog.error('[NativeWebRTC] DataChannel message error:', err);
    }
  }

  _parsePayload(payload) {
    try {
      const text = new TextDecoder().decode(payload);
      return JSON.parse(text);
    } catch (e) {
      return payload;
    }
  }

  // Strict Reassembly DoS Controls (Point 16)
  _reassembleChunkedFrame(state, frame) {
    if (!state.activeReassemblies) state.activeReassemblies = new Map();

    // 1. Validate chunk and frame bounds BEFORE allocation
    if (frame.totalChunks === 0 || frame.totalChunks > MAX_TOTAL_CHUNKS) {
      throw new Error(`Total chunks out of bounds: ${frame.totalChunks} > ${MAX_TOTAL_CHUNKS}`);
    }
    if (frame.chunkIndex >= frame.totalChunks) {
      throw new Error(`Chunk index out of range: ${frame.chunkIndex} >= ${frame.totalChunks}`);
    }
    if (frame.payload.length > MAX_CHUNK_BYTES) {
      throw new Error(`Chunk payload exceeds limit: ${frame.payload.length} > ${MAX_CHUNK_BYTES}`);
    }

    // 2. Timeout cleanup: prune reassemblies older than REASSEMBLY_TIMEOUT_MS
    const now = Date.now();
    for (const [k, b] of state.activeReassemblies) {
      if (now - b.createdAt > REASSEMBLY_TIMEOUT_MS) {
        state.activeReassemblyBytes -= b.totalSize;
        state.activeReassemblies.delete(k);
      }
    }

    const sessHex = frame.transportSessionId ? _bytesToHex(frame.transportSessionId) : '';
    const key = `${sessHex}:${String(frame.frameId)}`;

    // 3. Enforce concurrent reassembly limit per peer
    if (!state.activeReassemblies.has(key)) {
      if (state.activeReassemblies.size >= MAX_CONCURRENT_REASSEMBLIES_PER_PEER) {
        throw new Error(`Max concurrent reassemblies per peer exceeded: ${MAX_CONCURRENT_REASSEMBLIES_PER_PEER}`);
      }
      if (state.activeReassemblyBytes + frame.payload.length > MAX_REASSEMBLY_BYTES_PER_PEER) {
        throw new Error(`Reassembly byte quota per peer exceeded: ${MAX_REASSEMBLY_BYTES_PER_PEER}`);
      }

      state.activeReassemblies.set(key, {
        frameId: frame.frameId,
        frameType: frame.frameType,
        totalChunks: frame.totalChunks,
        transportSessionId: frame.transportSessionId,
        createdAt: now,
        chunks: new Array(frame.totalChunks),
        received: 0,
        totalSize: 0,
      });
    }

    const buffer = state.activeReassemblies.get(key);

    // 4. Validate chunk consistency across all chunks of the frame
    if (buffer.frameType !== frame.frameType || buffer.totalChunks !== frame.totalChunks) {
      state.activeReassemblyBytes -= buffer.totalSize;
      state.activeReassemblies.delete(key);
      throw new Error('Conflicting frame metadata detected across chunks (type or totalChunks mismatch)');
    }

    if (frame.transportSessionId && buffer.transportSessionId && !_arraysEqual(frame.transportSessionId, buffer.transportSessionId)) {
      state.activeReassemblyBytes -= buffer.totalSize;
      state.activeReassemblies.delete(key);
      throw new Error('Conflicting TransportSessionID detected across chunks for same frameId');
    }

    // 5. Handle chunk storage and detect duplicate-conflicting chunks
    if (buffer.chunks[frame.chunkIndex]) {
      if (!_arraysEqual(buffer.chunks[frame.chunkIndex], frame.payload)) {
        state.activeReassemblyBytes -= buffer.totalSize;
        state.activeReassemblies.delete(key);
        throw new Error('Conflicting payload data detected for identical chunkIndex');
      }
      return null; // Exact duplicate chunk already stored
    }

    // Check memory quota before adding
    if (state.activeReassemblyBytes + frame.payload.length > MAX_REASSEMBLY_BYTES_PER_PEER) {
      state.activeReassemblyBytes -= buffer.totalSize;
      state.activeReassemblies.delete(key);
      throw new Error('Reassembly byte quota exceeded');
    }

    buffer.chunks[frame.chunkIndex] = frame.payload;
    buffer.received++;
    buffer.totalSize += frame.payload.length;
    state.activeReassemblyBytes += frame.payload.length;

    // 6. Check if reassembly is complete
    if (buffer.received === frame.totalChunks) {
      if (buffer.totalSize > MAX_LOGICAL_FRAME_BYTES) {
        state.activeReassemblyBytes -= buffer.totalSize;
        state.activeReassemblies.delete(key);
        throw new Error(`Reassembled logical frame exceeds limit: ${buffer.totalSize} > ${MAX_LOGICAL_FRAME_BYTES}`);
      }

      const complete = new Uint8Array(buffer.totalSize);
      let offset = 0;
      for (let i = 0; i < buffer.totalChunks; i++) {
        const chunk = buffer.chunks[i];
        if (!chunk) {
          state.activeReassemblyBytes -= buffer.totalSize;
          state.activeReassemblies.delete(key);
          throw new Error('Missing chunk during final reassembly pass');
        }
        complete.set(chunk, offset);
        offset += chunk.length;
      }

      state.activeReassemblyBytes -= buffer.totalSize;
      state.activeReassemblies.delete(key);

      return this._parsePayload(complete);
    }

    return null;
  }

  // ---- Signaling Event Handlers ----

  _bindSignalingEvents() {
    this.signalingClient.onPeerJoined = (peerIdHex) => {
      privacyLog.log(`[NativeWebRTC] Peer joined room: ${peerIdHex}`);
      // Only initiate if we are the "lower" ID (tie-breaker)
      if (this.localPeerId < peerIdHex) {
        this.connectPeer(peerIdHex);
      }
    };

    this.signalingClient.onPeerLeft = (peerIdHex) => {
      privacyLog.log(`[NativeWebRTC] Peer left room: ${peerIdHex}`);
      this.disconnectPeer(peerIdHex);
    };

    this.signalingClient.onPeerList = (peerIds) => {
      // PEER_LIST is the server's acknowledgement of ROOM_JOIN (also after a
      // reconnect re-join), so TURN credentials can be requested now. Doing it
      // before the join is accepted gets "Must be in a room" and no relay.
      this._requestTurnAfterJoin();
      for (const peerHex of peerIds) {
        if (peerHex !== this.localPeerId && !this.peers.has(peerHex)) {
          if (this.localPeerId < peerHex) {
            this.connectPeer(peerHex);
          }
        }
      }
    };

    this.signalingClient.onOffer = async (fromPeerHex, sdp) => {
      await this._handleRemoteOffer(fromPeerHex, sdp);
    };

    this.signalingClient.onAnswer = async (fromPeerHex, sdp) => {
      await this._handleRemoteAnswer(fromPeerHex, sdp);
    };

    this.signalingClient.onIceCandidate = async (fromPeerHex, candidate) => {
      await this._handleRemoteIceCandidate(fromPeerHex, candidate);
    };

    this.signalingClient.onIceRestart = (fromPeerHex) => {
      this.restartIce(fromPeerHex);
    };

    this.signalingClient.onTurnCredentials = (credentials) => {
      if (this._destroyed) return;
      this.turnCredentials = credentials;
      this._turnUnavailable = false;
      privacyLog.log('[NativeWebRTC] TURN relay credentials received');
      this._applyTurnToExistingPeers();
      this._scheduleTurnRefresh();
      // Flush anything we deferred while waiting for credentials.
      this._stopAwaitingTurn();
    };

    this.signalingClient.onTurnUnavailable = (reason) => {
      if (this._destroyed) return;
      // "not configured" is permanent for this server; other refusals (rate
      // limit, not in room yet) may succeed on the next join.
      if (/not configured/i.test(reason || '')) this._turnUnavailable = true;
      if (this._awaitingTurn) this._stopAwaitingTurn();
      if (this.connectionMode === ConnectionMode.RELAY_ONLY && !this.turnCredentials && this.onError) {
        this.onError(new Error('Privacy relay unavailable: TURN credentials missing'));
      }
    };
  }

  // ---- Perfect Negotiation: Handle Remote Offer ----

  async _handleRemoteOffer(fromPeerHex, sdp) {
    // Validate SDP size (Correction #5)
    if (sdp.sdp && sdp.sdp.length > SignalingSizeLimits.SDP_MAX_BYTES) {
      privacyLog.error('[NativeWebRTC] Oversized SDP rejected');
      return;
    }

    let state = this.peers.get(fromPeerHex);
    if (!state) {
      // RELAY_ONLY before credentials: stash the offer and answer it once TURN
      // credentials arrive, rather than dropping the inbound connection.
      if (this._blockedOnTurn()) {
        this._pendingOffers.set(fromPeerHex, sdp);
        return;
      }
      state = this._createPeerConnection(fromPeerHex, false);
      if (!state) return;
    }

    const pc = state.pc;
    const offerCollision = state.makingOffer || pc.signalingState !== 'stable';

    state.ignoreOffer = !state.isPolite && offerCollision;
    if (state.ignoreOffer) {
      privacyLog.log(`[NativeWebRTC] Ignoring colliding offer from ${fromPeerHex} (we are IMPOLITE)`);
      return;
    }

    try {
      state.isSettingRemoteAnswerPending = false;
      await pc.setRemoteDescription(new RTCSessionDescription(sdp));
      state.remoteDescriptionSet = true;
      this._flushCandidateQueue(state);

      await pc.setLocalDescription();
      this.signalingClient.sendAnswer(fromPeerHex, pc.localDescription);
    } catch (err) {
      privacyLog.error('[NativeWebRTC] handleRemoteOffer error:', err);
    }
  }

  // ---- Perfect Negotiation: Handle Remote Answer ----

  async _handleRemoteAnswer(fromPeerHex, sdp) {
    const state = this.peers.get(fromPeerHex);
    if (!state) return;

    try {
      state.isSettingRemoteAnswerPending = true;
      await state.pc.setRemoteDescription(new RTCSessionDescription(sdp));
      state.isSettingRemoteAnswerPending = false;
      state.remoteDescriptionSet = true;
      this._flushCandidateQueue(state);
    } catch (err) {
      state.isSettingRemoteAnswerPending = false;
      privacyLog.error('[NativeWebRTC] handleRemoteAnswer error:', err);
    }
  }

  // ---- ICE Candidate Handling ----

  async _handleRemoteIceCandidate(fromPeerHex, candidateInit) {
    const state = this.peers.get(fromPeerHex);
    if (!state) {
      // The offer is held while TURN credentials load; keep its candidates.
      if (this._pendingOffers.has(fromPeerHex)) {
        const list = this._pendingRemoteCandidates.get(fromPeerHex) || [];
        if (list.length < MAX_DEFERRED_CANDIDATES
            && !(candidateInit?.candidate && candidateInit.candidate.length > 1024)) {
          list.push(candidateInit);
          this._pendingRemoteCandidates.set(fromPeerHex, list);
        }
      }
      return;
    }

    // Bound pending candidates
    if (state.pendingCandidates.length >= SignalingSizeLimits.MAX_ICE_CANDIDATES) {
      privacyLog.warn('[NativeWebRTC] Too many ICE candidates from', fromPeerHex);
      return;
    }

    // Validate candidate string length
    if (candidateInit.candidate && candidateInit.candidate.length > 1024) {
      privacyLog.warn('[NativeWebRTC] Oversized ICE candidate rejected');
      return;
    }

    if (!state.remoteDescriptionSet) {
      state.pendingCandidates.push(candidateInit);
      return;
    }

    try {
      await state.pc.addIceCandidate(new RTCIceCandidate(candidateInit));
    } catch (err) {
      if (!state.ignoreOffer) {
        privacyLog.error('[NativeWebRTC] addIceCandidate error:', err);
      }
    }
  }

  _flushCandidateQueue(state) {
    for (const candidate of state.pendingCandidates) {
      try {
        state.pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch (err) {
        privacyLog.error('[NativeWebRTC] Flush candidate error:', err);
      }
    }
    state.pendingCandidates = [];
  }

  // ---- State Management ----

  _setTransportState(peerIdHex, newState) {
    const oldState = this.peerTransportStates.get(peerIdHex);
    this.peerTransportStates.set(peerIdHex, newState);
    if (newState === TransportState.CONNECTED) this._connectedPeers.add(peerIdHex);
    if (oldState !== newState && this.onConnectionStateChange) {
      this.onConnectionStateChange(peerIdHex, newState);
    }
  }

  // ---- Cleanup ----

  _stopLocalMedia() {
    if (this.localStream) {
      this.localStream.getTracks().forEach(t => t.stop());
      this.localStream = null;
    }
    if (this.screenStream) {
      this.screenStream.getTracks().forEach(t => t.stop());
      this.screenStream = null;
    }
  }
}

function _bytesToHex(bytes) {
  return Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join('');
}

function _arraysEqual(a, b) {
  if (a === b) return true;
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

