# Remaining integration acceptance gaps

Phase 4's supported local paths are implemented and tested as recorded in the
[report](INTEGRATION_PHASE4_REPORT.md). The complete platform is **not declared
production validated, independently audited, or unconditionally feature complete**.

| Capability | Classification | Remaining work |
| --- | --- | --- |
| PostgreSQL/MongoDB drivers | PARTIALLY IMPLEMENTED | Optional PostgreSQL ciphertext adapter now passes real 17.6 concurrency, isolation, cursor-restart, rollback, corruption and retention tests. MongoDB replica-set tests, history unknown-commit/failover/backup/TLS/operational load remain open |
| Database operations | PARTIALLY IMPLEMENTED | Operator-owned migration/grants, retention maintenance, backup/restore, durable cursor-key lifecycle, monitoring and load tests |
| Device replacement/recovery | PARTIALLY IMPLEMENTED | Production authenticated approval, durable enrollment, old-device revocation, user fingerprint verification and operational backup distribution; the library supplies primitives and reference contracts |
| Multi-device synchronization | NOT IMPLEMENTED | Automatic device discovery, history-key fan-out, arbitrary device/origin migration, simultaneous recovered-device conflict resolution |
| Cloud/password-reset recovery | NOT IMPLEMENTED | No hosted backup service or password-reset decryption; a missing key and missing usable backup cannot be recovered |
| Offline messaging | PARTIALLY IMPLEMENTED | Requires previously approved keys and valid authorization; no never-enrolled recipient delivery, indefinite offline authorization, service worker delivery or guarantee |
| Durable rich interactions | NOT IMPLEMENTED | Live edits/deletes/reactions/read events do not mutate stored text history; reload can display the original historical text |
| Attachment storage/resume | NOT IMPLEMENTED | Files are live-only, bounded to 8 MiB, not persisted or resumed after reconnect; no content malware scanning |
| Media coverage | PARTIALLY IMPLEMENTED | One call/client; screen replaces camera without system audio; real device/public NAT/TURN/mobile/suspension and other browser checks remain |
| Isolated interface features | PARTIALLY IMPLEMENTED | Text/Ephemeral/Local only; media/files/backup/external/hybrid/rich controls require a separate boundary review and implementation |
| Origin deployment | PARTIALLY IMPLEMENTED | Reference headers/policies tested locally; independent HTTPS hosting/authentication, cookie/storage partition behavior and release controls need real configuration verification |
| Distributed authority | NOT IMPLEMENTED | RAM signaling/launch state invalidates on restart; no shared authority or distributed revocation |
| SDK forward secrecy/post-compromise security | NOT IMPLEMENTED | Static libsodium boxes retain their stated limitations; no new ratchet, Signal/MLS compatibility or independent audit |
| Website portal upgrade | IMPLEMENTED / TESTED | Phase 5 now supplies the public developer portal; see DEVELOPER_PORTAL_REPORT.md for local evidence and release limits |

The original Phase 4 run lacked database binaries. The final candidate uses a
disposable local PostgreSQL 17.6 cluster for website shared state and optional
ciphertext storage. These are distinct adapters with distinct evidence. No
production database or infrastructure was accessed; MongoDB remains untested
against a real replica set. See `MUVLK_FINAL_COMPLETION_REPORT.md`.

Preserved older `packages/sdk/adapters` modules overlap the preferred storage
package and use different schemas/cursors. They remain unintegrated, unverified
baseline prototypes and must not be selected accidentally. The preferred path
is documented in `packages/storage-server/README.md`.

Passing npm audit means no advisories were reported by the queried registry for
the resolved dependency trees at that time. It does not certify absence of all
vulnerabilities. Passing loopback Chrome tests is not evidence of global network,
mobile hardware, capacity or independent cryptographic certification.
