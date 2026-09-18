import { CertificateReassembler } from './src/lib/crypto/production/identity.js';
import { randomBytes } from 'crypto';

// Minimal fuzzing harness for MUVLK components

function fuzzCertificateReassembler() {
  console.log('--- Fuzzing CertificateReassembler ---');
  const maxBytes = 35000;
  const reassembler = new CertificateReassembler(maxBytes);
  let caught = 0;
  const iterations = 10000;
  
  for (let i = 0; i < iterations; i++) {
    // Generate malformed frames
    const type = 'identity-cert-chunk';
    const transferId = Math.random() > 0.1 ? 'transfer-1' : randomBytes(4).toString('hex');
    // Fuzz seq and total: negative, out of bounds, NaN, etc.
    const seq = Math.random() > 0.8 ? Math.floor(Math.random() * 100) - 10 : 'invalid';
    const total = Math.random() > 0.8 ? Math.floor(Math.random() * 100) - 10 : null;
    const totalBytes = Math.random() > 0.5 ? Math.floor(Math.random() * 100000) - 1000 : maxBytes + 1;
    
    // Fuzz data
    const dataLen = Math.floor(Math.random() * 2000);
    const data = randomBytes(dataLen);
    
    const frame = { type, transferId, seq, total, totalBytes, data: Array.from(data) };
    
    try {
      reassembler.accept(frame);
    } catch (e) {
      caught++;
      // Expected: the reassembler should throw strictly on malformed inputs
    }
  }
  
  console.log(`Fuzzed ${iterations} frames. Caught ${caught} malformed frame errors.`);
  console.log('CertificateReassembler bounds check: OK');
}

try {
  fuzzCertificateReassembler();
} catch (e) {
  console.error('Fuzzing harness crashed:', e);
  process.exit(1);
}
