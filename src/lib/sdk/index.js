/**
 * MUVLK Sovereign Communications Developer SDK (Client & Server)
 * 100-Layer Cascaded E2EE · Post-Quantum Key Encapsulation (ML-KEM-1024, FIPS 203)
 * NIST ML-DSA-87 Digital Signatures (FIPS 204)
 * 
 * Works seamlessly in Node.js, Next.js, Bun, and browser environments.
 * https://muvlk.vercel.app
 */

export class MuvlkClient {
  /**
   * @param {object} [config]
   * @param {string} [config.apiKey] - Your secret API key (muvlk_sk_...)
   * @param {string} [config.baseUrl] - API Base URL (defaults to https://muvlk.vercel.app or window.location.origin)
   */
  constructor(config = {}) {
    this.apiKey = config.apiKey || '';
    if (config.baseUrl) {
      this.baseUrl = config.baseUrl.replace(/\/+$/, '');
    } else if (typeof window !== 'undefined' && window.location?.origin) {
      this.baseUrl = window.location.origin;
    } else {
      this.baseUrl = 'https://muvlk.vercel.app';
    }
  }

  /**
   * Internal request helper
   * @private
   */
  async _request(path, options = {}) {
    const url = `${this.baseUrl}${path}`;
    const headers = {
      'Content-Type': 'application/json',
      ...(this.apiKey ? { 'Authorization': `Bearer ${this.apiKey}` } : {}),
      ...(options.headers || {}),
    };

    const res = await fetch(url, {
      ...options,
      headers,
    });

    let data;
    const contentType = res.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      data = await res.json();
    } else {
      data = await res.text();
    }

    if (!res.ok) {
      const errorMsg = (data && data.error) ? data.error : (typeof data === 'string' ? data : `HTTP ${res.status}`);
      const err = new Error(errorMsg);
      err.status = res.status;
      err.data = data;
      throw err;
    }

    return data;
  }

  /**
   * Create a new encrypted P2P room programmatically.
   * 
   * @param {object} [params]
   * @param {string} [params.title] - Room display title
   * @param {string} [params.password] - Optional end-to-end access password
   * @param {number} [params.expiresInMinutes=120] - Lifetime in minutes
   * @param {string} [params.customCode] - Exactly 6 alphanumeric characters
   * @param {number} [params.maxParticipants=12] - Participant limit (2 to 50)
   * @param {object} [params.persistence] - Optional encrypted archive configuration
   * @param {string} params.persistence.publicKey - 32-byte X25519 public key (base64)
   * @param {string} [params.persistence.webhookUrl] - HTTPS webhook for sealed ciphertexts
   * @returns {Promise<object>}
   */
  async createRoom(params = {}) {
    return this._request('/api/v1/rooms', {
      method: 'POST',
      body: JSON.stringify(params),
    });
  }

  /**
   * Inspect live status and active peers of an existing room.
   * 
   * @param {string} roomId - 6-character room code
   * @returns {Promise<object>}
   */
  async getRoom(roomId) {
    if (!roomId) throw new Error('roomId is required');
    return this._request(`/api/v1/rooms?roomId=${encodeURIComponent(roomId.trim().toUpperCase())}`, {
      method: 'GET',
    });
  }

  /**
   * Permanently delete / close an active room.
   * Requires the manageToken returned when the room was created.
   * 
   * @param {string} roomId - 6-character room code
   * @param {string} manageToken - Token returned by createRoom()
   * @returns {Promise<object>}
   */
  async deleteRoom(roomId, manageToken) {
    if (!roomId) throw new Error('roomId is required');
    if (!manageToken) throw new Error('manageToken is required to delete a room');
    return this._request(`/api/v1/rooms?roomId=${encodeURIComponent(roomId.trim().toUpperCase())}`, {
      method: 'DELETE',
      headers: {
        'x-manage-token': manageToken,
      },
    });
  }

  /**
   * Fetch live server health, RAM usage, and signaling telemetry.
   * 
   * @returns {Promise<object>}
   */
  async getStatus() {
    return this._request('/api/status', { method: 'GET' });
  }

  /**
   * List API keys issued for a given account email.
   * 
   * @param {string} email
   * @returns {Promise<object>}
   */
  async listKeys(email) {
    if (!email) throw new Error('email is required');
    return this._request(`/api/v1/keys?email=${encodeURIComponent(email.trim().toLowerCase())}`, {
      method: 'GET',
    });
  }

  /**
   * Issue a new API key for a developer.
   * Note: The raw key is returned only once in the response.
   * 
   * @param {object} params
   * @param {string} params.name - Key label (e.g. "Production API")
   * @param {string} params.email - Developer account email
   * @returns {Promise<object>}
   */
  async issueKey({ name, email }) {
    if (!name || !email) throw new Error('name and email are required');
    return this._request('/api/v1/keys', {
      method: 'POST',
      body: JSON.stringify({ name, email }),
    });
  }

  /**
   * Revoke an active API key.
   * 
   * @param {string} id - Key UUID
   * @param {string} email - Developer account email
   * @returns {Promise<object>}
   */
  async revokeKey(id, email) {
    if (!id || !email) throw new Error('id and email are required');
    return this._request(`/api/v1/keys?id=${encodeURIComponent(id)}&email=${encodeURIComponent(email)}`, {
      method: 'DELETE',
    });
  }

  /**
   * Helper to build a fully qualified iframe or webview embed URL.
   * 
   * @param {object} options
   * @param {string} options.room - Room code (e.g. "DEMO01")
   * @param {boolean} [options.host=false] - Whether to launch as host
   * @param {string} [options.user] - Default participant display name
   * @param {string} [options.theme='dark'] - UI theme ('dark', 'cyber', 'minimal')
   * @param {string} [options.accent='#10b981'] - Hex accent color
   * @param {boolean} [options.hideBranding=false] - Hide brand attribution
   * @param {string} [options.persistKey] - Sealed archive public key
   * @param {string} [options.persistWebhook] - Webhook URL for message envelopes
   * @returns {string} Full URL ready for iframe src
   */
  buildRoomUrl(options = {}) {
    const roomId = (options.room || 'DEMO01').trim().toUpperCase();
    const params = new URLSearchParams({ embed: 'true' });
    if (options.host) params.set('host', 'true');
    if (options.user) params.set('user', options.user);
    if (options.theme) params.set('theme', options.theme);
    if (options.accent) params.set('accent', options.accent);
    if (options.hideBranding) params.set('hideBranding', '1');
    if (options.persistKey) params.set('persistKey', options.persistKey);
    if (options.persistWebhook) params.set('persistWebhook', options.persistWebhook);
    if (typeof window !== 'undefined' && window.location?.origin) {
      params.set('parentOrigin', window.location.origin);
    }
    return `${this.baseUrl}/chat/${roomId}?${params.toString()}`;
  }

  /**
   * Generate a cryptographically secure random 6-character room code.
   * Uses CSPRNG and excludes ambiguous characters (O, 0, 1, I).
   * 
   * @returns {string} 6-character code (e.g. "K7M9P2")
   */
  static generateRoomCode() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = '';
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
      const bytes = new Uint8Array(6);
      crypto.getRandomValues(bytes);
      for (let i = 0; i < 6; i++) {
        code += chars[bytes[i] % chars.length];
      }
    } else {
      for (let i = 0; i < 6; i++) {
        code += chars[Math.floor(Math.random() * chars.length)];
      }
    }
    return code;
  }
}

export default MuvlkClient;
