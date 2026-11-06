import crypto from 'node:crypto';
import { createOwnerPoll, retryablePollError } from './ownerPoll.mjs';
import { CONTROL_PATH, WORKER_REASONS, channelKey, signPacket, packetHeaders, packetFrom, verifyPacket, bridgeProof } from './ownerChannel.mjs';

let controller, poller, closing = false, request, startupReason = 'CONTROL_CONFIGURATION_REQUIRED';
function reportBlocked(reason) {
  if (process.connected) process.send({ type: 'blocked', reason: WORKER_REASONS.includes(reason) ? reason : 'CONTROL_RESPONSE_INVALID' }, () => {});
}
async function stop() {
  if (closing) return; closing = true; request?.abort();
  try { if (poller) await poller.stop(); else await controller?.stop(); } catch { process.exitCode = 1; }
  if (process.connected) process.disconnect();
}
process.on('message', message => { if (message?.type === 'stop') void stop(); });
process.once('disconnect', () => { void stop(); });
for (const signal of ['SIGINT','SIGTERM']) process.once(signal, () => { void stop(); });
try {
  if (!process.connected) throw new Error();
  const env = { ...process.env, MUVLK_API_URL: process.env.MUVLK_API_URL || 'https://muvlk.vercel.app' };
  const key = channelKey(env);
  startupReason = 'WEBSITE_ORIGIN_INVALID';
  const origin = new URL(env.MUVLK_API_URL);
  if (origin.protocol !== 'https:' || origin.href !== origin.origin + '/' || origin.origin !== 'https://muvlk.vercel.app') throw new Error();
  startupReason = 'WORKER_START_FAILED';
  const { createOwnerBotController } = await import('./ownerController.mjs');
  if (closing || !process.connected) throw new Error();
  controller = createOwnerBotController({ env });
  async function exchange(payload) {
    request = new AbortController();
    const timeout = setTimeout(() => request.abort(), 10000);
    try {
      const nonce = crypto.randomBytes(24).toString('base64url');
      const packet = signPacket(key, 'worker', { ...payload, bridgeProof: bridgeProof(process.env.WHATSAPP_BRIDGE_SECRET, nonce) }, nonce);
      let response;
      try { response = await fetch(new URL(CONTROL_PATH, origin), { method: 'POST', headers: packetHeaders(packet), body: packet.body, signal: request.signal, redirect: 'error', cache: 'no-store' }); }
      catch { throw retryablePollError(); }
      if (!response.ok || !response.body) {
        await response.body?.cancel();
        if ([408, 429, 500, 502, 503, 504].includes(response.status)) throw retryablePollError();
        const error = new Error('Worker request rejected.');
        error.code = [401, 403].includes(response.status) ? 'WEBSITE_AUTH_REJECTED' : response.status === 404 ? 'WEBSITE_ROUTE_UNAVAILABLE' : 'WEBSITE_REQUEST_REJECTED';
        throw error;
      }
      const reader = response.body.getReader(), chunks = []; let size = 0;
      for (;;) {
        let part;
        try { part = await reader.read(); } catch { throw retryablePollError(); }
        if (part.done) break;
        size += part.value.length; if (size > 12000) { await reader.cancel(); throw new Error(); }
        chunks.push(Buffer.from(part.value));
      }
      const reply = packetFrom(response.headers, Buffer.concat(chunks).toString('utf8'));
      if (reply.nonce !== nonce) throw new Error();
      const result = verifyPacket(key, 'website', reply);
      if (process.connected) process.send({ type: 'ready' }, () => {});
      return result;
    } finally { clearTimeout(timeout); }
  }
  poller = createOwnerPoll({ exchange, controller, blocked: error => {
    reportBlocked(error?.code || 'CONTROL_RESPONSE_INVALID');
    if (process.connected) process.disconnect();
  } });
  poller.start();
} catch { reportBlocked(startupReason); await stop(); }
