# Phase 4 trust-isolation increment: implementation and evidence

**Continuation update:** workspace ownership was clarified on 2026-11-01. The
broader Phase 4 implementation has resumed from a verified local snapshot, and
this package was rebuilt/tested against the current SDK. See the
[Phase 4 continuation report](../../../docs/INTEGRATION_PHASE4_REPORT.md).
The original increment and pause record below are historical. Its origin/bridge
restrictions remain in force; no richer SDK feature was exposed to the parent.

Date: 2026-11-01. This report covers the additional client-side trust-isolation
requirement only. It does **not** mark the full Phase 4 platform complete.
No deployment, publication, push, infrastructure purchase or production change.

## Implemented

- A private, separate `@muvlk/isolated-interface` package alongside the direct SDK.
  No standard application, V3, transport, SDK source or root package file was
  modified by this increment.
- A controlled-origin frame with SDK device identity, explicit in-frame consent,
  passphrase input, encrypted local vault/history, text composition and rendering.
  Ephemeral and local modes are implemented; unsupported modes reject explicitly.
- A parent helper pinned to a configured isolated origin. Different hostnames
  are required because different ports alone do not isolate authentication cookies.
- Single-use server-issued launches, bound to app/account/participant/device/
  conversation/session/parent origin, with 30-second maximum redemption time.
- Mandatory independent Muvlk-origin authentication on every frame API request.
  A parent launch alone cannot authenticate or enroll an attacker-chosen device.
  Subject binding, fresh Ed25519 device proof and existing Phase 1 proof are used.
- Exact origin/source/schema/challenge/session/sequence validation and narrow
  `ping`, `status`, `disconnect`, `close` commands. No plaintext, private keys,
  vault secrets, frame access tokens, history, send-message or crypto RPC exports.
- Strict CSP, per-launch frame-ancestors, HTTP and attribute sandbox, Trusted Types
  enforcement where supported, safe text rendering, denied media/clipboard
  permissions, no CORS grants, static file allowlist and sanitized errors.
- Finite launch/view/request/concurrency limits, callback deadlines including
  uncooperative callbacks, serialized frame requests, authentication/expiry/
  revocation checks, frame removal/navigation/heartbeat cleanup and lock-on-close.
- Standalone GharWork-style two-origin mock example; React/Next integration code;
  typed parent/server contracts; environment template; security, API, deployment
  and troubleshooting documentation. Both example logins are loopback-only mocks.

The SDK artifact is explicitly selected from the existing completed Phase 3
build, not rebuilt from the concurrently edited Phase 4 sources. Its SHA-256 is
`002b6efe2825ef23c3dfe82d2890b39436edff8c176858847653217dfee99f14`.
The original `packages/sdk/dist/browser.js` remained 669,477 bytes with its
pre-increment modification time. The isolated build copies that artifact and
records digests in its own `dist/manifest.json`. Future SDK replacement requires
rebuilding and rerunning these integration tests.

## Actual tests

Commands below run from the workspace root unless specified.

| Command | Observed result |
| --- | --- |
| `npm.cmd --prefix packages/isolated-interface run build` | Strict browser declarations and server declaration checks; parent/frame bundles and SDK artifact manifest passed. |
| `node --test packages/isolated-interface/tests/server.test.mjs` | 31 tests passed; zero failures, skips or cancellations. Real loopback HTTP and Node Ed25519 signatures; policy callbacks are controlled test implementations. |
| `npm.cmd --prefix packages/isolated-interface run test:browser` | Final 17 grouped checks passed in actual desktop Chrome. Real two-hostname frames, SDK WebRTC, IndexedDB, secure HttpOnly cookies and network interruption. |
| `node --test services/signaling-server/integration.test.mjs` | 64 passed, zero failed. Existing Phase 1 auth/control/signaling regression. |
| `node src/lib/crypto/production/test_security_v3.mjs` | 315 passed, zero failed, including existing media/file cryptographic regression checks. |
| `git diff --check` | Passed. Existing line-ending notices are not test failures. |
| Standard crypto/UI/PeerManager diff inspection | No changes from this increment; crypto diff against HEAD is empty. |

