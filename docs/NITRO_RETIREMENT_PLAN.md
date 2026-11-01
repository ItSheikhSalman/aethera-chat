# Legacy Nitro disposition

Date: 2026-11-01. Status: **source/consumer audit complete; operational isolation
prepared, not executed**. No source was deleted and no live setting was changed.

## Verified dependency boundary

The official website's inspected public chat bundle embeds Render
`wss://muvlk.onrender.com/v1`. Its CSP permits Render, not the Nitro hostname.
Current source has no Nitro rewrite or proxy. The verified legacy Vercel project
remains `vercel-signaling`, root `services/vercel-signaling`, branch `main`,
Node 24, domain `muvlk-signaling.vercel.app`.

The prior read-only probe returned HTTP 200 at Nitro `/health`, but a WebSocket
upgrade at `/api/signal` returned 426. Health alone does not establish socket
compatibility. Current Vercel documentation supports WebSockets with Fluid
compute; this retained adapter's deployed behavior has not been validated.

The final candidate updates the locked Nitro runtime to 2.13.5, node-forge to
1.4.2 and source-map-js to 1.2.2. The audit falls from 13 affected packages (two
high) to ten (eight moderate, two low, zero high/critical). Normal `npm ci`, build
and real loopback HTTP/WebSocket lifecycle tests pass. Remaining advisories are
tracked in `MUVLK_SECURITY_GAP_REPORT.md`. This is source remediation; the live
deployment was not changed. The JSON handler trusts caller-supplied rendezvous IDs without the
supported Render room/grant authority. A dependency-only fix would not establish
equivalent authorization or cross-instance behavior.

Unknown cached/external consumers cannot be excluded from repository source or
safe public probes. No automatic redirect, route removal, Git disconnection,
deployment protection change or domain retirement has been applied.

## Safe operator sequence

1. Review aggregate request/upgrade logs over the supported client-retention
   window and inventory owned integrations. Avoid exporting customer identities,
   messages or credentials. Record source commit, deployment ID and effective
   configuration for rollback.
2. If consumers exist, migrate them to Render's actual `/v1` protocol and
   authentication, then validate expiry/revocation, origin/room authority,
   cross-application isolation, reconnect and load. A URL replacement is not
   protocol migration. Keep the old service available until that migration is
   verified; do not describe the current prototype as secure production signaling.
3. When evidence establishes that no required consumers remain, obtain approval
   to isolate automatic deployments **and** public access, then retire the alias
   safely. Merely stopping new builds leaves the vulnerable deployment public.
4. Preserve its source/history and rollback reference. Do not fold this change
   into the signaling-only Render service or enable the combined bot on Free.

If Nitro must remain a supported production service, address the remaining
dependency advisories, implement supported admission/grant/revocation semantics, verify
the effective Vercel upgrade adapter and shared instance state, then run the same
authorization/transport acceptance tests. These are not certified or completed
by this retirement plan. No active-service rewrite was justified by the available
consumer evidence.

The current target keeps the Vercel website, Render signaling and approved
Supabase shared state. No website move or provider change is automatic.
Retiring the older Vercel project is an operational action requiring approval;
publishing this plan does not perform it.
