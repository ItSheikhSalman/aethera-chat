import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { startExample } from '../examples/gharwork/server.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const signalTypes = ['ROOM_JOIN', 'PEER_LIST', 'OFFER', 'ANSWER', 'ICE_CANDIDATE', 'ICE_COMPLETE'];
const select = (value, allowed) => allowed.includes(value) ? value : 'unknown';
const count = value => Number.isSafeInteger(value) && value >= 0 ? value : 0;
const candidateKey = value => JSON.stringify([value?.candidate, value?.sdpMid ?? null, value?.sdpMLineIndex ?? null, value?.usernameFragment ?? null]);

function candidateSummary(value) {
  const words = String(value?.candidate || '').split(' '), address = words[4] || '';
  return {
    type: select(words[7], ['host', 'srflx', 'prflx', 'relay']),
    protocol: select(words[2]?.toLowerCase(), ['udp', 'tcp']),
    addressKind: address.endsWith('.local') ? 'mdns' : address.includes(':') ? 'ipv6' : /^\d+\.\d+\.\d+\.\d+$/.test(address) ? 'ipv4' : 'other',
  };
}

// Raw candidates stay in this process only to compare both ends of the exchange.
// No SDP, address, port, ICE credential, peer ID, cookie or grant is persisted.
export function summarizeProbe(raw, mode, mediaPermissions) {
  const emitted = raw.map(side => side.peers.flatMap(peer => peer.emitted.map(candidateKey)));
  const sides = raw.map((side, index) => ({
    status: select(side.status, ['joined', 'connected', 'connecting', 'disconnected', 'revoked', 'expired']),
    signals: Object.fromEntries(['sent', 'received'].map(direction => [direction,
      Object.fromEntries(signalTypes.map(type => [type, count(side.signals?.[direction]?.[type])]))])),
    unboxedSignals: count(side.unboxedSignals),
    peers: side.peers.map(peer => ({
      connection: select(peer.connection, ['new', 'connecting', 'connected', 'disconnected', 'failed', 'closed']),
      ice: select(peer.ice, ['new', 'checking', 'connected', 'completed', 'disconnected', 'failed', 'closed']),
      gathering: select(peer.gathering, ['new', 'gathering', 'complete']),
      signaling: select(peer.signaling, ['stable', 'have-local-offer', 'have-remote-offer', 'closed']),
      channels: peer.channels.map(state => select(state, ['connecting', 'open', 'closing', 'closed'])),
      descriptions: peer.descriptions.map(description => ({
        type: select(description.type, ['offer', 'answer', 'rollback', 'pranswer']),
        result: select(description.result, ['pending', 'resolved', 'rejected']),
        application: description.application === true, sctp: description.sctp === true,
      })),
      emitted: peer.emitted.map(candidateSummary),
      applied: peer.applied.map(entry => ({
        ...candidateSummary(entry.candidate), result: select(entry.result, ['pending', 'resolved', 'rejected']),
        exactCandidateFromOtherPeer: emitted[1 - index].includes(candidateKey(entry.candidate)),
      })),
      remoteCandidates: peer.stats.filter(stat => stat.type === 'remote-candidate').length,
      selectedPairs: peer.stats.filter(stat => stat.type === 'candidate-pair' && stat.nominated && stat.state === 'succeeded').length,
    })),
  }));
  return { mode, mediaPermissions, connected: sides.length === 2 && sides.every(side => side.peers.some(peer => peer.channels.includes('open'))), sides };
}

function unresolvedMdns(probe) {
  return probe && !probe.connected && probe.sides.length === 2 && probe.sides.every((side, index) =>
    side.peers.length === 1 && side.peers.every(peer =>
      peer.gathering === 'complete' && peer.signaling === 'stable' &&
      peer.descriptions.some(description => description.result === 'resolved' && description.application && description.sctp) &&
      peer.emitted.length > 0 && peer.emitted.every(candidate => candidate.addressKind === 'mdns') &&
      peer.applied.length === probe.sides[1 - index].peers.flatMap(other => other.emitted).length &&
      peer.applied.length > 0 && peer.applied.every(candidate => candidate.result === 'resolved' && candidate.exactCandidateFromOtherPeer) &&
      peer.remoteCandidates === 0 && peer.selectedPairs === 0));
}

