// ============================================================
// SecureVault Chat — PeerJS Connection Manager
// Handles P2P connections, data channels, and media streams
// ============================================================

import {
  generateKeyPair,
  exportPublicKey,
  importPublicKey,
  deriveSharedKey,
  encryptMessage,
  decryptMessage,
  bytesToHex,
  hexToBytes,
  encryptWithPassword,
  decryptWithPassword,
  sha256Digest,
} from './encryption';

// ICE Server configuration
const ICE_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun2.l.google.com:19302' },
  { urls: 'stun:stun3.l.google.com:19302' },
  { urls: 'stun:stun4.l.google.com:19302' },
];

/**
 * Create and manage a peer connection
 */
export class PeerManager {
  constructor() {
    this.peer = null;
    this.connections = new Map(); // peerId -> DataConnection
    this.mediaConnections = new Map(); // peerId -> MediaConnection
    this.keyPair = null;
    this.sharedKeys = new Map(); // peerId -> CryptoKey
    this.peerPublicKeys = new Map();
    this.localStream = null;
    this.screenStream = null;
    this.username = '';
    this.roomId = '';
    this.isHost = false;
    this.reconnectTimer = null;

    // Room configuration states
    this.isPrivate = false;
    this.password = '';
    this.requiresApproval = false;
    this.isLocked = false;
    this.waitingGuests = new Map(); // peerId -> { conn, username }
    this.kickedPeers = new Set();
    this.connectionSalts = new Map(); // peerId -> saltHex for private room auth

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
    this.onHandRaise = null;
    this.onReaction = null;
    this.onRemoteMute = null;
    this.onRemoteCameraOff = null;

    // Tracking
    this.hostPeerId = null;       // Actual host peer ID (may differ after host refresh)
    this.pendingConns = new Map(); // Unauthenticated incoming connections
  }

