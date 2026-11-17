import { notFound, redirect } from 'next/navigation';
import Link from 'next/link';
import { Header } from '@/components/portal/Portal';
import Markdown from '@/components/docs/Markdown';
import { parseMarkdown } from '@/lib/docs/markdown.mjs';
import content from '@/lib/docs/generated.json';
export async function generateMetadata({ params }) { const { slug } = await params; return { title: (content[slug]?.title || 'Documentation') + ' | MUVLK' }; }
export default async function DocumentationPage({ params }) { const { slug } = await params; if (['authentication','rooms','overview','getting-started'].includes(slug)) redirect('/docs'); const page=content[slug]; if (!page) notFound(); return <><Header /><main id="main-content" className="p-docs p-reference"><Link href="/docs">Back to integration docs</Link><h1>{page.title}</h1><p>{page.description}</p><Markdown blocks={parseMarkdown(page.markdown)} /></main></>; }
