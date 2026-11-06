import crypto from 'node:crypto';
import { SIGNALING_HTTP_ORIGIN } from '../publicOrigins.js';
import { WORKER_WAKE_PATH, WORKER_REASONS, channelKey, signPacket, packetHeaders, packetFrom, verifyPacket } from '../../../services/whatsapp-bot/ownerChannel.mjs';

export async function wakeOwnerWorker(env, fetchImpl = globalThis.fetch) {
  const result = { requested: true, available: false, workerState: 'unreachable', reason: '' };
  let key;
  try { key = channelKey(env); } catch { result.workerState = 'configuration_required'; }
  const options = { redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(8000) };
  try {
    if (!key) {
      const response = await fetchImpl(SIGNALING_HTTP_ORIGIN + '/healthz', options);
      result.available = response.ok; await response.body?.cancel(); return result;
    }
    const nonce = crypto.randomBytes(24).toString('base64url');
    const packet = signPacket(key, 'owner-wake', { action: 'wake' }, nonce);
    const response = await fetchImpl(SIGNALING_HTTP_ORIGIN + WORKER_WAKE_PATH, { ...options, method: 'POST', headers: packetHeaders(packet), body: packet.body });
    result.available = [200, 401, 403, 404, 409, 429].includes(response.status);
    if (!response.ok) {
      await response.body?.cancel();
      result.workerState = [401, 403].includes(response.status) ? 'authentication_failed' : response.status === 404 ? 'deployment_required' : 'unreachable';
      return result;
    }
    const reader = response.body.getReader(); const chunks = []; let size = 0;
    for (;;) { const part = await reader.read(); if (part.done) break; size += part.value.length; if (size > 4096) { await reader.cancel(); throw new Error(); } chunks.push(Buffer.from(part.value)); }
    const reply = packetFrom(response.headers, Buffer.concat(chunks).toString('utf8'));
    if (reply.nonce !== nonce) throw new Error();
    const status = verifyPacket(key, 'worker-wake', reply);
    result.workerState = ['starting', 'running', 'blocked', 'stopped'].includes(status.state) ? status.state : 'unreachable';
    result.reason = WORKER_REASONS.includes(status.reason) ? status.reason : '';
  } catch { /* The owner can retry a cold start without treating it as success. */ }
  return result;
}
