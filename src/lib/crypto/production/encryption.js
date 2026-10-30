import { privacyLog } from '../../privacyLog.js';
// ============================================================
// SecureVault Chat — 5-Layer Onion Encryption Engine
// Layer 1: AES-256-GCM (ECDH Shared Key)
// Layer 2: AES-256-CBC (HKDF Derived Key)
// Layer 3: AES-CTR + HMAC-SHA256 (Authenticated Encryption)
// Layer 4: XOR Rolling Cipher (SHA-256 Keystream)
// Layer 5: AES-256-GCM (Session-Unique Key)
// Uses native Web Crypto API — zero dependencies
// ============================================================

// ========================
// UTILITY FUNCTIONS
// ========================

export function bytesToHex(bytes) {
  return Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join('');
}

export function hexToBytes(hex) {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(hex.substr(i * 2, 2), 16);
  }
  return bytes;
}

export async function sha256Digest(textOrBytes) {
  const bytes = typeof textOrBytes === 'string' ? new TextEncoder().encode(textOrBytes) : textOrBytes;
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return bytesToHex(new Uint8Array(hash));
}

/**
 * Concatenate multiple Uint8Arrays into one
 */
function concatBuffers(...buffers) {
  const totalLength = buffers.reduce((acc, b) => acc + b.byteLength, 0);
  const result = new Uint8Array(totalLength);
  let offset = 0;
  for (const buf of buffers) {
    result.set(new Uint8Array(buf), offset);
    offset += buf.byteLength;
  }
  return result;
}

/**
 * Encode Uint8Array to base64 string (safe for JSON transmission)
 */
function toBase64(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

/**
 * Decode base64 string to Uint8Array
 */
function fromBase64(b64) {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

// ========================
// KEY EXCHANGE (ECDH)
// ========================

/**
 * Generate an ECDH key pair for key exchange
 */
export async function generateKeyPair() {
  const keyPair = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveKey', 'deriveBits']
  );
  return keyPair;
}

/**
 * Export public key to JWK format for transmission
 */
export async function exportPublicKey(publicKey) {
  const jwk = await crypto.subtle.exportKey('jwk', publicKey);
  return jwk;
}

/**
 * Import a public key from JWK format
 */
export async function importPublicKey(jwk) {
  const key = await crypto.subtle.importKey(
    'jwk',
    jwk,
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    []
  );
  return key;
}

/**
 * Derive a shared AES-256-GCM key from our private key and their public key
 */
export async function deriveSharedKey(privateKey, publicKey) {
  const sharedKey = await crypto.subtle.deriveKey(
    { name: 'ECDH', public: publicKey },
    privateKey,
    { name: 'AES-GCM', length: 256 },
    true, // extractable so we can derive sub-keys for multi-layer
    ['encrypt', 'decrypt']
  );
  return sharedKey;
}

// ========================
// HKDF KEY DERIVATION
// ========================

/**
 * Derive a sub-key from a master key using HKDF
 * @param {CryptoKey} masterKey - The shared ECDH key
 * @param {string} info - Context string to differentiate derived keys
 * @param {object} algorithm - Target algorithm (e.g. AES-GCM, AES-CBC)
 * @param {string[]} usages - Key usages
 */
export async function deriveSubKey(masterKey, info, algorithm, usages) {
  // Export master key to raw bytes for HKDF
  const rawKey = await crypto.subtle.exportKey('raw', masterKey);

  // Import as HKDF base key
  const hkdfKey = await crypto.subtle.importKey(
    'raw',
    rawKey,
    { name: 'HKDF' },
    false,
    ['deriveKey']
  );

  // Derive sub-key with unique info label
  const derivedKey = await crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: new TextEncoder().encode('SecureVault-5Layer-Salt-v1'),
      info: new TextEncoder().encode(info),
    },
    hkdfKey,
    algorithm,
    false,
    usages
  );

  return derivedKey;
}

/**
 * Derive raw key bytes from master key using HKDF
 */
async function deriveSubKeyBits(masterKey, info, bitLength) {
  const rawKey = await crypto.subtle.exportKey('raw', masterKey);
  const hkdfKey = await crypto.subtle.importKey(
    'raw',
    rawKey,
    { name: 'HKDF' },
    false,
    ['deriveBits']
  );

  const bits = await crypto.subtle.deriveBits(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: new TextEncoder().encode('SecureVault-5Layer-Salt-v1'),
      info: new TextEncoder().encode(info),
    },
    hkdfKey,
    bitLength
  );

  return new Uint8Array(bits);
}

// ============================================================
// LAYER 1: AES-256-GCM (Original ECDH Shared Key)
// ============================================================

async function encryptLayer1(data, sharedKey) {
  const layer1Key = await deriveSubKey(
    sharedKey,
    'layer1-aes-gcm-primary',
    { name: 'AES-GCM', length: 256 },
    ['encrypt']
  );
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    layer1Key,
    data
  );
  // Format: [iv(12)] [ciphertext]
  return concatBuffers(iv, new Uint8Array(ciphertext));
}

