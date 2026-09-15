// ============================================================
// MUVLK Signaling Server — Room Management
// Ephemeral in-memory room state. No persistence. TTL-bounded.
// ============================================================

class Room {
  constructor(rendezvousId, maxPeers, ttlMs, creatorIp = null) {
    this.rendezvousId = rendezvousId;
    this.maxPeers = maxPeers;
    this.ttlMs = ttlMs;
    this.creatorIp = creatorIp; // IP that created this room (for durable per-IP DoS accounting)
    this.peers = new Map(); // peerIdHex -> { ws, joinedAt, lastActive }
    this.createdAt = Date.now();
    this.lastActivity = Date.now();
  }

  addPeer(peerIdHex, ws) {
    if (this.peers.size >= this.maxPeers) {
      return { error: 'Room is full' };
    }
    // Reject duplicate peer IDs
    if (this.peers.has(peerIdHex)) {
      return { error: 'Duplicate peer ID' };
    }
    this.peers.set(peerIdHex, {
      ws,
      joinedAt: Date.now(),
      lastActive: Date.now(),
    });
    this.lastActivity = Date.now();
    return { ok: true };
  }

  removePeer(peerIdHex) {
    this.peers.delete(peerIdHex);
    this.lastActivity = Date.now();
  }

  getPeerIds() {
    return Array.from(this.peers.keys());
  }

  getPeerSocket(peerIdHex) {
    const peer = this.peers.get(peerIdHex);
    return peer ? peer.ws : null;
  }

  hasPeer(peerIdHex) {
    return this.peers.has(peerIdHex);
  }

  updateActivity(peerIdHex) {
    const peer = this.peers.get(peerIdHex);
    if (peer) {
      peer.lastActive = Date.now();
      this.lastActivity = Date.now();
    }
  }

  isExpired() {
    return this.peers.size === 0 && (Date.now() - this.lastActivity > this.ttlMs);
  }

  isEmpty() {
    return this.peers.size === 0;
  }
}

class RoomManager {
  constructor(config = {}) {
    this.maxPeers = config.maxPeers || 10;
    this.roomTtlMs = (config.roomTtlSeconds || 1800) * 1000;
    this.maxRoomsPerIp = config.maxRoomsPerIp || 20;

    /** @type {Map<string, Room>} rendezvousIdHex -> Room */
    this.rooms = new Map();

    // Track room creation per IP
    this.ipRoomCount = new Map(); // ip -> count

    // Cleanup timer
    this._cleanupInterval = setInterval(() => this._cleanup(), 60000);
  }

  /**
   * Join or create a room.
   * @param {string} rendezvousIdHex
   * @param {string} peerIdHex
   * @param {WebSocket} ws
   * @param {string} clientIp
   * @returns {{ ok?: boolean, error?: string, peers?: string[] }}
   */
  joinRoom(rendezvousIdHex, peerIdHex, ws, clientIp) {
    let room = this.rooms.get(rendezvousIdHex);

    if (!room) {
      // Check IP room creation limit
      const ipCount = this.ipRoomCount.get(clientIp) || 0;
      if (ipCount >= this.maxRoomsPerIp) {
        return { error: 'Maximum rooms per IP exceeded' };
      }

      room = new Room(rendezvousIdHex, this.maxPeers, this.roomTtlMs, clientIp);
      this.rooms.set(rendezvousIdHex, room);
      this.ipRoomCount.set(clientIp, ipCount + 1);
    }

    const result = room.addPeer(peerIdHex, ws);
    if (result.error) return result;

    // Return existing peer list (excluding the joining peer)
    const peers = room.getPeerIds().filter(id => id !== peerIdHex);
    return { ok: true, peers };
  }

  /**
   * Leave a room.
   * @param {string} rendezvousIdHex
   * @param {string} peerIdHex
   */
  leaveRoom(rendezvousIdHex, peerIdHex) {
    const room = this.rooms.get(rendezvousIdHex);
    if (!room) return;

    room.removePeer(peerIdHex);

    // Notify remaining peers
    const notification = JSON.stringify({
      type: 'ROOM_LEAVE',
      peerId: peerIdHex,
    });
    for (const remainingId of room.getPeerIds()) {
      const ws = room.getPeerSocket(remainingId);
      if (ws && ws.readyState === 1) { // WebSocket.OPEN
        try { ws.send(notification); } catch (e) { /* ignore */ }
      }
    }

    // Quick cleanup if empty
    if (room.isEmpty()) {
      this._removeRoom(rendezvousIdHex);
    }
  }

