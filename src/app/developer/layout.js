import PortalFrame from '@/components/portal/PortalFrame';
export const metadata = { title: 'Developer console | MUVLK', description: 'Manage your developer account, API keys and plan', robots: { index: false, follow: false } };
export default function DeveloperLayout({ children }) { return <PortalFrame>{children}</PortalFrame>; }