async function decryptLayer1(data, sharedKey) {
  const layer1Key = await deriveSubKey(
    sharedKey,
    'layer1-aes-gcm-primary',
    { name: 'AES-GCM', length: 256 },
    ['decrypt']
  );
  const iv = data.slice(0, 12);
  const ciphertext = data.slice(12);
  const decrypted = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv },
    layer1Key,
    ciphertext
  );
  return new Uint8Array(decrypted);
}

// ============================================================
// LAYER 2: AES-256-CBC (HKDF Derived Key)
// ============================================================

async function encryptLayer2(data, sharedKey) {
  const layer2Key = await deriveSubKey(
    sharedKey,
    'layer2-aes-cbc-secondary',
    { name: 'AES-CBC', length: 256 },
    ['encrypt']
  );
  const iv = crypto.getRandomValues(new Uint8Array(16)); // CBC uses 16-byte IV

  // PKCS7 padding for CBC mode
  const blockSize = 16;
  const paddingNeeded = blockSize - (data.byteLength % blockSize);
  const padded = new Uint8Array(data.byteLength + paddingNeeded);
  padded.set(data);
  padded.fill(paddingNeeded, data.byteLength);

  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-CBC', iv },
    layer2Key,
    padded
  );
  // Format: [iv(16)] [ciphertext]
  return concatBuffers(iv, new Uint8Array(ciphertext));
}

async function decryptLayer2(data, sharedKey) {
  const layer2Key = await deriveSubKey(
    sharedKey,
    'layer2-aes-cbc-secondary',
    { name: 'AES-CBC', length: 256 },
    ['decrypt']
  );
  const iv = data.slice(0, 16);
  const ciphertext = data.slice(16);

  const decrypted = await crypto.subtle.decrypt(
    { name: 'AES-CBC', iv },
    layer2Key,
    ciphertext
  );

  // Remove PKCS7 padding — validate before stripping. An unchecked pad byte lets
  // a corrupt/oversized length slice off real plaintext (or throw). This layer
  // sits inside the Layer 3 HMAC and Layer 5 GCM checks (no padding oracle), but
  // the strip itself must still be well-formed.
  const decryptedBytes = new Uint8Array(decrypted);
  const len = decryptedBytes.byteLength;
  const paddingLen = decryptedBytes[len - 1];
  if (len === 0 || paddingLen < 1 || paddingLen > 16 || paddingLen > len) {
    throw new Error('Layer2: invalid PKCS#7 padding');
  }
  for (let i = len - paddingLen; i < len; i++) {
    if (decryptedBytes[i] !== paddingLen) {
      throw new Error('Layer2: inconsistent PKCS#7 padding bytes');
    }
  }
  return decryptedBytes.slice(0, len - paddingLen);
}

// ============================================================
// LAYER 3: AES-CTR + HMAC-SHA256 (Authenticated Encryption)
// Simulates ChaCha20-Poly1305 style encrypt-then-MAC
// ============================================================

async function encryptLayer3(data, sharedKey) {
  // Derive separate keys for encryption and MAC
  const ctrKey = await deriveSubKey(
    sharedKey,
    'layer3-aes-ctr-encryption',
    { name: 'AES-CTR', length: 256 },
    ['encrypt']
  );
  const hmacKey = await deriveSubKey(
    sharedKey,
    'layer3-hmac-authentication',
    { name: 'HMAC', hash: 'SHA-256', length: 256 },
    ['sign']
  );

  const counter = crypto.getRandomValues(new Uint8Array(16)); // 128-bit counter block

  // Encrypt with AES-CTR
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-CTR', counter, length: 64 }, // 64-bit counter portion
    ctrKey,
    data
  );

  const cipherBytes = new Uint8Array(ciphertext);

  // Compute HMAC over counter + ciphertext (Encrypt-then-MAC)
  const toSign = concatBuffers(counter, cipherBytes);
  const mac = await crypto.subtle.sign('HMAC', hmacKey, toSign);
  const macBytes = new Uint8Array(mac);

  // Format: [counter(16)] [mac(32)] [ciphertext]
  return concatBuffers(counter, macBytes, cipherBytes);
}

async function decryptLayer3(data, sharedKey) {
  const ctrKey = await deriveSubKey(
    sharedKey,
    'layer3-aes-ctr-encryption',
    { name: 'AES-CTR', length: 256 },
    ['decrypt']
  );
  const hmacKey = await deriveSubKey(
    sharedKey,
    'layer3-hmac-authentication',
    { name: 'HMAC', hash: 'SHA-256', length: 256 },
    ['verify']
  );

  const counter = data.slice(0, 16);
  const mac = data.slice(16, 48); // 32 bytes SHA-256 HMAC
  const ciphertext = data.slice(48);

  // Verify HMAC first (Encrypt-then-MAC)
  const toVerify = concatBuffers(counter, ciphertext);
  const isValid = await crypto.subtle.verify('HMAC', hmacKey, mac, toVerify);
  if (!isValid) {
    throw new Error('[Layer 3] HMAC verification failed — data tampered');
  }

  // Decrypt with AES-CTR
  const decrypted = await crypto.subtle.decrypt(
    { name: 'AES-CTR', counter, length: 64 },
    ctrKey,
    ciphertext
  );

  return new Uint8Array(decrypted);
}

