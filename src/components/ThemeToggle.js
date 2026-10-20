'use client';

import { useEffect, useState } from 'react';

// ThemeToggle — flips document.documentElement[data-theme] between 'dark' and
// 'light', persists the choice to localStorage('muvlk-theme'), and keeps the
// <meta name="theme-color"> in sync (browser UI chrome). The initial theme is
// applied pre-paint by the no-flash script in app/layout.js; this component only
// reads what that script already set and lets the user change it.
//
// First visit (no stored choice) follows the OS preference; once the user picks,
// the choice is remembered. The button is self-contained and inherits the host
// nav's sizing via the optional `className`.

const STORAGE_KEY = 'muvlk-theme';
const META_LIGHT = '#f4f5f9';
const META_DARK = '#07070d';

function currentTheme() {
  if (typeof document === 'undefined') return 'dark';
  return document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
}

function applyTheme(theme) {
  try {
    document.documentElement.setAttribute('data-theme', theme);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'light' ? META_LIGHT : META_DARK);
  } catch (_) {
    /* no-op */
  }
}

export default function ThemeToggle({ className = '', title }) {
  const [theme, setTheme] = useState('dark');
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setTheme(currentTheme());
    setMounted(true);

    // If the user has NOT pinned a choice, follow live OS-preference changes.
    let mql;
    const onChange = (e) => {
      try {
        if (localStorage.getItem(STORAGE_KEY)) return; // user pinned — ignore OS
      } catch (_) { /* ignore */ }
      const next = e.matches ? 'light' : 'dark';
      applyTheme(next);
      setTheme(next);
    };
    try {
      mql = window.matchMedia('(prefers-color-scheme: light)');
      mql.addEventListener('change', onChange);
    } catch (_) { /* ignore */ }
    return () => { try { mql && mql.removeEventListener('change', onChange); } catch (_) { /* ignore */ } };
  }, []);

  const toggle = () => {
    const next = theme === 'light' ? 'dark' : 'light';
    applyTheme(next);
    setTheme(next);
    try { localStorage.setItem(STORAGE_KEY, next); } catch (_) { /* ignore */ }
  };

  const isLight = theme === 'light';
  const label = isLight ? 'Switch to dark theme' : 'Switch to light theme';

  return (
    <button
      type="button"
      onClick={toggle}
      className={`mv-theme-toggle ${className}`.trim()}
      aria-label={label}
      title={title || label}
      // Avoid a hydration mismatch: render a neutral icon until mounted, then the
      // real one. The button is decorative-safe (no layout shift) either way.
      suppressHydrationWarning
    >
      {mounted && isLight ? (
        // Moon (currently light → offer dark)
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path>
        </svg>
      ) : (
        // Sun (currently dark → offer light)
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <circle cx="12" cy="12" r="4"></circle>
          <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"></path>
        </svg>
      )}
    </button>
  );
}
