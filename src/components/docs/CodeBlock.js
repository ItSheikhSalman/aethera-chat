'use client';
import { useState } from 'react';

function highlight(code, language) {
  if (['text', 'http', 'mermaid'].includes(language)) return code;
  // Render tokens as escaped React text; never inject highlighted HTML.
  const pattern = /(\/\/[^\n]*|#[^\n]*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\b(?:const|let|export|import|from|async|await|function|return|if|throw|new|interface|type|readonly|Promise|class|true|false|null|undefined|void|string|number|boolean)\b|\b\d+\b)/g;
  return code.split(pattern).map((value, i) => <span key={i} className={/^(\/\/|#)/.test(value) ? 'doc-token-comment' : /^["']/.test(value) ? 'doc-token-string' : /^(const|let|export|import|from|async|await|function|return|if|throw|new|interface|type|readonly|class|true|false|null|undefined|void|string|number|boolean|Promise)$/.test(value) ? 'doc-token-keyword' : /^\d+$/.test(value) ? 'doc-token-number' : undefined}>{value}</span>);
}
export default function CodeBlock({ text, language = 'text' }) {
  const [message, setMessage] = useState('');
  async function copy() {
    try { await navigator.clipboard.writeText(text); setMessage('Copied'); }
    catch { setMessage('Clipboard unavailable. Select the code and copy it.'); }
  }
  return <figure className="doc-code"><figcaption><span>{language}</span><button type="button" onClick={copy} aria-label={`Copy ${language} code`}>Copy code</button></figcaption><pre tabIndex={0} aria-label={`${language} code`}><code>{highlight(text, language)}</code></pre><span className="doc-copy-status" role="status">{message}</span></figure>;
}
