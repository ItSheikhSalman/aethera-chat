# SDK testing

For the current continuation, use the [Phase 4 report](../../../docs/INTEGRATION_PHASE4_REPORT.md)
and the Phase 4 commands at the end of this guide. Earlier result tables below
are historical Phase 2/3 evidence.

Run from the repository root. On Windows use `npm.cmd` if PowerShell script
execution policy blocks `npm.ps1`. Install root/signaling dependencies as usual
and SDK dependencies with `npm.cmd --prefix packages/sdk ci`. Chrome must be
installed for the real-browser suites. A sandbox may require approval to launch it.

## Commands and observed results

| Command | Actual Phase 2 result |
| --- | --- |
| `npm.cmd run sdk:build` | Strict declarations, ESM and standalone browser builds passed |
| `npm.cmd run test:sdk` | 11 tests passed, 0 failed |
| `npm.cmd run test:sdk:browser` | 16 grouped real Chrome/WebRTC checks passed, 0 failed |
| `node --test services/signaling-server/integration.test.mjs` | 64 tests passed, 0 failed; rerun before and after SDK implementation |
| `node scripts/test-integration-http.mjs` | 4 live compiled Next/API/middleware groups passed |
| `npm.cmd run test:transport` | 222 passed, 0 failed, including 27 real browser assertions |
| `node src/lib/transport/tests/test_transport_stress.mjs` | 17 passed, 0 failed |
| `node src/lib/crypto/production/test_security_v3.mjs` | 315 passed, 0 failed |
| `node src/lib/crypto/production/test_admission_and_rotation.mjs` | 33 passed, 0 failed |
| `node test_peer_ratchet_flows.mjs` | 32 passed, 0 failed |
| `node scripts/test-privacy-hardening.mjs` | Passed privacy, encryption, replay, cookie/storage/bot/directory regressions |
| `$env:TEST_ROOM_CALLS='1'; node scripts/test-room-privacy-browser.mjs` | Standard encrypted chat, 85,000-byte exact file download, admission/locks/passwords, voice/video/screens and failure cleanup passed |
| `$env:NEXT_DIST_DIR='.next-phase1-build'; npm.cmd run build` | Full optimized production build passed, including type/lint stage, routes/static generation/traces |

`test:sdk` uses Node/WebCrypto and sodium plus envelope round trips/tampering,
wrong keys/context, sender-copy decryption, distinct nonces, limits, pins,
destroyed identities and same-turn/concurrent connection cancellation. It
requires a fresh SDK build; the package test command does not build implicitly.

`test:sdk:browser` uses the local sample backend and existing signaling server.
It exercises two separate device-proved browsers with actual RTCPeerConnections,
RTCDataChannels and crypto. Fault injection controls buffering, envelope tampering,
network socket closure and dropped ACKs; it is not a simulated-only transport test.

Coverage: invalid/expired/revoked grants, foreign application/session/device/
origin, invalid challenge signatures, accepted-booking membership, key pinning,
bidirectional encrypted text/ACKs, text rendering, ordering, duplicates/context
tamper, payload/aggregate bounds, explicit refresh/reconnect, opaque replay
tombstones after reconnect, cancellation, ACK timeout, direct-channel closure on
revocation/control loss, and independent grant/session expiration.

Phase 1's real HTTP/WebSocket suite additionally tests socket-local challenge
replay, wrong allowed origins, wrong/foreign/stolen grants, unauthorized key
replacement, namespace isolation, capacity, session/application revocation and
restart invalidation. A test mutating a browser grant checks SDK validation;
authority rejection is independently exercised by that server suite.

## Evidence and limits

See `artifacts/sdk-phase2-proof.json` and
[the report](../../../docs/INTEGRATION_PHASE2_REPORT.md) for final evidence
paths. Raw transport/authority/V3 logs are retained under ignored `artifacts/`.
SDK runs each create a new `artifacts/sdk-phase2-*/result.json`. Standard UI
media/file proof is in `artifacts/room-browser-e2ee/result.json`. Results record
actual pass/failure flags; do not infer successful tests from an unfinished run.

During development, replay-cache review and immediate destruction exposed
lifecycle gaps that were fixed before the final successful reruns. The local
sample now creates authority sessions only after provider booking acceptance.
No final test failure remains in the recorded checks. No test establishes
independent security correctness or exhaustive UI/API compatibility.

Browser tests use loopback networking, desktop Chrome, fake camera/microphone
and deterministic synthetic screen media. They never capture the user's desktop.
Mobile-sized viewports verify layout only. Safari/Firefox/iOS/Android hardware,
internet TURN/NAT traversal, hostile packet loss, sustained load, dormant mobile
tabs, production TLS/proxy deployments and multi-replica behavior were not
certified. Real silent-partition heartbeat detection was source-reviewed;
fault tests close sockets explicitly rather than waiting through a 40-second
partition. SDK media/files remain absent. Phase 3 storage results supplement
this historical evidence. Standard Muvlk file/media features remain exercised.

## Phase 3 final verification

Run a fresh `npm.cmd run sdk:build`, then:

```powershell
npm.cmd run test:sdk
npm.cmd run test:sdk:browser
npm.cmd run test:sdk:storage
```

Final unit suite: 18 passed (11 existing + 4 history + 3 reference backend).
Existing real Chrome SDK suite: 16 groups passed. Phase 3 real Chrome suites:
vault 4, all modes 11, security 15, hybrid 8, demo UI 3; total 41 groups passed.
Quota/unavailable IndexedDB and interrupted responses are injected faults;
IndexedDB, WebRTC, process restart and browser network-offline operations are real.
Expired-history tests wait through actual credential expiry without changing
live crypto expiry/replay behavior.

Coverage: encrypted device/file history, refresh keys/pins, wrong keys/secrets,
corrupted records, stale vault revisions, failed-reset markers, account/conversation/
device isolation, unauthorized reads/writes, proof replay, schema/payload bounds,
idempotency/conflicts, local/external pagination, retention/deletion, interrupted
sync/restart, bounded retries and upload batches above 25, identical-ID external
retry, late logout/expired responses, key loss and explicit re-enrollment.
Ephemeral refresh confirms no SDK database or retained identity.

Regressions: Phase 1 64, V3 315, admission 33, ratchet 32, transport 222 including
27 real Chrome assertions, privacy checks, live Next API 4 groups, standard
room/chat/85,000-byte encrypted file/media/screens and full production build.
See [report](../../../docs/INTEGRATION_PHASE3_REPORT.md) and
`artifacts/sdk-phase3-proof.json` for final evidence and limitations.
# Current Phase 4 verification

See the [Phase 4 report](../../../docs/INTEGRATION_PHASE4_REPORT.md) for this
continuation's exact source/evidence and remaining live-engine/browser gaps.
After `npm.cmd run sdk:build`, root commands `test:phase4`,
`test:phase4:browser`, `test:phase4:isolation`, `test:phase4:regression` and
`test:storage-server` reproduce the grouped checks. The SDK package's
`test:phase4:browser`, `test:recovery:browser`, and `test:hardening:browser`
commands run individual Phase 4 suites. Earlier results below are historical.

