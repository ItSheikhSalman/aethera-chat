import './globals.css';
import './product.css';
import './developer.css';
import './workspace.css';
import './design-system.css';
import './design.css';
import { headers } from 'next/headers';

// MZ-P2-005 (static-route CSP hydration): force per-request (dynamic) rendering
// for the entire App Router segment tree. The CSP nonce is minted per request by
// src/middleware.js and injected on the incoming request's Content-Security-Policy
// header; Next.js only reads that nonce and stamps it onto framework/bootstrap
// <script> tags when a route is rendered dynamically. Statically prerendered
// routes (/, /chat, /console, /docs, /status) are built once with no request in
// scope, so their scripts carry no nonce and Chromium's strict-dynamic CSP blocks
// them (hydration never runs). Declaring force-dynamic here makes every route
// render at request time so the nonce propagates to all emitted scripts. This does
// NOT weaken CSP, add 'unsafe-inline', or change client behavior — the app is
// database-free P2P, so per-request rendering has negligible cost, and the dynamic
// /chat/[roomId] route already proves this path hydrates cleanly.
export const dynamic = 'force-dynamic';

export const metadata = {
  metadataBase: new URL('https://muvlk.vercel.app'),
  title: 'MUVLK — Private Peer-to-Peer Encrypted Communication',
  description: 'Session-based encrypted chat, files and calls over native WebRTC. Optional developer SDK and isolated text interface have distinct security boundaries.',
  keywords: 'encrypted communication, P2P, WebRTC, post-quantum, ML-KEM, private chat, secure video, MUVLK',
  manifest: '/manifest.json',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'MUVLK',
  },
  authors: [{ name: 'MUVLK' }],
  openGraph: {
    title: 'MUVLK — Private Peer-to-Peer Encrypted Communication',
    description: 'Session-based encrypted chat, files and calls over native WebRTC. Optional developer SDK and isolated text interface have distinct security boundaries.',
    url: 'https://muvlk.vercel.app',
    type: 'website',
  },
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  // maximumScale/userScalable intentionally left unset so users can pinch-zoom
  // (WCAG 2.1 SC 1.4.4 — never disable zoom). Do not re-add them.
  themeColor: '#fafaf9',
  viewportFit: 'cover',
  interactiveWidget: 'resizes-content',
};

export default async function RootLayout({ children }) {
  // Read the per-request CSP nonce (minted in src/middleware.js) so the no-flash
  // theme script is allowed under the strict nonce-based script-src. Without the
  // nonce the inline script would be blocked and the page would flash the wrong
  // theme on first paint.
  const nonce = (await headers()).get('x-nonce') || '';

  // No-flash theme init: resolve the theme BEFORE first paint from
  // Use an explicit saved choice, otherwise the light product theme.
  // so [data-theme] is correct before any CSS is applied. Mirrors the runtime
  // logic in components/ThemeToggle.js.
  const themeInit = `(function(){try{var t=localStorage.getItem('muvlk-theme');if(t!=='light'&&t!=='dark')t='light';document.documentElement.setAttribute('data-theme',t);var m=document.querySelector('meta[name="theme-color"]');if(m)m.setAttribute('content',t==='light'?'#fafaf9':'#191918');}catch(e){document.documentElement.setAttribute('data-theme','light');}})();`;

  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="icon" href="/icon.svg" type="image/svg+xml" />
        <link rel="apple-touch-icon" href="/icon.svg" />
        <link rel="manifest" href="/manifest.json" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="theme-color" content="#fafaf9" />
        <script nonce={nonce} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: themeInit }} />
      </head>
      <body>
        {children}
      </body>
    </html>
  );
}
