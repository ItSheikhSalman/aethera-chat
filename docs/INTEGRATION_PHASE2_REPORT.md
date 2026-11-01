# Phase 2 implementation report

Historical Phase 2 checkpoint. Later storage/vault work and current supported
features are recorded in [the Phase 3 report](INTEGRATION_PHASE3_REPORT.md).

Completed locally on 2026-11-01 (Asia/Karachi), Git HEAD `ccd0cb7`. Existing
Phase 1 and unrelated changes were preserved. The Phase 1 architecture/guide/
report were read and authority, HTTP/WebSocket proof, NativeWebRTCTransport,
PeerManager/V3 paths and tests inspected; authority tests were rerun before
implementation and after the shared transport work. This reports local source
and evidence, not a deployed inventory or independent security audit.

## Outcome and statuses

| Status | Deliverable |
| --- | --- |
| IMPLEMENTED / TESTED | Private strict TypeScript `@muvlk/sdk` 0.2.0, ESM/declarations/standalone browser output |
| IMPLEMENTED / TESTED | Device keys, approved enrollment/pinning, Phase 1 scope/origin/token/challenge proof |
| IMPLEMENTED / TESTED | Two real authorized browser peers, native RTCDataChannels, encrypted bidirectional text and ACKs |
| IMPLEMENTED / TESTED | Tamper/context/key rejection, duplicate/replay checks, queue/size limits, safe text and per-peer ordering |
| IMPLEMENTED / TESTED | Explicit refresh/reconnect, cancellation, control-loss/revocation/expiry direct-channel cleanup |
| IMPLEMENTED / TESTED | Standalone loopback-only GharWork-style mock booking example, no real GharWork access |
| IMPLEMENTED | Versioned encrypted-envelope/future adapter contracts and Phase 3 roadmap |
| PARTIALLY IMPLEMENTED | Browser/network support verified in desktop Chrome on loopback; other browsers/mobile/NAT deployments remain unverified |
| NOT IMPLEMENTED | Persistent keys/pins/history, local/external/hybrid adapters, offline delivery, multi-device synchronization |
| NOT IMPLEMENTED | SDK attachments/calls/screens, durable/distributed authority, independent certification or production readiness |

No deployment, npm publication, commit/push, paid resource, mandatory message
database, GharWork production change or V3 cryptographic modification was made.
Phase 3 storage implementation has not begun.

## Package and changed files

| Path under `packages/sdk/` | Responsibility |
| --- | --- |
| `package.json`, `package-lock.json`, `tsconfig.json` | Private package, pinned isolated dependencies, strict declarations |
| `src/index.ts` | Public exports |
| `src/types.ts` | Grants/devices/messages/events/options and future storage contracts |
| `src/validation.ts` | Encoding, errors, origins, identifiers and Phase 1 peer-ID derivation |
| `src/identity.ts` | Nonextractable Ed25519 signing, separate sodium encryption keys and explicit pins |
| `src/envelope.ts` | Authenticated context, boxes, sender copy, envelope/text bounds and expiry |
| `src/transport.ts` | Typed boundary to existing signaling/native engine |
| `src/signaling.ts` | Scoped token/proof join, registry checks, encrypted SDP/ICE/control and bounded incoming work |
| `src/client.ts` | Public lifecycle, text/ACK flow, replay, receipts, bounded queues and cleanup |
| `scripts/build.mjs` | Build declarations, ESM and standalone browser bundle from existing engine |
| `tests/crypto.test.mjs` | 11 crypto/config/pin/lifecycle unit groups |
| `tests/browser.mjs`, `tests/fixture.ts` | Real Chrome P2P integration/security tests and explicit test-only frame injection |
| `examples/gharwork/server.mjs` | Mock own-user backend, accepted booking session, grant/enrollment/refresh/revoke/end |
| `examples/gharwork/index.html`, `app.js`, `style.css` | Standalone own UI, safe rendering and explicit key/lifecycle controls |
| `README.md` | Build, minimal integration, implemented/unsupported capabilities |
| `docs/API.md`, `DEVICE_IDENTITY.md`, `ENCRYPTION.md` | Public contracts, key management and trust model |
| `docs/GHARWORK_EXAMPLE.md`, `TESTING.md`, `PHASE3_STORAGE.md` | Working demo instructions, evidence and future roadmap |

