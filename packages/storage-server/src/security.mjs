import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { createRequire } from 'node:module';
import { validateHistory, deviceTuple } from '../../sdk/dist/history-validation.js';

// This private checkout package reuses the SDK's pinned crypto dependency and
// generated validator; it adds no database or crypto dependency to standard Muvlk.
const sodium = createRequire(new URL('../../sdk/package.json', import.meta.url))('libsodium-wrappers');
await sodium.ready;

export class StorageError extends Error {
  constructor(code, status = 400) { super(code); this.name = 'StorageError'; this.code = code; this.status = status; }
}
export const assert = (value, code = 'storage_request', status = 400) => { if (!value) throw new StorageError(code, status); };
export const identifier = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(value);
export const exact = (value, fields) => value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === fields.length && Object.keys(value).every(key => fields.includes(key));
export function canonical(value) {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (value && typeof value === 'object') return '{' + Object.keys(value).sort().map(key => JSON.stringify(key) + ':' + canonical(value[key])).join(',') + '}';
  return JSON.stringify(value);
}
export const digest = value => createHash('sha256').update(canonical(value)).digest('hex');
export const scopeTuple = scope => [scope.appId, scope.accountId, scope.conversationId, scope.deviceId];
export function checkSignal(signal) { assert(!signal?.aborted, 'storage_cancelled', 408); }
export function checkedScope(scope) {
  assert(exact(scope, ['version', 'appId', 'accountId', 'conversationId', 'deviceId']) && scope.version === 1 && scopeTuple(scope).every(identifier), 'storage_scope', 403);
  return scope;
}
export function checkedAccess(access, requested, action) {
  checkedScope(requested);
  assert(access && access.expiresAt > Date.now() && Number.isSafeInteger(access.expiresAt), 'storage_authorization', 403);
  assert(scopeTuple(access).every(identifier) && canonical(scopeTuple(access)) === canonical(scopeTuple(requested)), 'storage_scope', 403);
  assert(identifier(access.participantId) && access.device && access.device.participantId === access.participantId && access.device.deviceId === access.deviceId, 'storage_device', 403);
  assert(Array.isArray(access.permissions) && access.permissions.includes(action), 'storage_permission', 403);
  assert(Number.isSafeInteger(access.retentionSeconds) && access.retentionSeconds > 0 && access.retentionSeconds <= 31536000, 'storage_retention');
  assert(Array.isArray(access.sessions) && access.sessions.length <= 128 && access.accounts && typeof access.accounts === 'object' && !Array.isArray(access.accounts), 'storage_registry');
  assert(Object.hasOwn(access.accounts, access.participantId) && access.accounts[access.participantId] === access.accountId, 'storage_account', 403);
  return structuredClone(access);
}
export function checkedQuery(query = {}) {
  assert(query && typeof query === 'object' && !Array.isArray(query) && Object.keys(query).every(k => ['limit', 'direction', 'cursor'].includes(k)));
  const limit = query.limit ?? 50, direction = query.direction ?? 'older';
  assert(Number.isSafeInteger(limit) && limit > 0 && limit <= 50 && ['older', 'newer'].includes(direction), 'storage_query');
  assert(query.cursor === undefined || (typeof query.cursor === 'string' && query.cursor.length > 0 && query.cursor.length <= 2048), 'storage_cursor_invalid');
  return { limit, direction, cursor: query.cursor };
}
export function prepareRecords(envelopes, access) {
  assert(Array.isArray(envelopes) && envelopes.length > 0 && envelopes.length <= 2);
  const ids = new Set(), records = [];
  for (const envelope of envelopes) {
    try { validateHistory(envelope); } catch { throw new StorageError('storage_envelope'); }
    const session = access.sessions.find(s => s.sessionId === envelope.sessionId);
    assert(session && Array.isArray(session.devices), 'storage_session', 403);
    const same = (a, b) => canonical(deviceTuple(a)) === canonical(deviceTuple(b));
    const sameIdentity = (a, b) => canonical(deviceTuple(a).filter((_, i) => i !== 2)) === canonical(deviceTuple(b).filter((_, i) => i !== 2));
    assert(envelope.appId === access.appId && envelope.conversationId === access.conversationId && sameIdentity(envelope.sender, access.device), 'storage_envelope_scope', 403);
    assert([envelope.sender, envelope.recipient, envelope.target].every(d => session.devices.some(approved => same(approved, d))), 'storage_device', 403);
    assert(envelope.target.peerId !== envelope.sender.peerId && (envelope.copy === 'sender' ? same(envelope.sender, envelope.recipient) : same(envelope.target, envelope.recipient)), 'storage_envelope_scope', 403);
    assert(Number.isSafeInteger(session.createdAt) && Number.isSafeInteger(session.expiresAt) && (session.endedAt === undefined || Number.isSafeInteger(session.endedAt)) && envelope.createdAt >= session.createdAt - 5000 && envelope.createdAt <= Math.min(Date.now() + 5000, session.expiresAt, session.endedAt ?? Infinity) && envelope.liveExpiresAt <= session.expiresAt && Math.min(envelope.retainUntil, envelope.createdAt + access.retentionSeconds * 1000) > Date.now(), 'storage_envelope_expired', 403);
    const accountId = Object.hasOwn(access.accounts, envelope.recipient.participantId) ? access.accounts[envelope.recipient.participantId] : undefined;
    assert(identifier(accountId), 'storage_recipient', 403);
    const key = digest([access.appId, access.conversationId, envelope.recipient.peerId, envelope.id]);
    assert(!ids.has(key), 'storage_duplicate_batch'); ids.add(key);
    records.push({ key, appId: access.appId, conversationId: access.conversationId, accountId, deviceId: envelope.recipient.deviceId,
      retainUntil: Math.min(envelope.retainUntil, envelope.createdAt + access.retentionSeconds * 1000), envelope: structuredClone(envelope), hash: digest(envelope), bytes: Buffer.byteLength(canonical(envelope)) });
  }
  assert(records.every(r => r.envelope.id === records[0].envelope.id && r.envelope.sessionId === records[0].envelope.sessionId), 'storage_batch');
  if (records.length === 2) {
    const [a, b] = records.map(r => r.envelope);
    assert(a.copy !== b.copy && ['createdAt', 'liveExpiresAt', 'retainUntil'].every(k => a[k] === b[k]) && canonical(deviceTuple(a.sender)) === canonical(deviceTuple(b.sender)) && canonical(deviceTuple(a.target)) === canonical(deviceTuple(b.target)), 'storage_batch');
  }
  return records;
}

