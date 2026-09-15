import './globals.css';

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
  title: 'Muvlk | Encrypted P2P Communication',
  description: 'Fully encrypted peer-to-peer chat with video calls, audio calls, and file sharing. No database, no 3rd party — your conversations stay private.',
  keywords: 'encrypted chat, P2P, video call, secure messaging, WebRTC, private chat, muvlk',
  manifest: '/manifest.json',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'Muvlk',
  },
  authors: [{ name: 'Muvlk' }],
  openGraph: {
    title: 'Muvlk | Encrypted P2P Communication',
    description: 'Private, encrypted peer-to-peer chat with video/audio calls and file sharing.',
    url: 'https://muvlk.vercel.app',
    type: 'website',
  },
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: '#07070d',
  viewportFit: 'cover',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <head>
        <link rel="icon" href="/icon.svg" type="image/svg+xml" />
        <link rel="apple-touch-icon" href="/icon.svg" />
        <link rel="manifest" href="/manifest.json" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="theme-color" content="#07070d" />
      </head>
      <body>
        {children}
      </body>
    </html>
  );
}