export function classifyProbes(probes) {
  const baseline = probes.find(probe => probe.mode === 'sdk' && !probe.mediaPermissions);
  const native = probes.find(probe => probe.mode === 'native');
  const control = probes.find(probe => probe.mode === 'sdk' && probe.mediaPermissions);
  if (baseline?.connected) return 'BASELINE_CONNECTED';
  const exchanged = baseline?.sides.every((side, index) => side.status === 'joined' && side.unboxedSignals === 0 &&
    side.signals.received.ICE_CANDIDATE === baseline.sides[1 - index].signals.sent.ICE_CANDIDATE &&
    side.signals.sent.ICE_CANDIDATE > 0);
  if (exchanged && unresolvedMdns(baseline) && unresolvedMdns(native)) {
    if (control?.connected && control.sides.every(side => side.peers.some(peer =>
      peer.selectedPairs > 0 && peer.emitted.some(candidate => ['ipv4', 'ipv6'].includes(candidate.addressKind))))) {
      return 'MDNS_CANDIDATE_RESOLUTION_UNAVAILABLE';
    }
    if (!control) return 'MDNS_CANDIDATE_RESOLUTION_SUSPECTED';
  }
  return 'UNRESOLVED_ICE_FAILURE';
}

function installTrace() {
  const Native = window.RTCPeerConnection, Socket = window.WebSocket;
  window.iceTrace = { peers: [], signals: { sent: {}, received: {} }, unboxedSignals: 0 };
  window.RTCPeerConnection = class extends Native {
    constructor(...args) {
      super(...args);
      this.observed = { emitted: [], applied: [], channels: [], descriptions: [] };
      window.iceTrace.peers.push(this);
      this.addEventListener('icecandidate', event => { if (event.candidate) this.observed.emitted.push(event.candidate.toJSON()); });
      this.addEventListener('datachannel', event => this.observed.channels.push(event.channel));
    }
    createDataChannel(...args) { const channel = super.createDataChannel(...args); this.observed.channels.push(channel); return channel; }
    async addIceCandidate(candidate) {
      const entry = { candidate: JSON.parse(JSON.stringify(candidate)), result: 'pending' };
      this.observed.applied.push(entry);
      try { const result = await super.addIceCandidate(candidate); entry.result = 'resolved'; return result; }
      catch (error) { entry.result = 'rejected'; throw error; }
    }
    async setRemoteDescription(description) {
      const entry = { type: description.type, result: 'pending', application: /^m=application /m.test(description.sdp || ''), sctp: /^a=sctp-port:/m.test(description.sdp || '') };
      this.observed.descriptions.push(entry);
      try { await super.setRemoteDescription(description); entry.result = 'resolved'; }
      catch (error) { entry.result = 'rejected'; throw error; }
    }
  };
  const record = (direction, bytes) => {
    try {
      const message = JSON.parse(bytes);
      if (!['ROOM_JOIN', 'PEER_LIST', 'OFFER', 'ANSWER', 'ICE_CANDIDATE', 'ICE_COMPLETE'].includes(message.type)) return;
      const counters = window.iceTrace.signals[direction]; counters[message.type] = (counters[message.type] || 0) + 1;
      if (['OFFER', 'ANSWER', 'ICE_CANDIDATE'].includes(message.type) && (!message.box || typeof message.box !== 'object')) window.iceTrace.unboxedSignals++;
    } catch { /* Binary/unrelated WebSocket traffic is not captured. */ }
  };
  window.WebSocket = class extends Socket {
    constructor(...args) { super(...args); this.addEventListener('message', event => record('received', event.data)); }
    send(data) { record('sent', data); return super.send(data); }
  };
}

