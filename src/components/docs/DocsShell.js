'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import AppNav from '../AppNav';
import { docsVersion, navigation, legacyAnchors, pages } from '@/lib/docs/navigation.mjs';

export default function DocsShell({ children, searchIndex }) {
  const pathname = usePathname(), router = useRouter();
  const [query, setQuery] = useState(''), [open, setOpen] = useState(false);
  const search = useRef(null);
  useEffect(() => { setOpen(false); setQuery(''); }, [pathname]);
  useEffect(() => {
    function shortcut(event) {
      if ((event.ctrlKey || event.metaKey) && event.key === 'k') { event.preventDefault(); search.current?.focus(); }
      if (event.key === 'Escape') { setOpen(false); setQuery(''); }
    }
    function oldLink() { if (location.pathname === '/docs') { const to = legacyAnchors[location.hash.slice(1)]; if (to) router.replace(to); } }
    oldLink(); window.addEventListener('keydown', shortcut); window.addEventListener('hashchange', oldLink);
    return () => { window.removeEventListener('keydown', shortcut); window.removeEventListener('hashchange', oldLink); };
  }, [router]);
  const words = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const results = words.length ? searchIndex.filter(item => words.every(word => item.search.includes(word))).slice(0, 20) : [];
  const current = pages.find(page => page.href === pathname);
  return <div className="docs-site"><a className="docs-skip" href="#docs-content">Skip to documentation</a><AppNav section="Docs"/>
    <div className="docs-toolbar"><Link href="/developers" className="docs-platform">Developer platform</Link><span className="docs-version">{docsVersion}</span><div className="docs-search" role="search"><label className="doc-sr" htmlFor="docs-search">Search documentation</label><input ref={search} id="docs-search" type="search" autoComplete="off" maxLength={120} placeholder="Search documentation..." value={query} onChange={e => setQuery(e.target.value)} aria-controls={words.length ? "docs-search-results" : undefined}/><kbd>Ctrl K</kbd>{words.length > 0 && <div id="docs-search-results" className="docs-search-results"><p role="status">{results.length ? `${results.length} results` : 'No results. Try grant, vault or media.'}</p>{results.map(result => <Link href={result.href} key={result.href} onClick={() => setQuery('')}><strong>{result.title}</strong><span>{result.description}</span></Link>)}</div>}</div><button className="docs-menu" aria-expanded={open} aria-controls="docs-sidebar" onClick={() => setOpen(!open)}>Browse docs</button></div>
    <div className="docs-grid"><aside id="docs-sidebar" className={`docs-sidebar ${open ? 'is-open' : ''}`} aria-label="Documentation sidebar"><nav aria-label="Documentation">{navigation.map(group => <div className="docs-nav-group" key={group.group}><h2>{group.group}</h2>{group.pages.map(([slug, title]) => { const href = slug === 'overview' ? '/docs' : `/docs/${slug}`; return <Link key={slug} href={href} aria-current={pathname === href ? 'page' : undefined}>{title}</Link>; })}</div>)}</nav><div className="docs-sidebar-note">Private packages. Public documentation.<Link href="/docs/changelog">View implementation status</Link></div></aside>
      <main id="docs-content" tabIndex={-1} className="docs-main"><nav className="docs-breadcrumbs" aria-label="Breadcrumb"><Link href="/developers">Developers</Link><span aria-hidden="true">/</span><Link href="/docs">Docs</Link>{current?.slug !== 'overview' && <><span aria-hidden="true">/</span><span aria-current="page">{current?.title || 'Page'}</span></>}</nav>{children}</main>
    </div><footer className="docs-footer"><span>Muvlk / Developer documentation</span><Link href="/docs/security">Security boundaries</Link><Link href="/status">Service status</Link><Link href="/developer">Console sign-in</Link></footer>
  </div>;
}
