// ==============================================================================
// MUVLK PROTOCOL V3 — PHASE 5 PRODUCTION-PROFILE ARGON2 BENCHMARK
//
// Governed by Requirement 10:
// Systematic measurement of production-profile Argon2id parameters:
//   m = 64 MiB (65536 KiB)
//   t = 3 iterations
//   p = 1 lane
//
// Targets:
//   1. Vault passphrase unlock (KDF_PROFILE_VAULT_V1)
//   2. Backup passphrase unlock / restore (KDF_PROFILE_BACKUP_V1)
//   3. Recovery share passphrase envelope wrap/unwrap (KDF_PROFILE_RECOVERY_SHARE_V1)
//      (test harness only while Shamir blocked)
//
// Metrics:
//   - p50, p95 latency (ms)
//   - Peak RSS and HeapUsed (MB)
//   - Chromium latency & responsiveness check
// ==============================================================================

if (typeof process !== 'undefined') {
  process.env.MUVLK_ALLOW_TEST_SHAMIR = '1';
}

import { performance } from 'node:perf_hooks';
import {
  SecureVault,
  InMemoryVaultStorage,
  KDF_PROFILE_VAULT_V1,
  VAULT_RECORD_TYPES,
} from './secureVault.js';
import {
  createEncryptedBackup,
  restoreEncryptedBackup,
  KDF_PROFILE_BACKUP_V1,
} from './backupRestore.js';
import {
  generateRecoveryRoot,
  splitRecoveryRoot,
  combineRecoveryShares,
  deriveRecoveryVerifier,
  SHARE_PROTECTION_MODE,
  KDF_PROFILE_RECOVERY_SHARE_V1,
} from './recovery.js';
import { SecurityAuditLog, AUDIT_EVENT_TYPES } from './securityAuditLog.js';

function percentile(arr, p) {
  const sorted = [...arr].sort((a, b) => a - b);
  const idx = Math.ceil((p / 100) * sorted.length) - 1;
  return sorted[Math.max(0, Math.min(idx, sorted.length - 1))];
}

function formatMb(bytes) {
  return (bytes / (1024 * 1024)).toFixed(2);
}

