# Production recovery operations

Date: 2026-11-02. **RESOLVED: preparation tooling. BLOCKED: production activation.**
Nothing in this document installs a timer, provisions a service, uploads real
records or authorizes a production export/restore. Completed Supabase staging
initialization and its one-attempt hosted workflow must not be repeated.

## Policy and separation

Approve the actual production project, availability/pausing policy, capacity and
recovery objectives. Supabase Free is not an always-on or managed-backup promise.
The example policy proposes a 15-minute export interval, 60-minute RPO,
240-minute RTO, 30-day retention and at least two verified copies. These numbers
are proposals, not accepted service levels or measured production results.

Use an independently controlled encrypted object destination outside the database
project and this computer. Require private access, conditional create, verified
HTTPS, immutable versions/object retention, listing/retrieval during a disaster,
and an approved remote lifecycle policy. The generic destination contract is
`PUT <base>/<backup-id>` with `If-None-Match: *`, followed by authenticated `GET`.
It is not an S3 signer and does not configure any provider automatically. The
destination must implement this contract or an operator must supply a reviewed
gateway. A successful local mock is not an off-machine durability claim.

Escrow the **existing effective** storage and session roots independently from
the database, backup service and encrypted data. Include any legacy bot-settings
derivation root and the bot's separate `WHATSAPP_STATE_SECRET`. Record only key
recovery identifiers and custodians. Prove retrieval and decryption from a fresh
operator environment before release. Never rotate roots during migration, store
them alongside encrypted exports, commit them, or place them in browser env vars.

## Scheduled backup worker

`scripts/state/backup-job.mjs` authenticates/reconciles all nine state documents
from a consistent read-only database snapshot, writes a bounded encrypted export,
uploads ciphertext, retrieves it, compares its hash, then records an encrypted
authenticated receipt. Failed uploads/read-backs produce no success receipt.
The receipt and backup remain private. CLI failures emit a fixed sanitized code.

The worker refuses an absent explicit storage root, unsafe policy, oversized
exports, mismatched database host/user/database/port, invalid TLS configuration
and simultaneous local jobs. It reads source-size totals inside the snapshot
before loading the envelopes. Per-record maximum is 16 MiB; the backup format is
capped at 128 MiB and policy may set a smaller cap. Bot recovery has separate,
smaller bounds. Unknown/failed backup artifacts are retained for reconciliation.

Provision a dedicated login with only CONNECT, schema USAGE and SELECT on
`muvlk_state.records` and `muvlk_state.checkpoint`; no role inheritance, INSERT,
UPDATE, DELETE, DDL, ownership or superuser capabilities. The operator supplies
this reader through the transfer configuration names
`MUVLK_STATE_MIGRATION_DATABASE_URL` and its direct/session-mode CA settings.
That naming does not require giving the scheduler the migrator's privileges.
The actual migrator credential stays offline with the operator. Limit the worker
to one connection and include it in the production pool-capacity budget.

Copy/review `infra/backup/policy.example.json` outside the source checkout.
Replace every identity/host/destination placeholder; the username is essential
because Supavisor hosts are shared by multiple projects. In a protected service
environment provide `MUVLK_STORAGE_SECRET`, the reader configuration and
`MUVLK_BACKUP_UPLOAD_TOKEN`. Pin the certificate trust and hostname; never use
`NODE_TLS_REJECT_UNAUTHORIZED=0` or URL SSL overrides.

Prepared commands, only after the concrete production policy/export is approved:

```text
node scripts/state/backup-job.mjs init-directory --policy /etc/muvlk/backup-policy.json --approved-directory
node scripts/state/backup-job.mjs run --policy /etc/muvlk/backup-policy.json --approved-production
node scripts/state/backup-job.mjs status --policy /etc/muvlk/backup-policy.json
node scripts/state/backup-job.mjs retention-plan --policy /etc/muvlk/backup-policy.json
node scripts/state/backup-job.mjs prune --policy /etc/muvlk/backup-policy.json --approved-prune
```

The private directory must be new for initialization. Windows creates an
owner/SYSTEM ACL; Linux requires owner-only directories/files. No existing
directory permissions are altered. Crashed-job locks require operator
reconciliation after confirming that the original process stopped; no automatic
stale-lock stealing occurs.

`infra/backup/*.service` and `*.timer` are uninstalled systemd templates. Review
the service account, absolute paths, Node version, mount, network policy and
cadence against the policy before installation. The monitor retrieves the newest
copy and fails when RPO is exceeded. The retention job deletes only authenticated
expired **local** copies, preserving the configured minimum and unknown files.
It first verifies fresh remote recovery and at least the minimum retained copies.
No remote object is deleted by this tooling. Remote retention must cover the
approved recovery window independently, including account/project loss.

The failure unit logs a sanitized error to journald. Connect that event to an
approved on-call alert destination and demonstrate delivery/acknowledgement;
journald alone is not operator notification. Test missed timer, failed upload,
bad retrieval, expired recovery point, missing key and full-disk/permission
failures. Linux unit installation and alert delivery are not verified on this
Windows workstation. A read-only monitor cannot repair failed backups.

## Empty-target recovery and reconciliation

1. Preserve incident state, source provenance, the write cutoff, export ID/hash,
   independently recovered key ID and provider deployment IDs. Locate exports
   through the destination's independent inventory even if local receipts are lost.
2. Obtain approval for a new empty recovery target and stopped writer set.
   Retrieve the encrypted object with a separate recovery identity. Authenticate
   it using `node scripts/state/transfer.mjs verify --input <retrieved-file>`.
3. With the distinct operator login and runtime role, run
   `restore-empty-db --input <retrieved-file> --runtime-role <role> --quiesced`,
   then `verify-restored-db --input <retrieved-file>`. Both are subcommands of
   `scripts/state/transfer.mjs`. The target must be empty; do not drop a schema
   to make it fit. On uncertain commit, reconnect and verify the checkpoint
   instead of retrying blindly.
4. Verify exact encrypted envelopes/revisions, effective grants, TLS/hostname,
   application readiness and fresh-process revocations. Reconcile account/order
   ownership, active payment references, subscriptions, API keys, sessions,
   audit/outbox transitions and delivery ACKs through the recovery cutoff.
   Cross-check the separately recovered bot inbox/ledger; hold uncertain sends.
5. Measure retrieval, key recovery, restoration, reconciliation and service
   recovery times end to end. Compare actual loss window with approved RPO and
   total duration with RTO. Local synthetic timing is not production RTO evidence.

For rollback prefer a schema-v1-compatible application deployment using the
intact current database. The old file-only main must not become a billing writer
after new database payments. Never rewind billing, revocations or delivery ACKs
to an old backup without reconciling all later transitions. See
`MUVLK_ROLLBACK_RUNBOOK.md` and `MUVLK_DATABASE_MIGRATION_RUNBOOK.md`.

## Verification boundary

Synthetic tests cover encrypted read-back, restored envelopes, wrong/missing
keys, tampered remote data/receipts, upload failures, exclusive workers, bounded
HTTP retrieval, redirects, conditional upload, retention minimums, unknown-file
preservation, stale recovery refusal and exact database identity pinning. The
local PostgreSQL suite covers real empty-target restore, TLS, least privilege,
concurrency, revocations, restart, uncertain commit and history reconciliation.

**INCOMPLETE:** real destination, availability policy, independent key escrow,
actual reader/runtime/migrator grants, approved capacity/RPO/RTO, installed
schedule, remote retention/alert delivery and measured production drill.
