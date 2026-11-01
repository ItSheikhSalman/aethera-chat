# Main release blocker review

Date: 2026-11-01. Source branch: `integration/signaling-bot-monorepo`, reviewed base
`fc6965dbafb61deb333c1867da4b533da8cad148`. Remote main is
`ccd0cb7678ac12d9a44fa7f6c0890a042e6d7e64` and is an ancestor of HEAD.
The user authorizes main and existing automatic deployments only after the
production gates below pass. **Main remains blocked.** The later feature-branch
backup authorization preserves these fixes and tests without updating main or
changing hosting configuration. The checkpoint commit can be resolved with
`git log -1 --format=%H -- docs/RELEASE_BLOCKERS_REVIEW.md`.

## Formatting resolved

Removed only the final empty line from `docs/DEVELOPER_SDK_REFERENCE.md` and
`packages/sdk/docs/TESTING.md`. The SDK-reference output in
`scripts/generate-developer-docs.mjs` now applies `trimEnd()` before adding its
single final newline, so regeneration preserves the fix. Documentation content
and the public generated JSON are unchanged. Both working-tree diff checks and
the release-range check against `origin/main` pass. These fixes are included
in the feature-branch follow-up; the previously published commit is not rewritten.

Pre-edit snapshot: `artifacts/workspace-snapshots/release-blockers-KzgryH`
contains 632 source/local files, hashes and working/index patches. Repeated
hash comparison found no concurrent modification. Unrelated
`.max/project-context.json` and `hpke-reference.tmp.md` remain preserved.

## Billing compatibility

Comparison target: `src/lib/server/store.js` in the exact main commit above
versus the integration source. `serverKeys.js` is unchanged between them.

| Property | Previous main | Integration source | Assessment |
| --- | --- | --- | --- |
| Record format | `muvlk-store-v1`, AES-256-GCM, existing nonce/tag/ciphertext fields | Same | No ciphertext/schema migration required for valid existing records |
| Key/AAD derivation | Existing storage purpose and store-name AAD | Same | Preserve existing effective storage key; do not rotate during release |
| Missing file | Caller fallback | Same | Does not prove that an expected volume is present |
| Existing empty file | Caller fallback | Throws sanitized storage-unavailable error | Deliberately fail closed; do not populate empty billing files to bypass this |
| Temporary write | Fixed `.tmp` name | UUID temporary name, exclusive create, file fsync | Compatible on a writable filesystem supporting these operations |
| Replacement | Rename within the data directory | Same | Temp and target remain on the same filesystem |
| Directory flush | None | Directory open/fsync on non-Windows | Must be supported and tested on the actual host/mount |
| Writer locking | In-process map | Same | Still requires one authoritative application process, not multiple workers/replicas |

`node scripts/test-billing-store-compatibility.mjs` passed with synthetic
records in a new ignored directory. It checks old-write/new-read and
new-write/old-read, a fresh reader process, wrong keys, missing files, empty
and malformed files, and an injected pre-rename file-flush failure. Failed
flush preserved the previous ciphertext and removed its temporary file.
Evidence: `artifacts/billing-store-compatibility-PRbdaa/result.json`.
The test pins the reviewed previous-main commit above instead of following
`origin/main`, so moving main does not silently change its compatibility baseline.
Fetch that commit/history first when running the test from a shallow checkout.

This is **local Windows format/behavior compatibility**, not production
filesystem validation. Linux directory fsync was not exercised here. The new
code can throw after a successful rename if the directory flush fails: the
caller must treat the outcome as uncertain and reconcile by reading the
authoritative state before retrying a payment-related operation. A filesystem
that returns success locally may still be ephemeral across redeployment.

The deployed `MUVLK_DATA_DIR`, mount type, writer count and restoration evidence
are unknown. The code defaults to `<cwd>/data` and requires synchronous local
filesystem operations. If these handlers run on Vercel Functions, a read-only
application directory or ephemeral scratch filesystem does not meet persistent
billing requirements. An environment path or fsync call alone cannot establish
durability. A remote database URL is not a drop-in value for `MUVLK_DATA_DIR`.
No live billing record, mount, key or credential was read or changed.

### Safe migration strategy (requires approved hosting)

1. Identify the actual billing host, persistent volume and effective storage-key
   configuration without revealing its value. Confirm one application writer;
   the store's lock is not distributed and multiple Node workers are not safe.
2. In an approved maintenance window, stop/drain all billing and bot writers.
   Make an access-controlled, consistent backup of the complete billing store,
   relevant bot ledgers/settings and encrypted authentication state. Protect
   existing keys separately; never put them in Git or this report.
3. Restore to a separate protected staging volume. Validate hashes and decrypt
   representative synthetic/restored records using the preserved key. Perform
   validation on the restored copy: legacy plaintext reads can trigger the
   existing automatic format upgrade, so do not use production as a test fixture.
4. Verify actual permissions, exclusive file creation, same-directory rename,
   file and directory fsync, disk-full/read-only failure, restart/redeployment
   retention and uncertain-write reconciliation. Check existing empty/corrupt
   records against a trusted backup; never replace them with fabricated defaults.
5. Exercise duplicate/delayed approvals and outbox recovery using approved test
   accounts, with real sends/payments disabled. Preserve the one-writer rule.
6. Only after these gates and final release authorization, switch the approved
   deployment to the verified store. Verify account, OTP, invoice, subscription,
   API-key and notification state. Do not enable the bot on Render Free.

