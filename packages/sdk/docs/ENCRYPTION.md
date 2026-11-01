# Encryption and trust model

**IMPLEMENTED / TESTED:** libsodium-wrappers 0.8.4 authenticated public-key boxes
(`crypto_box_easy` / `crypto_box_open_easy`, Curve25519, XSalsa20, Poly1305).
These are established NaCl/libsodium primitives; no custom KDF, ratchet or
cryptographic primitive was invented. SDK framing/context validation is a
separate application envelope. Standard Muvlk V3 source/protocol is unchanged.

## Authentication and transport

An authenticated application backend approves membership and both public keys.
The SDK verifies its grant, own enrollment, scoped peer-ID derivation and pinned
registry. Phase 1 then proves Ed25519 private-key possession through a socket-local,
single-use challenge. Tokens travel inside WebSocket control frames over WSS,
never URL queries. Invalid scope, origin, challenge or changed pins fail closed.

SDP/ICE are boxed between approved devices through the same signaling service;
chat and ACK content are boxed before native RTCDataChannel transport. Signaling
never relays plaintext chat. Standard native framing, reliable ordered delivery,
ICE negotiation and flow control are reused. WebSocket admission alone does
not imply that an RTCDataChannel is connected.

Authenticated boxes combine sender private and recipient public encryption
keys. The receiver opens with its private and approved sender public key.
This authenticates to the recipient under the approved-key trust model; it is
not a publicly verifiable sender signature or nonrepudiation. A recipient can
construct boxes to itself that resemble the sender. Ed25519 proof is for device
admission; this is not a signed transcript/archive protocol.

## Envelope V1

Visible fields: `version: 1`, fixed `algorithm`, `appId`, `sessionId`,
`senderPeerId`, `recipientPeerId`, random `id`, `createdAt`, `expiresAt`,
base64url `nonce` and `ciphertext`. Nonces are independent 24-byte CSPRNG values
for every recipient/sender copy and control box; private keys are never sent.

The encrypted payload repeats version, application, session, message ID,
timestamps and full sender/recipient participant/device/peer references, plus
kind (`text`, `ack`, `signal`, `control`) and body. The recipient verifies all repeated
outer fields and both device references after authenticated decryption. Thus
routing/context changes cannot pass as valid content. Unsupported algorithms,
versions, malformed encodings, tampered ciphertext/nonce and wrong keys fail.

Outer version/algorithm select the parser; they must equal the only supported
format and the encrypted inner version. Integrity is the box's Poly1305 tag;
no additional unkeyed hash is advertised as authentication. Box/key agreement
failures are surfaced without plaintext/private-key logs.

The sender also produces a box addressed to its own device with the same logical
message ID and its own recipient context. Other authorized sender devices may
be addressed individually through the same per-device mechanism; automatic
copy fan-out across extra devices is **NOT IMPLEMENTED**. Phase 3 stores separate
history copies for the actual sender and intended recipient and synchronizes
that enrolled device's hybrid cache; it does not migrate encryption keys.

Replay prevention checks live expiry, scope, kind, sender and message ID.
Duplicate text does not emit again, and a cached encrypted ACK may be resent.
Bounded opaque tombstones survive refresh/reconnect within a client; session
tokens, ciphertext caches and registries clear. Tombstones vanish on destruction
or reload. Phase 3 history has separate authorization/retention/deduplication;
it never bypasses live expiry or reinjects history into live transport.

## Metadata and confidentiality limits

The Phase 3 storage provider sees the history envelope's application/conversation/session,
opaque peer/device references, ID, algorithm, timestamps, expiry, size, nonce
and ciphertext. Adapter scope also reveals account/conversation/device routing
to that adapter. History also exposes approved sender/recipient/target public
device tuples; message content stays inside the box. Registries map these
identities to users. This is not anonymity.
Ciphertext size and timing remain visible; no message padding is added here.

The signaling authority sees application membership, public keys, origins,
peer routing, IPs, timing and encrypted signaling. Direct WebRTC exposes peer
network information unless a configured existing TURN relay policy is used.
TLS protects credentials/control traffic to the authority; data boxes add
client-side confidentiality/integrity between approved devices.

Static recipient-key encryption has **no forward secrecy or post-compromise
security**. Compromise of either applicable long-term private encryption key
can expose recorded boxes under that pair. Session expiry, random nonces,
separate Ed25519 keys and encrypted sender copies do not change this property.
No Signal/MLS compatibility, V3 post-quantum properties or independent security
certification is claimed for this SDK.

The application controls key enrollment and delivered frontend JavaScript.
It can approve malicious initial keys or deliver JS that captures plaintext/keys.
Pins detect subsequent unexpected replacement within the retained trust state;
they cannot prevent first-use authority deception. XSS, compromised dependencies,
extensions or device compromise can capture content. An administrator who has
only ciphertext database access and no device keys cannot use the database to
decrypt these boxes, but an administrator also controlling frontend delivery
has a materially stronger position. Do not market this as technical inability
of the integrating developer to read content.

Revocation and control loss close compliant SDK channels, stop sends and clear
session state. They cannot erase prior content, force malicious peers to forget
keys, or kill channels managed outside this SDK. Silent network partition takes
the heartbeat deadline to detect. Authority is RAM-only and restart invalidates
all grants; multiple replicas and durable revocation are absent.

The [history format](PHASE3_STORAGE.md) repeats all routing/identity/time context
inside authenticated ciphertext. Live `EncryptedEnvelopeV1` and V3 are unchanged.
The [vault](DEVICE_VAULT.md) password-wraps encryption keys/pins with established
PBKDF2/AES-GCM while storing a nonextractable signing CryptoKey directly.

Tests verify concrete round trips, context/tamper rejection, device proof,
replay behavior and cleanup. No independent audit, mobile/public-network
certification or production-readiness claim has been made.

Phase 4 control envelopes carry live chat mutations, attachment metadata/chunks
and media negotiation. They never enter text history. Attachments use the same
authenticated boxes for each ordered chunk; a final SHA-256 digest checks the
assembled file, supplementing authenticated encryption. Calls reuse the existing
standard media AES-GCM frame transform in a dedicated worker. A random call root
is exchanged only inside an authenticated box, and sender/kind/call separation,
counters and replay checks remain those of the unchanged shared implementation.
No new media cipher or V3 protocol revision is introduced. A recorded call-root
box can be exposed by later compromise of the static device encryption key.
