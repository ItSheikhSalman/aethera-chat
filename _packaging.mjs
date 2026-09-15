// TRANSIENT packaging step for MZ-P2-001 (deleted at end of window).
// Atomically moves shamir-secret-sharing from dependencies -> devDependencies
// in package.json. Idempotent: safe to re-run. Does NOT touch package-lock.json
// (npm install reconciles that). Preserves exact pin "0.0.4".
import { readFileSync, writeFileSync } from 'node:fs';

const PKG = 'package.json';
const DEP = 'shamir-secret-sharing';
const raw = readFileSync(PKG, 'utf8');
const pkg = JSON.parse(raw);

pkg.dependencies = pkg.dependencies || {};
pkg.devDependencies = pkg.devDependencies || {};

if (pkg.dependencies[DEP] !== undefined) {
  const ver = pkg.dependencies[DEP];
  delete pkg.dependencies[DEP];
  pkg.devDependencies[DEP] = ver;
  // keep devDependencies key-sorted for a stable diff
  pkg.devDependencies = Object.fromEntries(Object.entries(pkg.devDependencies).sort());
  writeFileSync(PKG, JSON.stringify(pkg, null, 2) + '\n');
  console.log(`MOVED ${DEP}@${ver} : dependencies -> devDependencies`);
} else if (pkg.devDependencies[DEP] !== undefined) {
  console.log(`ALREADY_MOVED ${DEP}@${pkg.devDependencies[DEP]} in devDependencies`);
} else {
  console.log(`NOT_FOUND ${DEP} in package.json`);
}

console.log('dependencies:', JSON.stringify(pkg.dependencies));
console.log('devDependencies:', JSON.stringify(pkg.devDependencies));
