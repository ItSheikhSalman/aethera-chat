# SDK API reference - 0.2.0 with Phase 4 extensions

The additive live interaction, media, attachment and recovery APIs are specified
in [PHASE4.md](PHASE4.md). Existing constructor, grant, text, delivery and storage
contracts below remain supported. These extensions require Phase 4 peers.

All public interfaces are exported from `src/index.ts`; `src/types.ts` is the
normative live contract; `storageTypes.ts` specifies persistence.
Times use Unix milliseconds. Public IDs and
origin/key encodings follow the existing Phase 1 contract.

## Device identity and pins

| Method/property | Behavior |
| --- | --- |
| `DeviceIdentity.generate(participantId, deviceId, origin)` | Asynchronously generates separate Ed25519/Curve25519 keys; returns an in-memory identity |
| `identity.enrollment` | Frozen public participant/device/origin/key metadata for backend approval |
| `identity.signProof(bytes)` | Signs bytes using nonextractable Ed25519 private key; SDK uses this for Phase 1 proof |
| `identity.box/open(...)` | Low-level libsodium operations; application messaging should use `sendText` for authorization/context/replay enforcement |
| `identity.destroy()` | Wipes owned encryption-key bytes and releases signing-key references; later key operations fail |
| `new IdentityPins()` | Trusted-registry pin set, maximum 4096 entries; a vault can persist it |
| `pins.verify(appId, approvedDevice)` | First approved tuple is pinned; later changes to either key or origin fail |
| `pins.allowReenrollment(appId, participantId, deviceId)` | Explicitly removes this device's pin after application policy approval |
| `pins.clear()` | Removes this pin store's entire trust history; do not use as automatic key-change recovery |

## Client initialization

`new MuvlkClient(options: ClientOptions)` requires `enabled: true`, `appId`,
`identity`, `signalingUrl`, `authorize`, and `fetchSession`. No global enablement
or default account is introduced. `pins` optionally shares pins between clients.

`authorize(enrollment, abortSignal)` returns `Promise<Authorization>` containing
the Phase 1 `ParticipantGrant` and matching active `SessionSnapshot`. It must
call the integrating application's authenticated backend, which owns the
application secret and business authorization. Errors deny the connection.

`fetchSession(sessionId, abortSignal)` returns `Promise<SessionSnapshot>` from
that backend. It checks the logged-in user's membership on every request.
Registry reads occur before peer discovery is accepted and when new peers join.
The client verifies scope, capacity, expected self keys and the Phase 1 peer-ID
derivation, then pins each approved device. No token appears in a URL.

`signalingUrl` must be WSS with exact `/v1`, no query/fragment/userinfo. WS is
allowed only on loopback. Device origin must equal the actual browser origin.

Optional `iceServers: RTCIceServer[]` and `iceTransportPolicy: 'all' | 'relay'`
are passed to the existing transport. Default SDK servers are empty: local LAN
testing works, public-network connectivity needs your existing STUN/TURN setup.
Relay requires explicit authenticated TURN configuration; it is never silently
downgraded. Automatic integration TURN-credential retrieval is not provided.

## Connection and cleanup

| API | Result |
| --- | --- |
| `connect(): Promise<void>` | Authorize, verify registry, connect, sign challenge, join; resolves on signaling admission |
| `status: ConnectionStatus` | Current client state |
| `participants: readonly ApprovedDevice[]` | Current approved registry, including self; approval does not mean online |
| `connectedPeerIds: readonly string[]` | Peers with an established SDK RTCDataChannel |
| `refresh(): Promise<void>` | Close old session/channels, get fresh authorization and prove possession again |
| `reconnect(): Promise<void>` | Same fresh-authorization flow after explicit disconnection/network loss |
| `disconnect(): void` | Fail pending receipts, close channels/socket, abort pending authorization, clear session state |
| `destroy(): void` | Disconnect permanently, remove listeners and replay tombstones; device identity/pin objects remain caller-owned |

