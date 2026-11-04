# Muvlk monorepo architecture

Updated 2026-11-01. This integration extends Phase 1-5 on branch
`integration/signaling-bot-monorepo`, based on `3be0e42`. Production release is
not approved. The original bot repository is retained at
`https://github.com/ItSheikhSalman/aethera-whatsapp-bot`.

## Source ownership and preservation

The full 26-file standalone bot source at
`1fd75c8c9e4b0729d9092c8dd78b105a8339001d` was already present under
`services/whatsapp-bot/`. The continuation verified every file against the
fetched original checkout and completed the existing partial runtime extraction;
it did not create a second bot or replace its provider. Run
`node scripts/audit-monorepo-source.mjs` to reproduce the local comparison when
the original checkout is present in `artifacts/aethera-whatsapp-bot`.
No credentials, pairing state, databases, logs or dependencies were imported.

```text
src/                           Next.js rooms, developer portal and billing authority
services/signaling-server/     Existing room/grant authority, WebSocket /v1
  server.js                    Standalone entry and reusable server factory
  combined.mjs                 Optional single public listener and private worker
  botRoutes.mjs                Generic /health alias; no bot forwarding
  botWorker.mjs                Bounded child supervisor and graceful drain
services/whatsapp-bot/          Existing Baileys bot, panel and authenticated bridge
  runtime.mjs                  One connection/worker/monitor per runtime
  worker.mjs                   Private background entry; no HTTP server
  stateGuard.mjs               Restore verification and exclusive volume lease
  delivery.mjs                 Durable notification intent and acknowledgement ledger
  inbox.mjs                    Durable hashed command event IDs
packages/sdk/                  Direct browser SDK, preserved
packages/storage-server/       Ciphertext storage adapters, preserved
packages/isolated-interface/   Independent-origin encrypted text, preserved
```

```mermaid
flowchart LR
  Browser[Standard rooms / SDK] -->|WSS /v1| HTTP[One Node HTTP listener]
  HTTP --> Signal[Existing signaling / integration authority]
  Supervisor[Combined supervisor] --> HTTP
  Supervisor -->|Private child / no public port| Bot[Baileys runtime]
  Bot -->|Outbound WhatsApp WebSocket| WA[WhatsApp]
  Bot -->|Authenticated /api/wa/webhook and /api/wa/outbox| Web[Next.js billing authority]
  Web --> DB[Existing encrypted Supabase shared state]
  Bot --> Disk[Protected persistent bot volume]
```

Standard chat/media ciphertext stays peer-to-peer or TURN-relayed as before.
No mandatory message database, V3 change, isolated-interface boundary change,
SDK API change or developer entitlement change is introduced.

## Listener and process model

`node services/signaling-server/server.js` keeps the existing signaling-only
service. `node services/signaling-server/combined.mjs` uses the same server
factory, room authority, origin validation, WebSocket upgrade path and limits.
Its default is bot disabled. It binds `PORT` and `0.0.0.0` in hosted environments.
The bot runs in one child process within the same service, with a 128 MiB V8
heap cap, private IPC and no HTTP server. There is one public listener. A worker
failure leaves signaling running; no automatic process respawn steals a lease
or repeats an uncertain send. This does not change the original standalone bot.

Combined HTTP routes do not bypass integration authorization. `/api/send`,
`/bot`, `/bot/*`, `/botwa` and `/v1/bot` are absent even with a bearer token.
`/health` is generic and `/healthz` keeps its signaling contract. Pairing remains
a separately approved offline/local operator workflow; no QR or account state
is available from the public listener.

## Capability classification

| Capability | Classification | Scope |
| --- | --- | --- |
| Complete existing bot source retained | IMPLEMENTED / TESTED | 26 source files compared; original repository unchanged |
| One HTTP listener with existing /v1 | IMPLEMENTED / TESTED | Local HTTP/WebSocket coexistence and route isolation |
| Five-minute health monitor | IMPLEMENTED / TESTED | Fake-clock scheduling, bounded recovery, stop behavior |
| Durable inbox and delivery intent | IMPLEMENTED / TESTED | Mock sends, duplicate/restart/uncertain-send tests |
| Encrypted auth restore and volume lease | IMPLEMENTED / TESTED | Synthetic credentials; actual production restore NOT TESTED |
| Website payment transitions/outbox | IMPLEMENTED / TESTED | Existing single-writer store, mock approval and fresh-process restart |
| Combined public deployment | PARTIALLY IMPLEMENTED | Configuration prepared; account config/storage/resource gates outstanding |
| Multi-replica billing / distributed lock | NOT IMPLEMENTED | Keep one authoritative website writer and one bot |
| Exactly-once external WhatsApp delivery | NOT IMPLEMENTED | Uncertain delivery is held for operator reconciliation |
| Cloud API webhook | NOT IMPLEMENTED / NOT APPLICABLE | Existing provider is Baileys WhatsApp Web |

See [bot integration](WHATSAPP_BOT_INTEGRATION.md),
[deployment](RENDER_DEPLOYMENT_GUIDE.md) and
[verification and limitations](RENDER_RELIABILITY_REPORT.md).
