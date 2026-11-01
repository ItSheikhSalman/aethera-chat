# Phase 3 encrypted storage

All four storage modes are implemented. Omitted `storage` or
`{mode:'ephemeral'}` retains Phase 2 memory-only behavior. Integration remains
optional and disabled unless explicitly enabled. No message database is added
to standard Muvlk; V3 encryption, rooms, files, calls and screens remain separate.

| Mode | Message storage | Identity and access |
| --- | --- | --- |
| `ephemeral` | No intentional persistent history, SDK database or adapter | Memory-only identity; existing live grant |
| `local` | Ciphertext IndexedDB history | Explicitly unlocked persistent vault and fresh history authorization |
| `external` | Ciphertext through developer-owned adapter; no local history cache | Persistent vault; bounded memory-only encrypted retries |
| `hybrid` | Ciphertext local cache/outbox plus external persistence | Persistent vault; fresh authorization before synchronization |

## Configuration

Persistent modes require explicit enrollment/unlock and application history
policy. They do not automatically choose a password, generate replacement keys
or silently fall back to ephemeral storage:

```ts
const vault = await DeviceVault.unlock({
  version: 1, appId: user.appId, accountId: user.accountId,
  participantId: user.participantId, deviceId: 'phone', origin: location.origin,
}, unlockPassphrase);
const client = new MuvlkClient({
  ...existingPhase2Options,
  identity: vault.identity,
  storage: {
    mode: 'hybrid', // also 'local' or 'external'
    vault, conversationId: authorizedBooking.id,
    authorize: authorizeHistoryThroughOwnAuthenticatedBackend,
    adapter: new HttpEncryptedStorageAdapter('/api/history'), // omit for local
    retentionSeconds: 604800,
  },
});
```

Use `DeviceVault.create` only for explicit new enrollment. Do not catch all unlock
failures and replace keys. Scope metadata comes from authenticated application
policy; browser account/conversation IDs are routing hints, not authorization.

## History and live delivery

`HistoryEnvelopeV1` is a separate application format using the existing libsodium
box primitive. It never enters WebRTC. Live `EncryptedEnvelopeV1`, its 60-second
expiry and replay checks are unchanged. Retention and storage authentication are
separate from live grant expiration.

Authenticated inner context repeats version, purpose, algorithm, application,
conversation, session, stable random ID, approved sender/recipient/target device
tuples, copy kind, creation/live-expiry/retention times. Copies use fresh 24-byte
nonces. Sender history targets the sending device; recipient history targets its
approved device. No developer archive key or participant private key goes to DB.

`client.history.load({limit:20,cursor})` returns decrypted `messages`, per-record
`failures` and an optional cursor. `load({localOnly:true})` reads local/hybrid
cache. History retrieval never emits live `message`/`delivery`, sends an ACK,
or reinjects old messages. Fresh history authorization is requested by default,
even after live session ending; expired live grants cannot authorize it. Access
is rechecked before releasing a result.

Offline cache uses `{localOnly:true,cachedAuthorization:true}` only while the
vault is unlocked and cached in-memory history authorization is valid. After
restart or expiry, authenticate online again. Indefinite offline access is absent.

## Bounds, retention and failures

IndexedDB indexes cover scoped chronological history, deletion, retention and
outbox. Pages hold 1-50 records. Cache is bounded per app/account/conversation/
device to 10,000 records / 16 MiB, outbox to 128 records / 2 MiB and pending work
to 128 operations. Capacity rejects new writes without evicting pending uploads.

Retention is the smaller of requested and authorized duration (one second to one
year). Pruning occurs on reads/writes/sync; expired pending records emit
`retention_expired` before removal. Quota, unavailable/blocked storage, corrupted
keys/ciphertext and conflicts surface explicitly. No unlimited durability or
exact-time secure disk erasure is promised.

Browser data clearing, private browsing, origin changes, eviction or lost keys
can lose history. Deletion cannot erase other devices, backups or prior copies.
See [API](API.md), [adapter](STORAGE_ADAPTER.md), [vault](DEVICE_VAULT.md),
[recovery](KEY_RECOVERY.md), [sync/offline](HYBRID_SYNC.md),
[reference backend](EXTERNAL_STORAGE_EXAMPLE.md),
[security](SECURITY_PRIVACY.md) and [demo](GHARWORK_EXAMPLE.md).
