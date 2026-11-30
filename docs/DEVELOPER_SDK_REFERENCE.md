# Developer SDK reference

Generated from the package guide and built declarations.

The additive live interaction, media, attachment and recovery APIs are specified
in [PHASE4.md](/docs/messaging). Existing constructor, grant, text, delivery and storage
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
fail explicitly. See [configuration](/docs/storage).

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
`HistoryEnvelopeV1` contains ciphertext metadata; see [format](/docs/storage).

The `persistence` event returns `StorageReceipt`: ID,
`status:'pending'|'local'|'synced'|'failed'`, optional inserted/attempts/reason/
localSaved. It is distinct from `delivery`. Synced acknowledges storage, not
recipient retrieval/decryption. Persistence failure receipts resolve normally;
synchronous configuration/size/authorization errors may throw.

Legacy `EncryptedPageV1`/`CiphertextStorageAdapterV1` remain declarations only.
Runtime exports additionally include `DeviceVault`, `UnlockedDeviceVault`,
`MessageHistory`, `HttpEncryptedStorageAdapter` and `storageTypes.ts` interfaces.
See [adapter](/docs/storage), [vault](/docs/recovery),
[recovery](/docs/recovery) and [sync/offline](/docs/storage).

## Generated signatures

These declarations are generated by the SDK TypeScript build. Import through @muvlk/sdk; internal hooks shown as type dependencies are not application entry points. Let MuvlkClient own its controllers and receive paths. Legacy V1 storage declarations do not implement the current V2 adapter.

### index declarations

```typescript
export { MuvlkClient } from './client.js';
export { DeviceIdentity, IdentityPins } from './identity.js';
export { SdkError } from './validation.js';
export { TEXT_MAX_BYTES, ENVELOPE_MAX_BYTES } from './envelope.js';
export type * from './types.js';
export { DeviceVault, UnlockedDeviceVault } from './vault.js';
export type * from './storageTypes.js';
export { MessageHistory } from './history.js';
export { HttpEncryptedStorageAdapter } from './httpStorage.js';
export { MediaCalls, mediaEncryptionSupported } from './media.js';
export type * from './mediaTypes.js';
export { AttachmentTransfers, ATTACHMENT_MAX_BYTES, ATTACHMENT_CHUNK_BYTES } from './attachments.js';
export type * from './attachmentTypes.js';
export { MessageInteractions } from './interactions.js';
export { deviceFingerprint, BACKUP_MAX_BYTES } from './recovery.js';
export type { EncryptedDeviceBackupV1 } from './recovery.js';
```

### client declarations

```typescript
import { MessageHistory } from './history.js';
import { MediaCalls } from './media.js';
import { AttachmentTransfers } from './attachments.js';
import { MessageInteractions } from './interactions.js';
import type { ApprovedDevice, ClientOptions, ConnectionStatus, SdkEvents, SendReceipt } from './types.js';
export declare class MuvlkClient {
    readonly history: MessageHistory | undefined;
    readonly media: MediaCalls;
    readonly attachments: AttachmentTransfers;
    readonly interactions: MessageInteractions;
    constructor(options: ClientOptions);
    get status(): ConnectionStatus;
    get participants(): readonly ApprovedDevice[];
    get connectedPeerIds(): readonly string[];
    on<K extends keyof SdkEvents>(event: K, listener: (value: SdkEvents[K]) => void): () => void;
    connect(): Promise<void>;
    reconnect(): Promise<void>;
    refresh(): Promise<void>;
    disconnect(): void;
    destroy(): void;
    logout(options?: {
        removeLocalDevice?: 'delete-local-device-and-history';
    }): Promise<void>;
    sendText(recipientPeerId: string, text: string): SendReceipt;
}
```

### types declarations

