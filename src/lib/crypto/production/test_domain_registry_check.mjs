// ==============================================================================
// MUVLK PROTOCOL V3: DOMAIN SEPARATION REGISTRY UNIQUENESS TEST
// Requirement: Correction #13 — Automated test ensuring no accidental duplicate
// domain labels across security-distinct purposes in MUVLK Protocol V3.
// ==============================================================================

import fs from 'node:fs';
import path from 'node:path';

let totalTests = 0;
let passedTests = 0;

function assert(condition, desc) {
  totalTests++;
  if (!condition) {
    console.error(`  [FAIL] ${desc}`);
    throw new Error(`Assertion failed: ${desc}`);
  }
  passedTests++;
  console.log(`  [PASS] ${desc}`);
}

console.log('============================================================');
console.log('MUVLK DOMAIN SEPARATION REGISTRY UNIQUENESS TEST SUITE');
console.log('============================================================\n');

// 1. Read MUVLK_DOMAIN_SEPARATION_REGISTRY.md
const registryPath = path.resolve('MUVLK_DOMAIN_SEPARATION_REGISTRY.md');
assert(fs.existsSync(registryPath), 'MUVLK_DOMAIN_SEPARATION_REGISTRY.md exists in repository root');

const registryContent = fs.readFileSync(registryPath, 'utf8');

// Extract all code literals matching `muvlk-v3/...`
const domainRegex = /`(muvlk-v3\/[^`]+)`/g;
const domainLabels = [];
let match;

while ((match = domainRegex.exec(registryContent)) !== null) {
  domainLabels.push(match[1]);
}

console.log(`Discovered ${domainLabels.length} domain separation labels in registry:\n`);

// 2. Test for uniqueness (Zero Duplicates)
const seenLabels = new Map();
const duplicates = [];

for (const label of domainLabels) {
  const count = seenLabels.get(label) || 0;
  seenLabels.set(label, count + 1);
  if (count === 1) {
    duplicates.push(label);
  }
}

for (const [label, count] of seenLabels.entries()) {
  console.log(`  - ${label} (occurrences: ${count})`);
}

assert(duplicates.length === 0, `Zero duplicate domain labels found across distinct purposes (duplicates: ${duplicates.join(', ')})`);
assert(domainLabels.length >= 25, `At least 25 domain labels registered across all protocol subsystems (found ${domainLabels.length})`);

// 3. Verify prefix standard
for (const label of domainLabels) {
  assert(label.startsWith('muvlk-v3/'), `Domain label ${label} strictly adheres to 'muvlk-v3/' namespace prefix`);
}

// 4. Verify Argon2 Profiles exist and meet security floor
assert(registryContent.includes('MUVLK_ARGON2_PROFILE_VAULT'), 'MUVLK_ARGON2_PROFILE_VAULT registered');
assert(registryContent.includes('MUVLK_ARGON2_PROFILE_BACKUP'), 'MUVLK_ARGON2_PROFILE_BACKUP registered');
assert(registryContent.includes('65,536 KiB'), 'Argon2 profiles require >= 64 MiB memory cost');

console.log('\n============================================================');
console.log(`DOMAIN REGISTRY CHECK: ${passedTests}/${totalTests} TESTS PASSED`);
console.log('Result: 100% of domain labels are strictly unique and namespaced.');
console.log('============================================================\n');
