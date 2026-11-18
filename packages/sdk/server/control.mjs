const validId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(value);
const sessionId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value);
const errors = {
  401: 'Application credentials were rejected. Check the application ID and matching backend secret.',
  403: 'Application policy denied this operation. Check device enrollment and registered browser origins.',
  404: 'Integration or session was not found. Check activation and reconcile missing sessions after server restarts.',
  409: 'Session or device state conflicts with this request. Resolve enrollment changes explicitly.',
  426: 'Integration requires HTTPS. Check the signaling service TLS proxy configuration.',
  429: 'Integration limit reached. Retry after the server Retry-After period.',
};
export class MuvlkControlError extends Error {
  constructor(code, message, status = 0, retryAfter = null) {
    super(message); this.name = 'MuvlkControlError'; this.code = code; this.status = status; this.retryAfter = retryAfter;
  }
}
const invalid = message => { throw new MuvlkControlError('configuration', message); };

// Import this subpath only on the application backend, after authenticating users.
export class MuvlkServer {
  #origin; #appId; #secret; #request;
  constructor({ appId, applicationSecret, apiKey, controlOrigin = 'https://muvlk.onrender.com', allowLocalDevelopment = false, request = fetch }) {
    if (typeof window !== 'undefined' || typeof process === 'undefined' || !process.versions?.node) invalid('The application control client belongs on your Node.js backend.');
    if (!validId(appId)) invalid('Configure a registered application ID.');
    if (apiKey !== undefined && applicationSecret !== undefined && apiKey !== applicationSecret) invalid('Supply one matching backend credential.');
    applicationSecret = apiKey ?? applicationSecret;
    const registeredKey = /^muvlk_sk_[a-f0-9]{64}$/.test(applicationSecret || '');
    const canonicalSecret = /^[A-Za-z0-9_-]{43}$/.test(applicationSecret || '') && Buffer.from(applicationSecret, 'base64url').toString('base64url') === applicationSecret;
    if (!registeredKey && !canonicalSecret) invalid('Configure the registered backend API key or canonical application secret, rather than its hash.');
    let url;
    try { url = new URL(controlOrigin); } catch { invalid('Configure an exact HTTPS integration control origin.'); }
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if (url.origin !== controlOrigin || url.username || url.password || !(url.protocol === 'https:' || (allowLocalDevelopment && local && url.protocol === 'http:'))) invalid('Configure an exact HTTPS control origin; local HTTP requires explicit development configuration.');
    if (typeof request !== 'function') invalid('Configure a fetch-compatible backend transport.');
    this.#origin = url.origin; this.#appId = appId; this.#secret = applicationSecret; this.#request = request;
  }
  async #control(path, method, body, { signal, idempotencyKey } = {}) {
    if (idempotencyKey !== undefined && (typeof idempotencyKey !== 'string' || !/^[A-Za-z0-9_-]{16,128}$/.test(idempotencyKey))) invalid('Use a persisted random 16-128 character idempotency key.');
    const deadline = AbortSignal.any([...(signal ? [signal] : []), AbortSignal.timeout(10000)]);
    let response;
    const headers = { Authorization: 'Bearer ' + this.#secret, 'X-Muvlk-Application': this.#appId };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (idempotencyKey !== undefined) headers['Idempotency-Key'] = idempotencyKey;
    try {
      response = await this.#request(this.#origin + '/api/v1/integration' + path, {
        method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: deadline, redirect: 'error', cache: 'no-store',
      });
    } catch { throw new MuvlkControlError(deadline.aborted ? 'cancelled' : 'unavailable', 'Integration request did not complete. Check the session before retrying a mutation.'); }
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      const retry = response.headers.get('retry-after');
      throw new MuvlkControlError('http_' + response.status, errors[response.status] || 'Integration rejected the request.', response.status,
        /^\d{1,6}$/.test(retry || '') ? Number(retry) : null);
    }
    if (!response.body) throw new MuvlkControlError('invalid_response', 'Integration returned an invalid response.');
    const reader = response.body.getReader(), chunks = [];
    let size = 0, result;
    try {
      for (;;) {
        const part = await reader.read(); deadline.throwIfAborted(); if (part.done) break;
        size += part.value.byteLength; if (size > 65536) throw new Error(); chunks.push(part.value);
      }
      result = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)));
      if (result.success !== true || !result.data || typeof result.data !== 'object') throw new Error();
    } catch { throw new MuvlkControlError('invalid_response', 'Integration returned an invalid or incomplete response.'); }
    finally { await reader.cancel().catch(() => {}); reader.releaseLock(); }
    return result.data;
  }
  #session(value) { if (!sessionId(value)) invalid('Use a valid integration session ID.'); return '/sessions/' + value; }
  #snapshot(value) {
    if (value.appId !== this.#appId || !sessionId(value.sessionId) || !Array.isArray(value.devices)) throw new MuvlkControlError('invalid_response', 'Integration returned a mismatched session.');
    return value;
  }
  async createSession({ ttlSeconds = 3600, maxParticipants = 2, idempotencyKey, signal } = {}) {
    return this.#snapshot(await this.#control('/sessions', 'POST', { ttlSeconds, maxParticipants }, { signal, idempotencyKey }));
  }
  async getSession(id, { signal } = {}) {
    const session = this.#snapshot(await this.#control(this.#session(id), 'GET', undefined, { signal }));
    if (session.sessionId !== id) throw new MuvlkControlError('invalid_response', 'Integration returned a mismatched session.');
    return session;
  }
  async authorizeDevice(id, enrollment, { ttlSeconds = 300, operations = ['signaling:join', 'signaling:send'], signal } = {}) {
    const path = this.#session(id);
    if (!enrollment || !validId(enrollment.participantId) || !validId(enrollment.deviceId)) invalid('Use enrollment from an authenticated approved device.');
    const { participantId, deviceId, origin, authenticationPublicKey, encryptionPublicKey } = enrollment;
    const grant = await this.#control(path + '/participants', 'POST', { participantId, deviceId, origin, authenticationPublicKey, encryptionPublicKey, ttlSeconds, operations }, { signal });
    if (grant.appId !== this.#appId || grant.sessionId !== id || grant.participantId !== participantId || grant.deviceId !== deviceId || !sessionId(grant.token)) throw new MuvlkControlError('invalid_response', 'Integration returned a mismatched device grant.');
    const session = await this.getSession(id, { signal });
    return { grant, session };
  }
  async revokeParticipant(id, participantId, { deviceId, signal } = {}) {
    if (!validId(participantId) || (deviceId !== undefined && !validId(deviceId))) invalid('Use valid participant and device IDs.');
    return this.#control(this.#session(id) + '/participants/' + participantId + (deviceId ? '/devices/' + deviceId : ''), 'DELETE', undefined, { signal });
  }
  async endSession(id, { signal } = {}) { return this.#control(this.#session(id), 'DELETE', undefined, { signal }); }
}
