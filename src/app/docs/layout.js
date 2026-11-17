import DocsShell from '@/components/docs/DocsShell';
import content from '@/lib/docs/generated.json';
import { parseMarkdown } from '@/lib/docs/markdown.mjs';
import './docs.css';
const searchIndex = Object.values(content).flatMap(page => {
  const blocks = parseMarkdown(page.markdown), entries = [{ title: page.title, href: page.href, description: page.description, search: (page.title + ' ' + page.description).toLowerCase() }];
  for (let index = 0; index < blocks.length; index++) {
    const block = blocks[index];
    if (block.type !== 'heading' || block.level !== 2) continue;
    const summary = blocks.slice(index + 1, index + 4).filter(item => item.type === 'paragraph').map(item => item.text).join(' ').slice(0, 320);
    entries.push({ title: page.title + ' / ' + block.text, href: page.href + '#' + block.id, description: summary.slice(0, 150), search: (page.title + ' ' + block.text + ' ' + summary).toLowerCase() });
  }
  return entries;
});
export default function DocsLayout({ children }) { return <DocsShell searchIndex={searchIndex}>{children}</DocsShell>; }
