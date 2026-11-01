import { timingSafeEqual } from 'node:crypto';

export function createBotRoutes({ runtime = null, healthToken = '' } = {}) {
  if (runtime && healthToken.length < 32) throw new Error('A strong bot health token is required.');
  const handler = runtime?.server.listeners('request')[0];
  const json = (res, code, value) => {
    res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    res.end(JSON.stringify(value));
  };
  return async (req, res) => {
    if (req.url === '/health' && req.method === 'GET') {
      json(res, 200, { status: 'ok', signaling: 'running', bot: runtime ? 'enabled' : 'disabled' }); return true;
    }
    if (!/^\/bot(?:\/|$)/.test(req.url)) return false;
    if (req.url === '/bot/health' && req.method === 'GET') {
      if (!runtime) { json(res, 503, { status: 'disabled' }); return true; }
      const token = Buffer.from(req.headers.authorization || ''), expected = Buffer.from('Bearer ' + healthToken);
      if (token.length !== expected.length || !timingSafeEqual(token, expected)) { json(res, 401, { error: 'Unauthorized' }); return true; }
      const health = runtime.health();
      // Explicit allowlist; the raw connection status contains private QR/account data.
      const safe = { status: health.status, initialized: health.initialized, authentication: health.authentication,
        connected: health.connected, lastConnectedAt: health.lastConnectedAt, lastAuthorizedEventAt: health.lastAuthorizedEventAt,
        lastCheckAt: health.lastCheckAt, billingReady: health.billingReady, queue: health.queue,
        storageAvailable: health.storageAvailable, diagnostics: health.diagnostics, recoveryAttempts: health.recoveryAttempts };
      json(res, health.status === 'ready' ? 200 : 503, safe); return true;
    }
    // Baileys has no inbound Cloud API webhook. Admin/bridge routes keep their existing authentication.
    if (!handler || !/^\/bot\/(?:api\/[a-z]+|control\.(?:js|css))?(?:\?.*)?$/.test(req.url)) {
      json(res, 404, { error: 'Not found' }); return true;
    }
    const original = req.url; req.url = req.url.slice(4);
    try { await handler(req, res); } finally { req.url = original; }
    return true;
  };
}