  /**
   * Delete a room and release its creator's per-IP room slot.
   * Centralizes deletion so the maxRoomsPerIp DoS accounting stays in lock-step
   * with the live room set (see _cleanup for the authoritative self-heal).
   * @param {string} rendezvousIdHex
   */
  _removeRoom(rendezvousIdHex) {
    const room = this.rooms.get(rendezvousIdHex);
    if (!room) return;
    this.rooms.delete(rendezvousIdHex);
    if (room.creatorIp) {
      const remaining = (this.ipRoomCount.get(room.creatorIp) || 0) - 1;
      if (remaining > 0) {
        this.ipRoomCount.set(room.creatorIp, remaining);
      } else {
        this.ipRoomCount.delete(room.creatorIp);
      }
    }
  }

  /**
   * Forward a message to a specific peer in a room.
   * @param {string} rendezvousIdHex
   * @param {string} fromPeerHex
   * @param {string} toPeerHex
   * @param {string|Buffer} message
   * @returns {boolean}
   */
  forwardToPeer(rendezvousIdHex, fromPeerHex, toPeerHex, message) {
    const room = this.rooms.get(rendezvousIdHex);
    if (!room) return false;

    // Verify sender is in the room
    if (!room.hasPeer(fromPeerHex)) return false;

    const ws = room.getPeerSocket(toPeerHex);
    if (!ws || ws.readyState !== 1) return false;

    room.updateActivity(fromPeerHex);
    try {
      ws.send(message);
      return true;
    } catch (e) {
      return false;
    }
  }

  /**
   * Broadcast to all peers in a room except sender.
   * @param {string} rendezvousIdHex
   * @param {string} fromPeerHex
   * @param {string|Buffer} message
   */
  broadcastToRoom(rendezvousIdHex, fromPeerHex, message) {
    const room = this.rooms.get(rendezvousIdHex);
    if (!room) return;

    for (const peerId of room.getPeerIds()) {
      if (peerId !== fromPeerHex) {
        const ws = room.getPeerSocket(peerId);
        if (ws && ws.readyState === 1) {
          try { ws.send(message); } catch (e) { /* ignore */ }
        }
      }
    }
  }

  /**
   * Remove a peer from all rooms (e.g., on socket close).
   * @param {WebSocket} ws
   */
  removePeerBySocket(ws) {
    for (const [rendezvousId, room] of this.rooms) {
      for (const [peerId, peerData] of room.peers) {
        if (peerData.ws === ws) {
          this.leaveRoom(rendezvousId, peerId);
          return;
        }
      }
    }
  }

  /**
   * Get room stats for health endpoint (no sensitive data).
   */
  getStats() {
    return {
      activeRooms: this.rooms.size,
      activeSockets: Array.from(this.rooms.values()).reduce((sum, r) => sum + r.peers.size, 0),
    };
  }

  _cleanup() {
    // Expire empty, past-TTL rooms — releasing each creator's per-IP slot.
    for (const [id, room] of this.rooms) {
      if (room.isExpired()) {
        this._removeRoom(id);
      }
    }
    // MZ-P3: authoritatively rebuild per-IP room counts from the rooms that
    // actually remain. The previous implementation blanket-cleared ipRoomCount
    // every 60s (with a dead, empty inner loop), which silently reset the
    // maxRoomsPerIp DoS cap once a minute — an attacker could recreate the cap's
    // worth of rooms every cycle indefinitely. Recounting keeps the cap durable
    // and self-heals any drift from a missed decrement path.
    const rebuilt = new Map();
    for (const room of this.rooms.values()) {
      if (room.creatorIp) {
        rebuilt.set(room.creatorIp, (rebuilt.get(room.creatorIp) || 0) + 1);
      }
    }
    this.ipRoomCount = rebuilt;
  }

  destroy() {
    if (this._cleanupInterval) {
      clearInterval(this._cleanupInterval);
      this._cleanupInterval = null;
    }
    this.rooms.clear();
    this.ipRoomCount.clear();
  }
}

module.exports = { Room, RoomManager };
