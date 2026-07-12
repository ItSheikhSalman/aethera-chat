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
    this.onHandRaise = null;
    this.onReaction = null;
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

    // Create peer with deterministic ID based on room + role
    const peerId = isHost
      ? `sv_${roomId}_host`
      : `sv_${roomId}_guest_${Date.now()}`;

    return new Promise((resolve, reject) => {
      this.peer = new Peer(peerId, {
        config: {
          iceServers: ICE_SERVERS,
        },
        debug: 0,
      });

      this.peer.on('open', (id) => {
        console.log('[Peer] Connected with ID:', id);
        if (this.onPeerOpen) this.onPeerOpen(id);

        // If guest, connect to host
        if (!isHost) {
          this.connectToPeer(`sv_${roomId}_host`);
        }

        resolve(id);
      });

      this.peer.on('connection', (conn) => {
        this._handleIncomingConnection(conn);
      });

      this.peer.on('call', (call) => {
        if (this.onCallIncoming) {
          this.onCallIncoming(call);
        }
      });

      this.peer.on('error', (err) => {
        console.error('[Peer] Error:', err);
        if (this.onPeerError) this.onPeerError(err);
        if (err.type === 'unavailable-id' || err.type === 'peer-unavailable') {
          // Expected when peer not found
        } else {
          reject(err);
        }
      });

      this.peer.on('disconnected', () => {
        console.log('[Peer] Disconnected from signaling server');
        // Try to reconnect
        setTimeout(() => {
          if (this.peer && !this.peer.destroyed) {
            this.peer.reconnect();
          }
        }, 3000);
      });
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
        const saltHex = this.isPrivate ? bytesToHex(crypto.getRandomValues(new Uint8Array(16))) : null;
        if (saltHex) {
          if (!this.connectionSalts) this.connectionSalts = new Map();
          this.connectionSalts.set(conn.peer, saltHex);
        }

        console.log('[Peer] Sending unified auth challenge to guest. isPrivate:', this.isPrivate);
        conn.send({
          type: 'auth-challenge',
          salt: saltHex,
          isPrivate: this.isPrivate,
          requiresApproval: this.requiresApproval
        });
      } else {
        // Guest connection
        if (conn.peer === `sv_${this.roomId}_host`) {
          console.log('[Peer] Connected to Host. Awaiting authentication challenge...');
        } else {
          // Guest-to-Guest connection (mesh network): immediate key exchange
          this.connections.set(conn.peer, conn);
          const publicKeyJwk = await exportPublicKey(this.keyPair.publicKey);
          conn.send({
            type: 'key-exchange',
            publicKey: publicKeyJwk,
            username: this.username,
          });

          if (this.onPeerConnected) {
            this.onPeerConnected(conn.peer);
          }
        }
      }
    });

    conn.on('data', async (data) => {
      await this._handleData(conn.peer, data);
    });

    conn.on('close', () => {
      console.log('[Peer] Connection closed with:', conn.peer);

      // Only notify disconnect if this peer was FULLY authenticated
      // (completed encryption key exchange). Preflight temp connections
      // must be silently ignored to avoid false "left the room" messages.
      const wasFullyConnected = this.sharedKeys.has(conn.peer);

      this.connections.delete(conn.peer);
      this.sharedKeys.delete(conn.peer);
      this.peerPublicKeys.delete(conn.peer);

      if (this.isHost) {
        // Clean up lobby queue if this was a waiting guest
        if (this.waitingGuests.has(conn.peer)) {
          this.waitingGuests.delete(conn.peer);
          if (this.onLobbyUpdate) {
            this.onLobbyUpdate(Array.from(this.waitingGuests.values()).map(g => ({ peerId: g.conn.peer, username: g.username })));
          }
        }
      }

      // Only fire the "left the room" event for genuine participants
      if (wasFullyConnected && this.onPeerDisconnected) {
        this.onPeerDisconnected(conn.peer);
      }

      // Guest auto-reconnection if HOST disconnects (only if we were properly connected)
      if (!this.isHost && wasFullyConnected && conn.peer === `sv_${this.roomId}_host`) {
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
  async _handleData(peerId, data) {
    // 1. Unified Challenge from Host
    if (data.type === 'auth-challenge') {
      console.log('[Peer] Received auth challenge. Generating auth response. isPrivate:', data.isPrivate);
      try {
        const conn = this.connections.get(peerId) || this.peer.connect(peerId);
        
        const sendResponse = async () => {
          if (data.isPrivate) {
            const secretNonce = crypto.getRandomValues(new Uint8Array(32));
            const nonceHex = bytesToHex(secretNonce);
            const digestHex = await sha256Digest(nonceHex);
            const { ciphertext, iv } = await encryptWithPassword(nonceHex, this.password, data.salt);

            conn.send({
              type: 'auth-response',
              isPrivate: true,
              ciphertext,
              iv,
              digest: digestHex,
              username: this.username
            });
          } else {
            conn.send({
              type: 'auth-response',
              isPrivate: false,
              username: this.username
            });
          }
        };

        if (conn.open) {
          await sendResponse();
        } else {
          conn.on('open', async () => {
            await sendResponse();
          });
        }
      } catch (err) {
        console.error('[Peer] Auth response packaging failed:', err);
        if (this.onPeerError) this.onPeerError({ type: 'auth-failed', message: 'Auth response generation error' });
      }
      return;
    }

    // 2. Auth Response from Guest (Host-Only check)
    if (data.type === 'auth-response') {
      if (!this.isHost) return;
      console.log('[Peer] Processing auth response from:', data.username, 'isPrivate:', data.isPrivate);
      
      const proceedToLobbyOrJoin = () => {
        const conn = this.peer.connect(peerId);
        const completeAuth = () => {
          if (this.requiresApproval) {
            console.log('[Peer] Moving guest to waiting lobby queue:', data.username);
            this.waitingGuests.set(peerId, { conn, username: data.username });
            conn.send({ type: 'auth-waiting' });
            if (this.onLobbyUpdate) {
              this.onLobbyUpdate(Array.from(this.waitingGuests.values()).map(g => ({ peerId: g.conn.peer, username: g.username })));
            }
          } else {
            this.acceptGuest(peerId, data.username);
          }
        };

        if (conn.open) {
          completeAuth();
        } else {
          conn.on('open', completeAuth);
        }
      };

      try {
        if (data.isPrivate) {
          const saltHex = this.connectionSalts.get(peerId);
          if (!saltHex) throw new Error('No salt stored for peer connection');

          // Decrypt the secret nonce using our master password key
          const decryptedNonce = await decryptWithPassword(data.ciphertext, data.iv, this.password, saltHex);
          const checkDigest = await sha256Digest(decryptedNonce);

          if (checkDigest === data.digest) {
            console.log('[Peer] ZK-CRP password match succeeded for:', data.username);
            proceedToLobbyOrJoin();
          } else {
            throw new Error('Hash digest mismatch');
          }
        } else {
          // Public room check
          proceedToLobbyOrJoin();
        }
      } catch (err) {
        console.error('[Peer] Authentication failed for:', data.username, err);
        const conn = this.peer.connect(peerId);
        const rejectAuth = () => {
          conn.send({ type: 'auth-rejected', reason: 'invalid-password' });
          setTimeout(() => conn.close(), 500);
        };
        if (conn.open) {
          rejectAuth();
        } else {
          conn.on('open', rejectAuth);
        }
      }
      return;
    }

    // 3. Waiting lobby status (Guest screen notification)
    if (data.type === 'auth-waiting') {
      console.log('[Peer] Placed in lobby waiting room. Awaiting host admission...');
      if (this.onLobbyWaiting) {
        this.onLobbyWaiting();
      }
      return;
    }

    // 4. Admission approved (Guest receives host public key)
    if (data.type === 'auth-approved') {
      console.log('[Peer] Admission approved by Host. Exchanging keys...');
      const theirPublicKey = await importPublicKey(data.publicKey);
      this.peerPublicKeys.set(peerId, {
        key: theirPublicKey,
        username: data.username,
      });

      // Derive shared secret
      const sharedKey = await deriveSharedKey(this.keyPair.privateKey, theirPublicKey);
      this.sharedKeys.set(peerId, sharedKey);

      console.log('[Encryption] Shared key derived with Host:', data.username);
      
      // Send Guest public key back to complete E2E connection
      const guestPublicKeyJwk = await exportPublicKey(this.keyPair.publicKey);
      const conn = this.connections.get(peerId) || this.peer.connect(peerId);
      const sendKey = () => {
        conn.send({
          type: 'key-exchange',
          publicKey: guestPublicKeyJwk,
          username: this.username,
        });
      };

      if (conn.open) {
        sendKey();
      } else {
        conn.on('open', sendKey);
      }

      if (this.onEncryptionReady) {
        this.onEncryptionReady(peerId, data.username);
      }
      return;
    }

    // 5. Auth Rejected
    if (data.type === 'auth-rejected') {
      console.error('[Peer] Connection rejected by Host. Reason:', data.reason);
      if (this.onPeerError) {
        this.onPeerError({ type: 'auth-rejected', reason: data.reason });
      }
      return;
    }

    // Key exchange
    if (data.type === 'key-exchange') {
      const theirPublicKey = await importPublicKey(data.publicKey);
      this.peerPublicKeys.set(peerId, {
        key: theirPublicKey,
        username: data.username,
      });

      // Derive shared secret
      const sharedKey = await deriveSharedKey(this.keyPair.privateKey, theirPublicKey);
      this.sharedKeys.set(peerId, sharedKey);

      console.log('[Encryption] Shared key derived with:', data.username);
      if (this.onEncryptionReady) {
        this.onEncryptionReady(peerId, data.username);
      }

      // Host acts as coordinator: introduce new guest to existing guests
      if (this.isHost) {
        const otherPeerIds = Array.from(this.connections.keys()).filter(id => id !== peerId);
        if (otherPeerIds.length > 0) {
          const conn = this.connections.get(peerId);
          if (conn) {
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
        if (id !== this.peer.id && !this.connections.has(id)) {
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
   * Get connected peer info
   */
  getConnectedPeers() {
    const peers = [];
    for (const [peerId] of this.connections) {
      const peerInfo = this.peerPublicKeys.get(peerId);
      peers.push({
        peerId,
        username: peerInfo?.username || 'Unknown',
        encrypted: this.sharedKeys.has(peerId),
      });
    }
    return peers;
  }

  /**
   * Remote Moderation & Collaboration Methods
   */
  async acceptGuest(peerId, guestUsername) {
    if (!this.isHost) return;
    const lobbyItem = this.waitingGuests.get(peerId);
    if (!lobbyItem) return;

    console.log('[Host] Admitting guest from waiting lobby:', guestUsername);
    const conn = lobbyItem.conn;
    this.connections.set(peerId, conn);
    this.waitingGuests.delete(peerId);

    const publicKeyJwk = await exportPublicKey(this.keyPair.publicKey);
    conn.send({
      type: 'auth-approved',
      publicKey: publicKeyJwk,
      username: this.username
    });

    if (this.onPeerConnected) {
      this.onPeerConnected(peerId);
    }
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
    this.reconnectTimer = setInterval(() => {
      if (this.connections.has(`sv_${this.roomId}_host`)) {
        clearInterval(this.reconnectTimer);
        this.reconnectTimer = null;
        return;
      }
      console.log('[Peer] Retrying connection to host...');
      this.connectToPeer(`sv_${this.roomId}_host`);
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
