'use client';

// Shared, presentational top-nav for the app surfaces (/console, /docs,
// /developer). Kills per-page header drift. Purely visual — the parent passes
// the section label and any right-side action nodes it needs.

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import ThemeToggle from '@/components/ThemeToggle';
import { MuvlkLogo } from '@/components/Icons';
import ProductIcon from '@/components/ProductIcon';
import { useState } from 'react';

/**
 * @param {object}   props
 * @param {string}   props.section   short pill label (e.g. "Console", "Docs")
 * @param {React.ReactNode} [props.actions] right-side action nodes (buttons/links)
 */
export default function AppNav({ section = '', actions = null }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  return (<>
    <div className="mvc-header-spacer" aria-hidden="true" />
    <header className="mvc-header">
      <div className="mvc-header-brand">
        <Link href="/" className="mvc-header-logo" aria-label="Muvlk home">
          <span className="product-mark"><MuvlkLogo size={23} className="mvc-logo-svg" /></span>
          muvlk
        </Link>
        {section ? <span className="mvc-pill">{section}</span> : null}
      </div>
      <button className="nav-mobile-toggle" aria-expanded={open} aria-controls="main-nav" onClick={() => setOpen(!open)} aria-label={open ? 'Close navigation' : 'Open navigation'}><ProductIcon name={open ? 'close' : 'grid'} /></button>
      <nav id="main-nav" className={`mvc-header-actions ${open ? 'is-open' : ''}`} aria-label="Main navigation">
        <Link href="/" aria-current={pathname === '/' ? 'page' : undefined} className="nav-product">Overview</Link>
        <Link href="/docs" aria-current={pathname.startsWith('/docs') ? 'page' : undefined}>Docs</Link>
        <Link href="/developers" aria-current={pathname === '/developers' ? 'page' : undefined}>Developers</Link>
        <Link href="/developer" aria-current={pathname === '/developer' ? 'page' : undefined}>Console</Link>
        <Link href="/status" aria-current={pathname === '/status' ? 'page' : undefined} className="nav-status">Status</Link>
        {actions}
        <ThemeToggle />
        <Link href="/?action=join#start" className="nav-join">Join a room <ProductIcon name="arrow" size={14} /></Link>
      </nav>
    </header></>
  );
}