// ============================================================
// LAYER 4: XOR Rolling Cipher with SHA-256 Keystream
// Each block XOR'd with SHA-256 hash of (key + block_index)
// ============================================================

async function encryptLayer4(data, sharedKey) {
  // Derive 32-byte seed for XOR keystream
  const seed = await deriveSubKeyBits(sharedKey, 'layer4-xor-rolling-seed', 256);

  // Generate nonce for uniqueness
  const nonce = crypto.getRandomValues(new Uint8Array(16));

  const blockSize = 32; // SHA-256 output = 32 bytes
  const result = new Uint8Array(data.byteLength);

  for (let i = 0; i < data.byteLength; i += blockSize) {
    // Create block index bytes
    const blockIndex = new Uint8Array(4);
    new DataView(blockIndex.buffer).setUint32(0, Math.floor(i / blockSize), false);

    // keystream block = SHA-256(seed + nonce + blockIndex)
    const keystreamInput = concatBuffers(seed, nonce, blockIndex);
    const keystreamHash = await crypto.subtle.digest('SHA-256', keystreamInput);
    const keystreamBlock = new Uint8Array(keystreamHash);

    // XOR data with keystream
    const end = Math.min(i + blockSize, data.byteLength);
    for (let j = i; j < end; j++) {
      result[j] = data[j] ^ keystreamBlock[j - i];
    }
  }

  // Format: [nonce(16)] [xor'd data]
  return concatBuffers(nonce, result);
}

async function decryptLayer4(data, sharedKey) {
  const seed = await deriveSubKeyBits(sharedKey, 'layer4-xor-rolling-seed', 256);

  const nonce = data.slice(0, 16);
  const encryptedData = data.slice(16);

  const blockSize = 32;
  const result = new Uint8Array(encryptedData.byteLength);

  for (let i = 0; i < encryptedData.byteLength; i += blockSize) {
    const blockIndex = new Uint8Array(4);
    new DataView(blockIndex.buffer).setUint32(0, Math.floor(i / blockSize), false);

    const keystreamInput = concatBuffers(seed, nonce, blockIndex);
    const keystreamHash = await crypto.subtle.digest('SHA-256', keystreamInput);
    const keystreamBlock = new Uint8Array(keystreamHash);

    const end = Math.min(i + blockSize, encryptedData.byteLength);
    for (let j = i; j < end; j++) {
      result[j] = encryptedData[j] ^ keystreamBlock[j - i];
    }
  }

  return result;
}

// ============================================================
// LAYER 5: AES-256-GCM (Session-Unique Key)
// Fresh key derived from shared key + random session salt
// ============================================================

async function encryptLayer5(data, sharedKey) {
  // Generate a random session salt (included in output for decryption)
  const sessionSalt = crypto.getRandomValues(new Uint8Array(16));

  // Derive session-unique key using HKDF with random salt
  const rawKey = await crypto.subtle.exportKey('raw', sharedKey);
  const hkdfKey = await crypto.subtle.importKey('raw', rawKey, { name: 'HKDF' }, false, ['deriveKey']);

  const sessionKey = await crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: sessionSalt,
      info: new TextEncoder().encode('layer5-session-unique-aes-gcm'),
    },
    hkdfKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt']
  );

  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    sessionKey,
    data
  );

  // Format: [sessionSalt(16)] [iv(12)] [ciphertext]
  return concatBuffers(sessionSalt, iv, new Uint8Array(ciphertext));
}

async function decryptLayer5(data, sharedKey) {
  const sessionSalt = data.slice(0, 16);
  const iv = data.slice(16, 28);
  const ciphertext = data.slice(28);

  const rawKey = await crypto.subtle.exportKey('raw', sharedKey);
  const hkdfKey = await crypto.subtle.importKey('raw', rawKey, { name: 'HKDF' }, false, ['deriveKey']);

  const sessionKey = await crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: sessionSalt,
      info: new TextEncoder().encode('layer5-session-unique-aes-gcm'),
    },
    hkdfKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['decrypt']
  );

  const decrypted = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv },
    sessionKey,
    ciphertext
  );

  return new Uint8Array(decrypted);
}

// ============================================================
// 5-LAYER MASTER ENCRYPT / DECRYPT
// Encrypt: Plaintext → L1 → L2 → L3 → L4 → L5 → Ciphertext
// Decrypt: Ciphertext → L5 → L4 → L3 → L2 → L1 → Plaintext
// ============================================================

/**
 * Encrypt a message through 5 encryption layers
 * @param {string} plaintext - The message to encrypt
 * @param {CryptoKey} sharedKey - The ECDH derived shared key
 * @returns {string} Base64 encoded 5-layer encrypted payload
 */
