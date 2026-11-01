# Developer portal implementation report

Phase 5 continues the preserved Phase 1-4 workspace on 2026-11-01, HEAD ccd0cb7.
This report describes local source and local test evidence, not the deployed site.
No deployment, publication, commit, push, infrastructure purchase or production
configuration change was performed. The real GharWork repository was not accessed.

## Workspace preservation

Read AGENTS.md and CONTINUE_HERE.md, the architecture and Phase 1-4 guides/reports,
final architecture/gaps, SDK exports and guides, and storage/isolated security and
deployment documentation. CONTINUE_HERE.md initially held a historical Phase 3
checkpoint; Phase 4's report and the latest user instruction established the scope.
The final continuation checkpoint preserves that history and records Phase 5.

The initial process audit identified Codex hosts/helpers and an open CLI, but no
active project editor/build child modifying source. A source/hash observation
found no changes. A new 570-file SHA-256-verified recoverable snapshot is at:

`artifacts/workspace-snapshots/phase5-20261101-080519-980962c4/`

It contains a files tree, hash manifest, Git status and binary staged/unstaged
patches. Ignored dependencies, generated artifacts and environment secrets are
excluded. All existing uncommitted work was treated as preserved baseline.
The final pre-edit observation also compared 609 source files without a change.
No conflicting editor was detected; existing Codex processes were not terminated.
The user subsequently requested a running local preview, fixed top navigation,
and consistent site colors. These additions are included in this report.

## Page-by-page audit matrix

All discoverable initial page routes and their imported navigation, layouts,
styles and auth/payment/room contracts were inspected. There were no existing
standalone /privacy, /security, /faq, /examples or nested docs pages. Their public
subjects now live within the docs tree; no invented old route is claimed.

| Route | Purpose and initial finding | Phase 5 action | Preservation / limits |
| --- | --- | --- | --- |
| / | Standard create/join homepage; session-only wording lacked archive qualification; developer CTA covered embeds only | Qualified retention and linked /developers; broadened integration choices | Creation/join/password/approval/routing logic preserved |
| /chat | Alias using the homepage; inherits navigation/content | Shared navigation updates | Alias and query behavior preserved |
| /chat/[roomId] | Join/password/admission and full room; fixed ML-KEM-768 settings label did not cover negotiated Maximum PQ | Corrected informational ML-KEM label and crypto information dialog claims | Standard V3 and communication logic unchanged |
| /j/[roomId] | Invite redirect to room | Inspected; no route code change | Redirect preserved |
| /docs | Single long room guide, partial API, no search/TOC/metadata; live tester could mutate the current server | Replaced with reusable public 19-guide portal and non-executing builder | All nine original section bookmarks retain navigation mappings |
| /developer | WhatsApp login and plan chooser; room/SDK credential distinction unclear; low-contrast secondary text | Clarified operator registration; fixed measured contrast; shared nav | OTP and billing components/actions/entitlements preserved |
| /console | Authenticated keys, room provisioning, billing; archive link tied to old docs | Updated archive destination | Account/key/payment/room flows preserved |
| /checkout/[orderId] | Owned payment order, submission/review states, polling | Inspected; shared navigation/styles only | No entitlement, payment or ownership changes |
| /status | Checked only HTTP but API reported signaling operational; exposed process stats and fabricated discovery assurance | Restricted actual health scope, unknown unprobed services, real timestamps, safe failures/cancellation | Not a monitoring/uptime service; no production probes |
| /developers | Did not exist | Added public integration-choice landing page | /developer remains the existing sign-in route |

## Implemented documentation routes

Every route below is public, has a descriptive title/canonical/Open Graph metadata,
central navigation, version label, heading links, search entries and previous/next
navigation. Detailed package guides are reused through an explicit public allowlist.