States: `idle -> authorizing -> connecting -> joined -> connected`. A peer loss
can return `connected -> joined`. Local expiry gives `expired`; revocation or
session ending gives `revoked`; network/proof/validation failures give
`disconnected`; final teardown gives `destroyed`. No automatic reconnect loop.
Concurrent connects are rejected. Cancelling a connection cannot resurrect it.
The connection promise rejects on cancellation even when an application callback
ignores its abort signal; callbacks should still honor it to stop their own work.

Connection setup has a 15-second authorization/join deadline; registry requests
have 10-second deadlines. The minimum grant/session expiry is enforced using
wall-clock and monotonic checks. SDK-owned direct channels close on expiry,
revocation, control loss or unexpected registry changes. Silent partition uses
the shared 30-second ping / 10-second pong deadline; it is not detected instantly.
Browser suspension affects event timing; send/receive paths recheck expiry.

## Text messages and receipts

`sendText(recipientPeerId: string, text: string): SendReceipt` accepts one
approved recipient device, excluding self. It encrypts a recipient envelope and
a separate local sender-device copy. Select a device from `connectedPeerIds`
for immediate sending; messages to approved connecting devices have a bounded
local queue. No broadcast or cross-device synchronization is implemented.

The receipt contains `id`, `recipientPeerId`, `senderCopy`, optional
`persistence: Promise<StorageReceipt>` in persistent modes, and
`completion: Promise<DeliveryEvent>`. Completion resolves to `delivered` or
`failed`; synchronous validation errors throw `SdkError`. It does not silently
claim delivery or permanent storage.

| Status | Meaning |
| --- | --- |
| `queued` | Encrypted locally, within queue limits |
| `sent` | Last native frame handed to RTCDataChannel after backpressure drains |
| `delivered` | Authorized recipient device decrypted and acknowledged the ID in an encrypted ACK |
| `failed` | Queue/transport/authorization/disconnection/expiry failure or missing ACK |

Delivered is a device receipt, not human reading or durable persistence. ACK
timeout is 15 seconds from enqueue. A timeout cannot prove the recipient never
received the text; late ACKs are rejected after receipt cleanup. There is no
automatic live resend. Storage-mediated offline messages use the history API
below. Duplicate received envelopes do not redisplay;
the same cached ACK can be returned while the message is live.

Limits: nonempty text, 16 KiB UTF-8; complete serialized envelope, 32 KiB; 128
pending texts and 1 MiB aggregate ciphertext. JSON expansion can reject a text
below 16 KiB (for example many control characters). Underlying native transport
retains its 4 MiB framed queue limit. Each box lives at most 60 seconds and never
past sender grant/session expiry. Replay entries are bounded at 10,000, with
opaque scope/ID tombstones retained across refresh in the same client. Reload
or client destruction loses live replay state. Stored history/offline retrieval
uses the separate history API and never enters this live parser.

Ordered reliable RTCDataChannels preserve each sending peer's enqueue order.
There is no total ordering across devices, monotonic cross-session sequence or
ordering by untrusted sender timestamps. IDs use 24 random bytes. Treat received
text as data: use `textContent` or normal escaped framework interpolation.

## Events

`on<K extends keyof SdkEvents>(event, listener): () => void` returns an
unsubscribe function. Listener exceptions cannot disrupt cleanup. Register
listeners before `connect()`/`sendText()` to observe initial events.

| Event | Typed payload |
| --- | --- |
| `status` | `ConnectionStatus` |
| `participant` | `{device: ApprovedDevice, state: 'joined' | 'connected' | 'left'}` |
| `message` | `{id, text, sender, recipient, createdAt, receivedAt}` |
| `delivery` | `{id, recipientPeerId, status, reason?}` |
| `error` | Sanitized `{code, message}`; never plaintext/tokens/private keys |
| `envelope` | `{direction: 'outbound' | 'sender-copy', envelope: EncryptedEnvelopeV1}` |
| `persistence` | `StorageReceipt`; pending/local/synced/failed are separate from live delivery |
| `chat` | `ChatEvent`: typing, read, reaction, edit or delete, authenticated to the sending peer |
| `media` | `MediaEvent`: call state and local/remote/screen MediaStream references |
| `attachment` | `AttachmentEvent`: approval, progress, completion, cancellation or failure |

