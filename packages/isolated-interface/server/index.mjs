import { createHash, createPublicKey, randomBytes, timingSafeEqual, verify } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const opaque = () => randomBytes(32).toString('base64url');
const digest = value => createHash('sha256').update(value).digest();
const token = value => typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value);
const id = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(value);
const exact = (v, keys) => v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length === keys.length && Object.keys(v).every(k => keys.includes(k));
class IsolationFault extends Error {
  constructor(status, code) { super(code); this.status = status; this.code = code; }
}
const deny = (status = 403, code = 'isolation_denied') => { throw new IsolationFault(status, code); };
const assert = (value, code = 'isolation_invalid') => { if (!value) deny(400, code); };
function deadline(operation, signal) {
  return new Promise((resolve, reject) => {
    const abort = () => reject(new IsolationFault(503, 'isolation_timeout'));
    signal.addEventListener('abort', abort, { once: true });
    Promise.resolve(operation).then(value => { signal.removeEventListener('abort', abort); resolve(value); }, error => { signal.removeEventListener('abort', abort); reject(error); });
    if (signal.aborted) abort();
  });
}
function origin(value, development) {
  const url = new URL(value);
  assert(url.origin === value && (url.protocol === 'https:' || (development && url.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))), 'isolation_origin'); return value;
}
function enrollment(value, binding, publicOrigin) {
  assert(exact(value, ['participantId', 'deviceId', 'origin', 'authenticationPublicKey', 'encryptionPublicKey']));
  assert(value.participantId === binding.participantId && value.deviceId === binding.deviceId && value.origin === publicOrigin &&
    [value.authenticationPublicKey, value.encryptionPublicKey].every(k => token(k) && Buffer.from(k, 'base64url').length === 32 && Buffer.from(k, 'base64url').toString('base64url') === k));
  return Object.freeze({ ...value });
}