| Route | Coverage |
| --- | --- |
| /docs | Integration selection, implementation classification |
| /docs/getting-started | Control/data architecture, backend responsibilities, trust and network prerequisites |
| /docs/quickstart | Existing loopback two-profile booking application, first authorized encrypted message, exact compiled browser module |
| /docs/authentication | Console keys versus application secrets versus grants, OTP/billing, operator registry, proof/rotation/revocation |
| /docs/api | Seven actual control operations, permissions, headers, path/body/response schemas, errors, rates, TTLs, request fixtures |
| /docs/rooms | Separate standard room API, actual POST actions, embeds, management and developer-readable archives |
| /docs/sdk | Existing API behavior and generated declarations for public modules and dependent types |
| /docs/messaging | Delivery, presence, typing, read, reactions, edit/delete, ordering and live-only limits |
| /docs/storage | Four modes, vault/auth, history, offline/cache/outbox, retention, cursor handling and reference DB adapters |
| /docs/media | Call/accept/reject/end, controls/replacement, screens, worker, permission and browser requirements |
| /docs/attachments | Recipient approval, MIME/size/integrity, progress/cancel/download cleanup, live-only limits |
| /docs/recovery | Password-wrapped vault, encrypted backup, exact-scope restore, fresh signing key, pins and backend approval |
| /docs/isolated-interface | Independent origin/login/enrollment, one-use launch, lifecycle bridge, CSP/Trusted Types/cookies and deployment |
| /docs/security | Standard V3, direct SDK and isolated trust models, threat diagram, metadata, retention, revocation and audit limitations |
| /docs/examples | Existing vanilla/Node app, checked TypeScript/React/Next recipes and isolated sample instructions |
| /docs/playground | Non-executing bounded schema-aware request builder with no credential fields |
| /docs/deployment | Configuration, single authority, worker, database and origin prerequisites, release gates |
| /docs/troubleshooting | Auth/connectivity/media/history/isolated failures and FAQ |
| /docs/changelog | Local phase/version history and unavailable capabilities |

Additional public artifacts: /docs/openapi.json, /sitemap.xml and /robots.txt.
Search indexes only curated public guide headings and excerpts. It never scans
private files, environment configuration, evidence or credentials.

Original /docs bookmarks: #get-started, #rooms, #authentication, #api, #embedding,
#persistence, #payments, #live-tester and #deployment now route to their explicit
replacement sections after hydration. Additional previously used aliases are
retained. Fragment identifiers are browser-side, so these are client navigation
mappings, not claimed server HTTP redirects.

## Corrected claims and preserved security

- Standard V3 Standard uses ML-KEM-768; Maximum PQ uses ML-KEM-1024, both with
  X25519. Optional ML-DSA-87/SLH-DSA identity certificates do not prove a person
  without a trust anchor. No V3 cryptographic code or wire format was changed.
- Removed unsupported 2060-2075 immunity, complete-security, quantum gate-cost,
  thermodynamic attack proof, broad primitive inventory and constant-time/erasure
  claims from the existing information dialog. Demonstrations are labeled as
  local demonstrations, not active-session guarantees or certification.
- Direct SDK uses static Curve25519/XSalsa20-Poly1305 authenticated boxes. It has
  no post-quantum handshake, forward secrecy or post-compromise security. The
  isolated wrapper adds an origin boundary, not those cryptographic properties.
- Corrected optional call-encryption wording; current required frame protection
  fails closed without browser support. No universal browser support is claimed.
- Standard file validation has a 100 MiB absolute bound; SDK files have a separate
  8 MiB bound. Neither is an unlimited-size/scale or performance guarantee.
- Standard messaging has no mandatory message DB, but room/account/key/billing
  metadata already uses encrypted disk files. Legacy archive key holders can
  decrypt their archives. Optional SDK storage does not imply cross-device keys.
- Status reports only the request it actually measured. Unprobed signaling,
  STUN/TURN, payment/auth and external storage remain unknown. Process/platform,
  heap and subscriber-count telemetry are no longer returned by GET /api/status.

No new plaintext/key/passphrase bridge was added to isolated-interface. Its source
and restrictive policy remain intact. PostgreSQL/MongoDB reference drivers remain
in storage-server; preserved SDK adapter prototypes are explicitly unintegrated.