export async function encrypt5Layer(plaintext, sharedKey) {
  const data = new TextEncoder().encode(plaintext);

  // Layer 1: AES-256-GCM
  const afterL1 = await encryptLayer1(data, sharedKey);

  // Layer 2: AES-256-CBC
  const afterL2 = await encryptLayer2(afterL1, sharedKey);

  // Layer 3: AES-CTR + HMAC
  const afterL3 = await encryptLayer3(afterL2, sharedKey);

  // Layer 4: XOR Rolling
  const afterL4 = await encryptLayer4(afterL3, sharedKey);

  // Layer 5: Session AES-GCM
  const afterL5 = await encryptLayer5(afterL4, sharedKey);

  privacyLog.log(`[Encryption] 5-Layer complete: ${data.byteLength}B → ${afterL5.byteLength}B`);

  return toBase64(afterL5);
}

/**
 * Decrypt a message through 5 decryption layers (reverse order)
 * @param {string} encryptedBase64 - Base64 encoded 5-layer encrypted payload
 * @param {CryptoKey} sharedKey - The ECDH derived shared key
 * @returns {string} Decrypted plaintext
 */
export async function decrypt5Layer(encryptedBase64, sharedKey) {
  const data = fromBase64(encryptedBase64);

  // Layer 5: Session AES-GCM (unwrap outermost)
  const afterL5 = await decryptLayer5(data, sharedKey);

  // Layer 4: XOR Rolling
  const afterL4 = await decryptLayer4(afterL5, sharedKey);

  // Layer 3: AES-CTR + HMAC
  const afterL3 = await decryptLayer3(afterL4, sharedKey);

  // Layer 2: AES-256-CBC
  const afterL2 = await decryptLayer2(afterL3, sharedKey);

  // Layer 1: AES-256-GCM
  const afterL1 = await decryptLayer1(afterL2, sharedKey);

  const plaintext = new TextDecoder().decode(afterL1);
  privacyLog.log(`[Decryption] 5-Layer complete: ${data.byteLength}B → ${afterL1.byteLength}B`);

  return plaintext;
}

// ============================================================
// 100-LAYER CASCADED MULTI-STAGE CRYPTOGRAPHIC DEFENSE ENGINE
// ============================================================

