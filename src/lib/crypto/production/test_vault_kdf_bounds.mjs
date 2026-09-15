// ==============================================================================
// MUVLK PROTOCOL V3 — VAULT KDF PARAMETER BOUNDS REGRESSION SUITE
// Finding MZ-P2-002 (P2):
//   openVault() derived Argon2id with MemoryCost/TimeCost/Parallelism/DKLen
//   taken DIRECTLY from the untrusted vault record, with no bounds. A crafted
//   record (e.g. MemoryCost = 4 GiB) forces an arbitrarily expensive derivation
//   on unlock → memory-exhaustion / hang DoS.
//
// This suite asserts the fix: KDF params are validated against a hard policy
// ceiling BEFORE any argon2id() call. Out-of-range params throw a typed error;
// legitimate stored params still open successfully.
// ==============================================================================

import nodeCrypto from 'node:crypto';
if (!globalThis.crypto) globalThis.crypto = nodeCrypto;

import {
  assertKdfParamsWithinBounds,
  KDF_BOUNDS,
  VaultKdfParamsError,
  ARGON2_PARAMS,
  sealVault,
  openVault,
} from './identityVault.js';

let total = 0;
let passed = 0;
const failures = [];

function assert(cond, name) {
  total++;
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failures.push(name); console.log(`  [FAIL] ${name}`); }
}

async function assertRejects(fn, name, ErrType) {
  total++;
  let threw = false;
  let typed = true;
  try { await fn(); }
  catch (e) {
    threw = true;
    if (ErrType) typed = e instanceof ErrType;
  }
  if (threw && typed) { passed++; console.log(`  [PASS] ${name}`); }
  else { failures.push(name); console.log(`  [FAIL] ${name} (threw=${threw} typed=${typed})`); }
}

console.log('=== MZ-P2-002 Vault KDF Parameter Bounds Regression Suite ===\n');

// A minimal fake identity for seal/open round-trip.
function fakeIdentity() {
  return {
    identityId: new Uint8Array([1, 2, 3, 4]),
    mldsaPublicKey: new Uint8Array(32).fill(7),
    mldsaSecretKey: new Uint8Array(32).fill(8),
    slhPublicKey: new Uint8Array(16).fill(9),
    slhSecretKey: new Uint8Array(16).fill(10),
    keyGeneration: 1,
  };
}

console.log('Test (a): bounds constants exist and are sane');
assert(KDF_BOUNDS && typeof KDF_BOUNDS.MAX_MEMORY_COST === 'number', 'KDF_BOUNDS.MAX_MEMORY_COST defined');
assert(KDF_BOUNDS.MAX_MEMORY_COST <= 1048576, 'MAX_MEMORY_COST <= 1 GiB (1048576 KiB)');
assert(ARGON2_PARAMS.MemoryCost >= KDF_BOUNDS.MIN_MEMORY_COST && ARGON2_PARAMS.MemoryCost <= KDF_BOUNDS.MAX_MEMORY_COST, 'default params are within bounds');

console.log('\nTest (b): malicious params are rejected BEFORE derivation');
assert(
  (() => { try { assertKdfParamsWithinBounds({ MemoryCost: 4194304, TimeCost: 3, Parallelism: 1, DKLen: 32 }); return false; } catch { return true; } })(),
  '4 GiB MemoryCost rejected'
);
assert(
  (() => { try { assertKdfParamsWithinBounds({ MemoryCost: 65536, TimeCost: 1000000, Parallelism: 1, DKLen: 32 }); return false; } catch { return true; } })(),
  'absurd TimeCost rejected'
);
assert(
  (() => { try { assertKdfParamsWithinBounds({ MemoryCost: 65536, TimeCost: 3, Parallelism: 9999, DKLen: 32 }); return false; } catch { return true; } })(),
  'absurd Parallelism rejected'
);
assert(
  (() => { try { assertKdfParamsWithinBounds({ MemoryCost: 0, TimeCost: 0, Parallelism: 0, DKLen: 0 }); return false; } catch { return true; } })(),
  'zero params rejected'
);
assert(
  (() => { try { assertKdfParamsWithinBounds({ MemoryCost: -1, TimeCost: 3, Parallelism: 1, DKLen: 32 }); return false; } catch { return true; } })(),
  'negative params rejected'
);
assert(
  (() => { try { assertKdfParamsWithinBounds({ MemoryCost: NaN, TimeCost: 3, Parallelism: 1, DKLen: 32 }); return false; } catch { return true; } })(),
  'NaN params rejected'
);

console.log('\nTest (c): legitimate default params pass validation');
assert(
  (() => { try { assertKdfParamsWithinBounds(ARGON2_PARAMS); return true; } catch { return false; } })(),
  'default ARGON2_PARAMS pass'
);

console.log('\nTest (d): openVault rejects a record with malicious KDF params before derivation');
{
  const identity = fakeIdentity();
  const record = await sealVault(identity, 'correct horse battery staple');
  // Tamper the stored KDF to a DoS value.
  const tampered = JSON.parse(JSON.stringify(record));
  tampered.KDF.MemoryCost = 4194304; // 4 GiB
  await assertRejects(
    () => openVault(tampered, 'correct horse battery staple'),
    'openVault throws VaultKdfParamsError on 4 GiB MemoryCost',
    VaultKdfParamsError
  );
}

console.log('\nTest (e): legitimate seal/open round-trip still works');
{
  const identity = fakeIdentity();
  const record = await sealVault(identity, 's3cr3t-unlock');
  const opened = await openVault(record, 's3cr3t-unlock');
  assert(opened && opened.identityId instanceof Uint8Array, 'round-trip opens with in-bounds params');
}

console.log(`\n============================================================`);
console.log(`VAULT KDF BOUNDS SUITE: ${passed}/${total} assertions passed`);
if (failures.length > 0) {
  console.log(`FAILURES:\n  - ${failures.join('\n  - ')}`);
  console.log(`============================================================`);
  process.exit(1);
}
console.log(`Status: MZ-P2-002 remediation verified — KDF params bounded pre-derivation.`);
console.log(`============================================================`);
