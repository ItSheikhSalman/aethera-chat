import { check, decode, encode, id, object, SdkError } from './validation.js';
import { randomId } from './envelope.js';
import type { MediaHooks, MediaEvent, CallState } from './mediaTypes.js';

interface Call {
  id: string; peer: string; video: boolean; state: CallState; root: Uint8Array;
  pc?: RTCPeerConnection; worker?: Worker; local?: MediaStream; remote: MediaStream;
  screen?: MediaStream; camera?: MediaStreamTrack; attached: Set<RTCRtpSender | RTCRtpReceiver>;
  candidates: RTCIceCandidateInit[]; localCandidates: RTCIceCandidateInit[]; announced: boolean;
  changing: boolean; muted: boolean; cameraEnabled: boolean;
  offer?: RTCSessionDescriptionInit; timer: ReturnType<typeof setTimeout>;
}
export function mediaEncryptionSupported(): boolean {
  return typeof RTCRtpScriptTransform !== 'undefined' && typeof Worker !== 'undefined' &&
    typeof RTCRtpSender !== 'undefined' && typeof RTCRtpReceiver !== 'undefined' &&
    'transform' in RTCRtpSender.prototype && 'transform' in RTCRtpReceiver.prototype;
}
export class MediaCalls {
  #calls = new Map<string, Call>();
  #usedIds = new Set<string>();
  constructor(private hooks: MediaHooks) {}
  get calls(): readonly { id: string; peerId: string; state: CallState; video: boolean }[] {
    return [...this.#calls.values()].map(c => ({ id: c.id, peerId: c.peer, state: c.state, video: c.video }));
  }
  #emit(c: Call, state: CallState, reason?: string): void {
    c.state = state;
    try { this.hooks.emit({ id: c.id, peerId: c.peer, state, video: c.video, ...(c.local ? { localStream: c.local } : {}), remoteStream: c.remote, ...(c.screen ? { screenStream: c.screen } : {}), ...(reason ? { reason } : {}) }); }
    catch { /* Consumer exceptions cannot interrupt security cleanup. */ }
  }
  #valid(c: Call): void { this.hooks.active(c.peer); check(this.#calls.get(c.id) === c, 'call_ended'); }
  #create(peer: string, callId: string, video: boolean, root: Uint8Array, state: CallState): Call {
    this.hooks.active(peer); check(mediaEncryptionSupported(), 'media_encryption_unavailable');
    check(!this.#calls.size, 'call_busy');
    // Reusing a root/call ID after worker replacement would restart frame nonces.
    check(!this.#usedIds.has(callId) && this.#usedIds.size < 4096, 'call_id_reused');
    this.#usedIds.add(callId);
    const call: Call = { id: callId, peer, video, root, state, remote: new MediaStream(), attached: new Set(), candidates: [], localCandidates: [], announced: false, changing: false, muted: false, cameraEnabled: true, timer: setTimeout(() => this.end(callId, 'call_timeout'), 30000) };
    this.#calls.set(callId, call); return call;
  }
  #send(c: Call, action: string, data: object = {}): void { this.#valid(c); this.hooks.send(c.peer, 'media', { version: 1, id: c.id, action, ...data }); }
  #attach(c: Call): void {
    const pc = c.pc; check(pc && c.worker);
    for (const [operation, endpoints, senderId] of [
      ['encrypt', pc.getSenders(), this.hooks.localPeerId()], ['decrypt', pc.getReceivers(), c.peer],
    ] as const) for (const endpoint of endpoints) {
      const kind = endpoint.track?.kind || pc.getTransceivers().find(t => t.sender === endpoint || t.receiver === endpoint)?.receiver.track.kind;
      if (!kind || c.attached.has(endpoint)) continue;
      endpoint.transform = new RTCRtpScriptTransform(c.worker, { operation, callRoot: c.root, callId: c.id, senderId, streamId: kind, mediaKind: kind, keyEpoch: 1, currentEpoch: 1 });
      c.attached.add(endpoint);
    }
  }
  #connection(c: Call): RTCPeerConnection {
    const pc = new RTCPeerConnection(this.hooks.ice()); c.pc = pc;
    const worker = new Worker(new URL('./media-worker.js', import.meta.url), { type: 'module' }); c.worker = worker;
    worker.onerror = () => this.end(c.id, 'media_encryption_failed');
    worker.onmessage = event => { if (event.data?.type === 'media-encryption-failed') this.end(c.id, 'media_encryption_failed'); };
    // The answerer adopts the offer's transceivers; creating its own first can
    // leave capture on unnegotiated senders and produce a one-way call.
    if (!c.offer) { pc.addTransceiver('audio', { direction: 'sendrecv' }); pc.addTransceiver('video', { direction: 'sendrecv' }); }
    this.#attach(c);
    pc.onicecandidate = event => {
      if (!event.candidate) return;
      try {
        this.#valid(c); const candidate = event.candidate.toJSON();
        if (c.announced) this.#send(c, 'ice', { candidate });
        else { check(c.localCandidates.length < 64, 'media_ice_capacity'); c.localCandidates.push(candidate); }
      } catch { this.end(c.id, 'call_signaling_failed'); }
    };
    pc.ontrack = event => {
      try { this.#valid(c); this.#attach(c); c.remote.addTrack(event.track); this.#emit(c, c.state); }
      catch { event.track.stop(); this.end(c.id, 'media_encryption_failed'); }
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'connected') { try { this.#valid(c); clearTimeout(c.timer); this.#emit(c, 'connected'); } catch { this.end(c.id, 'not_authorized'); } }
      else if (['failed', 'disconnected', 'closed'].includes(pc.connectionState)) this.end(c.id, 'media_connection_lost');
    };
    return pc;
  }
  #announce(c: Call, action: string, data: object): void {
    this.#send(c, action, data); c.announced = true;
    for (const candidate of c.localCandidates.splice(0)) this.#send(c, 'ice', { candidate });
  }
  #bindTrack(c: Call, track: MediaStreamTrack): void {
    track.enabled = track.kind === 'audio' ? !c.muted : c.cameraEnabled;
    track.onended = () => {
      if (this.#calls.get(c.id) === c) this.#emit(c, c.state, `${track.kind}_input_ended`);
    };
  }
  async #capture(c: Call): Promise<void> {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: c.video });
    try {
      this.#valid(c); c.local = stream;
      for (const track of stream.getTracks()) {
        this.#bindTrack(c, track);
        const transceiver = c.pc!.getTransceivers().find(t => t.receiver.track.kind === track.kind); check(transceiver);
        transceiver.direction = 'sendrecv';
        await transceiver.sender.replaceTrack(track); this.#valid(c);
      }
      c.camera = stream.getVideoTracks()[0]; this.#attach(c);
    } catch (error) { stream.getTracks().forEach(t => t.stop()); throw error; }
  }
  async call(peer: string, options: { video?: boolean } = {}): Promise<string> {
    check(Object.keys(options).every(key => key === 'video') && (options.video === undefined || typeof options.video === 'boolean'), 'media_options');
    const c = this.#create(peer, randomId(), Boolean(options.video), crypto.getRandomValues(new Uint8Array(32)), 'ringing');
    try {
      const pc = this.#connection(c); await this.#capture(c);
      const offer = await pc.createOffer(); this.#valid(c); await pc.setLocalDescription(offer); this.#valid(c);
      this.#announce(c, 'offer', { video: c.video, root: encode(c.root), sdp: { type: 'offer', sdp: pc.localDescription!.sdp } });
      this.#emit(c, 'ringing'); return c.id;
    } catch (error) { this.end(c.id, error instanceof SdkError ? error.code : 'media_permission_or_setup_failed'); throw error; }
  }
  async accept(callId: string): Promise<void> {
    const c = this.#calls.get(callId); check(c && c.state === 'incoming' && c.offer, 'call_missing');
    try {
      this.#emit(c, 'connecting');
      this.#valid(c); const pc = c.pc || this.#connection(c); await pc.setRemoteDescription(c.offer); this.#valid(c);
      for (const transceiver of pc.getTransceivers()) transceiver.direction = 'sendrecv';
      this.#attach(c); await this.#capture(c);
      this.#attach(c); for (const candidate of c.candidates.splice(0)) await pc.addIceCandidate(candidate);
      const answer = await pc.createAnswer(); await pc.setLocalDescription(answer); this.#valid(c);
      this.#announce(c, 'answer', { sdp: { type: 'answer', sdp: pc.localDescription!.sdp } }); this.#emit(c, 'connecting');
    } catch (error) { this.end(c.id, error instanceof SdkError ? error.code : 'media_permission_or_setup_failed'); throw error; }
  }
  reject(callId: string): void { this.end(callId, 'rejected'); }
  end(callId: string, reason = 'ended'): void {
    const c = this.#calls.get(callId); if (!c) return;
    try { if (c.announced || c.offer) this.#send(c, 'end', { reason: reason.slice(0, 64) }); } catch {}
    this.#close(c, reason);
  }
  #close(c: Call, reason: string): void {
    if (this.#calls.get(c.id) !== c) return;
    this.#calls.delete(c.id); clearTimeout(c.timer);
    if (c.pc) { c.pc.onconnectionstatechange = null; c.pc.onicecandidate = null; c.pc.ontrack = null; }
    c.pc?.close(); c.worker?.terminate(); c.root.fill(0);
    c.candidates = []; c.localCandidates = []; c.offer = undefined;
    c.local?.getTracks().forEach(t => t.stop()); c.remote.getTracks().forEach(t => t.stop()); c.screen?.getTracks().forEach(t => t.stop()); c.camera?.stop();
    this.#emit(c, ['ended', 'rejected', 'peer_ended', 'cleanup'].includes(reason) ? 'ended' : 'failed', reason);
  }
  async handle(peer: string, topic: string, input: unknown): Promise<void> {
    try { await this.#handle(peer, topic, input); }
    catch (error) {
      const callId = input && typeof input === 'object' ? (input as { id?: unknown }).id : undefined;
      const c = typeof callId === 'string' ? this.#calls.get(callId) : undefined;
      if (c && c.peer === peer) this.end(c.id, error instanceof SdkError ? error.code : 'media_setup_failed');
      throw error;
    }
  }
  async #handle(peer: string, topic: string, input: unknown): Promise<void> {
    if (topic !== 'media') return;
    check(input && typeof input === 'object' && !Array.isArray(input)); const m = input as Record<string, unknown>;
    check(m.version === 1 && id(m.id) && typeof m.action === 'string'); this.hooks.active(peer);
    if (m.action === 'offer') {
      object(m, ['version', 'id', 'action', 'video', 'root', 'sdp']); check(typeof m.video === 'boolean');
      object(m.sdp, ['type', 'sdp']); check(m.sdp.type === 'offer' && typeof m.sdp.sdp === 'string' && m.sdp.sdp.length <= 12000);
      if (this.#calls.size || !mediaEncryptionSupported()) { this.hooks.send(peer, 'media', { version: 1, id: m.id, action: 'end', reason: this.#calls.size ? 'call_busy' : 'media_encryption_unavailable' }); return; }
      const c = this.#create(peer, m.id, m.video, decode(m.root, 32), 'incoming'); c.offer = m.sdp as unknown as RTCSessionDescriptionInit;
      this.#emit(c, 'incoming'); return;
    }
    const c = this.#calls.get(m.id); check(c && c.peer === peer, 'call_missing'); this.#valid(c);
    if (m.action === 'end') { object(m, ['version', 'id', 'action', 'reason']); check(typeof m.reason === 'string' && m.reason.length <= 64); this.#close(c, 'peer_ended'); return; }
    if (m.action === 'answer') {
      object(m, ['version', 'id', 'action', 'sdp']); object(m.sdp, ['type', 'sdp']); check(c.state === 'ringing' && m.sdp.type === 'answer' && typeof m.sdp.sdp === 'string' && m.sdp.sdp.length <= 12000);
      this.#emit(c, 'connecting');
      await c.pc!.setRemoteDescription(m.sdp as unknown as RTCSessionDescriptionInit); this.#valid(c); this.#attach(c);
      for (const candidate of c.candidates.splice(0)) await c.pc!.addIceCandidate(candidate); this.#emit(c, 'connecting'); return;
    }
    check(m.action === 'ice', 'media_control_invalid'); object(m, ['version', 'id', 'action', 'candidate']);
    check(m.candidate && typeof m.candidate === 'object' && !Array.isArray(m.candidate)); const candidate = m.candidate as RTCIceCandidateInit;
    check(typeof candidate.candidate === 'string' && candidate.candidate.length <= 2048 && Object.keys(candidate).every(k => ['candidate', 'sdpMid', 'sdpMLineIndex', 'usernameFragment'].includes(k)) &&
      (candidate.sdpMid == null || (typeof candidate.sdpMid === 'string' && candidate.sdpMid.length <= 64)) &&
      (candidate.usernameFragment == null || (typeof candidate.usernameFragment === 'string' && candidate.usernameFragment.length <= 256)) &&
      (candidate.sdpMLineIndex == null || (Number.isSafeInteger(candidate.sdpMLineIndex) && candidate.sdpMLineIndex >= 0 && candidate.sdpMLineIndex <= 32)));
    if (c.pc?.remoteDescription) { await c.pc.addIceCandidate(candidate); this.#valid(c); }
    else { check(c.candidates.length < 64, 'media_ice_capacity'); c.candidates.push(candidate); }
  }
  mute(callId: string, muted: boolean): void { const c = this.#calls.get(callId); check(c && typeof muted === 'boolean', 'call_missing'); this.#valid(c); c.muted = muted; c.local?.getAudioTracks().forEach(t => { t.enabled = !muted; }); }
  camera(callId: string, enabled: boolean): void { const c = this.#calls.get(callId); check(c && typeof enabled === 'boolean' && c.camera, 'camera_unavailable'); this.#valid(c); c.cameraEnabled = enabled; c.camera.enabled = enabled; }
  #change(c: Call): void { this.#valid(c); check(c.local && c.pc && !c.changing, 'media_busy'); c.changing = true; }
  async switchDevice(callId: string, kind: 'audio' | 'video', deviceId: string): Promise<void> {
    const c = this.#calls.get(callId); check(c && ['audio', 'video'].includes(kind) && typeof deviceId === 'string' && deviceId.length <= 256, 'call_missing'); this.#valid(c);
    check(!(kind === 'video' && c.screen), 'screen_active');
    this.#change(c); let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia(kind === 'audio' ? { audio: { deviceId: { exact: deviceId } }, video: false } : { video: { deviceId: { exact: deviceId } }, audio: false });
      this.#valid(c); const track = stream.getTracks()[0]; check(track);
      this.#bindTrack(c, track);
      const sender = c.pc!.getTransceivers().find(t => t.receiver.track.kind === kind)?.sender; check(sender);
      const old = sender.track; await sender.replaceTrack(track); this.#valid(c); old?.stop();
      if (old) c.local?.removeTrack(old); c.local?.addTrack(track); if (kind === 'video') { c.camera = track; c.video = true; }
      this.#emit(c, c.state);
    } catch (error) { stream?.getTracks().forEach(t => t.stop()); throw error; }
    finally { c.changing = false; }
  }
  async shareScreen(callId: string): Promise<void> {
    const c = this.#calls.get(callId); check(c && !c.screen, 'call_missing'); this.#valid(c);
    this.#change(c); let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      this.#valid(c); const track = stream.getVideoTracks()[0]; check(track); const sender = c.pc!.getTransceivers().find(t => t.receiver.track.kind === 'video')?.sender; check(sender);
      await sender.replaceTrack(track); this.#valid(c); c.screen = stream; c.video = true;
      track.onended = () => { void this.stopScreen(callId).catch(() => this.end(callId, 'screen_restore_failed')); }; this.#emit(c, c.state);
    } catch (error) { stream?.getTracks().forEach(t => t.stop()); throw error; }
    finally { c.changing = false; }
  }
  async stopScreen(callId: string): Promise<void> {
    const c = this.#calls.get(callId); check(c, 'call_missing'); this.#valid(c); if (!c.screen) return;
    this.#change(c);
    try {
    const screen = c.screen; c.screen = undefined; screen.getTracks().forEach(t => { t.onended = null; t.stop(); });
    const sender = c.pc!.getTransceivers().find(t => t.receiver.track.kind === 'video')?.sender; check(sender);
    await sender.replaceTrack(c.camera || null); this.#valid(c); this.#emit(c, c.state);
    } finally { c.changing = false; }
  }
  cleanup(peer?: string): void { for (const c of [...this.#calls.values()]) if (!peer || c.peer === peer) this.#close(c, 'cleanup'); }
}
