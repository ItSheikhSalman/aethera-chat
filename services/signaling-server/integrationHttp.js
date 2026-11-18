'use strict';

const { API_PREFIX, IntegrationError, controlPath } = require('./integration.js');
const { TextDecoder } = require('node:util');
const MAX_BODY = 16384;
const loopback = ip => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(ip);

function reply(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Pragma': 'no-cache', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff', ...(status === 429 ? { 'Retry-After': '60' } : {}), ...([408, 413].includes(status) ? { Connection: 'close' } : {}) });
  res.end(JSON.stringify({ success: status < 400, ...(status < 400 ? { data: body } : { error: body }) }));
  return true;
}

async function readBody(req, timeoutMs) {
  if (Number(req.headers['content-length']) > MAX_BODY) throw new IntegrationError(413, 'Request body too large.');
  if ((req.headers['content-type'] || '').split(';')[0].trim().toLowerCase() !== 'application/json') throw new IntegrationError(415, 'Send application/json.');
  let size = 0;
  const chunks = [];
  await new Promise((resolve, reject) => {
    const finish = error => {
      clearTimeout(timer);
      req.off('data', onData); req.off('end', onEnd); req.off('error', onError); req.off('aborted', onAborted);
      if (error) { req.resume(); reject(error); } else resolve();
    };
    const onData = chunk => {
      size += chunk.length;
      if (size > MAX_BODY) { finish(new IntegrationError(413, 'Request body too large.')); return; }
      chunks.push(chunk);
    };
    const onEnd = () => finish();
    const onError = () => finish(new IntegrationError(400, 'Invalid request body.'));
    const onAborted = () => finish(new IntegrationError(400, 'Invalid request body.'));
    const timer = setTimeout(() => finish(new IntegrationError(408, 'Request body timed out.')), timeoutMs);
    req.on('data', onData); req.once('end', onEnd); req.once('error', onError); req.once('aborted', onAborted);
  });
  try { return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks))); } catch { throw new IntegrationError(400, 'Invalid JSON.'); }
}

function createIntegrationHttp(authority, { trustProxy = false, production = false, now = Date.now, rateLimits = {}, bodyTimeoutMs = 10000 } = {}) {
  if (!Number.isSafeInteger(bodyTimeoutMs) || bodyTimeoutMs < 1 || bodyTimeoutMs > 10000) throw new Error('Invalid integration body deadline.');
  const buckets = new Map();
  const limits = { global: 1200, ip: 120, app: 240, ...rateLimits };
  function rate(key, max) {
    const time = now();
    if (buckets.size >= 5000) for (const [id, bucket] of buckets) if (time >= bucket.until) buckets.delete(id);
    let bucket = buckets.get(key);
    if (!bucket && buckets.size >= 5000) return false;
    if (!bucket || time >= bucket.until) { bucket = { count: 0, until: time + 60000 }; buckets.set(key, bucket); }
    return ++bucket.count <= max;
  }
  return async function handle(req, res) {
    const pathname = req.url.split('?')[0];
    if (pathname !== API_PREFIX && !pathname.startsWith(API_PREFIX + '/')) return false;
    try {
      if (!authority) throw new IntegrationError(404, 'Integration is disabled.');
      const ip = (trustProxy ? req.headers['x-forwarded-for']?.split(',')[0]?.trim() : '') || req.socket.remoteAddress || 'unknown';
      if (!rate('global', limits.global) || !rate(`ip:${ip}`, limits.ip)) throw new IntegrationError(429, 'Integration rate limit exceeded.');
      const secure = req.socket.encrypted || (trustProxy && req.headers['x-forwarded-proto'] === 'https') || (!production && loopback(req.socket.remoteAddress));
      if (!secure) throw new IntegrationError(426, 'HTTPS is required for integration credentials.');
      // Node fetch also sends Sec-Fetch-Mode; browser site/destination metadata
      // and Origin identify browser requests, without replacing bearer auth.
      if (req.headers.origin !== undefined || ['sec-fetch-site', 'sec-fetch-dest', 'sec-fetch-user'].some(key => req.headers[key] !== undefined)) throw new IntegrationError(403, 'Use this control API from your application backend.');
      if (req.url.includes('?')) throw new IntegrationError(400, 'Query parameters are not supported.');
      const uniqueHeaders = new Set(['authorization', 'x-muvlk-application', 'idempotency-key', 'content-type']);
      const seen = new Set();
      for (let i = 0; i < req.rawHeaders.length; i += 2) {
        const key = req.rawHeaders[i].toLowerCase();
        if (uniqueHeaders.has(key) && seen.has(key)) throw new IntegrationError(400, 'Duplicate control API headers.');
        seen.add(key);
      }
      const app = authority.authenticate(req.headers['x-muvlk-application'], req.headers.authorization);
      if (!rate(`app:${app.appId}`, Math.min(app.rateLimitPerMinute, limits.app))) throw new IntegrationError(429, 'Integration rate limit exceeded.');
      if (!rate(`owner:${app.rateLimitGroup}`, Math.min(app.rateLimitPerMinute, limits.app))) throw new IntegrationError(429, 'Integration account rate limit exceeded.');
      const route = controlPath(pathname);
      if (!route) throw new IntegrationError(404, 'Endpoint not found.');
      if (req.method !== 'POST' && (req.headers['transfer-encoding'] || Number(req.headers['content-length']) > 0)) throw new IntegrationError(400, 'This operation does not accept a request body.');
      if (req.headers['idempotency-key'] !== undefined && !(req.method === 'POST' && route.kind === 'sessions')) throw new IntegrationError(400, 'Idempotency-Key is supported only for session creation.');
      if (req.method === 'POST' && route.kind === 'sessions') return reply(res, 201, authority.createSession(app, await readBody(req, bodyTimeoutMs), req.headers['idempotency-key']));
      if (req.method === 'POST' && route.kind === 'enroll') return reply(res, 201, authority.enroll(app, route.sessionId, await readBody(req, bodyTimeoutMs)));
      if (req.method === 'DELETE' && route.kind === 'application') { authority.permit(app, 'application:revoke'); authority.revokeApplication(app); return reply(res, 200, { revoked: true }); }
      if (route.kind === 'session' && req.method === 'GET') { authority.permit(app, 'sessions:read'); return reply(res, 200, authority.describe(authority.session(app, route.sessionId))); }
      if (route.kind === 'session' && req.method === 'DELETE') { authority.permit(app, 'sessions:end'); const session = authority.session(app, route.sessionId); authority.revokeSession(session); return reply(res, 200, { sessionId: session.sessionId, state: session.state }); }
      if (route.kind === 'revoke' && req.method === 'DELETE') {
        authority.permit(app, 'participants:revoke');
        authority.revokeDevices(authority.session(app, route.sessionId), route.participantId, route.deviceId);
        return reply(res, 200, { revoked: true });
      }
      throw new IntegrationError(405, 'Method not allowed.');
    } catch (error) {
      const status = error instanceof IntegrationError ? error.status : 500;
      const codes = { 400: 'invalid_request', 401: 'invalid_credentials', 403: 'forbidden', 404: 'not_found', 405: 'method_not_allowed', 408: 'request_timeout', 409: 'conflict', 413: 'request_too_large', 415: 'unsupported_media_type', 426: 'secure_transport_required', 429: 'rate_limited', 500: 'internal_error' };
      if (!res.destroyed) reply(res, status, { code: codes[status] || 'internal_error', message: error instanceof IntegrationError ? error.message : 'Integration request failed.' });
    }
    return true;
  };
}

module.exports = { createIntegrationHttp, MAX_BODY, loopback };
