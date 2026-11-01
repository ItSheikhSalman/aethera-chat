import integrationModule from '../../../services/signaling-server/integration.js';

const { API_PREFIX, controlPath } = integrationModule;
const MAX_BODY = 16384;
const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff' };
const error = (status, code, message) => new Response(JSON.stringify({ success: false, error: { code, message } }), { status, headers });

async function boundedBytes(stream, maximum, signal) {
  if (!stream) return new Uint8Array();
  signal?.throwIfAborted();
  const reader = stream.getReader(), chunks = [];
  const abort = () => { reader.cancel().catch(() => {}); };
  signal?.addEventListener('abort', abort, { once: true });
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      signal?.throwIfAborted();
      if (done) break;
      size += value.byteLength;
      if (size > maximum) { await reader.cancel(); throw new RangeError('Request too large.'); }
      chunks.push(value);
    }
  } finally { signal?.removeEventListener('abort', abort); reader.releaseLock(); }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return bytes;
}

// This forwarding route has no registry or session state. The signaling
// process authenticates every original application credential and operation.
export async function forwardIntegration(request) {
  if (process.env.MUVLK_INTEGRATION_ENABLED !== '1') return error(404, 'not_found', 'Integration is disabled.');
  const url = new URL(request.url);
  if (!controlPath(url.pathname) || !url.pathname.startsWith(API_PREFIX + '/')) return error(404, 'not_found', 'Endpoint not found.');
  if (url.search) return error(400, 'invalid_request', 'Query parameters are not supported.');
  if (request.headers.has('origin') || ['sec-fetch-site', 'sec-fetch-dest', 'sec-fetch-user'].some(key => request.headers.has(key))) return error(403, 'forbidden', 'Use this control API from your application backend.');
  const protocol = process.env.TRUST_PROXY === '1' ? request.headers.get('x-forwarded-proto') || url.protocol.slice(0, -1) : url.protocol.slice(0, -1);
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (protocol !== 'https' && !(process.env.NODE_ENV !== 'production' && local)) return error(426, 'secure_transport_required', 'HTTPS is required for integration credentials.');
  if (!['GET', 'POST', 'DELETE'].includes(request.method)) return error(405, 'method_not_allowed', 'Method not allowed.');
  let target;
  try {
    target = new URL(process.env.MUVLK_INTEGRATION_CONTROL_ORIGIN);
    const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(target.hostname);
    if (target.origin !== process.env.MUVLK_INTEGRATION_CONTROL_ORIGIN || !(target.protocol === 'https:' || (loopback && process.env.NODE_ENV !== 'production' && target.protocol === 'http:'))) throw new Error();
  } catch { return error(503, 'unavailable', 'Integration authority is not configured.'); }
  if (Number(request.headers.get('content-length')) > MAX_BODY) return error(413, 'request_too_large', 'Request body too large.');
  let body;
  const bodyDeadline = AbortSignal.any([request.signal, AbortSignal.timeout(10000)]);
  try {
    body = await boundedBytes(request.body, MAX_BODY, bodyDeadline);
  } catch (cause) {
    if (cause instanceof RangeError) return error(413, 'request_too_large', 'Request body too large.');
    if (bodyDeadline.aborted) return error(408, 'request_timeout', 'Request body timed out.');
    return error(400, 'invalid_request', 'Invalid request body.');
  }
  if (body.length && request.method !== 'POST') return error(400, 'invalid_request', 'This operation does not accept a request body.');
  try {
    const forwarded = new Headers();
    for (const key of ['authorization', 'x-muvlk-application', 'content-type', 'idempotency-key']) if (request.headers.has(key)) forwarded.set(key, request.headers.get(key));
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(10000)]);
    const response = await fetch(target.origin + url.pathname, { method: request.method, headers: forwarded,
      body: request.method === 'POST' ? body : undefined, cache: 'no-store', redirect: 'error', signal });
    const bytes = await boundedBytes(response.body, 65536, signal);
    const parsed = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    if (parsed?.success !== response.ok) throw new Error();
    return new Response(bytes, { status: response.status, headers: { ...headers, ...(response.headers.has('retry-after') ? { 'Retry-After': response.headers.get('retry-after') } : {}) } });
  } catch {
    return error(502, 'unavailable', 'Integration authority is unavailable.');
  }
}
