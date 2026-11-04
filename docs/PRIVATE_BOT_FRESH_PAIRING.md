# Fresh private pairing workflow: prepared, not authorized or executed

This is a new session workflow, not recovery of the incomplete legacy candidate.
It is separate from empty Supabase schema initialization. Do not run a bot or
scan a QR under schema approval. No live identity, root key or state directory
has been created by this preparation.

## Preserve the legacy source first

Preserve `D:\Chatting Website\services\whatsapp-bot`, all existing backups and
its effective pairing root byte-for-byte with current access restrictions.
Previous read-only evidence authenticated one encrypted creds record with the
legacy settings key; `registered` was false, inbox absent, delivery ledger
present, and 12,301 auth files existed. Full authority is unestablished. Do not
import it, reset its auth directory, set registered=true, manufacture a historical
inbox, rotate its root or use the local panel's relink action on that tree.

Privately select the intended fresh bot phone/account and admin allowlist. A new
session on the same phone is not evidence that old messages/outbox items never
existed. Before using that identity for billing, reconcile the old inbox/ledger,
website pending/uncertain deliveries and all previous writers. Do not discard
history to solve the missing inbox. No old process may be stopped without its
existing required explicit approval. A distinct account/session with a declared
new operational history is the least ambiguous fresh starting point.

Keep old pairing roots with old backups. If a new independent root is approved
for the fresh session, generate/store it privately through the owner's approved
secret handling and use it consistently for this session's local encryption,
remote import, Render recovery and backups. Do not reuse a database password or
website encryption root. Do not rotate any existing root. The import tool never
converts ciphertext encrypted under one root by silently substituting another.

## Stage an isolated local process after pairing approval

Choose a new protected state-only directory outside Git, for example beneath
`D:\MuvlkSecrets\private-bot-pairing\<owner-approved-run-id>`. This is a proposed
location, not a created directory. Verify ancestors and reject links/junctions;
use existing owner/SYSTEM private-directory checks. Never broaden an old ACL or
reuse a nonempty destination. Preserve both the old source and this new source.

The existing standalone entry is `services/whatsapp-bot/server.mjs`. It provides
the authenticated local operator panel. Use a separate LOCAL DEVELOPMENT owner
process only, never a Render shell or production-mode bypass. It must have:

| Configuration | Required local pairing scope |
| --- | --- |
| `NODE_ENV` | `development` in the isolated local process only |
| `WHATSAPP_HOST` | `127.0.0.1` |
| `WHATSAPP_PORT` | An unused loopback port chosen by the owner |
| `WHATSAPP_CONTROL_ORIGIN` | Matching `http://127.0.0.1:<chosen-port>` |
| `MUVLK_BOT_SETTINGS_FILE` | `<new-state>/settings.json` |
| `WHATSAPP_AUTH_DIR` | `<new-state>/auth_session` |
| `WHATSAPP_PASSWORD_FILE` | `<new-state>/admin-password.txt` |
| `MUVLK_BOT_INBOX_FILE` | `<new-state>/event-inbox.json` |
| `MUVLK_BOT_DELIVERY_FILE` | `<new-state>/notification-delivery.json` |
| `WHATSAPP_STATE_SECRET` | Explicit fresh-session-approved root from private custody |
| `WHATSAPP_CONTROL_PASSWORD` | Strong private panel password, never a command-line argument |
| `WHATSAPP_BOT_NUMBER`, `WHATSAPP_ADMIN_NUMBERS` | Privately confirmed normalized phone and comma-separated allowlist |
| `WHATSAPP_MONITOR_ENABLED` | `0` for the controlled pairing session |
| `MUVLK_API_URL`, `WHATSAPP_BRIDGE_SECRET` | Only the separately approved bridge context; no accidental production outbox access |

Reject inherited `RENDER`, `RENDER_EXTERNAL_URL`, `VERCEL`, `PORT`, production
state-directory/storage/database/import/verify flags and implicit SESSION_SECRET
fallback. This changes only the new local child environment, never live service
settings. `settings.mjs` also loads the service `.env` when present: inspect its
keys privately before launching and stop if it would reintroduce production
configuration. Do not edit/remove a protected `.env` or rely on default paths.