```typescript
export type ConnectionStatus = 'idle' | 'authorizing' | 'connecting' | 'joined' | 'connected' | 'disconnected' | 'expired' | 'revoked' | 'destroyed';
export type MessageStatus = 'queued' | 'sent' | 'delivered' | 'failed';
export interface DeviceReference {
    participantId: string;
    deviceId: string;
    peerId: string;
}
export interface Enrollment {
    participantId: string;
    deviceId: string;
    origin: string;
    authenticationPublicKey: string;
    encryptionPublicKey: string;
}
export interface ApprovedDevice extends Enrollment {
    peerId: string;
}
export interface ParticipantGrant extends DeviceReference {
    appId: string;
    sessionId: string;
    rendezvousId: string;
    origin: string;
    token: string;
    expiresAt: number;
    sessionExpiresAt: number;
    operations: ('signaling:join' | 'signaling:send' | 'turn:credentials')[];
}
export interface SessionSnapshot {
    appId: string;
    sessionId: string;
    rendezvousId: string;
    state: 'active' | 'expired' | 'revoked' | 'ended';
    createdAt: number;
    expiresAt: number;
    maxParticipants: number;
    devices: ApprovedDevice[];
}
export interface Authorization {
    grant: ParticipantGrant;
    session: SessionSnapshot;
}
export interface EncryptedEnvelopeV1 {
    version: 1;
    algorithm: 'crypto_box_curve25519xsalsa20poly1305';
    appId: string;
    sessionId: string;
    senderPeerId: string;
    recipientPeerId: string;
    id: string;
    createdAt: number;
    expiresAt: number;
    nonce: string;
    ciphertext: string;
}
export interface ReceivedMessage {
    id: string;
    text: string;
    sender: DeviceReference;
    recipient: DeviceReference;
    createdAt: number;
    receivedAt: number;
}
export interface DeliveryEvent {
    id: string;
    recipientPeerId: string;
    status: MessageStatus;
    reason?: string;
}
export interface SendReceipt {
    id: string;
    recipientPeerId: string;
    senderCopy: EncryptedEnvelopeV1;
    completion: Promise<DeliveryEvent>;
    persistence?: Promise<import('./storageTypes.js').StorageReceipt>;
}
export type ChatEvent = {
    action: 'typing';
    peerId: string;
    active: boolean;
} | {
    action: 'read';
    peerId: string;
    id: string;
} | {
    action: 'reaction';
    peerId: string;
    id: string;
    reaction: string;
    remove: boolean;
} | {
    action: 'edit';
    peerId: string;
    id: string;
    revision: number;
    text: string;
} | {
    action: 'delete';
    peerId: string;
    id: string;
    revision: number;
};
export interface SdkEvents {
    status: ConnectionStatus;
    participant: {
        device: ApprovedDevice;
        state: 'joined' | 'connected' | 'left';
    };
    message: ReceivedMessage;
    delivery: DeliveryEvent;
    error: {
        code: string;
        message: string;
    };
    envelope: {
        direction: 'outbound' | 'sender-copy';
        envelope: EncryptedEnvelopeV1;
    };
    persistence: import('./storageTypes.js').StorageReceipt;
    chat: ChatEvent;
    media: import('./mediaTypes.js').MediaEvent;
    attachment: import('./attachmentTypes.js').AttachmentEvent;
}
export interface ClientOptions {
    enabled: true;
    appId: string;
    signalingUrl: string;
    identity: import('./identity.js').DeviceIdentity;
    pins?: import('./identity.js').IdentityPins;
    authorize: (enrollment: Enrollment, signal: AbortSignal) => Promise<Authorization>;
    fetchSession: (sessionId: string, signal: AbortSignal) => Promise<SessionSnapshot>;
    iceServers?: RTCIceServer[];
    iceTransportPolicy?: RTCIceTransportPolicy;
    storage?: import('./storageTypes.js').StorageConfiguration;
}
export interface StorageScopeV1 {
    version: 1;
    appId: string;
    accountId: string;
    conversationId: string;
    deviceId: string;
}
export interface EncryptedPageV1 {
    version: 1;
    envelopes: EncryptedEnvelopeV1[];
    cursor?: string;
}
export interface CiphertextStorageAdapterV1 {
    readonly version: 1;
    append(scope: StorageScopeV1, envelope: EncryptedEnvelopeV1, signal: AbortSignal): Promise<{
        inserted: boolean;
    }>;
    list(scope: StorageScopeV1, options: {
        cursor?: string;
        limit: number;
        signal: AbortSignal;
    }): Promise<EncryptedPageV1>;
    close(): Promise<void>;
}
```

### identity declarations

