// ==============================================================================
// MUVLK PROTOCOL V3 — CYCLONEDX 1.5 SBOM VALIDATION TEST
// ==============================================================================

import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import assert from 'assert';

console.log('============================================================');
console.log('MUVLK CYCLONEDX 1.5 SBOM SCHEMA VALIDATION TEST');
console.log('============================================================\n');

const sbomPath = path.resolve(process.cwd(), 'muvlk-sbom.cyclonedx.json');
assert(fs.existsSync(sbomPath), 'muvlk-sbom.cyclonedx.json must exist');

const raw = fs.readFileSync(sbomPath, 'utf8');
const sbom = JSON.parse(raw);

// 1. Root schema and metadata fields
assert.strictEqual(sbom.$schema, 'http://cyclonedx.org/schema/bom-1.5.schema.json', 'Schema must be CycloneDX 1.5');
assert.strictEqual(sbom.bomFormat, 'CycloneDX', 'bomFormat must be CycloneDX');
assert.strictEqual(sbom.specVersion, '1.5', 'specVersion must be 1.5');
assert(typeof sbom.serialNumber === 'string' && sbom.serialNumber.startsWith('urn:uuid:'), 'serialNumber must be URN UUID');
assert.strictEqual(typeof sbom.version, 'number', 'version must be integer');
assert(sbom.metadata && typeof sbom.metadata === 'object', 'metadata must exist');
console.log('[PASS] CycloneDX 1.5 Root Schema & Metadata: Validated');

// 2. Components validation
assert(Array.isArray(sbom.components) && sbom.components.length > 0, 'components must be non-empty array');
for (const comp of sbom.components) {
  assert(comp.type, `Component ${comp.name} missing type`);
  assert(comp.name, `Component missing name`);
  assert(comp.version, `Component ${comp.name} missing version`);
  assert(comp['bom-ref'], `Component ${comp.name} missing bom-ref`);
  assert(comp.purl, `Component ${comp.name} missing purl`);
}
console.log(`[PASS] Components Schema: ${sbom.components.length} components validated`);

// 3. Blocked Shamir dependency metadata check
const shamir = sbom.components.find((c) => c.name === 'shamir-secret-sharing');
assert(shamir, 'Blocked shamir-secret-sharing must be registered in SBOM');
assert.strictEqual(shamir.scope, 'excluded', 'Shamir dependency scope must be excluded');
const pvyProp = shamir.properties?.find((p) => p.name === 'muvlk:security-advisory');
assert(pvyProp && pvyProp.value === 'PVY-01-002', 'Shamir component must reference advisory PVY-01-002');
console.log('[PASS] Blocked Shamir Dependency Metadata: Confirmed excluded & flagged PVY-01-002');

// 4. SHA-256 digest check
const hash = crypto.createHash('sha256').update(raw).digest('hex');
console.log(`[INFO] Current SBOM SHA-256: ${hash}`);
assert.strictEqual(
  hash,
  '310b0540b570e15042b8ad1a2d3f310a87e81037fef08a072a6f08df30a24bab',
  'SBOM SHA-256 must match bound hash in AUDIT_SCOPE.md and report'
);
console.log('[PASS] SBOM SHA-256 Cryptographic Binding: Exact match with AUDIT_SCOPE.md');

console.log('\n============================================================');
console.log('CYCLONEDX 1.5 SBOM VALIDATION: ALL CHECKS PASSED');
console.log('============================================================\n');
