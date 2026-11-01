import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes, createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { createIsolatedService } from '../server/index.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const workspace = path.resolve(root, '../..');
const opaque = () => randomBytes(32).toString('base64url');
const roles = { customer: 'ali', provider: 'ahmed' };
const listen = server => new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const closeServer = server => { server.closeAllConnections(); return new Promise(resolve => server.close(resolve)); };

// Mock login on BOTH origins is strictly for this loopback reference. Production
// must provide independent controlled-origin authentication and verified enrollment.
export async function startDemo() {
  let service, signaling, signalBase, session, accepted = false;
  const secret = opaque(), parentSessions = new Map(), muvSessions = new Map(), revoked = new Set();
  const respond = (res, status, value, extra = {}) => { res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...extra }); res.end(JSON.stringify(value)); };
  const read = async req => { const chunks = []; let bytes = 0; for await (const chunk of req) { bytes += chunk.length; if (bytes > 2048) throw new Error('size'); chunks.push(chunk); } return JSON.parse(Buffer.concat(chunks).toString()); };
  const find = (req, name, store) => store.get(new RegExp('(?:^|; )' + name + '=([A-Za-z0-9_-]{43})(?:;|$)').exec(req.headers.cookie || '')?.[1]);
  const identityFor = role => ({ role, participantId: roles[role], accountId: roles[role] + '-account', deviceId: 'device_' + randomBytes(8).toString('hex') });
  const parent = http.createServer(async (req, res) => {
    try {
      const staticFiles = { '/': ['examples/parent.html', 'text/html'], '/demo.js': ['examples/parent.js', 'text/javascript'], '/parent.js': ['dist/parent.js', 'text/javascript'] };
      if (req.method === 'GET' && Object.hasOwn(staticFiles, req.url)) {
        const [file, type] = staticFiles[req.url];
        res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store', 'Content-Security-Policy': `default-src 'none'; script-src 'self'; connect-src 'self'; frame-src ${isolatedOrigin}; style-src 'self'; frame-ancestors 'none'; base-uri 'none'` }); return res.end(await fs.readFile(path.join(root, file)));
      }
      if (req.method !== 'POST' || req.headers.origin !== parentOrigin || req.headers['content-type'] !== 'application/json') return respond(res, 403, { error: 'denied' });
      const body = await read(req);
      if (req.url === '/demo/login' && Object.hasOwn(roles, body.role)) {
        let user = find(req, 'demo_parent', parentSessions);
        if (!user || user.role !== body.role) user = identityFor(body.role);
        const cookie = opaque(); parentSessions.set(cookie, user);
        return respond(res, 200, { role: user.role, isolatedOrigin }, { 'Set-Cookie': `demo_parent=${cookie}; HttpOnly; SameSite=Strict; Path=/` });
      }
      const user = find(req, 'demo_parent', parentSessions); if (!user) return respond(res, 403, { error: 'login_required' });
      if (req.url === '/demo/accept' && user.role === 'provider') { accepted = true; return respond(res, 200, { accepted: true }); }
      if (req.url === '/demo/launch') return respond(res, 200, await service.issueLaunch(user, { mode: body.mode || 'ephemeral' }));
      return respond(res, 404, { error: 'not_found' });
    } catch { respond(res, 403, { error: 'demo_denied' }); }
  });
  await listen(parent); const parentOrigin = `http://localhost:${parent.address().port}`;
  const isolated = http.createServer(async (req, res) => {
    if (req.url === '/demo-auth' && req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'text/html', 'Cache-Control': 'no-store', 'Content-Security-Policy': "default-src 'none'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'" });
      return res.end('<!doctype html><meta charset="utf-8"><title>Local Muvlk mock login</title><h1>Test-only Muvlk origin authentication</h1><p>Use the same role as the parent demo. Never deploy this mock login.</p><select id="role"><option>customer</option><option>provider</option></select><button id="login">Authenticate on Muvlk origin</button><p id="status"></p><script src="/demo-auth.js"></script>');
    }
    if (req.url === '/demo-auth.js' && req.method === 'GET') { res.writeHead(200, { 'Content-Type': 'text/javascript' }); return res.end("document.querySelector('#login').addEventListener('click',async()=>{const r=await fetch('/demo-auth',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({role:document.querySelector('#role').value})});document.querySelector('#status').textContent=r.ok?'Authenticated. Return to the parent demo tab.':'Authentication failed';});"); }
    if (req.url === '/demo-auth' && req.method === 'POST') {
      try {
        if (req.headers.origin !== isolatedOrigin || req.headers['content-type'] !== 'application/json') throw new Error('origin');
        const body = await read(req); if (!Object.hasOwn(roles, body.role)) throw new Error('role');
        const cookie = opaque(); muvSessions.set(cookie, { accountId: roles[body.role] + '-account', subjectId: roles[body.role] });
        return respond(res, 200, { authenticated: true }, { 'Set-Cookie': `demo_muvlk=${cookie}; HttpOnly; Secure; SameSite=None; Path=/` });
      } catch { return respond(res, 403, { error: 'denied' }); }
    }
    if (!service) return respond(res, 503, { error: 'starting' }); return service.handle(req, res);
  });
  await listen(isolated); const isolatedOrigin = `http://127.0.0.1:${isolated.address().port}`;
  const control = async (suffix, method = 'GET', body) => {
    const response = await fetch(signalBase + '/api/v1/integration' + suffix, { method, redirect: 'error', signal: AbortSignal.timeout(5000),
      headers: { 'Content-Type': 'application/json', 'X-Muvlk-Application': 'isolation-demo', Authorization: 'Bearer ' + secret },
      body: body === undefined ? undefined : JSON.stringify(body) });
    const result = await response.json(); if (!response.ok || !result.success) throw new Error('authority_denied'); return result.data;
  };
  const close = async () => {
    service?.close(); await Promise.all([closeServer(parent), closeServer(isolated)]);
    if (signaling?.exitCode === null) { const exited = new Promise(resolve => signaling.once('exit', resolve)); signaling.kill(); await exited; }
    parentSessions.clear(); muvSessions.clear();
  };
  try {
    signaling = spawn(process.execPath, [path.join(workspace, 'services/signaling-server/server.js')], { cwd: workspace,
      env: { ...process.env, NODE_ENV: 'development', TRUST_PROXY: '0', PORT: '0', SIGNALING_HOST: '127.0.0.1',
        MUVLK_INTEGRATION_ENABLED: '1', MUVLK_INTEGRATION_APPLICATIONS: JSON.stringify([{ appId: 'isolation-demo', secretHash: createHash('sha256').update(secret).digest('hex'), origins: [isolatedOrigin], maxParticipants: 64 }]),
        ALLOWED_ORIGINS: 'https://muvlk.example', SELF_PING_URL: '', RENDER_EXTERNAL_URL: '', MAX_ROOM_PEERS: '64', MAX_JOINS_PER_IP_PER_MINUTE: '200' }, stdio: ['ignore', 'pipe', 'pipe'] });
    signalBase = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('signaling_timeout')), 10000);
      signaling.stdout.on('data', bytes => { const match = /Listening on 127\.0\.0\.1:(\d+)/.exec(String(bytes)); if (match) { clearTimeout(timer); resolve(`http://127.0.0.1:${match[1]}`); } });
      signaling.stderr.resume(); signaling.once('exit', () => { clearTimeout(timer); reject(new Error('signaling_exit')); });
    });
    session = await control('/sessions', 'POST', { ttlSeconds: 900, maxParticipants: 64 });
    service = createIsolatedService({ publicOrigin: isolatedOrigin, parentOrigins: [parentOrigin], signalingUrl: signalBase.replace('http:', 'ws:') + '/v1', allowLoopback: true,
      authorizeLaunch: async (user, request) => {
        if (!accepted || !user || !Object.hasOwn(roles, user.role) || revoked.has(user.participantId)) throw new Error('booking_denied');
        return { appId: 'isolation-demo', accountId: user.accountId, participantId: user.participantId, deviceId: user.deviceId,
          conversationId: 'booking_001', sessionId: session.sessionId, sessionExpiresAt: session.expiresAt,
          parentOrigin, mode: request.mode, label: 'GharWork demo booking - ' + user.role };
      },
      authenticateFrame: async req => find(req, 'demo_muvlk', muvSessions),
      authorizeAccess: async claims => accepted && !revoked.has(claims.participantId) && claims.sessionId === session.sessionId && session.expiresAt > Date.now(),
      authorizeDevice: async (claims, enrollment) => {
        const grant = await control(`/sessions/${claims.sessionId}/participants`, 'POST', { ...enrollment, ttlSeconds: 180 });
        return { grant, session: await control(`/sessions/${claims.sessionId}`) };
      },
      fetchSession: claims => control(`/sessions/${claims.sessionId}`),
      historyAuthorization: async (claims, enrollment) => {
        const snapshot = await control(`/sessions/${claims.sessionId}`);
        if (!snapshot.devices.some(d => d.authenticationPublicKey === enrollment.authenticationPublicKey && d.encryptionPublicKey === enrollment.encryptionPublicKey)) throw new Error('device_denied');
        return { version: 1, scope: { version: 1, appId: claims.appId, accountId: claims.accountId, conversationId: claims.conversationId, deviceId: claims.deviceId },
          participantId: claims.participantId, origin: isolatedOrigin, token: opaque(), expiresAt: Date.now() + 60000,
          permissions: ['read', 'write', 'delete'], canSend: true, activeSessionId: claims.sessionId, retentionSeconds: 3600,
          sessions: [{ sessionId: claims.sessionId, devices: snapshot.devices }] };
      },
    });
    return { parentOrigin, isolatedOrigin, close, control, session, service,
      acceptBooking: () => { accepted = true; }, revoke: async participantId => { revoked.add(participantId); await control(`/sessions/${session.sessionId}/participants/${participantId}`, 'DELETE'); } };
  } catch (error) { await close(); throw error; }
}
