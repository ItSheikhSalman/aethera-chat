import { createHash, createHmac, createPublicKey, randomBytes, timingSafeEqual, verify } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import sodium from 'libsodium-wrappers';
import { validateHistory, deviceTuple } from '../../dist/history-validation.js';
await sodium.ready;
const roles = { customer: 'ali', provider: 'ahmed' };
const account = participant => participant === 'ali' ? 'ali-account' : participant === 'ahmed' ? 'ahmed-account' : undefined;
const hash = text => createHash('sha256').update(text).digest('hex');
const opaque = () => randomBytes(32).toString('base64url');
const deny = (status, code) => { throw Object.assign(new Error(code), { status, code }); };
const exact = (value, fields) => value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === fields.length && Object.keys(value).every(k => fields.includes(k));
const same = (left, right) => JSON.stringify(deviceTuple(left)) === JSON.stringify(deviceTuple(right));
const sameIdentity = (left, right) => JSON.stringify(deviceTuple(left).filter((_, i) => i !== 2)) === JSON.stringify(deviceTuple(right).filter((_, i) => i !== 2));

// Developer-owned bounded JSON reference store. No message storage is added to Muvlk.
export class ReferenceHistoryBackend {
  #state = { version: 1, sessions: [], devices: [], records: [], sequence: 0, deleted: false, revoked: [] };
  #challenges = new Map(); #grants = new Map(); #serial = Promise.resolve(); #cursorKey = randomBytes(32);
  constructor({ file, origin, canSend, currentSession, retentionSeconds = 604800 }) {
    this.file = file; this.origin = origin; this.canSend = canSend; this.currentSession = currentSession; this.retentionSeconds = retentionSeconds;
  }
  async initialize() {
    if (this.file) {
      try { const value = JSON.parse(await fs.readFile(this.file, 'utf8')); if (value.version !== 1 || value.records.length > 10000 || value.sessions.length > 128) throw new Error('Invalid reference storage'); this.#state = { ...value, devices: value.devices || [] }; }
      catch (error) { if (error.code !== 'ENOENT') throw error; }
    }
  }
  async #mutate(operation) {
    const work = this.#serial.then(async () => {
      const next = structuredClone(this.#state); const value = operation(next);
      next.records = next.records.filter(r => r.expiresAt > Date.now());
      if (next.records.length > 10000 || next.sessions.length > 128 || Buffer.byteLength(JSON.stringify(next)) > 33554432) deny(429, 'storage_capacity');
      if (this.file) { await fs.mkdir(path.dirname(this.file), { recursive: true }); await fs.writeFile(this.file + '.tmp', JSON.stringify(next)); await fs.rename(this.file + '.tmp', this.file); }
      this.#state = next; return value;
    });
    this.#serial = work.catch(() => {}); return work;
  }
  async enrollment(snapshot) {
    await this.#mutate(state => {
      let entry = state.sessions.find(s => s.sessionId === snapshot.sessionId);
      if (!entry) { entry = { sessionId: snapshot.sessionId, devices: [], createdAt: snapshot.createdAt, expiresAt: snapshot.expiresAt }; state.sessions.push(entry); }
      for (const d of snapshot.devices) if (!entry.devices.some(previous => previous.peerId === d.peerId)) entry.devices.push(d);
      for (const d of snapshot.devices) {
        const previous = state.devices.find(p => p.participantId === d.participantId && p.deviceId === d.deviceId);
        if (previous && !sameIdentity(previous, d)) deny(409, 'history_key_changed');
        state.devices = state.devices.filter(previous => previous.participantId !== d.participantId || previous.deviceId !== d.deviceId); state.devices.push(d);
      }
      if (entry.devices.length > 64) deny(429, 'history_device_capacity');
    });
  }
  #scope(role, scope, enrollment) {
    if (this.#state.deleted) deny(404, 'conversation_deleted');
    if (!Object.hasOwn(roles, role)) deny(403, 'booking_member_required');
    const expected = { version: 1, appId: 'gharwork-demo', accountId: account(roles[role]), conversationId: 'booking_001', deviceId: enrollment?.deviceId || scope?.deviceId };
    if (!exact(scope, Object.keys(expected)) || Object.keys(expected).some(key => scope[key] !== expected[key]) || !/^[A-Za-z0-9_-]{1,64}$/.test(expected.deviceId)) deny(403, 'history_scope');
    if (this.#state.revoked.includes(expected.accountId)) deny(403, 'history_revoked');
    return expected;
  }
  #approved(role, enrollment) {
    if (!exact(enrollment, ['participantId', 'deviceId', 'origin', 'authenticationPublicKey', 'encryptionPublicKey']) || enrollment.participantId !== roles[role] || enrollment.origin !== this.origin) deny(403, 'history_device');
    const approved = this.#state.devices.find(d => d.participantId === enrollment.participantId && d.deviceId === enrollment.deviceId &&
      d.authenticationPublicKey === enrollment.authenticationPublicKey && d.encryptionPublicKey === enrollment.encryptionPublicKey && d.origin === enrollment.origin);
    if (!approved) deny(403, 'history_device'); return approved;
  }
  #sweep() {
    for (const [key, value] of this.#challenges) if (value.expiresAt <= Date.now()) this.#challenges.delete(key);
    for (const [key, value] of this.#grants) if (value.expiresAt <= Date.now()) this.#grants.delete(key);
  }
  challenge(role, loginToken, body) {
    this.#sweep(); if (!exact(body, ['scope', 'enrollment']) || this.#challenges.size >= 128) deny(400, 'history_request');
    const scope = this.#scope(role, body.scope, body.enrollment), device = this.#approved(role, body.enrollment);
    const challenge = opaque(), expiresAt = Date.now() + 10000;
    const proof = Buffer.from(JSON.stringify(['muvlk-example-history-proof-v1', this.origin, hash(loginToken), scope, device.authenticationPublicKey, challenge, expiresAt])).toString('base64url');
    this.#challenges.set(challenge, { scope, device, role, loginHash: hash(loginToken), proof, expiresAt }); return { challenge, proof, expiresAt };
  }
  authorize(role, loginToken, body) {
    if (!exact(body, ['scope', 'enrollment', 'challenge', 'signature'])) deny(400, 'history_request');
    const pending = this.#challenges.get(body.challenge); this.#challenges.delete(body.challenge);
    const scope = this.#scope(role, body.scope, body.enrollment), device = this.#approved(role, body.enrollment);
    if (!pending || pending.expiresAt <= Date.now() || pending.role !== role || pending.loginHash !== hash(loginToken) || JSON.stringify(pending.scope) !== JSON.stringify(scope) || !same(pending.device, device)) deny(403, 'history_proof');
    const key = createPublicKey({ key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), Buffer.from(device.authenticationPublicKey, 'base64url')]), format: 'der', type: 'spki' });
    if (!/^[A-Za-z0-9_-]{86}$/.test(body.signature) || !verify(null, Buffer.from(pending.proof, 'base64url'), key, Buffer.from(body.signature, 'base64url'))) deny(403, 'history_proof');
    this.#sweep(); if (this.#grants.size >= 256) deny(429, 'history_capacity');
    const token = opaque(), expiresAt = Date.now() + 60000;
    const access = { version: 1, scope, participantId: roles[role], origin: this.origin, token, expiresAt,
      permissions: ['read', 'write', 'delete'], canSend: this.canSend(), activeSessionId: this.currentSession(), retentionSeconds: this.retentionSeconds, sessions: structuredClone(this.#state.sessions).map(s => ({ sessionId: s.sessionId, devices: s.devices })) };
    this.#grants.set(hash(token), { ...access, loginHash: hash(loginToken), device }); return access;
  }
  #access(role, loginToken, token, scope) {
    this.#sweep(); const value = typeof token === 'string' && /^[A-Za-z0-9_-]{43}$/.test(token) ? this.#grants.get(hash(token)) : undefined;
    const expected = this.#scope(role, scope);
    if (!value || value.expiresAt <= Date.now() || value.loginHash !== hash(loginToken) || value.participantId !== roles[role] || JSON.stringify(value.scope) !== JSON.stringify(expected)) deny(403, 'history_authorization');
    if (!this.#state.devices.some(d => same(d, value.device))) deny(403, 'history_device_revoked');
    return value;
  }
  async handle(action, role, loginToken, token, body) {
    if (!exact(body, action === 'save' ? ['scope', 'envelopes'] : action === 'list' ? ['scope', 'query'] : ['scope'])) deny(400, 'history_request');
    const access = this.#access(role, loginToken, token, body.scope);
    if (action === 'save') {
      if (!Array.isArray(body.envelopes) || !body.envelopes.length || body.envelopes.length > 2) deny(400, 'history_request');
      for (const e of body.envelopes) {
        try { validateHistory(e); } catch { deny(400, 'history_envelope'); }
        const session = this.#state.sessions.find(s => s.sessionId === e.sessionId);
        if (!session || e.appId !== access.scope.appId || e.conversationId !== access.scope.conversationId ||
          e.sender.participantId !== roles[role] || !sameIdentity(e.sender, access.device) || !session.devices.some(d => same(d, e.sender)) || !session.devices.some(d => same(d, e.recipient)) || !session.devices.some(d => same(d, e.target)) ||
          e.target.peerId === e.sender.peerId || (e.copy === 'sender' ? e.recipient.peerId !== e.sender.peerId : e.recipient.peerId !== e.target.peerId) ||
          e.createdAt < session.createdAt - 5000 || e.createdAt > Date.now() + 5000 || e.createdAt > (session.endedAt || session.expiresAt) || e.retainUntil <= Date.now()) deny(403, 'history_envelope_scope');
      }
      return this.#mutate(state => {
        let inserted = false;
        for (const envelope of body.envelopes) {
          const key = JSON.stringify([envelope.appId, envelope.conversationId, envelope.recipient.peerId, envelope.id]);
          const previous = state.records.find(r => r.key === key);
          if (previous) { if (JSON.stringify(previous.envelope) !== JSON.stringify(envelope)) deny(409, 'history_conflict'); continue; }
          state.records.push({ key, recipientAccount: account(envelope.recipient.participantId), deviceId: envelope.recipient.deviceId,
            sequence: ++state.sequence, expiresAt: Math.min(envelope.retainUntil, envelope.createdAt + this.retentionSeconds * 1000), envelope }); inserted = true;
        }
        return { inserted };
      });
    }
    if (action === 'delete') return this.#mutate(state => { state.records = state.records.filter(r => !(r.recipientAccount === access.scope.accountId && r.deviceId === access.scope.deviceId)); return { deleted: true }; });
    if (action !== 'list' || !body.query || Object.keys(body.query).some(k => !['cursor', 'limit', 'direction'].includes(k))) deny(400, 'history_request');
    if (this.#state.records.some(r => r.expiresAt <= Date.now())) await this.#mutate(() => {});
    const { limit = 50, direction = 'older', cursor } = body.query;
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 50 || !['older', 'newer'].includes(direction)) deny(400, 'history_query');
    let edge = direction === 'older' ? Number.MAX_SAFE_INTEGER : 0;
    if (cursor) {
      if (typeof cursor !== 'string' || cursor.length > 2048) deny(400, 'history_cursor');
      const [payload, tag] = cursor.split('.'), expected = createHmac('sha256', this.#cursorKey).update(payload || '').digest('base64url');
      if (!tag || tag.length !== expected.length || !timingSafeEqual(Buffer.from(tag), Buffer.from(expected))) deny(400, 'history_cursor');
      const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString());
      if (JSON.stringify(parsed.scope) !== JSON.stringify(access.scope) || parsed.direction !== direction || !Number.isSafeInteger(parsed.edge)) deny(403, 'history_cursor_scope'); edge = parsed.edge;
    }
    const matching = this.#state.records.filter(r => r.expiresAt > Date.now() && r.recipientAccount === access.scope.accountId && r.deviceId === access.scope.deviceId && (direction === 'older' ? r.sequence < edge : r.sequence > edge));
    matching.sort((a, b) => direction === 'older' ? b.sequence - a.sequence : a.sequence - b.sequence);
    const rows = matching.slice(0, limit), last = rows.at(-1);
    const payload = last ? Buffer.from(JSON.stringify({ scope: access.scope, direction, edge: last.sequence })).toString('base64url') : undefined;
    const next = payload ? payload + '.' + createHmac('sha256', this.#cursorKey).update(payload).digest('base64url') : cursor;
    return { version: 1, envelopes: rows.map(r => r.envelope), ...((direction === 'newer' || matching.length > limit) && next ? { cursor: next } : {}) };
  }
  async ended(sessionId) { await this.#mutate(state => { const session = state.sessions.find(s => s.sessionId === sessionId); if (session) session.endedAt = Date.now(); }); }
  async revoke(participantId) { await this.#mutate(state => { if (!state.revoked.includes(account(participantId))) state.revoked.push(account(participantId)); }); }
  async revokeDevice(participantId, deviceId) { await this.#mutate(state => { state.devices = state.devices.filter(d => d.participantId !== participantId || d.deviceId !== deviceId); }); }
  async deleteConversation() { await this.#mutate(state => { state.records = []; state.deleted = true; }); }
  snapshot() { return structuredClone(this.#state); }
}