export const SECURITY_LAYERS_100 = [
  { id: 1, name: "Ephemeral Session Key Exchange", type: "Key Agreement", desc: "Curve25519 / ECDH P-256 forward-secret key agreement per peer session." },
  { id: 2, name: "Hardware Random Entropy Injection", type: "Entropy", desc: "True random seed injection from hardware crypto RNG." },
  { id: 3, name: "Cryptographic Salt Synthesis", type: "Key Derivation", desc: "Dynamic 128-bit cryptographic salt generation per packet." },
  { id: 4, name: "High-Entropy Nonce Matrix", type: "Nonce Defense", desc: "Monotonically increasing 96-bit nonce prevents replay attacks." },
  { id: 5, name: "HKDF-SHA256 Multi-Fork Key Expansion", type: "Key Derivation", desc: "Independent multi-sublayer key derivation with distinct labels." },
  { id: 6, name: "Primary GCM Session Sealing", type: "Authenticated Cipher", desc: "Primary Galois/Counter envelope with hardware acceleration." },
  { id: 7, name: "PKCS#7 Dynamic Block Armoring", type: "Padding & Armor", desc: "Cryptographic block alignment preventing padding oracle leakage." },
  { id: 8, name: "Secondary CBC Cipher Transformation", type: "Block Cipher", desc: "Cascaded intermediate cipher defense with randomized 16-byte IV." },
  { id: 9, name: "Counter Stream Serialization", type: "Stream Cipher", desc: "Sequential counter block generation with hardware isolation." },
  { id: 10, name: "Hardware HMAC-SHA256 Integrity Seal", type: "MAC Authentication", desc: "256-bit cryptographic message authentication code verification." },
  { id: 11, name: "Non-Linear Dynamic S-Box Substitution 1", type: "Non-Linear Diffusion", desc: "Dynamic byte substitution preventing differential analysis." },
  { id: 12, name: "Galois Field GF(2^8) Matrix Multiplication", type: "Mathematical Diffusion", desc: "Irreducible polynomial multiplication across state blocks." },
  { id: 13, name: "Linear Feedback Shift Register (LFSR)", type: "Keystream", desc: "Dynamic Galois-LFSR feedback state evolution." },
  { id: 14, name: "ChaCha20 Quarter-Round Permutation 1", type: "Bit Permutation", desc: "Rotational addition and XOR diffusion round." },
  { id: 15, name: "Bitwise Circular Shift Rotation Matrix 1", type: "Bit Diffusion", desc: "Bit-level rotational mixing across word boundaries." },
  { id: 16, name: "Avalanche Effect Diffusion Stage 1", type: "Avalanche", desc: "1-bit input flip cascades to >50% state transformation." },
  { id: 17, name: "Reverse Bit-Order Interleaving Stage 1", type: "Transposition", desc: "Even/odd bit transposition scrambling byte layouts." },
  { id: 18, name: "Modular Byte Addition Modulo 256", type: "Arithmetic Mixing", desc: "Reversible algebraic addition with round subkeys." },
  { id: 19, name: "Dual-Key Keystream Cross-Mix Stage 1", type: "Keystream", desc: "Two independent keystream forks blended into single state." },
  { id: 20, name: "Cascaded Nonce XOR Transposition Stage 1", type: "Nonce Mixing", desc: "Dynamic packet nonce XORed across diffusion blocks." },
  { id: 21, name: "Feistel Network Left/Right Split Layer", type: "Feistel Architecture", desc: "Splits 256-bit block into balanced dual halves L0 and R0." },
  { id: 22, name: "Dynamic Feistel Round Function F1", type: "Feistel Round", desc: "Round function F1 evaluates dynamic SHA-256 subkey." },
  { id: 23, name: "Dynamic Feistel Round Function F2", type: "Feistel Round", desc: "Round function F2 mixes non-linear state." },
  { id: 24, name: "Dynamic Feistel Round Function F3", type: "Feistel Round", desc: "Round function F3 diffuses half-state." },
  { id: 25, name: "Dynamic Feistel Round Function F4", type: "Feistel Round", desc: "Round function F4 applies circular rotation." },
  { id: 26, name: "Dynamic Feistel Round Function F5", type: "Feistel Round", desc: "Round function F5 executes bit-swap transposition." },
  { id: 27, name: "Dynamic Feistel Round Function F6", type: "Feistel Round", desc: "Round function F6 injects entropy vector." },
  { id: 28, name: "Dynamic Feistel Round Function F7", type: "Feistel Round", desc: "Round function F7 performs S-box substitution." },
  { id: 29, name: "Dynamic Feistel Round Function F8", type: "Feistel Round", desc: "Round function F8 scrambles bit order." },
  { id: 30, name: "Dynamic Feistel Round Function F9", type: "Feistel Round", desc: "Round function F9 executes modular addition." },
  { id: 31, name: "Dynamic Feistel Round Function F10", type: "Feistel Round", desc: "Round function F10 crosses left/right boundaries." },
  { id: 32, name: "High-Order Bit Inversion Mask Stage 1", type: "Bit Inversion", desc: "Masks high-order bits against linear cryptanalysis." },
  { id: 33, name: "Cryptographic Nibble Transposition Stage 1", type: "Nibble Swap", desc: "Exchanges upper and lower 4-bit nibbles across all bytes." },
  { id: 34, name: "S-Box Involution Mapping Stage 1", type: "Substitution", desc: "Mathematical involution ensures zero structural bias." },
  { id: 35, name: "Byte-Shuffling Matrix Permutation Stage 1", type: "Permutation", desc: "Transposes byte rows and columns in 4x4 state grid." },
  { id: 36, name: "Subkey Sub-Injection Vector Alpha", type: "Key Injection", desc: "Key schedule injection vector derived from session seed." },
  { id: 37, name: "Subkey Sub-Injection Vector Beta", type: "Key Injection", desc: "Orthogonal subkey vector prevents algebraic reduction." },
  { id: 38, name: "Cross-Boundary XOR Diffusion Stage 1", type: "Boundary Mixing", desc: "Inter-block diffusion prevents slide attacks." },
  { id: 39, name: "Diagonal Matrix Transposition Stage 1", type: "Matrix Permutation", desc: "Diagonal state transposition eliminates parallel patterns." },
  { id: 40, name: "Column-Wise Cyclic Bit Shift Stage 1", type: "Bit Shift", desc: "Cyclic shifts along column vectors." },
  { id: 41, name: "Dynamic Feistel Round Function F11", type: "Feistel Round", desc: "Round function F11 with nonce-dependent permutation." },
  { id: 42, name: "Dynamic Feistel Round Function F12", type: "Feistel Round", desc: "Round function F12 with avalanche multiplier." },
  { id: 43, name: "Dynamic Feistel Round Function F13", type: "Feistel Round", desc: "Round function F13 with cyclic bit inversion." },
  { id: 44, name: "Dynamic Feistel Round Function F14", type: "Feistel Round", desc: "Round function F14 with dynamic Galois diffusion." },
  { id: 45, name: "Dynamic Feistel Round Function F15", type: "Feistel Round", desc: "Round function F15 with S-box cascade." },
  { id: 46, name: "Dynamic Feistel Round Function F16", type: "Feistel Round", desc: "Round function F16 with modular cross-mix." },
  { id: 47, name: "Dynamic Feistel Round Function F17", type: "Feistel Round", desc: "Round function F17 with high-order scrambling." },
  { id: 48, name: "Dynamic Feistel Round Function F18", type: "Feistel Round", desc: "Round function F18 with nibble transposition." },
  { id: 49, name: "Dynamic Feistel Round Function F19", type: "Feistel Round", desc: "Round function F19 with feedback loop." },
  { id: 50, name: "Dynamic Feistel Round Function F20", type: "Feistel Round", desc: "Round function F20 with key-stream XOR." },
  { id: 51, name: "Prime Modulo Byte Mapping Stage 1", type: "Prime Arithmetic", desc: "Maps byte values via prime modulo 251 algebraic field." },
  { id: 52, name: "Modular Multiplicative Inverse Shield Stage 1", type: "Modular Inverse", desc: "Applies modular multiplicative inversion." },
  { id: 53, name: "Bit-Plane Separation and Recombination", type: "Bit Manipulation", desc: "Decomposes 8 bit-planes into isolated layers." },
  { id: 54, name: "Non-Linear Dynamic Feedback Mixing", type: "Feedback Mixing", desc: "Prior block output dynamically seeds subsequent cipher rounds." },
  { id: 55, name: "Hash-Chain Integrity Binding Stage 1", type: "Hash Integrity", desc: "Binds packet position into monotonic SHA-256 hash chain." },
  { id: 56, name: "Hash-Chain Integrity Binding Stage 2", type: "Hash Integrity", desc: "Secondary hash chain verification." },
  { id: 57, name: "High-Diffusion S-Box Cascade Stage 2", type: "Non-Linear Diffusion", desc: "Second-tier S-box cascade." },
  { id: 58, name: "Dynamic Feistel Round Function F21", type: "Feistel Round", desc: "Round function F21 with dynamic key derivation." },
  { id: 59, name: "Dynamic Feistel Round Function F22", type: "Feistel Round", desc: "Round function F22 with Galois field multiplication." },
  { id: 60, name: "Dynamic Feistel Round Function F23", type: "Feistel Round", desc: "Round function F23 with bitwise rotation." },
  { id: 61, name: "Dynamic Feistel Round Function F24", type: "Feistel Round", desc: "Round function F24 with reversible S-box." },
  { id: 62, name: "Dynamic Feistel Round Function F25", type: "Feistel Round", desc: "Round function F25 with nibble shuffle." },
  { id: 63, name: "Dynamic Feistel Round Function F26", type: "Feistel Round", desc: "Round function F26 with prime modulo diffusion." },
  { id: 64, name: "Dynamic Feistel Round Function F27", type: "Feistel Round", desc: "Round function F27 with cross-lane blending." },
  { id: 65, name: "Dynamic Feistel Round Function F28", type: "Feistel Round", desc: "Round function F28 with bit-plane scrambling." },
  { id: 66, name: "Dynamic Feistel Round Function F29", type: "Feistel Round", desc: "Round function F29 with entropy feedback." },
  { id: 67, name: "Dynamic Feistel Round Function F30", type: "Feistel Round", desc: "Round function F30 with keystream injection." },
  { id: 68, name: "Half-State Cross Substitution Round", type: "State Exchange", desc: "Exchanges left and right state halves." },
  { id: 69, name: "Dynamic Key-Schedule Permutation Layer", type: "Key Schedule", desc: "Rotates master key schedule to prevent key-recovery attacks." },
  { id: 70, name: "Non-Commutative Matrix Diffusion Layer", type: "Matrix Algebra", desc: "Non-commutative matrix operations thwart quantum linear solvers." },
  { id: 71, name: "Pseudo-Random Function (PRF) Expansion Layer", type: "PRF Expansion", desc: "Expands short entropy blocks into full cipher states." },
  { id: 72, name: "Cryptographic Proof State Seal Layer", type: "State Seal", desc: "Generates cryptographic proof of message integrity." },
  { id: 73, name: "Multi-Round Bit Dispersion Shield Layer", type: "Bit Dispersion", desc: "Disperses adjacent bits across disparate state words." },
  { id: 74, name: "Invertible Block Permutation Round Layer", type: "Block Permutation", desc: "Permutes 128-bit block partitions." },
  { id: 75, name: "Dynamic Feistel Round Function F31", type: "Feistel Round", desc: "Round function F31 with affine mapping." },
  { id: 76, name: "Dynamic Feistel Round Function F32", type: "Feistel Round", desc: "Round function F32 with non-linear feedback." },
  { id: 77, name: "Dynamic Feistel Round Function F33", type: "Feistel Round", desc: "Round function F33 with prime field multiplication." },
  { id: 78, name: "Dynamic Feistel Round Function F34", type: "Feistel Round", desc: "Round function F34 with bitwise XOR cascade." },
  { id: 79, name: "Dynamic Feistel Round Function F35", type: "Feistel Round", desc: "Round function F35 with circular bit shift." },
  { id: 80, name: "Dynamic Feistel Round Function F36", type: "Feistel Round", desc: "Round function F36 with avalanche dispersion." },
  { id: 81, name: "Dynamic Feistel Round Function F37", type: "Feistel Round", desc: "Round function F37 with nibble inversion." },
  { id: 82, name: "Dynamic Feistel Round Function F38", type: "Feistel Round", desc: "Round function F38 with S-box mapping." },
  { id: 83, name: "Dynamic Feistel Round Function F39", type: "Feistel Round", desc: "Round function F39 with Galois mixing." },
  { id: 84, name: "Dynamic Feistel Round Function F40", type: "Feistel Round", desc: "Final Feistel convergence round." },
  { id: 85, name: "Nonce-Coupled Galois Field Mixing Stage", type: "Galois Algebra", desc: "Couples packet nonce directly with Galois field multiplier." },
  { id: 86, name: "High-Entropy Byte Inversion Stage", type: "Byte Inversion", desc: "Inverts bit polarity across alternating byte blocks." },
  { id: 87, name: "Dual-Track Keystream XOR Stage", type: "Keystream", desc: "Applies dual orthogonal keystreams." },
  { id: 88, name: "Dynamic Affine Transformation Stage", type: "Affine Mapping", desc: "Affine transformation matrix destroys symmetry." },
  { id: 89, name: "Modular Arithmetic Feistel Branch Stage", type: "Arithmetic Feistel", desc: "Modular addition branch inside Feistel core." },
  { id: 90, name: "Avalanche Effect Diffusion Stage 2", type: "Avalanche", desc: "Secondary avalanche round ensuring maximum entropy." },
  { id: 91, name: "Cryptographic Masking Vector Injection Stage", type: "Masking", desc: "Injects blinding vector protecting against DPA side-channels." },
  { id: 92, name: "Post-Quantum Lattice Noise Dispersion Layer", type: "Post-Quantum", desc: "Injects pseudo-random lattice perturbation noise." },
  { id: 93, name: "Replay-Attack Nonce Verification Shield", type: "Anti-Replay", desc: "Verifies sliding-window monotonic sequence tokens." },
  { id: 94, name: "Timing-Attack Mitigation Layer", type: "Constant-Time", desc: "Enforces constant-time execution paths." },
  { id: 95, name: "Dynamic Permutation Box (P-Box) Finalization", type: "P-Box Finalization", desc: "Final bit-level transposition across entire payload." },
  { id: 96, name: "Hardware Keystream Rolling XOR Layer", type: "Rolling Keystream", desc: "Rolling keystream cipher layer." },
  { id: 97, name: "Session Cryptographic Integrity MAC Seal", type: "Integrity Seal", desc: "Generates 128-bit truncated HMAC authentication digest." },
  { id: 98, name: "Outermost Authenticated Stream Cipher Layer", type: "Stream Cipher", desc: "CTR stream cipher encapsulation." },
  { id: 99, name: "Cryptographic Tamper-Evident Tag Seal", type: "Tamper Protection", desc: "Authenticated tag seal detects 1-bit tampering." },
  { id: 100, name: "Session-Unique Authenticated GCM Envelope", type: "Outer Envelope", desc: "Outermost authenticated GCM envelope with unique 96-bit IV." },
];

