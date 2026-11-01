import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';

const backup = path.resolve('artifacts/aethera-whatsapp-bot');
const git = (cwd, args) => execFileSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 10 * 1024 * 1024 });
const sourceCommit = git(backup, ['rev-parse', 'HEAD']).trim();
const sourceFiles = git(backup, ['ls-files', '-z']).split('\0').filter(Boolean);
const changes = [], missing = [];
for (const name of sourceFiles) {
  const file = path.join('services/whatsapp-bot', name);
  if (!fs.existsSync(file)) { missing.push(name); continue; }
  const previous = execFileSync('git', ['show', 'HEAD:' + name], { cwd: backup });
  const current = fs.readFileSync(file);
  if (current.toString().replaceAll('\r\n', '\n') !== previous.toString().replaceAll('\r\n', '\n')) changes.push(name);
}
const files = git('.', ['ls-files', '-co', '--exclude-standard', '-z']).split('\0').filter(Boolean);
const findings = [], hashes = {};
const forbidden = /(^|\/)(auth_session(?:\.backup-[^/]*)?|node_modules|data|artifacts)(\/|$)|(^|\/)(admin-password\.txt|settings\.json|notification-delivery\.json|event-inbox\.json|\.bot-instance\.lock)$/;
const patterns = [ /-----BEGIN (?:RSA |EC |OPENSSH |ENCRYPTED )?PRIVATE KEY-----/, /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{60,})\b/, /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/, /\bmuvlk_sk_[a-f0-9]{64}\b/ ];
for (const file of files) {
  if (!/^(?:services\/(?:signaling-server|whatsapp-bot)\/|scripts\/(?:audit-monorepo|test-monorepo|verify-bot)|docs\/(?:MUVLK_MONOREPO|WHATSAPP_BOT|RENDER_))/.test(file)) continue;
  if (forbidden.test(file)) findings.push({ file, kind: 'private-runtime-path' });
  const bytes = fs.readFileSync(file); hashes[file] = createHash('sha256').update(bytes).digest('hex');
  bytes.toString().split('\n').forEach((line, index) => { if (patterns.some(pattern => pattern.test(line))) findings.push({ file, line: index + 1, kind: 'credential-pattern' }); });
}
const result = { at: new Date().toISOString(), originalBotCommit: sourceCommit, originalBotFiles: sourceFiles, missing, reviewedModifications: changes, scanned: Object.keys(hashes).length, findings, hashes };
fs.writeFileSync('artifacts/monorepo-source-audit.json', JSON.stringify(result, null, 2));
console.log(JSON.stringify({ originalBotCommit: sourceCommit, originalFiles: sourceFiles.length, missing, reviewedModifications: changes, scanned: result.scanned, findings }));
if (missing.length || findings.length) process.exitCode = 1;
