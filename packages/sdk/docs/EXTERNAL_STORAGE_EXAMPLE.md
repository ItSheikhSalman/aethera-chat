# Developer-owned reference storage service

`examples/gharwork/storage-backend.mjs` implements `ReferenceHistoryBackend`.
Standalone loopback `server.mjs` exposes it through the integrating app's own
HTTP login. No database or history endpoint is added to Muvlk/signaling. No real
GharWork repository or credentials are used. This is not production-ready.

CLI storage is `artifacts/gharwork-history.json`; tests use isolated files.
Mutations clone state, enforce bounds, serialize through a promise queue, write
a temporary JSON file and rename before adopting new state. Failed writes
preserve prior state. No fsync durability, multiprocess locking or replication
is supplied. Bounds: 10,000 envelopes, 128 sessions, 64 devices/session and
32 MiB JSON. Arrays are scanned only in this bounded reference; production
adapters need database indexes/transactions.

JSON contains ciphertext and public metadata: recipient account/device, insertion
sequence, retention, approved historical registries and revoked-account state.
Private keys, message plaintext and vault passwords are never accepted. Mock
cookies/history token hashes stay in RAM; process restart invalidates access.

| Endpoint | Responsibility |
| --- | --- |
| `POST /api/history/challenge` | Authenticated booking session, own scope and approved device; ten-second single-use proof |
| `POST /api/history/authorize` | Same session/scope/device and Ed25519 proof; 60-second opaque history token |
| `POST /api/history/save` | Login/token/scope/current sender keys/historical registry/schema/time checks; atomic deduplication/conflict |
| `POST /api/history/list` | Account/device isolation, bounded scoped MAC cursors and retention pruning |
| `POST /api/history/delete` | Authorized current account/device copies deleted |
| `POST /api/history/delete-conversation` | Provider-only demo policy; records removed and conversation tombstoned |
| `POST /api/logout` | Mock login cookie session invalidated |

Accounts derive from authenticated mock role; application/booking are server
constants. Missing credentials, outsiders, foreign scope, proof replay,
revoked devices/accounts, deleted conversations, stale tokens, plaintext fields
and oversized requests fail. Same-origin checks supplement authentication.
Changed keys across sessions require explicit revoke/re-enrollment. Ending a
session retains history and registry while stopping new offline creation.

Run `npm.cmd run sdk:example`, explicitly create/unlock vaults, enroll after
provider acceptance, and inspect JSON ciphertext. See [demo](GHARWORK_EXAMPLE.md).
Replace mock login with trusted real authentication, booking/device policy,
HTTPS cookies/CSRF, durable cursor keys, transactions/indexes and rate limiting.
Muvlk needs no native DB drivers or credentials; implement [the adapter](STORAGE_ADAPTER.md).