If storage is ephemeral or has already lost records, freeze affected billing
operations for operator reconciliation. The safe remedy is an approved durable
single-writer host or a separately implemented transactional database adapter
for the billing store; the SDK ciphertext-storage adapters do not automatically
provide website billing persistence. No paid resource is provisioned here.

### Rollback strategy

Record the known-good deployment ID, exact main source commit, configuration
names and a consistent protected state checkpoint before cutover. The tested
old/new store format permits code rollback with the same valid encrypted data
and effective key, but does not validate every billing workflow downgrade.
Stop/drain the new writer and bot, inspect the latest authoritative records and
reconcile uncertain sends/transactions, then run exactly one known-good writer.
Prefer retaining current verified data to blindly restoring older payment state.
If data restoration is necessary, reconcile all payments and notifications since
the backup first. Do not replay notifications or mark an invoice paid merely
because WhatsApp delivery succeeded. Never run old and new writers concurrently.

## Vercel/Nitro inspection

Authenticated project configuration could not be accessed:

- The installed `vercel.cmd` launcher fails with `MODULE_NOT_FOUND` for
  `C:\Users\User\AppData\Roaming\npm\node_modules\vercel\dist\vc.js`.
- No `VERCEL_TOKEN`, Render API token, or Vercel authentication file was found
  in the standard inspected local CLI locations. No token values were printed.
- Browser inventory returned `The browser access host is unavailable`.
- Native Chrome selection then stopped Computer Use with: `could not verify
  whether the current browser URL is allowed`. No further browser input was
  issued and no security restriction was bypassed.

Existing GitHub records identify environments called `Production - muvlk` and
`Production - vercel-signaling`, but do not establish project roots, domains,
runtime, build settings, production branch or whether clients depend on Nitro.
The checked-in public signaling URLs point to `muvlk.onrender.com`; production
environment overrides and attached domains remain unverified.

Source review found:

- The Nitro handler is `services/vercel-signaling/routes/api/signal.js`, not
  the supported Render `/v1` implementation. It accepts a supplied rendezvous
  and peer ID, subscribes/publishes without the supported room/grant authority,
  and forwards a supplied rendezvous without checking joined membership.
  It is not a verified authorization-compatible replacement.
- The retained generated build declares the `node-server` preset. Its Node
  server runtime attaches a WebSocket upgrade handler. The installed Nitro
  `vercel` preset instead exports an HTTP request/response listener; that entry
  has no equivalent server upgrade attachment. This is a runtime incompatibility
  concern, not proof of the actual remote preset or deployment status.
- Fresh `npm --prefix services/vercel-signaling audit --json` exits 1:
  13 affected packages (2 high, 8 moderate, 3 low). High-severity packages are
  `node-forge` and `source-map-js`; the complete advisory output is retained in
  `artifacts/release-blockers-nitro-F3cAki/dependency-audit.log`.

No prototype dependency upgrade, activation, deletion or hosting change was
made. Root-package dependency overrides do not repair this independent tree.
If Nitro is active, its authorization/runtime gaps and dependency findings
must be resolved, or its callers migrated to the existing verified signaling
service through an explicitly approved deployment/configuration change. A
dependency-only update would not establish protocol compatibility.

`render.yaml` remains unchanged: signaling-only Free service, root
`services/signaling-server`, `npm ci`, `npm start`, `/healthz`, `/v1`.
No combined bot or new infrastructure is enabled.

## Current checks

| Command | Result |
| --- | --- |
| `node scripts/test-monorepo.mjs build` | PASS; production build |
| `node scripts/test-monorepo.mjs billing` | PASS; billing and authentication regression with synthetic data |
| `npm --prefix services/signaling-server test` | PASS; 67 tests |
| `node scripts/test-developer-docs.mjs` | PASS; 173 checks including generator consistency |
| `node scripts/test-billing-store-compatibility.mjs` | PASS; cross-version synthetic store checks; production mount unverified |
| `node scripts/test-source-checkpoint.mjs` | PASS; scanner and ignore fixtures |
| `node scripts/audit-source-checkpoint.mjs` | PASS; 631 committed files, zero unresolved recognized findings |
| `git fsck --full --no-reflogs` | PASS; dangling objects are retained, not removed |
| `git diff --check` | PASS |
| `git diff --check origin/main` | PASS for the prospective release including local formatting fixes |
| `git merge-base --is-ancestor origin/main HEAD` | PASS; no merge or force-push needed |
| Nitro dependency audit | FAIL as detailed above |

Fresh manifests: `artifacts/release-blockers-core-t6NZtx/result.json`,
`artifacts/release-blockers-build-9sfzFa/result.json`, and
`artifacts/release-blockers-nitro-F3cAki/result.json`.

## Minimum information required to finish

1. For both Vercel projects, provide authenticated read-only access or the
   project URLs, roots, framework/runtime, build/start commands, production
   branches, automatic-deploy settings and attached domains. Confirm whether
   any live Muvlk client uses the Nitro endpoint. If active, agree an explicit
   remediation/migration decision before main is pushed.
2. Identify the actual billing host, `MUVLK_DATA_DIR`, persistent storage type,
   writer/replica count and latest tested backup/restore. Verification must
   cover Linux directory fsync and retention across redeployments. If durable
   storage does not exist, approve a specific safe storage design first.

Provide configuration and evidence only, never secret values or customer records.
Until these two gates pass, preserve the feature-branch checkpoint and do not push main.
