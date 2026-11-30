// ==============================================================================
// MUVLK — Content-Security-Policy nonce middleware
//
// Finding MZ-P2-005 (P2): production script-src carried 'unsafe-inline', which
// materially weakens XSS containment. This middleware issues a fresh per-request
// nonce and emits a strict, nonce-based script-src in production. Next.js 15
// automatically stamps this nonce onto its own inline bootstrap/hydration
// scripts when it sees a nonce in the CSP request header, so hydration keeps
// working without 'unsafe-inline'.
//
// Development keeps 'unsafe-eval'/'unsafe-inline' because React Refresh / HMR
// rely on eval; production does NOT.
//
// connect-src, worker-src (blob:) and media-src are preserved so WebRTC,
// Web Workers (Argon2), and blob media continue to function.
// ==============================================================================

import { NextResponse } from 'next/server';

// ==============================================================================
// Best-effort rate limiting (fixed window, per Edge instance).
//
// NOTE: Edge middleware instances are ephemeral and per-region, so this Map is
// NOT a distributed limiter — it blunts single-source bursts/DoS but a hard,
// cluster-wide guarantee needs a shared store (Redis/Upstash). This is the
// honest same caveat as the JSON store. Documented, not hidden.
// ==============================================================================
const RL_WINDOW_MS = 60_000;
const RL_MAX_READ = 120;   // general API reads per IP per minute
const RL_MAX_WRITE = 20;   // key issuance / billing / room create per IP per minute
const rlBuckets = new Map(); // "ip:bucket" -> { count, resetAt }

function clientIp(request) {
  if (process.env.TRUST_PROXY !== '1') return 'local';
  const xff = request.headers.get('x-forwarded-for') || '';
  return (
    xff.split(',')[0].trim() ||
    request.headers.get('x-real-ip') ||
    'unknown'
  );
}

function rateLimit(key, max) {
  const now = Date.now();
  if (rlBuckets.size >= 5000) {
    for (const [id, bucket] of rlBuckets) if (now >= bucket.resetAt) rlBuckets.delete(id);
    if (!rlBuckets.has(key) && rlBuckets.size >= 5000) return { ok: false, remaining: 0, resetAt: now + RL_WINDOW_MS, limit: max };
  }
  let b = rlBuckets.get(key);
  if (!b || now >= b.resetAt) {
    b = { count: 0, resetAt: now + RL_WINDOW_MS };
    rlBuckets.set(key, b);
  }
  b.count += 1;
  // Opportunistic cleanup so the Map can't grow unbounded.
  if (rlBuckets.size > 5000) {
    for (const [k, v] of rlBuckets) if (now >= v.resetAt) rlBuckets.delete(k);
  }
  return {
    ok: b.count <= max,
    remaining: Math.max(0, max - b.count),
    resetAt: b.resetAt,
    limit: max,
  };
}

// Classify the polling budget here. The registry handler authenticates again before reading storage.
function hasRegistryCredential(request) {
  const secret = process.env.MUVLK_INTEGRATION_REGISTRY_SECRET;
  const supplied = request.headers.get('authorization') || '';
  if (!secret || secret.length !== 43 || supplied.length !== 50) return false;
  const expected = 'Bearer ' + secret;
  let difference = 0;
  for (let i = 0; i < expected.length; i++) difference |= supplied.charCodeAt(i) ^ expected.charCodeAt(i);
  return difference === 0;
}