Additional changes:

| Path | Phase 2 change |
| --- | --- |
| `src/lib/transport/nativeWebRTC.js` | Optional ICE configuration/final-frame send callback; clear completion/deferred state; reject post-destroy connections; channel-close disconnect guard |
| `package.json` | Local SDK build/example/unit/browser scripts only; root dependencies unchanged |
| `.gitignore` | SDK output and test-build directories ignored |
| `scripts/test-room-browser.mjs` | Standard UI encrypted attachment download, exact 85,000-byte comparison and explicit result flag |
| `docs/INTEGRATION_ARCHITECTURE.md` | Actual Phase 2 implementation and future-storage boundary |
| `docs/INTEGRATION_PHASE2.md`, `INTEGRATION_PHASE2_REPORT.md` | Implementation guide and this report |
| `CONTINUE_HERE.md` | Updated latest completed-work checkpoint |

Existing dirty `.max/project-context.json`, `hpke-reference.tmp.md`, Phase 1
implementation/configuration and continuity history were retained. Evidence and
distribution remain local ignored artifacts. Nothing was reset or discarded.

Dependencies are scoped to the SDK: `libsodium-wrappers`/resolved `libsodium`
0.8.4; build-only TypeScript 7.0.2 and esbuild 0.28.2. No paid dependency/service
was introduced. Building needs the source checkout/root transport dependencies;
built output has no Muvlk UI dependency.

## Authentication and key management

The integrating backend authenticates its own users and accepted booking
membership, creates a Phase 1 session using a server-only application credential,
approves public device keys/origin, and returns a short grant plus registry.
Participant identity is derived from login rather than accepted from browser input.
The SDK verifies app/session/rendezvous/device/origin/deadlines, expected own keys,
capacity and scoped server peer-ID derivation. Approved identity tuples are pinned.

The existing `/v1` WebSocket receives participant tokens in control messages.
The SDK validates the server challenge's domain/scope/token hash/deadline and
signs its exact bytes with approved Ed25519 private key. Phase 1 enforces
socket-local single-use proof and isolation. There is no secret/token URL and
no master credential in browser code. Discovery accepts only verified devices.

Signing keys are nonextractable WebCrypto Ed25519; encryption keys are separately
generated libsodium Curve25519 bytes. Both remain client-side in memory. Pins
detect unexpected replacement within the retained client trust history; first
observation trusts the backend. Reload loses keys/pins. Changed same-slot keys
are refused by authority until explicit revoke/re-enroll and peer pin approval.
There is no durable vault, backup/recovery or automatic rotation. Destruction
wipes owned encryption bytes and drops signing references, with JS/WASM erasure
limits. Caller explicitly destroys identity on logout; client disconnect keeps
device identity for fresh authorization. See the device guide for full flow.

## WebRTC and encryption

The SDK subclasses existing SignalingClient and bundles NativeWebRTCTransport;
it does not use the existing UI or introduce another signaling server engine.
Phase 1 admits device peers; boxes carry SDP/ICE through the existing control
plane. Native RTCPeerConnection negotiates ordered reliable RTCDataChannels;
chat/ACKs never route through signaling. Custom optional ICE policy is explicit,
including fail-closed relay configuration. Public NAT/TURN testing remains needed.

