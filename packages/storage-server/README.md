# Optional developer-owned database storage

`@muvlk/storage-server` is a private server-only package for the Phase 3 ciphertext
history contract. It supplies PostgreSQL and MongoDB driver implementations and
an authenticated HTTP boundary. It is not imported by standard Muvlk, which stays
database-free/session-based. Credentials belong exclusively to the developer's
backend. The website build prepares an installable runtime tarball with a SHA-256
checksum; verify the selected deployment before downloading it.

The packaged runtime bundles the SDK history validator and declares its pinned
libsodium dependency. Installed tarballs require no sibling source checkout.
Source builds still use the adjacent SDK and run through `npm run sdk:package`.
Install the SDK too when using the exported TypeScript storage types. Actual `pg` Pool and
MongoClient/Db instances are injected; these drivers are not mandatory dependencies
of the Muvlk website or SDK.

## PostgreSQL

Install your backend's maintained `pg` driver and configure its connection,
TLS/CA, pool size, connection timeout, statement timeout and credentials using
server-only environment configuration. Example:

```js
import { Pool } from 'pg';
import { PostgresEncryptedStorage } from '@muvlk/storage-server';

const pool = new Pool({ connectionString: process.env.STORAGE_DATABASE_URL,
  max: 8, connectionTimeoutMillis: 10000, idleTimeoutMillis: 30000,
  // Use your operator-managed TLS CA policy; never silently disable verification.
});
const adapter = new PostgresEncryptedStorage({ pool, cursors: {
  currentKeyId: process.env.STORAGE_CURSOR_KEY_ID,
  keys: JSON.parse(process.env.STORAGE_CURSOR_KEYS),
} });
await adapter.initialize(); // Run schema migration with operator-owned DDL privileges.
await adapter.createConversation('registered-app', 'authorized-booking');
```

`POSTGRES_SCHEMA` contains conversation tombstones/counters, ciphertext rows,
unique scoped deterministic row IDs and global insertion sequence, plus history
and retention indexes. Writes lock the conversation row and transactionally
prune expired rows, check capacity, deduplicate hash-equal ciphertext and insert
atomic batches. Conflicting bytes roll back. Queries are parameterized, scoped by
app/conversation/account/device and ordered by insertion sequence; at most 51
metadata/envelope rows are read. Each transaction sets a ten-second statement
timeout, checks cancellation before commit and releases its connection.

Production runtime DB users should have only required data permissions after
migration; configure grants, backups, lock/statement timeouts and monitoring on
your own PostgreSQL. This package does not create users, provision a database or
claim live production SQL validation.

## MongoDB

Use a maintained MongoDB Node driver with cancellation and transaction support.
Configure TLS/CA, server selection/socket/connect timeouts and pool bounds.
MongoDB transactions require a replica set or sharded cluster; standalone mongod
cannot satisfy the atomic batch/counter guarantee and must not be used.

```js
import { MongoClient } from 'mongodb';
import { MongoEncryptedStorage } from '@muvlk/storage-server';
const client = new MongoClient(process.env.STORAGE_MONGODB_URI, {
  maxPoolSize: 8, serverSelectionTimeoutMS: 10000, connectTimeoutMS: 10000,
  socketTimeoutMS: 10000,
});
await client.connect();
const adapter = new MongoEncryptedStorage({ client,
  db: client.db(process.env.STORAGE_MONGODB_DATABASE),
  cursors: { currentKeyId: process.env.STORAGE_CURSOR_KEY_ID,
    keys: JSON.parse(process.env.STORAGE_CURSOR_KEYS) },
});
await adapter.initialize();
```

Writes use a single snapshot/majority transaction and ten-second commit limit.
Every writer updates the same conversation counter/sequence document, so
concurrent snapshot writes conflict rather than allowing capacity/sequence races.
Failed transactions abort; SDK's bounded idempotent retries can retry. No hidden
Mongo `withTransaction` retry loop is used. Unknown commit results may represent
an accepted write; identical-ID retry reconciles them. History and retention
indexes restrict queries to authorized recipient scope. The example intentionally
uses application pruning rather than TTL deletion, which could corrupt counters.

## Authenticated HTTP integration

```js
import { EncryptedStorageService } from '@muvlk/storage-server';
const service = new EncryptedStorageService({ adapter,
  allowedOrigin: 'https://your-application.example',
  authenticate: request => authenticateTrustedApplicationSession(request),
  authorize: (principal, conversationId, action, request) =>
    authorizeBookingAndCurrentDevice(principal, conversationId, action, request),
  audit: metadata => recordSanitizedAuditMetadata(metadata),
});
// Next.js Node route for /api/history/[action]:
export async function POST(request, { params }) {
  return service.handle(request, (await params).action);
}
```