async function runProductionArgon2Benchmark() {
  console.log('================================================================');
  console.log('MUVLK Phase 5 — Production-Profile Argon2id Benchmark Gate');
  console.log('Parameters: m=64 MiB, t=3 iterations, p=1 lane');
  console.log('================================================================\n');

  const iterations = 5;
  let peakRss = 0;
  let peakHeap = 0;

  function sampleMem() {
    const mem = process.memoryUsage();
    if (mem.rss > peakRss) peakRss = mem.rss;
    if (mem.heapUsed > peakHeap) peakHeap = mem.heapUsed;
  }

  // --------------------------------------------------------------------------
  // 1. Vault Passphrase Unlock Benchmark (m=64 MiB, t=3, p=1)
  // --------------------------------------------------------------------------
  console.log(`[1/3] Benchmarking Secure Vault Passphrase Unlock (${iterations} trials)...`);
  const vaultTimes = [];
  const vaultPassword = 'Production-Vault-Argon2-Password-2026!';

  for (let i = 0; i < iterations; i++) {
    sampleMem();
    const vault = new SecureVault({ storageAdapter: new InMemoryVaultStorage() });
    await vault.initialize({ passphrase: vaultPassword, kdfProfile: KDF_PROFILE_VAULT_V1 });
    await vault.putRecord(VAULT_RECORD_TYPES.PRIVATE_KEY, new Uint8Array(256).fill(0x42));
    vault.lockVault();

    const t0 = performance.now();
    await vault.unlockWithPassphrase(vaultPassword, KDF_PROFILE_VAULT_V1);
    const elapsed = performance.now() - t0;
    vaultTimes.push(elapsed);
    sampleMem();
    process.stdout.write(`  Trial ${i + 1}/${iterations}: ${elapsed.toFixed(2)} ms\n`);
  }

  const vaultP50 = percentile(vaultTimes, 50);
  const vaultP95 = percentile(vaultTimes, 95);
  console.log(`=> Vault Passphrase Unlock: p50 = ${vaultP50.toFixed(2)} ms, p95 = ${vaultP95.toFixed(2)} ms\n`);

  // --------------------------------------------------------------------------
  // 2. Backup Passphrase Unlock & Restore Benchmark (m=64 MiB, t=3, p=1)
  // --------------------------------------------------------------------------
  console.log(`[2/3] Benchmarking Encrypted Backup Passphrase Restore (${iterations} trials)...`);
  const backupTimes = [];
  const backupPassword = 'Production-Backup-Argon2-Password-2026!';

  // Prepare source vault and audit log
  const sourceVault = new SecureVault({ storageAdapter: new InMemoryVaultStorage() });
  await sourceVault.initialize({ passphrase: vaultPassword, kdfProfile: KDF_PROFILE_VAULT_V1 });
  await sourceVault.putRecord(VAULT_RECORD_TYPES.PRIVATE_KEY, new Uint8Array(128).fill(0x11));
  const sourceAudit = new SecurityAuditLog();
  await sourceAudit.initAuditSigningKey();
  await sourceAudit.appendEvent(AUDIT_EVENT_TYPES.VAULT_UNLOCKED, { seq: 1 });

  const backupBytes = await createEncryptedBackup({
    vault: sourceVault,
    auditLog: sourceAudit,
    passphrase: backupPassword,
    profile: KDF_PROFILE_BACKUP_V1,
  });

  for (let i = 0; i < iterations; i++) {
    sampleMem();
    const targetVault = new SecureVault({ storageAdapter: new InMemoryVaultStorage() });
    const t0 = performance.now();
    const res = await restoreEncryptedBackup({
      backupBytes,
      passphrase: backupPassword,
      targetVault,
      profile: KDF_PROFILE_BACKUP_V1,
    });
    const elapsed = performance.now() - t0;
    backupTimes.push(elapsed);
    sampleMem();
    if (res.status !== 'SUCCESS') throw new Error(`Backup restore failed: ${res.reason}`);
    process.stdout.write(`  Trial ${i + 1}/${iterations}: ${elapsed.toFixed(2)} ms\n`);
  }

  const backupP50 = percentile(backupTimes, 50);
  const backupP95 = percentile(backupTimes, 95);
  console.log(`=> Backup Passphrase Unlock: p50 = ${backupP50.toFixed(2)} ms, p95 = ${backupP95.toFixed(2)} ms\n`);

  // --------------------------------------------------------------------------
  // 3. Recovery Share Envelope Unwrap Benchmark (Test Harness Only) (m=64 MiB, t=3, p=1)
  // --------------------------------------------------------------------------
  console.log(`[3/3] Benchmarking Recovery Share Passphrase Unwrap (TEST HARNESS ONLY, ${iterations} trials)...`);
  const shareTimes = [];
  const sharePassword = 'Production-Share-Argon2-Password-2026!';

  const recoveryRoot = generateRecoveryRoot();
  const verifierContext = new Uint8Array(66).fill(0x99);
  const verifierTag = deriveRecoveryVerifier(recoveryRoot, verifierContext);

  const recoveryShares = await splitRecoveryRoot(
    recoveryRoot,
    SHARE_PROTECTION_MODE.PASSPHRASE_ENCRYPTED,
    sharePassword,
    KDF_PROFILE_RECOVERY_SHARE_V1,
    { allowTestDependency: true }
  );

  for (let i = 0; i < iterations; i++) {
    sampleMem();
    const t0 = performance.now();
    // Unwrapping shares 1, 2, 3 requires Argon2 derivation per encrypted share
    const reconstructed = await combineRecoveryShares(
      [recoveryShares[0], recoveryShares[1], recoveryShares[2]],
      sharePassword,
      verifierContext,
      verifierTag,
      KDF_PROFILE_RECOVERY_SHARE_V1,
      { allowTestDependency: true }
    );
    const elapsed = performance.now() - t0;
    shareTimes.push(elapsed);
    sampleMem();
    if (!reconstructed.every((b, idx) => b === recoveryRoot[idx])) {
      throw new Error('Reconstructed recovery root mismatch');
    }
    process.stdout.write(`  Trial ${i + 1}/${iterations}: ${elapsed.toFixed(2)} ms\n`);
  }

  const shareP50 = percentile(shareTimes, 50);
  const shareP95 = percentile(shareTimes, 95);
  console.log(`=> Recovery Share Passphrase Unwrap (3 shares): p50 = ${shareP50.toFixed(2)} ms, p95 = ${shareP95.toFixed(2)} ms\n`);

  // --------------------------------------------------------------------------
  // Summary & Memory Metrics
  // --------------------------------------------------------------------------
  sampleMem();
  console.log('================================================================');
  console.log('PRODUCTION ARGON2 BENCHMARK SUMMARY:');
  console.log(`Vault Passphrase Unlock:         p50 = ${vaultP50.toFixed(2)} ms | p95 = ${vaultP95.toFixed(2)} ms`);
  console.log(`Backup Passphrase Unlock:        p50 = ${backupP50.toFixed(2)} ms | p95 = ${backupP95.toFixed(2)} ms`);
  console.log(`Recovery Share Unwrap (3 sh):    p50 = ${shareP50.toFixed(2)} ms | p95 = ${shareP95.toFixed(2)} ms`);
  console.log(`Peak RSS:                        ${formatMb(peakRss)} MB`);
  console.log(`Peak HeapUsed:                   ${formatMb(peakHeap)} MB`);
  console.log('================================================================\n');

  return {
    vaultP50,
    vaultP95,
    backupP50,
    backupP95,
    shareP50,
    shareP95,
    peakRssMb: formatMb(peakRss),
    peakHeapMb: formatMb(peakHeap),
  };
}

runProductionArgon2Benchmark().catch((err) => {
  console.error('[Benchmark Error]', err);
  process.exit(1);
});
