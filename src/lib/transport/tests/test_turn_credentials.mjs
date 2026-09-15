// ============================================================
// MUVLK Phase 6 — TURN Credential Generation & Rate Limiting Tests
// Verifies:
//   1. Coturn REST-style HMAC-SHA1 format (timestamp:identifier)
//   2. Expiration accuracy & TTL enforcement
//   3. Verification of HMAC signature
//   4. Rate limiting per socket & per IP
//   5. Active WebSocket binding (Correction #8)
//   6. Shared secret confidentiality (never leaked in return value)
// ============================================================

import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const {
  generateTurnCredentials,
  TurnCredentialRateLimiter,
} = require('../../../../services/signaling-server/turnCredentials.js');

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

export async function runTurnCredentialTests() {
  console.log('=== MUVLK Phase 6 TURN Credential Suite ===\n');

  const TURN_HOST = 'turn.test.muvlk.internal';
  const SHARED_SECRET = 'd41d8cd98f00b204e9800998ecf8427e0123456789abcdef';
  const REALM = 'test.muvlk.internal';
  const PEER_ID_HEX = 'a1b2c3d4e5f60718293a4b5c6d7e8f90';
  const TTL_SECONDS = 3600;

  // 1. Format and content verification
  const creds = generateTurnCredentials(TURN_HOST, SHARED_SECRET, TTL_SECONDS, REALM, PEER_ID_HEX);

  assert('Credentials object contains all required properties',
    creds.username && creds.credential && creds.urls && creds.expiresAt && creds.realm);

  assert('Realm matches configuration', creds.realm === REALM);

  const [expiryStr, idInUser] = creds.username.split(':');
  const expiryNum = parseInt(expiryStr, 10);
  const nowSec = Math.floor(Date.now() / 1000);

  assert('Username contains future UNIX timestamp', expiryNum >= nowSec + TTL_SECONDS - 5 && expiryNum <= nowSec + TTL_SECONDS + 5);
  assert('Username contains peer transport ID', idInUser === PEER_ID_HEX);

  // Verify HMAC-SHA1 signature matches expected
  const expectedHmac = crypto
    .createHmac('sha1', SHARED_SECRET)
    .update(creds.username)
    .digest('base64');
  assert('Credential HMAC-SHA1 signature matches coturn specification', creds.credential === expectedHmac);

  // Check URL list
  assert('URLs include STUN, TURN UDP, TURN TCP, and TURNS TLS',
    creds.urls.some(u => u.startsWith('stun:')) &&
    creds.urls.some(u => u.includes('transport=udp')) &&
    creds.urls.some(u => u.includes('transport=tcp')) &&
    creds.urls.some(u => u.startsWith('turns:'))
  );

  // Check secret secrecy: shared secret must NOT appear anywhere in creds object
  const serialized = JSON.stringify(creds);
  assert('Shared secret is NEVER exposed in the credential payload', !serialized.includes(SHARED_SECRET));

  // 2. Mock WebSocket for Rate Limiting tests
  const mockWsActive = { readyState: 1 };
  const mockWsClosed = { readyState: 3 };

  const limiter = new TurnCredentialRateLimiter({
    maxPerSocket: 3,
    maxPerIpPerMinute: 5,
  });

  // Correction #8: Closed socket rejected
  const closedCheck = limiter.checkAllowed(mockWsClosed, '192.168.1.50');
  assert('Closed WebSocket session is rejected (Correction #8)', !closedCheck.allowed);

  const nullWsCheck = limiter.checkAllowed(null, '192.168.1.50');
  assert('Null WebSocket session is rejected', !nullWsCheck.allowed);

  // Active socket allowed up to maxPerSocket
  const ip = '10.0.0.42';
  for (let i = 1; i <= 3; i++) {
    const check = limiter.checkAllowed(mockWsActive, ip);
    assert(`Socket issuance #${i} is allowed`, check.allowed);
    limiter.recordIssuance(mockWsActive, ip);
  }

  // 4th request on same socket rejected
  const overSocketCheck = limiter.checkAllowed(mockWsActive, ip);
  assert('Exceeding per-socket credential limit is blocked', !overSocketCheck.allowed);

  // Different socket, same IP (allowed until per-IP limit of 5 reached)
  const mockWs2 = { readyState: 1 };
  const ws2Check1 = limiter.checkAllowed(mockWs2, ip);
  assert('Second socket from same IP allowed before IP limit', ws2Check1.allowed);
  limiter.recordIssuance(mockWs2, ip); // total 4 for ip

  const ws2Check2 = limiter.checkAllowed(mockWs2, ip);
  assert('Fifth issuance for IP allowed', ws2Check2.allowed);
  limiter.recordIssuance(mockWs2, ip); // total 5 for ip

  // 6th request for same IP rejected
  const mockWs3 = { readyState: 1 };
  const ipOverCheck = limiter.checkAllowed(mockWs3, ip);
  assert('Exceeding per-IP credential rate limit is blocked', !ipOverCheck.allowed);

  // Different IP is still allowed
  const mockWsDifferentIp = { readyState: 1 };
  const diffIpCheck = limiter.checkAllowed(mockWsDifferentIp, '10.0.0.99');
  assert('Request from unaffected IP is allowed', diffIpCheck.allowed);

  console.log(`\nTURN Credential Results: ${passed} passed, ${failed} failed`);
  return { passed, failed };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  runTurnCredentialTests().then(({ failed }) => {
    process.exit(failed > 0 ? 1 : 0);
  });
}
