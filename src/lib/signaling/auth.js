// ============================================================
// MUVLK Signaling Server — Rate Limiting & Validation
// ============================================================

export const VALID_SIGNALING_TYPES = new Set([
  'ROOM_JOIN',
  'ROOM_LEAVE',
  'PEER_LIST',
  'OFFER',
  'ANSWER',
  'ICE_CANDIDATE',
  'ICE_COMPLETE',
  'RENEGOTIATE',
  'ICE_RESTART',
  'PING',
  'PONG',
  'ERROR',
  'TURN_CREDENTIALS',
]);

export const REJECTED_APP_TYPES = new Set([
  'CHAT_MESSAGE',
  'encrypted-message',
  'encrypted-message-v3',
  'FILE_CHUNK',
  'file-start',
  'file-chunk',
  'file-end',
  'TRIPLE_RATCHET_MESSAGE',
  'EXTREME100_MESSAGE',
  'pq-rekey-offer',
  'pq-rekey-ciphertext',
  'pq-rekey-confirm',
  'pq-rekey-ack',
  'handshake-hello',
  'handshake-welcome',
  'handshake-confirm',
  'handshake-confirm-ack',
  'identity-cert-chunk',
  'identity-pinned-proof',
  'identity-rotation',
]);

export function validateMessageType(type) {
  if (REJECTED_APP_TYPES.has(type)) {
    return { valid: false, reason: `Application message type '${type}' rejected by signaling server` };
  }
  if (!VALID_SIGNALING_TYPES.has(type)) {
    return { valid: false, reason: `Unknown signaling type: ${type}` };
  }
  return { valid: true };
}

export const SIZE_LIMITS = {
  CONTROL: 4096,
  ICE_CANDIDATE: 2048,
  SDP: 65536,
  ABSOLUTE: 131072,
};

export function getSizeLimit(messageType) {
  switch (messageType) {
    case 'OFFER':
    case 'ANSWER':
      return SIZE_LIMITS.SDP;
    case 'ICE_CANDIDATE':
      return SIZE_LIMITS.ICE_CANDIDATE;
    default:
      return SIZE_LIMITS.CONTROL;
  }
}

export class RateLimiter {
  constructor(config = {}) {
    this.maxMessagesPerSecond = config.maxMessagesPerSecond || 60;
    this.maxJoinsPerIpPerMinute = config.maxJoinsPerIpPerMinute || 30;
    this.maxIceCandidatesPerPeer = config.maxIceCandidatesPerPeer || 100;

    this.socketRates = new WeakMap();
    this.ipJoinRates = new Map();
    this.iceCounts = new Map();

    this._cleanupInterval = setInterval(() => this._cleanup(), 30000);
    if (this._cleanupInterval && typeof this._cleanupInterval.unref === 'function') {
      this._cleanupInterval.unref();
    }
  }

  checkMessageRate(ws) {
    const now = Date.now();
    let rate = this.socketRates.get(ws);
    if (!rate || now > rate.resetAt) {
      rate = { count: 0, resetAt: now + 1000 };
      this.socketRates.set(ws, rate);
    }
    rate.count++;
    return rate.count <= this.maxMessagesPerSecond;
  }

  checkJoinRate(clientIp) {
    const now = Date.now();
    let rate = this.ipJoinRates.get(clientIp);
    if (!rate || now > rate.resetAt) {
      rate = { count: 0, resetAt: now + 60000 };
      this.ipJoinRates.set(clientIp, rate);
    }
    rate.count++;
    return rate.count <= this.maxJoinsPerIpPerMinute;
  }

  checkIceCandidateRate(roomId, peerId) {
    const key = `${roomId}:${peerId}`;
    const count = (this.iceCounts.get(key) || 0) + 1;
    this.iceCounts.set(key, count);
    return count <= this.maxIceCandidatesPerPeer;
  }

  clearPeerIceCounts(roomId, peerId) {
    const key = `${roomId}:${peerId}`;
    this.iceCounts.delete(key);
  }

  _cleanup() {
    const now = Date.now();
    for (const [ip, rate] of this.ipJoinRates) {
      if (now > rate.resetAt) this.ipJoinRates.delete(ip);
    }
  }

  destroy() {
    if (this._cleanupInterval) {
      clearInterval(this._cleanupInterval);
      this._cleanupInterval = null;
    }
    this.ipJoinRates.clear();
    this.iceCounts.clear();
  }
}
