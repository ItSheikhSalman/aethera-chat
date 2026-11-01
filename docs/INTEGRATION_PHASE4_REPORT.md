# Phase 4 continuation implementation report

Date: 2026-11-01. Baseline HEAD: `ccd0cb7`; all changes remain local and uncommitted.
The supported local Phase 4 paths were completed and validated. **Full production
Phase 4 acceptance is not claimed:** live database engines, production identity/
origin integration and the wider browser/network matrix remain open.

## Workspace ownership and preservation

The user's explicit single-session ownership confirmation authorized continuation
of the previously paused work. `CONTINUE_HERE.md`, repository instructions,
Phase 1-3 reports, Phase 4 package sources/tests and isolation documentation were
read before source edits. Git and active processes were inspected. Several
Codex helpers and a standalone CLI process existed, but no relevant file edits
were observed during a 20-second hash comparison or the subsequent snapshot
verification. Process presence alone was not treated as a conflict.

A recoverable snapshot contains **563 tracked/nonignored source files**, SHA-256
manifest, HEAD, full Git status, and staged/unstaged binary patches:

`artifacts/workspace-snapshots/phase4-20261101-072748-c5feea54/`

Its `files/` tree can restore individual baseline files after review. It excludes
ignored dependencies, generated artifacts and ignored environment secrets.
No existing changes were discarded. The final preservation comparison found no
changes to the 326 baseline files under `src/`, `services/`, or the explicitly
preserved context/temporary files. Standard V3, PeerManager, ChatRoom, signaling
and the pre-existing transport changes are byte-identical to this turn's snapshot.

No genuine concurrent source modifications were detected. The task stopped only
its own stalled sandboxed test/install process trees, identified by command/PID;
it did not stop other Codex sessions or user browsers.

## Existing work reused and completed

| Area | Preserved baseline | This continuation |
| --- | --- | --- |
| SDK interactions | `interactions.ts`, typed chat events | Wired into client encrypted controls; fixed peer-scoped message-ID ownership |
| SDK calls | `media.ts`, worker and media types | Public client integration, worker build, lifecycle cleanup, bidirectional negotiation fix |
| SDK attachments | Transfer controller/types | Public integration, control dispatch, cancellation cleanup and stronger tests |
| Recovery | Identity/vault/backup/fingerprint implementation and tests | Rebuilt and validated; connected vault locking to client/history cancellation; documented exact restore contract |
| Offline sync | Cursor reset and Web Locks work | Validated actual Chrome cross-controller/tab behavior; retained outbox/cache guarantees |
| Storage server | PostgreSQL/MongoDB reference drivers and HTTP boundary | Hardened deletion, retention, auth expiry, integrity, rates and transaction cleanup |
| Isolated interface | Entire independently controlled-origin package | Preserved runtime boundary; rebuilt/current-SDK server and browser security validation |
| Earlier SDK DB adapters | Overlapping unexported prototypes | Preserved and explicitly classified as unintegrated; preferred path is storage-server |

## Implemented behavior

`MuvlkClient` now owns `interactions`, `media` and `attachments`. New APIs use the
existing authorized devices and encrypted control envelope, not a second chat
engine. Controls are bounded and serialized per peer, rejected after stale
connection epochs, and excluded from text events/history. Typing, read, reaction,
edit/delete events enforce peer ownership and monotonic revisions. Presence
continues through the existing participant/connection events. Rich interactions
remain live-only; historical text is not retroactively edited or deleted.

Voice/video requires encoded frame transforms and a connected approved peer.
The worker bundles unchanged standard Muvlk frame crypto. A real browser test
exposed one-way media caused by answerer transceivers created before the remote
offer; the answerer now adopts the offer's transceivers before attaching capture.
Both peers subsequently decoded video. Microphone/camera control, device
replacement, screen replacement/restoration, denied capture, disconnect and
backend revocation were exercised. Outgoing capture failure no longer sends an
unannounced end notification. Calls are limited to one per client.

Files require explicit recipient approval, use authenticated boxed chunks,
validate ordering/length/final digest, report progress and sanitize names. They
have bounded sizes/concurrency/deadlines, MIME plausibility checks, cancellation,
download release and cleanup. Tests compare all 85,000 PDF bytes and reject
wrong peer, reordering, tampering, unapproved data, blocked MIME and oversized
input. No persistent attachment store or resume-after-reconnect is claimed.

Vault lock now immediately ends cooperating clients and invalidates history
authorization/in-flight work. Existing encrypted backup export/import was
validated in Node and real IndexedDB/tabs: same encryption key, new nonextractable
signing key, historical recipient recognition, bad-secret/account/occupied-slot
rejection, cross-tab lock and refresh restoration. Remote revocation/approval
remains an application responsibility; a confirmation string is not attestation.

Storage hardening adds per-device deletion cutoffs, preventing old idempotent
uploads from resurrecting deleted history; expiry checks before transaction
commit; canonical digest validation on returned rows; stronger session, retention,
batch and account validation; cloned trusted authorization; 64 in-flight and
240-per-minute scoped HTTP limits; bounded cancellation of stalled callbacks/
drivers; PostgreSQL connection discard after failed rollback; and MongoDB session
release after transaction startup failure. Cursor key rotation and authenticated
checkpoint-only reset preserve pending data. No live DB engine was available.

## Dependency security

