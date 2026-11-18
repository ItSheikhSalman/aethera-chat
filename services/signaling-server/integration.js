'use strict';

const { createHash, randomBytes, timingSafeEqual, createPublicKey, verify } = require('node:crypto');

const API_PREFIX = '/api/v1/integration';
const ROOM_PREFIX = 'muvlk-integration:';
const ID = /^[A-Za-z0-9_-]{1,64}$/;
const SESSION_ID = /^[A-Za-z0-9_-]{43}$/;
const digest = value => createHash('sha256').update(value).digest('hex');
const opaque = () => randomBytes(32).toString('base64url');
const PERMISSIONS = ['sessions:create', 'sessions:read', 'participants:authorize', 'participants:revoke', 'sessions:end', 'application:revoke'];
const OPERATIONS = ['signaling:join', 'signaling:send', 'turn:credentials'];

class IntegrationError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const fail = (status, message) => { throw new IntegrationError(status, message); };

function bytes(value, length) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]+$/.test(value)) fail(400, 'Invalid encoded key or proof.');
  const decoded = Buffer.from(value, 'base64url');
  if (decoded.length !== length || decoded.toString('base64url') !== value) fail(400, 'Invalid encoded key or proof.');
  return decoded;
}

function exactOrigin(value) {
  try {
    const url = new URL(value);
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if (url.origin !== value || url.hostname.includes('*') || url.username || url.password || !(url.protocol === 'https:' || (local && url.protocol === 'http:'))) throw new Error();
    return value;
  } catch { fail(400, 'Use an exact HTTPS browser origin (HTTP is allowed only on loopback).'); }
}

function identifier(value) {
  if (typeof value !== 'string' || !ID.test(value)) fail(400, 'Invalid application, participant or device identifier.');
  return value;
}

function seconds(value, fallback, maximum) {
  if (value === undefined) return fallback;
  if (!Number.isInteger(value) || value < 1 || value > maximum) fail(400, 'Invalid ttlSeconds.');
  return value;
}

function object(body, fields) {
  if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).some(key => !fields.includes(key))) fail(400, 'Invalid request fields.');
}

function selection(value, allowed, fallback) {
  const result = value === undefined ? fallback : value;
  if (!Array.isArray(result) || !result.length || result.some(item => !allowed.includes(item)) || new Set(result).size !== result.length) fail(400, 'Invalid permissions or operations.');
  return [...result];
}

// No disk storage, stateless tokens, or dependence on the normal room directory.
class IntegrationAuthority {
  constructor({ applications, now = Date.now, disconnect = () => {}, limits = {}, allowEmpty = false }) {
    if (!Array.isArray(applications) || (!applications.length && !allowEmpty) || applications.length > 128) throw new Error('Configure 1 to 128 integration applications.');
    this.now = now;
    this.disconnect = disconnect;
    const maximums = { sessions: 1024, sessionsPerApp: 128, devicesPerSession: 64, tokens: 8192 };
    object(limits, Object.keys(maximums));
    this.limits = { ...maximums, devicesPerSession: 10, ...limits };
    for (const [key, value] of Object.entries(this.limits)) {
      if (!Number.isSafeInteger(value) || value < 1 || value > maximums[key]) throw new Error('Invalid integration resource limit.');
    }
    this.apps = new Map();
    this.sessions = new Map();
    this.tokens = new Map();
    this.connections = new Map();
    this.idempotency = new Map();
    for (const entry of applications) {
      object(entry, ['appId', 'secretHash', 'credentials', 'origins', 'enabled', 'permissions', 'rateLimitPerMinute', 'rateLimitGroup', 'maxParticipants']);
      const appId = identifier(entry.appId);
      if (this.apps.has(appId) || !Array.isArray(entry.origins) || !entry.origins.length || entry.origins.length > 32 || (entry.enabled !== undefined && typeof entry.enabled !== 'boolean')) throw new Error('Invalid integration application registry.');
      if (entry.secretHash !== undefined && entry.credentials !== undefined) throw new Error('Configure secretHash or credentials, not both.');
      const credentials = entry.credentials || [{ secretHash: entry.secretHash }];
      if (!Array.isArray(credentials) || !credentials.length || credentials.length > 2) throw new Error('Configure one or two hashed application credentials.');
      for (const credential of credentials) {
        object(credential, ['secretHash', 'expiresAt']);
        if (typeof credential.secretHash !== 'string' || !/^[a-f0-9]{64}$/.test(credential.secretHash) ||
          (credential.expiresAt !== undefined && (!Number.isSafeInteger(credential.expiresAt) || credential.expiresAt < 1))) throw new Error('Invalid hashed application credential.');
      }
      const origins = new Set(entry.origins.map(exactOrigin));
      this.apps.set(appId, { appId, credentials: credentials.map(value => ({ ...value })), origins, enabled: entry.enabled !== false,
        permissions: selection(entry.permissions, PERMISSIONS, PERMISSIONS.slice(0, 5)),
        rateLimitGroup: entry.rateLimitGroup === undefined ? appId : identifier(entry.rateLimitGroup),
        rateLimitPerMinute: seconds(entry.rateLimitPerMinute, 240, 6000), maxParticipants: seconds(entry.maxParticipants, this.limits.devicesPerSession, this.limits.devicesPerSession) });
    }
  }