```typescript
import type { ApprovedDevice, Enrollment } from './types.js';
import type { VaultScopeV1 } from './storageTypes.js';
import type { EncryptedDeviceBackupV1 } from './recovery.js';
export interface WrappedIdentityV1 {
    version: 1;
    scope: VaultScopeV1;
    enrollment: Enrollment;
    signingKey: CryptoKey;
    nonce: string;
    ciphertext: string;
}
export declare class DeviceIdentity {
    readonly enrollment: Readonly<Enrollment>;
    static generate(participantId: string, deviceId: string, browserOrigin: string): Promise<DeviceIdentity>;
    signProof(bytes: Uint8Array): Promise<string>;
    fingerprint(appId: string): Promise<string>;
    box(plaintext: Uint8Array, nonce: Uint8Array, recipientPublicKey: string): Uint8Array;
    open(ciphertext: Uint8Array, nonce: Uint8Array, senderPublicKey: string): Uint8Array;
    wrapForVault(key: CryptoKey, scope: VaultScopeV1, pins: IdentityPins): Promise<WrappedIdentityV1>;
    static restoreVault(record: WrappedIdentityV1, key: CryptoKey, scope: VaultScopeV1): Promise<{
        identity: DeviceIdentity;
        pins: IdentityPins;
    }>;
    matchesHistoryRecipient(enrollment: Enrollment): boolean;
    exportEncryptedBackup(scope: VaultScopeV1, pins: IdentityPins, password: string): Promise<EncryptedDeviceBackupV1>;
    static importEncryptedBackup(input: unknown, password: string, scope: VaultScopeV1): Promise<{
        identity: DeviceIdentity;
        pins: IdentityPins;
    }>;
    destroy(): void;
}
export declare class IdentityPins {
    verify(appId: string, device: ApprovedDevice): void;
    allowReenrollment(appId: string, participantId: string, deviceId: string): void;
    clear(): void;
    snapshot(): [string, string][];
    static restore(entries: unknown): IdentityPins;
}
```

### vault declarations

```typescript
import { DeviceIdentity, IdentityPins } from './identity.js';
import type { VaultScopeV1 } from './storageTypes.js';
import type { EncryptedDeviceBackupV1 } from './recovery.js';
export declare const vaultKey: (scope: VaultScopeV1) => string;
export declare class UnlockedDeviceVault {
    readonly scope: VaultScopeV1;
    readonly identity: DeviceIdentity;
    readonly pins: IdentityPins;
    constructor(scope: VaultScopeV1, identity: DeviceIdentity, pins: IdentityPins, salt: string, key: CryptoKey, revision: number);
    get unlocked(): boolean;
    onLock(listener: () => void): () => void;
    exportBackup(password: string): Promise<EncryptedDeviceBackupV1>;
    savePins(): Promise<void>;
    static lockScope(scope: VaultScopeV1): void;
    lock(): void;
    dispose(): void;
}
export declare class DeviceVault {
    static create(input: VaultScopeV1, password: string): Promise<UnlockedDeviceVault>;
    static unlock(input: VaultScopeV1, password: string): Promise<UnlockedDeviceVault>;
    static remove(input: VaultScopeV1, confirmation: 'delete-local-device-and-history'): Promise<void>;
    static reset(input: VaultScopeV1, password: string, confirmation: 'backend-revoked-device-and-approved-reenrollment'): Promise<UnlockedDeviceVault>;
    static importBackup(input: VaultScopeV1, backup: unknown, backupPassword: string, vaultPassword: string, confirmation: 'backend-revoked-device-and-approved-reenrollment'): Promise<UnlockedDeviceVault>;
}
```

### storageTypes declarations

