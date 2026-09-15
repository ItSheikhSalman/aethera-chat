/**
 * Bounded TTL/LRU Replay Cache
 * Prevents memory exhaustion while tracking nonces and session IDs for replay defense.
 */
export class ReplayState {
  constructor(maxEntries = 1000, ttlMs = 1000 * 60 * 60) {
    this.maxEntries = maxEntries;
    this.ttlMs = ttlMs;
    this.cache = new Map(); // value -> timestamp
  }

  /**
   * Checks if a value (nonce, session id, message id) has been seen.
   * If not, adds it to the cache and returns false.
   * If yes, returns true (indicating a replay).
   */
  checkAndAdd(value) {
    const now = Date.now();
    this._cleanup(now);

    if (this.cache.has(value)) {
      return true; // Replay detected
    }

    this.cache.set(value, now);

    if (this.cache.size > this.maxEntries) {
      // LRU eviction: Since Map iterates in insertion order, the first element is the oldest.
      const firstKey = this.cache.keys().next().value;
      this.cache.delete(firstKey);
    }

    return false; // Not a replay
  }

  has(value) {
    const now = Date.now();
    this._cleanup(now);
    return this.cache.has(value);
  }

  _cleanup(now) {
    for (const [val, timestamp] of this.cache.entries()) {
      if (now - timestamp > this.ttlMs) {
        this.cache.delete(val);
      } else {
        // Since it's insertion ordered, once we hit a non-expired entry, the rest are non-expired too.
        break;
      }
    }
  }
}
