# Final staging validation and release preparation

Historical validation checkpoint: the clock repair and approved hosted workflow
have since passed; see `MUVLK_HOSTED_WORKFLOW_RESULT.md`. The source-test evidence
below remains applicable to unchanged application source. Its earlier clock and
workflow approval gates are complete and must not trigger repeated setup/tests.

Source remains `69f08d3123d59dd7d372b4ec9f41e34fb4f2a7aa` on
`integration/signaling-bot-monorepo`. This follow-up changed documentation and
local evidence tools only. It made **zero database writes**, clock changes,
deployments, pushes, provider configuration changes or real message sends.
The nine initialized staging documents, checkpoint and both existing backups
were preserved. No schema initialization was repeated.

## Clock finding resolved: operator/test UTC is incorrect

The database agrees with independent external references. The operator/test host
is approximately **18,001 seconds (five hours) slow**. The prior local Node clock
and clock tool agreed with one another because they shared the operator clock;
their agreement was not an independent reference proving database skew.

| Reference | Observed UTC / offset from operator midpoint |
| --- | --- |
| Google HTTPS, verified TLS, HTTP 204, no Age header | `2026-11-01T17:28:09Z`; +18000.471 seconds |
| Cloudflare HTTPS, verified TLS, HTTP 200, no Age header | Date and trace epoch both `2026-11-01T17:28:09Z`; +18000.6425 seconds |
| Google NTP, stratum 1, valid echoed originate timestamp | `2026-11-01T17:28:09.444Z`; +18000.9172 seconds |
| Cloudflare NTP, stratum 3, valid echoed originate timestamp | `2026-11-01T17:28:09.434Z`; +18000.9441 seconds |
| Supabase TLS connection, raw numeric epoch, TimeZone UTC | `2026-11-01T17:28:10.653Z`; +18000.6935 seconds |
| Operator Node/.NET | Approximately `2026-11-01T12:28:09Z` at the same time |

HTTPS requests used unique cache-busting query values and no-cache headers,
without credentials/cookies or private data. NTP is unauthenticated supporting
evidence; the conclusion also has two independent verified-TLS references.
Subsecond differences are consistent with network delay and HTTP whole-second
precision; this is not a precision NTP certification. A Microsoft HTTPS request
returned 403 with a matching Date header; it is recorded but is not needed for
the conclusion.

Read-only Windows inspection found:

- TimeZone: `Pakistan Standard Time` (UTC+05:00).
- .NET UTC=`12:26:58Z`, local=`17:26:58+05:00` at the initial observation.
- Windows Time (`W32Time`) service **Stopped**, startup type **Manual**.
- Time configuration type=`NTP`, server=`time.windows.com,0x9`.
- `w32tm /query /status` could not report synchronization because the service
  was stopped (`0x80070426`). This explains absent synchronization; the original
  cause of the exact five-hour manual/system offset is not proven.

The stored checkpoint `2026-11-01 17:15:00.577741+00` is consistent with actual
UTC and must not be rewritten. Backup cryptographic digests and record equality
are unaffected. Earlier artifacts retain their original operator-clock labels;
use this calibration evidence when correlating them with database/provider time.
Elapsed-time observations remain bounded local measurements, not capacity claims.

Evidence: `artifacts/final-staging-validation-20261101/independent-time.json`.
The time probe is read-only and later invocations save new uniquely named reports.

## Minimum next action: authorize operator clock synchronization

These concrete commands are prepared, **not executed**, and require approval:

```powershell
Start-Service -Name W32Time
w32tm.exe /resync /rediscover
w32tm.exe /query /status
powershell.exe -NoProfile -ExecutionPolicy Bypass -File artifacts/final-staging-validation-20261101/independent-time.ps1
```

The first command starts the existing Windows Time service without changing its
startup type or NTP configuration. The second asks it to synchronize using its
configured source. The last two verify the result, including external/database
UTC agreement. Stop on failure rather than changing timezone, NTP servers,
correction limits or stored timestamps. The expected correction is to the
operator clock; neither a database clock change nor data migration is indicated.

## Bounded hosted workflow plan prepared

`MUVLK_HOSTED_SYNTHETIC_TEST_PLAN.md` specifies plan
`muvlk-staging-workflows-v1-20261101` with exact identities, functions, document
changes, SQL, update counts, revision endpoints and cleanup/ambiguity rules.

- Maximum 43 workflow UPDATEs: billing 17, OTP 16, API keys 9, revocations 1.
- Four additional successful-run cleanup UPDATEs restore original envelopes
  with monotonic revisions. Maximum total: 47, two runtime connections and
  350 seconds. No schema/row deletion, real payment or message send.