Create an explicitly new settings/history baseline under the approved fresh
directory, with `autoConnect:false`. A new empty inbox and ledger are legitimate
only for an approved new history before any events; record that provenance.
The general runtime loads missing empty files in memory and may not materialize
them until an event, so presence must be verified before offline import. Never
create empty files over old or unknown history. Match actual settings fields and
normalized phone/allowlist using the existing `settings.mjs` contract.

After explicit live pairing approval and all private environment checks, the
existing command from the canonical checkout is:

```powershell
node services/whatsapp-bot/server.mjs
```

Open only the selected loopback origin in the owner's private browser, sign in,
review settings, leave auto-connect disabled, and explicitly request Connect.
The QR remains in the authenticated local panel. No tunnel, public binding,
Render pairing URL or `/botwa`/`/v1/bot` endpoint is permitted. Never capture a QR,
password, private phone or raw auth state in shared screenshots/logs/reports.

**The existing standalone server is not an auth-only pairing tool.** Once
connected it processes bot commands, can send error/OTP replies and polls its
configured website outbox. A future approval must explicitly cover that live
behavior and the approved bridge target; otherwise do not launch/connect it.
A strictly no-message pairing session requires a separately reviewed auth-only
launcher before connection. This preparation does not claim such a launcher
exists, and does not authorize production bridge calls or messages.

## Stop, authenticate, back up and import in separate approved steps

1. Confirm the registered account matches the pinned phone. Gracefully stop the
   newly approved pairing process via its own Ctrl+C handler; allow auth/inbox/
   ledger writes to drain. Do not use logout/relink, which can archive or invalidate
   auth. Verify its process has exited and no other writer holds this state.
2. Preserve the complete fresh source and a separate state-only offline snapshot.
   Keep settings, auth_session, actual inbox and actual delivery ledger together.
   Before import only, set `autoConnect:true` in the reviewed OFFLINE import
   snapshot as required by `prepareRemoteImport`; never restart the local pairing
   process on that enabled snapshot. The approved live worker remains disabled.
3. In an isolated owner process containing only the exact session root, run the
   offline check on that snapshot:

   ```text
   node services/whatsapp-bot/remote-state-tool.mjs prepare --source <protected-offline-snapshot>
   ```

   It authenticates every encrypted auth record, requires registered credentials
   and complete history, checks private permissions/limits and rechecks hashes.
   Missing state is a stop condition. No root, auth or ciphertext is printed.
4. Make a whole-state authenticated encrypted archive, including sensitive
   settings and inbox/ledger metadata. Retain an independent copy outside this
   D drive/Render filesystem with the recovery key in separate private custody.
   Record source quiescence/authority, archive hash and bytes, key-custody reference,
   and a successful isolated restore/authentication drill. The 54-file historical
   owner backup receipt alone is insufficient for this new complete-state backup.
5. Only after separate credential/import approval and passed schema verification,
   use the dedicated import-role connection plus
   `MUVLK_BOT_REMOTE_IMPORT_APPROVED=1` with the existing `import --source` command.
   Run storage-only `verify` with runtime credentials and
   `MUVLK_BOT_REMOTE_VERIFY_APPROVED=1`; it claims/releases a lease but never pairs.
   Disable import login after verified import. No import credentials go to Render.
6. Before separate Render activation, verify one writer, website billing durability,
   bridge/number/allowlist equality, database TLS and capacity, paired Free resource
   use, and independent remote backup/checkpoint frequency. Keep the existing
   single signaling service, `/healthz`, `/v1` and Auto-Deploy OFF unchanged.

After an ambiguous send or crash, preserve the durable lease and reconcile the
inbox, delivery ledger and website outbox. No lease stealing or replaying old
snapshots is allowed. Fresh pairing does not remove that requirement.