The initial root npm advisory audit reported four affected packages (two high,
two critical). Compatible local upgrades were applied with lifecycle scripts
disabled: Next.js **15.5.25 -> 15.5.28**, DOMPurify **3.4.14 -> 3.4.17**, sharp
**0.35.4 -> 0.35.5**, source-map-js **1.2.1 -> 1.2.2**. Exact direct pins/overrides
and the root lockfile record them. Core cryptographic dependency versions were
not changed. Final root, SDK and signaling audits each report **zero advisories**.
This is registry evidence at test time, not an independent security certification.

## Actual automated verification

All results below are from this continuation. Earlier failed/blocked attempts
are not counted as passes. Tests use desktop Chrome 156, Node 24.16 and local
services/profiles; media inputs and screen capture are synthetic.

| Check | Final result | Evidence |
| --- | --- | --- |
| SDK declarations, ESM/browser/worker build | PASS | `npm.cmd run sdk:build` |
| SDK unit security, lifecycle, interactions, attachments and backup | 24 passed | `artifacts/phase4-sdk-unit-final.log` |
| Storage server unit/driver-boundary security | 18 passed | `artifacts/phase4-storage-unit-final.log` |
| Storage server TypeScript declarations | PASS | Standalone strict declaration dependency check |
| Phase 1 integration authority/HTTP/WS | 64 passed | `artifacts/phase4-core-cto3fK/phase1.log` |
| V3 security | 315 passed | `artifacts/phase4-core-cto3fK/v3.log` |
| Admission/rotation; ratchet flows | 33; 32 passed | Same core directory |
| Privacy and hardening | PASS; 41 hardening checks | Same core directory |
| Standard file security; media fail-closed | PASS; 10 media assertions | Same core directory |
| Phase 2 real Chrome SDK | 16 groups passed | `artifacts/sdk-phase2-C8UNP2/result.json` |
| Phase 3 vault/modes/security/hybrid/sample UI | 41 groups passed (4/11/15/8/3) | `artifacts/phase4-browser-aSO0CR/result.json` |
| Final Phase 4 public SDK media/files/interactions | 8 groups passed | `artifacts/sdk-phase4-media-lfTxLa/result.json` |
| Phase 4 backup/IndexedDB/cross-tab recovery | 3 groups passed | `artifacts/sdk-phase4-recovery-i9cyKj/result.json` |
| Phase 4 cursor/outbox/Web Locks | 4 groups passed | `artifacts/sdk-phase4-storage-hardening-lyqobG/result.json` |
| Final isolated-interface build/server/browser | 31 server tests; 17 browser groups passed | `artifacts/phase4-isolation-XNf0ue/result.json` |
| Native transport including actual Chrome | 222 assertions passed, including 27 browser | `artifacts/phase4-regression-pDIkPG/transport.log` |
| Compiled Next integration/public room API | 4 groups passed | Same regression directory, `next-api.log` |
| Standard room UI/chat/exact file/video/screens | PASS | Same regression directory, `standard-room.log` |
| Additional standard call/moderation/crypto regression | PASS; 25 attachment/gate checks | `artifacts/phase4-call-regressions.log`, `phase4-call-encryption.log` |
| Next.js 15.5.28 production build | PASS: compile, lint/types, pages, traces | `artifacts/phase4-build-VAHF7m/result.json` |
| Final dependency audits | Root 0; SDK 0; signaling 0 | `artifacts/phase4-audit-{root-final,sdk,signaling}.json` |

The grouped runner is `scripts/test-integration-phase4.mjs`. Final source hashes
and a consolidated evidence index are recorded in `artifacts/sdk-phase4-proof.json`.
The final targeted media suite supersedes the earlier six-group media run within
the full browser group. Later media cleanup-only changes were followed by SDK
unit tests, the strengthened media suite and an isolated-interface rebuild/test.
The standard website build/regressions ran after the dependency patches.

Initial test-authoring corrections included selecting each package's working
directory for esbuild, enabling media only in the media test server, fixing the
PDF fixture's actual signature, and updating equality/expiry fixtures for stricter
validation. Windows sandbox restrictions blocked npm network access and local
WebRTC/debugger work; reruns used the required approval path. The one-way media
failure was an implementation defect and was fixed. None of those initial
failures is presented as successful evidence.

## Remaining gaps and release classification

The detailed acceptance list is [INTEGRATION_REMAINING_GAPS.md](INTEGRATION_REMAINING_GAPS.md).
Most significant: live PostgreSQL/MongoDB transactional/failover validation,
production authenticated enrollment/recovery and independent origin hosting,
Safari/Firefox/mobile and real NAT/TURN testing, distributed authority and
operational security review. No DB binary or Docker was available and no test DB
connection was supplied. Scripted driver tests are not live database tests.

No automatic multi-device fan-out, cloud backup, indefinite offline access,
background delivery, persisted rich mutations, persistent/resumable attachments,
isolated media/file/recovery UI or independent audit is claimed. SDK static-box
forward secrecy/post-compromise security remain absent. Revocation cannot erase
copied content or force hostile clients to forget keys.

The existing isolated interface remains a tested text/Ephemeral/Local path whose
parent cannot read plaintext/keys/vault secrets. Its advanced feature omissions
are deliberate boundaries, not permissions silently relaxed in this turn.

No deployment, publication, commit, push, infrastructure purchase/change, actual
GharWork repository access, or website portal redesign was performed. Phase 4
is substantially implemented and locally verified **with the stated gaps**;
unqualified completion or production readiness would overstate the evidence.
