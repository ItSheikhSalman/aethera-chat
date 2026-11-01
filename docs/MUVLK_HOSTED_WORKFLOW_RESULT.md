# Hosted synthetic workflow and Windows Time result

Result: PASS on 2026-11-01 under existing approval
`muvlk-staging-workflows-v1-20261101`. Source remains
`69f08d3123d59dd7d372b4ec9f41e34fb4f2a7aa` on
`integration/signaling-bot-monorepo`. No application/migration source, deployment,
production system, main branch or WhatsApp bot was changed.

## Windows Time resolved without configuration changes

The existing `time.windows.com,0x9` source was reachable: three read-only NTP
stripchart samples were about +0.009 seconds. Historical Windows events 134
recorded DNS failures and exponential retry backoff. After the earlier five-hour
clock correction, W32Time still showed leap 3, stratum 0, stale phase offset
3866 seconds and a pending peer with about 12024 seconds until its next poll.
This was an unhealthy client state, not evidence of a currently unavailable
NTP server. The precise internal cause of that stale state is not proven.

Executed through standard Windows administrator elevation:

```powershell
Restart-Service -Name W32Time
w32tm.exe /resync /rediscover
w32tm.exe /query /status /verbose
```

Resync succeeded at `2026-11-01T17:59:54Z`. Status: leap 0, stratum 5,
Last Sync Error 0, phase offset +0.002171 seconds. New events 37 and 35 confirm
valid NTP data and synchronization from the configured source. Status remained
synchronized after the hosted run. Before/after effective configuration matched;
timezone remains `Pakistan Standard Time`, source and poll/correction settings
are unchanged. No alternative source or database timestamp change was needed.

The fresh pre-workflow UTC gate at `2026-11-01T18:08:23Z` passed:

| Independent reference | Offset from operator UTC |
| --- | ---: |
| Google HTTPS, verified TLS | -0.825 seconds |
| Cloudflare HTTPS, verified TLS | -0.7625 seconds |
| Google NTP | +0.1161 seconds |
| Cloudflare NTP | +0.1604 seconds |
| Supabase UTC, verified TLS | +0.00923 seconds |

NTP samples are unauthenticated supporting evidence; two independent HTTPS
references also passed. Database UTC was checked again in final read-only
snapshots within the approved two-second bound. Windows' reported root dispersion
was 7.772 seconds, so this is observed UTC agreement, not precision-clock
certification or a long-term clock stability guarantee.

Clock evidence:
`artifacts/approved-workflow-20261101/clock-service-restart-result.json` and
`artifacts/final-staging-validation-20261101/independent-time-b266de282a923b85.json`.

## Exact approved workflow outcome

The reviewed manifest `MUVLK_HOSTED_SYNTHETIC_TEST_PLAN.md` was preserved unchanged.
The user's later approval supersedes its original preparation-time status.
Runner code and manifest hashes are preserved privately with the result.

Before writes, the project-pinned runtime connection, verified TLS, exact nine
baseline envelopes/revision 1, empty decoded defaults, original backup hashes
and unchanged initialization marker passed. No initialization was repeated.
The runner allowlisted SQL and enforced per-step/document update budgets,
transaction limits and a monotonic deadline. It used at most two connections,
with the parent pool closed before separate-process races.

All 34 steps passed:

- OTP ownership, issuance throttle, failed-attempt budgets, replay rejection
  and exactly one success across two independent Node processes.
- Billing ownership/reference uniqueness, idempotent creation/submission,
  concurrent duplicate approval, one 30-day subscription, rejected second order
  and expiry-based denial/restoration.
- API-key hashing, fifth-slot quota race, last-use suppression, owner checks,
  revocation and replacement within quota.
- Encrypted session validation, durable revocation and fresh-process rejection.
- Three unique outbox claims across two processes, lease/attempt metadata,
  simulated ACKs, duplicate ACK and conflicting ACK rejection. No actual message
  delivery or payment occurred.

| Record | Workflow UPDATEs | Cleanup UPDATEs | Final revision |
| --- | ---: | ---: | ---: |
| billing | 17 | 1 | 19 |
| api_keys | 9 | 1 | 11 |
| otp | 16 | 1 | 18 |
| revoked_sessions | 1 | 1 | 3 |
| Five remaining documents | 0 | 0 | 1 each |

Total: **43 workflow + 4 cleanup UPDATEs**, 53 workflow transaction attempts,
**120.188 seconds**, within limits of 47/80/350. No unexpected database state,
failed hosted assertion, migration error or ambiguous commit occurred.

