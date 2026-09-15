// ==============================================================================
// MUVLK PROTOCOL V3 — STATIC SECURITY SECRET SCANNER
// Requirement 46 & 55: Zero Production Secret Logging & Unencrypted Persistence Audit
// ==============================================================================

import fs from 'node:fs';
import path from 'node:path';

let totalTests = 0;
let passedTests = 0;
let failedTests = 0;

function assert(condition, desc) {
  totalTests++;
  if (!condition) {
    failedTests++;
    console.error(`[FAIL] ${desc}`);
    throw new Error(`Assertion failed: ${desc}`);
  }
  passedTests++;
  console.log(`[PASS] ${desc}`);
}

console.log('============================================================');
console.log('MUVLK PROTOCOL V3: STATIC SECURITY SECRET SCANNER');
console.log('============================================================\n');

const cryptoDir = path.resolve('src/lib/crypto/production');
const productionFiles = [
  'recovery.js',
  'secureVault.js',
  'cryptoRegistry.js',
  'cryptoMigration.js',
  'securityAuditLog.js',
  'backupRestore.js',
  'extreme100.js',
  'tripleRatchet.js',
  'sparsePQRatchet.js',
  'mlkemBraid.js',
  'identity.js',
  'identityVault.js',
  'messageEncryption.js',
  'keySchedule.js',
  'argon2Worker.js',
  'extreme100Worker.js',
];

const forbiddenPatterns = [
  /console\.(log|warn|error|debug|info)\s*\([^)]*(?:RecoveryRoot|recoveryRoot|VaultMasterKey|vaultMasterKey|secretKey|privateKey|passphrase|ShareWrapKey|VaultPassphraseKEK|VaultRecoveryKEK)[^)]*\)/i,
  /localStorage\.setItem\s*\([^)]*(?:RecoveryRoot|recoveryRoot|VaultMasterKey|vaultMasterKey|secretKey|privateKey|passphrase)[^)]*\)/i,
  /sessionStorage\.setItem\s*\([^)]*(?:RecoveryRoot|recoveryRoot|VaultMasterKey|vaultMasterKey|secretKey|privateKey|passphrase)[^)]*\)/i,
  /window\.location\.(hash|search|href)\s*=\s*[^;]*(?:RecoveryRoot|VaultMasterKey|privateKey|secretKey)/i,
];

console.log(`Scanning ${productionFiles.length} production cryptographic modules...`);

let totalViolations = 0;

for (const file of productionFiles) {
  const filePath = path.join(cryptoDir, file);
  assert(fs.existsSync(filePath), `Module ${file} exists`);

  const content = fs.readFileSync(filePath, 'utf8');
  const lines = content.split('\n');

  let fileViolations = 0;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    // Skip comment lines
    const trimmed = line.trim();
    if (trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*')) {
      continue;
    }

    for (const pattern of forbiddenPatterns) {
      if (pattern.test(line)) {
        console.error(`  [VIOLATION] ${file}:${i + 1} matches forbidden secret pattern: ${line.trim()}`);
        fileViolations++;
        totalViolations++;
      }
    }
  }

  assert(fileViolations === 0, `Module ${file} contains 0 secret logging/storage violations`);
}

assert(totalViolations === 0, 'Static security audit: Strictly ZERO production secret leaks detected');

console.log('\n============================================================');
console.log(`STATIC SECRET SCANNER SUITE: ${passedTests}/${totalTests} TESTS PASSED`);
console.log('Verified 0 secret logging or unencrypted storage patterns across all production modules.');
console.log('============================================================\n');
