// ============================================================
// MUVLK Signaling Server — Rate Limiting & Validation
// ============================================================

// ---- Message Type Validation (Correction #12) ----
const VALID_SIGNALING_TYPES = new Set([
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

// Application message types that MUST be rejected (Correction #12)
const REJECTED_APP_TYPES = new Set([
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

/**
 * Validate a signaling message type.
 * @param {string} type
 * @returns {{ valid: boolean, reason?: string }}
 */
function validateMessageType(type) {
  if (REJECTED_APP_TYPES.has(type)) {
    return { valid: false, reason: `Application message type '${type}' rejected by signaling server` };
  }
  if (!VALID_SIGNALING_TYPES.has(type)) {
    return { valid: false, reason: `Unknown signaling type: ${type}` };
  }
  return { valid: true };
}

// ---- Per-Type Size Limits (Correction #5) ----
const SIZE_LIMITS = {
  CONTROL: 4096,
  ICE_CANDIDATE: 2048,
  SDP: 65536,
  ABSOLUTE: 131072,
};

function getSizeLimit(messageType) {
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

// ---- Rate Limiter ----
class RateLimiter {
  constructor(config = {}) {
    this.maxMessagesPerSecond = config.maxMessagesPerSecond || 60;
    this.maxJoinsPerIpPerMinute = config.maxJoinsPerIpPerMinute || 30;
    this.maxIceCandidatesPerPeer = config.maxIceCandidatesPerPeer || 100;

    // Per-socket message rate
    this.socketRates = new WeakMap(); // ws -> { count, resetAt }

    // Per-IP join rate
    this.ipJoinRates = new Map(); // ip -> { count, resetAt }

    // Per-peer ICE candidate count per room session
    this.iceCounts = new Map(); // `${roomId}:${peerId}` -> count

    // Periodic cleanup
    this._cleanupInterval = setInterval(() => this._cleanup(), 30000);
  }

  /**
   * Check general message rate for a socket.
   * @param {WebSocket} ws
   * @returns {boolean} true if allowed
   */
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

  /**
   * Check join rate for an IP.
   * @param {string} clientIp
   * @returns {boolean}
   */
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

  /**
   * Check and increment ICE candidate count.
   * @param {string} roomId
   * @param {string} peerId
   * @returns {boolean}
   */
  checkIceCandidateRate(roomId, peerId) {
    const key = `${roomId}:${peerId}`;
    const count = (this.iceCounts.get(key) || 0) + 1;
    this.iceCounts.set(key, count);
    return count <= this.maxIceCandidatesPerPeer;
  }

  _cleanup() {
    const now = Date.now();
    for (const [ip, rate] of this.ipJoinRates) {
      if (now > rate.resetAt) this.ipJoinRates.delete(ip);
    }
    // ICE counts are session-scoped; cleared when peer leaves
  }

  clearPeerIceCounts(roomId, peerId) {
    this.iceCounts.delete(`${roomId}:${peerId}`);
  }

  destroy() {
    if (this._cleanupInterval) {
      clearInterval(this._cleanupInterval);
      this._cleanupInterval = null;
    }
  }
}

// ---- Origin Validation ----
function validateOrigin(origin, allowedOrigins) {
  if (!allowedOrigins || allowedOrigins.length === 0) return true;
  if (!origin) return false;
  return allowedOrigins.some(allowed => {
    if (!allowed || allowed === '*') return false; // Never allow wildcard/empty in production
    // MZ-P3: EXACT origin match only. The previous `origin.endsWith(allowed)`
    // was a substring bypass — e.g. an allowlist host entry like "muvlk.app"
    // would match a hostile origin "https://evil-muvlk.app", and even a full
    // entry could be suffix-matched by a crafted origin. The Origin header is a
    // canonical scheme://host[:port] with no path or trailing slash, so exact
    // string equality is the correct, fail-closed check. To permit subdomains,
    // add each origin explicitly to ALLOWED_ORIGINS (comma-separated) rather
    // than relying on suffix matching.
    return origin === allowed;
  });
}

module.exports = {
  validateMessageType,
  getSizeLimit,
  SIZE_LIMITS,
  VALID_SIGNALING_TYPES,
  REJECTED_APP_TYPES,
  RateLimiter,
  validateOrigin,
};