  /**
   * Initialize peer with room-based ID
   */
  async init(roomId, username, isHost, options = {}) {
    this.roomId = roomId;
    this.username = username;
    this.isHost = isHost;

    // Set configurations
    this.isPrivate = options.isPrivate || false;
    this.password = options.password || '';
    this.requiresApproval = options.requiresApproval || false;
    this.isLocked = false;

    // Generate encryption key pair
    this.keyPair = await generateKeyPair();

    // Dynamic import PeerJS (client-side only)
    const { Peer } = await import('peerjs');

    // Host: always use deterministic peer ID so guests can find it
    const peerId = isHost
      ? `sv_${roomId}_host`
      : `sv_${roomId}_guest_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

    let retryCount = 0;
    const maxRetries = 3;

    return new Promise((resolve, reject) => {
      const tryConnect = (id) => {
        this.peer = new Peer(id, {
          config: { iceServers: ICE_SERVERS },
          debug: 0,
        });

        this.peer.on('open', (openId) => {
          console.log('[Peer] Connected with ID:', openId);
          if (this.onPeerOpen) this.onPeerOpen(openId);

          if (!isHost) {
            this.connectToPeer(`sv_${roomId}_host`);
          }

          resolve(openId);
        });

        this.peer.on('connection', (conn) => {
          this._handleIncomingConnection(conn);
        });

        this.peer.on('call', (call) => {
          if (this.onCallIncoming) this.onCallIncoming(call);
        });

        this.peer.on('error', (err) => {
          console.error('[Peer] Error:', err.type, err.message);

          if (err.type === 'unavailable-id' && isHost) {
            if (retryCount < maxRetries) {
              retryCount++;
              console.log(`[Peer] Host ID is busy (unavailable-id). Retrying in 1.5s (Attempt ${retryCount}/${maxRetries})...`);
              this.peer.destroy();
              setTimeout(() => {
                tryConnect(id);
              }, 1500);
            } else {
              console.error('[Peer] Host ID remains unavailable after maximum retries.');
              if (this.onPeerError) this.onPeerError(err);
              reject(err);
            }
          } else if (err.type === 'peer-unavailable') {
            if (this.onPeerError) this.onPeerError(err);
          } else {
            if (this.onPeerError) this.onPeerError(err);
            reject(err);
          }
        });

        this.peer.on('disconnected', () => {
          console.log('[Peer] Disconnected from signaling server, reconnecting...');
          setTimeout(() => {
            if (this.peer && !this.peer.destroyed) {
              this.peer.reconnect();
            }
          }, 2000);
        });
      };

      tryConnect(peerId);
    });

  }

  /**
   * Connect to a remote peer
   */
  connectToPeer(remotePeerId) {
    if (this.connections.has(remotePeerId)) return;

    const conn = this.peer.connect(remotePeerId, {
      reliable: true,
      serialization: 'binary',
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
  _setupConnection(conn) {
    conn.on('open', async () => {
      console.log('[Peer] Data connection opened with:', conn.peer);

      if (this.isHost) {
        // 1. Check if room is locked
        if (this.isLocked) {
          console.log('[Peer] Connection rejected: Room is locked');
          conn.send({ type: 'auth-rejected', reason: 'room-locked' });
          setTimeout(() => conn.close(), 500);
          return;
        }

        // 2. Check if peer is kicked
        if (this.kickedPeers.has(conn.peer)) {
          console.log('[Peer] Connection rejected: Peer is kicked');
          conn.send({ type: 'auth-rejected', reason: 'kicked' });
          setTimeout(() => conn.close(), 500);
          return;
        }

        // 3. Unified Authentication Challenge
        if (!this.connectionSalts) this.connectionSalts = new Map();
        const saltHex = this.isPrivate ? bytesToHex(crypto.getRandomValues(new Uint8Array(16))) : null;
        if (saltHex) {
          this.connectionSalts.set(conn.peer, saltHex);
        }

        console.log('[Peer] Sending auth challenge. isPrivate:', this.isPrivate);
        conn.send({
          type: 'auth-challenge',
          salt: saltHex,
          isPrivate: this.isPrivate,
          requiresApproval: this.requiresApproval
        });
      } else {
        // Guest side: track all connections (host or peer-to-peer)
        const isHostConn = conn.peer.startsWith(`sv_${this.roomId}_host`);
        if (isHostConn) {
          // Store the actual host ID (may differ from standard if host refreshed)
          this.hostPeerId = conn.peer;
          this.connections.set(conn.peer, conn);
          console.log('[Peer] Connected to Host:', conn.peer);
        } else {
          // Guest-to-Guest mesh: immediate key exchange
          this.connections.set(conn.peer, conn);
          const publicKeyJwk = await exportPublicKey(this.keyPair.publicKey);
          conn.send({
            type: 'key-exchange',
            publicKey: publicKeyJwk,
            username: this.username,
          });
        }
      }
    });

    conn.on('data', async (data) => {
      await this._handleData(conn.peer, data, conn);
    });

    conn.on('close', () => {
      console.log('[Peer] Connection closed with:', conn.peer);

      const wasFullyConnected = this.sharedKeys.has(conn.peer);

      this.connections.delete(conn.peer);
      this.sharedKeys.delete(conn.peer);
      this.peerPublicKeys.delete(conn.peer);
      if (this.pendingConns) this.pendingConns.delete(conn.peer);

      if (this.isHost) {
        if (this.waitingGuests.has(conn.peer)) {
          this.waitingGuests.delete(conn.peer);
          if (this.onLobbyUpdate) {
            this.onLobbyUpdate(Array.from(this.waitingGuests.values()).map(g => ({ peerId: g.conn.peer, username: g.username })));
          }
        }
      }

      if (wasFullyConnected && this.onPeerDisconnected) {
        this.onPeerDisconnected(conn.peer);
      }

      // Guest: try to reconnect to host if we were properly connected before
      if (!this.isHost && wasFullyConnected && this.hostPeerId && conn.peer === this.hostPeerId) {
        console.log('[Peer] Host disconnected, attempting to reconnect...');
        this._reconnectToHost();
      }
    });

    conn.on('error', (err) => {
      console.error('[Peer] Connection error:', err);
    });
  }

  /**
   * Handle incoming data
   */
  async _handleData(peerId, data, conn) {
    // Get the connection — prefer the passed conn, fallback to tracked ones
    const getConn = () => conn || this.connections.get(peerId) || (this.pendingConns && this.pendingConns.get(peerId));

    // 1. Auth Challenge from Host → Guest responds
    if (data.type === 'auth-challenge') {
      console.log('[Peer] Received auth challenge. isPrivate:', data.isPrivate);
      try {
        const c = getConn();
        if (!c) { console.error('[Peer] No connection to respond to challenge'); return; }

        if (data.isPrivate) {
          const secretNonce = crypto.getRandomValues(new Uint8Array(32));
          const nonceHex = bytesToHex(secretNonce);
          const digestHex = await sha256Digest(nonceHex);
          const { ciphertext, iv } = await encryptWithPassword(nonceHex, this.password, data.salt);

          c.send({
            type: 'auth-response',
            isPrivate: true,
            ciphertext,
            iv,
            digest: digestHex,
            username: this.username
          });
        } else {
          c.send({
            type: 'auth-response',
            isPrivate: false,
            username: this.username
          });
        }
      } catch (err) {
        console.error('[Peer] Auth response failed:', err);
      }
      return;
    }

    // 2. Auth Response from Guest → Host verifies and admits/queues
    if (data.type === 'auth-response') {
      if (!this.isHost) return;
      console.log('[Peer] Auth response from:', data.username);

      // CRITICAL: reuse the EXISTING incoming connection — never create a new one
      const existingConn = (this.pendingConns && this.pendingConns.get(peerId)) || conn;
      if (!existingConn) {
        console.error('[Peer] No existing connection found for peer:', peerId);
        return;
      }

      const admitOrQueue = async () => {
        if (this.requiresApproval) {
          console.log('[Peer] Queuing guest in lobby:', data.username);
          this.waitingGuests.set(peerId, { conn: existingConn, username: data.username });
          existingConn.send({ type: 'auth-waiting' });
          if (this.onLobbyUpdate) {
            this.onLobbyUpdate(Array.from(this.waitingGuests.values()).map(g => ({ peerId: g.conn.peer, username: g.username })));
          }
        } else {
          // Directly admit to room
          await this.acceptGuest(peerId, data.username);
        }
      };

      try {
        if (data.isPrivate) {
          if (!this.connectionSalts) throw new Error('No salt map');
          const saltHex = this.connectionSalts.get(peerId);
          if (!saltHex) throw new Error('No salt for peer');

          const decryptedNonce = await decryptWithPassword(data.ciphertext, data.iv, this.password, saltHex);
          const checkDigest = await sha256Digest(decryptedNonce);

          if (checkDigest === data.digest) {
            console.log('[Peer] Password verified for:', data.username);
            await admitOrQueue();
          } else {
            throw new Error('Password mismatch');
          }
        } else {
          await admitOrQueue();
        }
      } catch (err) {
        console.error('[Peer] Auth failed for:', data.username, err.message);
        existingConn.send({ type: 'auth-rejected', reason: 'invalid-password' });
        setTimeout(() => existingConn.close(), 500);
      }
      return;
    }

    // 3. Lobby waiting (Guest receives this → show waiting screen)
    if (data.type === 'auth-waiting') {
      console.log('[Peer] In lobby waiting queue...');
      if (this.onLobbyWaiting) this.onLobbyWaiting();
      return;
    }

    // 4. Approved by Host (Guest receives host public key)
    if (data.type === 'auth-approved') {
      console.log('[Peer] Approved by Host. Starting key exchange...');
      try {
        const theirPublicKey = await importPublicKey(data.publicKey);
        this.peerPublicKeys.set(peerId, { key: theirPublicKey, username: data.username });

        const sharedKey = await deriveSharedKey(this.keyPair.privateKey, theirPublicKey);
        this.sharedKeys.set(peerId, sharedKey);

        // Send our public key back to host
        const guestPublicKeyJwk = await exportPublicKey(this.keyPair.publicKey);
        const c = getConn();
        if (c) {
          c.send({ type: 'key-exchange', publicKey: guestPublicKeyJwk, username: this.username });
        }

        // CRITICAL: signal the UI to leave the lobby waiting screen
        if (this.onLobbyAdmitted) this.onLobbyAdmitted();

        if (this.onEncryptionReady) this.onEncryptionReady(peerId, data.username);
      } catch (err) {
        console.error('[Peer] Key exchange after approval failed:', err);
      }
      return;
    }

    // 5. Auth Rejected
    if (data.type === 'auth-rejected') {
      console.error('[Peer] Rejected by Host. Reason:', data.reason);
      if (this.onPeerError) this.onPeerError({ type: 'auth-rejected', reason: data.reason });
      return;
    }

    // 6. Key Exchange (Host receives from guest after approval, or peer-to-peer)
    if (data.type === 'key-exchange') {
      if (data.username === this.username) {
        console.warn('[Peer] Detected self-connection, closing:', peerId);
        const c = getConn();
        if (c) c.close();
        this.connections.delete(peerId);
        return;
      }

      // Close any older stale connection for this same user
      for (const [existingId, info] of this.peerPublicKeys.entries()) {
        if (existingId !== peerId && info.username === data.username) {
          console.log('[Peer] Closing duplicate/stale connection for:', data.username);
          const oldConn = this.connections.get(existingId);
          if (oldConn) oldConn.close();
          this.connections.delete(existingId);
          this.sharedKeys.delete(existingId);
          this.peerPublicKeys.delete(existingId);
        }
      }

      const theirPublicKey = await importPublicKey(data.publicKey);
      this.peerPublicKeys.set(peerId, {
        key: theirPublicKey,
        username: data.username,
      });

      // Ensure connection is tracked
      if (!this.connections.has(peerId)) {
        const c = getConn();
        if (c) this.connections.set(peerId, c);
      }

      // Derive shared secret
      const sharedKey = await deriveSharedKey(this.keyPair.privateKey, theirPublicKey);
      this.sharedKeys.set(peerId, sharedKey);

      console.log('[Encryption] Shared key derived with:', data.username);
      if (this.onPeerConnected) {
        this.onPeerConnected(peerId);
      }
      if (this.onEncryptionReady) {
        this.onEncryptionReady(peerId, data.username);
      }

      // Host acts as coordinator: introduce new guest to existing guests (excluding self and same user)
      if (this.isHost) {
        const otherPeerIds = Array.from(this.connections.keys()).filter(id => {
          if (id === peerId) return false;
          const pInfo = this.peerPublicKeys.get(id);
          if (!pInfo || pInfo.username === data.username || pInfo.username === this.username) return false;
          return true;
        });
        if (otherPeerIds.length > 0) {
          const conn = this.connections.get(peerId);
          if (conn && conn.open) {
            console.log('[Peer] Sending mesh peer list to new guest:', otherPeerIds);
            conn.send({
              type: 'peer-list',
              peers: otherPeerIds,
            });
          }
        }
      }
      return;
    }

    // Peer list introduction (Mesh coordination)
    if (data.type === 'peer-list') {
      console.log('[Peer] Received peer list from host:', data.peers);
      data.peers.forEach(id => {
        if (id !== this.peer?.id && !this.connections.has(id)) {
          console.log('[Peer] Connecting to mesh peer:', id);
          this.connectToPeer(id);
        }
      });
      return;
    }

    // Encrypted message
    if (data.type === 'encrypted-message') {
      const sharedKey = this.sharedKeys.get(peerId);
      if (!sharedKey) {
        console.error('[Encryption] No shared key for peer:', peerId);
        return;
      }

      try {
        const decrypted = await decryptMessage(data.payload, sharedKey);
        const message = JSON.parse(decrypted);
        if (this.onMessage) {
          this.onMessage(peerId, message);
        }
      } catch (err) {
        console.error('[Encryption] Decryption failed:', err);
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

    // File transfer data
    if (data.type === 'file-start' || data.type === 'file-chunk' || data.type === 'file-end') {
      if (this.onFileData) {
        this.onFileData(peerId, data);
      }
      return;
    }

    // Call signaling
    if (data.type === 'call-end') {
      if (this.onCallEnd) {
        this.onCallEnd(peerId);
      }
      return;
    }

    if (data.type === 'call-ended-by-host') {
      if (this.onCallEndedByHost) {
        this.onCallEndedByHost();
      }
      return;
    }


    // Moderation: Remote Mute
    if (data.type === 'remote-mute') {
      console.log('[Moderation] Remote mute command received from Host');
      if (this.onRemoteMute) {
        this.onRemoteMute();
      }
      return;
    }

    // Moderation: Remote Camera Off
    if (data.type === 'remote-cam-off') {
      console.log('[Moderation] Remote camera-off command received from Host');
      if (this.onRemoteCamOff) {
        this.onRemoteCamOff();
      }
      return;
    }

    // Moderation: Kick
    if (data.type === 'kick') {
      console.warn('[Moderation] Kicked from room by Host');
      if (this.onKicked) {
        this.onKicked();
      }
      return;
    }

    // Collaborative: Hand Raise
    if (data.type === 'hand-raise') {
      console.log(`[Interaction] Hand raise update from ${peerId}:`, data.raised);
      if (this.onHandRaise) {
        this.onHandRaise(peerId, data.raised);
      }
      return;
    }

    // Collaborative: Live Reactions
    if (data.type === 'reaction') {
      console.log(`[Interaction] Emoji reaction received from ${peerId}:`, data.emoji);
      if (this.onReaction) {
        this.onReaction(peerId, data.emoji);
      }
      return;
    }
  }

  /**
   * Send an encrypted message to all connected peers
   */
  async sendMessage(messageObj) {
    for (const [peerId, conn] of this.connections) {
      if (!conn || !conn.open) continue;
      const peerInfo = this.peerPublicKeys.get(peerId);
      if (peerInfo?.username === this.username) continue;

      const sharedKey = this.sharedKeys.get(peerId);
      if (!sharedKey) continue;

      try {
        const encrypted = await encryptMessage(JSON.stringify(messageObj), sharedKey);
        conn.send({
          type: 'encrypted-message',
          payload: encrypted,
        });
      } catch (err) {
        console.error('[Encryption] Encryption failed:', err);
      }
    }
  }

  /**
   * Send typing indicator
   */
  sendTyping(isTyping) {
    for (const [, conn] of this.connections) {
      conn.send({ type: 'typing', isTyping });
    }
  }

  /**
   * Send file data to a peer
   */
  sendFileData(fileData) {
    for (const [, conn] of this.connections) {
      conn.send(fileData);
    }
  }

  /**
   * Start a video/audio call
   */
  async startCall(peerId, videoEnabled = true) {
    try {
      this.localStream = await navigator.mediaDevices.getUserMedia({
        video: videoEnabled,
        audio: true,
      });

      const call = this.peer.call(peerId, this.localStream);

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
      console.error('[Call] Failed to get media:', err);
      throw err;
    }
  }

  /**
   * Answer an incoming call
   */
  async answerCall(call, videoEnabled = true) {
    try {
      this.localStream = await navigator.mediaDevices.getUserMedia({
        video: videoEnabled,
        audio: true,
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
      console.error('[Call] Failed to answer:', err);
      throw err;
    }
  }

  /**
   * End a call
   */
  endCall() {
    // If I am the host, notify all connected guests that the call is ending
    if (this.isHost) {
      console.log('[Host] Broadcasting call-ended-by-host to all guests');
      this.connections.forEach(conn => {
        try {
          conn.send({ type: 'call-ended-by-host' });
        } catch (e) {
          console.error('[Host] Failed to send call-ended-by-host to guest:', e);
        }
      });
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
      call.close();
      // Notify peer
      const conn = this.connections.get(peerId);
      if (conn) {
        conn.send({ type: 'call-end' });
      }
    }
    this.mediaConnections.clear();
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

      // Replace video track in all media connections
      for (const [, call] of this.mediaConnections) {
        const sender = call.peerConnection
          .getSenders()
          .find(s => s.track?.kind === 'video');
        if (sender) {
          sender.replaceTrack(screenTrack);
        }
      }

      // When screen share ends (user clicks "Stop sharing")
      screenTrack.onended = () => {
        this.stopScreenShare();
      };

      return this.screenStream;
    } catch (err) {
      console.error('[ScreenShare] Failed:', err);
      throw err;
    }
  }

  /**
   * Stop screen sharing and restore camera
   */
  async stopScreenShare() {
    if (this.screenStream) {
      this.screenStream.getTracks().forEach(track => track.stop());
      this.screenStream = null;
    }

    // Restore camera track
    if (this.localStream) {
      const cameraTrack = this.localStream.getVideoTracks()[0];
      if (cameraTrack) {
        for (const [, call] of this.mediaConnections) {
          const sender = call.peerConnection
            .getSenders()
            .find(s => s.track?.kind === 'video');
          if (sender) {
            sender.replaceTrack(cameraTrack);
          }
        }
      }
    }
  }

  /**
   * Get connected peer info (deduplicated by username, excluding self)
   */
  getConnectedPeers() {
    const peersMap = new Map();
    for (const [peerId, conn] of this.connections) {
      if (conn && conn.open === false) continue;
      const peerInfo = this.peerPublicKeys.get(peerId);
      const uname = peerInfo?.username;
      if (!uname || uname === this.username) continue;
      peersMap.set(uname, {
        peerId,
        username: uname,
        encrypted: this.sharedKeys.has(peerId),
      });
    }
    return Array.from(peersMap.values());
  }

  /**
   * Remote Moderation & Collaboration Methods
   */
  async acceptGuest(peerId, guestUsername) {
    if (!this.isHost) return;

    // Clean up any old duplicate connection from the same guest
    if (guestUsername) {
      for (const [existingId, info] of this.peerPublicKeys.entries()) {
        if (existingId !== peerId && info.username === guestUsername) {
          console.log('[Host] Closing stale connection for guest:', guestUsername);
          const oldConn = this.connections.get(existingId);
          if (oldConn) oldConn.close();
          this.connections.delete(existingId);
          this.sharedKeys.delete(existingId);
          this.peerPublicKeys.delete(existingId);
        }
      }
    }

    // Get connection from lobby queue OR from pendingConns (direct admit without approval)
    const lobbyItem = this.waitingGuests.get(peerId);
    const conn = lobbyItem?.conn || (this.pendingConns && this.pendingConns.get(peerId));

    if (!conn) {
      console.error('[Host] acceptGuest: no connection found for', peerId);
      return;
    }

    console.log('[Host] Admitting guest:', guestUsername || lobbyItem?.username);
    this.connections.set(peerId, conn);
    this.waitingGuests.delete(peerId);

    const publicKeyJwk = await exportPublicKey(this.keyPair.publicKey);
    conn.send({
      type: 'auth-approved',
      publicKey: publicKeyJwk,
      username: this.username
    });

    if (this.onLobbyUpdate) {
      this.onLobbyUpdate(Array.from(this.waitingGuests.values()).map(g => ({ peerId: g.conn.peer, username: g.username })));
    }
  }

  rejectGuest(peerId) {
    if (!this.isHost) return;
    const lobbyItem = this.waitingGuests.get(peerId);
    if (!lobbyItem) return;

    console.log('[Host] Rejecting guest from waiting lobby:', peerId);
    const conn = lobbyItem.conn;
    conn.send({ type: 'auth-rejected', reason: 'rejected-by-host' });
    this.waitingGuests.delete(peerId);
    setTimeout(() => conn.close(), 500);

    if (this.onLobbyUpdate) {
      this.onLobbyUpdate(Array.from(this.waitingGuests.values()).map(g => ({ peerId: g.conn.peer, username: g.username })));
    }
  }

  kickPeer(peerId) {
    if (!this.isHost) return;
    const conn = this.connections.get(peerId);
    if (conn) {
      console.log('[Host] Kicking peer:', peerId);
      conn.send({ type: 'kick' });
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

  remoteMutePeer(peerId) {
    if (!this.isHost) return;
    const conn = this.connections.get(peerId);
    if (conn) {
      console.log('[Host] Requesting remote mute on peer:', peerId);
      conn.send({ type: 'remote-mute' });
    }
  }

  remoteCameraOffPeer(peerId) {
    if (!this.isHost) return;
    const conn = this.connections.get(peerId);
    if (conn) {
      console.log('[Host] Requesting remote camera-off on peer:', peerId);
      conn.send({ type: 'remote-cam-off' });
    }
  }

  lockRoom(locked) {
    if (!this.isHost) return;
    this.isLocked = locked;
    console.log('[Host] Room lock state changed:', locked);
  }

  setApprovalMode(enabled) {
    if (!this.isHost) return;
    this.requiresApproval = enabled;
    console.log('[Host] Approval mode changed:', enabled);
    // If disabling approval, auto-admit all waiting guests
    if (!enabled && this.waitingGuests.size > 0) {
      for (const [peerId, item] of this.waitingGuests) {
        this.acceptGuest(peerId, item.username);
      }
    }
  }

  sendHandRaise(raised) {
    console.log('[Interaction] Sending hand raise state:', raised);
    for (const [, conn] of this.connections) {
      conn.send({ type: 'hand-raise', raised });
    }
  }

  sendReaction(emoji) {
    console.log('[Interaction] Sending emoji reaction:', emoji);
    for (const [, conn] of this.connections) {
      conn.send({ type: 'reaction', emoji });
    }
  }

  /**
   * Reconnect loop to host
   */
  _reconnectToHost() {
    if (this.reconnectTimer) return;
    // Use the actual host peer ID we connected to (handles fallback IDs after host refresh)
    const targetId = this.hostPeerId || `sv_${this.roomId}_host`;
    this.reconnectTimer = setInterval(() => {
      if (this.connections.has(targetId)) {
        clearInterval(this.reconnectTimer);
        this.reconnectTimer = null;
        return;
      }
      console.log('[Peer] Retrying connection to host:', targetId);
      this.connectToPeer(targetId);
    }, 3000);
  }

  /**
   * Destroy the peer and clean up
   */
  destroy() {
    if (this.reconnectTimer) {
      clearInterval(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.endCall();
    for (const [, conn] of this.connections) {
      conn.close();
    }
    this.connections.clear();
    this.sharedKeys.clear();
    this.peerPublicKeys.clear();

    if (this.peer) {
      this.peer.destroy();
      this.peer = null;
    }
  }
}
