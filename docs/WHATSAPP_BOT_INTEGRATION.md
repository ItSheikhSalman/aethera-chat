# WhatsApp bot integration

## Preserved behavior

The bot uses `@whiskeysockets/baileys` 7.0.0-rc14 from the existing lockfile.
It is an unofficial WhatsApp Web protocol client using an outbound WebSocket,
not a browser/Chromium process and not the official Cloud API. QR pairing,
encrypted multi-file session keys, local admin settings, login/OTP commands,
contextual `done` replies and existing message templates are retained.
No real WhatsApp messages or payments are used by automated tests.

Exact developer commands and contextual administrator review commands are
forwarded; see [the command reference](WHATSAPP_DEVELOPER_WORKFLOW.md).
OTP verification, payment transaction validation, administrator authorization,
subscription transitions and the notification outbox belong to Next.js.
An administrator must independently check the payment in the receiving account.
A message or delivery ACK is never payment proof. Billing approval still needs
an authorized sender replying to the recorded review message for that order.

## Combined service public boundary

| Method and route | Authentication | Meaning |
| --- | --- | --- |
| GET /healthz | Public | Existing signaling liveness, uptime and aggregate counts |
| GET /health | Public, combined entry only | Generic `{ "status": "ok" }`; no bot details |
| WS /v1 | Existing origin/room/grant/device-proof rules | Unchanged standard/integration rendezvous |
| /bot, /bot/*, /botwa, /v1/bot, /api/send | None | 404, including authenticated requests; no public pairing or management API |

The bot makes server-authenticated requests to the website's POST
`/api/wa/webhook` and GET/POST `/api/wa/outbox`. Those existing server-only
website contracts are unchanged. The combined worker has no HTTP server. Its
connection, inbox and delivery monitor runs inside the private worker; no public
endpoint reveals pairing or account status. The preserved standalone panel is
for separately authorized local pairing, on loopback only, and must not be
mounted onto the public signaling listener.

The existing developer sign-in still obtains OTPs through WhatsApp and verifies
them on the website. Restricting all WhatsApp contact to administrators would
require a separately selected replacement login method. Payment administration
already requires the verified allowlisted sender and recorded review-message
context. This release does not silently remove developer authentication.

## Monitoring and recovery

Combined mode enables monitoring; standalone enables it with
`WHATSAPP_MONITOR_ENABLED=1`. The interval defaults to 300000 ms; configured
values must be integers from 1000 to 3600000. Checks inspect actual connection
state, durable storage lease/write availability, queue counts, delivery errors,
event processing older than 120 seconds and a worker running over 60 seconds.
No ordinary inactivity is treated as a processing stall.

The private in-process monitor contains initialization/authentication state, connection readiness,
last connection and successful bridge-event timestamps, last check time,
billing readiness, pending/uncertain counts and fixed diagnostic codes. Pending
count is the last fetched batch (at most 20), not the complete website queue.
Health is a periodic snapshot and may be stale until the next check. It includes
no message bodies, numbers, customer names, QR codes, keys or raw exceptions.

The combined supervisor runs the existing runtime in one child process, with
a 128 MiB V8 heap cap and no public port. Worker stdout/stderr is not forwarded,
so raw account or pairing output cannot leak into public service responses.
Failure reports a fixed diagnostic in operator logs and leaves signaling active.
The supervisor does not automatically respawn a crashed sender or clear its
lease. Shutdown requests the existing drain, then stops only its owned worker
after ten seconds if draining fails; an unreleased lease remains for review.
The cap is not a total RSS guarantee or a paired Render Free load measurement.

The connection makes up to five retries per connection sequence, starting at
five seconds and doubling to a five-minute cap. Only after these are exhausted
may the monitor start a new sequence, at most five times, with exponentially
increasing intervals capped at one hour. Active retries never overlap monitor
recovery. A successful validated connection resets the budget. Logout, invalid
session, account refusal/replacement and an operator disconnect do not silently
re-pair. The operator must use the existing authenticated panel when appropriate.

The monitor schedules one timer after each completed check and cancels it on
shutdown. Stopping during a storage probe cannot resurrect recovery. A hung
filesystem or external send is detected as a stall but is not automatically
restarted; the shutdown deadline leaves state locked for safe reconciliation.
Monitoring does not wake a stopped Render instance or promise 24/7 availability.

## Durable state and failure semantics

Keep the entire protected volume together: `settings.json`,
`notification-delivery.json`, `event-inbox.json`, `auth_session/`, volume marker
and restore receipt. Keep encryption/control/bridge/health secrets in the secret
manager; a legacy settings backup may itself contain secrets and needs private
access and encryption. Do not publish state backups or put them in Git.

Auth encryption retains the existing AES-256-GCM format and AAD. Writes flush
the temporary file, rename atomically and flush the directory on Linux. Incoming
command IDs are hashed and committed before invoking the website or replying.
Successful commands become complete; failure or crash leaves uncertain/processing
state. Replayed IDs are suppressed across restart. OTP recipients can send a new
command if a request was interrupted; OTP replies are not persisted in the
event-response cache, and duplicate events do not return a prior code.

Notifications use a committed `sending` intent before WhatsApp send, then a
returned message ID, then website acknowledgement. An ACK failure retries the
ACK without sending again. A send timeout/crash with no durable message ID is
uncertain and never automatically resent. Acknowledged tombstones remain to
reject duplicate backend events. Recipient approval and invoice payment state
are unchanged. The ledger caps at 5000 records/2 MiB; inbox at 10000/2 MiB.
Capacity exhaustion stops new processing. Automated archival/reconciliation is
NOT IMPLEMENTED; an operator must reconcile both stores and retain dedup records
for any retained/replayable backend events before pruning.

The website supports its existing encrypted PostgreSQL shared-state adapter and
the local single-writer file adapter. Production uses the existing approved
Supabase database and encryption roots; do not recreate it or copy local state
over it. Bot pairing, inbox, ledger and lease still require their own protected
durable storage. Supabase website readiness does not satisfy the bot mount guard.

## Migration and restoration

Stop the old bot, ensure outstanding approvals/sends are reconciled, and take
an access-controlled consistent snapshot of bot and website billing state.
The old bot does not know about the new volume lock: stopping it must be verified
by the operator. Never run old and new bot processes for the same linked account.

On a private Linux environment restore the bot backup to a separate persistent
mount with directories 0700 and files 0600. Verify existing encrypted credentials
using the unchanged state secret (set through the environment):

```sh
node scripts/verify-bot-restore.mjs /private/source-backup /state
```

The command checks byte-identical files, authenticated decryption, completed
pairing and bounded regular files, then writes a volume identity and restore
receipt. It does not connect to WhatsApp or change payment state. Keep
`autoConnect: true` only after the operator approves resuming the migrated bot.
A new empty ledger is appropriate only if the operator verifies that no prior
delivery ledger exists; never silently replace a missing production ledger.

Startup checks a recent receipt (30 days), stable secrets, volume identity,
separate Linux mount, encrypted state, approved autoconnect and an exclusive
`.bot-instance.lock`. Render's ephemeral root/overlay/tmpfs is rejected.
Graceful shutdown drains pending event work, notification work and key writes
before releasing the lock. A killed process leaves the lock in place: stop all
old writers and reconcile uncertain sends before manually clearing a stale lock.
This trades automatic crash restart for billing safety. A real backup restore,
pairing recovery and outage drill remain required before production.
