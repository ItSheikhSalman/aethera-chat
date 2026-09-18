// ============================================================
// MUVLK Signaling Hub — Vercel Fluid Compute & Serverless WebSocket Engine
// Adapts the MUVLK signaling protocol for Vercel Functions and standalone runtimes.
// Ephemeral in-memory room management, strictly E2E opaque envelopes only.
// ============================================================

import { RoomManager } from './room.js';
import {
  validateMessageType,
  getSizeLimit,
  SIZE_LIMITS,
  RateLimiter,
} from './auth.js';

// Outer header constants for binary envelope routing
const BIN_LEN_PREFIX = 2;
const BIN_HEADER_LEN = 122; // CANONICAL_AAD_LENGTH
const BIN_NONCE_LEN = 24;
const BIN_PEERID_LEN = 16;
const BIN_SENDER_OFF = BIN_LEN_PREFIX + 36;
const BIN_RECIPIENT_OFF = BIN_LEN_PREFIX + 52;
const BIN_MSGTYPE_OFF = BIN_LEN_PREFIX + 68;
const BIN_MIN_LEN = BIN_LEN_PREFIX + BIN_HEADER_LEN + BIN_NONCE_LEN;
const MSGTYPE_ICE_CANDIDATE = 6;

export class SignalingHub {
  constructor(config = {}) {
    this.config = {
      maxRoomPeers: config.maxRoomPeers || 10,
      roomTtlSeconds: config.roomTtlSeconds || 1800,
      maxRoomsPerIp: config.maxRoomsPerIp || 500,
      maxWsFrameBytes: config.maxWsFrameBytes || 131072,
      maxMessagesPerSecond: config.maxMessagesPerSecond || 120,
      maxJoinsPerIpPerMinute: config.maxJoinsPerIpPerMinute || 300,
      maxConnectionsPerIp: config.maxConnectionsPerIp || 500,
      maxMalformedPerWindow: config.maxMalformedPerWindow || 50,
    };

    this.roomManager = new RoomManager({
      maxPeers: this.config.maxRoomPeers,
      roomTtlSeconds: this.config.roomTtlSeconds,
      maxRoomsPerIp: this.config.maxRoomsPerIp,
    });

    this.rateLimiter = new RateLimiter({
      maxMessagesPerSecond: this.config.maxMessagesPerSecond,
      maxJoinsPerIpPerMinute: this.config.maxJoinsPerIpPerMinute,
      maxIceCandidatesPerPeer: 100,
    });

    this.socketState = new WeakMap();
    this.ipConnectionCounts = new Map();
  }

  getStats() {
    return this.roomManager.getStats();
  }

  trackIpConnect(ip) {
    const count = (this.ipConnectionCounts.get(ip) || 0) + 1;
    this.ipConnectionCounts.set(ip, count);
    return count;
  }

  trackIpDisconnect(ip) {
    const count = (this.ipConnectionCounts.get(ip) || 1) - 1;
    if (count <= 0) this.ipConnectionCounts.delete(ip);
    else this.ipConnectionCounts.set(ip, count);
  }

  getClientIp(req) {
    return req?.headers?.['x-forwarded-for']?.split(',')[0]?.trim() || req?.socket?.remoteAddress || '127.0.0.1';
  }

  sendJson(ws, obj) {
    if (ws.readyState === 1) {
      try {
        ws.send(JSON.stringify(obj));
      } catch (e) {
        console.error('[SignalingHub] sendJson error:', e.message);
      }
    } else {
      console.warn('[SignalingHub] sendJson skipped, readyState is', ws.readyState);
    }
  }

  sendError(ws, message, details = null) {
    this.sendJson(ws, {
      type: 'ERROR',
      message,
      details: details ? String(details) : undefined,
    });
  }

