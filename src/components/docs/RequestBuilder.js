'use client';
import { useState } from 'react';
import { endpoints, schemas } from '@/lib/docs/api-reference.mjs';
import CodeBlock from './CodeBlock';

export default function RequestBuilder() {
  const [selected, setSelected] = useState(endpoints[0].id), [body, setBody] = useState(JSON.stringify(endpoints[0].example, null, 2));
  const [sessionId, setSessionId] = useState('A'.repeat(43)), [participantId, setParticipantId] = useState('customer'), [deviceId, setDeviceId] = useState('browser');
  const endpoint = endpoints.find(e => e.id === selected);
  let error = '', value;
  try {
    if (endpoint.path.includes('{sessionId}') && !/^[A-Za-z0-9_-]{43}$/.test(sessionId)) throw new Error('Use a 43-character test session ID.');
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(participantId) || !/^[A-Za-z0-9_-]{1,64}$/.test(deviceId)) throw new Error('Participant/device IDs use 1-64 letters, digits, underscore or hyphen.');
    if (endpoint.body) {
      value = JSON.parse(body); const schema = schemas[endpoint.body];
      if (!value || Array.isArray(value) || typeof value !== 'object' || Object.keys(value).some(key => !Object.hasOwn(schema.properties, key))) throw new Error('Use only the documented JSON fields.');
      for (const key of schema.required) if (value[key] === undefined) throw new Error(`Missing ${key}.`);
      for (const [key, val] of Object.entries(value)) {
        const field = schema.properties[key];
        if (field.type === 'integer' && (!Number.isInteger(val) || val < field.minimum || val > field.maximum)) throw new Error(`Invalid ${key} range.`);
        if (field.type === 'string' && (typeof val !== 'string' || (field.pattern && !new RegExp(field.pattern).test(val)))) throw new Error(`Invalid ${key}.`);
        if (key === 'origin') { const url = new URL(val); if (url.origin !== val || (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)))) throw new Error('Use an exact HTTPS origin (HTTP only for loopback).'); }
        if (key === 'operations' && (!Array.isArray(val) || !val.includes('signaling:join') || new Set(val).size !== val.length || val.some(op => !field.items.enum.includes(op)))) throw new Error('Operations must include signaling:join and only supported unique values.');
      }
    }
  } catch (e) { error = e instanceof SyntaxError ? 'Enter valid JSON.' : e.message; }
  const path = endpoint.path.replace('{sessionId}', sessionId).replace('{participantId}', participantId).replace('{deviceId}', deviceId);
  const code = `// Node.js backend only. This builder sends nothing.\nconst origin = process.env.MUVLK_CONTROL_ORIGIN || 'https://muvlk.vercel.app';\nif (!process.env.MUVLK_APPLICATION_SECRET || !process.env.MUVLK_APP_ID) throw new Error('Registered application credentials required');\n${endpoint.method === 'GET' ? '' : "if (process.env.MUVLK_ALLOW_CONTROL_MUTATIONS !== '1') throw new Error('Explicitly authorize this operation first');\n"}\nconst response = await fetch(origin + ${JSON.stringify('/api/v1/integration' + path)}, {\n  method: '${endpoint.method}', redirect: 'error',\n  signal: AbortSignal.timeout(10000),\n  headers: {\n    Authorization: 'Bearer ' + process.env.MUVLK_APPLICATION_SECRET,\n    'X-Muvlk-Application': process.env.MUVLK_APP_ID,${endpoint.body ? "\n    'Content-Type': 'application/json'," : ''}\n  },${endpoint.body && !error ? '\n  body: JSON.stringify(' + JSON.stringify(value, null, 2) + '),' : ''}\n});\nconst result = await response.json();\nif (!response.ok || !result.success) throw new Error('Control request rejected');\n// Handle result.data in your authorized backend; never log grant tokens.`;
  return <section className="docs-builder" aria-label="Non-executing request builder"><label htmlFor="builder-endpoint">Control operation</label><select id="builder-endpoint" value={selected} onChange={e => { const entry = endpoints.find(item => item.id === e.target.value); setSelected(entry.id); setBody(JSON.stringify(entry.example || {}, null, 2)); }}>{endpoints.map(entry => <option key={entry.id} value={entry.id}>{entry.method} {entry.path}</option>)}</select><p>Required permission: <code>{endpoint.permission}</code></p>
    {endpoint.path.includes('{sessionId}') && <><label htmlFor="builder-session">Test session ID</label><input id="builder-session" maxLength={43} value={sessionId} onChange={e => setSessionId(e.target.value)}/></>}
    {endpoint.path.includes('{participantId}') && <><label htmlFor="builder-participant">Participant ID</label><input id="builder-participant" maxLength={64} value={participantId} onChange={e => setParticipantId(e.target.value)}/></>}
    {endpoint.path.includes('{deviceId}') && <><label htmlFor="builder-device">Device ID</label><input id="builder-device" maxLength={64} value={deviceId} onChange={e => setDeviceId(e.target.value)}/></>}
    {endpoint.body && <><label htmlFor="builder-body">Test request JSON (no secrets)</label><textarea id="builder-body" maxLength={16384} rows={10} spellCheck={false} value={body} onChange={e => setBody(e.target.value)}/></>}
    {error ? <p role="alert" className="docs-error">{error}</p> : <CodeBlock language="javascript" text={code}/>}
    <p>Local validation covers schema shape, identifiers and bounds. The authority still enforces canonical keys, registered origin, permissions and current scope. Nothing is sent from this page.</p>
  </section>;
}