export function middleware(request) {
  const isProd = process.env.NODE_ENV === 'production';
  const pathname = request.nextUrl.pathname;
  const isIntegration = /^\/api\/v1\/integration(\/|$)/.test(pathname);
  const protocol = process.env.TRUST_PROXY === '1' ? request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() || request.nextUrl.protocol.replace(':', '') : request.nextUrl.protocol.replace(':', '');
  if (isProd && protocol !== 'https' && !['localhost', '127.0.0.1', '[::1]'].includes(request.nextUrl.hostname) && /^\/(api|chat|j|developer|console|admin|login|signup)(\/|$)/.test(pathname)) {
    const message = 'HTTPS is required for private sessions and API credentials.';
    return NextResponse.json(isIntegration ? { success: false, error: { code: 'secure_transport_required', message } } : { error: message }, { status: 426, headers: { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } });
  }

  // ---- Rate limiting for the API surface --------------------------------
  if (pathname.startsWith('/api/')) {
    const ip = clientIp(request);
    // Stricter budget for state-changing / credential-issuing endpoints.
    const isAuth = /^\/api\/(auth|portal\/(signup|login|admin\/login))(\/|$)/.test(pathname);
    const isRegistry = pathname === '/api/integration-registry';
    const isSensitive = isAuth || /^\/api\/(portal\/(?:admin\/)?(?:applications|keys)(\/|$)|v1\/keys|v1\/billing\/(checkout|submit|webhook)|keys\/generate|v1\/rooms)/.test(pathname);
    const isPlanApi = /^\/api\/v1\/(account|rooms)(\/|$)/.test(pathname);
    const max = isPlanApi ? 10000 : isSensitive ? RL_MAX_WRITE : RL_MAX_READ;
    // Console traffic must not consume the registry bridge's polling budget.
    const registryBucket = isRegistry && (hasRegistryCredential(request) ? 'registry-poll' : 'registry-public');
    const rl = rateLimit(`${ip}:${registryBucket || (isIntegration ? 'integration' : isAuth ? 'auth' : isSensitive ? 'w' : 'r')}`, max);
    if (!rl.ok) {
      const message = 'Rate limit exceeded - slow down and retry shortly.';
      return new NextResponse(
        JSON.stringify(isIntegration ? { success: false, error: { code: 'rate_limited', message } } : { error: 'Rate limit exceeded — slow down and retry shortly.' }),
        {
          status: 429,
          headers: {
            'Content-Type': 'application/json',
            'Cache-Control': 'no-store',
            'Retry-After': String(Math.max(1, Math.ceil((rl.resetAt - Date.now()) / 1000))),
            'X-RateLimit-Limit': String(rl.limit),
            'X-RateLimit-Remaining': '0',
            'X-RateLimit-Reset': String(Math.ceil(rl.resetAt / 1000)),
          },
        }
      );
    }
  }

  // Embedded widget views (?embed=true) are MEANT to be framed by third-party
  // sites — that is the product. For those we relax frame-ancestors; every
  // other route stays fully un-framable (clickjacking defense).
  const isEmbed =
    pathname.startsWith('/chat/') &&
    request.nextUrl.searchParams.get('embed') === 'true';
  const embedAncestors = process.env.NEXT_PUBLIC_MUVLK_EMBED_ANCESTORS || '*';

  let signalingOrigin = process.env.NEXT_PUBLIC_MUVLK_SIGNALING_ORIGIN || 'wss://muvlk.onrender.com';
  try {
    if (process.env.NEXT_PUBLIC_SIGNALING_URL) signalingOrigin = new URL(process.env.NEXT_PUBLIC_SIGNALING_URL).origin;
  } catch { /* Invalid configuration will be reported by the signaling client. */ }
  // peer.js derives its signaling socket from NEXT_PUBLIC_SIGNALING_URL, else from
  // the app's own host (wss://<host>/v1). If the app and signaling share a host,
  // the configured signalingOrigin above may not match, and the browser blocks the
  // socket. Always allow the app's OWN host over ws/wss so same-host signaling works
  // regardless of which env var is set.
  const host = request.headers.get('host') || '';
  const selfWs = host ? `${!isProd || ['localhost', '127.0.0.1', '[::1]'].includes(request.nextUrl.hostname) ? `ws://${host} ` : ''}wss://${host}` : '';
  const connectSrc = isProd
    ? `'self' ${signalingOrigin} ${selfWs} blob: data:`
    : `'self' ws: wss: http: https: blob: data:`;

  // Per-request nonce (base64). Uses Web Crypto, available in the Edge runtime.
  const nonceBytes = new Uint8Array(16);
  crypto.getRandomValues(nonceBytes);
  let bin = '';
  for (let i = 0; i < nonceBytes.length; i++) bin += String.fromCharCode(nonceBytes[i]);
  const nonce = btoa(bin);

  // MZ-P2-005: production script-src is nonce-based, NO 'unsafe-inline'.
  // 'strict-dynamic' lets Next's nonce'd loader pull in its chunk scripts.
  const scriptSrc = isProd
    ? `'self' 'nonce-${nonce}' 'strict-dynamic'`
    : `'self' 'unsafe-inline' 'unsafe-eval'`;

  const cspDirectives = [
    "default-src 'self'",
    `script-src ${scriptSrc}`,
    // style-src keeps 'unsafe-inline': React/Next inject <style> tags and this
    // is a separate, weaker concern outside MZ-P2-005 (which targets scripts).
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "media-src 'self' data: blob:",
    `connect-src ${connectSrc}`,
    "worker-src 'self' blob:",
    "font-src 'self' data:",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    isEmbed ? `frame-ancestors ${embedAncestors}` : "frame-ancestors 'none'",
    ...(isProd ? ['upgrade-insecure-requests'] : []),
  ].join('; ');

  // Propagate the nonce to Next.js via the request header so it stamps its
  // inline bootstrap scripts, and set the response CSP header.
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('Content-Security-Policy', cspDirectives);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set('Content-Security-Policy', cspDirectives);
  if (/^\/(chat|j|api|developer|console|admin|login|signup)(\/|$)/.test(pathname)) {
    response.headers.set('Cache-Control', 'no-store, max-age=0');
    response.headers.set('Pragma', 'no-cache');
    if (/^\/(admin|api\/portal\/admin)(\/|$)/.test(pathname)) response.headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
  }

  // Additional security headers (P1 browser hardening)
  response.headers.set('X-Content-Type-Options', 'nosniff');
  response.headers.set('Referrer-Policy', 'no-referrer');
  response.headers.set('X-DNS-Prefetch-Control', 'off');
  // Un-framable everywhere EXCEPT the embeddable widget view (which the product
  // is designed to be iframed). frame-ancestors above already scopes this for
  // CSP-aware browsers; X-Frame-Options covers older ones.
  if (!isEmbed) response.headers.set('X-Frame-Options', 'DENY');
  response.headers.set('Cross-Origin-Opener-Policy', 'same-origin');
  response.headers.set('Permissions-Policy', 'camera=(self), microphone=(self), display-capture=(self), geolocation=(), payment=()');

  return response;
}

export const config = {
  // Apply to all routes except static assets and image optimizer, where a
  // per-request nonce is unnecessary and would defeat caching.
  matcher: [
    {
      source: '/((?!_next/static|_next/image|favicon.ico|manifest.json|sdk.js|.well-known).*)',
      missing: [
        { type: 'header', key: 'next-router-prefetch' },
        { type: 'header', key: 'purpose', value: 'prefetch' },
      ],
    },
  ],
};
