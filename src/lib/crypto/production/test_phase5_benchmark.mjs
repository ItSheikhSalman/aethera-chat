// ============================================================
// MUVLK PROTOCOL V3 — PHASE 5 PERFORMANCE BENCHMARK GATE
//
// Systematic measurement of:
// - Argon2 recovery share unlock (p50 / p95)
// - Argon2 vault unlock (p50 / p95)
// - Shamir split (p50 / p95)
// - Shamir combine (p50 / p95)
// - 100 vault record load (p50 / p95)
// - 500 vault record load (p50 / p95)
// - 1000 audit entry verify (p50 / p95)
// - Backup export (p50 / p95)
// - Backup restore (p50 / p95)
// Reports p50, p95, and memory usage.
// ============================================================

// Explicitly opt into test-only dependency validation for benchmark harness
if (typeof process !== 'undefined') {
  process.env.MUVLK_ALLOW_TEST_SHAMIR = '1';
}

import {
  generateRecoveryRoot,
  splitRecoveryRoot,
  combineRecoveryShares,
  deriveRecoveryVerifier,
  SHARE_PROTECTION_MODE,
} from './recovery.js';
import {
  SecureVault,
  InMemoryVaultStorage,
  VAULT_RECORD_TYPES,
} from './secureVault.js';
import {
  SecurityAuditLog,
  AUDIT_EVENT_TYPES,
} from './securityAuditLog.js';
import {
  createEncryptedBackup,
  restoreEncryptedBackup,
} from './backupRestore.js';

let passed = 0;
let failed = 0;

function assert(condition, message) {
  if (condition) {
    passed++;
  } else {
    failed++;
    console.error(`[FAIL] ${message}`);
  }
}

function percentile(arr, p) {
  const sorted = [...arr].sort((a, b) => a - b);
  const idx = Math.ceil((p / 100) * sorted.length) - 1;
  return sorted[Math.max(0, Math.min(idx, sorted.length - 1))];
}

// Lightweight Argon2 test profiles for benchmark iterations (8 MiB, 2 iterations)
const BENCHMARK_ARGON2_PROFILE = Object.freeze({
  profileId: 1,
  algorithm: 'argon2id',
  memoryCost: 8192, // 8 MiB
  timeCost: 2,
  parallelism: 1,
  dkLen: 32,
  saltLen: 32,
  domain: 'muvlk-v3/recovery/share-wrap/v1',
  maxMemoryAllowed: 131072,
  maxTimeAllowed: 10,
});

