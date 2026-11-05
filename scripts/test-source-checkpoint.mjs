import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';

const root = process.cwd();
fs.mkdirSync(path.join(root, 'artifacts'), { recursive: true });
const folder = fs.mkdtempSync(path.join(root, 'artifacts', 'checkpoint-scanner-test-'));
const git = args => execFileSync('git', args, { cwd: folder, stdio: ['ignore', 'pipe', 'pipe'] });
git(['init', '-q']);
fs.mkdirSync(path.join(folder, 'services/whatsapp-bot'), { recursive: true });
fs.mkdirSync(path.join(folder, 'src/data'), { recursive: true });
fs.copyFileSync('.gitignore', path.join(folder, '.gitignore'));
fs.copyFileSync('services/whatsapp-bot/.gitignore', path.join(folder, 'services/whatsapp-bot/.gitignore'));
fs.writeFileSync(path.join(folder, 'src/data/fixture.js'), 'export default [];\n');
git(['add', '.gitignore', 'services/whatsapp-bot/.gitignore', 'src/data/fixture.js']);
function scan() {
  const result = spawnSync(process.execPath, [path.join(root, 'scripts/audit-source-checkpoint.mjs'), '--staged'], { cwd: folder, encoding: 'utf8', windowsHide: true });
  assert.ifError(result.error);
  return { code: result.status, evidence: JSON.parse(fs.readFileSync(path.join(folder, 'artifacts/source-checkpoint-audit.json'), 'utf8')), output: result.stdout };
}
assert.equal(scan().code, 0, 'Ordinary src/data source must remain valid');
fs.writeFileSync(path.join(folder, 'credential.txt'), 'gh' + 'p_' + 'a'.repeat(36) + '\n');
git(['add', 'credential.txt']);
let result = scan();
assert.equal(result.code, 1);
assert.ok(result.evidence.findings.some(f => f.file === 'credential.txt' && f.kind === 'github-token'));
assert.ok(!result.output.includes('a'.repeat(36)), 'Candidate values must not be logged');
fs.writeFileSync(path.join(folder, 'services/whatsapp-bot/settings.json'), '{}\n');
git(['add', '-f', 'services/whatsapp-bot/settings.json']);
result = scan();
assert.equal(result.code, 1);
assert.ok(result.evidence.findings.some(f => f.kind === 'private-runtime-path'));
assert.equal(result.evidence.ignoreProbes, 37);
fs.writeFileSync(path.join(folder, 'offline.muvlk-state-backup'), 'synthetic');
git(['add', '-f', 'offline.muvlk-state-backup']);
assert.ok(scan().evidence.findings.some(f => f.file === 'offline.muvlk-state-backup' && f.kind === 'private-runtime-path'));
fs.mkdirSync(path.join(folder, 'infra/coturn'), {recursive:true});
fs.writeFileSync(path.join(folder, 'infra/coturn/turnserver.conf'), 'static-auth-secret=synthetic-only\n');
git(['add', '-f', 'infra/coturn/turnserver.conf']);
assert.ok(scan().evidence.findings.some(f => f.file === 'infra/coturn/turnserver.conf' && f.kind === 'private-runtime-path'));
for (const file of ['owner-activation-token.txt','website-bootstrap.json','state-records.json','recovery-receipt.json','offline.muvlk-owner-backup']) {
  fs.writeFileSync(path.join(folder,file),'synthetic');git(['add','-f',file]);
  assert.ok(scan().evidence.findings.some(f=>f.file===file&&f.kind==='private-runtime-path'));
}
fs.writeFileSync(path.join(folder, 'result.json'), JSON.stringify({ passed: true, checks: 11, folder }, null, 2));
console.log('PASS: source path, credential detection, output redaction and runtime/backup/TURN/owner-package refusal; 37 ignore probes. ' + folder);
