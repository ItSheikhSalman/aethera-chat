# Local release checks without GitHub Actions

The owner has opted out of GitHub Actions. Use the existing tests on the local
machine and retain their exit codes and artifacts for the exact reviewed source.
No hosted runner, paid plan, spending increase or cloud credential is required.
This replaces the Actions release gate; it does not remove tests, production
approval boundaries, provider verification or the fast-forward requirement.

## Dependencies

Use Node.js 24 and the existing local Chrome installation for browser checks.
On a fresh checkout, use `npm.cmd ci` at the repository root, then
`npm.cmd --prefix packages/sdk ci`,
`npm.cmd --prefix services/signaling-server ci`, and
`npm.cmd --prefix services/whatsapp-bot ci`. These use the committed lockfiles.
Do not reinstall dependencies merely to repeat unchanged evidence. Downloads
need network access but do not consume GitHub Actions minutes.

## Website and owner release

Run in a normal local session from the repository root. Do not load production
credentials or enable real WhatsApp state. The existing browser test creates its
own isolated synthetic owner enrollment; it does not enroll the production owner.

```powershell
Set-Location -LiteralPath 'D:\MuvlkSecrets\muvlk-call-ui'
$env:MUVLK_OWNER_WEB_ENABLED = '0'
$env:MUVLK_OWNER_CONTROL_ENABLED = '0'
$env:MUVLK_BOT_OWNER_CONTROL_ENABLED = '0'
$env:MUVLK_BOT_ENABLED = '0'
$env:MUVLK_BOT_WEB_PAIRING_APPROVED = '0'
$env:NEXT_DIST_DIR = 'artifacts/local-release-build'

function Invoke-LocalCheck {
    param([string]$Executable, [string[]]$Arguments)
    & $Executable @Arguments
    if ($LASTEXITCODE -ne 0) { throw ('Local check failed: ' + $Executable + ' ' + ($Arguments -join ' ')) }
}

foreach ($check in @('sdk:build', 'test:sdk', 'test:owner', 'test:bot', 'test:developer:bot')) {
    Invoke-LocalCheck 'npm.cmd' @('run', $check)
}
Invoke-LocalCheck 'npm.cmd' @('--prefix', 'services/signaling-server', 'test')
foreach ($script in @('test-wa-auth-flow.mjs', 'test-wa-purchase-flow.mjs', 'test-source-checkpoint.mjs')) {
    Invoke-LocalCheck 'node' @('scripts/' + $script)
}
foreach ($check in @('test:docs', 'build', 'test:owner:production', 'test:owner:browser')) {
    Invoke-LocalCheck 'npm.cmd' @('run', $check)
}
Invoke-LocalCheck 'node' @('scripts/audit-source-checkpoint.mjs')
Invoke-LocalCheck 'git' @('diff', '--check')
```

Every failure stops this sequence. Fix or record the precise environmental
blocker; never skip a failing check and call the release verified. A blocked
Windows ACL/PowerShell-policy test needs the normal authorized owner session,
not a security-policy bypass. Do not run synthetic tests against production SQL.

Before committing, stage only the intended source and run
`node scripts/audit-source-checkpoint.mjs --staged` to scan the proposed commit.
The default scanner checks `HEAD`, not uncommitted edits. Reuse unchanged test
evidence when a revision only archives workflows or updates internal instructions.

## Other affected components

Keep the existing broader checks when their source changes:

- Encryption and admission: `npm.cmd run test:security`, `npm.cmd run test:admission`.
- SDK media/files/recovery: `npm.cmd run test:phase4:browser` in the documented
  normal Windows browser environment. Do not label sandbox mDNS restrictions a
  source regression or change DIRECT/STUN/TURN policy to make tests pass.
- PostgreSQL: `node scripts/test-bot-postgres-local.mjs` with
  `MUVLK_TEST_PG_BIN` pointing to an existing local PostgreSQL installation. This
  helper creates a disposable loopback database, not the production schema.
  Website PostgreSQL checks remain in `scripts/test-postgres-local.mjs`.
- Windows private-file safety: the existing `scripts/test-supabase-setup.ps1`.
- Legacy signaling, storage and release checks remain listed in the preserved
  `.github/workflows-disabled/` files; execute affected commands locally.

## Publishing and stopping old runs

Verify current remote main, exact source, credentials scan, provider environment
scopes, deployment triggers and rollback before an authorized release. Local
results are local evidence, never a claim that GitHub CI passed. Removing Actions
does not enable the owner worker, pair WhatsApp, prove database TLS, or complete
independent recovery. Existing GitHub/Vercel and GitHub/Render deployment
integrations are separate from Actions and must be reviewed before pushing main.

For an immediate stop on all branches, select GitHub repository Settings > Actions
> General > Actions permissions > Disable actions > Save. This does not change
repository visibility or increase spending. No provider setting has been changed
by the source archive. Old red runs remain historical records; do not delete them
or rerun them to make the list appear green.

If a branch rule requires an archived Actions check, it can block merging. Do not
silently bypass that rule; review its exact replacement separately. The default
branch's scheduled Render ping remains until Actions is disabled repository-wide
or the archive change reaches that branch. Render Free can still sleep; no new
external scheduler, paid service or permanent-uptime guarantee is introduced.
