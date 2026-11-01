# Muvlk staging initialization result

Current outcome: `MUVLK_HOSTED_WORKFLOW_RESULT.md` records successful Windows
Time synchronization and all 34 approved hosted workflow steps. Independent
HTTPS/NTP/Supabase UTC agree within one second; no database timestamps were
rewritten. The initialization-time findings below are historical evidence,
including the subsequently resolved operator-clock discrepancy.

Recorded 2026-11-01 after explicit approval
`muvlk-staging-synthetic-v1-20261101`. Project identity/disposable use and absence
of external writers/customer history were confirmed by the user. Local-only
recovery was explicitly accepted for this fixture. The approved preflight and
execution files remain unchanged; this result supplements their historical
pre-execution status.

**Initialization, exact encrypted-state verification, permissions/readiness,
protected local backup and scoped read-only hosted checks: PASS. No migration
or verification command failed. A database/operator UTC clock discrepancy was
found and remains unresolved.**

## Executed commands and actual results

From `D:\Chatting Website`, all five reviewed commands ran once, sequentially,
with exit code 0:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File artifacts/staging-schema-preflight-20261101/run.ps1 -Task restore-empty-db
powershell.exe -NoProfile -ExecutionPolicy Bypass -File artifacts/staging-schema-preflight-20261101/run.ps1 -Task verify-restored-db
powershell.exe -NoProfile -ExecutionPolicy Bypass -File artifacts/staging-schema-preflight-20261101/run.ps1 -Task postcheck
powershell.exe -NoProfile -ExecutionPolicy Bypass -File artifacts/staging-schema-preflight-20261101/run.ps1 -Task export-db
powershell.exe -NoProfile -ExecutionPolicy Bypass -File artifacts/staging-schema-preflight-20261101/run.ps1 -Task verify-export
```

| Operation | Observed result |
| --- | --- |
| Transactional initialization | COMMIT acknowledged; schema `muvlk_state`, two tables, two primary-key indexes, five CHECK constraints, documented grants |
| Encrypted state | Exact nine approved envelopes, names and revision 1 match the baseline; one checkpoint with id=1/version=1 and exact source digest |
| Business counts | Zero orders, payment references, subscriptions, API keys, revocations, audit entries, pending/acknowledged notifications, rooms, OTP verifiers and bot events |
| Ownership and runtime grants | Both tables/schema owned by `muvlk_migrator`; runtime schema USAGE, SELECT and only documented UPDATE columns; DDL/whole-table UPDATE/INSERT/DELETE/TRUNCATE/REFERENCES/TRIGGER/MAINTAIN denied |
| Provider connections | Reviewed wrapper's live runtime/migrator TLS, role and transaction probes passed |
| Isolation | anon/authenticated/service_role lack schema USAGE; zero application tables in Realtime publications; no Data API setting changed |
| Runtime readiness | Actual application adapter authenticates all required envelopes successfully |
| Local backup | Read-only database snapshot exported to a new protected file; authenticated and compared exactly with baseline; environment and backup ACL checks passed |

Postcheck evidence time: `2026-11-01T12:16:55.336Z` on the operator clock.
Evidence: `artifacts/staging-schema-preflight-20261101/postcheck.json`.

## Backup identifiers

- Approved baseline: `muvlk-staging-synthetic-v1-20261101`.
- Checkpoint source digest:
  `4cf7aa3f8899cb50008ba1881caf8c3bb8d4de7449cd3c0e85b70a6472a3c642`.
- Baseline file SHA-256:
  `12ac5c3cae47e5c8e5b6c7d09c52b07fe29754bc3077b2767f85cbda0b25dc4b`.
- New post-initialization backup:
  `backups/staging-preflight-20261101/post-init.muvlk-state-backup`.
- Post-initialization file SHA-256:
  `6226764abc0b80f1f91d6df922de474a53280d2ac83732bc36a15dd408df2d04`.

Both backups are encrypted and ignored by Git, in a directory restricted to the
current Windows account and SYSTEM. No backup was overwritten. Keys remain in
the existing separately located protected staging environment file. No key was
rotated or copied to a hosting service. Database snapshot serialization can
change JSON key order; verification compares exact semantic encrypted records
and revisions rather than requiring equal backup-file bytes.

## Additional authorized read-only hosted checks

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File artifacts/staging-schema-preflight-20261101/read-only-hosted.ps1
```

Passed at `2026-11-01T12:20:39.170Z`, total bounded run 35.771 seconds:

- Two independent Node processes concurrently authenticated/read all nine
  defaults. Each application pool was capped at one connection; both passed.
- Closing and reopening only the test process's own pool preserved readiness.
- A fresh process using an intentionally wrong in-memory key received sanitized
  storage-unavailable failures for readiness and a billing read. Restoring the
  correct in-memory key recovered readiness. No environment file changed.
- Before/after repeatable-read snapshots show identical checkpoint, records,
  revisions, envelopes and timestamps. Additional tests performed zero database
  writes and terminated zero provider sessions.

Evidence: `artifacts/staging-schema-preflight-20261101/read-only-hosted-result.json`.
These checks establish bounded read/reconnect/fail-closed behavior, not hosted
load capacity, transactional billing/OTP correctness or outage recovery.

## Unresolved UTC clock discrepancy

The read-only checks exposed a timestamp approximately five hours ahead of the
operator clock. A separate read-only query inspected raw server text and numeric
epochs, ruling out a node-postgres Date parsing/display-only explanation:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File artifacts/staging-schema-preflight-20261101/clock-check.ps1
```

- Operator request/response: `2026-11-01T12:22:25.198Z` through
  `2026-11-01T12:22:25.388Z`.
- Database: `2026-11-01 17:22:25.976151+00`, TimeZone=`UTC`.
- Database epoch: `1793553745.976154`; agrees with its displayed UTC value.
- Database minus local midpoint: approximately **18,001 seconds**.
- Stored checkpoint timestamp: `2026-11-01 17:15:00.577741+00`.
- The independent tool clock reported `2026-11-01 12:21:49 UTC` shortly before
  this query, consistent with the operator clock.

Evidence: `artifacts/staging-schema-preflight-20261101/clock-check.json`.
The root cause and authoritative clock source are not established. No system,
provider timezone/clock setting or stored timestamp was changed. Resolve clock
alignment before relying on cross-system chronological cutoffs or advancing
time-sensitive release validation. The approved encrypted records and digest
are intact; the timestamp is the database's actual transaction default.

## Remaining boundaries

- Mutating hosted billing/OTP/outbox workflow tests were not run: this approval
  covers the fixed empty fixture and read-only validation. No additional orders,
  codes, notifications or API keys were inserted.
- Destructive faults, provider restart/outage injection and restoration into a
  second empty target remain outside this approval and unexecuted.
- Independently recoverable production keys, off-machine backups, verified
  retention/managed-backup settings and measured hosted restore/RPO/RTO remain
  production requirements. Local-only recovery applies to this disposable fixture.
- Actual Data API exposed-schema settings were not independently inspected;
  effective denial for all three API roles passed. Provider pooler client
  capacity/availability were not certified.
- No production database, real billing record, Vercel/Render setting or WhatsApp
  bot was accessed or changed. No deployment, push, deletion, cleanup or commit
  was performed. The synthetic staging schema and both backups remain intact.
