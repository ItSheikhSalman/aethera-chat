# Canonical MUVLK workspace

Use `D:\MuvlkSecrets\muvlk-call-ui` as the development root on this workstation.
All current application modules are in this monorepo; run commands from its root.
The source paths below also work when Git clones the repository into a different
directory on CI or a hosting provider.

| Location | Purpose |
| --- | --- |
| `src/app`, `src/components`, `public` | Website, Developer Portal, documentation UI, chat and premium calling UI |
| `src/lib/crypto`, `src/lib/transport`, `src/lib/peer.js` | Existing encryption, transports and WebRTC |
| `services/signaling-server` | Existing signaling service and optional combined entry point |
| `services/whatsapp-bot` | Bot source and its own protected runtime configuration |
| `services/vercel-signaling` | Retained Nitro prototype; consolidation does not activate it |
| `packages/sdk`, `examples` | SDK, tests and integration examples |
| `packages/storage-server` | Optional external encrypted-history service and migrations |
| `packages/isolated-interface` | Existing isolated browser integration |
| `docs`, `FINAL_DELIVERY` | Current guides and historical delivery records |
| `scripts`, `infra`, `.github/workflows` | Tests, operations, migrations, deployment templates and CI |
| `infra/certificates/supabase-root-2021.crt` | Recovered public CA certificate, SHA-256 `700723581420dd1ac98fd7e9ac529f0ef210eadcaf87fc868a3ad7d114c2f3b7` |
| `artifacts/project-consolidation/FINAL_REPORT.md` | Local inventory, comparisons, verification and retirement blockers |
| `backups/project-consolidation/20261103` | Local protected archives; ignored by Git |

## Local development

```powershell
Set-Location -LiteralPath 'D:\MuvlkSecrets\muvlk-call-ui'
npm.cmd run dev
```

The existing launcher derives its root from its own location and starts Next.js
and signaling separately. Build the SDK with `npm.cmd run sdk:build`. Follow
each package's existing installation instructions if its dependencies are absent.
Consolidation does not require combining independently hosted services.

`.env.example` is a template, not an existing account configuration. Keep private
settings and state out of Git. Do not copy an old database or bot session into
active runtime directories without establishing its authority and single-writer
ownership. The archived settings remain inactive. The recovered CA is public;
its presence does not establish which database endpoint or credentials to use.
Existing provider variables, external services and certificate configuration are
unchanged. Retain TLS validation.

## Recovered copies and history

The protected backup has a directory for `canonical`, `previous-main`, `older-v3`,
`alternate-next16` and `standalone-bot`. Each contains `history.bundle`, raw Git
metadata, recorded refs, and working/index patches. The three older website copies
also have `readable-files.zip` with accessible source, local files and historical
evidence. The bot's working files are inside `previous-main/readable-files.zip` under
`artifacts/aethera-whatsapp-bot/`. The archive plans and receipts identify exclusions,
unreadable paths and hashes; consult the final report before restoring anything.
The initial `previous-main/files.zip` is an incomplete attempt retained as evidence;
use the verified readable-files archive and its explicit exceptions instead.

These archives are recovery records, not additional active checkouts. Open a ZIP
or inspect bundle heads locally to locate an older file or branch. Extract private
records only into an equivalently protected recovery directory. Do not commit or
publish the archives, load archived environment settings, or execute historical
scripts as part of normal development. Raw Git metadata is retained separately
because a bundle alone does not preserve reflogs, the index or unreachable objects.

The older V3 recovery implementation is already present in the current source.
The alternate Next 16 / Redis application has separate ancestry and incompatible
signaling and storage; it is retained for explicit review, not merged into V3.
Historical reports retain the paths at which their tests originally ran, including
`D:\Chatting Website`. Those references are evidence, not current launcher paths.
Completed staging initialization instructions must not be replayed for relocation.

No old directory is approved for deletion merely because its archive exists.
Protected files, service ownership, worktrees, test results and user approval of an
exact deletion list must all be resolved first. See the local final report for
the actual completion state; this guide does not claim filesystem cleanup occurred.
