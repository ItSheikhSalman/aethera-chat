# Final candidate security findings

Date: 2026-11-01. This is a source review and local regression record, not an
independent audit or security certification. Production approval remains blocked.

## Addressed in this candidate

| Finding | Classification | Resolution and evidence |
| --- | --- | --- |
| Nested transaction mutations could survive a caught inner failure | IMPLEMENTED / TESTED | Child record/dirty-set snapshots commit to parent only on success; overlapping transaction/mutator scopes rejected; real PostgreSQL rollback tests |
| Lost COMMIT acknowledgement could be treated as an ordinary retry | IMPLEMENTED / TESTED | Explicit uncertain state; callbacks never replay; actual commit followed by injected response loss tested |
| Schema-only readiness could accept wrong keys or corrupt data | IMPLEMENTED / TESTED | Readiness authenticates every required envelope and validates shapes; wrong-key/corruption and permission-outage checks |
| Account storage errors could become misleading auth/client responses | IMPLEMENTED / TESTED | Sanitized 503 codes, no-store, bounded Retry-After; uncertain outcome requires reconciliation; existing room CORS retained |
| Migration lacked identity/reference reconciliation | IMPLEMENTED / TESTED | Unique order/key/payment/outbox checks, linked subscription/audit validation, explicit absent-store decisions, exact restored-record comparison |
| Runtime migration role could own DB or lack LOGIN | IMPLEMENTED / TESTED | Reject DB owner, NOLOGIN, privileged flags and inherited roles; separate owner performs schema import |
| Hosted test flag could admit local plaintext DB path on Render | IMPLEMENTED / TESTED | Plaintext exception limited to explicit test loopback outside Vercel/Render; production certificate/hostname verification retained |
| Malformed expiry/key-active state could remain authorizing | IMPLEMENTED / TESTED | Narrow expiry, OTP budget, room expiry, revocation and boolean key validation; legacy missing subscription expiry remains compatible |
| Bot bridge accepted unbounded/unvalidated response data | IMPLEMENTED / TESTED | 256 KiB streamed limit, strict UTF-8/JSON/schema, bounded replies, validated recipients, cancellation/reader cleanup |
| Nitro high dependency findings | IMPLEMENTED / TESTED locally | Locked Nitro 2.13.5, node-forge 1.4.2, source-map-js 1.2.2; normal install, build and real local socket lifecycle pass |

No standard V3 algorithm/wire protocol, SDK cryptography, payment approval rule,
subscription entitlement or live pairing method was replaced. PostgreSQL retains
the existing encrypted store format/key derivation. No mandatory message-history
database or custom cryptographic scheme was added.

## Dependency audit

Fresh complete `npm audit --json` results:

| Tree | Result |
| --- | --- |
| Root Next.js | PASS: zero reported advisories |
| SDK | PASS: zero reported advisories |
| Render signaling | PASS: zero reported advisories |
| WhatsApp bot | PASS: zero reported advisories |
| Legacy Nitro | FAIL at all-severity threshold: ten affected entries, eight moderate and two low; zero high/critical |

Nitro remaining entries: `@rollup/plugin-node-resolve`, `@vercel/nft`, `archiver`,
`archiver-utils`, `deepmerge`, `glob`, `minimatch`, `nitropack`, `readdir-glob`,
`zip-stream`. These are affected package entries, not ten independent exploits.
No unvalidated major-version override was forced into the deployed prototype.
Evidence: `artifacts/final-checkpoint-audit-zxEkmH/result.json` and
`artifacts/nitro-remediation-proof.json`. Registry results are time-specific.

## Remaining gates and limitations

| Item | Classification | Exact remaining action |
| --- | --- | --- |
| Production website shared state | BLOCKED BY EXTERNAL DEPENDENCY | Approved provider is now Supabase; complete staging workflows, verified TLS/network/role limits, availability/backup policy and restoration drill |
| Historical billing completeness | BLOCKED BY EXTERNAL DEPENDENCY | Operator-approved authoritative offline export and record/payment/outbox reconciliation; no empty-state assumption |
| Nitro live exposure/unknown consumers | BLOCKED BY EXTERNAL DEPENDENCY | Aggregate consumer review and approved isolation of access and auto-deploy, or separately validated supported migration |
| Nitro authorization/runtime parity | NOT IMPLEMENTED | Prototype is not Render /v1; no supported grant/revocation or distributed authority parity; local WebSocket success is not Vercel validation |
| Baileys production durability | BLOCKED BY EXTERNAL DEPENDENCY | Persistent encrypted auth/inbox/delivery storage, restored keys, exclusive lease and uncertainty reconciliation |
| Billing notification certainty | PARTIALLY IMPLEMENTED | Durable intent, ACK ledger and held uncertainty; no exactly-once external WhatsApp delivery guarantee; operator reconciliation still required |
| PostgreSQL provider operations | BLOCKED BY EXTERNAL DEPENDENCY | Real hosted failover, backup retention, query/resource budgets and outage/cutover rehearsal |
| Optional history storage | PARTIALLY IMPLEMENTED | Real local PostgreSQL exercised; MongoDB replica set, history-driver uncertain commits/failover/backup/TLS and production load outstanding |
| Browser/network matrix | PARTIALLY IMPLEMENTED | Desktop Chrome loopback tests; Safari/Firefox/mobile/public TURN/suspension remain unexecuted |
| Distributed signaling/launch authority | NOT IMPLEMENTED | Existing RAM authority invalidates on restart; no multi-replica coordination |
| SDK security extensions | NOT IMPLEMENTED | No SDK post-quantum ratchet/forward secrecy/post-compromise security claim; direct JS host retains its trust boundary |
| Independent security audit | BLOCKED BY EXTERNAL DEPENDENCY | External qualified review and operational evidence, not a condition fabricated by this report |

Isolated interface remains text with Ephemeral/Local modes. SDK attachments remain
live-only, bounded to 8 MiB, without persistent resume. Rich interactions do not
rewrite durable history. Automatic multi-device key distribution and cloud
password-reset recovery remain outside implemented capabilities. These limits
must remain visible in public guides; see `INTEGRATION_REMAINING_GAPS.md`.

## Source handling

Staging is limited to intended source/configuration/documentation. The scanner
checks recognized credential patterns and runtime paths without printing values;
its own injection/redaction/ignore tests pass. Literal candidates still require
review. It does not prove every historical Git object is secret-free.
Existing `.env.production` contains only the reviewed public signaling endpoints.
Tracked historical generated Nitro outputs and older adapters were preserved,
not silently removed or selected as production replacements. Ignored test data,
backups, logs, pairing state and unrelated local files are excluded from release.
