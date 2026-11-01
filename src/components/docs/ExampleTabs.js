'use client';
import { useRef, useState } from 'react';
import CodeBlock from './CodeBlock';
const examples = [
  { label: 'JavaScript', language: 'javascript', code: "// In the existing local sample after the peer connects:\nconst receipt = client.sendText(peerId, 'Hello');\nconst result = await receipt.completion;\n// result.status is delivered or failed.\n// A device ACK is not a read receipt." },
  { label: 'TypeScript', language: 'typescript', code: "import type { MuvlkClient, DeliveryEvent } from '@muvlk/sdk';\n\nexport async function send(client: MuvlkClient, text: string): Promise<DeliveryEvent> {\n  const peerId = client.connectedPeerIds[0];\n  if (!peerId) throw new Error('Wait for a connected peer');\n  return client.sendText(peerId, text).completion;\n}" },
];
export default function ExampleTabs() {
  const [selected, setSelected] = useState(0), refs = useRef([]);
  function key(event, index) {
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? examples.length - 1 : event.key === 'ArrowRight' ? (index + 1) % examples.length : event.key === 'ArrowLeft' ? (index + examples.length - 1) % examples.length : undefined;
    if (next !== undefined) { event.preventDefault(); setSelected(next); refs.current[next]?.focus(); }
  }
  return <section className="docs-examples" aria-label="Language examples"><h2 id="language-examples">Language examples</h2><div role="tablist" aria-label="Example language">{examples.map((example, index) => <button key={example.label} ref={el => { refs.current[index] = el; }} role="tab" id={`example-tab-${index}`} aria-controls={`example-panel-${index}`} aria-selected={selected === index} tabIndex={selected === index ? 0 : -1} onKeyDown={e => key(e, index)} onClick={() => setSelected(index)}>{example.label}</button>)}</div>{examples.map((example, index) => <div key={example.label} role="tabpanel" id={`example-panel-${index}`} aria-labelledby={`example-tab-${index}`} hidden={selected !== index}><CodeBlock language={example.language} text={example.code}/></div>)}</section>;
}
