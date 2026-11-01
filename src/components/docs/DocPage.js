import Link from 'next/link';
import content from '@/lib/docs/generated.json';
import { pages } from '@/lib/docs/navigation.mjs';
import { parseMarkdown } from '@/lib/docs/markdown.mjs';
import Markdown from './Markdown';
import TableOfContents from './TableOfContents';
import RequestBuilder from './RequestBuilder';
import ExampleTabs from './ExampleTabs';
export default function DocPage({ slug }) {
  const page = content[slug], blocks = parseMarkdown(page.markdown);
  const index = pages.findIndex(entry => entry.slug === slug), previous = pages[index - 1], next = pages[index + 1];
  return <div className="docs-article-grid"><article className="docs-article"><header className="docs-page-heading"><span className="docs-kicker">{page.group}</span><h1>{page.title}</h1><p>{page.description}</p><span className="docs-source-label">Source-aligned local implementation / unpublished packages</span></header><Markdown blocks={blocks}/>{slug === 'playground' && <RequestBuilder/>}{slug === 'examples' && <ExampleTabs/>}<nav className="docs-pagination" aria-label="Previous and next page">{previous ? <Link href={previous.href}><small>Previous</small>{previous.title}</Link> : <span/>}{next && <Link href={next.href}><small>Next</small>{next.title}</Link>}</nav></article><TableOfContents headings={blocks.filter(block => block.type === 'heading')}/></div>;
}
