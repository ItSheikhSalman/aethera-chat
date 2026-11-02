# Historical state inventory and authority

Date: 2026-11-02. **VERIFIED: read-only local inventory. BLOCKED: real migration.**

`scripts/state/inventory.mjs` inventories the nine required encrypted document
files without decrypting them by default. It reports file size/hash, envelope
format, absent documents and unknown authority; it never emits payloads or keys.
File stores have no database revision counters, so their revision is reported
as unknown rather than inferred as a production revision. Missing or malformed
data is not converted to defaults. Linked/oversized inputs are refused.

It lists default state paths and recognized overrides from the current process
and root/bot/signaling environment files without loading those files into the
application. Entries are candidates, not a statement of environment precedence
on a historical deployment. Ambiguous expansions are flagged with values omitted.
It does not read staging credentials or connect to a database.

```text
node scripts/state/inventory.mjs --root <source-checkout> --output <new-private-report-file>
node scripts/state/inventory.mjs --directory <approved-offline-data-directory> --output <new-private-report-file>
```

Authenticated inspection requires both `--authenticate --authorized-decryption`
and an explicitly supplied existing `MUVLK_STORAGE_SECRET`. These switches are
not a substitute for the user's approval to decrypt real records. No such real
decryption was performed. Synthetic tests exercise the gated path, all-document
reconciliation, missing records and tamper rejection.

## Available source evidence

- **VERIFIED:** current and historical main `ccd0cb7` use `MUVLK_DATA_DIR` or
  `<working-directory>/data`. The historical store itself warns that ephemeral
  serverless filesystems are not durable. That code does not prove which
  deployment actually wrote a given local file.
- **VERIFIED:** current hosted website paths require PostgreSQL and refuse file
  fallback. Standard chat message history remains database-free. The nine shared
  documents hold accounts/billing, keys, OTP, revocations and required control state.
- **VERIFIED:** default local `data/api_keys.json`, `billing.json`, `rooms.json`
  are nonempty `muvlk-store-v1` envelopes. Private sizes/hashes are retained in
  `artifacts/blocker-resolution-resumed-20261102/real-metadata.json`.
- **VERIFIED:** `bot_events`, `bot_orders`, `bot_sessions`, `otp`,
  `revoked_sessions`, `room_limits` are absent at that local path. Six default
  website/bot state paths and no override paths were discovered in the inspected
  environment candidates. No database connection was attempted.
- **INCOMPLETE:** the local three documents could be development or historical
  records. Their production authority and whether they contain migratable
  accounts/orders/subscriptions/keys cannot be established without provenance and
  approved authenticated inspection. No fixture classification is assigned.

Bot paths default to `services/whatsapp-bot/auth_session`, `settings.json`,
`event-inbox.json`, `notification-delivery.json`, and `admin-password.txt`.
Managed production overrides those paths under `MUVLK_BOT_STATE_DIR` on a
protected persistent volume. The local default inbox is absent. Optional SDK
ciphertext history uses separate operator-provided adapters and is not included
in the nine-document export; its actual deployment/use also needs operator evidence.

## Exact evidence needed to establish authority

1. Vercel website deployment IDs, source commits, active aliases, environment
   scope/override **names**, effective `MUVLK_STATE_BACKEND`/data location, working
   directory, and the last successful authoritative billing write/cutoff. Export
   values privately only where recovery actually requires them; no keys in reports.
2. Render website/bot/signaling service IDs and deployment history; mounted disk
   IDs/paths, replica counts, last writer lifecycle, env-source provenance and
   any previous self-hosted location. Signaling RAM state is not a billing ledger.
3. A provenance-backed snapshot of every prior durable location or backup,
   including the matching encryption-root recovery identifier. Identify the
   application instance that wrote it and the supported time window. Absence
   from the current checkout cannot establish absence from production history.
4. Approval to authenticate an offline copy, then reconcile all nine stores,
   payment IDs, order ownership, subscriptions, API-key hashes, revocations,
   account mappings, audit/outbox IDs and delivery ACKs with the separate bot
   ledger/inbox. Record discrepancies without copying private identifiers into
   public documents. Explicitly decide every missing-store transition.
5. Approve the exact migration source digest, target, writer freeze and rollback
   compatibility. Do not use `--new-install`, reset stores or overwrite records
   to make an unknown history pass validation.

No provider dashboard evidence, authoritative writer or real reconciliation was
obtained during this task. Those are the remaining external decisions/resources.
