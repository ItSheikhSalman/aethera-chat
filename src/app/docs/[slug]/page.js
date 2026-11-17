import { notFound } from 'next/navigation';
import { pages } from '@/lib/docs/navigation.mjs';
import DocPage from '@/components/docs/DocPage';
export async function generateMetadata({ params }) {
  const { slug } = await params, page = pages.find(p => p.slug === slug);
  if (!page || slug === 'overview') return { title: 'Documentation not found | Muvlk' };
  return { title: `${page.title} | Muvlk docs`, description: page.description, alternates: { canonical: page.href }, openGraph: { title: `${page.title} | Muvlk docs`, description: page.description, url: page.href } };
}
export default async function DocumentationPage({ params }) {
  const { slug } = await params;
  if (slug === 'overview' || !pages.some(page => page.slug === slug)) notFound();
  return <DocPage slug={slug}/>;
}
