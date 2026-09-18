import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { execSync } from 'child_process';

console.log('--- Assembling MUVLK Audit Package ---');

const auditDir = path.join(process.cwd(), 'audit_package');
if (!fs.existsSync(auditDir)) fs.mkdirSync(auditDir);

// 1. Gather all cryptographic and security-sensitive files
const targets = [
  'src/lib/crypto/production/identity.js',
  'src/lib/crypto/production/fileTransfer.js',
  'src/lib/securityConstants.js',
  'src/lib/peer.js',
  'src/components/ChatRoom.js',
  'src/middleware.js',
  'services/signaling-server/server.js'
];

const manifest = {};
console.log('Generating SHA-256 hashes for target files...');

for (const target of targets) {
  const filePath = path.join(process.cwd(), target);
  if (fs.existsSync(filePath)) {
    const data = fs.readFileSync(filePath);
    const hash = crypto.createHash('sha256').update(data).digest('hex');
    manifest[target] = hash;
    
    // Copy to audit package
    const destPath = path.join(auditDir, path.basename(target));
    fs.copyFileSync(filePath, destPath);
    console.log(`[OK] ${target} -> ${hash}`);
  } else {
    console.warn(`[WARN] Target missing: ${target}`);
  }
}

// 2. Write Manifest
const manifestPath = path.join(auditDir, 'manifest.json');
fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
console.log(`\nWrote cryptographic manifest to: ${manifestPath}`);

// 3. Zip the package
try {
  const zipPath = path.join(process.cwd(), 'muvlk_audit_package.zip');
  execSync(`tar.exe -a -c -f "${zipPath}" -C "${auditDir}" .`);
  console.log(`\nAudit package successfully assembled: ${zipPath}`);
} catch (e) {
  console.log('\nCould not zip package automatically. Please zip the audit_package directory manually.');
}