## UI, accessibility and maintenance

Responsive grouped sidebar, fixed shared top navigation, keyboard search shortcut,
search empty state, breadcrumbs, deep links, active-heading TOC, escaped token
highlighting, language labels/copy controls, keyboard language tabs, previous/next,
light/dark themes, visible focus, skip link, table headers/captions and scroll
regions are implemented without a new runtime dependency. Mobile docs navigation
closes after routing. Existing Muvlk typography, header and theme behavior are reused.
The portal uses the shared blue/indigo product tokens in light and dark mode,
including backgrounds, text, borders, links and active states. Its earlier separate
green palette was removed following user feedback. Header space and anchor offsets
keep content visible; the docs sidebar and table of contents clear the fixed header.

The safe Markdown renderer creates React text nodes; it does not insert raw HTML.
The request builder accepts no credential and executes no fetch. Output is an
explicit backend-only example with environment-variable placeholders. Backend
origin/key/scope validation remains authoritative.

Central navigation: src/lib/docs/navigation.mjs. Public content assembly:
content.mjs and scripts/generate-developer-docs.mjs. API/OpenAPI share the endpoint
model. SDK signatures come from built declarations, with private members omitted.
Generated files are checked by test:docs. New SDK changes require sdk:build,
docs:generate, test:docs and the relevant browser/regression suites. Root production
build still works from the checked-in public output without forcing SDK runtime
installation into standard Muvlk.

Development-only additions: @types/react 18.3.31, @axe-core/playwright 4.14.0 and
@apidevtools/swagger-parser 13.1.0. Runtime dependency versions remain as preserved
at the Phase 4 baseline. These tools are not imported by production pages.

## Examples and coverage limits

The existing vanilla JavaScript/Node booking sample is reused, not rebuilt. It
covers temporary chat plus Local/External/Hybrid through its reference file store.
The quickstart browser module and React/Next/features recipes compile against real
SDK declarations. Published JavaScript/TypeScript snippets pass syntax checks.
All seven generated API snippets also execute with a recording fetch fixture to
check their method and substituted session/participant/device paths. Path inputs
come from backend environment variables; no literal URI-template braces are sent.
The React component is a recipe using the same backend, not a separately deployed
React demo. Database injection examples require real maintained drivers and an
operator database; no live PostgreSQL/MongoDB result is fabricated.

Direct media/attachment behavior is exercised through the existing real Chrome
fixtures; isolated text uses the existing independent-hostname sample. No real
GharWork source, account or credentials are used.

## Test results

All results below are local, observed runs. The evidence index is
`artifacts/phase5-proof.json`. Different suites count assertions, tests or browser
groups differently; their counts are deliberately not combined into one total.

