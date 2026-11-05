import crypto from 'node:crypto';
import { createOwnerBotController } from './ownerController.mjs';
import { CONTROL_PATH, channelKey, signPacket, packetHeaders, packetFrom, verifyPacket, bridgeProof } from './ownerChannel.mjs';

let controller, timer, closing = false, request;
async function stop() {
  if (closing) return; closing = true; clearTimeout(timer); request?.abort();
  try { await controller?.stop(); } catch { process.exitCode = 1; }
  if (process.connected) process.disconnect();
}
process.on('message', message => { if (message?.type === 'stop') void stop(); });
process.once('disconnect', () => { void stop(); });
for (const signal of ['SIGINT','SIGTERM']) process.once(signal, () => { void stop(); });
try {
  if (!process.connected || process.env.MUVLK_BOT_OWNER_CONTROL_ENABLED !== '1') throw new Error();
  const key = channelKey(process.env), origin = new URL(process.env.MUVLK_API_URL);
  if (origin.protocol !== 'https:' || origin.href !== origin.origin + '/' || origin.origin !== 'https://muvlk.vercel.app') throw new Error();
  controller = createOwnerBotController();
  let completed = null, ok = false;
  async function poll() {
    if (closing) return;
    request = new AbortController();
    const timeout = setTimeout(() => request.abort(), 10000);
    try {
      const nonce = crypto.randomBytes(24).toString('base64url');
      const packet = signPacket(key, 'worker', { ...controller.status(), completed, ok, bridgeProof: bridgeProof(process.env.WHATSAPP_BRIDGE_SECRET, nonce) }, nonce);
      const response = await fetch(new URL(CONTROL_PATH, origin), { method: 'POST', headers: packetHeaders(packet), body: packet.body, signal: request.signal, redirect: 'error', cache: 'no-store' });
      if (!response.ok || !response.body) throw new Error();
      const reader = response.body.getReader(), chunks = []; let size = 0;
      for (;;) { const part = await reader.read(); if (part.done) break; size += part.value.length; if (size > 12000) { await reader.cancel(); throw new Error(); } chunks.push(Buffer.from(part.value)); }
      const reply = packetFrom(response.headers, Buffer.concat(chunks).toString('utf8'));
      if (reply.nonce !== nonce) throw new Error();
      const input = verifyPacket(key, 'website', reply);
      completed = null;
      if (input.command) { ok = await controller.execute(input.command, input.bridgeVerified); completed = input.command.id; }
    } catch {
      // Loss of owner control terminates an in-progress QR and drains state.
      // No exception text, phone, QR or credential reaches the parent service.
      await controller.stop().catch(() => { process.exitCode = 1; });
      if (process.connected) process.send({ type: 'blocked' }, () => {});
      await stop();
    } finally { clearTimeout(timeout); if (!closing) timer = setTimeout(poll, controller.status().pairingId ? 3000 : 15000); }
  }
  if (process.connected) process.send({ type: 'ready' }, () => {});
  void poll();
} catch { if (process.connected) process.send({ type: 'blocked' }, () => {}); await stop(); }