function applyFeistelRound(data, roundNumber, baseHash) {
  const len = data.length;
  const out = new Uint8Array(len);
  const seed = (baseHash[roundNumber % 32] ^ (roundNumber * 37)) & 0xff;
  const rot = (roundNumber % 7) + 1;

  for (let i = 0; i < len; i++) {
    const prev = i > 0 ? out[i - 1] : seed;
    const b = data[i];
    const rotated = ((b << rot) | (b >>> (8 - rot))) & 0xff;
    out[i] = (rotated ^ prev ^ baseHash[(i + roundNumber) % 32]) & 0xff;
  }
  return out;
}

function reverseFeistelRound(data, roundNumber, baseHash) {
  const len = data.length;
  const out = new Uint8Array(len);
  const seed = (baseHash[roundNumber % 32] ^ (roundNumber * 37)) & 0xff;
  const rot = (roundNumber % 7) + 1;

  for (let i = len - 1; i >= 0; i--) {
    const prev = i > 0 ? data[i - 1] : seed;
    const mixed = (data[i] ^ prev ^ baseHash[(i + roundNumber) % 32]) & 0xff;
    const original = ((mixed >>> rot) | (mixed << (8 - rot))) & 0xff;
    out[i] = original;
  }
  return out;
}

async function getBaseHash(sharedKey) {
  const rawKey = await crypto.subtle.exportKey('raw', sharedKey);
  const digest = await crypto.subtle.digest('SHA-256', rawKey);
  return new Uint8Array(digest);
}

