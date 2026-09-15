// TRANSIENT fix-verification runner (deleted at end of remediation window).
// Fast signal for the MZ-TQ-001 fuzz-harness fidelity fix + the two production
// fail-closed guards (tripleRatchet.serializeCompositeAAD, secureVault.getRecord).
// It weakens no test and changes no expected value; it invokes existing suites
// and records their real outcomes.
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const LOGDIR = path.join(ROOT, 'closure_logs');
mkdirSync(LOGDIR, { recursive: true });

// -------- Phase A: syntax check of edited files --------
const CHECK = [
  'src/lib/crypto/production/test_adversarial_parsers_fuzz.mjs',
  'src/lib/crypto/production/tripleRatchet.js',
  'src/lib/crypto/production/secureVault.js',
];
let sPass = 0; const sFail = [];
for (const rel of CHECK) {
  const r = spawnSync(process.execPath, ['--check', path.join(ROOT, rel)], { encoding: 'utf8' });
  if (r.status === 0) sPass++;
  else sFail.push({ rel, err: (r.stderr || '').trim().split('\n').slice(0, 4).join(' | ') });
}
console.log(`SYNTAX: ${sPass}/${CHECK.length} passed`);
for (const f of sFail) console.log(`  SYNTAXFAIL ${f.rel}: ${f.err}`);

// -------- Phase B: run fuzz + guard-affected finding tests --------
const SUITES = [
  ['MZ-TQ-001 adversarial-fuzz', 'src/lib/crypto/production/test_adversarial_parsers_fuzz.mjs'],
  ['MZ-P2-002b secure-vault', 'src/lib/crypto/production/test_secure_vault.mjs'],
  ['MZ-P2-007 ratchet-skip-bounds', 'src/lib/crypto/production/test_ratchet_skip_bounds.mjs'],
  ['MZ-P2-002 vault-kdf-bounds', 'src/lib/crypto/production/test_vault_kdf_bounds.mjs'],
];
const results = [];
for (const [label, rel] of SUITES) {
  const abs = path.join(ROOT, rel);
  const start = Date.now();
  const r = spawnSync(process.execPath, [abs], { encoding: 'utf8', cwd: ROOT, maxBuffer: 128 * 1024 * 1024, timeout: 240000 });
  const ms = Date.now() - start;
  const timedOut = r.error && r.error.code === 'ETIMEDOUT';
  const out = (r.stdout || '') + '\n===STDERR===\n' + (r.stderr || '') + (timedOut ? '\n===TIMEOUT===\n' : '');
  const logName = label.replace(/[^A-Za-z0-9_.-]+/g, '_') + '.log';
  writeFileSync(path.join(LOGDIR, logName), out);
  const status = timedOut ? 'TIMEOUT' : (r.status === 0 ? 'PASS' : 'FAIL');
  results.push({ label, status, exit: r.status, ms });
  console.log(`${status}  exit=${r.status}  ${ms}ms  ${label}`);
}

// Echo the fuzz outcome report tail so the taxonomy is visible inline.
const fuzzLog = path.join(LOGDIR, 'MZ-TQ-001_adversarial-fuzz.log');
try {
  const { readFileSync } = await import('node:fs');
  const txt = readFileSync(fuzzLog, 'utf8');
  const idx = txt.indexOf('OUTCOME REPORT');
  console.log('\n---- FUZZ OUTCOME REPORT ----');
  console.log(idx >= 0 ? txt.slice(idx - 60) : txt.slice(-2000));
} catch (e) {
  console.log('(could not read fuzz log: ' + e.message + ')');
}

const failed = results.filter(r => r.status !== 'PASS');
console.log(`\nFIX-VERIFY SUMMARY: ${results.filter(r=>r.status==='PASS').length}/${results.length} PASS, syntax ${sPass}/${CHECK.length}`);
if (failed.length) console.log('NOT-PASS: ' + failed.map(f => `${f.label}(${f.status})`).join('; '));
process.exit((failed.length || sFail.length) ? 1 : 0);
