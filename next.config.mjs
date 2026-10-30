/** @type {import('next').NextConfig} */

// MZ-P2-005: the Content-Security-Policy is now issued per-request by
// src/middleware.js so that production script-src can be nonce-based (no
// 'unsafe-inline'). The static headers below are policy-independent and remain
// here. Do NOT re-add a static CSP here: a second, nonce-less CSP header would
// either conflict with or weaken the middleware's nonce-based policy.
const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'no-referrer' },
  { key: 'Permissions-Policy', value: 'camera=(self), microphone=(self), display-capture=(self), geolocation=()' },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
];

const nextConfig = {
  poweredByHeader: false,
  distDir: process.env.NEXT_DIST_DIR || '.next',
  reactStrictMode: false,
  async headers() {
    return [
      {
        source: '/((?!chat).*)',
        headers: securityHeaders,
      },
      {
        source: '/chat/:path*',
        headers: securityHeaders,
      },
    ];
  },
};

export default nextConfig;

