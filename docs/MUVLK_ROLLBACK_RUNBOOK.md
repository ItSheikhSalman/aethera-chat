# Release rollback runbook

Status: procedure IMPLEMENTED; synthetic restoration TESTED. Production deployment
IDs, backups and provider restore drill: BLOCKED BY EXTERNAL DEPENDENCY.

## Record before approval

- Integration source commit and previous successful website/signaling deployment
  IDs; record the legacy Nitro deployment separately.
- Effective root/start/build/health configuration, allowed origins, proxy policy,
  TURN settings, optional integration registry and secret identifiers (no values).
- Shared-state schema version 1, authoritative migration source digest, encrypted
  website backup ID/cutoff, independent bot auth/inbox/delivery backup ID/cutoff.
- Approved database-backed application rollback commit, runtime role and sole
  bot instance/lease. Verify keys restore both website and bot backups.

`main` at the preflight base was `ccd0cb7678ac12d9a44fa7f6c0890a042e6d7e64`.
That old filesystem-only application is NOT a safe database-backed rollback
target after new payments have committed. Source rollback and data recovery
are different decisions. Feature branches are preserved; no force push is needed.

## Incident procedure

1. Stop new payment approvals and drain website writers. Stop bot sending before
   moving ownership. Preserve logs without message/secret contents and capture a
   new consistent database snapshot. Do not overwrite the incident state.
2. Identify whether the incident is application code, database connectivity,
   corrupt data or uncertain external delivery. Use `/api/healthz`, sanitized
   503 codes, database monitoring and protected bot diagnostics. Health responses
   are evidence at a moment, not a guarantee that all records are correct.
3. Prefer deploying the previous approved schema-compatible database-backed
   application against the current intact database. This preserves newly
   confirmed transactions. Verify it in staging before changing the live writer.
4. If recovery requires restoring data, restore an authenticated backup into a
   NEW empty target. Verify exact contents with `verify-restored-db` while
   writers remain stopped. Reconcile every payment/API-key/revocation/outbox
   transition after the backup cutoff from authoritative evidence. Never
   blindly rewind confirmed payments or reactivate revoked keys/sessions.
5. For lost commit acknowledgement, inspect durable status before retrying.
   API-key creation may commit without delivering the raw key; list/revoke the
   unseen key rather than blindly issuing another. OTP consumption may commit
   before the response; a new authorized OTP can be requested after its throttle.
6. Restore bot state independently. Keep acknowledged notification IDs, hold
   uncertain sends for reconciliation, and verify the exclusive persistent
   volume lease. Never run old and new paired bots together or delete a stale
   lease before proving the previous owner is stopped.
7. Recheck OTP/login/logout, subscription and key state, payment-reference
   uniqueness, outbox ACKs, standard rooms and encrypted chat/media/file flows.
   Resume one writer set only after operator approval and reconciliation.

Signaling rollback uses the prior successful Render signaling-only deployment
with the same `/v1` authorization and environment. Restart loses RAM authority
and active sockets; clients may need new sessions/grants. No zero-downtime claim.
Do not route users to the Nitro prototype as a substitute. Nitro rollback must
preserve its approved access controls and account for unknown consumers.

No rollback, live migration, environment change or deployment is executed by
this runbook. Do not apply it to production without incident/release authorization.
