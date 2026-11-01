export function parseMarkdown(markdown) {
  const lines = markdown.replace(/\r/g, '').split('\n');
  const blocks = [], counts = new Map();
  const slug = text => {
    const base = text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'section';
    const count = counts.get(base) || 0; counts.set(base, count + 1);
    return count ? `${base}-${count + 1}` : base;
  };
  const cells = line => {
    let quoted = false, value = '', result = [];
    for (const char of line.trim().replace(/^\||\|$/g, '')) {
      if (char === '`') quoted = !quoted;
      if (char === '|' && !quoted) { result.push(value.trim()); value = ''; } else value += char;
    }
    return [...result, value.trim()];
  };
  for (let i = 0; i < lines.length;) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }
    if (line.startsWith('```')) {
      const language = line.slice(3).trim() || 'text', values = []; i++;
      while (i < lines.length && !lines[i].startsWith('```')) values.push(lines[i++]);
      i++; blocks.push({ type: 'code', language, text: values.join('\n') }); continue;
    }
    const heading = /^(#{1,4}) (.+)$/.exec(line);
    if (heading) { blocks.push({ type: 'heading', level: Math.max(2, heading[1].length), text: heading[2], id: slug(heading[2]) }); i++; continue; }
    if (line.startsWith('|') && /^\|[\s:|\-]+$/.test(lines[i + 1] || '')) {
      const headers = cells(line), rows = []; i += 2;
      while (i < lines.length && lines[i].startsWith('|')) rows.push(cells(lines[i++]));
      blocks.push({ type: 'table', headers, rows }); continue;
    }
    if (/^\s*(?:[-*]|\d+\.) /.test(line)) {
      const ordered = /^\d+\./.test(line), items = [];
      while (i < lines.length && /^\s*(?:[-*]|\d+\.) /.test(lines[i])) {
        let item = lines[i++].replace(/^\s*(?:[-*]|\d+\.) /, '');
        while (i < lines.length && /^ {2,}\S/.test(lines[i]) && !/^\s*[-*] /.test(lines[i])) item += ' ' + lines[i++].trim();
        items.push(item);
      }
      blocks.push({ type: 'list', ordered, items }); continue;
    }
    const text = [line]; i++;
    while (i < lines.length && lines[i].trim() && !/^(#|```|\||[-*] |\d+\. )/.test(lines[i])) text.push(lines[i++]);
    blocks.push({ type: 'paragraph', text: text.join(' ') });
  }
  return blocks;
}