export class CursorCodec {
  constructor({ currentKeyId, keys }) {
    assert(identifier(currentKeyId) && keys && Object.keys(keys).length > 0 && Object.keys(keys).length <= 3, 'storage_cursor_configuration');
    this.currentKeyId = currentKeyId; this.keys = new Map();
    for (const [id, encoded] of Object.entries(keys)) {
      const key = Buffer.from(encoded, 'base64url'); assert(identifier(id) && key.length === 32 && key.toString('base64url') === encoded, 'storage_cursor_configuration');
      this.keys.set(id, key);
    }
    assert(this.keys.has(currentKeyId), 'storage_cursor_configuration');
  }
  encode(scope, direction, edge) {
    const payload = Buffer.from(JSON.stringify({ v: 1, scope: scopeTuple(scope), direction, edge })).toString('base64url');
    const tag = createHmac('sha256', this.keys.get(this.currentKeyId)).update(this.currentKeyId + '.' + payload).digest('base64url');
    return this.currentKeyId + '.' + payload + '.' + tag;
  }
  decode(cursor, scope, direction) {
    if (!cursor) return direction === 'older' ? Number.MAX_SAFE_INTEGER : 0;
    assert(typeof cursor === 'string' && cursor.length <= 2048, 'storage_cursor_invalid');
    assert(/^[A-Za-z0-9_-]{1,64}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/.test(cursor), 'storage_cursor_invalid');
    const parts = cursor.split('.'); assert(parts.length === 3, 'storage_cursor_invalid');
    const [id, payload, tag] = parts, key = this.keys.get(id);
    assert(key, 'storage_cursor_expired', 409);
    const expected = createHmac('sha256', key).update(id + '.' + payload).digest('base64url');
    assert(tag.length === expected.length && timingSafeEqual(Buffer.from(tag), Buffer.from(expected)), 'storage_cursor_invalid');
    let decoded; try { decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')); } catch { throw new StorageError('storage_cursor_invalid'); }
    assert(exact(decoded, ['v', 'scope', 'direction', 'edge']) && decoded.v === 1 && canonical(decoded.scope) === canonical(scopeTuple(scope)) && decoded.direction === direction, 'storage_cursor_scope', 403);
    assert(Number.isSafeInteger(decoded.edge) && decoded.edge >= 0, 'storage_cursor_invalid'); return decoded.edge;
  }
  page(scope, query, rows) {
    const more = rows.length > query.limit, values = rows.slice(0, query.limit), last = values.at(-1);
    for (const row of values) {
      assert(Number.isSafeInteger(Number(row.sequence)) && Number(row.sequence) > 0, 'storage_sequence');
      try { validateHistory(row.envelope); } catch { throw new StorageError('storage_record_corrupt', 503); }
      assert(row.hash === digest(row.envelope), 'storage_record_corrupt', 503);
      assert(row.envelope.appId === scope.appId && row.envelope.conversationId === scope.conversationId && row.envelope.recipient.deviceId === scope.deviceId, 'storage_record_scope', 503);
    }
    const edge = last ? Number(last.sequence) : this.decode(query.cursor, scope, query.direction);
    const cursor = this.encode(scope, query.direction, edge);
    return { version: 1, envelopes: values.map(r => r.envelope), ...((more || query.direction === 'newer') ? { cursor } : {}) };
  }
}
