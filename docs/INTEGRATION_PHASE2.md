# Muvlk Developer Integration - Phase 2

This is the historical Phase 2 completion guide. Phase 3 now adds opt-in storage
and a persistent vault; see [current Phase 3](INTEGRATION_PHASE3.md).

**IMPLEMENTED / TESTED:** a separate private TypeScript browser SDK establishes
authorized, authenticated client-side encrypted real-time text messaging through
the existing Phase 1 authority/signaling and native WebRTC implementation.
Two independent Chrome devices exchange messages and encrypted delivery ACKs.
The integrating application supplies its own UI; no iframe/redirect is required.

Phase 2 was completed locally on 2026-11-01 against HEAD `ccd0cb7`, preserving
existing uncommitted Phase 1 and unrelated work. Integration remains optional
and disabled by default. Nothing was committed, pushed, published or deployed.
No real GharWork files, paid services or mandatory message database were added.

## Local Development: reading and running

- [SDK README](../packages/sdk/README.md): build/use the private `@muvlk/sdk` package.
- [API reference](../packages/sdk/docs/API.md): strict public options, lifecycle,
  messages, receipts, events, errors and bounds.
- [Device guide](../packages/sdk/docs/DEVICE_IDENTITY.md): separate signing/
  encryption keys, approval/pinning, loss and explicit re-enrollment.
- [Encryption model](../packages/sdk/docs/ENCRYPTION.md): libsodium boxes,
  authenticated context and trust/security limits.
- [Standalone example](../packages/sdk/docs/GHARWORK_EXAMPLE.md): mock booking
  backend, own frontend, two-browser demo and revocation/expiry.
- [Testing](../packages/sdk/docs/TESTING.md) and
  [implementation report](INTEGRATION_PHASE2_REPORT.md): actual results/evidence.
- [Storage roadmap](../packages/sdk/docs/PHASE3_STORAGE.md): interfaces implemented;
  local/external/hybrid persistence and synchronization remain future work.

```powershell
npm.cmd --prefix packages/sdk ci
npm.cmd run sdk:build
npm.cmd run test:sdk
npm.cmd run test:sdk:browser
npm.cmd run sdk:example
```

Open `http://127.0.0.1:3042` in two separate profiles. Log in as customer/provider,
provider accepts the booking, then both connect and send. The SDK waits for real
data channels; delivery requires an encrypted recipient ACK. See the example
guide for refresh, revocation, expiration and key-loss steps.

## Integration path

```text
Own application UI -- authenticated HTTPS --> own booking backend
       |                                      |
       | public device enrollment             | server-only application secret
       | short participant grant              v
       |                           Existing Phase 1 authority (RAM)
       |                                      |
       +-- token + Ed25519 proof --> existing /v1 signaling
       |                                  encrypted SDP/ICE
       +=========== native RTCDataChannel =========== other device SDK
                         boxed text / ACKs
```

The backend fixes user identity from its own login and verifies accepted booking
membership. It creates/retrieves the Phase 1 session, approves both public keys
and origin, and returns `{grant, session}` to the device. Master credentials
stay server-side. The SDK verifies grant/registry/self keys, derives the expected
server peer ID, pins approved device identities and signs the exact Phase 1
socket challenge. No Phase 1 authentication checks or API contracts were weakened.

The SDK subclasses the existing signaling client to add grant/proof and encrypted
control envelopes. It bundles/imports the existing native WebRTC implementation
rather than copying it or introducing a second transport. PeerManager/UI and
standard V3 messages retain their existing path. Only optional ICE configuration,
final-frame sent callback and cleanup guards were added to the shared transport.

## Implemented security and messaging

- Memory-only, independent Ed25519 and Curve25519 device keys. Signing private
  key is nonextractable WebCrypto; sodium encryption bytes are private to the
  identity object and wiped on explicit destruction, with JS erasure limitations.
- Backend-approved registry and pins; unexpected key/origin substitution fails.
  Explicit revocation/re-enrollment is required for replacement. First enrollment
  trusts the application; a public key is not user authentication.
- Libsodium authenticated boxes with fresh random 24-byte nonce and inner context
  binding application/session, sender/recipient participant/device, ID, kind,
  version and timestamps. Text, ACKs and signaling are encrypted on-device.
  There is a separate box for the actual sender device.
- Unique IDs, bounded replay/duplicate state, safe-text example, reliable per-peer
  ordering, text/envelope/pending queue limits and transport backpressure.
- Accurate queued/sent/delivered/failed events; 15-second ACK deadline, no claim
  of permanent storage or human read receipts. Failures may have uncertain delivery.
- Explicit fresh-authorization refresh/reconnect, no uncontrolled retries;
  fail-closed expiry/revocation/control-loss shutdown of SDK-owned direct channels.
  Pending authorization is abortable and cannot resurrect destroyed connections.
- Future typed, versioned ciphertext adapter and scope contracts; no storage
  configuration accepted until implemented. Ephemeral is the sole runtime path.

## Release and trust boundaries

**PARTIALLY IMPLEMENTED:** browser/network compatibility, demonstrated on desktop
Chrome loopback; mobile hardware, other browsers and public TURN networks are
unverified. Static boxes do not provide forward secrecy/post-compromise security.
The SDK protocol is separate from standard V3 and has no post-quantum claim.

**NOT IMPLEMENTED:** persistent device keys/pins, local/external/hybrid history,
offline delivery, multi-device sync, SDK files/voice/video/screens, distributed
or durable integration authority, independent audit or production certification.
Standard Muvlk files/calls/screens continue working and have regression evidence.

The operator must enable the existing [Phase 1 configuration](INTEGRATION_PHASE1.md),
use HTTPS/WSS/exact origins and keep authority/control traffic on the same
long-running process. Process restart invalidates RAM sessions. Existing room
capacity applies (default ten devices, configured smaller sample limit eight);
full mesh is quadratic and no unlimited-scale guarantee was made.

Developers controlling enrollment or frontend delivery can capture plaintext/
keys. Storage-only administrators do not receive device private keys, but this
does not neutralize frontend control. Revocation cannot erase delivered content
or force malicious peers to forget. Silent partitions need heartbeat detection;
closing a socket is not the sole mechanism for grant/session expiration.
Detailed limits and test gaps are in the report. Phase 3 has not started.
