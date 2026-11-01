import DocPage from '@/components/docs/DocPage';
export const metadata = { title: 'Documentation | Muvlk', description: 'Build with Muvlk rooms, the TypeScript SDK and independently controlled text interfaces.', alternates: { canonical: '/docs' }, openGraph: { title: 'Muvlk developer documentation', url: '/docs', description: 'Accurate SDK, control API, storage and security guides.' } };
export default function Documentation() { return <DocPage slug="overview"/>; }