  acceptsOrigin(origin) {
    return [...this.apps.values()].some(app => app.enabled && app.origins.has(origin));
  }

  replaceApplications(applications) {
    // Validate the complete snapshot before changing any active application.
    const candidate = new IntegrationAuthority({ applications, limits: this.limits, allowEmpty: true });
    const signature = app => JSON.stringify([app.credentials, [...app.origins].sort(), app.enabled,
      [...app.permissions].sort(), app.rateLimitPerMinute, app.rateLimitGroup, app.maxParticipants]);
    for (const [id, previous] of this.apps) {
      const next = candidate.apps.get(id);
      if (!next || signature(previous) !== signature(next)) this.revokeApplication(previous);
      else candidate.apps.set(id, previous);
    }
    this.apps = candidate.apps;
  }

  authenticate(appId, authorization) {
    const app = this.apps.get(appId);
    const match = typeof authorization === 'string' && /^Bearer ([A-Za-z0-9_-]{43}|muvlk_sk_[a-f0-9]{64})$/.exec(authorization);
    const actual = Buffer.from(digest(match ? match[1] : ''), 'hex');
    let valid = false;
    // Always compare two digests, including unknown apps and expired credentials.
    for (let i = 0; i < 2; i++) {
      const credential = app?.credentials[i];
      const equal = timingSafeEqual(actual, Buffer.from(credential?.secretHash || '0'.repeat(64), 'hex'));
      valid = (equal && Boolean(credential) && (credential.expiresAt === undefined || this.now() < credential.expiresAt)) || valid;
    }
    if (!valid || !match || !app?.enabled) fail(401, 'Invalid application credentials.');
    return app;
  }

  permit(app, permission) {
    if (this.apps.get(app.appId) !== app || !app.enabled) fail(401, 'Invalid application credentials.');
    if (!app.permissions.includes(permission)) fail(403, 'Application operation is not permitted.');
  }

  session(app, sessionId) {
    const session = this.sessions.get(sessionId);
    if (!session || session.appId !== app.appId || !app.enabled) fail(404, 'Session not found.');
    if (session.state === 'active' && this.now() >= session.expiresAt) this.revokeSession(session, 'expired');
    return session;
  }

  activeSession(app, sessionId) {
    const session = this.session(app, sessionId);
    if (session.state !== 'active') fail(409, 'Session is no longer active.');
    return session;
  }

  createSession(app, body, idempotencyKey) {
    this.permit(app, 'sessions:create');
    object(body, ['ttlSeconds', 'maxParticipants']);
    const ttl = seconds(body.ttlSeconds, 3600, 86400);
    const maxParticipants = seconds(body.maxParticipants, app.maxParticipants, app.maxParticipants);
    if (idempotencyKey !== undefined && (typeof idempotencyKey !== 'string' || !/^[A-Za-z0-9_-]{16,128}$/.test(idempotencyKey))) fail(400, 'Invalid Idempotency-Key.');
    this.sweep();
    const requestHash = digest(JSON.stringify([ttl, maxParticipants]));
    const key = idempotencyKey && `${app.appId}:${idempotencyKey}`;
    const previous = key && this.idempotency.get(key);
    if (previous) {
      if (previous.requestHash !== requestHash) fail(409, 'Idempotency-Key was used for a different request.');
      return this.describe(this.session(app, previous.sessionId));
    }
    const count = [...this.sessions.values()].filter(session => session.appId === app.appId).length;
    if (count >= this.limits.sessionsPerApp || this.sessions.size >= this.limits.sessions) fail(429, 'Integration session capacity reached.');
    const sessionId = opaque();
    const session = { appId: app.appId, sessionId, rendezvousId: `${ROOM_PREFIX}v1:${sessionId}`, state: 'active', createdAt: this.now(), expiresAt: this.now() + ttl * 1000, maxParticipants, devices: new Map() };
    this.sessions.set(sessionId, session);
    if (key) this.idempotency.set(key, { sessionId, requestHash });
    return this.describe(session);
  }

  describe(session) {
    return { appId: session.appId, sessionId: session.sessionId, rendezvousId: session.rendezvousId, state: session.state, createdAt: session.createdAt, expiresAt: session.expiresAt, maxParticipants: session.maxParticipants,
      devices: [...session.devices.values()].map(device => ({ participantId: device.participantId, deviceId: device.deviceId, peerId: device.peerId,
        origin: device.origin, authenticationPublicKey: device.authenticationPublicKey, encryptionPublicKey: device.encryptionPublicKey })) };
  }

