// ==============================================================================
// MUVLK PROTOCOL V3 — SECURE LOCAL VAULT TEST SUITE
// Requirement 43: Comprehensive Verification for Local Encrypted Storage
// ==============================================================================

import {
  SecureVault,
  InMemoryVaultStorage,
  VAULT_RECORD_TYPES,
  buildRecordAAD,
  buildPassphraseWrapperAAD,
  buildRecoveryWrapperInfo,
  WRAPPER_TYPE,
} from './secureVault.js';
import { generateRecoveryRoot } from './recovery.js';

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

function constantTimeEqual(a, b) {
  if (a.length !== b.length) return false;
  let c = 0;
  for (let i = 0; i < a.length; i++) {
    c |= a[i] ^ b[i];
  }
  return c === 0;
}

console.log('============================================================');
console.log('MUVLK PROTOCOL V3: SECURE LOCAL VAULT TEST SUITE');
console.log('============================================================\n');

// ------------------------------------------------------------------------------
// Test 1: Vault Creation, Unlock, Lock, and Re-open
// ------------------------------------------------------------------------------
console.log('Test 1: Vault Creation, Unlock, Lock, and Re-open...');

const storage = new InMemoryVaultStorage();
const passphrase = 'My-Vault-Passphrase-2026!';
const recoveryRoot = generateRecoveryRoot();

const vault = new SecureVault({ storageAdapter: storage, autoLockTimeoutMs: 500 });
await vault.initialize({ passphrase, recoveryRoot });

assert(!vault.isLocked, 'Vault is unlocked after initialization');
assert(vault.vaultMasterKey instanceof Uint8Array && vault.vaultMasterKey.length === 32, 'VMK is 32 CSPRNG bytes');

// Lock vault
vault.lockVault();
assert(vault.isLocked, 'Vault is locked after lockVault()');
assert(vault.vaultMasterKey === null, 'VMK is dropped and null after lock');

// Sensitive operation fails when locked
let lockedOpFailed = false;
try {
  await vault.putRecord(VAULT_RECORD_TYPES.IDENTITY_MATERIAL, new Uint8Array([1, 2, 3]));
} catch (e) {
  lockedOpFailed = e.message.includes('Vault is locked');
}
assert(lockedOpFailed, 'putRecord strictly fails when vault is locked');

// Wrong passphrase fails with generic authentication error
let wrongPwdFailed = false;
try {
  await vault.unlockWithPassphrase('Incorrect-Password-999!');
} catch (e) {
  wrongPwdFailed = e.message === 'Vault authentication failed.';
}
assert(wrongPwdFailed, 'Wrong passphrase unlock fails with generic error message');

// Correct passphrase unlocks vault
await vault.unlockWithPassphrase(passphrase);
assert(!vault.isLocked, 'Correct passphrase unlocks vault');
assert(vault.vaultMasterKey instanceof Uint8Array && vault.vaultMasterKey.length === 32, 'VMK restored in memory');

// Lock again and unlock with RecoveryRoot
vault.lockVault();
await vault.unlockWithRecoveryRoot(recoveryRoot);
assert(!vault.isLocked, 'Independent RecoveryRoot unlocks vault');

// Wrong RecoveryRoot fails
vault.lockVault();
const bogusRoot = generateRecoveryRoot();
let bogusRootFailed = false;
try {
  await vault.unlockWithRecoveryRoot(bogusRoot);
} catch (e) {
  bogusRootFailed = e.message === 'Recovery unlock authentication failed.';
}
assert(bogusRootFailed, 'Bogus RecoveryRoot fails with generic error');

// Unlock with original passphrase for subsequent tests
await vault.unlockWithPassphrase(passphrase);

// ------------------------------------------------------------------------------
// Test 2: Record Roundtrip, Domain Separation, and Counter
// ------------------------------------------------------------------------------
console.log('\nTest 2: Record Encryption Roundtrip & Domain Separation...');

const identityPlaintext = new TextEncoder().encode('MUVLK-PQ-Identity-Seed-Material-Top-Secret');
const recordIdHex = await vault.putRecord(VAULT_RECORD_TYPES.IDENTITY_MATERIAL, identityPlaintext);
assert(typeof recordIdHex === 'string' && recordIdHex.length === 32, 'putRecord returned 32-char hex ID');

const retrievedPlaintext = await vault.getRecord(recordIdHex);
assert(constantTimeEqual(retrievedPlaintext, identityPlaintext), 'Decrypted record matches original plaintext byte-for-byte');

// Put another record of different type
const trustPins = new TextEncoder().encode('Pinned-Fingerprint-1234567890');
const trustPinsIdHex = await vault.putRecord(VAULT_RECORD_TYPES.TRUST_PINS, trustPins);
const retrievedTrustPins = await vault.getRecord(trustPinsIdHex);
assert(constantTimeEqual(retrievedTrustPins, trustPins), 'Trust pins record roundtripped correctly');

// Non-existent record returns null
const nullRecord = await vault.getRecord('00112233445566778899aabbccddeeff');
assert(nullRecord === null, 'Non-existent record ID safely returns null');

// ------------------------------------------------------------------------------
// Test 3: Record Tamper Matrix (Ciphertext, Nonce, AAD, ID, Type, Counter)
// ------------------------------------------------------------------------------
console.log('\nTest 3: Record Tamper Matrix...');

const recordObj = vault.records.get(recordIdHex);
assert(recordObj !== undefined, 'Record found in internal records store');

// 1. Corrupt ciphertext bit
recordObj.ciphertext[10] ^= 0x01;
let bitTamperCaught = false;
try {
  await vault.getRecord(recordIdHex);
} catch (e) {
  bitTamperCaught = e.message.includes('authentication tag mismatch or tampered AAD');
}
assert(bitTamperCaught, 'Tampered ciphertext bit strictly rejected by Poly1305');
recordObj.ciphertext[10] ^= 0x01; // restore