Before cleanup the verified state contained two orders (PAID/REJECTED), one
subscription, six hashed API keys (five active), two audit entries, one session
revocation, no live OTP verifier, expected OTP issuance/attempt buckets and three
simulated delivered outbox entries. It was preserved in an encrypted snapshot.

Cleanup locked the checkpoint and four affected rows, compared exact expected
records/revisions, and restored the original envelopes with four guarded UPDATEs
in one transaction. All nine encrypted envelopes and decoded empty defaults now
match the original baseline. Five untouched rows retain exact revisions and
timestamps. Every checkpoint column remains unchanged, including
`restored_at = 2026-11-01 17:15:00.577741+00` and original source digest
`4cf7aa3f8899cb50008ba1881caf8c3bb8d4de7449cd3c0e85b70a6472a3c642`.

## Protected recovery evidence

New protected, Git-ignored directory:
`backups/staging-workflows-20261101-d52be8cf0f08408b`.

| Artifact | SHA-256 |
| --- | --- |
| after-workflows.muvlk-state-backup | 7e6a02bcd7a91f62e9bb7b574c531d7568e7ab9c5d1f421a8234940c4736faf9 |
| final.muvlk-state-backup | 8fc313244e00e755612cc4cb0bb9617fed91b501c2cf6b205e3cdce4543a4513 |
| journal.encrypted.jsonl | 77ad304c3d9750f8cdb94bc8dfe36b1b8bfcd9175514f8aff29b256daca84efc |

Both new backups were authenticated/decrypted, reconciled and compared against
consistent database snapshots. All 422 encrypted journal entries authenticated
with consecutive sequence numbers. Seven evidence files have explicit restricted
ACLs for the current Windows user and SYSTEM; their directory is also protected.
The baseline and post-init backup hashes remain exactly unchanged.

The final backup's record digest is
`c30d495db465e2e611dfacdc362f7477bc7da99068dea80a4d60dba8657fad7a`.
It differs from the live checkpoint's initialization provenance because revisions
advanced. Do not run `verify-restored-db` against this current target using that
new backup: its checkpoint comparison expects the digest set by a restore.
Use exact live record/envelope/revision comparisons plus the preserved checkpoint,
as this runner did. A future separately approved restore into an empty target
will set the checkpoint to the final backup digest, after which that CLI verifier
is appropriate. No restore into another database was performed here.

Executed launcher:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File artifacts/approved-workflow-20261101/run-approved-workflow.ps1
```

**Do not rerun this one-attempt workflow.** Its revision-1 precondition no longer
holds. Future mutation/recovery needs a new concrete scope and authorization.
The protected `result.json`, `runner-manifest.json` and encrypted journal provide
reconciliation evidence. Credentials, raw keys, OTPs and session tokens were not
printed.

## Retained invocation failures and test limits

The first launcher stopped locally before any database access: it incorrectly
applied the credential file's explicit-ACL rule to existing backups inheriting
owner/SYSTEM-only permissions from their protected directory. Inspection verified
the original protection; the validator was corrected to check file and parent.
No old file, permission or database state was changed. Only the subsequent
single hosted attempt executed workflow writes, and it passed.

The new offline runner validation passed 34 steps with exact manifest counts and
40 guard rejections, using no database connection. Its in-process checks are not
the separate-process hosted evidence above. Evidence:
`artifacts/approved-workflow-20261101/offline-AHIMnl/result.json` and
`artifacts/approved-workflow-20261101/hosted-launch-d52be8cf0f08408b.json`.

Previously completed source/security tests and production build remain passing
evidence for unchanged application source; see `MUVLK_FINAL_STAGING_VALIDATION.md`.
This run did not certify provider failover, destructive recovery, real external
delivery, production traffic or off-machine restore.

## Remaining production gates

No clock or approved synthetic-workflow blocker remains. Before production:

1. Verify production availability/retention, independently recoverable encryption
   keys and off-machine backups, and measure restore/RPO/RTO on an approved target.
2. Reconcile authoritative historical records and record compatible rollback
   deployment IDs.
3. Verify separate bot recovery and sole-writer lease; resolve the existing Nitro
   consumer/isolation disposition (8 moderate/2 low advisories, no high/critical).

Local-only recovery was accepted solely for this disposable staging rehearsal.
No deployment, push, production change or destructive fault test was performed.