| Command | Result | Evidence |
| --- | --- | --- |
| `npm.cmd run test:docs` | PASS: 173 checks, 19 guides, validated OpenAPI 3.1, compiled examples, seven executable snippets and seven actual HTTP control operations | `artifacts/phase5-docs-tests.json` |
| `npm.cmd run test:docs:browser` | PASS: 22 routes, zero detected selected WCAG violations, search/copy/tabs, mobile, fixed header, unobscured headings, links, truthful status, auth navigation, sitemap/robots/OpenAPI | `artifacts/phase5-browser-2sEslk/result.json` |
| `$env:NEXT_DIST_DIR='artifacts/phase5-production-build'; npm.cmd run build` | PASS: production compilation, type/lint stage, page generation and traces | `artifacts/phase5-build-theme.log` |
| `node scripts/test-developer-browser.mjs` with the same `NEXT_DIST_DIR` | PASS: OTP, checkout/receipt ownership, administrator review, keys, room API, request bounds, foreign-origin rejection, logout and captured-cookie replay; no real messages/payments | `artifacts/developer-browser-9vaGJd/result.json` |
| `npm.cmd run test:sdk` | PASS: 24 unit tests | `artifacts/phase5-sdk-unit.log` |
| `npm.cmd run test:storage-server` | PASS: 18 injected-driver/server tests | `artifacts/phase5-storage-unit.log` |
| `npm.cmd run test:phase4` | PASS: Phase 1 64, V3 315, admission 33, ratchet 32; privacy, hardening, file-security and media fail-closed suites | `artifacts/phase4-core-j1Mzuc/result.json` |
| `npm.cmd run test:phase4:browser` | PASS: Phase 2 16 groups, storage 41, media/files 8, recovery 3, sync hardening 4 | `artifacts/phase4-browser-h7COKC/result.json` |
| `npm.cmd run test:phase4:isolation` | PASS: interface build, 31 server tests and 17 browser groups | `artifacts/phase4-isolation-Ma821v/result.json` |
| `npm.cmd run test:phase4:regression` | PASS: 222 transport assertions including 27 browser assertions, four compiled API groups, standard room UI/chat/file/calls/screens/cleanup | `artifacts/phase4-regression-iHFQKC/result.json` |
| `$env:TEST_ROOM_CALLS='1'; node scripts/test-room-privacy-browser.mjs` | PASS after final theme/navigation changes: admission/security, encrypted chat, exact 85,000-byte file, two-way video, screen replacement/restoration, repeated/audio-only calls, encryption mismatch rejection and failure cleanup | `artifacts/phase5-room-final.log` |
| `npm.cmd audit --json` | PASS: zero reported advisories for the root resolved tree at query time | `artifacts/phase5-audit-final.json` |
| `git diff --check` | PASS at final handoff | Evidence index |

Initial attempts that failed remain in artifacts. The sandbox blocked registry or
local browser/WebRTC process access; unrestricted reruns supplied the successful
evidence. The first accessibility run found real ARIA/link/contrast defects, which
were fixed. Test authoring also needed hydration/navigation waits, scoped locators
and Windows clipboard newline normalization. These failed attempts are not counted
as successful tests. The final browser run checks the actual built site.

### Final accessibility and performance observations

Chrome desktop scans selected axe rules tagged wcag2a, wcag2aa and wcag21aa on
the 19 docs routes plus /developers, /developer and /status: zero detected
violations. Additional dark quickstart and mobile storage scans also passed.
All docs routes fit a 390px viewport. The fixed header stayed at the top on five
public routes at 1440px and 390px widths, and docs anchor headings remained below
it. Search, Escape, copy, language-tab keyboard navigation and focus states were
checked. This is partial automated coverage, not WCAG conformance certification.

Final screenshots of the developer landing, dark quickstart and mobile storage
were visually inspected in `artifacts/phase5-browser-2sEslk/`. No page exceptions
or external network requests were recorded by the portal browser harness.

| Local production route | Navigation duration | DOMContentLoaded | HTML transfer size | Resource entries |
| --- | --- | --- | --- | --- |
| /docs | 263 ms | 210 ms | 29,404 bytes | 37 |
| /docs/sdk | 392 ms | 225 ms | 61,716 bytes | 37 |
| /developers | 314 ms | 153 ms | 8,384 bytes | 20 |

These are single local PerformanceNavigationTiming samples with local fixtures;
transfer size is the navigation response, not total page resources. Build output
reports 103 kB shared first-load JavaScript, 112 kB for docs and 111 kB for
/developers. No Lighthouse/Core Web Vitals field score, load capacity, geographic
latency guarantee or production performance result is asserted.

The user preview is separate from test fixtures: Next development server at
`http://localhost:3000`, local signaling at `ws://localhost:8080/v1`, isolated local
data under `artifacts/phase5-preview-20261101-091916/`. No WhatsApp bot is running.
Integration is disabled in this standard-site preview; the SDK quickstart starts
its own mock authenticated backend. A first preview attempt incorrectly shared
port 8080; only that attempt's process tree was stopped and restarted correctly.

## Capability and release classification