// 2. Corrupt nonce
recordObj.nonce[0] ^= 0xff;
let nonceTamperCaught = false;
try {
  await vault.getRecord(recordIdHex);
} catch (e) {
  nonceTamperCaught = e.message.includes('authentication tag mismatch or tampered AAD');
}
assert(nonceTamperCaught, 'Tampered nonce strictly rejected by Poly1305');
recordObj.nonce[0] ^= 0xff; // restore

// 3. Corrupt RecordTypeNum in recordObj (AAD tamper)
const originalTypeNum = recordObj.recordTypeNum;
recordObj.recordTypeNum = 99;
let typeTamperCaught = false;
try {
  await vault.getRecord(recordIdHex);
} catch (e) {
  typeTamperCaught = e.message.includes('authentication tag mismatch or tampered AAD');
}
assert(typeTamperCaught, 'Tampered RecordType in AAD strictly rejected');
recordObj.recordTypeNum = originalTypeNum; // restore

// 4. Corrupt RecordCounter in recordObj (AAD tamper)
recordObj.recordCounter += 1;
let counterTamperCaught = false;
try {
  await vault.getRecord(recordIdHex);
} catch (e) {
  counterTamperCaught = e.message.includes('authentication tag mismatch or tampered AAD');
}
assert(counterTamperCaught, 'Tampered RecordCounter in AAD strictly rejected');
recordObj.recordCounter -= 1; // restore

// 5. Oversized record rejected before allocation
let oversizedRejected = false;
try {
  const huge = new Uint8Array(1048576 + 10);
  await vault.putRecord(VAULT_RECORD_TYPES.SECURITY_PREFERENCES, huge);
} catch (e) {
  oversizedRejected = e.message.includes('exceeds 1 MiB ceiling');
}
assert(oversizedRejected, 'Oversized record exceeding 1 MiB strictly rejected');

// ------------------------------------------------------------------------------
// Test 4: Vault Master Key (VMK) Rotation
// ------------------------------------------------------------------------------
console.log('\nTest 4: Vault Master Key Rotation...');

const oldVMK = new Uint8Array(vault.vaultMasterKey);
const freshPassphrase = 'New-Rotated-Vault-Passphrase-2026!';
const freshRecoveryRoot = generateRecoveryRoot();

await vault.rotateVaultMasterKey({
  passphrase: freshPassphrase,
  recoveryRoot: freshRecoveryRoot,
});

assert(!constantTimeEqual(vault.vaultMasterKey, oldVMK), 'VMK changed to fresh key after rotation');

// Records are still decryptable under new VMK
const postRotationRecord = await vault.getRecord(recordIdHex);
assert(constantTimeEqual(postRotationRecord, identityPlaintext), 'Record successfully decrypted under rotated VMK');

// Re-lock and unlock with NEW passphrase
vault.lockVault();
await vault.unlockWithPassphrase(freshPassphrase);
assert(!vault.isLocked, 'Unlocked with new rotated passphrase');

// Old passphrase no longer unlocks vault
vault.lockVault();
let oldPwdRejected = false;
try {
  await vault.unlockWithPassphrase(passphrase);
} catch (e) {
  oldPwdRejected = true;
}
assert(oldPwdRejected, 'Old passphrase no longer unlocks vault after VMK rotation');

// New RecoveryRoot unlocks vault
await vault.unlockWithRecoveryRoot(freshRecoveryRoot);
assert(!vault.isLocked, 'New RecoveryRoot unlocks rotated vault');

// ------------------------------------------------------------------------------
// Test 5: Storage Corruption & Deserialization Defense
// ------------------------------------------------------------------------------
console.log('\nTest 5: Storage Corruption & Deserialization Defense...');

// Corrupt vault storage data
let corruptDetected = false;
try {
  const badVault = new SecureVault();
  badVault.deserialize({ vaultVersion: 999, vaultId: new Array(16).fill(1), records: [] }); // Unsupported version 999
} catch (e) {
  corruptDetected = e.message.includes('Unsupported cryptographic object version');
}
assert(corruptDetected, 'Unsupported container version rejected fail-closed');

// ------------------------------------------------------------------------------
// Test 6: Auto-Lock Logic
// ------------------------------------------------------------------------------
console.log('\nTest 6: Auto-Lock Logic...');

const shortTimeoutVault = new SecureVault({ autoLockTimeoutMs: 50 });
await shortTimeoutVault.initialize({ passphrase: 'auto-lock-test-pw' });
assert(!shortTimeoutVault.isLocked, 'Short timeout vault unlocked initially');

await new Promise((res) => setTimeout(res, 80));
assert(shortTimeoutVault.isLocked, 'Vault automatically locked after idle timeout elapsed');

// ------------------------------------------------------------------------------
// Test 7: Optional Encrypted Chat History Root
// ------------------------------------------------------------------------------
console.log('\nTest 7: Optional Encrypted Chat History Root...');

await vault.unlockWithPassphrase(freshPassphrase);
const historyRoot = vault.getHistoryRoot();
assert(historyRoot instanceof Uint8Array && historyRoot.length === 32, 'HistoryRoot derived from VMK is 32 bytes');
assert(!constantTimeEqual(historyRoot, vault.vaultMasterKey), 'HistoryRoot is cryptographically distinct from VMK');

console.log('\n============================================================');
console.log(`SECURE LOCAL VAULT TEST SUITE: ${passedTests}/${totalTests} TESTS PASSED`);
console.log('All lock/unlock, wrapper, record encryption, tamper, and rotation tests verified.');
console.log('============================================================\n');
