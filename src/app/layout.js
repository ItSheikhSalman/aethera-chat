import './globals.css';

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
