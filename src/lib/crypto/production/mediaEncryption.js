import { privacyLog } from '../../privacyLog.js';
export * from './mediaFrameCrypto.js';
import { isInsertableStreamsSupported } from './mediaFrameCrypto.js';

const sessions = new WeakMap();

export function detachPeerConnectionE2EE(pc) {
  const session = sessions.get(pc);
  if (!session) return;
  pc.removeEventListener('negotiationneeded', session.attach);
  pc.removeEventListener('track', session.attach);
  pc.removeEventListener('connectionstatechange', session.onState);
  for (const endpoint of session.endpoints) {
    try { endpoint.transform = null; } catch { /* Already closed. */ }
  }
  session.worker.terminate();
  sessions.delete(pc);
}

export function attachPeerConnectionE2EE(pc, sharedKey, params = {}) {
  if (!pc || !sharedKey) return;
  if (!isInsertableStreamsSupported()) throw new Error('Media script transforms are unavailable');
  const { callId, localPeerId, remotePeerId } = params;
  if (!callId || !localPeerId || !remotePeerId) throw new Error('Media encryption requires call and participant IDs');
  const previous = sessions.get(pc);
  if (previous?.callId === callId) { previous.attach(); return; }
  detachPeerConnectionE2EE(pc);
  const worker = new Worker(new URL('./mediaEncryptionWorker.js', import.meta.url), { type: 'module' });
  const session = { worker, callId, endpoints: new Set() };
  const attach = () => {
    for (const [operation, endpoints, senderId] of [
      ['encrypt', pc.getSenders(), localPeerId],
      ['decrypt', pc.getReceivers(), remotePeerId],
    ]) {
      for (const endpoint of endpoints) {
        if (!endpoint.track || session.endpoints.has(endpoint)) continue;
        endpoint.transform = new RTCRtpScriptTransform(worker, {
          operation, callRoot: sharedKey.mediaCallRoot || sharedKey, callId, senderId,
          streamId: endpoint.track.kind, mediaKind: endpoint.track.kind,
          keyEpoch: 1, currentEpoch: 1,
        });
        session.endpoints.add(endpoint);
      }
    }
  };
  session.attach = attach;
  session.onState = () => { if (pc.connectionState === 'closed') detachPeerConnectionE2EE(pc); };
  worker.onerror = () => {
    // Keep failed transforms attached so frames cannot bypass encryption.
    for (const sender of pc.getSenders()) { if (sender.track) sender.track.enabled = false; }
    privacyLog.error('[MediaEncryption] Worker failed; outgoing media disabled.');
  };
  sessions.set(pc, session);
  pc.addEventListener('negotiationneeded', attach);
  pc.addEventListener('track', attach);
  pc.addEventListener('connectionstatechange', session.onState);
  attach();
}