Libsodium `crypto_box_easy/open_easy` provides established authenticated boxes
using Curve25519/XSalsa20-Poly1305. Fresh 24-byte random nonces accompany every
box. Inner context binds version/kind/app/session, sender/recipient participant/
device/peer, random message ID and timestamps to the outer envelope; mismatches
are rejected after integrity verification. The current sender device gets an
independent boxed copy. These are recipient-authenticated boxes, not public
sender signatures or nonrepudiation. See the encryption guide for visible metadata.

Static keys provide no forward secrecy/post-compromise security. This SDK does
not inherit standard V3's hybrid/PQ protocol claims, change V3 or claim a new
ratchet. Database-only access without private device keys cannot decrypt boxes;
developers controlling key enrollment or frontend JS can capture content/keys.
No independent security certification or production-ready E2EE claim was made.

## Messaging and lifecycle

Public API: `DeviceIdentity.generate`, `IdentityPins`, `new MuvlkClient`,
`connect`, `sendText`, `on`, `status`, `participants`, `connectedPeerIds`,
`refresh`, `reconnect`, `disconnect`, `destroy`. The
[API reference](../packages/sdk/docs/API.md) documents typed arguments/events.

`connect` resolves at signaling admission; a data channel may still be connecting.
`sendText` addresses one approved device and returns ID/sender copy/completion.
Queued means encrypted locally; sent means final frame actually drained into
RTCDataChannel; delivered requires an encrypted ACK from the intended device;
failed includes ACK timeout, queue/transport failure, disconnection or expiry.
ACK is device decryption receipt, not human reading or durable storage. Timeout
does not prove the text was never received. Rendering uses escaped text.

Limits: nonempty 16 KiB UTF-8 text; 32 KiB serialized envelope; 128 pending
messages / 1 MiB ciphertext, in addition to native 4 MiB framing queue. ACK
deadline is 15 seconds; envelope lifetime at most 60 seconds, clipped to sender
grant/session. Ordered channels preserve per-peer queue order; no total global
order, offline queue or automatic resend. Bounded replay tombstones survive
refresh in the same client; fresh clients/reload have no durable replay history.

Grant/session expiry, revocation, unexpected keys and control loss close
SDK-controlled direct channels, fail pending messages and clear sensitive
session tokens/boxes/registries. Refresh/reconnect requires fresh backend approval
and closes old channels first. Same-turn destruction/concurrent connection races
are covered, including callbacks that ignore abort signals. Explicit WebSocket closure is immediate; silent partition uses the
existing 30-second ping/10-second timeout. Already delivered content and retained
keys cannot be erased remotely, and noncompliant peers may keep other channels.

## Tests and actual evidence

| Command/check | Actual result |
| --- | --- |
| `npm.cmd --prefix packages/sdk run build` | Strict TypeScript declarations, ESM/browser output passed |
| `npm.cmd --prefix packages/sdk test` | 11 passed, 0 failed |
| `npm.cmd --prefix packages/sdk run test:browser` | Final 16 grouped checks passed, 0 failed; actual Chrome P2P, not only mocks |
| `node --test services/signaling-server/integration.test.mjs` | 64 passed, 0 failed, before/after implementation |
| `node scripts/test-integration-http.mjs` | 4 live compiled route/API/middleware groups passed |
| `npm.cmd run test:transport` | 222 passed, 0 failed, including 27 actual Chrome WebRTC assertions |
| `node src/lib/transport/tests/test_transport_stress.mjs` | 17 passed, 0 failed |
| `node src/lib/crypto/production/test_security_v3.mjs` | 315 passed, 0 failed |
| `node src/lib/crypto/production/test_admission_and_rotation.mjs` | 33 passed, 0 failed |
| `node test_peer_ratchet_flows.mjs` | 32 passed, 0 failed |
| `node scripts/test-privacy-hardening.mjs` | Privacy/storage/cookie/padded message/replay/bot/directory checks passed |
| `$env:TEST_ROOM_CALLS='1'; node scripts/test-room-privacy-browser.mjs` | Standard joining/admission/layout/password/lock/chat/file/call/screen regressions passed |
| `$env:NEXT_DIST_DIR='.next-phase1-build'; npm.cmd run build` | Full optimized production build passed: compilation, type/lint stage, static generation and traces |

