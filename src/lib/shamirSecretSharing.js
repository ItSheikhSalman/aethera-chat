// ============================================================
// Shamir's Secret Sharing Scheme in GF(256) (3-of-5 Threshold)
// Conforming to 2060–2075 Multi-Party Root Key Recovery
// Splits 256-bit offline master key into 5 cryptographic shares.
// Any 3 shares reconstruct the exact key. Any 1 or 2 shares reveal
// mathematically 0 bits of information (Information-Theoretic Security).
// ============================================================

// Galois Field GF(2^8) with Rijndael polynomial 0x11b (x^8 + x^4 + x^3 + x + 1)
const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);

(function initGaloisField() {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) {
      x ^= 0x11b;
    }
  }
  for (let i = 255; i < 512; i++) {
    EXP[i] = EXP[i - 255];
  }
})();

function gfAdd(a, b) {
  return a ^ b;
}

function gfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return EXP[LOG[a] + LOG[b]];
}

function gfDiv(a, b) {
  if (b === 0) throw new Error('Division by zero in GF(256)');
  if (a === 0) return 0;
  return EXP[(LOG[a] - LOG[b] + 255) % 255];
}

/**
 * Split a 256-bit (32-byte) secret into N shares with threshold K
 * Default: 3-of-5 threshold recovery
 */
export function splitSecret(secretBytes, numShares = 5, threshold = 3) {
  if (secretBytes.length !== 32) {
    throw new Error('Secret must be exactly 32 bytes (256 bits)');
  }
  if (threshold > numShares) {
    throw new Error('Threshold cannot exceed total shares');
  }

  // Generate random polynomial coefficients for each byte:
  // P(x) = secret + a1*x + a2*x^2 + ... + a_(k-1)*x^(k-1)
  const coeffs = [];
  for (let b = 0; b < 32; b++) {
    const poly = new Uint8Array(threshold);
    poly[0] = secretBytes[b]; // P(0) = secret byte
    crypto.getRandomValues(poly.subarray(1)); // a_1 ... a_(k-1)
    coeffs.push(poly);
  }

  // Evaluate polynomial at x = 1, 2, ..., numShares
  const shares = [];
  for (let i = 1; i <= numShares; i++) {
    const shareData = new Uint8Array(32);
    for (let b = 0; b < 32; b++) {
      let val = 0;
      let xPower = 1;
      for (let degree = 0; degree < threshold; degree++) {
        val = gfAdd(val, gfMul(coeffs[b][degree], xPower));
        xPower = gfMul(xPower, i);
      }
      shareData[b] = val;
    }

    // Format human-readable armored token: SHARE-{x}-{HEX}
    const hex = Array.from(shareData).map(x => x.toString(16).padStart(2, '0')).join('');
    shares.push({
      x: i,
      data: shareData,
      armored: `MUVLK-SHR-${i}-${threshold}OF${numShares}-${hex}`,
      threshold,
      totalShares: numShares,
    });
  }

  return shares;
}

/**
 * Reconstruct 256-bit secret from K or more shares using Lagrange Interpolation
 */
export function reconstructSecret(shareArray) {
  if (!Array.isArray(shareArray) || shareArray.length < 3) {
    throw new Error('At least 3 valid shares are required to reconstruct root secret');
  }

  // Normalize shares (parse armored strings if provided)
  const parsedShares = shareArray.map((s) => {
    if (typeof s === 'string') {
      const parts = s.trim().split('-');
      if (parts.length >= 4) {
        const x = parseInt(parts[2], 10);
        const hex = parts[parts.length - 1];
        const bytes = new Uint8Array(32);
        for (let i = 0; i < 32; i++) {
          bytes[i] = parseInt(hex.substr(i * 2, 2), 16) || 0;
        }
        return { x, data: bytes };
      }
    }
    return s;
  });

  // Check for unique x values
  const seenX = new Set();
  for (const s of parsedShares) {
    if (seenX.has(s.x)) {
      throw new Error(`Duplicate share detected: Share #${s.x}`);
    }
    seenX.add(s.x);
  }

  const k = parsedShares.length;
  const recoveredSecret = new Uint8Array(32);

  // For each byte position: Lagrange interpolation at x = 0
  for (let b = 0; b < 32; b++) {
    let secretByte = 0;

    for (let j = 0; j < k; j++) {
      const xj = parsedShares[j].x;
      const yj = parsedShares[j].data[b];

      // Calculate Lagrange basis polynomial L_j(0):
      // L_j(0) = Product_{m != j} (0 - x_m) / (x_j - x_m) = Product_{m != j} x_m / (x_j ^ x_m)
      let basis = 1;
      for (let m = 0; m < k; m++) {
        if (m === j) continue;
        const xm = parsedShares[m].x;
        const num = xm;
        const den = gfAdd(xj, xm);
        basis = gfMul(basis, gfDiv(num, den));
      }

      secretByte = gfAdd(secretByte, gfMul(yj, basis));
    }

    recoveredSecret[b] = secretByte;
  }

  return recoveredSecret;
}
