# Current integration architecture

This describes the local implementation after Phase 4 continuation. It is not an
inventory or certification of deployed infrastructure. All packages remain private.

```mermaid
flowchart LR
  A[Authenticated developer backend] -->|server credential and scoped grants| S[Optional signaling authority]
  B[Direct browser SDK] -->|device proof over WSS| S
  C[Authorized peer SDK] -->|device proof over WSS| S
  B <-->|boxed text and controls; encrypted media| C
  B -->|ciphertext plus scoped authorization| D[Developer storage HTTP boundary]
  D --> P[Optional PostgreSQL or MongoDB]
  B --> L[Optional encrypted IndexedDB vault and outbox]
  H[Parent application] -->|one-use launch and lifecycle only| I[Independently controlled isolated interface]
  I -->|independent login and device approval| A
  I -->|SDK inside isolated origin| S
```

## Standard Muvlk

The Next.js website, public room APIs, host controls, PeerManager, standard
attachments/calls/screens and native transport remain in place. Standard V3
cryptographic sources and wire formats were not modified by this continuation.
No mandatory integration account, database or external storage is introduced.
Existing optional encrypted metadata storage behavior is unchanged.

## Optional control plane

Phase 1 remains the authority: operator-approved applications, server credential
hashes, exact browser origins, short-lived device grants, Ed25519 possession,
namespaced sessions and explicit revocation. Next forwards server requests;
it does not create a second authority. Session state remains bounded RAM, with
restart invalidation and no multi-replica coordination. Signaling routes encrypted
SDP/ICE/control metadata, not application file/text payloads.

## Direct SDK data plane

`packages/sdk` bundles the existing native WebRTC transport. The client validates
authorization, scoped peer derivation and approved key pins. Text and ACKs retain
their Phase 2 contract. New control envelopes carry typing/read/reactions/edits,
media negotiation and attachment transfers, protected by the same established
libsodium boxes and live replay/expiry checks. Controls have separate bounded
queues and do not enter message history. Media's worker reuses standard Muvlk's
frame encryption and sender counter allocator; no new cipher/protocol is invented.

Ephemeral remains default. Local retains ciphertext in IndexedDB; External uses
the developer backend; Hybrid adds encrypted local cache/outbox. Separate history
authorization and envelopes permit retained history without weakening live
expiry or revocation. Synchronization is bounded, idempotent, checkpointed and
serialized across tabs when native Web Locks exist. It is not guaranteed delivery.

The direct integrating application's JavaScript can access plaintext and use
unlocked keys. Pinning is first-use trust in an approved registry, not key
transparency. Static SDK boxes do not acquire V3's advertised algorithms and do
not provide forward secrecy or post-compromise security.

## Persistence and recovery

The preferred `packages/storage-server` provides an authenticated Request/Response
boundary and injected PostgreSQL/MongoDB reference drivers. Transactional writes,
scoped deletion cutoffs, retention and insertion cursors are separate from
encryption. The backend verifies authority and schema; intended devices verify
cryptographic contents. DB credentials and cursor HMAC keys never enter clients.
Earlier SDK adapter prototypes remain preserved but are not the recommended path.

The vault holds a nonextractable Ed25519 signing CryptoKey and password-wrapped
Curve25519 encryption bytes/pins. Encrypted backup restore preserves encryption
identity/history recognition while generating a new signing key. Backend
revocation and re-enrollment remain mandatory independent business decisions.
Cross-tab lock closes cooperating clients but cannot recall copied content.

## Isolated interface

`packages/isolated-interface` is a distinct trust choice. Its origin must be
independently controlled, on a different hostname, with independent authentication
and an approved device enrollment flow. Its frame owns plaintext, composer,
vault/password input and SDK; the parent receives lifecycle status only.
The existing bridge, exact origins/source/sequence checks, restrictive CSP,
Trusted Types and denied capabilities remain. Only text and Ephemeral/Local
UI are implemented. SDK media/files/recovery are not exposed to the parent.

## Compatibility and future portal

Existing Phase 1 HTTP/WS contracts and Phase 2/3 SDK entry points remain available.
The new APIs are additive and require upgraded peers for the corresponding
feature. No implicit media/storage downgrade is used. All packages are local;
the SDK remains private version 0.2.0 and has not been published.

The future website portal should source its content from the
[Phase 4 guide](INTEGRATION_PHASE4.md), [SDK API](../packages/sdk/docs/API.md),
[Phase 4 API additions](../packages/sdk/docs/PHASE4.md),
[report](INTEGRATION_PHASE4_REPORT.md) and [gaps](INTEGRATION_REMAINING_GAPS.md).
Do not turn partial support into production claims. No portal redesign belongs
to this implementation, and no actual GharWork repository was accessed.
