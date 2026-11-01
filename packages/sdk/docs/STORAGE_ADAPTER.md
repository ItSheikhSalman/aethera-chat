# Encrypted storage adapter contract

Runtime `EncryptedMessageStorageAdapter` uses version **2**. Legacy Phase 2
`CiphertextStorageAdapterV1` declarations remain exported for compatibility;
short-lived live envelopes are not supported history records.

```ts
interface EncryptedMessageStorageAdapter {
  readonly version: 2;
  save(scope: StorageScopeV1, envelopes: HistoryEnvelopeV1[],
    access: HistoryAuthorizationV1, signal: AbortSignal): Promise<{inserted: boolean}>;
  list(scope: StorageScopeV1, query: HistoryQuery,
    access: HistoryAuthorizationV1, signal: AbortSignal): Promise<EncryptedHistoryPage>;
  delete(scope: StorageScopeV1, access: HistoryAuthorizationV1, signal: AbortSignal): Promise<void>;
  close(): Promise<void>;
}
```

Scope contains version/application/account/conversation/device. Save receives
one or two encrypted copies for one logical message. Write batches atomically;
unique keys include application/conversation/recipient-device identity/message
ID. Identical bytes return `inserted:false`; differing bytes under the same key
must reject with conflict. Sender and recipient copies have separate nonces.

Queries accept `limit:1..50` (default 50), opaque `cursor` and
`direction:'older'|'newer'` (default older). Return
`{version:1,envelopes,cursor?}`. Older cursors indicate additional pages; newer
cursors preserve the last server insertion position even for partial pages so
hybrid synchronization discovers later writes. Bind cursors to scope/direction.
Do not rely solely on client timestamps. Delete removes the authorized device's
copies; conversation-wide deletion requires separate application policy.

## Authentication and authorization

The storage `authorize(scope,enrollment,signal)` callback obtains fresh access
through the application's authenticated session. `HistoryAuthorizationV1`
contains matching scope/participant/origin, opaque token, expiry (at most five
minutes), read/write/delete permissions, retention, historical approved device
registries, `canSend` and optional `activeSessionId`. The example also proves
possession of the enrolled signing key. Signaling tokens do not authorize history.

Every backend operation must authenticate its own session, derive account/app
from trusted session/server configuration, authorize the booking/device and
current revocation, then compare requested scope. Browser IDs, Origin/CORS,
client permissions and client registries are not server authorization. Limit
reads to the authorized conversation and recipient device; reject foreign cursors.
Validate exact schema/version, approved devices, timestamp/retention, encoding
and size; reject plaintext fields. Return ciphertext only, never private keys.
Only recipient decryption can verify Poly1305/content integrity; ciphertext
validation by a server is not proof that a sender supplied genuine plaintext.

PostgreSQL/MySQL transactions and unique constraints, MongoDB indexes/transactions,
or Supabase/Firebase authenticated server/RLS/rules can implement this contract.
No native drivers or DB credentials are required by Muvlk. These databases are
adapter targets, not individually tested native integrations.

`HttpEncryptedStorageAdapter('/api/history')` uses same-origin cookies,
`X-Muvlk-History`, JSON POST `/save`, `/list`, `/delete`, abort signals, no redirects
and a 4 MiB response bound. HTTPS is required except loopback development.
Cross-origin cookie login is not supplied; use a custom adapter for another
authenticated transport. Keep tokens/private keys/passwords/messages out of logs.

Sanitized failures use `SdkError` codes such as `storage_network`,
`storage_http_503`, `storage_http_429`, `storage_http_403`, `storage_http_409`.
Only network, 5xx and 429 failures retry automatically, at most three attempts
with 100/200 ms delays and ten-second per-attempt deadlines. Authorization,
schema and conflict failures do not retry. Honor cancellation; SDK rejects late
results too. See [sync](HYBRID_SYNC.md) and [reference service](EXTERNAL_STORAGE_EXAMPLE.md).
