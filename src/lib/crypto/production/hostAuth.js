// ==============================================================================
// MUVLK PROTOCOL V3 - EPHEMERAL HOST AUTHORITY
// Provides cryptographic host authority to prevent sessionStorage role spoofing.
// Uses native WebCrypto ECDSA P-256 for fast, small signatures.
// ==============================================================================

export async function generateHostAuthority() {
  const keyPair = await crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    true,
    ["sign", "verify"]
  );
  const pubKeyBytes = new Uint8Array(await crypto.subtle.exportKey("raw", keyPair.publicKey));
  const pubKeyHex = Array.from(pubKeyBytes).map(b => b.toString(16).padStart(2, '0')).join('');
  const privKeyJwk = await crypto.subtle.exportKey("jwk", keyPair.privateKey);
  return { pubKeyHex, privKeyJwk };
}

export async function importHostPrivateKey(jwk) {
  return await crypto.subtle.importKey(
    "jwk",
    jwk,
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"]
  );
}

export async function importHostPublicKey(hex) {
  if (!hex || hex.length !== 130) throw new Error("Invalid Host Public Key");
  const pubBytes = new Uint8Array(hex.match(/.{1,2}/g).map(byte => parseInt(byte, 16)));
  return await crypto.subtle.importKey(
    "raw",
    pubBytes,
    { name: "ECDSA", namedCurve: "P-256" },
    true,
    ["verify"]
  );
}

/**
 * Canonical, key-order-independent serialization for signing/verifying.
 * `JSON.stringify(obj)` depends on key insertion order, so a signer and verifier
 * that build the payload with different order would disagree. Recursively sort
 * object keys so the signed byte string is deterministic for a given value.
 */
export function canonicalStringify(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(canonicalStringify).join(',') + ']';
  const keys = Object.keys(value).sort();
  return '{' + keys.map(k => JSON.stringify(k) + ':' + canonicalStringify(value[k])).join(',') + '}';
}

export async function signHostCommand(privateKey, payloadObj) {
  const enc = new TextEncoder();
  const signature = await crypto.subtle.sign(
    { name: "ECDSA", hash: { name: "SHA-256" } },
    privateKey,
    enc.encode(canonicalStringify(payloadObj))
  );
  return Array.from(new Uint8Array(signature)).map(b => b.toString(16).padStart(2, '0')).join('');
}

export async function verifyHostCommand(publicKey, payloadObj, signatureHex) {
  const enc = new TextEncoder();
  if (!/^[0-9a-fA-F]+$/.test(signatureHex || '') || signatureHex.length % 2 !== 0) return false;
  const sigBytes = new Uint8Array(signatureHex.match(/.{1,2}/g).map(byte => parseInt(byte, 16)));
  return await crypto.subtle.verify(
    { name: "ECDSA", hash: { name: "SHA-256" } },
    publicKey,
    sigBytes,
    enc.encode(canonicalStringify(payloadObj))
  );
}