| Capability | Classification | Acceptance boundary |
| --- | --- | --- |
| Public portal and navigation | IMPLEMENTED / TESTED | 19 public guides, landing page, fixed header, mobile nav, search, TOC, copy, tabs, themes and old bookmarks |
| API reference | IMPLEMENTED / TESTED | All seven integration operations, separate legacy room contracts, validated OpenAPI and actual HTTP fixtures |
| SDK reference | IMPLEMENTED / TESTED | Generated declarations, actual lifecycle/interactions/media/attachments/storage/recovery APIs and limitations |
| Quickstart and examples | IMPLEMENTED / TESTED | Existing loopback vanilla/Node app; TypeScript/React/Next recipes compile; React/Next recipes are not separate hosted apps |
| Security and deployment guides | IMPLEMENTED | Source-aligned trust boundaries, prerequisites and explicit limits; documentation is not independent certification |
| Developer accounts, billing and keys | TESTED / PRESERVED | Existing operator/OTP/checkout flows; no new entitlement or payment behavior |
| Integration self-service registration | NOT IMPLEMENTED | Operator-controlled registry remains required |
| Live API playground | NOT IMPLEMENTED | Safe non-executing request builder is IMPLEMENTED / TESTED |
| Service monitoring | PARTIALLY IMPLEMENTED | Real status-endpoint checks and timestamps; unprobed services remain unknown; no historical uptime monitoring |
| Accessibility | TESTED / PARTIAL COVERAGE | Selected automated WCAG A/AA rules, keyboard and mobile checks; no full assistive-technology audit |
| Production rollout and independent review | NOT IMPLEMENTED | No deployment, production validation, external security audit or infrastructure change |

Release readiness: **IMPLEMENTED / TESTED for local portal acceptance; PARTIALLY
IMPLEMENTED for complete production platform readiness**. The external release
gates below remain. The portal describes those gaps without claiming unsupported
features or changing the preserved standard V3 protocol.

## Remaining release gates

The local documentation portal is implemented, but this task does not establish
production validation of the complete communication platform. Required external
gates remain: live PostgreSQL/MongoDB transactions/failover, physical mobile and
Safari/Firefox/public TURN tests, production authentication/enrollment/recovery,
independent origin hosting/cookie behavior, distributed authority and independent
security/operations review. No cloud recovery, arbitrary device migration,
background delivery guarantee, persistent/resumable files, durable rich mutations
or isolated media/files/external/hybrid/recovery is advertised.

Actual infrastructure and deployed-site content were not changed or verified.
Source guides are local implementation documentation. Search is a small in-memory
curated heading index, not hosted full-text search. Automated accessibility is not
a substitute for assistive-technology/user testing. Timing samples are local
measurements, not a Lighthouse score or performance SLA.

## HTTP route inventory

Route handlers and their authentication purpose were inspected; only /api/status
was modified. Bot/account/billing endpoints are not integration grant endpoints.

| Route | Exported methods | Purpose / action |
| --- | --- | --- |
| /api/auth/logout | POST, GET | Cookie logout/replay invalidation; GET rejects mutation. Preserved. |
| /api/auth/session | GET | Current account/configuration metadata. Preserved. |
| /api/auth/wa/request-otp | POST | Guidance to configured WhatsApp bot; does not issue public OTP itself. Preserved. |
| /api/auth/wa/verify-otp | POST | Number-bound OTP verification and HttpOnly session issuance. Preserved. |
| /api/auth/whop/callback | GET | Legacy redirect to /developer. Preserved. |
| /api/auth/whop/login | GET | Legacy redirect to /developer. Preserved. |
| /api/keys/generate | POST | Compatibility export of key-issuance POST. Preserved. |
| /api/rooms | GET, POST | Standard UI create/join/manage POST actions and public lookup. Preserved. |
| /api/status | GET, POST | GET corrected to measured endpoint only, no process telemetry; demo subscription POST retained. |
| /api/v1/billing/checkout | POST | Authenticated plan/order creation. Preserved. |
| /api/v1/billing/order | GET | Authenticated owned-order retrieval. Preserved. |
| /api/v1/billing/plans | GET | Public catalog plus authenticated own history. Preserved. |
| /api/v1/billing/submit | POST | Owned transaction-ID submission and review. Preserved. |
| /api/v1/billing/wa-activate | POST | Disabled direct activation, 410. Preserved. |
| /api/v1/billing/webhook | POST | Removed payment provider, 410. Preserved. |
| /api/v1/integration/[[...path]] | GET, POST, DELETE, PUT, PATCH, OPTIONS | Bounded server-only proxy for all seven documented control operations. Preserved. |
| /api/v1/keys | GET, POST, DELETE | Authenticated issue/list/revoke room keys. Preserved. |
| /api/v1/rooms | OPTIONS, POST, GET, DELETE | Legacy room provision/lookup/close with separate credentials. Preserved. |
| /api/wa/outbox | GET, POST | Authenticated operator bot outbox; never used by portal search/builder. Preserved. |
| /api/wa/webhook | POST | Authenticated bot events and administrator review. Preserved. |
| /api/wh/whop | POST | Removed payment provider, 410. Preserved. |