Devices already online when joining are available in `participants` and emit
`connected` when their channel opens. `joined` events describe later arrivals;
signaling membership does not itself establish a WebRTC channel.

Typical error codes include `not_authorized`, `key_changed`, `device_mismatch`,
`session_mismatch`, `origin_mismatch`, `grant_expired`, `queue_full`,
`message_size`, `control_lost`, `signaling_rejected`, `connection_cancelled`,
`replay`, and `unsupported_configuration`. Sodium/parser failures are sanitized
as connection/message rejection. Error codes are diagnostics, not credentials.

## Storage and history API

`storage` is optional: omitted or `{mode:'ephemeral'}` creates no history or SDK
database. Persistent config is `{mode:'local'|'external'|'hybrid',vault,
conversationId,authorize,adapter?,retentionSeconds?}`. Identity must be
`vault.identity`; supplied pins must be `vault.pins`. Local rejects an adapter;
external/hybrid require a version 2 adapter with all methods. Unsupported options
fail explicitly. See [configuration](PHASE3_STORAGE.md).

| API | Behavior |
| --- | --- |
| `DeviceVault.create(scope,password)` | Explicit new enrollment; existing marker/vault blocks replacement |
| `DeviceVault.unlock(scope,password)` | Restores original keys/pins or fails safely |
| `DeviceVault.remove(scope,'delete-local-device-and-history')` | Atomically deletes local device data and retains marker |
| `DeviceVault.reset(scope,password,'backend-revoked-device-and-approved-reenrollment')` | Explicit destructive replacement after caller's backend approval |
| `vault.identity`, `vault.pins`, `vault.scope`, `vault.unlocked` | Scoped restored identity/trust state |
| `vault.savePins()`, `vault.lock()` | Revision-checked authenticated write; lock destroys owned key references |
| `client.history` | Undefined for ephemeral; otherwise a `MessageHistory` instance |
| `history.load({cursor?,limit?,direction?,localOnly?,cachedAuthorization?})` | Decrypted messages, per-record failures and cursor; no live resend/ACK |
| `history.sync()` | Hybrid only: bounded uploads/downloads and complete pending count |
| `history.pendingCount()` | Pending encrypted retry/outbox count under valid cached authorization |
| `history.retryFailed(id)` | External memory retry using identical ID/ciphertext after fresh auth |
| `history.saveOfflineText(sessionId,peerId,text,{cachedAuthorization?})` | Encrypted storage-mediated message for approved devices; no live receipt |
| `history.deleteLocal({discardUnsynchronized?,cachedAuthorization?})` | Scoped cache deletion; refuses pending uploads by default |
| `history.deleteExternal()` | Fresh authorized deletion of own device copies |
| `history.invalidate()`, `history.close()` | Clear cached authorization/abort work; close is idempotent |
| `client.logout({removeLocalDevice?})` | Await cleanup and lock/destroy identity; optional explicit local removal |

`HistoryPage` contains `messages:HistoryMessage[]`, `failures:{id,reason}[]` and
`cursor?`. Messages include ID/text/session/time/retention/sender/intended
recipient/copy/persistence. Failure records contain no decrypted text.
`HistoryEnvelopeV1` contains ciphertext metadata; see [format](PHASE3_STORAGE.md).

The `persistence` event returns `StorageReceipt`: ID,
`status:'pending'|'local'|'synced'|'failed'`, optional inserted/attempts/reason/
localSaved. It is distinct from `delivery`. Synced acknowledges storage, not
recipient retrieval/decryption. Persistence failure receipts resolve normally;
synchronous configuration/size/authorization errors may throw.

Legacy `EncryptedPageV1`/`CiphertextStorageAdapterV1` remain declarations only.
Runtime exports additionally include `DeviceVault`, `UnlockedDeviceVault`,
`MessageHistory`, `HttpEncryptedStorageAdapter` and `storageTypes.ts` interfaces.
See [adapter](STORAGE_ADAPTER.md), [vault](DEVICE_VAULT.md),
[recovery](KEY_RECOVERY.md) and [sync/offline](HYBRID_SYNC.md).