Final browser evidence:

- `artifacts/isolation-browser-KVdFYN/result.json`: all 17 checks, browser version,
  platform, bundle digests and zero page errors.
- `artifacts/isolation-browser-KVdFYN/isolated-chat.png`: in-frame rendered chat.
- `artifacts/isolation-browser-KVdFYN/isolated-mobile-viewport.png`: responsive
  viewport inspection in desktop Chrome, **not** a physical mobile-device test.

The browser was Chrome **156.0.8078.76**, headless, on Windows, using different
loopback hostnames (`localhost` and `127.0.0.1`). This is genuine cross-origin and
cross-site browser enforcement. It is not a deployed HTTPS/TURN test. There was
no Firefox, Safari, Android or iOS device/browser run in this increment.

The tests proved these concrete behaviors:

1. Parent scripts receive `SecurityError` or `null` trying to read the controlled
   frame's DOM, IndexedDB, storage, crypto/global objects or evaluation context.
   Opening the same database name on the parent creates a separate empty store.
2. Only the frame's database contains its nonextractable signing CryptoKey and
   encrypted history. Stored history contains no test-message plaintext. Explicit
   unlock after remount restores and decrypts the authorized local messages.
3. Two actual SDK peers exchange encrypted text and render it inside their frames.
   Parent DOM and bridge events contain neither chat text nor vault passphrases.
4. Trusted Types blocks HTML sinks and unauthorized policy creation. Text that
   resembles an HTML attack renders as text.
5. Wrong-origin/wrong-source messages do not operate the bridge. Unsupported
   commands, wrong session/challenge, duplicate sequences, oversized payloads
   and floods terminate the affected view without exposing content.
6. An unauthorized parent is blocked by CSP using a **fresh, valid launch**;
   top-level frame navigation cannot initialize the communication view.
7. A stolen parent launch plus forged HTTP Origin headers fails without the
   independent Muvlk login. Loss of that cookie after binding also closes the view.
8. Frame removal/navigation, browser network loss and participant revocation
   clean up the affected view. Restoring networking cannot resurrect its old bind.
9. The standalone example's actual parent UI mounts the helper and connects;
   a 390-by-844 desktop Chrome viewport has no horizontal overflow inside the frame.

Browser automation has privileged access for inspection; it intentionally reads
frame database metadata to verify the boundary. This does not give parent-page
JavaScript equivalent authority.

An initial browser invocation failed because the sandbox denied evidence-directory
creation; the local browser run was rerun through the required escalation flow.
Early test-authoring failures included a syntax error and cookie enumeration via
an HTTP URL excluding Secure cookies. Those were corrected and are not counted
as passes. A framing assertion was strengthened to distinguish actual CSP denial
from rejection of a consumed launch. Final evidence above includes that correction.

The full Next production build, full standard UI/file/call screen suite, complete
transport suite and all Phase 3 mode suites were **not rerun** in this isolated
increment. Prior phase reports remain historical evidence, not new results here.

## Security review findings and fixes

| Finding | Resolution |
| --- | --- |
| Parent-visible launch could otherwise enroll an attacker-selected key. | Independent controlled-origin authentication is mandatory and account/subject bound; device proof alone is insufficient. |
| Different ports share cookies on the same hostname. | Distinct hostname validation; production policy requires host-only `__Host-`, Secure, HttpOnly, SameSite=None cookies. |
| Callback timeouts did not inherently stop uncooperative promises. | Explicit deadline races and late-result rejection. |
| Concurrent issuance/requests and close races could exceed bounds or return late results. | Pending/in-flight caps, per-binding serialization, post-await capacity and live-entry checks. |
| Callback exceptions could reflect sensitive custom codes. | Only internal branded errors are exposed; callback details are sanitized. Regression passed. |
| Delayed frame configuration could restore listeners after teardown. | Abort binding and post-await closed checks. |
| Missing static assets could fail after headers were sent. | Assets are loaded before response headers; health checks require readable assets. |