SDK final proof: `artifacts/sdk-phase2-inlzpy/result.json`. Previous successful
13/16-group runs exist, but this final run follows all code/sample fixes.
Crypto unit count increased from ten to eleven after a connection-cancellation
regression was added; final results above include that test.

Authority/transport/V3 logs: `artifacts/sdk-phase2-phase1.txt`,
`artifacts/sdk-phase2-transport.txt`, `artifacts/sdk-phase2-v3.txt`.
Live API proof: `artifacts/integration-http-JK99OS/result.json`.
Standard room proof: `artifacts/room-privacy-2v2CRu/result.json` and
`artifacts/room-browser-e2ee/result.json`. The latter explicitly confirms encrypted
media and encrypted file transfer; the browser downloaded and compared all
85,000 original bytes. The final `artifacts/sdk-phase2-proof.json` gathers evidence.

Security coverage includes valid/invalid/expired/revoked grants, wrong scope/
device/origin, invalid/replayed challenge, unauthorized key replacement, real
encrypted bidirectional delivery/ACKs, text escaping/order, tamper/duplicates,
backpressure/queue/size limits, refresh, reconnection/replay, cancellation,
missing ACK, revocation and independent grant/session expiry. Server suites
exercise challenge replay and API/namespace isolation beyond browser validation.

Review found replay state originally clearing on refresh and authorization
initialization yielding before ownership was established. Both were corrected
and tested. Successfully decrypted messages now emit even if their ACK cannot
be queued; no ACK still means no delivered receipt. The sample session is created
only after provider booking acceptance. Final recorded checks have no failures.
Browser/GUI tests required explicit sandbox launch authorization; no approval was
used to deploy/publish. Earlier Phase 1 build ENOSPC failures remain documented
in its report; this Phase 2 final production build completed in the sandbox.
Final documentation links/evidence validation and `git diff --check` passed.
Production static JS contains no integration registry/control-origin variables
or device-proof server-domain string. Standard crypto, PeerManager and ChatRoom
source show no changes against current HEAD.

## Remaining security risks and unsupported work

- No independent audit or full E2EE/product security certification. First-use
  registry trust, frontend/XSS/extension/dependency/device compromise and static
  encryption-key compromise remain important trust boundaries.
- Memory-only keys/pins/replay state; loss on reload, no recovery. JS/WASM erasure
  is best effort. Revocation cannot erase delivered content or malicious copies.
- Silent partitions require heartbeat detection, browser suspension delays events,
  and real public-network/mobile robustness needs testing. Chrome loopback with
  synthetic faults/media is not Safari/Firefox/mobile/TURN production certification.
- RAM authority loses state on restart; no replica coordination, durable revocation
  or unlimited scale. Existing device capacity/full-mesh cost remains enforced.
- Existing API/UI tests cover listed behaviors, not every unrelated feature.
  Standard V3/transport/files/voice/video/screens passed their stated regressions.
- SDK media/files, persistent device storage, local/external/hybrid history,
  offline delivery and multi-device sync are not implemented or advertised as options.

## Phase 3 plan

After security review, implement a reviewed durable device vault and ciphertext
IndexedDB with account/application/conversation isolation; then authenticated
developer-owned external adapters; finally explicit hybrid sync/deduplication.
Separate historical decryption from live 60-second expiry/replay enforcement.
Review format migration, lost keys, rotation, pagination, scopes/quotas, adapter
failure and revocation. Distinguish storage ACKs from recipient delivery. Never
give database administrators participant keys or reuse developer-decryptable
archives as participant-only storage. No mandatory message database is needed.
See [the roadmap](../packages/sdk/docs/PHASE3_STORAGE.md). No Phase 3 code was added.
