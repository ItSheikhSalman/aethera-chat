# Developer Integration Phase 4

Continued from the preserved workspace on 2026-11-01, HEAD `ccd0cb7`.
This is an optional integration extension. Standard Muvlk stays session-based,
has no mandatory message database, and uses its unchanged V3 protocol.
No deployment, publication, commit, push or production configuration change was
performed. The website's `/docs` and `/developer` pages were not redesigned.

## Capability classification

IMPLEMENTED means a callable implementation exists. TESTED means the stated
local automated checks ran successfully; it does not imply production approval.
PARTIALLY IMPLEMENTED identifies narrower support or an outstanding acceptance
gate. NOT IMPLEMENTED identifies an absent capability, not a hidden option.

| Capability | Status | Scope |
| --- | --- | --- |
| Phase 1 grants, scope, origin, device proof, revocation | IMPLEMENTED / TESTED | Existing optional authority and APIs preserved |
| SDK text, delivery, explicit reconnect and cleanup | IMPLEMENTED / TESTED | Existing Phase 2 APIs and native transport retained |
| Typing, presence, read, reactions, edit/delete | IMPLEMENTED / TESTED | Live peer-scoped events; mutations are not persisted |
| Voice/video, mute/camera, input replacement | IMPLEMENTED / TESTED | One call per client, Chrome encoded frame encryption |
| Screen sharing | IMPLEMENTED / TESTED | Replaces/restores video, synthetic capture in tests; no system audio |
| Encrypted images/documents/files | IMPLEMENTED / TESTED | Approved live transfers, bounded chunks, integrity and cancellation |
| Ephemeral/Local/External/Hybrid | IMPLEMENTED / TESTED | Existing history contracts and default ephemeral behavior |
| Durable cursor keys and bounded cursor reset | IMPLEMENTED / TESTED | Storage-server HMAC key rotation, hybrid checkpoint-only reset |
| Cross-tab sync and vault lock | IMPLEMENTED / TESTED | Web Locks and BroadcastChannel on supported browsers |
| PostgreSQL/MongoDB database adapters | PARTIALLY IMPLEMENTED | Implemented reference drivers, tested at injected driver boundary; no live DB engine validation |
| Encrypted device backup and recovery | IMPLEMENTED / TESTED | Same logical scope, original encryption key, new signing key |
| Identity verification/replacement | PARTIALLY IMPLEMENTED | Fingerprint/pins and explicit revoke/re-enroll APIs; application must supply authenticated approval |
| Offline text synchronization | PARTIALLY IMPLEMENTED | Enrolled recipients, valid authorization, bounded hybrid outbox; no guaranteed/background delivery |
| Isolated-origin interface | IMPLEMENTED / TESTED | Existing independently authenticated text/Ephemeral/Local boundary |
| Isolated media/files/backup/rich controls | NOT IMPLEMENTED | No parent bridge commands or permissions added |
| Mobile/Safari/Firefox/public TURN certification | NOT IMPLEMENTED | Desktop Chrome loopback evidence only |
| Independent security certification | NOT IMPLEMENTED | No such claim |

See [implementation report](INTEGRATION_PHASE4_REPORT.md),
[final architecture](INTEGRATION_FINAL_ARCHITECTURE.md), and
[remaining gaps](INTEGRATION_REMAINING_GAPS.md).

## Integration entry points

The existing SDK gains `client.interactions`, `client.media` and
`client.attachments`. Register `chat`, `media` and `attachment` listeners before
starting work. Their controllers use the client's approved registry, deadline,
peer connection, encrypted control envelope and cleanup lifecycle. They do not
send attachment/call material as text or save it into chat history.

The [Phase 4 SDK reference](../packages/sdk/docs/PHASE4.md) documents signatures,
events, limits, permissions and error behavior. The
[existing API reference](../packages/sdk/docs/API.md) retains Phase 1-3 contracts.
Consumers of standalone/browser bundles must serve the built media worker next
to the SDK bundle. Call encryption fails closed if required worker transforms
or browser permissions are missing. Phase 4 peers are required for new features.

## Optional storage server

Use [`packages/storage-server`](../packages/storage-server/README.md) as the
preferred reference integration. Inject a maintained PostgreSQL Pool or MongoDB
client/database owned by the developer backend. MongoDB needs a replica set or
sharded deployment supporting transactions. No DB drivers or mandatory database
were added to the website or browser SDK.

Authenticate every request and derive scope/device/account/session/permission
from trusted backend policy. Recheck revocation and retention there. The HTTP
boundary validates exact scope, origin, body sizes, deadlines and rate/capacity
bounds before it invokes the drivers. Browser-supplied scope is never authority.
DB credentials and cursor MAC keys remain server-side.

Conversation writes serialize under row/document transactions. Per-device
deletion writes a scoped cutoff to prevent retry resurrection; sender timestamps
within the accepted five-second clock skew are covered. New records within that
cutoff may be rejected, so callers should surface the failure and send anew.
Conversation deletion is a permanent tombstone. Pagination uses insertion order,
and durable rotatable HMAC keys bind cursors to scope and direction. Returned rows
also verify their stored digest; clients still authenticate/decrypt content.

Earlier `packages/sdk/adapters/{common,postgres,mongodb}.mjs` and `postgres.sql`
are preserved overlapping prototypes, not the preferred or browser-exported
implementation. Their schemas, authorization shape and cursor format differ.
Do not install both against the same logical store, copy data between them
without a migration, or assume their unverified paths inherit the preferred
package's test results. They were not deleted or silently rewritten.

## Recovery and origin isolation

The [recovery guide](../packages/sdk/docs/KEY_RECOVERY.md) explains encrypted
export/import, exact scope matching, nonextractable replacement signing keys,
historical recipient identity and out-of-band fingerprints. Recovery requires
the encrypted backup and its password plus independent backend approval; the
SDK cannot manufacture backend revocation or recover from a forgotten password.

The isolated interface builds against the current SDK but exposes only its
existing bounded text/local UI. The independently controlled origin owns
authentication, composer, plaintext, keys and unlock input. The parent sees only
enumerated lifecycle messages. CSP, Trusted Types, host separation and denied
camera/microphone/worker permissions are retained. Direct SDK features are not
automatically made available across that boundary.

## Local verification commands

```powershell
npm.cmd run sdk:build
npm.cmd run test:sdk
npm.cmd run test:storage-server
npm.cmd run test:phase4
npm.cmd run test:phase4:browser
npm.cmd run test:phase4:isolation
npm.cmd run test:phase4:regression
node scripts/test-integration-phase4.mjs build
```

The grouped runner writes logs, script hashes and result JSON under a unique
`artifacts/phase4-*` directory. Tests use local throwaway services/profiles/data.
Windows sandbox restrictions can block browser network or process access;
blocked runs are failures, followed by separately recorded unrestricted reruns.
The build uses `artifacts/phase4-production-build`, leaving production untouched.

## Production preparation, without deployment

Pin patched dependencies and rebuild artifacts in a trusted pipeline. Configure
exact HTTPS origins, server-only application/cursor credentials, authenticated
enrollment/recovery, revocation, database TLS/pools/timeouts/least privilege and
bounded operational retention. Review the existing TURN and relay-only policy.
Integration remains disabled by default. The operator must validate actual
infrastructure, browser matrix and failure recovery before production use.
