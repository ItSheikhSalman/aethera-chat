// ============================================================
// Muvlk Best-Effort Memory Sanitizer
// Best-effort cryptographic memory wipe for anti-forensic hardening.
// Overwrites reachable RAM buffers with cryptographic noise,
// bitwise-inverted patterns, and zeros before they are released.
// NOTE: JavaScript cannot guarantee complete zeroization — the GC/JIT
// may copy or retain buffers. This reduces (does not eliminate) exposure
// to cold-boot attacks, heap inspection, and RAM-dump leakage.
// ============================================================

/**
 * Cryptographically sanitize a TypedArray buffer
 * 3-Pass DoD 5220.22-M style in-memory wipe:
 * Pass 1: Cryptographic entropy overwrite (random values)
 * Pass 2: Bitwise inversion (~random)
 * Pass 3: Zero fill (0x00)
 */
export function secureMemoryWipe(bufferOrArray) {
  if (!bufferOrArray) return;

  try {
    let view;
    if (bufferOrArray instanceof Uint8Array) {
      view = bufferOrArray;
    } else if (ArrayBuffer.isView(bufferOrArray)) {
      view = new Uint8Array(bufferOrArray.buffer, bufferOrArray.byteOffset, bufferOrArray.byteLength);
    } else if (bufferOrArray instanceof ArrayBuffer) {
      view = new Uint8Array(bufferOrArray);
    } else {
      return;
    }

    if (view.length === 0) return;

    // Pass 1: Overwrite with cryptographic randomness
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
      // Process in chunks of 65536 bytes (limit for getRandomValues)
      for (let offset = 0; offset < view.length; offset += 65536) {
        const chunkLength = Math.min(65536, view.length - offset);
        const subView = view.subarray(offset, offset + chunkLength);
        crypto.getRandomValues(subView);
      }
    }

    // Pass 2: Invert all bits
    for (let i = 0; i < view.length; i++) {
      view[i] = view[i] ^ 0xff;
    }

    // Pass 3: Zero-fill
    view.fill(0);
  } catch (err) {
    // Fallback: simple zero-fill
    try {
      if (bufferOrArray.fill) bufferOrArray.fill(0);
    } catch {}
  }
}

/**
 * Sanitize an entire session dictionary containing keys, tokens, or plaintext
 */
export function sanitizeSessionRAM(sessionObject) {
  if (!sessionObject || typeof sessionObject !== 'object') return;

  for (const key of Object.keys(sessionObject)) {
    const val = sessionObject[key];
    if (ArrayBuffer.isView(val) || val instanceof ArrayBuffer) {
      secureMemoryWipe(val);
    } else if (typeof val === 'string') {
      // Overwrite string reference
      sessionObject[key] = '';
    } else if (typeof val === 'object' && val !== null) {
      sanitizeSessionRAM(val);
    }
    delete sessionObject[key];
  }
}