  handleConnection(ws, req) {
    const clientIp = this.getClientIp(req);
    const ipCount = this.trackIpConnect(clientIp);

    if (ipCount > this.config.maxConnectionsPerIp) {
      this.trackIpDisconnect(clientIp);
      try { ws.close(4429, 'Too many connections'); } catch (e) {}
      return;
    }

    const state = {
      ip: clientIp,
      rendezvousId: null,
      peerId: null,
      lastPing: Date.now(),
      malformedCount: 0,
      malformedResetAt: Date.now() + 60000,
    };
    this.socketState.set(ws, state);

    ws.on('message', (rawData, isBinary) => {
      try {
        if (!this.rateLimiter.checkMessageRate(ws)) {
          this.sendError(ws, 'Rate limit exceeded');
          return;
        }

        // Determine if message is JSON control frame or binary envelope.
        // Reverse proxies (Vercel Edge, Cloudflare, etc.) may forward WebSocket frames with binary opcode.
        // A binary signaling envelope starts with 2-byte header length (0x00, 0x7A = 122).
        // A JSON control message starts with '{' (0x7B).
        let isJson = false;
        let dataStr = null;

        if (typeof rawData === 'string') {
          isJson = true;
          dataStr = rawData;
        } else {
          const firstByte = (Buffer.isBuffer(rawData) || rawData instanceof Uint8Array)
            ? rawData[0]
            : (rawData && rawData[0]);

          if (firstByte === 0x7b || firstByte === 0x22) { // '{' or '"'
            isJson = true;
            dataStr = rawData.toString('utf8');
          }
        }

        if (!isJson && isBinary) {
          this.handleBinaryMessage(ws, state, rawData);
          return;
        }

        if (!dataStr) {
          dataStr = rawData.toString('utf8');
        }

        if (dataStr.length > SIZE_LIMITS.ABSOLUTE) {
          this.sendError(ws, 'Message exceeds absolute size limit');
          return;
        }

        const msg = JSON.parse(dataStr);
        this.sendJson(ws, { type: 'DEBUG_TRACE', step: '0_parsed_message', msgType: msg?.type });
        if (!msg || !msg.type) {
          this.sendError(ws, 'Invalid message format');
          return;
        }

        const typeCheck = validateMessageType(msg.type);
        if (!typeCheck.valid) {
          this.sendError(ws, typeCheck.reason);
          return;
        }

        const sizeLimit = getSizeLimit(msg.type);
        if (dataStr.length > sizeLimit) {
          this.sendError(ws, `Message type ${msg.type} exceeds size limit`);
          return;
        }

        this.handleMessage(ws, state, msg, clientIp);
      } catch (err) {
        console.error('[SignalingHub] Message error:', err);
        const now = Date.now();
        if (now > state.malformedResetAt) {
          state.malformedCount = 0;
          state.malformedResetAt = now + 60000;
        }
        state.malformedCount++;
        if (state.malformedCount > this.config.maxMalformedPerWindow) {
          try { ws.terminate(); } catch (e) { ws.close(); }
          return;
        }
        this.sendError(ws, `Server error: ${err.message}`, err.stack);
      }
    });

    ws.on('close', () => {
      if (state.rendezvousId && state.peerId) {
        this.roomManager.leaveRoom(state.rendezvousId, state.peerId);
        this.rateLimiter.clearPeerIceCounts(state.rendezvousId, state.peerId);
      }
      this.trackIpDisconnect(clientIp);
    });

    ws.on('error', (err) => {
      console.warn(`[SignalingHub] Socket error from ${clientIp}:`, err.message);
    });
  }

  handleMessage(ws, state, msg, clientIp) {
    switch (msg.type) {
      case 'ROOM_JOIN':
        this.handleRoomJoin(ws, state, msg, clientIp);
        break;
      case 'ROOM_LEAVE':
        this.handleRoomLeave(ws, state, msg);
        break;
      case 'OFFER':
      case 'ANSWER':
      case 'ICE_CANDIDATE':
      case 'ICE_COMPLETE':
      case 'RENEGOTIATE':
      case 'ICE_RESTART':
        this.handleSignalingForward(ws, state, msg);
        break;
      case 'PING':
        state.lastPing = Date.now();
        this.sendJson(ws, { type: 'PONG', timestamp: Date.now() });
        break;
      default:
        this.sendError(ws, `Unhandled message type: ${msg.type}`);
    }
  }