- Five other documents and every checkpoint field remain untouched. Cleanup
  after an unexpected/uncertain outcome is prohibited until reconciliation.
- Local dry run: **34 steps PASS**, exact 43 update events observed using actual
  application functions against newly created local encrypted files. No database
  connection was made. This validates the operation/write manifest, not hosted
  locking/races. Evidence: `plan-dryrun-kHvGde/result.json` in the evidence folder.
- Hosted execution and cleanup still require explicit approval after clock
  alignment. The earlier initialization approval is not reused for these writes.

## Source tests and security checks

Tests used isolated file state/settings and a minimal child environment without
staging credentials. No database/fault harness was run. The unchanged-source
local PostgreSQL and browser evidence from the earlier release report remains
valid historical evidence; it is not claimed as a fresh hosted run.

| Fresh check | Actual final result |
| --- | --- |
| PostgreSQL configuration/TLS/role/target guards | PASS, 10 tests |
| Offline migration/backup/reconciliation guards | PASS, 22 checks, nine envelopes |
| Old/current encrypted-store compatibility and restart | PASS on owner-context retry |
| Secret-scanner controls and ignored runtime paths | PASS, four controls and 24 ignore probes |
| Core security group | PASS: integration authority, V3, admission, ratchet, privacy, security hardening, encrypted files and media fail-closed |
| Bot mocks and combined/startup guards | PASS, 35 + 3 tests; no live bot started |
| Documentation/OpenAPI/compiled examples/control HTTP | PASS, 173 checks |
| Synthetic billing/authentication source flow | PASS: OTP ownership/single-use/throttle, payment ownership/reference/idempotency, subscriptions, keys and restart |
| SDK build and unit tests | PASS after correcting the runner working directory; 24 unit tests |
| Optional storage-server unit tests | PASS, 18 |
| Crypto backup/restore | PASS, 17 tests |
| Transactional backup/external audit-anchor regression | PASS, 26 tests using local/in-memory fixtures |
| Production Next build | PASS; compiled, type/lint checks, pages and trace generation |
| Committed-source credential/path audit | PASS, 670 files, zero recognized findings, 24 ignore probes; reviewed fixture/crypto literal candidates retained |

The initial runner retained two failed invocations: Git refused the sandbox
account's repository ownership, and SDK esbuild was invoked from the repository
root rather than its package directory. Targeted reruns passed as the repository
owner / correct package directory. No application code or security guard was
changed to obtain a pass. The first aggregate result remains failure-marked;
the separate retry artifacts supply the final outcomes, rather than overwriting
the failed evidence.

Fresh npm lockfile audits: root, SDK, signaling and bot each have zero reported
advisories. The retained Nitro prototype has **8 moderate and 2 low** findings,
zero high/critical. The storage-server package has no lockfile or declared
dependencies; npm returned ENOLOCK. That package's standalone lockfile audit is
not applicable, not a clean audit claim. Its host-supplied optional drivers must
be assessed with the consuming deployment's dependency graph.

Evidence directory: `artifacts/final-staging-validation-20261101`, including
`source-checks.json`, separate retry results/logs, `audit-results.json`, and
`source-checkpoint-audit.json`. Detailed core evidence:
`artifacts/phase4-core-b4Fo7H`; monorepo unit evidence:
`artifacts/monorepo-unit-ykPmnp`.

## Release and recovery boundaries

The migration and rollback runbooks now distinguish operator-clock repair from
data recovery, preserve existing backup IDs, and explain why a post-workflow
backup with current revisions is required after approved cleanup. The preserved
post-init backup SHA-256 is
`6226764abc0b80f1f91d6df922de474a53280d2ac83732bc36a15dd408df2d04`;
the original source digest is
`4cf7aa3f8899cb50008ba1881caf8c3bb8d4de7449cd3c0e85b70a6472a3c642`.

Genuine remaining gates:

1. Authorize and verify the operator clock correction.
2. Approve the bounded hosted workflow/cleanup manifest; its actual provider
   write/race evidence is not yet available.
3. Before production: independently recoverable keys, off-machine backups and
   approved retention/availability, measured restore/RPO/RTO on an authorized
   empty target, authoritative historical records and schema-compatible rollback
   deployment IDs. Local-only staging recovery does not satisfy these gates.
4. Retain the existing bot restoration/sole-lease gate and approved Nitro
   consumer/isolation disposition from the release report. No actual hosting,
   bot or Nitro configuration change was performed here.

No new provider setup, password rotation or schema reinitialization is needed.
