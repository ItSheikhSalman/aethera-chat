// ============================================================
// MUVLK Signaling Server — TURN Credential Generation
// Short-lived REST-style credentials for coturn.
// Correction #8: Bound to active signaling session, rate-limited.
// TURN_SHARED_SECRET NEVER leaves the server.
// ============================================================

const crypto = require('node:crypto');

/**
 * Generate time-limited TURN credentials compatible with coturn REST API.
 *
 * coturn expects: username = timestamp:userId, credential = HMAC(secret, username)
 *
 * @param {string} turnHost - TURN server hostname
 * @param {string} sharedSecret - coturn shared secret (server-side only!)
 * @param {number} ttlSeconds - credential lifetime
 * @param {string} realm - coturn realm
 * @param {string} peerIdHex - requesting peer's transport ID (for binding)
 * @returns {{ username: string, credential: string, urls: string[], expiresAt: number, realm: string }}
 */
function generateTurnCredentials(turnHost, sharedSecret, ttlSeconds, realm, peerIdHex) {
  const expiry = Math.floor(Date.now() / 1000) + ttlSeconds;
  // coturn REST format: timestamp:identifier
  const username = `${expiry}:${peerIdHex}`;
  // HMAC-SHA1 (coturn's expected algorithm for REST auth)
  const credential = crypto
    .createHmac('sha1', sharedSecret)
    .update(username)
    .digest('base64');

  return {
    username,
    credential,
    urls: [
      `stun:${turnHost}:3478`,
      `turn:${turnHost}:3478?transport=udp`,
      `turn:${turnHost}:3478?transport=tcp`,
      `turns:${turnHost}:5349?transport=tcp`,
    ],
    expiresAt: expiry * 1000, // JS timestamp
    realm,
  };
}

/**
 * TURN credential rate limiter.
 * Correction #8: Bound to active WebSocket session, rate-limited per socket and per IP.
 */
class TurnCredentialRateLimiter {
  constructor(config = {}) {
    this.maxPerSocket = config.maxPerSocket || 5;
    this.maxPerIpPerMinute = config.maxPerIpPerMinute || 10;

    // Track per-socket issuance
    this.socketCounts = new WeakMap(); // ws -> count

    // Track per-IP issuance with sliding window
    this.ipWindows = new Map(); // ip -> { count, resetAt }
  }

  /**
   * Check if a credential request is allowed.
   * @param {WebSocket} ws - the requesting socket (must be active)
   * @param {string} clientIp
   * @returns {{ allowed: boolean, reason?: string }}
   */
  checkAllowed(ws, clientIp) {
    // Must have an active WebSocket (Correction #8)
    if (!ws || ws.readyState !== 1) {
      return { allowed: false, reason: 'No active WebSocket session' };
    }

    // Per-socket limit
    const socketCount = this.socketCounts.get(ws) || 0;
    if (socketCount >= this.maxPerSocket) {
      return { allowed: false, reason: 'Per-socket credential limit exceeded' };
    }

    // Per-IP sliding window
    const now = Date.now();
    let ipWindow = this.ipWindows.get(clientIp);
    if (!ipWindow || now > ipWindow.resetAt) {
      ipWindow = { count: 0, resetAt: now + 60000 };
      this.ipWindows.set(clientIp, ipWindow);
    }
    if (ipWindow.count >= this.maxPerIpPerMinute) {
      return { allowed: false, reason: 'Per-IP credential rate limit exceeded' };
    }

    return { allowed: true };
  }

  /**
   * Record a credential issuance.
   * @param {WebSocket} ws
   * @param {string} clientIp
   */
  recordIssuance(ws, clientIp) {
    const socketCount = this.socketCounts.get(ws) || 0;
    this.socketCounts.set(ws, socketCount + 1);

    const ipWindow = this.ipWindows.get(clientIp);
    if (ipWindow) {
      ipWindow.count++;
    }
  }

  /**
   * Cleanup expired IP windows.
   */
  cleanup() {
    const now = Date.now();
    for (const [ip, window] of this.ipWindows) {
      if (now > window.resetAt) {
        this.ipWindows.delete(ip);
      }
    }
  }
}

module.exports = { generateTurnCredentials, TurnCredentialRateLimiter };