async function runPhase5Benchmarks() {
  console.log('=== MUVLK Phase 5 Performance Benchmark Gate ===\n');

  // 1. Shamir split & combine (RAW_EXPORT for pure Shamir polynomial math speed)
  const splitTimes = [];
  const combineTimes = [];
  const verifierContext = new Uint8Array(66).fill(0x01);

  for (let i = 0; i < 15; i++) {
    const root = generateRecoveryRoot();
    const verifierTag = deriveRecoveryVerifier(root, verifierContext);

    const t0 = performance.now();
    const shares = await splitRecoveryRoot(root, SHARE_PROTECTION_MODE.RAW_EXPORT);
    splitTimes.push(performance.now() - t0);

    const t1 = performance.now();
    const recovered = await combineRecoveryShares(
      [shares[0], shares[1], shares[2]],
      null,
      verifierContext,
      verifierTag
    );
    combineTimes.push(performance.now() - t1);

    assert(recovered.every((b, idx) => b === root[idx]), 'Shamir recovery match');
  }

  console.log(`Shamir Split (3-of-5): p50=${percentile(splitTimes, 50).toFixed(2)}ms, p95=${percentile(splitTimes, 95).toFixed(2)}ms`);
  console.log(`Shamir Combine (3 shares): p50=${percentile(combineTimes, 50).toFixed(2)}ms, p95=${percentile(combineTimes, 95).toFixed(2)}ms`);

  // 2. Argon2 recovery share unlock
  const shareUnlockTimes = [];
  const sampleRoot = generateRecoveryRoot();
  const sampleVerifierTag = deriveRecoveryVerifier(sampleRoot, verifierContext);
  const encShares = await splitRecoveryRoot(
    sampleRoot,
    SHARE_PROTECTION_MODE.PASSPHRASE_ENCRYPTED,
    'benchmark-passphrase',
    BENCHMARK_ARGON2_PROFILE
  );

  for (let i = 0; i < 3; i++) {
    const t0 = performance.now();
    const recovered = await combineRecoveryShares(
      [encShares[0], encShares[1], encShares[2]],
      'benchmark-passphrase',
      verifierContext,
      sampleVerifierTag,
      BENCHMARK_ARGON2_PROFILE
    );
    shareUnlockTimes.push(performance.now() - t0);
    assert(recovered.length === 32, 'Share unlock match');
  }
  console.log(`Argon2 Recovery Share Unlock: p50=${percentile(shareUnlockTimes, 50).toFixed(2)}ms, p95=${percentile(shareUnlockTimes, 95).toFixed(2)}ms`);

  // 3. Argon2 vault unlock
  const vaultUnlockTimes = [];
  const sampleVault = new SecureVault({ storageAdapter: new InMemoryVaultStorage() });
  await sampleVault.initialize({
    passphrase: 'benchmark-vault-passphrase',
    kdfProfile: BENCHMARK_ARGON2_PROFILE,
  });

  for (let i = 0; i < 3; i++) {
    const t0 = performance.now();
    await sampleVault.unlockWithPassphrase('benchmark-vault-passphrase', BENCHMARK_ARGON2_PROFILE);
    vaultUnlockTimes.push(performance.now() - t0);
    assert(!sampleVault.isLocked, 'Vault unlock match');
    sampleVault.lockVault();
  }
  console.log(`Argon2 Vault Unlock: p50=${percentile(vaultUnlockTimes, 50).toFixed(2)}ms, p95=${percentile(vaultUnlockTimes, 95).toFixed(2)}ms`);

  // 4. 100 vault record load
  await sampleVault.unlockWithPassphrase('benchmark-vault-passphrase', BENCHMARK_ARGON2_PROFILE);
  const recordIds100 = [];
  for (let i = 0; i < 100; i++) {
    const recId = await sampleVault.putRecord(
      VAULT_RECORD_TYPES.IDENTITY_MATERIAL,
      new Uint8Array([i, i + 1, i + 2, 42])
    );
    recordIds100.push(recId);
  }

  const load100Times = [];
  for (let iter = 0; iter < 5; iter++) {
    const t0 = performance.now();
    for (const recId of recordIds100) {
      const rec = await sampleVault.getRecord(recId);
      assert(rec[3] === 42, 'Record 100 item match');
    }
    load100Times.push(performance.now() - t0);
  }
  console.log(`100 Vault Records Load: p50=${percentile(load100Times, 50).toFixed(2)}ms, p95=${percentile(load100Times, 95).toFixed(2)}ms`);

  // 5. 500 vault record load
  for (let i = 100; i < 500; i++) {
    const recId = await sampleVault.putRecord(
      VAULT_RECORD_TYPES.TRUST_PINS,
      new Uint8Array([i & 0xff, (i >> 8) & 0xff, 7, 99])
    );
    recordIds100.push(recId);
  }

  const load500Times = [];
  for (let iter = 0; iter < 3; iter++) {
    const t0 = performance.now();
    for (const recId of recordIds100) {
      const rec = await sampleVault.getRecord(recId);
      assert(rec !== null, 'Record 500 item exists');
    }
    load500Times.push(performance.now() - t0);
  }
  console.log(`500 Vault Records Load: p50=${percentile(load500Times, 50).toFixed(2)}ms, p95=${percentile(load500Times, 95).toFixed(2)}ms`);

  // 6. 1000 audit entry verify
  const auditLog = new SecurityAuditLog();
  for (let i = 0; i < 1000; i++) {
    await auditLog.appendEvent(AUDIT_EVENT_TYPES.VAULT_UNLOCKED, {
      seq: i + 1,
      peer: 'peer-alice',
    });
  }
  const auditVerifyTimes = [];
  for (let iter = 0; iter < 5; iter++) {
    const t0 = performance.now();
    const ver = await auditLog.verify();
    auditVerifyTimes.push(performance.now() - t0);
    assert(ver.status === 'VALID', '1000 audit entries valid');
  }
  console.log(`1,000 Audit Entries Verification: p50=${percentile(auditVerifyTimes, 50).toFixed(2)}ms, p95=${percentile(auditVerifyTimes, 95).toFixed(2)}ms`);

  // 7. Backup export & restore
  const exportTimes = [];
  const restoreTimes = [];
  let backupBytes = null;
  const dummyCert = { certVersion: 1, identityId: 'alice-benchmark', fingerprint: 'fp-bench' };

  for (let iter = 0; iter < 2; iter++) {
    const t0 = performance.now();
    backupBytes = await createEncryptedBackup({
      vault: sampleVault,
      auditLog,
      identityCertificate: dummyCert,
      passphrase: 'benchmark-backup-passphrase',
      profile: BENCHMARK_ARGON2_PROFILE,
    });
    exportTimes.push(performance.now() - t0);

    const targetVault = new SecureVault({ storageAdapter: new InMemoryVaultStorage() });
    const t1 = performance.now();
    const restored = await restoreEncryptedBackup({
      backupBytes,
      passphrase: 'benchmark-backup-passphrase',
      targetVault,
      profile: BENCHMARK_ARGON2_PROFILE,
    });
    restoreTimes.push(performance.now() - t1);
    assert(restored.status === 'SUCCESS', 'Restored status SUCCESS');
    assert(restored.auditEntriesRestored === 1000, 'Restored audit log count matches');
  }
  console.log(`Backup Export: p50=${percentile(exportTimes, 50).toFixed(2)}ms, p95=${percentile(exportTimes, 95).toFixed(2)}ms`);
  console.log(`Backup Restore: p50=${percentile(restoreTimes, 50).toFixed(2)}ms, p95=${percentile(restoreTimes, 95).toFixed(2)}ms`);

  const mem = process.memoryUsage();
  console.log(`\nMemory Usage: RSS=${(mem.rss / 1024 / 1024).toFixed(2)} MB, HeapUsed=${(mem.heapUsed / 1024 / 1024).toFixed(2)} MB`);

  console.log(`\nPASSED: ${passed}, FAILED: ${failed}`);
  if (failed > 0) {
    process.exit(1);
  }
}

runPhase5Benchmarks().catch((err) => {
  console.error('Benchmark execution error:', err);
  process.exit(1);
});
