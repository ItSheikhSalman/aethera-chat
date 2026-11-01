import { encodeTransportFrame, TransportFrameType } from '../../../src/lib/transport/transportTypes.js';
export function sendTestEnvelope(channel: RTCDataChannel, envelope: unknown): void {
  const payload = new TextEncoder().encode(JSON.stringify(envelope)), session = crypto.getRandomValues(new Uint8Array(16));
  const chunks = Math.ceil(payload.length / 16000), frameId = 1n;
  for (let i = 0; i < chunks; i++) channel.send(encodeTransportFrame(TransportFrameType.CONTROL, frameId, i, chunks, payload.slice(i * 16000, (i + 1) * 16000), session).buffer);
}
