import { test } from 'node:test';
import assert from 'node:assert/strict';
import { summarizeProbe, classifyProbes } from './ice-diagnostic.mjs';

function rawProbe({ connected = false, numeric = false } = {}) {
  const candidates = [0, 1].map(i => ({
    candidate: `candidate:fixture 1 udp 123 ${numeric ? '192.0.2.' + (i + 1) : 'synthetic-' + i + '.local'} 12345 typ host`,
    sdpMid: '0', sdpMLineIndex: 0, usernameFragment: 'SYNTHETIC_PRIVATE_MARKER',
  }));
  return [0, 1].map(i => ({
    status: connected ? 'connected' : 'joined', unboxedSignals: 0, privateValue: 'SYNTHETIC_PRIVATE_MARKER',
    signals: { sent: { ICE_CANDIDATE: 1 }, received: { ICE_CANDIDATE: 1 } },
    peers: [{
      connection: connected ? 'connected' : 'new', ice: connected ? 'connected' : 'new', gathering: 'complete', signaling: 'stable',
      channels: [connected ? 'open' : 'connecting'], emitted: [candidates[i]],
      descriptions: [{ type: i ? 'offer' : 'answer', result: 'resolved', application: true, sctp: true, sdp: 'SYNTHETIC_PRIVATE_MARKER' }],
      applied: [{ candidate: candidates[1 - i], result: 'resolved' }],
      stats: connected ? [{ type: 'remote-candidate' }, { type: 'candidate-pair', state: 'succeeded', nominated: true }] : [],
    }],
  }));
}

test('ICE reports redact SDP, hostnames, numeric addresses, ports, credentials and unknown fields', () => {
  for (const numeric of [false, true]) {
    const raw = rawProbe({ numeric }); raw[0].signals.sent.UNKNOWN = 'SYNTHETIC_PRIVATE_MARKER';
    const result = summarizeProbe(raw, 'sdk', false), serialized = JSON.stringify(result);
    for (const forbidden of ['SYNTHETIC_PRIVATE_MARKER', '192.0.2.', 'synthetic-0.local', '12345', 'candidate:fixture', 'usernameFragment', 'UNKNOWN', 'privateValue']) assert(!serialized.includes(forbidden));
    assert.equal(result.sides[0].peers[0].emitted[0].addressKind, numeric ? 'ipv4' : 'mdns');
    assert.equal(result.sides[0].peers[0].applied[0].exactCandidateFromOtherPeer, true);
  }
});

test('Candidate exchange comparison checks routing fields as well as the candidate text', () => {
  const raw = rawProbe(); raw[0].peers[0].applied[0].candidate = { ...raw[0].peers[0].applied[0].candidate, sdpMid: 'different' };
  assert.equal(summarizeProbe(raw, 'sdk', false).sides[0].peers[0].applied[0].exactCandidateFromOtherPeer, false);
});

test('mDNS diagnosis requires intact SDK exchange, native reproduction and a successful numeric-host control', () => {
  const baseline = summarizeProbe(rawProbe(), 'sdk', false), native = summarizeProbe(rawProbe(), 'native', false);
  const control = summarizeProbe(rawProbe({ connected: true, numeric: true }), 'sdk', true);
  assert.equal(classifyProbes([baseline, native]), 'MDNS_CANDIDATE_RESOLUTION_SUSPECTED');
  assert.equal(classifyProbes([baseline, native, control]), 'MDNS_CANDIDATE_RESOLUTION_UNAVAILABLE');
  for (const mutate of [
    value => { value[0].sides[0].signals.received.ICE_CANDIDATE = 0; },
    value => { value[0].sides[0].unboxedSignals = 1; },
    value => { value[0].sides[0].status = 'disconnected'; },
    value => { value[1].sides[0].peers[0].applied[0].result = 'rejected'; },
    value => { value[1].sides[0].peers[0].applied[0].exactCandidateFromOtherPeer = false; },
    value => { value[1].sides[0].peers[0].remoteCandidates = 1; },
    value => { value[2].connected = false; },
  ]) {
    const probes = structuredClone([baseline, native, control]); mutate(probes);
    assert.equal(classifyProbes(probes), 'UNRESOLVED_ICE_FAILURE');
  }
  assert.equal(baseline.connected, false, 'A successful control must never make the baseline green');
});

test('A working default baseline is distinguished from incomplete or contradictory probes', () => {
  assert.equal(classifyProbes([summarizeProbe(rawProbe({ connected: true }), 'sdk', false)]), 'BASELINE_CONNECTED');
  assert.equal(classifyProbes([]), 'UNRESOLVED_ICE_FAILURE');
  assert.equal(classifyProbes([summarizeProbe(rawProbe(), 'sdk', false)]), 'UNRESOLVED_ICE_FAILURE');
});
