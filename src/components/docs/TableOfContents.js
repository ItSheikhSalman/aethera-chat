'use client';
import { useEffect, useState } from 'react';
export default function TableOfContents({ headings }) {
  const [active, setActive] = useState(headings[0]?.id);
  useEffect(() => {
    let frame;
    function update() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const nodes = headings.filter(h => h.level === 2).map(h => document.getElementById(h.id)).filter(Boolean);
        const current = nodes.filter(node => node.getBoundingClientRect().top <= 160).at(-1) || nodes[0];
        setActive(current?.id);
      });
    }
    update(); window.addEventListener('scroll', update, { passive: true });
    return () => { cancelAnimationFrame(frame); window.removeEventListener('scroll', update); };
  }, [headings]);
  return <aside className="docs-toc"><nav aria-label="On this page"><strong>On this page</strong>{headings.filter(h => h.level === 2).map(heading => <a key={heading.id} href={`#${heading.id}`} aria-current={active === heading.id ? 'location' : undefined}>{heading.text}</a>)}</nav></aside>;
}