```typescript
import type { ApprovedDevice, Enrollment, StorageScopeV1 } from './types.js';
import type { UnlockedDeviceVault } from './vault.js';
export interface VaultScopeV1 {
    version: 1;
    appId: string;
    accountId: string;
    participantId: string;
    deviceId: string;
    origin: string;
}
export interface HistoryEnvelopeV1 {
    version: 1;
    purpose: 'muvlk-history-v1';
    algorithm: 'crypto_box_curve25519xsalsa20poly1305';
    appId: string;
    conversationId: string;
    sessionId: string;
    id: string;
    sender: ApprovedDevice;
    recipient: ApprovedDevice;
    target: ApprovedDevice;
    copy: 'recipient' | 'sender';
    createdAt: number;
    liveExpiresAt: number;
    retainUntil: number;
    nonce: string;
    ciphertext: string;
}
export interface HistoryAuthorizationV1 {
    version: 1;
    scope: StorageScopeV1;
    participantId: string;
    origin: string;
    token: string;
    expiresAt: number;
    permissions: ('read' | 'write' | 'delete')[];
    canSend: boolean;
    retentionSeconds: number;
    sessions: {
        sessionId: string;
        devices: ApprovedDevice[];
    }[];
    activeSessionId?: string;
}
export type PersistenceStatus = 'pending' | 'local' | 'synced' | 'failed';
export interface StorageReceipt {
    id: string;
    status: PersistenceStatus;
    inserted?: boolean;
    attempts?: number;
    reason?: string;
    localSaved?: boolean;
}
export interface EncryptedHistoryPage {
    version: 1;
    envelopes: HistoryEnvelopeV1[];
    cursor?: string;
}
export interface HistoryQuery {
    cursor?: string;
    limit?: number;
    direction?: 'older' | 'newer';
}
export interface EncryptedMessageStorageAdapter {
    readonly version: 2;
    save(scope: StorageScopeV1, envelopes: HistoryEnvelopeV1[], access: HistoryAuthorizationV1, signal: AbortSignal): Promise<{
        inserted: boolean;
    }>;
    list(scope: StorageScopeV1, query: HistoryQuery, access: HistoryAuthorizationV1, signal: AbortSignal): Promise<EncryptedHistoryPage>;
    delete(scope: StorageScopeV1, access: HistoryAuthorizationV1, signal: AbortSignal): Promise<void>;
    close(): Promise<void>;
}
export interface HistoryMessage {
    id: string;
    text: string;
    sessionId: string;
    createdAt: number;
    retainUntil: number;
    sender: ApprovedDevice;
    recipient: ApprovedDevice;
    copy: 'recipient' | 'sender';
    persistence: PersistenceStatus;
}
export interface HistoryPage {
    messages: HistoryMessage[];
    failures: {
        id: string;
        reason: string;
    }[];
    cursor?: string;
}
export type StorageConfiguration = {
    mode: 'ephemeral';
} | {
    mode: 'local' | 'external' | 'hybrid';
    vault: UnlockedDeviceVault;
    conversationId: string;
    authorize: (scope: StorageScopeV1, enrollment: Enrollment, signal: AbortSignal) => Promise<HistoryAuthorizationV1>;
    adapter?: EncryptedMessageStorageAdapter;
    retentionSeconds?: number;
};
```

### history declarations

```typescript
import type { ApprovedDevice, ParticipantGrant, StorageScopeV1 } from './types.js';
import type { Content } from './envelope.js';
import type { HistoryPage, HistoryQuery, StorageConfiguration, StorageReceipt } from './storageTypes.js';
type Persistent = Exclude<StorageConfiguration, {
    mode: 'ephemeral';
}>;
export declare class MessageHistory {
    readonly scope: StorageScopeV1;
    constructor(config: Persistent, notify: (event: StorageReceipt) => void);
    prepare(grant: ParticipantGrant): Promise<void>;
    persistSent(content: Content, sender: ApprovedDevice, recipient: ApprovedDevice): Promise<StorageReceipt>;
    persistReceived(content: Content, sender: ApprovedDevice, self: ApprovedDevice): Promise<StorageReceipt>;
    saveOfflineText(sessionId: string, recipientPeerId: string, text: string, options?: {
        cachedAuthorization?: boolean;
    }): Promise<StorageReceipt>;
    load(query?: HistoryQuery & {
        localOnly?: boolean;
        cachedAuthorization?: boolean;
    }): Promise<HistoryPage>;
    pendingCount(): Promise<number>;
    retryFailed(id: string): Promise<StorageReceipt>;
    sync(): Promise<{
        uploaded: number;
        downloaded: number;
        failed: number;
        pending: number;
    }>;
    deleteLocal(options?: {
        discardUnsynchronized?: boolean;
        cachedAuthorization?: boolean;
    }): Promise<void>;
    deleteExternal(): Promise<void>;
    invalidate(): void;
    close(): Promise<void>;
}
export {};
```