/** Server-only factory. No public registration/launch issuance endpoint exists. */
export function createIsolatedService(options) {
  const development = options.allowLoopback === true;
  const publicOrigin = origin(options.publicOrigin, development);
  assert(Array.isArray(options.parentOrigins) && options.parentOrigins.length > 0 && options.parentOrigins.length <= 32);
  const parents = new Set(options.parentOrigins.map(value => origin(value, development)));
  assert(!parents.has(publicOrigin), 'isolation_same_origin');
  assert([...parents].every(value => new URL(value).hostname !== new URL(publicOrigin).hostname), 'isolation_cookie_host');
  for (const callback of ['authorizeLaunch', 'authenticateFrame', 'authorizeAccess', 'authorizeDevice', 'fetchSession']) assert(typeof options[callback] === 'function', 'isolation_configuration');
  const signalUrl = new URL(options.signalingUrl);
  assert(!signalUrl.search && !signalUrl.hash && !signalUrl.username && !signalUrl.password && signalUrl.pathname === '/v1' &&
    (signalUrl.protocol === 'wss:' || (development && signalUrl.protocol === 'ws:' && ['127.0.0.1', 'localhost', '[::1]'].includes(signalUrl.hostname))), 'isolation_signaling');
  const iceServers = structuredClone(options.iceServers || []);
  assert(Array.isArray(iceServers) && iceServers.length <= 8);
  const iceTransportPolicy = options.iceTransportPolicy ?? 'all';
  assert(['all', 'relay'].includes(iceTransportPolicy));
  if (iceTransportPolicy === 'relay') assert(iceServers.some(s => s.username && s.credential && [s.urls].flat().some(u => /^turns?:/.test(u))), 'isolation_relay_required');
  const launches = new Map(), rate = new Map(); let closed = false, pendingLaunches = 0, inFlight = 0;
  const assetPaths = ['public/frame.html', 'public/frame.css', 'dist/frame.js', 'dist/sdk.js'];
  const resources = Promise.all(assetPaths.map(async file => [file, await fs.readFile(path.join(root, file))])).then(entries => new Map(entries));
  resources.catch(() => {});
  function prune() {
    const now = Date.now();
    for (const [key, entry] of launches) if ((entry.used ? entry.viewUntil : entry.launchUntil) <= now) launches.delete(key);
    for (const [key, entry] of rate) if (entry.until <= now) rate.delete(key);
  }
  const timer = setInterval(prune, 1000); timer.unref();
  const checked = async (entry, operation, principal, signal) => {
    if (closed || entry.viewUntil <= Date.now() || !launches.has(entry.binding)) deny();
    if (!principal || principal.accountId !== entry.claims.accountId) deny();
    const permitted = await deadline(options.authorizeAccess(entry.claims, operation, principal, signal), signal);
    if (permitted !== true || signal.aborted || entry.viewUntil <= Date.now() || !launches.has(entry.binding)) deny();
  };
  async function issueLaunch(principal, request) {
    if (pendingLaunches >= 32) deny(429, 'isolation_capacity'); pendingLaunches++;
    try {
    prune(); assert(!closed && launches.size < 256, 'isolation_capacity');
    const signal = AbortSignal.timeout(10000);
    const claims = structuredClone(await deadline(options.authorizeLaunch(principal, request, signal), signal));
    assert(!signal.aborted && exact(claims, ['appId', 'accountId', 'participantId', 'deviceId', 'conversationId', 'sessionId', 'sessionExpiresAt', 'parentOrigin', 'mode', 'label']));
    assert(['appId', 'accountId', 'participantId', 'deviceId', 'conversationId'].every(k => id(claims[k])) && token(claims.sessionId) && parents.has(claims.parentOrigin));
    assert(Number.isSafeInteger(claims.sessionExpiresAt) && claims.sessionExpiresAt > Date.now() && typeof claims.label === 'string' && claims.label.length <= 80);
    assert(['ephemeral', 'local'].includes(claims.mode) && (claims.mode !== 'local' || typeof options.historyAuthorization === 'function'), 'isolation_storage_mode');
    assert(!closed && launches.size < 256, 'isolation_capacity');
    const binding = opaque(), capability = opaque(), now = Date.now(), launchUntil = Math.min(now + 30000, claims.sessionExpiresAt);
    launches.set(binding, { binding, claims: Object.freeze(claims), tokenHash: digest(capability), launchUntil,
      viewUntil: Math.min(now + 300000, claims.sessionExpiresAt), used: false, sequence: 0, requests: 0, windowUntil: now + 10000 });
    return { version: 1, frameUrl: publicOrigin + '/frame/' + binding, parentOrigin: claims.parentOrigin,
      binding, sessionId: claims.sessionId, token: capability, expiresAt: launchUntil };
    } finally { pendingLaunches--; }
  }
  function headers(parent) {
    return {
      'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy': `default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; connect-src 'self' ${signalUrl.origin}; img-src 'none'; media-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; worker-src 'none'; frame-src 'none'; frame-ancestors ${parent || "'none'"}; require-trusted-types-for 'script'; trusted-types 'none'; sandbox allow-scripts allow-same-origin`,
      'Permissions-Policy': 'camera=(), microphone=(), display-capture=(), geolocation=(), clipboard-read=(), clipboard-write=(), payment=(), usb=()',
      'Origin-Agent-Cluster': '?1', 'Cross-Origin-Resource-Policy': 'same-origin',
      ...(publicOrigin.startsWith('https:') ? { 'Strict-Transport-Security': 'max-age=31536000' } : {}),
    };
  }
  async function handle(req, res) {
    let activeEntry;
    const reply = (status, value, parent) => {
      if (res.writableEnded || res.destroyed) return;
      if (res.headersSent) { res.destroy(); return; }
      res.writeHead(status, { ...headers(parent), 'Content-Type': 'application/json' }); res.end(JSON.stringify(value));
    };
    if (inFlight >= 64) { reply(429, { error: 'isolation_capacity' }); return; } inFlight++;
    try {
      prune(); if (closed) deny(503);
      if (req.headers.host !== new URL(publicOrigin).host || (!development && !req.socket.encrypted && !(options.trustProxy === true && req.headers['x-forwarded-proto'] === 'https'))) deny();
      const address = req.socket.remoteAddress || 'unknown', now = Date.now();
      if (!rate.has(address)) { if (rate.size >= 1024) deny(429, 'isolation_rate'); rate.set(address, { until: now + 10000, count: 0 }); }
      if (++rate.get(address).count > 400) deny(429, 'isolation_rate');
      assert(typeof req.url === 'string' && req.url.length <= 256 && !req.url.includes('?') && !req.url.includes('#'));
      if (req.method === 'GET' && req.url === '/healthz') { await resources; return reply(200, { ready: true }); }
      const match = /^\/(frame|config)\/([A-Za-z0-9_-]{43})$/.exec(req.url);
      if (req.method === 'GET' && match) {
        const entry = launches.get(match[2]); if (!entry || entry.used || entry.launchUntil <= Date.now()) deny(410, 'isolation_launch_expired');
        if (match[1] === 'config') return reply(200, { version: 1, binding: entry.binding, sessionId: entry.claims.sessionId,
          parentOrigin: entry.claims.parentOrigin, launchUntil: entry.launchUntil });
        const bytes = (await resources).get('public/frame.html');
        res.writeHead(200, { ...headers(entry.claims.parentOrigin), 'Content-Type': 'text/html; charset=utf-8' });
        return res.end(bytes);
      }
      const assets = { '/assets/frame.js': ['dist/frame.js', 'text/javascript'], '/assets/sdk.js': ['dist/sdk.js', 'text/javascript'], '/assets/frame.css': ['public/frame.css', 'text/css'] };
      if (req.method === 'GET' && Object.hasOwn(assets, req.url)) {
        const [file, type] = assets[req.url], bytes = (await resources).get(file); res.writeHead(200, { ...headers(), 'Content-Type': type }); return res.end(bytes);
      }
      if (req.method !== 'POST' || req.url !== '/api/frame') deny(404, 'isolation_not_found');
      if (req.headers.origin !== publicOrigin || (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin')) deny();
      if (req.headers['content-type'] !== 'application/json') deny(415, 'isolation_json');
      for (const name of ['origin', 'x-muvlk-frame', 'content-type']) {
        if (req.rawHeaders.filter((_, i) => i % 2 === 0 && req.rawHeaders[i].toLowerCase() === name).length > 1) deny();
      }
      const chunks = []; let bytes = 0;
      const bodyTimer = setTimeout(() => req.destroy(), 5000);
      try { for await (const chunk of req) { bytes += chunk.length; if (bytes > 8192) deny(413, 'isolation_size'); chunks.push(chunk); } }
      finally { clearTimeout(bodyTimer); }
      let body; try { body = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks))); } catch { deny(400, 'isolation_json'); }
      assert(exact(body, ['binding', 'sequence', 'action', 'payload']) && token(body.binding) && Number.isSafeInteger(body.sequence));
      const entry = launches.get(body.binding); if (!entry) deny();
      const signal = AbortSignal.timeout(10000);
      // This is independent controlled-origin authentication, never the launch
      // token or identity claims supplied by the embedding application's JS.
      const principal = await deadline(options.authenticateFrame(req, signal), signal);
      if (!principal || principal.accountId !== entry.claims.accountId || !id(principal.subjectId)) deny();
      if (entry.subjectId && entry.subjectId !== principal.subjectId) deny();
      if (entry.busy) deny(429, 'isolation_busy'); entry.busy = true; activeEntry = entry;
      if (entry.windowUntil <= now) { entry.windowUntil = now + 10000; entry.requests = 0; }
      if (++entry.requests > 40) deny(429, 'isolation_rate');
      if (body.action === 'redeem') {
        assert(exact(body.payload, ['token', 'challenge', 'sessionId']) && token(body.payload.token) && token(body.payload.challenge));
        if (entry.used || entry.launchUntil <= Date.now() || body.sequence !== 0 || body.payload.sessionId !== entry.claims.sessionId ||
            !timingSafeEqual(entry.tokenHash, digest(body.payload.token))) deny();
        // Consume before awaiting policy: concurrent redemptions cannot both win.
        entry.used = true; entry.tokenHash = undefined;
        await checked(entry, 'redeem', principal, signal); entry.subjectId = principal.subjectId;
        const access = opaque(); entry.accessHash = digest(access); entry.challenge = body.payload.challenge;
        return reply(200, { access, expiresAt: entry.viewUntil, ...entry.claims, publicOrigin, signalingUrl: signalUrl.href, iceServers, iceTransportPolicy });
      }
      const access = req.headers['x-muvlk-frame'];
      if (!entry.used || !entry.accessHash || !token(access) || !timingSafeEqual(entry.accessHash, digest(access)) || body.sequence !== entry.sequence + 1) deny();
      entry.sequence++;
      if (!['challenge', 'authorize', 'snapshot', 'history', 'command'].includes(body.action)) deny();
      await checked(entry, body.action, principal, signal);
      let value;
      if (body.action === 'command') {
        assert(exact(body.payload, ['action']) && ['ping', 'status', 'disconnect', 'close'].includes(body.payload.action));
        if (body.payload.action === 'close') launches.delete(entry.binding);
        value = { accepted: true };
      } else if (body.action === 'challenge') {
        assert(exact(body.payload, ['enrollment'])); const device = enrollment(body.payload.enrollment, entry.claims, publicOrigin);
        if (entry.device && JSON.stringify(entry.device) !== JSON.stringify(device)) deny();
        const expiresAt = Math.min(Date.now() + 10000, entry.viewUntil);
        const proof = Buffer.from(JSON.stringify(['muvlk-isolated-device-proof-v1', publicOrigin, entry.binding,
          entry.claims.appId, entry.claims.sessionId, entry.challenge, device, opaque(), expiresAt])).toString('base64url');
        entry.proof = { proof, device, expiresAt }; value = { proof, expiresAt };
      } else if (body.action === 'authorize') {
        assert(exact(body.payload, ['signature'])); const pending = entry.proof; entry.proof = undefined;
        if (!pending || pending.expiresAt <= Date.now() || typeof body.payload.signature !== 'string' || !/^[A-Za-z0-9_-]{86}$/.test(body.payload.signature)) deny();
        const key = createPublicKey({ key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), Buffer.from(pending.device.authenticationPublicKey, 'base64url')]), format: 'der', type: 'spki' });
        if (!verify(null, Buffer.from(pending.proof, 'base64url'), key, Buffer.from(body.payload.signature, 'base64url'))) deny();
        value = await deadline(options.authorizeDevice(entry.claims, pending.device, signal), signal);
        if (value?.grant?.appId !== entry.claims.appId || value.grant.sessionId !== entry.claims.sessionId || value.grant.origin !== publicOrigin ||
            value.grant.participantId !== entry.claims.participantId || value.grant.deviceId !== entry.claims.deviceId) deny();
        entry.device = pending.device;
      } else {
        assert(exact(body.payload, []) && entry.device);
        if (body.action === 'snapshot') value = await deadline(options.fetchSession(entry.claims, signal), signal);
        else { assert(entry.claims.mode === 'local' && typeof options.historyAuthorization === 'function'); value = await deadline(options.historyAuthorization(entry.claims, entry.device, signal), signal); }
      }
      if (signal.aborted || closed || entry.viewUntil <= Date.now() ||
          (body.action !== 'command' || body.payload.action !== 'close') && launches.get(entry.binding) !== entry ||
          Buffer.byteLength(JSON.stringify(value)) > 131072) deny();
      return reply(200, value);
    } catch (error) {
      // Do not surface callback exceptions, identities, tokens, or request bodies.
      reply(error instanceof IsolationFault ? error.status : 403,
        { error: error instanceof IsolationFault ? error.code : 'isolation_denied' });
    } finally { inFlight--; if (activeEntry) activeEntry.busy = false; }
  }
  return { handle, issueLaunch, close() { closed = true; clearInterval(timer); launches.clear(); rate.clear(); } };
}
