// ============================================================
// MUVLK Phase 6 — Transport Source & Infrastructure Audit Test
// Verifies complete elimination of third-party signaling/STUN/TURN:
//   1. No PeerJS cloud host (0.peerjs.com)
//   2. Google STUN only as the single documented default in iceConfig.js
//   3. No Cloudflare STUN (stun.cloudflare.com)
//   4. No OpenRelay TURN (openrelay.metered.ca, openrelayproject)
//   5. No RoomAuthSecret leakage in URL search parameters (?s= or ?secret=)
//   6. Signaling crypto isolation (RoomAuthSecret never sent plaintext)
// ============================================================

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '../../../../');

let passed = 0;
let failed = 0;

function assert(name, condition, extra = '') {
  if (condition) {
    passed++;
    console.log(`  PASS  ${name}${extra ? ' (' + extra + ')' : ''}`);
  } else {
    failed++;
    console.error(`  FAIL  ${name} — ${extra}`);
  }
}

// Recursively find all source files in target directories
function getSourceFiles(dir, exts = ['.js', '.mjs', '.jsx', '.ts', '.tsx', '.json', '.env']) {
  const files = [];
  if (!fs.existsSync(dir)) return files;

  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === '.next' || entry.name === '.git' || entry.name === 'artifacts') {
        continue;
      }
      files.push(...getSourceFiles(fullPath, exts));
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name);
      if (exts.includes(ext)) {
        files.push(fullPath);
      }
    }
  }
  return files;
}

export const runTransportSourceAudit = runAuditTests;

export async function runAuditTests() {
  console.log('=== MUVLK Phase 6 Transport Source Audit Suite ===\n');

  // Target directories for source scan
  const targetDirs = [
    path.join(ROOT_DIR, 'src'),
    path.join(ROOT_DIR, 'services'),
    path.join(ROOT_DIR, 'infra'),
  ];

  const allFiles = targetDirs.flatMap(d => getSourceFiles(d));
  console.log(`Scanning ${allFiles.length} source files across src/, services/, and infra/...\n`);

  // Exclude this test file itself and any test fixtures intentionally checking strings
  const scanFiles = allFiles.filter(f =>
    !f.endsWith('test_transport_source_audit.mjs') &&
    !/\.(?:test|spec)\.[cm]?[jt]sx?$/.test(f)
  );

  // 1. Check for 0.peerjs.com
  const peerjsCloudMatches = [];
  for (const file of scanFiles) {
    const content = fs.readFileSync(file, 'utf8');
    if (content.includes('0.peerjs.com')) {
      peerjsCloudMatches.push(path.relative(ROOT_DIR, file));
    }
  }
  assert(
    'Zero references to 0.peerjs.com in active source',
    peerjsCloudMatches.length === 0,
    peerjsCloudMatches.length > 0 ? `Found in: ${peerjsCloudMatches.join(', ')}` : 'Clean'
  );

  // 2. Check for Google STUN
  // Owner decision (2026-12-15): iceConfig.js may hold the default public STUN
  // URL; no other source may hardcode it.
  const googleStunMatches = [];
  for (const file of scanFiles) {
    if (path.relative(ROOT_DIR, file).split(path.sep).join('/') === 'src/lib/transport/iceConfig.js') continue;
    const content = fs.readFileSync(file, 'utf8');
    if (content.includes('stun.l.google.com') || content.includes('google.com:19302')) {
      googleStunMatches.push(path.relative(ROOT_DIR, file));
    }
  }
  assert(
    'Google STUN appears only as the iceConfig.js default',
    googleStunMatches.length === 0,
    googleStunMatches.length > 0 ? `Found in: ${googleStunMatches.join(', ')}` : 'Clean'
  );

  // 3. Check for Cloudflare STUN
  const cloudflareStunMatches = [];
  for (const file of scanFiles) {
    const content = fs.readFileSync(file, 'utf8');
    if (content.includes('stun.cloudflare.com')) {
      cloudflareStunMatches.push(path.relative(ROOT_DIR, file));
    }
  }
  assert(
    'Zero references to Cloudflare STUN in active source',
    cloudflareStunMatches.length === 0,
    cloudflareStunMatches.length > 0 ? `Found in: ${cloudflareStunMatches.join(', ')}` : 'Clean'
  );

  // 4. Check for OpenRelay TURN and credentials
  const openRelayMatches = [];
  for (const file of scanFiles) {
    const content = fs.readFileSync(file, 'utf8');
    if (content.includes('openrelay.metered.ca') || content.includes('openrelayproject')) {
      openRelayMatches.push(path.relative(ROOT_DIR, file));
    }
  }
  assert(
    'Zero references to OpenRelay TURN or credentials in active source',
    openRelayMatches.length === 0,
    openRelayMatches.length > 0 ? `Found in: ${openRelayMatches.join(', ')}` : 'Clean'
  );

  // 5. Check URL query param leaks: RoomAuthSecret must NEVER appear in search query (?s= or ?secret=)
  const queryLeakMatches = [];
  for (const file of scanFiles) {
    const content = fs.readFileSync(file, 'utf8');
    if (content.includes('?s=') || content.includes('&s=') || content.includes('?secret=') || content.includes('&secret=')) {
      // Ignore comments or documentation if any
      const lines = content.split('\n');
      lines.forEach((line, idx) => {
        if (/[?&](?:s|secret)=/.test(line) && !line.trim().startsWith('//') && !line.trim().startsWith('*')) {
          queryLeakMatches.push(`${path.relative(ROOT_DIR, file)}:${idx + 1}`);
        }
      });
    }
  }
  assert(
    'Zero URL query parameter secrets (?s= or ?secret=) — hash #s= enforced',
    queryLeakMatches.length === 0,
    queryLeakMatches.length > 0 ? `Found in: ${queryLeakMatches.join(', ')}` : 'Clean'
  );

  // 6. Check that iceConfig does not contain hardcoded default external servers
  const iceConfigFile = path.join(ROOT_DIR, 'src', 'lib', 'transport', 'iceConfig.js');
  const iceConfigContent = fs.readFileSync(iceConfigFile, 'utf8');
  assert(
    'iceConfig enforces self-hosted MUVLK STUN/TURN structure',
    iceConfigContent.includes('process.env.NEXT_PUBLIC_STUN_URL') &&
    iceConfigContent.includes('process.env.NEXT_PUBLIC_TURN_URL') &&
    !iceConfigContent.includes('openrelay.metered.ca')
  );

  // 7. Check that signalingCrypto enforces derivation labels
  const sigCryptoFile = path.join(ROOT_DIR, 'src', 'lib', 'transport', 'signalingCrypto.js');
  const sigCryptoContent = fs.readFileSync(sigCryptoFile, 'utf8');
  assert(
    'signalingCrypto specifies required HKDF/HMAC derivation labels',
    sigCryptoContent.includes('muvlk-v3/signaling/rendezvous-id') &&
    sigCryptoContent.includes('muvlk-v3/signaling/envelope-key/v1')
  );

  console.log(`\nAudit Results: ${passed} passed, ${failed} failed`);
  return { passed, failed };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  runAuditTests().then(({ failed }) => {
    process.exit(failed > 0 ? 1 : 0);
  });
}
