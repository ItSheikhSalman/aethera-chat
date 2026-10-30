import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { root, loadSettings, controlPassword, saveSettings, safeSettings, phoneNumber } from './settings.mjs';
import { privateEndpoint } from './security.mjs';

const equal = (a, b) => {
  const left = Buffer.from(String(a || '')), right = Buffer.from(String(b || ''));
  return left.length === right.length && crypto.timingSafeEqual(left, right);
};
export function createControlServer(runtime) {
  const sessions = new Map(), attempts = new Map();
  const publicOrigin = process.env.WHATSAPP_CONTROL_ORIGIN ? new URL(privateEndpoint(process.env.WHATSAPP_CONTROL_ORIGIN)).origin : null;
  const secureCookie = publicOrigin?.startsWith('https:') ? '; Secure' : '';
  const server = http.createServer(async (request, response) => {
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Referrer-Policy', 'no-referrer');
    response.setHeader('X-Frame-Options', 'DENY');
    response.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'");
    response.setHeader('Cache-Control', 'no-store');
    const json = (data, status = 200) => { response.writeHead(status, { 'Content-Type': 'application/json' }); response.end(JSON.stringify(data)); };
    try {
      const url = new URL(request.url, 'http://' + request.headers.host);
      if (!['localhost', '127.0.0.1', '[::1]', ...(publicOrigin ? [new URL(publicOrigin).hostname] : [])].includes(url.hostname)) return json({ error: 'Invalid host.' }, 403);
      if (request.headers['sec-fetch-site'] === 'cross-site') return json({ error: 'Invalid origin.' }, 403);
      const origin = request.headers.origin;
      if (request.method !== 'GET' && origin && origin !== (publicOrigin || url.origin)) return json({ error: 'Invalid origin.' }, 403);
      let body = {};
      if (['POST', 'PUT'].includes(request.method)) {
        let raw = '';
        for await (const chunk of request) { raw += chunk; if (raw.length > 20000) return json({ error: 'Request too large.' }, 413); }
        body = JSON.parse(raw || '{}');
        if (!body || typeof body !== 'object' || Array.isArray(body)) return json({ error: 'Invalid request.' }, 400);
      }
      const now = Date.now();
      for (const [id, expires] of sessions) if (expires < now) sessions.delete(id);
      for (const [id, bucket] of attempts) if (bucket.until < now) attempts.delete(id);
      const cookie = /(?:^|;\s*)muvlk_bot_admin=([^;]+)/.exec(request.headers.cookie || '')?.[1];
      const authed = sessions.has(cookie);
      if (url.pathname === '/api/login' && request.method === 'POST') {
        const ip = request.socket.remoteAddress;
        const bucket = attempts.get(ip) || { count: 0, until: now + 600000 };
        attempts.set(ip, bucket);
        if (++bucket.count > 10) return json({ error: 'Too many attempts. Retry in 10 minutes.' }, 429);
        if (!equal(body.password, controlPassword())) return json({ error: 'Incorrect administrator password.' }, 401);
        const token = crypto.randomBytes(32).toString('hex');
        sessions.set(token, now + 8 * 3600000); attempts.delete(ip);
        response.setHeader('Set-Cookie', 'muvlk_bot_admin=' + token + '; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800' + secureCookie);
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
        if (url.pathname === '/api/logout' && request.method === 'POST') { sessions.delete(cookie); response.setHeader('Set-Cookie', 'muvlk_bot_admin=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0' + secureCookie); return json({ ok: true }); }
        return json({ error: 'Not found.' }, 404);
      }
      const files = { '/': ['index.html', 'text/html'], '/control.js': ['control.js', 'text/javascript'], '/control.css': ['control.css', 'text/css'] };
      const file = files[url.pathname];
      if (!file || request.method !== 'GET') return json({ error: 'Not found.' }, 404);
      response.writeHead(200, { 'Content-Type': file[1] + '; charset=utf-8' });
      response.end(await fs.readFile(path.join(root, 'public', file[0])));
    } catch { if (!response.writableEnded) json({ error: 'Request failed. Check your input and try again.' }, 400); }
  });
  return server;
}