This is an internal implementation review, not an external independent audit.
The boundary still trusts Muvlk-origin code, its authentication, deployment and
enrollment authority. The integrating backend remains a membership/key-registry
trust authority under the existing SDK model. No verifiable key transparency,
new ratchet, forward secrecy, post-compromise security or post-quantum guarantee
was added by this wrapper.

## Files and dependencies

All increment files are under `packages/isolated-interface/`:

```text
.env.example                 .gitignore
package.json                 tsconfig.json
tsconfig.server.json         README.md
src/protocol.ts              src/parent.ts
src/frame.ts                 server/index.mjs
server/index.d.ts            public/frame.html
public/frame.css             scripts/build.mjs
examples/server.mjs          examples/run.mjs
examples/parent.html         examples/parent.js
tests/server.test.mjs        tests/browser.mjs
docs/API.md                  docs/SECURITY.md
docs/DEPLOYMENT.md            docs/REPORT.md
```

Generated `dist/` and test evidence are local ignored artifacts. No runtime or
build dependencies were installed. The new package declares an exact private
SDK peer dependency `@muvlk/sdk:0.2.0`; the workspace's existing libsodium 0.8.4,
TypeScript 7.0.2, esbuild 0.28.2, Playwright, Node typings and Node builtins are
reused. Root dependency/configuration files were not changed by this increment.

Unminified browser artifact sizes: parent **5,697 bytes**, frame **13,564 bytes**,
isolated SDK **669,477 bytes**. These are measured bundle sizes, not latency,
memory, throughput or scalability certification. Full mesh, TURN capacity and
bounded in-process authority remain operational limits.

## Remaining work and release classification

| Classification | Result |
| --- | --- |
| Feature complete | This bounded initial text/ephemeral/local isolated-interface path is implemented. Full Phase 4 is not complete. |
| Locally tested | Yes, for the commands, artifact and Chrome environment above. |
| Release candidate | Not declared; production policy integration and broader acceptance gates remain. |
| Production validated | No. No deployment was performed. |
| Independently audited | No. |

Required before production use:

- Integrate independently controlled authentication and durable approved-device
  enrollment. Replace both mock logins. Verify account mapping, first enrollment,
  replacement-key approval, revocation and the authenticated backend launch route.
- Own a dedicated controlled HTTPS hostname and release pipeline; verify actual
  TLS/proxy/header configuration, host-only cookies, CSP and absence of third-party
  scripts/service-worker response replacement. No origin was provisioned here.
- Exercise Firefox, Safari, Android and iOS, real third-party-cookie/privacy modes,
  storage partition/eviction and suspension. Missing auth/storage must stay blocked.
- Validate real NAT/STUN/TURN, ICE credential rotation, operational limits,
  monitoring, restart/rollback and deployment-specific dependencies. Evaluate any
  shared transient authority before using multiple replicas.
- Obtain qualified security review for the actual deployment and sensitive
  authentication/enrollment flows. An allowed parent can still phish, overlay,
  hide or imitate a frame; use additional trusted top-level verification where
  the product requires protection from those manipulations.
- Separately design/test isolated media, attachments, external/hybrid history,
  backups and richer interactions before exposing them. Their permissions and
  bridge commands are absent from this initial interface.

Broader Phase 4 source work remains paused under the supplied AGENTS instruction
to stop on unexpected concurrent edits. The previously observed unexplained SDK
test files were preserved, and the clarification about another editing session
has not been answered. This increment stayed in its new package and consumed the
existing SDK build. The earlier SDK messaging/media/attachment/recovery/database
changes are not silently declared finished or covered by these results.

GharWork readiness is a working standalone reference and exact frontend/backend
contracts. No actual GharWork repository, production credentials, deployment or
user authentication implementation was accessed.
