import http from 'node:http';
import { randomBytes, createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ReferenceHistoryBackend } from './storage-backend.mjs';

const directory = path.dirname(fileURLToPath(import.meta.url));
const workspace = path.resolve(directory, '../../../..');
const sdkRoot = path.resolve(directory, '../..');
const roles = { customer: 'ali', provider: 'ahmed', outsider: 'outsider' };
const allowed = (body, fields) => body && typeof body === 'object' && !Array.isArray(body) && Object.keys(body).every(key => fields.includes(key));
const fail = (status, code) => { throw Object.assign(new Error(code), { status, code }); };

// Deliberately loopback-only mock login/booking service. This is not production auth.
export async function startExample({ port = 0, ttlSeconds = 180, grantTtlSeconds = 60, testFixture = false, storageFile, retentionSeconds = 604800, mediaEnabled = false } = {}) {
  const secret = randomBytes(32).toString('base64url');
  const cookies = new Map();
  let accepted = false, session, sessionRequest, signalBase, signaling;
  let history;
  const server = http.createServer(async (req, res) => {
    const json = (status, value, headers = {}) => {
      res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers });
      res.end(JSON.stringify(value));
    };
    try {
      if (req.method === 'GET' && req.url === '/health') return json(200, { ready: Boolean(signalBase) });
      const files = { '/': ['index.html', 'text/html'], '/app.js': ['app.js', 'text/javascript'], '/style.css': ['style.css', 'text/css'] };
      if (req.method === 'GET' && (files[req.url] || req.url === '/sdk.js' || (mediaEnabled && req.url === '/media-worker.js') || (testFixture && req.url === '/test-fixture.js'))) {
        const entry = files[req.url];
        const file = entry ? path.join(directory, entry[0]) : path.join(sdkRoot, req.url === '/sdk.js' ? 'dist/browser.js' : req.url === '/media-worker.js' ? 'dist/media-worker.js' : '.test-build/fixture.js');
        res.writeHead(200, { 'Content-Type': entry?.[1] || 'text/javascript', 'Cache-Control': 'no-store',
          'Content-Security-Policy': `default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; connect-src 'self' ${signalBase?.replace('http:', 'ws:') || ''}; ${mediaEnabled ? "worker-src 'self'; media-src 'self' blob:;" : "worker-src 'none';"} frame-ancestors 'none'`,
          'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff', 'Permissions-Policy': mediaEnabled ? 'camera=(self), microphone=(self), display-capture=(self)' : 'camera=(), microphone=(), display-capture=()' });
        return res.end(await fs.readFile(file));
      }
      if (!signalBase) fail(503, 'not_ready');
      if (!req.url.startsWith('/api/') || req.url.includes('?')) fail(404, 'not_found');
      const browserOrigin = req.headers.origin;
      if ((req.method === 'POST' && browserOrigin !== origin) || (browserOrigin && browserOrigin !== origin) || req.headers['sec-fetch-site'] === 'cross-site') fail(403, 'origin_rejected');
      let body = {};
      if (req.method === 'POST') {
        if (req.headers['content-type']?.split(';')[0] !== 'application/json') fail(415, 'json_required');
        const chunks = []; let size = 0;
        const timer = setTimeout(() => req.destroy(), 5000);
        try { for await (const chunk of req) { size += chunk.length; if (size > (req.url.startsWith('/api/history/') ? 147456 : 8192)) fail(413, 'body_size'); chunks.push(chunk); } }
        finally { clearTimeout(timer); }
        try { body = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks))); } catch { fail(400, 'invalid_json'); }
      }
      if (req.method === 'POST' && req.url === '/api/login') {
        for (const [key, value] of cookies) if (value.until <= Date.now()) cookies.delete(key);
        if (!allowed(body, ['user']) || typeof body.user !== 'string' || !Object.hasOwn(roles, body.user) || cookies.size >= 128) fail(400, 'invalid_mock_user');
        const token = randomBytes(32).toString('base64url'); cookies.set(token, { role: body.user, until: Date.now() + 600000 });
        return json(200, { participantId: roles[body.user], accountId: roles[body.user] + '-account', conversationId: 'booking_001', user: body.user, testOnly: true, appId: 'gharwork-demo', signalingUrl: signalBase.replace('http:', 'ws:') + '/v1' },
          { 'Set-Cookie': `mock_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=600` });
      }
      const token = /(?:^|; )mock_session=([A-Za-z0-9_-]{43})(?:;|$)/.exec(req.headers.cookie || '')?.[1];
      const login = cookies.get(token), role = login?.role;
      if (req.method === 'POST' && req.url === '/api/logout') { cookies.delete(token); return json(200, { loggedOut: true }, { 'Set-Cookie': 'mock_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0' }); }
      if (!role || login.until <= Date.now()) fail(401, 'login_required');
      if (!['customer', 'provider'].includes(role)) fail(403, 'not_a_booking_member');
      if (req.method === 'GET' && req.url === '/api/me') return json(200, { participantId: roles[role], accountId: roles[role] + '-account', conversationId: 'booking_001', user: role, testOnly: true, appId: 'gharwork-demo', signalingUrl: signalBase.replace('http:', 'ws:') + '/v1' });
      if (req.method === 'POST' && req.url.startsWith('/api/history/')) {
        const action = req.url.slice('/api/history/'.length);
        if (action === 'challenge') return json(200, history.challenge(role, token, body));
        if (action === 'authorize') return json(200, history.authorize(role, token, body));
        if (action === 'delete-conversation') { if (role !== 'provider' || !allowed(body, [])) fail(403, 'provider_required'); await history.deleteConversation(); return json(200, { deleted: true }); }
        if (!['save', 'list', 'delete'].includes(action)) fail(404, 'not_found');
        return json(200, await history.handle(action, role, token, req.headers['x-muvlk-history'], body));
      }
      if (req.method === 'POST' && req.url === '/api/accept') {
        if (role !== 'provider' || !allowed(body, [])) fail(403, 'provider_required');
        if (!session) {
          sessionRequest ||= control('/sessions', 'POST', { ttlSeconds, maxParticipants: 8 })
            .then(created => { session = created; }).finally(() => { sessionRequest = undefined; });
          await sessionRequest;
        }
        accepted = true; return json(200, { accepted });
      }
      if (!accepted) fail(403, 'booking_not_accepted');
      if (req.method === 'POST' && req.url === '/api/authorize') {
        if (!allowed(body, ['participantId', 'deviceId', 'origin', 'authenticationPublicKey', 'encryptionPublicKey']) ||
          body.participantId !== roles[role] || body.origin !== origin || !/^[A-Za-z0-9_-]{1,64}$/.test(body.deviceId)) fail(403, 'device_scope_rejected');
        const grant = await control(`/sessions/${session.sessionId}/participants`, 'POST', { ...body, participantId: roles[role], ttlSeconds: grantTtlSeconds });
        const current = await control(`/sessions/${session.sessionId}`, 'GET');
        await history.enrollment(current);
        return json(200, { grant, session: current });
      }
      if (req.method === 'GET' && req.url === '/api/session') return json(200, await control(`/sessions/${session.sessionId}`, 'GET'));
      if (req.method === 'POST' && req.url === '/api/reenroll') {
        if (!allowed(body, ['deviceId']) || !/^[A-Za-z0-9_-]{1,64}$/.test(body.deviceId)) fail(400, 'device_required');
        await control(`/sessions/${session.sessionId}/participants/${roles[role]}/devices/${body.deviceId}`, 'DELETE');
        await history.revokeDevice(roles[role], body.deviceId);
        return json(200, { reenrollmentRequired: true });
      }
      if (req.method === 'POST' && req.url === '/api/revoke-customer') {
        if (role !== 'provider' || !allowed(body, [])) fail(403, 'provider_required');
        await control(`/sessions/${session.sessionId}/participants/ali`, 'DELETE'); accepted = false;
        await history.revoke('ali');
        return json(200, { revoked: true });
      }
      if (req.method === 'POST' && req.url === '/api/end') {
        if (role !== 'provider' || !allowed(body, [])) fail(403, 'provider_required');
        await control(`/sessions/${session.sessionId}`, 'DELETE'); accepted = false;
        await history.ended(session.sessionId);
        return json(200, { ended: true });
      }
      fail(404, 'not_found');
    } catch (error) { if (!res.destroyed) json(error.status || 500, { error: error.code || 'request_failed' }); }
  });
  await new Promise(resolve => server.listen(port, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  history = new ReferenceHistoryBackend({ file: storageFile, origin, retentionSeconds, currentSession: () => session?.sessionId, canSend: () => Boolean(accepted && session && session.expiresAt > Date.now()) });
  await history.initialize();
  const control = async (suffix, method = 'POST', body = {}) => {
    const response = await fetch(signalBase + '/api/v1/integration' + suffix, { method, redirect: 'error', signal: AbortSignal.timeout(5000),
      headers: { Authorization: 'Bearer ' + secret, 'X-Muvlk-Application': 'gharwork-demo', 'Content-Type': 'application/json' },
      body: method === 'POST' ? JSON.stringify(body) : undefined });
    const data = await response.json(); if (!response.ok || data.success !== true) fail(response.status, data.error?.code || 'authority_rejected');
    return data.data;
  };
  const close = async () => {
    server.closeAllConnections(); await new Promise(resolve => server.close(resolve));
    if (signaling?.exitCode === null) { const exited = new Promise(resolve => signaling.once('exit', resolve)); signaling.kill(); await exited; }
    cookies.clear();
  };
  try {
    signaling = spawn(process.execPath, [path.join(workspace, 'services/signaling-server/server.js')], { cwd: workspace,
      env: { ...process.env, NODE_ENV: 'development', TRUST_PROXY: '0', PORT: '0', SIGNALING_HOST: '127.0.0.1',
        MUVLK_INTEGRATION_ENABLED: '1', MUVLK_INTEGRATION_APPLICATIONS: JSON.stringify([{ appId: 'gharwork-demo', secretHash: createHash('sha256').update(secret).digest('hex'), origins: [origin], maxParticipants: 8 }]),
        ALLOWED_ORIGINS: 'https://muvlk.example', SELF_PING_URL: '', RENDER_EXTERNAL_URL: '', MAX_JOINS_PER_IP_PER_MINUTE: '200' }, stdio: ['ignore', 'pipe', 'pipe'] });
    signalBase = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Example signaling startup timed out.')), 10000);
      signaling.stdout.on('data', bytes => { const match = /Listening on 127\.0\.0\.1:(\d+)/.exec(String(bytes)); if (match) { clearTimeout(timer); resolve(`http://127.0.0.1:${match[1]}`); } });
      signaling.stderr.resume(); signaling.once('exit', () => { clearTimeout(timer); reject(new Error('Example signaling exited.')); });
    });
    return { origin, close, control, history, getSession: () => session, newSession: async (ttl = ttlSeconds) => {
      await control(`/sessions/${session.sessionId}`, 'DELETE'); accepted = false;
      session = await control('/sessions', 'POST', { ttlSeconds: ttl, maxParticipants: 8 }); return session;
    } };
  } catch (error) { await close(); throw error; }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const example = await startExample({ port: 3042, storageFile: path.join(workspace, 'artifacts/gharwork-history.json') });
  console.log(`TEST-ONLY example ready: ${example.origin}. Open two separate browser profiles; select customer and provider.`);
  const stop = () => example.close().then(() => process.exit(0)); process.on('SIGINT', stop); process.on('SIGTERM', stop);
}