  handleRoomJoin(ws, state, msg, clientIp) {
    try {
      this.sendJson(ws, { type: 'DEBUG_TRACE', step: '1_enter_handleRoomJoin', rendezvousId: msg.rendezvousId });

      if (!msg.rendezvousId || !msg.peerId) {
        this.sendError(ws, 'ROOM_JOIN requires rendezvousId and peerId');
        return;
      }

      this.sendJson(ws, { type: 'DEBUG_TRACE', step: '2_before_rate_limit' });
      if (!this.rateLimiter.checkJoinRate(clientIp)) {
        this.sendError(ws, 'Join rate limit exceeded');
        return;
      }

      if (state.rendezvousId && state.peerId) {
        this.roomManager.leaveRoom(state.rendezvousId, state.peerId);
      }

      state.rendezvousId = msg.rendezvousId;
      state.peerId = msg.peerId;

      this.sendJson(ws, { type: 'DEBUG_TRACE', step: '3_before_roomManager_joinRoom' });
      const result = this.roomManager.joinRoom(msg.rendezvousId, msg.peerId, ws, clientIp);
      this.sendJson(ws, { type: 'DEBUG_TRACE', step: '4_after_roomManager_joinRoom', result });

      if (result.error) {
        this.sendError(ws, result.error);
        return;
      }

      this.sendJson(ws, {
        type: 'PEER_LIST',
        peers: result.peers,
      });

      const notification = JSON.stringify({
        type: 'ROOM_JOIN',
        peerId: msg.peerId,
      });
      this.roomManager.broadcastToRoom(msg.rendezvousId, msg.peerId, notification);
    } catch (err) {
      console.error('[SignalingHub] handleRoomJoin error:', err);
      this.sendError(ws, `handleRoomJoin failure: ${err.message}`, err.stack);
    }
  }

  handleRoomLeave(ws, state, msg) {
    if (state.rendezvousId && state.peerId) {
      this.roomManager.leaveRoom(state.rendezvousId, state.peerId);
      this.rateLimiter.clearPeerIceCounts(state.rendezvousId, state.peerId);
      state.rendezvousId = null;
      state.peerId = null;
    }
  }

  handleSignalingForward(ws, state, msg) {
    if (!state.rendezvousId || !state.peerId) {
      this.sendError(ws, 'Not in a room');
      return;
    }

    if (!msg.to && !msg.rendezvousId) {
      this.sendError(ws, 'Missing target peer');
      return;
    }

    if (msg.type === 'ICE_CANDIDATE') {
      if (!this.rateLimiter.checkIceCandidateRate(state.rendezvousId, state.peerId)) {
        this.sendError(ws, 'ICE candidate rate limit exceeded');
        return;
      }
    }

    const forwarded = JSON.stringify({
      ...msg,
      from: state.peerId,
    });

    if (msg.to) {
      const sent = this.roomManager.forwardToPeer(state.rendezvousId, state.peerId, msg.to, forwarded);
      if (!sent) {
        this.sendError(ws, 'Target peer not found');
      }
    } else {
      this.roomManager.broadcastToRoom(state.rendezvousId, state.peerId, forwarded);
    }
  }

  handleBinaryMessage(ws, state, rawData) {
    if (!state.rendezvousId || !state.peerId) return;

    let buf;
    if (Buffer.isBuffer(rawData)) buf = rawData;
    else if (Array.isArray(rawData)) buf = Buffer.concat(rawData);
    else buf = Buffer.from(rawData);

    if (buf.length < BIN_MIN_LEN) {
      this.sendError(ws, 'Malformed binary signaling envelope');
      return;
    }
    if (buf.readUInt16BE(0) !== BIN_HEADER_LEN) {
      this.sendError(ws, 'Unsupported binary signaling envelope format');
      return;
    }

    const headerSenderHex = buf.toString('hex', BIN_SENDER_OFF, BIN_SENDER_OFF + BIN_PEERID_LEN);
    if (headerSenderHex !== state.peerId) {
      this.sendError(ws, 'Binary signaling envelope sender mismatch');
      return;
    }

    const recipientHex = buf.toString('hex', BIN_RECIPIENT_OFF, BIN_RECIPIENT_OFF + BIN_PEERID_LEN);
    if (!recipientHex || recipientHex === state.peerId) {
      this.sendError(ws, 'Binary signaling envelope has no valid recipient');
      return;
    }

    if (buf.readUInt16BE(BIN_MSGTYPE_OFF) === MSGTYPE_ICE_CANDIDATE) {
      if (!this.rateLimiter.checkIceCandidateRate(state.rendezvousId, state.peerId)) {
        this.sendError(ws, 'ICE candidate rate limit exceeded');
        return;
      }
    }

    const sent = this.roomManager.forwardToPeer(state.rendezvousId, state.peerId, recipientHex, buf);
    if (!sent) {
      this.sendError(ws, 'Target peer not found');
    }
  }
}

/**
 * Get or initialize the global singleton SignalingHub.
 * Enables warm Vercel Fluid Compute instances to share active room state.
 */
export function getSignalingHub() {
  if (!globalThis._muvlkSignalingHub) {
    globalThis._muvlkSignalingHub = new SignalingHub();
  }
  return globalThis._muvlkSignalingHub;
}