The `authorize` callback returns `TrustedStorageAccess` only from trusted backend
records: fixed app/account/participant/device/conversation, current approved
public device, expiration, permissions, retention, historical session/device
registries with createdAt/expiresAt/endedAt, and an authenticated participant to
account mapping. It must authenticate any `X-Muvlk-History` device token/proof,
check current session/device enrollment, revocation and accepted/completed booking
policy on every request. Do not copy the client-supplied `scope`, permissions,
accounts or device registry into trusted access. Origin/CSRF checks supplement
session authentication, not replace it. Service compares requested scope to
trusted scope before invoking drivers and limits body to 144 KiB, pages to 50,
and whole requests to ten seconds.

`createConversation` and `deleteConversation` are backend administration APIs;
expose them only after appropriate business/operator authorization. Deletion
tombstones the conversation and atomically removes its ciphertext. Repeated
create does not reopen a deleted conversation. Per-device deletion preserves
other accounts/devices. Storage cannot erase copied messages on other devices.

## Durable cursors, limits and security

Provide one to three operator-managed, random 32-byte base64url cursor MAC keys
and a current key ID. Persist these secrets across backend restarts; do not ship
them to clients. During rotation retain previous verification keys until their
cursors are intentionally retired. Cursors bind scope/direction/sequence under
HMAC-SHA-256. Removed-key cursors receive `storage_cursor_expired` (409); invalid
signatures and foreign scope never authorize a reset. SDK hybrid sync requests
fresh auth, resets only its checkpoint (preserving outbox/cache), and restarts
bounded idempotent download once for explicit expired-cursor responses.

The HTTP boundary allows at most 64 in-flight requests and 240 authorized
operations per app/account/device per minute, with a bounded 4096-entry rate map.
Deploy behind operator-managed ingress limiting for unauthenticated traffic.
The default per-conversation store limit is 10,000 envelopes/32 MiB. Expired data
is filtered on reads and transactionally pruned on writes. Schedule trusted
retention maintenance through your backend if exact disk-pruning timing is needed.
Schemas reject plaintext fields; honest clients send only authenticated ciphertext.
The database cannot authenticate encrypted message contents without private keys;
participants verify integrity before display. Audit contains action/scope/count/
status only, no payloads, login credentials, private keys or unlock passphrases.

## Actual verification and remaining deployment gate

`npm.cmd --prefix packages/storage-server test` runs the current security and
driver-boundary suites. Exact final counts are in the
[Phase 4 report](../../docs/INTEGRATION_PHASE4_REPORT.md).
Tests run actual adapter code with scripted injected driver boundaries and real
SDK ciphertext validation, authenticated Request/Response handlers, durable
cursor signing/rotation, parameters/index calls, transactions/rollback and conflict
paths. The final candidate also runs `scripts/test-postgres-history.mjs` through
the guarded disposable shared-state harness with `MUVLK_TEST_PG_HISTORY=1`.
Real PostgreSQL 17.6 passes concurrent idempotent writes, capacity rollback,
recipient/account/application isolation, cursor reuse after pool restart,
corruption rejection, expiry, deletion cutoffs and quota reconciliation.
This optional ciphertext schema is separate from website billing/control state.
MongoDB replica-set validation, provider failover, history-schema backup/restore,
history-driver uncertain commits and production TLS/load remain deployment gates.
See `docs/MUVLK_FINAL_COMPLETION_REPORT.md` from the repository root for evidence.

MySQL can implement equivalent unique keys/row locks/transactions; Supabase must
apply equivalent server authentication/RLS; Firebase requires transaction/security
rules and stable insertion cursors. No native implementation for these is claimed.

This is the preferred adapter path for Phase 4. Older overlapping
`packages/sdk/adapters` prototypes remain preserved but unintegrated; their schema
and cursors are not interchangeable. Database reads verify a stored canonical
envelope digest, and clients independently verify authenticated encryption.
Transactions check authorization expiry immediately before commit. Per-device
deletion adds a scoped timestamp cutoff (including five seconds of accepted
sender clock skew) so a retry cannot resurrect the deleted batch. New messages
dated within that cutoff can also be rejected. Migrate the additional
`muvlk_storage_streams` table when upgrading PostgreSQL; MongoDB creates its
equivalent collection through writes. No migration was run against production.
