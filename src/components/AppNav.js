'use client';

// Shared, presentational top-nav for the app surfaces (/console, /docs,
// /developer). Kills per-page header drift. Purely visual — the parent passes
// the section label and any right-side action nodes it needs.

import Link from 'next/link';
import ThemeToggle from '@/components/ThemeToggle';
import { MuvlkLogo } from '@/components/Icons';

/**
 * @param {object}   props
 * @param {string}   props.section   short pill label (e.g. "Console", "Docs")
 * @param {React.ReactNode} [props.actions] right-side action nodes (buttons/links)
 */
export default function AppNav({ section = '', actions = null }) {
  return (
    <header className="mvc-header">
      <div className="mvc-header-brand">
        <Link href="/" className="mvc-header-logo">
          <MuvlkLogo size={22} className="mvc-logo-svg" />
          MUVLK
        </Link>
        {section ? <span className="mvc-pill">{section}</span> : null}
      </div>
      <nav className="mvc-header-actions">
        <Link href="/status" className="mvc-btn mvc-btn-ghost">Status</Link>
        <Link href="/docs" className="mvc-btn mvc-btn-ghost">Docs</Link>
        {actions}
        <ThemeToggle />
      </nav>
    </header>
  );
}