### httpStorage declarations

```typescript
import type { StorageScopeV1 } from './types.js';
import type { EncryptedMessageStorageAdapter, EncryptedHistoryPage, HistoryAuthorizationV1, HistoryEnvelopeV1, HistoryQuery } from './storageTypes.js';
export declare class HttpEncryptedStorageAdapter implements EncryptedMessageStorageAdapter {
    readonly version: 2;
    constructor(endpoint: string);
    save(scope: StorageScopeV1, envelopes: HistoryEnvelopeV1[], access: HistoryAuthorizationV1, signal: AbortSignal): Promise<{
        inserted: boolean;
    }>;
    list(scope: StorageScopeV1, query: HistoryQuery, access: HistoryAuthorizationV1, signal: AbortSignal): Promise<EncryptedHistoryPage>;
    delete(scope: StorageScopeV1, access: HistoryAuthorizationV1, signal: AbortSignal): Promise<void>;
    close(): Promise<void>;
}
```

### interactions declarations

```typescript
import type { ChatEvent } from './types.js';
interface Hooks {
    send(peer: string, topic: string, body: unknown): void;
    emit(event: ChatEvent): void;
}
export declare class MessageInteractions {
    constructor(hooks: Hooks);
    remember(messageId: string, peer: string, outgoing: boolean): void;
    typing(peer: string, active: boolean): void;
    read(peer: string, messageId: string): void;
    edit(peer: string, messageId: string, text: string): void;
    delete(peer: string, messageId: string): void;
    react(peer: string, messageId: string, reaction: string, remove?: boolean): void;
    handle(peer: string, body: unknown): void;
    cleanup(peer?: string): void;
}
export {};
```

### media declarations

```typescript
import type { MediaHooks, CallState } from './mediaTypes.js';
export declare function mediaEncryptionSupported(): boolean;
export declare class MediaCalls {
    constructor(hooks: MediaHooks);
    get calls(): readonly {
        id: string;
        peerId: string;
        state: CallState;
        video: boolean;
    }[];
    call(peer: string, options?: {
        video?: boolean;
    }): Promise<string>;
    accept(callId: string): Promise<void>;
    reject(callId: string): void;
    end(callId: string, reason?: string): void;
    handle(peer: string, topic: string, input: unknown): Promise<void>;
    mute(callId: string, muted: boolean): void;
    camera(callId: string, enabled: boolean): void;
    switchDevice(callId: string, kind: 'audio' | 'video', deviceId: string): Promise<void>;
    shareScreen(callId: string): Promise<void>;
    stopScreen(callId: string): Promise<void>;
    cleanup(peer?: string): void;
}
```

### mediaTypes declarations

```typescript
export interface MediaHooks {
    send(peer: string, topic: string, body: unknown): void;
    active(peer: string): void;
    localPeerId(): string;
    ice(): RTCConfiguration;
    emit(event: MediaEvent): void;
}
export type CallState = 'incoming' | 'ringing' | 'connecting' | 'connected' | 'ended' | 'failed';
export interface MediaEvent {
    id: string;
    peerId: string;
    state: CallState;
    video: boolean;
    localStream?: MediaStream;
    remoteStream?: MediaStream;
    screenStream?: MediaStream;
    reason?: string;
}
```

### attachments declarations

```typescript
import type { AttachmentDownload, AttachmentHooks, AttachmentReceipt } from './attachmentTypes.js';
export declare const ATTACHMENT_MAX_BYTES = 8388608;
export declare const ATTACHMENT_CHUNK_BYTES = 8192;
export declare function safeAttachmentName(input: string): string;
export declare class AttachmentTransfers {
    constructor(hooks: AttachmentHooks);
    send(peer: string, file: File): Promise<AttachmentReceipt>;
    accept(transferId: string): void;
    cancel(transferId: string, reason?: string): void;
    handle(peer: string, topic: string, input: unknown): Promise<void>;
    download(transferId: string): AttachmentDownload;
    createDownload(transferId: string): {
        url: string;
        name: string;
        revoke(): void;
    };
    release(transferId: string): void;
    cleanup(peer?: string): void;
}
```

