// ============================================================
// MUVLK Phase 6 — Transport Adapter Interface
// Stable abstraction between application/crypto and transport.
// ============================================================

import { TransportState, CryptoState } from './transportTypes.js';

/**
 * TransportAdapter — Base class defining the stable transport interface.
 * 
 * Existing chat/crypto code talks to this abstraction rather than directly
 * to PeerJS or RTCPeerConnection. Concrete implementations:
 *   - NativeWebRTCTransport (production)
 *   - PeerJSLegacyTransport (DEV-only migration adapter)
 */
export class TransportAdapter {
  constructor() {
    /** @type {string|null} Our ephemeral transport peer ID */
    this.localPeerId = null;

    /** @type {Map<string, TransportState>} peerId -> transport state */
    this.peerTransportStates = new Map();

    /** @type {Map<string, CryptoState>} peerId -> crypto auth state */
    this.peerCryptoStates = new Map();

    // ---- Event Callbacks ----
    /** @type {function(string):void} Called when transport peer ID assigned */
    this.onOpen = null;
    /** @type {function(Error):void} */
    this.onError = null;
    /** @type {function(string):void} peerId — transport-level connection established */
    this.onPeerConnected = null;
    /** @type {function(string):void} peerId — transport-level disconnection */
    this.onPeerDisconnected = null;
    /** @type {function(string, any):void} (peerId, data) — message received on data channel */
    this.onMessage = null;
    /** @type {function(string, MediaStreamTrack, MediaStream[]):void} (peerId, track, streams) */
    this.onTrack = null;
    /** @type {function(string, string):void} (peerId, newState) — transport state change */
    this.onConnectionStateChange = null;
    /** @type {function(string, MediaStream):void} (peerId, stream) — incoming call */
    this.onCallIncoming = null;
    /** @type {function(string):void} (peerId) — call ended */
    this.onCallEnd = null;
  }

  // ---- Room Lifecycle ----

  /**
   * Create a room and register with signaling server.
   * @param {string} roomId
   * @param {string} username
   * @param {object} options - { connectionMode, password, roomAuthSecret, roomInstanceId, ... }
   * @returns {Promise<string>} our transport peer ID
   */
  async createRoom(roomId, username, options = {}) {
    throw new Error('TransportAdapter.createRoom() not implemented');
  }

  /**
   * Join an existing room via signaling server.
   * @param {string} roomId
   * @param {string} username
   * @param {object} options
   * @returns {Promise<string>} our transport peer ID
   */
  async joinRoom(roomId, username, options = {}) {
    throw new Error('TransportAdapter.joinRoom() not implemented');
  }

  // ---- Peer Connection ----

  /**
   * Initiate a WebRTC connection to a specific peer.
   * @param {string} remotePeerId
   */
  connectPeer(remotePeerId) {
    throw new Error('TransportAdapter.connectPeer() not implemented');
  }

  /**
   * Send data to a specific peer over the data channel.
   * @param {string} peerId
   * @param {Uint8Array|object} data - binary or JSON-serializable data
   */
  send(peerId, data) {
    throw new Error('TransportAdapter.send() not implemented');
  }

  /**
   * Broadcast data to all connected peers.
   * @param {Uint8Array|object} data
   */
  broadcast(data) {
    throw new Error('TransportAdapter.broadcast() not implemented');
  }

  /**
   * Disconnect a specific peer.
   * @param {string} peerId
   */
  disconnectPeer(peerId) {
    throw new Error('TransportAdapter.disconnectPeer() not implemented');
  }

  /**
   * Close all connections and clean up.
   */
  close() {
    throw new Error('TransportAdapter.close() not implemented');
  }

  // ---- Media ----

  /**
   * Start a call to a peer by adding media tracks.
   * @param {string} peerId
   * @param {MediaStream} localStream
   * @param {object} metadata
   */
  startCall(peerId, localStream, metadata = {}) {
    throw new Error('TransportAdapter.startCall() not implemented');
  }

  /**
   * Answer an incoming call from a peer.
   * @param {string} peerId
   * @param {MediaStream} localStream
   */
  answerCall(peerId, localStream) {
    throw new Error('TransportAdapter.answerCall() not implemented');
  }

  /**
   * End all active calls.
   */
  endCall() {
    throw new Error('TransportAdapter.endCall() not implemented');
  }

  /**
   * Replace a media track (e.g., for screen share).
   * @param {string} peerId
   * @param {MediaStreamTrack} oldTrack
   * @param {MediaStreamTrack} newTrack
   */
  replaceTrack(peerId, oldTrack, newTrack) {
    throw new Error('TransportAdapter.replaceTrack() not implemented');
  }

  // ---- ICE Management ----

  /**
   * Restart ICE for a specific peer connection.
   * @param {string} peerId
   */
  restartIce(peerId) {
    throw new Error('TransportAdapter.restartIce() not implemented');
  }

  // ---- Stats & Connection Info ----

  /**
   * Get connection statistics for a peer.
   * @param {string} peerId
   * @returns {Promise<{ connectionType: 'DIRECT'|'RELAYED'|'UNKNOWN', rtt: number|null, localCandidateType: string, remoteCandidateType: string }>}
   */
  async getConnectionStats(peerId) {
    throw new Error('TransportAdapter.getConnectionStats() not implemented');
  }

  /**
   * Check if a peer's data channel is open and ready for application data.
   * @param {string} peerId
   * @returns {boolean}
   */
  isDataChannelOpen(peerId) {
    return false;
  }

  /**
   * Get list of connected peer IDs with open data channels.
   * @returns {string[]}
   */
  getConnectedPeerIds() {
    return [];
  }

  // ---- State Queries (Correction #10) ----

  /**
   * Get the transport-level connection state for a peer.
   * @param {string} peerId
   * @returns {TransportState}
   */
  getTransportState(peerId) {
    return this.peerTransportStates.get(peerId) || TransportState.IDLE;
  }

  /**
   * Set the crypto/auth state for a peer (called by PeerManager after handshake).
   * @param {string} peerId
   * @param {CryptoState} state
   */
  setCryptoState(peerId, state) {
    this.peerCryptoStates.set(peerId, state);
  }

  /**
   * Get the crypto/auth state for a peer.
   * @param {string} peerId
   * @returns {CryptoState}
   */
  getCryptoState(peerId) {
    return this.peerCryptoStates.get(peerId) || CryptoState.NONE;
  }

  /**
   * Check if a peer is fully ready for application-layer encrypted messaging.
   * Requires: DataChannel OPEN + MUVLK handshake complete + ratchet initialized.
   * @param {string} peerId
   * @returns {boolean}
   */
  isFullyReady(peerId) {
    const tState = this.getTransportState(peerId);
    const cState = this.getCryptoState(peerId);
    return (
      tState === TransportState.CONNECTED &&
      this.isDataChannelOpen(peerId) &&
      (cState === CryptoState.TRIPLE_RATCHET_ACTIVE ||
       cState === CryptoState.PEER_IDENTITY_VERIFIED ||
       cState === CryptoState.CRYPTO_HANDSHAKE_COMPLETE)
    );
  }
}