  enroll(app, sessionId, body) {
    this.permit(app, 'participants:authorize');
    object(body, ['participantId', 'deviceId', 'origin', 'authenticationPublicKey', 'encryptionPublicKey', 'ttlSeconds', 'operations']);
    this.sweep();
    const session = this.activeSession(app, sessionId);
    const operations = selection(body.operations, OPERATIONS, ['signaling:join', 'signaling:send']);
    if (!operations.includes('signaling:join')) fail(400, 'Participant operations must include signaling:join.');
    const participantId = identifier(body.participantId), deviceId = identifier(body.deviceId);
    const origin = exactOrigin(body.origin);
    if (!app.origins.has(origin)) fail(403, 'Origin is not authorized for this application.');
    const authKey = bytes(body.authenticationPublicKey, 32), encryptionKey = bytes(body.encryptionPublicKey, 32);
    if (authKey.every(byte => byte === 0) || encryptionKey.every(byte => byte === 0)) fail(400, 'Invalid public key.');
    const authenticationKey = createPublicKey({ key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), authKey]), format: 'der', type: 'spki' });
    const slot = `${participantId}:${deviceId}`;
    let device = session.devices.get(slot);
    if (device && (device.origin !== origin || device.authenticationPublicKey !== body.authenticationPublicKey || device.encryptionPublicKey !== body.encryptionPublicKey)) fail(409, 'Revoke this device before enrolling changed keys or origin.');
    if (!device && session.devices.size >= session.maxParticipants) fail(429, 'Integration device capacity reached.');
    if (!device?.tokenHash && this.tokens.size >= this.limits.tokens) fail(429, 'Integration token capacity reached.');
    const expiresAt = Math.min(session.expiresAt, this.now() + seconds(body.ttlSeconds, 300, 600) * 1000);
    if (!device) {
      // The approved key pair and scope determine the transport ID; clients cannot pick another identity.
      const peerId = digest(JSON.stringify(['muvlk-integration-peer-v1', app.appId, sessionId, participantId, deviceId, body.authenticationPublicKey, body.encryptionPublicKey])).slice(0, 32);
      device = { participantId, deviceId, origin, peerId, authenticationPublicKey: body.authenticationPublicKey, encryptionPublicKey: body.encryptionPublicKey, authenticationKey, tokenHash: null };
      session.devices.set(slot, device);
    }
    if (device.tokenHash) this.revokeToken(device.tokenHash);
    const token = opaque(), tokenHash = digest(token);
    device.tokenHash = tokenHash;
    this.tokens.set(tokenHash, { appId: app.appId, sessionId, device, expiresAt, operations });
    return { appId: app.appId, sessionId, participantId, deviceId, peerId: device.peerId, rendezvousId: session.rendezvousId, origin, token, expiresAt, sessionExpiresAt: session.expiresAt, operations };
  }

  authorize(token, rendezvousId, peerId, origin) {
    if (typeof token !== 'string' || !SESSION_ID.test(token)) fail(403, 'Integration authorization failed.');
    const tokenHash = digest(token), grant = this.tokens.get(tokenHash);
    const session = grant && this.sessions.get(grant.sessionId), app = grant && this.apps.get(grant.appId);
    if (!grant || !session || session.state !== 'active' || !app?.enabled || this.now() >= grant.expiresAt || this.now() >= session.expiresAt ||
        session.rendezvousId !== rendezvousId || grant.device.peerId !== peerId || grant.device.origin !== origin || !app.origins.has(origin) || grant.device.tokenHash !== tokenHash) fail(403, 'Integration authorization failed.');
    return { tokenHash, grant, session };
  }

  challenge(authorization, origin) {
    const { tokenHash, grant, session } = authorization;
    const expiresAt = Math.min(this.now() + 10000, grant.expiresAt, session.expiresAt);
    const proof = Buffer.from(JSON.stringify({ domain: 'muvlk-integration-device-proof-v1', challenge: opaque(), appId: grant.appId, sessionId: grant.sessionId,
      participantId: grant.device.participantId, deviceId: grant.device.deviceId, peerId: grant.device.peerId, origin, tokenHash, expiresAt })).toString('base64url');
    return { tokenHash, proof, expiresAt };
  }

  verifyProof(authorization, pending, signature) {
    if (!pending || pending.tokenHash !== authorization.tokenHash || this.now() >= pending.expiresAt) fail(403, 'Integration authorization failed.');
    let valid = false;
    try { valid = verify(null, Buffer.from(pending.proof, 'base64url'), authorization.grant.device.authenticationKey, bytes(signature, 64)); } catch {}
    if (!valid) fail(403, 'Integration authorization failed.');
  }

  attach(ws, authorization) {
    this.authorizeFromGrant(authorization);
    for (const [socket, auth] of this.connections) if (socket !== ws && auth.tokenHash === authorization.tokenHash) fail(409, 'Participant device is already connected.');
    this.detach(ws);
    this.connections.set(ws, authorization);
  }

  detach(ws) { this.connections.delete(ws); }

  authorizeFromGrant(auth) {
    return this.authorizeHash(auth.tokenHash, auth);
  }

  authorizeHash(tokenHash, auth) {
    if (this.tokens.get(tokenHash) !== auth.grant || this.sessions.get(auth.session.sessionId) !== auth.session ||
        auth.session.state !== 'active' || !this.apps.get(auth.grant.appId)?.enabled || this.now() >= auth.grant.expiresAt || this.now() >= auth.session.expiresAt) fail(403, 'Integration authorization failed.');
    return auth;
  }

  isActive(ws) {
    const auth = this.connections.get(ws);
    if (!auth) return false;
    const { tokenHash, grant, session } = auth;
    return session.state === 'active' && this.tokens.get(tokenHash) === grant && this.sessions.get(session.sessionId) === session && this.apps.get(grant.appId)?.enabled &&
      this.now() < grant.expiresAt && this.now() < session.expiresAt;
  }

  revokeToken(tokenHash) {
    const grant = this.tokens.get(tokenHash);
    this.tokens.delete(tokenHash);
    if (grant?.device.tokenHash === tokenHash) grant.device.tokenHash = null;
    for (const [ws, auth] of this.connections) if (auth.tokenHash === tokenHash) {
      this.connections.delete(ws);
      this.disconnect(ws);
    }
  }

  revokeDevices(session, participantId, deviceId) {
    identifier(participantId);
    if (deviceId !== undefined) identifier(deviceId);
    for (const [slot, device] of session.devices) if (device.participantId === participantId && (deviceId === undefined || device.deviceId === deviceId)) {
      if (device.tokenHash) this.revokeToken(device.tokenHash);
      session.devices.delete(slot);
    }
  }

  revokeSession(session, state = 'ended') {
    if (session.state !== 'active') return;
    session.state = state;
    session.cleanupAt = this.now() + 60000;
    for (const device of session.devices.values()) if (device.tokenHash) this.revokeToken(device.tokenHash);
    session.devices.clear();
  }

  revokeApplication(app) {
    app.enabled = false;
    for (const session of this.sessions.values()) if (session.appId === app.appId) this.revokeSession(session, 'revoked');
  }

  sweep() {
    const now = this.now();
    for (const session of this.sessions.values()) {
      if (session.state === 'active' && now >= session.expiresAt) this.revokeSession(session, 'expired');
      if (session.state !== 'active' && now >= session.cleanupAt) this.sessions.delete(session.sessionId);
    }
    for (const [hash, grant] of this.tokens) if (now >= grant.expiresAt) this.revokeToken(hash);
    for (const [key, value] of this.idempotency) if (!this.sessions.has(value.sessionId)) this.idempotency.delete(key);
  }

  destroy() {
    for (const session of this.sessions.values()) this.revokeSession(session);
    this.apps.clear();
    this.sessions.clear();
    this.tokens.clear();
    this.connections.clear();
    this.idempotency.clear();
  }
}

