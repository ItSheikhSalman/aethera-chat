// The public signaling listener never mounts a bot control server. Keep the
// established /health alias generic; /healthz and /v1 belong to signaling.
import { WORKER_WAKE_PATH, channelKey, packetFrom, verifyPacket, signPacket, packetHeaders } from '../whatsapp-bot/ownerChannel.mjs';

export function createBotRoutes({ worker, env = process.env } = {}) {
  const nonces = new Map();
  return async (req, res) => {
    if (req.url === WORKER_WAKE_PATH && worker) {
      const reject = status => { req.resume(); res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end('{"error":"Worker wake unavailable"}'); return true; };
      if (req.method !== 'POST' || req.headers.origin || req.headers.cookie) return reject(401);
      let key, packet, input;
      try {
        key = channelKey(env);
        const headers = new Headers(req.headers);
        if (!headers.has('x-muvlk-control-signature')) return reject(401);
        let size = 0; const chunks = [];
        for await (const chunk of req.iterator({ destroyOnReturn: false })) { size += chunk.length; if (size > 2048) return reject(413); chunks.push(chunk); }
        packet = packetFrom(headers, Buffer.concat(chunks).toString('utf8'));
        input = verifyPacket(key, 'owner-wake', packet);
        if (input.action !== 'wake') return reject(400);
      } catch { return reject(401); }
      const now = Date.now();
      for (const [nonce, until] of nonces) if (until <= now) nonces.delete(nonce);
      if (nonces.has(packet.nonce)) return reject(409);
      if (nonces.size >= 12) return reject(429);
      nonces.set(packet.nonce, now + 60000);
      const reply = signPacket(key, 'worker-wake', worker.wake(), packet.nonce);
      res.writeHead(200, { ...packetHeaders(reply), 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
      res.end(reply.body); return true;
    }
    if (req.url === '/health' && req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
      res.end(JSON.stringify({ status: 'ok' })); return true;
    }
    return false;
  };
}
