// ============================================================
// Argon2id derivation Worker
//
// Keeps the ~1 s vault-key derivation off the main thread so unlocking does
// not freeze the UI (correction #14). Bundled as a real module worker via
// `new Worker(new URL('./argon2Worker.js', import.meta.url), { type: 'module' })`,
// so the noble import resolves through the normal build pipeline.
// ============================================================

import { argon2id } from '@noble/hashes/argon2.js';

self.onmessage = (e) => {
  try {
    const { pwd, salt, m, t, p, dkLen } = e.data;
    const key = argon2id(new Uint8Array(pwd), new Uint8Array(salt), { m, t, p, dkLen });
    // Transfer the buffer so the key is not copied into a lingering clone.
    self.postMessage({ ok: true, key }, [key.buffer]);
  } catch (err) {
    self.postMessage({ ok: false, error: String((err && err.message) || err) });
  }
};
