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

export function middleware(request) {
  const isProd = process.env.NODE_ENV === 'production';

  const signalingOrigin =
    process.env.NEXT_PUBLIC_MUVLK_SIGNALING_ORIGIN || 'wss://muvlk.onrender.com';
  // peer.js derives its signaling socket from NEXT_PUBLIC_SIGNALING_URL, else from
  // the app's own host (wss://<host>/v1). If the app and signaling share a host,
  // the configured signalingOrigin above may not match, and the browser blocks the
  // socket. Always allow the app's OWN host over ws/wss so same-host signaling works
  // regardless of which env var is set.
  const host = request.headers.get('host') || '';
  const selfWs = host ? `ws://${host} wss://${host}` : '';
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
    "frame-ancestors 'none'",
    ...(isProd ? ['upgrade-insecure-requests'] : []),
  ].join('; ');

  // Propagate the nonce to Next.js via the request header so it stamps its
  // inline bootstrap scripts, and set the response CSP header.
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('Content-Security-Policy', cspDirectives);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set('Content-Security-Policy', cspDirectives);

  // Additional security headers (P1 browser hardening)
  response.headers.set('X-Content-Type-Options', 'nosniff');
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  response.headers.set('X-Frame-Options', 'DENY');
  response.headers.set('Cross-Origin-Opener-Policy', 'same-origin');
  response.headers.set('Permissions-Policy', 'camera=self, microphone=self, geolocation=(), payment=()');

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
