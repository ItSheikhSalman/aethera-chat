'use client';
export default function DocsError({ reset }) { return <section className="docs-article"><h1>Documentation could not load</h1><p>Please retry. No credentials are needed to read the documentation.</p><button className="product-button" onClick={reset}>Try again</button></section>; }
