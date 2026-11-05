// Scan committed or staged source without printing potential secret values.
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

const staged = process.argv.includes('--staged');
const git = args => execFileSync('git', args, { maxBuffer: 100 * 1024 * 1024 });
const tree = staged ? ':' : 'HEAD:';
const files = git(staged ? ['ls-files', '-z'] : ['ls-tree', '-r', '--name-only', '-z', 'HEAD']).toString().split('\0').filter(Boolean);
const patterns = [
  ['private-key', /-----BEGIN (?:RSA |EC |OPENSSH |ENCRYPTED )?PRIVATE KEY-----/],
  ['github-token', /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{60,})\b/],
  ['aws-key', /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/],
  ['developer-key', /\bmuvlk_sk_[a-f0-9]{64}\b/],
  ['openai-token', /\bsk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{40,}\b/],
  ['slack-token', /\bxox[baprs]-[A-Za-z0-9-]{20,}/],
  ['google-key', /\bAIza[A-Za-z0-9_-]{35}\b/],
  ['jwt', /\beyJ[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{16,}/],
  ['credential-url', /\b(?:postgres(?:ql)?|mongodb(?:\+srv)?|mysql|redis|https?):\/\/[^\s/:@]+:[^\s/@]{8,}@/],
];
const runtimePath = /^data(\/|$)|(^|\/)(node_modules|artifacts|auth_session(?:\.backup-[^/]*)?)(\/|$)|^services\/whatsapp-bot\/state(\/|$)|(^|\/)(admin-password\.txt|settings\.json|notification-delivery\.json|event-inbox\.json|\.bot-instance\.lock|\.restore-verified\.json|\.volume-id\.json|\.storage-probe\.json)$|\.(?:db|sqlite3?)(?:-wal|-shm)?$/;
const findings = [], reviewedPlaceholders = [], hygiene = [], literalCandidates = [];
const ownerPrivatePath = /(?:^|\/)(?:owner-activation-token\.txt|website-bootstrap\.json|state-records\.json|recovery-receipt\.json)$|\.muvlk-owner-backup$/;
for (const file of files) {
  if (ownerPrivatePath.test(file)) findings.push({ file, kind: 'private-runtime-path' });
  if (runtimePath.test(file) || /(?:^|\/)(?:turnserver\.conf|render-turn\.env|vercel-turn\.env)$/.test(file) || /^infra\/coturn\/certs\//.test(file) || /(?:\.muvlk-state-backup|(?:^|\/)backup-[^/]+\.receipt\.json|(?:^|\/)\.(?:backup-job\.lock|restore-in-progress))$/.test(file)) findings.push({ file, kind: 'private-runtime-path' });
  if (/^(?:\.max\/|\.windsurf\/)|^services\/vercel-signaling\/(?:\.nitro|\.output)\//.test(file)) hygiene.push(file);
  const bytes = git(['show', tree + file]);
  if (bytes.includes(0)) continue;
  const content = bytes.toString();
  if (/(^|\/)\.env(?:\.|$)/.test(file) && !file.endsWith('.env.example')) {
    // This historical file contains public endpoint configuration only.
    const publicLines = new Set(['NEXT_PUBLIC_SIGNALING_URL=wss://muvlk.onrender.com/v1', 'NEXT_PUBLIC_MUVLK_SIGNALING_ORIGIN=wss://muvlk.onrender.com']);
    const publicOnly = file === '.env.production' && content.split(/\r?\n/).every(line => !line.trim() || line.trim().startsWith('#') || publicLines.has(line));
    if (!publicOnly) findings.push({ file, kind: 'committed-environment-file' });
    else hygiene.push(file);
  }
  content.split('\n').forEach((line, index) => {
    for (const [kind, pattern] of patterns) {
      if (!pattern.test(line)) continue;
      const example = 'postgresql://' + 'USER:PASSWORD@127.0.0.1:5432/APP_DATABASE';
      const rejectedOrigin = 'https://' + 'user:password@gharwork.example';
      const placeholder = kind === 'credential-url' && (
        (file === 'packages/storage-server/.env.example' && line.trim() === 'STORAGE_DATABASE_URL=' + example) ||
        (file === 'services/signaling-server/integration.test.mjs' && line.includes("'" + rejectedOrigin + "'") && !pattern.test(line.replace(rejectedOrigin, 'REDACTED_TEST_ORIGIN')))
      );
      (placeholder ? reviewedPlaceholders : findings).push({ file, line: index + 1, kind });
    }
    const assignment = /(?:\b[\w]*(?:secret|password|token|api[_-]?key|private[_-]?key)[\w]*["']?\s*[:=]\s*)(["'])([^"'\r\n]{16,})\1/ig;
    for (const match of line.matchAll(assignment)) if (/^[\w+/=.!:@#$%^&*-]+$/.test(match[2])) literalCandidates.push({ file, line: index + 1, length: match[2].length });
  });
}
const probes = ['data/store.json', '.env.local', '.env.supabase-test.local', '.env.supabase-test.local.pending-synthetic', 'backups/checkpoint.zip', 'test-results/result.json', 'playwright-report/index.html', 'local.sqlite-wal', 'local.db', 'artifacts/checkpoint.json', 'services/vercel-signaling/.nitro/test.d.ts', 'services/vercel-signaling/.output/server/test.mjs', ...['auth_session/creds.json', 'auth_session.backup-1/creds.json', 'admin-password.txt', 'settings.json', 'notification-delivery.json', 'event-inbox.json', '.restore-verified.json', '.volume-id.json', '.storage-probe.json', '.bot-instance.lock', '.env.local', 'state/backup.json'].map(p => 'services/whatsapp-bot/' + p)];
probes.push('offline.muvlk-state-backup', 'backup-1700000000000-synthetic.receipt.json', '.backup-job.lock', '.restore-in-progress');
probes.push('infra/coturn/turnserver.conf', 'infra/coturn/certs/tls.key', 'render-turn.env', 'vercel-turn.env');
probes.push('private/owner-activation-token.txt', 'private/website-bootstrap.json', 'private/state-records.json', 'private/recovery-receipt.json', 'offline.muvlk-owner-backup');
// check-ignore requires stdin; run separately to keep probes independent of disk state.
const ignoredProbes = new Set(execFileSync('git', ['check-ignore', '--no-index', '-z', '--stdin'], { input: probes.join('\0') + '\0', encoding: 'utf8' }).split('\0'));
for (const file of probes) if (!ignoredProbes.has(file)) findings.push({ file, kind: 'missing-ignore-rule' });
const result = { at: new Date().toISOString(), tree: staged ? 'index' : git(['rev-parse', 'HEAD']).toString().trim(), files: files.length, findings, reviewedPlaceholders, literalCandidates, hygiene, ignoreProbes: probes.length };
fs.mkdirSync('artifacts', { recursive: true });
fs.writeFileSync('artifacts/source-checkpoint-audit.json', JSON.stringify(result, null, 2));
console.log(JSON.stringify({ ...result, hygiene: hygiene.length }, null, 2));
console.log('Literal candidates require human review. Pattern scanning is not a complete secret-history audit or security certification.');
if (findings.length) process.exitCode = 1;
