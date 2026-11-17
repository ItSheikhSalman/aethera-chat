import { headers } from 'next/headers';
import './globals.css';
import './product.css';
import './portal.css';
export const dynamic = 'force-dynamic';
export const metadata = { metadataBase: new URL('https://muvlk.vercel.app'), title: 'MUVLK | Developer Platform', description: 'Developer accounts, plans and scoped API access for MUVLK integrations' };
export const viewport = { width: 'device-width', initialScale: 1, themeColor: '#f7f8fa' };
export default async function RootLayout({ children }) {
  await headers();
  return <html lang="en"><head><link rel="icon" href="/icon.svg" type="image/svg+xml" /></head><body><a className="p-skip" href="#main-content">Skip to content</a>{children}</body></html>;
}
