# Production approval checklist

> Archived provider observations: preview URLs, Nitro endpoints and recorded deployment hashes below are historical evidence, not current production configuration. Use [canonical production origins](PRODUCTION_ORIGINS.md). This record does not authorize enabling Nitro or changing services.

Classification: source candidate IMPLEMENTED / locally TESTED; production release
BLOCKED BY EXTERNAL DEPENDENCY. Do not push main until all operational gates pass
and the user explicitly approves the exact deployment impact.

Current release evidence and unresolved gates are in
`MUVLK_FINAL_PRODUCTION_HANDOFF.md` (2026-11-02). Bounded bot recovery, scheduled
backup preparation and historical inventory instructions are in
`MUVLK_BOT_BOUNDED_RECOVERY.md`, `MUVLK_PRODUCTION_RECOVERY_OPERATIONS.md` and
`MUVLK_HISTORICAL_STATE_INVENTORY.md`. Resolve the latest integration publication
as described in the handoff; do not use an older documentation hash as the RC.

## Source checkpoint

- [ ] Record the final integration commit from the publishing response and verify
  `git ls-remote origin refs/heads/integration/signaling-bot-monorepo` matches it.
- [ ] Fetch again; confirm `origin/main` is an ancestor. Stop if it diverged.
  Use a normal fast-forward only; preserve Phase 5 and the original bot repository.
- [ ] Review current CI results and local evidence in `MUVLK_FINAL_COMPLETION_REPORT.md`.
  No claim that newly prepared CI has run until GitHub confirms an execution.
- [ ] Review the remaining legacy dependency advisories and the approved Nitro
  access/deployment disposition. A clean primary dependency audit is insufficient.

## Hosting choice and prerequisites

Previously recorded configuration is Vercel `muvlk`, main/root `./`, Next.js,
Node 24.x, `muvlk.vercel.app`; Render `muvlk`, main/root
`services/signaling-server`, Virginia, observed build `npm install`, `/healthz`
and `/v1`; Vercel `vercel-signaling`, main/root `services/vercel-signaling`,
Nitro, Node 24.x, `muvlk-signaling.vercel.app`. No dashboard settings were changed.

| Consideration | A: Existing Vercel website + Supabase Postgres | B: Approved Render website + durable Postgres |
| --- | --- | --- |
| Deployment/change scope | Smallest change; existing site/domain stays | New root Node service and approved URL/callback cutover |
| Cost | Existing website plan plus approved database/backup policy | Approved website compute plus durable DB and bot storage |
| Cold starts/reliability | Existing Vercel execution model; validate DB reuse | Free may sleep; sustained billing availability needs suitable approved service |
| Connections | Transaction pooler: default one per Node instance; bound aggregate | Default four for direct/session, one for transaction; bound aggregate |
| Resource needs | Existing Next footprint; external verified-TLS DB path | Next build/runtime memory and CPU must be measured on chosen plan |
| Operations/rollback | Preserve domain; schema-compatible rollback | Service monitoring plus DNS/link/cookie migration and dual-host rollback control |
| URL preservation | `muvlk.vercel.app` retained | Render cannot take ownership of a Vercel subdomain; approved domain/redirect plan required |
| Billing safety | Same migration/quiescence/backup requirements | Same, plus prohibit overlapping website writers during cutover |

Recommendation: preserve architecture A, with user-approved Supabase as the
preferred PostgreSQL provider; see `SUPABASE_SHARED_STATE.md`. B remains
prepared if the user approves moving the website. No paid resource currently has
approval, so neither database cutover nor automatic site migration is authorized.
Account-specific pricing, DB limits and uptime/backups must be verified before
resource approval; no fixed costs or 24/7 availability are claimed.

- [x] Disposable Supabase initialization, verified TLS/roles, read/reconnect checks
  and the 34-step hosted workflow/concurrency rehearsal passed. Original envelopes
  were restored with four guarded updates. Do not rerun the one-attempt workflow.
- [ ] Complete the separately scoped production recovery rehearsal into an
  approved empty target, with measured RPO/RTO and provider outage/restart evidence.
- [ ] Approve production database capacity, pausing/availability policy and
  off-site backup/restore coverage. Supabase Free alone is not evidence of these.
- [ ] Verify certificate AND hostname, connection/network restrictions, separate
  migration/runtime roles, secret isolation and total pool budgets.
- [ ] Authenticate authoritative historical data, reconcile and rehearse the
  migration/restore runbook. Missing data is a blocker, never an empty default.
- [ ] Verify staging website readiness and real provider outage/restart behavior.
  Website health is `/api/healthz`; application errors must remain sanitized.
- [ ] Preserve Render signaling-only startup and existing origin/TURN/grant settings.
  Recommended locked build `npm ci` is a future approved configuration change;
  the observed current command remains `npm install`.
- [ ] If architecture B is approved, build root with `npm ci && npm run build`,
  start `npm start -- --hostname 0.0.0.0`, use platform `PORT` and `/api/healthz`.
- [ ] Preserve `NEXT_PUBLIC_SIGNALING_URL=wss://muvlk.onrender.com/v1` and the
  existing exact origins. Browser bundles must never contain database credentials.

## Bot, Nitro and release

- [ ] Approve protected non-ephemeral bot storage and verify encrypted pairing,
  inbox and delivery-ledger restoration with a sole lease owner. No combined bot
  on Render Free. The five-minute internal monitor cannot wake a sleeping service.
- [ ] Reconcile the inspected local bot candidate before any migration: 12,301
  encrypted auth files exceed the 10,000-entry restore guard, and the directory
  inherits broader access than owner/SYSTEM. Do not prune state or bypass the guard.
- [ ] Reconcile uncertain notifications before enabling sends. No test sends or
  fabricated payments. Website PostgreSQL does not replace Baileys auth storage.
- [ ] Inventory Nitro consumers from aggregate logs; approve retirement/isolation
  of public access AND deployment triggers, or fund/approve a supported migration.
  Local dependency patches do not supply equivalent authorization.
- [ ] Record successful deployment/backup IDs and a database-compatible rollback.
- [ ] Review final impact: main can trigger both Vercel projects and Render,
  interrupting active signaling sessions. Approve the exact change explicitly.
- [ ] After approval, normal fast-forward main; inspect actual deployments and
  run approved smoke tests. Never label hosting successful from a Git push alone.

Server-only configuration names and exact commands are maintained in
`SUPABASE_SHARED_STATE.md`, `RENDER_DEPLOYMENT_GUIDE.md` and the migration
runbook. No payment records, environment values or infrastructure are changed here.
