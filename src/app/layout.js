import './globals.css';

export const metadata = {
  title: 'Aethera | Encrypted P2P Communication',
  description: 'Fully encrypted peer-to-peer chat with video calls, audio calls, and file sharing. No database, no 3rd party — your conversations stay private.',
  keywords: 'encrypted chat, P2P, video call, secure messaging, WebRTC, private chat',
  authors: [{ name: 'Aethera' }],
  openGraph: {
    title: 'Aethera | Encrypted P2P Communication',
    description: 'Private, encrypted peer-to-peer chat with video/audio calls and file sharing.',
    type: 'website',
  },
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: '#09090b',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <head>
        <link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23fafafa' stroke-width='2'><circle cx='12' cy='12' r='10'/><path d='M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z'/><path d='M2 12h20'/></svg>" />
      </head>
      <body>
        <div className="bg-gradient" />
        {children}
      </body>
    </html>
  );
}
