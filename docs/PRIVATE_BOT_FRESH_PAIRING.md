# Fresh private administrator pairing

Current procedure: [PRIVATE_BOT_ACTIVATION.md](PRIVATE_BOT_ACTIVATION.md).
The private production namespace is owner-verified and empty; do not initialize
it again. Legacy auth, its encryption root, original bot repository and all
backups remain preserved. Previously inspected legacy credentials were not
registered and the inbox was missing; no invented empty history is importable.

A reviewed auth-only launcher is now implemented. It requires a new private
state directory, explicit fresh root, pinned phone and administrator allowlist.
It never uses a public or loopback management endpoint, website bridge, outbox
or command handler. It ignores incoming messages and exposes no send method.

Offline preparation (no WhatsApp connection):

```text
node services/whatsapp-bot/pair-private.mjs prepare <new-private-state-directory>
```

After separate live pairing approval, in the same private operator environment,
set `MUVLK_BOT_PAIRING_APPROVED=1` and use a separate empty protected QR directory:

```text
node services/whatsapp-bot/pair-private.mjs connect <state-directory> <private-qr-directory>
```

The approved values must be supplied privately as `WHATSAPP_BOT_NUMBER`,
`WHATSAPP_ADMIN_NUMBERS` and `WHATSAPP_STATE_SECRET`. No Render/Vercel context,
production NODE_ENV, database URL or old runtime path overrides are permitted.
State and QR paths must be absolute, outside Git and nonoverlapping. Existing
state, nonempty history and locks refuse the fresh-pairing operation.

Use the pinned phone's Linked devices privately. The tool verifies that account,
stops after pairing, drains writes, validates registered auth and removes its
QR on normal exit. On interruption/failure, preserve the state for review; do not
relink, overwrite or reset it. The general `server.mjs` is not an auth-only tool
and must not substitute for this command under no-message pairing approval.

Before any approved import, create an independent encrypted whole-state backup
and restore it into a new protected directory using `backup-state.mjs`. Preserve
the fresh source with `autoConnect:false`; prepare a separately reviewed offline
import snapshot with approved `autoConnect:true`. Authenticate that snapshot,
back it up, import once with the restricted import role, read back with the
runtime role, then disable import login. None of these live actions has run.

Supabase recovery survives complete Render filesystem loss after a clean stop.
Crash leases and uncertain sends require operator reconciliation, never automatic
takeover. Keep current remote schema/data backups and matching keys off-machine;
a pre-import archive becomes stale after the remote worker starts writing.
Exact credentials, backup commands, gates and evidence are in the activation
handoff. No live pairing or message delivery is authorized by this preparation.
