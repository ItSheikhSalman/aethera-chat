# Hybrid synchronization and offline messages

Hybrid atomically stores its own ciphertext and both encrypted upload copies in
IndexedDB before upload. IDs/nonces/ciphertext remain stable on retry. Failures
leave the outbox and emit `failed` with `localSaved:true`; success removes upload
copies and marks `synced`. A crash after server insertion retries identical bytes
and deduplicates. Conflicting bytes fail without overwriting pending content.

`sync()` obtains fresh history authorization, uploads at most 25 pending records
and downloads at most four 50-record pages. `{uploaded,downloaded,failed,pending}`
includes the complete remaining outbox count. Call again when work remains.
One sync runs at a time. Live connect/reconnect also triggers a bounded sync;
there is no continuous polling, background worker or uncontrolled retry loop.

Downloads are validated/decrypted/deduplicated before their page cursor commits.
Partial page insertion without checkpoint advancement is safely repeatable.
External cursors use server insertion order to discover delayed old messages.
Locally received boxes may have different nonces from server copies: compare
verified logical context and decrypted content, retaining the local original.
Different content under an existing ID fails; invalid downloads stop cursor
advancement. Prior successful uploads can remain successful if downloads fail.

The JSON demo service's cursor MAC key is process-local. The preferred optional
storage-server drivers use durable operator-provided, rotatable cursor keys.
On an explicit `storage_cursor_expired` response (HTTP 409/410), hybrid obtains
fresh authorization, resets only the checkpoint and retries its download once
within the four-page budget. Cache/outbox remain intact. Invalid signatures,
foreign scope and authorization failures do not trigger a reset. Native Web Locks
serialize sync across controllers/tabs for the same storage scope; browsers
without Web Locks retain per-instance exclusion and idempotent database writes.

## Supported offline workflow

1. Both devices have previously enrolled static public encryption keys; sender
   has current approved session/recipient metadata.
2. `history.saveOfflineText(sessionId,peerId,text)` encrypts for that recipient
   and sender with one stable ID. A live channel is unnecessary.
3. With backend connectivity, external/hybrid upload through fresh authentication.
   During real network outage, hybrid uses `{cachedAuthorization:true}` only
   while its in-memory history access remains valid. Ciphertext outbox survives
   browser process restart; restart requires online fresh authorization to open it.
4. Reconnect and call `sync()`. Prior-session records created before session end
   may upload under fresh membership; new creation is denied for inactive sessions.
5. Recipient authenticates and loads/syncs history to decrypt its own device copy.
   Retrieval does not emit live transport ACKs.

External supports recipient-offline storage-mediated messaging when backend is
reachable. Failed external writes retain at most 128 entries/2 MiB of ciphertext
**in memory only**; `retryFailed(id)` retries the same record after fresh auth.
Refresh/close loses memory retries; use hybrid for durable sender-outage recovery.
`pendingCount()` reports pending work. No automatic conversion to a local cache.

Persistence `pending/local/synced/failed` differs from live
`queued/sent/delivered/failed`. Local confirms the IndexedDB transaction; hybrid's
final status becomes synced only after external acknowledgment. Synced means
ciphertext storage accepted the write, not recipient retrieval/decryption.
`load()` returning a message means this caller decrypted it. Remote retrieval/
decryption/read receipts are absent. Live delivered still requires Phase 2's ACK.

Bounds reject new writes without evicting existing pending uploads. Default
`deleteLocal()` refuses unsynchronized records; deliberate discard requires
`{discardUnsynchronized:true}`. Explicit device removal/reset deletes its local
outbox. Expired pending retention emits failure before pruning. Revocation
blocks fresh sync but cannot erase already copied content. Offline cache access
uses `{localOnly:true,cachedAuthorization:true}` only until cached access expires.

NOT IMPLEMENTED: never-enrolled/new offline device discovery, service workers,
background delivery, automatic multi-device migration, indefinite offline auth,
remote receipts or guaranteed delivery. See [recovery](KEY_RECOVERY.md).