function isIntegrationRoom(value) { return typeof value === 'string' && value.startsWith(ROOM_PREFIX); }

function registryFromEnvironment(env, allowEmpty = false) {
  if (env.MUVLK_INTEGRATION_ENABLED !== '1') return null;
  try {
    const applications = JSON.parse(env.MUVLK_INTEGRATION_APPLICATIONS || '');
    if (!Array.isArray(applications) || (!applications.length && !allowEmpty)) throw new Error();
    return applications;
  } catch { throw new Error('MUVLK_INTEGRATION_APPLICATIONS must contain the server-only hashed application registry.'); }
}

function controlPath(pathname) {
  if (pathname === `${API_PREFIX}/sessions`) return { kind: 'sessions' };
  if (pathname === `${API_PREFIX}/application`) return { kind: 'application' };
  const match = new RegExp(`^${API_PREFIX}/sessions/([A-Za-z0-9_-]{43})(?:/(participants)(?:/([A-Za-z0-9_-]{1,64})(?:/devices/([A-Za-z0-9_-]{1,64}))?)?)?$`).exec(pathname);
  if (!match) return null;
  return { kind: match[2] ? (match[3] ? 'revoke' : 'enroll') : 'session', sessionId: match[1], participantId: match[3], deviceId: match[4] };
}

module.exports = { IntegrationAuthority, IntegrationError, API_PREFIX, ROOM_PREFIX, isIntegrationRoom, registryFromEnvironment, controlPath };