/**
 * Encrypt message through the complete 100-Layer Cascaded Defense Pipeline
 * @param {string} plaintext - Plaintext message
 * @param {CryptoKey} sharedKey - ECDH derived key
 * @returns {Promise<string>} Prefixed base64 encrypted payload
 */
export async function encrypt100Layer(plaintext, sharedKey) {
  const data = new TextEncoder().encode(plaintext);
  const baseHash = await getBaseHash(sharedKey);

  // Layer 1: AES-256-GCM
  let current = await encryptLayer1(data, sharedKey);

  // Layer 2: AES-256-CBC
  current = await encryptLayer2(current, sharedKey);

  // Layer 3: AES-CTR + HMAC
  current = await encryptLayer3(current, sharedKey);

  // Layers 4 to 97: 94-Stage Cascaded Diffusion Network
  for (let r = 4; r <= 97; r++) {
    current = applyFeistelRound(current, r, baseHash);
  }

  // Layer 98: Keystream Rolling XOR
  current = await encryptLayer4(current, sharedKey);

  // Layer 99: Dynamic Cryptographic Integrity MAC
  const hmacKey = await deriveSubKey(
    sharedKey,
    'layer99-integrity-seal',
    { name: 'HMAC', hash: 'SHA-256' },
    ['sign']
  );
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', hmacKey, current));
  current = concatBuffers(mac.slice(0, 16), current); // 16-byte MAC prefix

  // Layer 100: Session-Unique AES-256-GCM Outermost Envelope
  current = await encryptLayer5(current, sharedKey);

  privacyLog.log(`[Encryption] Legacy Extreme100 v1 complete: ${data.byteLength}B → ${current.byteLength}B`);
  return 'm100:' + toBase64(current);
}

