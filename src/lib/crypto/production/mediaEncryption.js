import { privacyLog } from '../../privacyLog.js';
export * from './mediaFrameCrypto.js';
import { isInsertableStreamsSupported } from './mediaFrameCrypto.js';

const sessions = new WeakMap();

export function detachPeerConnectionE2EE(pc, preserveTransforms = false) {
  const session = sessions.get(pc);
  if (!session) return;
  pc.removeEventListener('negotiationneeded', session.onEndpointsChanged);
  pc.removeEventListener('track', session.onEndpointsChanged);
  pc.removeEventListener('connectionstatechange', session.onState);
  if (!preserveTransforms) for (const endpoint of session.endpoints) {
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
  // During context replacement, dead old transforms drop frames until each
  // new transform replaces them. Never expose an untransformed media path.
  detachPeerConnectionE2EE(pc, true);
  const worker = new Worker(new URL('./mediaEncryptionWorker.js', import.meta.url), { type: 'module' });
  const session = { worker, callId, endpoints: new Set() };
  const attach = () => {
    if (session.failed) throw new Error('Media encryption worker failed; restart the call.');
    for (const [operation, endpoints, senderId] of [
      ['encrypt', pc.getSenders(), localPeerId],
      ['decrypt', pc.getReceivers(), remotePeerId],
    ]) {
      for (const endpoint of endpoints) {
        const kind = endpoint.track?.kind || pc.getTransceivers?.().find(t => t.sender === endpoint || t.receiver === endpoint)?.receiver?.track?.kind;
        if (!kind || session.endpoints.has(endpoint)) continue;
        endpoint.transform = new RTCRtpScriptTransform(worker, {
          operation, callRoot: sharedKey.mediaCallRoot || sharedKey, callId, senderId,
          streamId: kind, mediaKind: kind,
          keyEpoch: 1, currentEpoch: 1,
        });
        session.endpoints.add(endpoint);
      }
    }
  };
  session.attach = attach;
  session.onEndpointsChanged = () => {
    try { attach(); }
    catch {
      session.failed = true;
      for (const sender of pc.getSenders()) { try { pc.removeTrack(sender); } catch {} }
      for (const receiver of pc.getReceivers()) receiver.track?.stop();
    }
  };
  session.onState = () => { if (pc.connectionState === 'closed') detachPeerConnectionE2EE(pc); };
  worker.onerror = () => {
    session.failed = true;
    // Keep failed transforms attached so frames cannot bypass encryption.
    for (const sender of pc.getSenders()) { if (sender.track) sender.track.enabled = false; }
    privacyLog.error('[MediaEncryption] Worker failed; outgoing media disabled.');
  };
  sessions.set(pc, session);
  pc.addEventListener('negotiationneeded', session.onEndpointsChanged);
  pc.addEventListener('track', session.onEndpointsChanged);
  pc.addEventListener('connectionstatechange', session.onState);
  attach();
}