export async function probeIce(mode, mediaPermissions = false) {
  if (!['sdk', 'native'].includes(mode) || (mediaPermissions && mode !== 'sdk')) throw new Error('Invalid diagnostic mode');
  const example = await startExample({ ttlSeconds: 300, grantTtlSeconds: 120 });
  let browser;
  const contexts = [], pages = [];
  try {
    browser = await chromium.launch({ channel: 'chrome', headless: true,
      ...(mediaPermissions ? { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] } : {}) });
    for (const role of ['customer', 'provider']) {
      const context = await browser.newContext(mediaPermissions ? { permissions: ['camera', 'microphone'] } : {});
      contexts.push(context); await context.addInitScript(installTrace);
      const page = await context.newPage(); pages.push(page); await page.goto(example.origin);
      if (mode === 'native') await page.evaluate(() => { window.nativePeer = new RTCPeerConnection({ iceServers: [], bundlePolicy: 'max-bundle' }); });
      else await page.evaluate(async role => {
        const sdk = await import('/sdk.js');
        const api = async (url, body, signal) => {
          const response = await fetch(url, { method: body === undefined ? 'GET' : 'POST', headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body), signal });
          if (!response.ok) throw new Error('Local API refused'); return response.json();
        };
        const user = await api('/api/login', { user: role }), identity = await sdk.DeviceIdentity.generate(user.participantId, 'phone', location.origin);
        const client = new sdk.MuvlkClient({ enabled: true, appId: user.appId, signalingUrl: user.signalingUrl, identity, iceServers: [],
          authorize: (enrollment, signal) => api('/api/authorize', enrollment, signal), fetchSession: (_id, signal) => api('/api/session', undefined, signal) });
        window.sdkProbe = { api, client };
      }, role);
    }
    if (mode === 'sdk') {
      await pages[1].evaluate(() => sdkProbe.api('/api/accept', {}));
      for (const page of pages) await page.evaluate(() => sdkProbe.client.connect());
    } else {
      const offer = await pages[0].evaluate(async () => { nativePeer.createDataChannel('synthetic-only'); await nativePeer.setLocalDescription(await nativePeer.createOffer()); return nativePeer.localDescription.toJSON(); });
      const answer = await pages[1].evaluate(async offer => { await nativePeer.setRemoteDescription(offer); await nativePeer.setLocalDescription(await nativePeer.createAnswer()); return nativePeer.localDescription.toJSON(); }, offer);
      await pages[0].evaluate(answer => nativePeer.setRemoteDescription(answer), answer);
    }
    const sent = [0, 0], deadline = Date.now() + 17000;
    while (Date.now() < deadline) {
      if (mode === 'native') for (let i = 0; i < 2; i++) {
        const candidates = await pages[i].evaluate(() => nativePeer.observed.emitted);
        for (const candidate of candidates.slice(sent[i])) await pages[1 - i].evaluate(candidate => { void nativePeer.addIceCandidate(candidate).catch(() => {}); }, candidate);
        sent[i] = candidates.length;
      }
      if ((await Promise.all(pages.map(page => page.evaluate(() => iceTrace.peers.some(peer => peer.observed.channels.some(channel => channel.readyState === 'open')))))).every(Boolean)) break;
      await new Promise(resolve => setTimeout(resolve, 200));
    }
    const raw = await Promise.all(pages.map(page => page.evaluate(async () => ({
      status: window.sdkProbe?.client.status, signals: iceTrace.signals, unboxedSignals: iceTrace.unboxedSignals,
      peers: await Promise.all(iceTrace.peers.map(async peer => ({
        connection: peer.connectionState, ice: peer.iceConnectionState, signaling: peer.signalingState, gathering: peer.iceGatheringState,
        channels: peer.observed.channels.map(channel => channel.readyState), descriptions: peer.observed.descriptions,
        emitted: peer.observed.emitted, applied: peer.observed.applied,
        stats: Array.from((await peer.getStats()).values()).filter(stat => ['candidate-pair', 'remote-candidate'].includes(stat.type)).map(stat => ({ type: stat.type, state: stat.state, nominated: stat.nominated })),
      }))),
    }))));
    return { ...summarizeProbe(raw, mode, mediaPermissions), browser: browser.version() };
  } finally {
    for (const context of contexts) await context.close().catch(() => {});
    await browser?.close(); await example.close();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let stage = 'arguments';
  try {
    if (process.argv.slice(2).some(arg => arg !== '--compare-media') || process.argv.length > 3) throw new Error();
    await fs.mkdir(path.join(root, 'artifacts'), { recursive: true });
    const output = await fs.mkdtemp(path.join(root, 'artifacts', 'sdk-ice-diagnostic-')), probes = [];
    for (const [mode, permissions] of [['sdk', false], ['native', false], ...(process.argv.includes('--compare-media') ? [['sdk', true]] : [])]) {
      stage = mode + (permissions ? '-synthetic-media-permissions' : '-baseline');
      probes.push(await probeIce(mode, permissions));
      await fs.writeFile(path.join(output, 'result.json'), JSON.stringify({ complete: false, probes }, null, 2));
      console.log(JSON.stringify({ stage, connected: probes.at(-1).connected }));
    }
    const result = { complete: true, baselinePassed: probes[0].connected, category: classifyProbes(probes), platform: process.platform, node: process.version, probes };
    await fs.writeFile(path.join(output, 'result.json'), JSON.stringify(result, null, 2));
    console.log(JSON.stringify({ baselinePassed: result.baselinePassed, category: result.category, artifactDirectory: path.relative(root, output) }));
    process.exitCode = result.baselinePassed ? 0 : 1;
  } catch { console.error(JSON.stringify({ stage, category: 'ICE_DIAGNOSTIC_INCOMPLETE' })); process.exitCode = 2; }
}