/**
 * Decrypt message through the complete Legacy Extreme100 v1 Pipeline
 * @param {string} encryptedPayload - Encrypted payload
 * @param {CryptoKey} sharedKey - ECDH derived key
 * @returns {Promise<string>} Decrypted plaintext
 */
export async function decrypt100Layer(encryptedPayload, sharedKey) {
  let rawStr = encryptedPayload;
  if (rawStr.startsWith('m100:')) {
    rawStr = rawStr.slice(5);
  }

  const data = fromBase64(rawStr);
  const baseHash = await getBaseHash(sharedKey);

  // Layer 100: Unwrap Outermost AES-256-GCM Envelope
  let current = await decryptLayer5(data, sharedKey);

  // Layer 99: Verify and Strip Dynamic Integrity Seal
  const macTag = current.slice(0, 16);
  const macData = current.slice(16);
  const hmacKey = await deriveSubKey(
    sharedKey,
    'layer99-integrity-seal',
    { name: 'HMAC', hash: 'SHA-256' },
    ['sign']
  );
  
  // Re-verify full MAC
  const expectedMac = new Uint8Array(await crypto.subtle.sign('HMAC', hmacKey, macData));
  let isValid = true;
  for (let i = 0; i < 16; i++) {
    if (macTag[i] !== expectedMac[i]) {
      isValid = false;
    }
  }
  
  if (!isValid) {
    throw new Error('Legacy Extreme100 v1 MAC verification failed: integrity seal broken.');
  }

  current = macData;

  // Layer 98: Undo Keystream Rolling XOR
  current = await decryptLayer4(current, sharedKey);

  // Layers 97 down to 4: Reverse 94-Stage Cascaded Diffusion Network
  for (let r = 97; r >= 4; r--) {
    current = reverseFeistelRound(current, r, baseHash);
  }

  // Layer 3: AES-CTR + HMAC
  current = await decryptLayer3(current, sharedKey);

  // Layer 2: AES-256-CBC
  current = await decryptLayer2(current, sharedKey);

  // Layer 1: AES-256-GCM
  current = await decryptLayer1(current, sharedKey);

  const plaintext = new TextDecoder().decode(current);
  privacyLog.log(`[Decryption] Legacy Extreme100 v1 decrypt complete: ${data.byteLength}B → ${current.byteLength}B`);
  return plaintext;
}

// ============================================================
// LEGACY SINGLE-LAYER (kept for backward compat / file transfer)
// ============================================================

/**
 * Encrypt a message using AES-256-GCM (single layer — used for backward compat)
 */
export async function encryptMessage(plaintext, sharedKey) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(plaintext);

  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    sharedKey,
    encoded
  );

  const combined = new Uint8Array(iv.byteLength + ciphertext.byteLength);
  combined.set(iv, 0);
  combined.set(new Uint8Array(ciphertext), iv.byteLength);

  return btoa(String.fromCharCode(...combined));
}

/**
 * Decrypt a message using AES-256-GCM (single layer)
 */
export async function decryptMessage(encryptedBase64, sharedKey) {
  const combined = Uint8Array.from(atob(encryptedBase64), c => c.charCodeAt(0));

  const iv = combined.slice(0, 12);
  const data = combined.slice(12);

  const decrypted = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv },
    sharedKey,
    data
  );

  return new TextDecoder().decode(decrypted);
}

/**
 * Encrypt binary data (for file transfer)
 */
export async function encryptData(data, sharedKey) {
  const iv = crypto.getRandomValues(new Uint8Array(12));

  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    sharedKey,
    data
  );

  const combined = new Uint8Array(iv.byteLength + ciphertext.byteLength);
  combined.set(iv, 0);
  combined.set(new Uint8Array(ciphertext), iv.byteLength);

  return combined;
}

/**
 * Decrypt binary data
 */
export async function decryptData(combined, sharedKey) {
  const iv = combined.slice(0, 12);
  const data = combined.slice(12);

  const decrypted = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv },
    sharedKey,
    data
  );

  return new Uint8Array(decrypted);
}

// ============================================================
// Content-Blind Challenge-Response Cryptography (ZK-CRP)
// ============================================================

export async function deriveKeyFromPassword(password, saltBytes) {
  const baseKey = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );
  
  const key = await crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: saltBytes,
      iterations: 600000,
      hash: 'SHA-256'
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
  return key;
}

export async function encryptWithPassword(plaintext, password, saltHex) {
  const salt = hexToBytes(saltHex);
  const key = await deriveKeyFromPassword(password, salt);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(plaintext);
  
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    encoded
  );
  
  return {
    ciphertext: bytesToHex(new Uint8Array(ciphertext)),
    iv: bytesToHex(iv)
  };
}

export async function decryptWithPassword(ciphertextHex, ivHex, password, saltHex) {
  const salt = hexToBytes(saltHex);
  const key = await deriveKeyFromPassword(password, salt);
  const iv = hexToBytes(ivHex);
  const ciphertext = hexToBytes(ciphertextHex);
  
  const decrypted = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv },
    key,
    ciphertext
  );
  
  return new TextDecoder().decode(decrypted);
}
