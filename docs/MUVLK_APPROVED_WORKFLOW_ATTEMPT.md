# Approved clock synchronization / workflow attempt

Historical attempt: the subsequent existing-source repair and approved hosted
workflow passed. See `MUVLK_HOSTED_WORKFLOW_RESULT.md` for the current result.
The failed synchronization evidence and stop decision below are preserved.

The user approved starting Windows Time and resynchronizing with the existing
configured NTP source, then executing `muvlk-staging-workflows-v1-20261101` after
successful synchronization. The workflow approval remains recorded but has not
been exercised. No workflow UPDATE, cleanup, new database snapshot backup,
deployment or push occurred in this attempt.

## Observed result

- Initial `Start-Service W32Time` could not open the service because the caller
  lacked an Administrator token. The same approved commands were subsequently
  run through normal Windows UAC elevation; no permissions/configuration were
  weakened or changed to work around that boundary.
- Windows Time is now Running, still Manual startup, configured NTP type `NTP`
  and source `time.windows.com,0x9`.
- Timezone remains `Pakistan Standard Time`.
- UTC stepped from `2026-11-01T12:51:38.6527803Z` before the elevated sequence
  to `2026-11-01T17:51:39.9758469Z` afterward.
- The explicit resync output nevertheless said:
  `The computer did not resync because no time data was available.`
- Read-only status still reports Leap Indicator 3 (not synchronized), Stratum 0,
  source `time.windows.com,0x9` and poll interval 1024 seconds.

The resync program returned exit code zero despite its failure message. Therefore
the raw `clock-sync-result.json` field `passed:true` only reflects command exit
codes and unchanged configuration; it does **not** establish NTP synchronization.
The message and subsequent service status override that preliminary flag.

## Independent verification

Fresh independent observations at operator UTC `2026-11-01T17:52:41Z`:

| Reference | Offset from operator midpoint |
| --- | ---: |
| Google HTTPS, verified TLS / HTTP 204 | -0.521 seconds |
| Cloudflare HTTPS, verified TLS / HTTP 200 and trace epoch | -0.499 seconds |
| Google NTP, stratum 1 | +0.128 seconds |
| Cloudflare NTP, stratum 3 | +0.188 seconds |
| Supabase, verified TLS / raw UTC epoch | -0.00088 seconds |

Thus the approved two-second instantaneous clock agreement criterion passes.
The configured Windows Time source's synchronization state is still unsuccessful,
so the operation stops here under the user's stop-on-unexpected-state instruction.
No retry, source change, timezone change or stored timestamp rewrite was attempted.
The optional Microsoft HTTPS reference was unavailable; the two independent
HTTPS and two NTP references above succeeded.

The database checkpoint still reports
`2026-11-01 17:15:00.577741+00` and source digest
`4cf7aa3f8899cb50008ba1881caf8c3bb8d4de7449cd3c0e85b70a6472a3c642`.
Only a read-only clock/checkpoint query contacted Supabase. No record UPDATE,
cleanup or backup overwrite was issued. Original backups were not modified.

Evidence:

- `artifacts/approved-workflow-20261101/clock-sync-result.json` (raw command output).
- `artifacts/final-staging-validation-20261101/independent-time-ddadd92f3e2687c4.json`.
- `artifacts/approved-workflow-20261101/attempt-result.json` (final interpretation).

## Remaining blockers

Resolve the existing Windows Time source's unsynchronized status before claiming
successful synchronization and starting the already-approved workflow. Any change
to NTP configuration or other clock-remediation method is outside the current
approval. Do not rerun initialization or request the same workflow approval again.

Actual hosted workflow/race and guarded-cleanup evidence, and the new final-state
backup, remain pending. Production still requires independently recoverable keys,
off-machine retained backups and measured restore, authoritative history and
rollback deployment IDs, bot restoration/sole lease, and the existing Nitro
disposition gate. None was bypassed by the disposable-staging authorization.
