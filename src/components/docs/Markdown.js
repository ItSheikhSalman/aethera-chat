import Link from 'next/link';
import CodeBlock from './CodeBlock';
export function Inline({ text }) {
  return String(text).split(/(`[^`]+`|\*\*[^*]+\*\*|\[[^\]]+\]\([^)]+\))/g).map((part, index) => {
    if (part.startsWith('`')) return <code key={index}>{part.slice(1, -1)}</code>;
    if (part.startsWith('**')) return <strong key={index}>{part.slice(2, -2)}</strong>;
    const match = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(part);
    if (match && /^(\/|#|https?:\/\/)/.test(match[2]) && !match[2].startsWith('//')) return <Link key={index} href={match[2]}>{match[1]}</Link>;
    return part;
  });
}
export default function Markdown({ blocks }) {
  return blocks.map((block, index) => {
    if (block.type === 'heading') { const Tag = `h${block.level}`; return <Tag key={index} id={block.id}><a href={`#${block.id}`}><Inline text={block.text}/><span className="doc-anchor" aria-hidden="true"> #</span></a></Tag>; }
    if (block.type === 'code') return <CodeBlock key={index} {...block}/>;
    if (block.type === 'table') return <div key={index} className="doc-table-scroll" tabIndex={0} role="region" aria-label={`Reference table: ${block.headers.join(', ')}`}><table><caption className="doc-sr">{block.headers.join(' / ')}</caption><thead><tr>{block.headers.map((cell, i) => <th key={i} scope="col"><Inline text={cell}/></th>)}</tr></thead><tbody>{block.rows.map((row, i) => <tr key={i}>{block.headers.map((_, j) => <td key={j}><Inline text={row[j] || ''}/></td>)}</tr>)}</tbody></table></div>;
    if (block.type === 'list') { const Tag = block.ordered ? 'ol' : 'ul'; return <Tag key={index}>{block.items.map((item, i) => <li key={i}><Inline text={item}/></li>)}</Tag>; }
    return <p key={index}><Inline text={block.text}/></p>;
  });
}