## Phase 5 file inventory

Compared with the preserved snapshot, 19 existing files were modified
and 39 files were added. No baseline files are missing. Protected SDK
implementation, database/interface packages, V3/transport/signaling and account/
billing server sources match the snapshot. Existing resolved dependency versions
also match; the three new packages are development-only. This inventory excludes
ignored preview data, builds, screenshots, logs and proof artifacts.

### Modified baseline files

- `CONTINUE_HERE.md`
- `docs/INTEGRATION_REMAINING_GAPS.md`
- `package-lock.json`
- `package.json`
- `packages/sdk/README.md`
- `public/sdk.js`
- `scripts/test-developer-browser.mjs`
- `src/app/api/status/route.js`
- `src/app/console/page.js`
- `src/app/developer.css`
- `src/app/developer/page.js`
- `src/app/docs/page.js`
- `src/app/layout.js`
- `src/app/page.js`
- `src/app/product.css`
- `src/app/status/page.js`
- `src/components/AppNav.js`
- `src/components/ChatRoom.js`
- `src/components/QuantumProofModal.js`

### Added files

- `docs/DEVELOPER_API_REFERENCE.md`
- `docs/DEVELOPER_DEPLOYMENT_GUIDE.md`
- `docs/DEVELOPER_PORTAL_REPORT.md`
- `docs/DEVELOPER_QUICKSTART.md`
- `docs/DEVELOPER_SDK_REFERENCE.md`
- `docs/DEVELOPER_SECURITY_GUIDE.md`
- `examples/developer-portal/BookingChat.tsx`
- `examples/developer-portal/README.md`
- `examples/developer-portal/client.ts`
- `examples/developer-portal/features.ts`
- `examples/developer-portal/tsconfig.json`
- `public/docs/openapi.json`
- `scripts/generate-developer-docs.mjs`
- `scripts/test-developer-docs-browser.mjs`
- `scripts/test-developer-docs.mjs`
- `src/app/checkout/layout.js`
- `src/app/console/layout.js`
- `src/app/developer/layout.js`
- `src/app/developers/page.js`
- `src/app/docs/[slug]/page.js`
- `src/app/docs/docs.css`
- `src/app/docs/error.js`
- `src/app/docs/layout.js`
- `src/app/docs/not-found.js`
- `src/app/robots.js`
- `src/app/sitemap.js`
- `src/app/status/layout.js`
- `src/components/docs/CodeBlock.js`
- `src/components/docs/DocPage.js`
- `src/components/docs/DocsShell.js`
- `src/components/docs/ExampleTabs.js`
- `src/components/docs/Markdown.js`
- `src/components/docs/RequestBuilder.js`
- `src/components/docs/TableOfContents.js`
- `src/lib/docs/api-reference.mjs`
- `src/lib/docs/content.mjs`
- `src/lib/docs/generated.json`
- `src/lib/docs/markdown.mjs`
- `src/lib/docs/navigation.mjs`