### attachmentTypes declarations

```typescript
export interface AttachmentHooks {
    send(peer: string, topic: string, body: unknown): void;
    active(peer: string): void;
    emit(event: AttachmentEvent): void;
}
export type AttachmentState = 'offered' | 'sending' | 'receiving' | 'completed' | 'cancelled' | 'failed';
export interface AttachmentEvent {
    id: string;
    peerId: string;
    name: string;
    mime: string;
    size: number;
    state: AttachmentState;
    transferred: number;
    reason?: string;
}
export interface AttachmentReceipt {
    id: string;
    completion: Promise<AttachmentEvent>;
    cancel(): void;
}
export interface AttachmentDownload {
    blob: Blob;
    name: string;
    mime: string;
}
```

### recovery declarations

```typescript
import type { Enrollment } from './types.js';
import type { VaultScopeV1 } from './storageTypes.js';
export declare const BACKUP_MAX_BYTES = 1048576;
export interface EncryptedDeviceBackupV1 {
    version: 1;
    purpose: 'muvlk-encryption-backup-v1';
    algorithm: 'AES-256-GCM';
    kdf: 'PBKDF2-HMAC-SHA-256';
    iterations: 600000;
    createdAt: number;
    scope: VaultScopeV1;
    enrollment: Enrollment;
    salt: string;
    nonce: string;
    ciphertext: string;
}
export declare function backupEnrollment(value: unknown): asserts value is Enrollment;
export declare function backupWrappingKey(password: string, salt: string): Promise<CryptoKey>;
export declare function sealEncryptionBackup(scope: VaultScopeV1, enrollment: Enrollment, plaintext: Uint8Array, password: string): Promise<EncryptedDeviceBackupV1>;
export declare function openEncryptionBackup(input: unknown, password: string, target: VaultScopeV1): Promise<{
    backup: EncryptedDeviceBackupV1;
    plaintext: Uint8Array;
}>;
export declare function deviceFingerprint(appId: string, enrollment: Enrollment): Promise<string>;
```

### validation declarations

```typescript
export declare class SdkError extends Error {
    readonly code: string;
    constructor(code: string, message: string);
}
export declare function check(condition: unknown, code?: string): asserts condition;
export declare function object(value: unknown, keys: readonly string[]): asserts value is Record<string, unknown>;
export declare const id: (value: unknown) => value is string;
export declare const peerId: (value: unknown) => value is string;
export declare const sessionId: (value: unknown) => value is string;
export declare const encode: (value: Uint8Array) => string;
export declare function decode(value: unknown, length?: number): Uint8Array;
export declare function origin(value: string): string;
export declare function assignedPeerId(appId: string, session: string, device: import('./types.js').Enrollment): Promise<string>;
```


## Backend control client

Import MuvlkServer from @muvlk/sdk/server on your backend. Use the registered API key or an independent application secret; browser imports are rejected.

```typescript
import type { Authorization, Enrollment, ParticipantGrant, SessionSnapshot } from '../dist/types/index.js';
export class MuvlkControlError extends Error {
  constructor(code: string, message: string, status?: number, retryAfter?: number | null);
  code: string; status: number; retryAfter: number | null;
}
export class MuvlkServer {
  constructor(options: { appId: string; applicationSecret?: string; apiKey?: string; controlOrigin?: string; allowLocalDevelopment?: boolean; request?: typeof fetch });
  createSession(options?: { ttlSeconds?: number; maxParticipants?: number; idempotencyKey?: string; signal?: AbortSignal }): Promise<SessionSnapshot>;
  getSession(sessionId: string, options?: { signal?: AbortSignal }): Promise<SessionSnapshot>;
  authorizeDevice(sessionId: string, enrollment: Enrollment, options?: { ttlSeconds?: number; operations?: ParticipantGrant['operations']; signal?: AbortSignal }): Promise<Authorization>;
  revokeParticipant(sessionId: string, participantId: string, options?: { deviceId?: string; signal?: AbortSignal }): Promise<{ revoked: boolean }>;
  endSession(sessionId: string, options?: { signal?: AbortSignal }): Promise<{ sessionId: string; state: string }>;
}
```
