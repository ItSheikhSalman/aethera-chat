import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import sodium from 'libsodium-wrappers';
import { validateHistory, deviceTuple } from '../dist/history-validation.js';

await sodium.ready;
export class HistoryBackendError extends Error {
  constructor(code, status = 400) { super(code); this.name = 'HistoryBackendError'; this.code = code; this.status = status; }
}
export const requireValue = (condition, code, status = 400) => { if (!condition) throw new HistoryBackendError(code, status); };
const identifier = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(value);
export const exact = (value, fields) => value !== null && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === fields.length && Object.keys(value).every(k => fields.includes(k));
export const canonical = value => JSON.stringify(value, (_, v) => v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b, 'en'))) : v);
export const digest = value => createHash('sha256').update(typeof value === 'string' ? value : canonical(value)).digest('hex');
export function validateScope(scope) {
  requireValue(exact(scope, ['version', 'appId', 'accountId', 'conversationId', 'deviceId']) && scope.version === 1 && ['appId', 'accountId', 'conversationId', 'deviceId'].every(k => identifier(scope[k])), 'history_scope', 403);
  return structuredClone(scope);
}
export function checkSignal(signal) { requireValue(!signal?.aborted, 'storage_cancelled', 499); }
export function configuration(options) {
  requireValue(typeof options.authorize === 'function', 'history_authorizer_required');
  const maxRecords = options.maxRecords ?? 10000, maxBytes = options.maxBytes ?? 67108864, timeoutMs = options.timeoutMs ?? 5000;
  requireValue(Number.isSafeInteger(maxRecords) && maxRecords >= 2 && maxRecords <= 100000 && Number.isSafeInteger(maxBytes) && maxBytes >= 131072 && maxBytes <= 1073741824 && Number.isSafeInteger(timeoutMs) && timeoutMs >= 100 && timeoutMs <= 30000, 'history_configuration');
  return { authorize: options.authorize, maxRecords, maxBytes, timeoutMs, cursors: new SignedCursors(options.cursorKeys, options.activeCursorKey) };
}
export class SignedCursors {
  #keys; #active;
  constructor(keys, active) {
    requireValue(keys && typeof keys === 'object' && !Array.isArray(keys) && Object.keys(keys).length >= 1 && Object.keys(keys).length <= 3 && identifier(active) && Object.hasOwn(keys, active), 'history_cursor_configuration');
    this.#keys = new Map(Object.entries(keys).map(([id, key]) => {
      requireValue(identifier(id) && key instanceof Uint8Array && key.byteLength >= 32 && key.byteLength <= 64, 'history_cursor_configuration');
      return [id, Buffer.from(key)];
    }));
    this.#active = active;
  }
  encode(scope, direction, edge) {
    const payload = Buffer.from(canonical({ version: 1, key: this.#active, scope, direction, edge })).toString('base64url');
    return payload + '.' + createHmac('sha256', this.#keys.get(this.#active)).update(payload).digest('base64url');
  }
  decode(cursor, scope, direction) {
    requireValue(typeof cursor === 'string' && cursor.length <= 2048 && /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/.test(cursor), 'history_cursor_invalid');
    const [payload, tag] = cursor.split('.');
    let value;
    try { value = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')); } catch { throw new HistoryBackendError('history_cursor_invalid'); }
    requireValue(exact(value, ['version', 'key', 'scope', 'direction', 'edge']) && value.version === 1 && this.#keys.has(value.key), 'history_cursor_invalid');
    const expected = createHmac('sha256', this.#keys.get(value.key)).update(payload).digest();
    const actual = Buffer.from(tag, 'base64url');
    requireValue(actual.length === expected.length && actual.toString('base64url') === tag && timingSafeEqual(actual, expected), 'history_cursor_invalid');
    requireValue(canonical(value.scope) === canonical(scope) && value.direction === direction, 'history_cursor_scope', 403);
    requireValue(Number.isSafeInteger(value.edge) && value.edge >= 0, 'history_cursor_invalid');
    return value.edge;
  }
}
export function queryOptions(query, scope, cursors) {
  requireValue(query && typeof query === 'object' && !Array.isArray(query) && Object.keys(query).every(k => ['limit', 'cursor', 'direction'].includes(k)), 'history_query');
  const { limit = 50, direction = 'older', cursor } = query;
  requireValue(Number.isSafeInteger(limit) && limit >= 1 && limit <= 50 && ['older', 'newer'].includes(direction), 'history_query');
  const edge = cursor === undefined ? (direction === 'older' ? Number.MAX_SAFE_INTEGER : 0) : cursors.decode(cursor, scope, direction);
  return { limit, direction, edge, cursor };
}
export async function authorization(config, context, operation, requestedScope, transaction, signal) {
  checkSignal(signal);
  const scope = validateScope(requestedScope);
  // This result MUST come from server authentication/current policy, never a browser grant.
  const access = await config.authorize({ context, operation, scope: structuredClone(scope), transaction, signal });
  checkSignal(signal);
  requireValue(access && canonical(access.scope) === canonical(scope) && Number.isSafeInteger(access.expiresAt) && access.expiresAt > Date.now() && access.expiresAt <= Date.now() + 300000 && Array.isArray(access.permissions) && access.permissions.includes(operation), 'history_authorization', 403);
  requireValue(Array.isArray(access.sessions) && access.sessions.length <= 128 && Array.isArray(access.approvedDevices) && access.approvedDevices.length <= 256 && access.accounts && typeof access.accounts === 'object' && !Array.isArray(access.accounts), 'history_authorization', 403);
  requireValue(access.device && access.device.deviceId === scope.deviceId && identifier(access.device.participantId) && Object.hasOwn(access.accounts, access.device.participantId) && access.accounts[access.device.participantId] === scope.accountId && access.approvedDevices.some(d => sameIdentity(d, access.device)), 'history_authorization', 403);
  requireValue(Number.isSafeInteger(access.retentionSeconds) && access.retentionSeconds >= 1 && access.retentionSeconds <= 31536000, 'history_authorization', 403);
  return structuredClone(access);
}
const sameDevice = (left, right) => canonical(deviceTuple(left)) === canonical(deviceTuple(right));
const sameIdentity = (left, right) => ['participantId', 'deviceId', 'origin', 'authenticationPublicKey', 'encryptionPublicKey'].every(k => left[k] === right[k]);
export function recordsForSave(scope, envelopes, access) {
  requireValue(Array.isArray(envelopes) && envelopes.length >= 1 && envelopes.length <= 2, 'history_request');
  const now = Date.now(), records = [], identities = new Set();
  for (const input of envelopes) {
    let envelope;
    try { envelope = structuredClone(input); validateHistory(envelope); } catch { throw new HistoryBackendError('history_envelope'); }
    const e = envelope, session = access.sessions.find(s => s.sessionId === e.sessionId);
    requireValue(session && Array.isArray(session.devices) && session.devices.length <= 64 && Number.isSafeInteger(session.createdAt) && Number.isSafeInteger(session.expiresAt) && (session.endedAt === undefined || Number.isSafeInteger(session.endedAt)), 'history_session', 403);
    requireValue(e.appId === scope.appId && e.conversationId === scope.conversationId && sameIdentity(e.sender, access.device) && [e.sender, e.recipient, e.target].every(d => session.devices.some(a => sameDevice(d, a)) && access.approvedDevices.some(a => sameIdentity(d, a))) && e.target.peerId !== e.sender.peerId && (e.copy === 'sender' ? e.recipient.peerId === e.sender.peerId : e.recipient.peerId === e.target.peerId), 'history_envelope_scope', 403);
    requireValue(e.createdAt >= session.createdAt - 5000 && e.createdAt <= now + 5000 && e.createdAt <= Math.min(session.expiresAt, session.endedAt ?? Infinity) && e.liveExpiresAt <= session.expiresAt && e.retainUntil > now, 'history_expired', 403);
    requireValue(Object.hasOwn(access.accounts, e.recipient.participantId) && identifier(access.accounts[e.recipient.participantId]), 'history_recipient', 403);
    const accountId = access.accounts[e.recipient.participantId];
    const key = digest([e.appId, e.conversationId, accountId, e.recipient.deviceId, e.recipient.peerId, e.id]);
    requireValue(!identities.has(key), 'history_duplicate_batch'); identities.add(key);
    const bytes = Buffer.byteLength(canonical(e)), expiresAt = Math.min(e.retainUntil, e.createdAt + access.retentionSeconds * 1000);
    requireValue(expiresAt > now, 'history_expired', 403);
    records.push({ key, accountId, deviceId: e.recipient.deviceId, envelope: e, digest: digest(e), bytes, expiresAt });
  }
  if (records.length === 2) {
    const [a, b] = records.map(r => r.envelope);
    requireValue(a.copy !== b.copy && ['appId', 'conversationId', 'sessionId', 'id', 'createdAt', 'liveExpiresAt', 'retainUntil'].every(k => a[k] === b[k]) && sameDevice(a.sender, b.sender) && sameDevice(a.target, b.target), 'history_batch_context');
  }
  return records;
}
export function pageResult(rows, query, scope, cursors) {
  const selected = rows.slice(0, query.limit), last = selected.at(-1);
  for (const row of selected) {
    try { validateHistory(row.envelope); } catch { throw new HistoryBackendError('history_corrupt', 500); }
    requireValue(digest(row.envelope) === row.digest && Number.isSafeInteger(Number(row.sequence)), 'history_corrupt', 500);
  }
  const cursor = last ? cursors.encode(scope, query.direction, Number(last.sequence)) : query.cursor;
  return { version: 1, envelopes: selected.map(r => r.envelope), ...((query.direction === 'newer' || rows.length > query.limit) && cursor ? { cursor } : {}) };
}
export function backendFailure(error) {
  return error instanceof HistoryBackendError ? error : new HistoryBackendError('storage_database_unavailable', 503);
}
export const conversationKey = scope => digest([scope.appId, scope.conversationId]);
export const streamKey = (scope, accountId = scope.accountId, deviceId = scope.deviceId) => digest([scope.appId, scope.conversationId, accountId, deviceId]);
