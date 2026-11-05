import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

const git = args => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 });
const files = git(['diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z']).split('\0').filter(Boolean);
if (!files.length) throw new Error('Stage the release files before auditing.');
const forbidden = /^data(\/|$)|(^|\/)(artifacts|node_modules|auth_session(?:\.backup-[^/]*)?|\.max|\.next[^/]*)(\/|$)|(^|\/)(settings\.json(?:\.tmp)?|admin-password\.txt|notification-delivery\.json(?:\.tmp)?|\.env(?:\.[^/]+)?|[^/]+\.pem)$/;
const patterns = [
  ['private-key', /-----BEGIN (?:RSA |EC |OPENSSH |ENCRYPTED )?PRIVATE KEY-----/],
  ['github-token', /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{60,})\b/],
  ['aws-access-key', /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/],
  ['developer-key', /\bmuvlk_sk_[a-f0-9]{64}\b/],
  ['openai-token', /\bsk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{40,}\b/],
];
const findings = [];
for (const file of files) {
  if (/(?:^|\/)(?:owner-activation-token\.txt|website-bootstrap\.json|state-records\.json|recovery-receipt\.json)$|\.muvlk-owner-backup$/.test(file)) findings.push({ file, kind: 'private-runtime-path' });
  if (forbidden.test(file) && !file.endsWith('/.env.example') && file !== '.env.example') findings.push({ file, kind: 'private-runtime-path' });
  if (!/\.(?:[cm]?js|jsx|tsx?|json|md|ya?ml|html|css|txt|svg)$|(?:^|\/)(Dockerfile|\.env\.example|\.gitignore|\.dockerignore)$/.test(file)) continue;
  const content = git(['show', ':' + file]);
  for (const [kind, pattern] of patterns) {
    content.split('\n').forEach((line, index) => {
      if (pattern.test(line)) findings.push({ file, line: index + 1, kind });
    });
  }
}
fs.mkdirSync('artifacts', { recursive: true });
fs.writeFileSync('artifacts/publish-audit.json', JSON.stringify({ createdAt: new Date().toISOString(), scanned: files.length, findings }, null, 2));
if (findings.length) {
  console.error(JSON.stringify(findings, null, 2));
  process.exitCode = 1;
} else console.log('PASS: ' + files.length + ' staged files checked; no private runtime paths or recognized credential patterns. This static scan is not a complete secret audit.');
