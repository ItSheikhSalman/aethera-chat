import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { root, loadSettings, controlPassword, saveSettings, safeSettings, phoneNumber } from './settings.mjs';
import { runtimeConfig } from './runtimeConfig.mjs';

const equal = (a, b) => {
  const left = Buffer.from(String(a || '')), right = Buffer.from(String(b || ''));
  return left.length === right.length && crypto.timingSafeEqual(left, right);
};
const sessionHash = token => crypto.createHash('sha256').update(token).digest('hex');
async function readJSON(request) {
  if (Number(request.headers['content-length']) > 20000) throw new Error('Request too large.');
  const hasBody = Number(request.headers['content-length']) > 0 || Boolean(request.headers['transfer-encoding']);
  if (hasBody && request.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') throw new Error('JSON request required.');
  const chunks = []; let size = 0;
  for await (const chunk of request) {
    size += chunk.byteLength;
    if (size > 20000) throw new Error('Request too large.');
    chunks.push(chunk);
  }
  const raw = new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks));
  const body = JSON.parse(raw || '{}');
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('Invalid request.');
  return body;
}
export function createControlServer(runtime, { basePath = '' } = {}) {
  if (!['', '/bot'].includes(basePath)) throw new Error('Invalid bot base path.');
  const cookiePath = basePath ? basePath + '/' : '/';
  const sessions = new Map(), attempts = new Map(), requests = new Map();
  const { publicOrigin } = runtimeConfig();
  const secureCookie = publicOrigin?.startsWith('https:') ? '; Secure' : '';
  const server = http.createServer(async (request, response) => {
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Referrer-Policy', 'no-referrer');
    response.setHeader('X-Frame-Options', 'DENY');
    response.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'");
    response.setHeader('Cache-Control', 'no-store');
    const json = (data, status = 200) => {
      if (status >= 400) response.setHeader('Connection', 'close');
      response.writeHead(status, { 'Content-Type': 'application/json' }); response.end(JSON.stringify(data));
    };
    try {
      const host = request.headers.host || '';
      if (host.length > 260 || !/^(?:[a-z0-9.-]+|\[[a-f0-9:]+\])(?::\d{1,5})?$/i.test(host)) return json({ error: 'Invalid host.' }, 403);
      const url = new URL(request.url, 'http://' + host);
      if (!request.url.startsWith('/') || request.url.startsWith('//') || url.host.toLowerCase() !== host.toLowerCase()) return json({ error: 'Invalid host.' }, 403);
      // Probes reveal process liveness only; all panel and bridge checks remain below.
      if (url.pathname === '/healthz' && ['GET', 'HEAD'].includes(request.method)) {
        response.writeHead(200, { 'Content-Type': 'application/json' });
        return response.end(request.method === 'HEAD' ? undefined : JSON.stringify({ status: 'ok' }));
      }
      if (!['localhost', '127.0.0.1', '[::1]', ...(publicOrigin ? [new URL(publicOrigin).hostname] : [])].includes(url.hostname)) return json({ error: 'Invalid host.' }, 403);
      const fetchSite = request.headers['sec-fetch-site'];
      if (fetchSite === 'cross-site' || (request.method !== 'GET' && !request.headers.origin && fetchSite && fetchSite !== 'same-origin')) return json({ error: 'Invalid origin.' }, 403);
      const origin = request.headers.origin;
      if (request.method !== 'GET' && origin && origin !== (publicOrigin || url.origin)) return json({ error: 'Invalid origin.' }, 403);
      const now = Date.now();
      for (const [id, record] of sessions) if (record.expires <= now) sessions.delete(id);
      for (const [id, bucket] of attempts) if (bucket.until < now) attempts.delete(id);
      for (const [id, bucket] of requests) if (bucket.until <= now) requests.delete(id);
      const ip = request.socket.remoteAddress;
      if (!requests.has(ip) && requests.size >= 5000) return json({ error: 'Service busy.' }, 503);
      const budget = requests.get(ip) || { count: 0, until: now + 60000 };
      requests.set(ip, budget);
      if (++budget.count > 180) return json({ error: 'Too many requests.' }, 429);
      const cookie = /(?:^|;\s*)muvlk_bot_admin=([^;]+)/.exec(request.headers.cookie || '')?.[1];
      const tokenHash = /^[a-f0-9]{64}$/.test(cookie || '') ? sessionHash(cookie) : '';
      const session = sessions.get(tokenHash);
      const authed = session && equal(session.passwordHash, sessionHash(controlPassword()));
      const login = url.pathname === '/api/login' && request.method === 'POST';
      const bridge = url.pathname === '/api/send' && request.method === 'POST';
      if (bridge) {
        const config = loadSettings();
        if (!equal((request.headers.authorization || '').replace(/^Bearer\s+/i, ''), process.env.WHATSAPP_BRIDGE_SECRET || config.bridgeSecret)) return json({ error: 'Unauthorized bridge.' }, 401);
      } else if (url.pathname.startsWith('/api/') && !login && !authed) return json({ error: 'Administrator sign-in required.' }, 401);
      if (login) {
        if (!attempts.has(ip) && attempts.size >= 5000) return json({ error: 'Service busy.' }, 503);
        const bucket = attempts.get(ip) || { count: 0, until: now + 600000 };
        attempts.set(ip, bucket);
        if (++bucket.count > 10) return json({ error: 'Too many attempts. Retry in 10 minutes.' }, 429);
      }
      const body = ['POST', 'PUT'].includes(request.method) ? await readJSON(request) : {};
      if (url.pathname === '/api/login' && request.method === 'POST') {
        if (!equal(body.password, controlPassword())) return json({ error: 'Incorrect administrator password.' }, 401);
        if (sessions.size >= 1000) return json({ error: 'Too many active sessions.' }, 503);
        const token = crypto.randomBytes(32).toString('hex');
        if (tokenHash) sessions.delete(tokenHash);
        sessions.set(sessionHash(token), { expires: now + 8 * 3600000, passwordHash: sessionHash(controlPassword()) }); attempts.delete(ip);
        response.setHeader('Set-Cookie', 'muvlk_bot_admin=' + token + '; HttpOnly; SameSite=Strict; Path=' + cookiePath + '; Max-Age=28800' + secureCookie);
        return json({ ok: true });
      }
      if (url.pathname === '/api/send' && request.method === 'POST') {
        const config = loadSettings();
        if (!equal((request.headers.authorization || '').replace(/^Bearer\s+/i, ''), process.env.WHATSAPP_BRIDGE_SECRET || config.bridgeSecret)) return json({ error: 'Unauthorized bridge.' }, 401);
        const phone = phoneNumber(body.to);
        if (!phone || typeof body.text !== 'string' || !body.text.trim() || body.text.length > 4000) return json({ error: 'Provide a valid recipient and message.' }, 400);
        await runtime.send(phone, body.text);
        return json({ success: true });
      }
      if (url.pathname.startsWith('/api/')) {
        if (!authed) return json({ error: 'Administrator sign-in required.' }, 401);
        if (url.pathname === '/api/control' && request.method === 'GET') return json({ settings: safeSettings(), ...runtime.status() });
        if (url.pathname === '/api/config' && request.method === 'PUT') {
          const status = runtime.status();
          if (status.connected && !body.botNumber) body.botNumber = status.phone;
          saveSettings(body); return json({ ok: true, settings: safeSettings() });
        }
        if (url.pathname === '/api/connect' && request.method === 'POST') { await runtime.connect(); return json({ ok: true }); }
        if (url.pathname === '/api/disconnect' && request.method === 'POST') { await runtime.disconnect(); return json({ ok: true }); }
        if (url.pathname === '/api/relink' && request.method === 'POST') { await runtime.relink(); return json({ ok: true }); }
        if (url.pathname === '/api/logout' && request.method === 'POST') { sessions.delete(tokenHash); response.setHeader('Set-Cookie', 'muvlk_bot_admin=; HttpOnly; SameSite=Strict; Path=' + cookiePath + '; Max-Age=0' + secureCookie); return json({ ok: true }); }
        return json({ error: 'Not found.' }, 404);
      }
      const files = { '/': ['index.html', 'text/html'], '/control.js': ['control.js', 'text/javascript'], '/control.css': ['control.css', 'text/css'] };
      const file = files[url.pathname];
      if (!file || request.method !== 'GET') return json({ error: 'Not found.' }, 404);
      response.writeHead(200, { 'Content-Type': file[1] + '; charset=utf-8' });
      response.end(await fs.readFile(path.join(root, 'public', file[0])));
    } catch (error) { if (!response.writableEnded) json({ error: 'Request failed. Check your input and try again.' }, error.message === 'Request too large.' ? 413 : 400); }
  });
  server.headersTimeout = 8000;
  server.requestTimeout = 10000;
  server.keepAliveTimeout = 5000;
  server.maxRequestsPerSocket = 100;
  server.maxConnections = 200;
  return server;
}
