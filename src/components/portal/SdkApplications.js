'use client';

import Link from 'next/link';
import { useRef, useState } from 'react';
import { validSdkBrowserOrigin } from '@/lib/sdkOrigins.mjs';

function ApplicationEditor({ Modal, application, users, user, run, admin, busy, error, onClose }) {
  const [userId, setUserId] = useState(application?.userId || user?.id || users?.[0]?.id || '');
  const [validation, setValidation] = useState('');
  const errorRef = useRef(null);
  async function submit(event) {
    event.preventDefault(); setValidation('');
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    const origins = fields.origins.split(/\r?\n/).map(value => value.trim()).filter(Boolean);
    if (!origins.length || origins.length > 8 || origins.some(value => !validSdkBrowserOrigin(value))) {
      setValidation('Add one to eight HTTPS or HTTP loopback origins, one per line, without paths or trailing slashes.');
      requestAnimationFrame(() => errorRef.current?.focus()); return;
    }
    const path = (admin ? 'admin/' : '') + 'applications' + (application ? '?id=' + application.appId : '');
    const result = await run(path, application ? 'PATCH' : 'POST', {
      name: fields.name, userId, origins, maxParticipants: Number(fields.maxParticipants),
    }, application ? 'Application saved. Updated access reaches signaling within 15 seconds.' : 'Application created. Save the backend secret now.');
    if (result) onClose(result);
    else requestAnimationFrame(() => errorRef.current?.focus());
  }
  return <Modal title={application ? 'Edit application' : 'Create SDK application'} onClose={() => onClose()}>
    <form onSubmit={submit} aria-busy={busy}>
      {admin && !application && <label>Developer<select value={userId} onChange={e => setUserId(e.target.value)} required>
        <option value="" disabled>Select a developer</option>
        {users.map(u => <option key={u.id} value={u.id}>{u.email}</option>)}
      </select></label>}
      <label>Application name<input name="name" defaultValue={application?.name || ''} maxLength={80} required /></label>
      <label>Browser origins<textarea name="origins" defaultValue={application?.origins.join('\n') || ''} rows={3}
        maxLength={2048} required aria-describedby="application-origins-help" placeholder="https://your-app.example" />
        <small id="application-origins-help">One HTTPS origin per line. HTTP localhost, 127.0.0.1 and [::1] are supported for development.</small>
      </label>
      <label>Device slots per session<input name="maxParticipants" type="number" min={2} max={10}
        defaultValue={application?.maxParticipants || 2} required />
        <small>Each enrolled browser or device occupies one slot</small>
      </label>
      {(validation || error) && <div className="p-notice error" role="alert" tabIndex={-1} ref={errorRef}>{validation || error}</div>}
      <button className="p-button primary" disabled={busy || (admin && !userId)}>{busy ? 'Saving...' : application ? 'Save application' : 'Create application'}</button>
    </form>
  </Modal>;
}

function Secret({ Modal, result, onClose }) {
  const [message, setMessage] = useState('');
  const configuration = result.configuration;
  const value = `MUVLK_APP_ID=${result.application.appId}\nMUVLK_APPLICATION_SECRET=${result.applicationSecret}\nMUVLK_CONTROL_ORIGIN=${configuration.controlOrigin}`;
  return <Modal title="Save your application secret" onClose={onClose}>
    <p>The secret is shown once. Store these variables in your application backend environment.</p>
    <label htmlFor="sdk-application-secret">Backend configuration</label>
    <textarea id="sdk-application-secret" className="p-mono" value={value} readOnly rows={5} onFocus={e => e.target.select()} />
    <button className="p-button primary" onClick={async () => {
      try { await navigator.clipboard.writeText(value); setMessage('Backend configuration copied'); }
      catch { setMessage('Select the configuration and copy it manually'); }
    }}>Copy configuration</button>
    <p role="status">{message}</p>
    <p>Use the public application ID and <code>{configuration.signalingUrl}</code> in the browser. Keep the secret on your backend.</p>
  </Modal>;
}

export default function SdkApplications({ Modal, data, run, busy, error, admin }) {
  const [editor, setEditor] = useState(null), [secret, setSecret] = useState(null);
  const applications = data.applications || [], configured = data.sdkIntegration?.configured;
  const eligible = user => user.accessActive && ['rooms:create', 'rooms:read'].every(scope => user.plan?.scopes.includes(scope));
  const users = admin ? data.users.filter(eligible) : [];
  const canCreate = configured && (admin ? users.length > 0 : eligible(data.user));
  const prefix = admin ? 'admin/' : '';
  return <>
    <section className="p-panel">
      <div className="p-section-heading"><h2>SDK applications</h2>
        <button className="p-button primary" disabled={busy || !canCreate} onClick={() => setEditor({})}>Create application</button>
      </div>
      <p>Register each product with its own backend credential and browser origins. Store encrypted message history in your own database through the SDK storage adapter.</p>
      {!configured && <div className="p-notice" role="status">API keys can save their App ID and website origins now. The operator must connect the signaling registry before SDK sessions work; independent application credentials require that setup.</div>}
      {!admin && !data.user.accessActive && <div className="p-notice">Request an active plan to register SDK applications</div>}
      <div className="p-table-wrap" tabIndex={0} role="region" aria-label="SDK applications"><table>
        <thead><tr>{admin && <th>Developer</th>}<th>Application</th><th>Browser origins</th><th>Device slots</th><th>Access</th><th><span className="p-sr-only">Actions</span></th></tr></thead>
        <tbody>{applications.map(application => <tr key={application.appId}>
          {admin && <td className="p-wrap">{application.email}</td>}
          <td><strong>{application.name}</strong><code className="p-row-secondary p-wrap">{application.appId}</code></td>
          <td className="p-wrap">{application.origins.map(origin => <code className="p-row-secondary" key={origin}>{origin}</code>)}</td>
          <td>{application.maxParticipants}</td>
          <td><span className={'p-status ' + (application.usable ? 'active' : '')}>{!application.active ? 'Revoked' : !configured ? 'Service setup pending' : application.usable ? 'SDK registered' : 'Access disabled'}</span></td>
          <td>{application.active && <div className="p-row-actions">
            <button className="p-button quiet" disabled={busy} onClick={() => setEditor(application)}>Edit</button>
            <button className="p-button quiet" disabled={busy || !configured || !application.usable || Boolean(application.keyId)} title={application.keyId ? 'Create a new integration API key and revoke the old key to rotate access' : undefined} onClick={async () => {
              if (!window.confirm(`Rotate the secret for ${application.name}? Update its backend and reconnect its sessions after rotation.`)) return;
              const result = await run(prefix + 'applications/rotate?id=' + application.appId, 'POST', {}, 'Application secret rotated');
              if (result) setSecret(result);
            }}>Rotate secret</button>
            <button className="p-button danger" disabled={busy} onClick={() => {
              if (window.confirm(`Revoke ${application.name}? Signaling access and sessions will be removed on the next registry update.`)) void run(prefix + 'applications?id=' + application.appId, 'DELETE', undefined, 'Application revoked');
            }}>Revoke</button>
          </div>}</td>
        </tr>)}</tbody>
      </table>{!applications.length && <div className="p-empty">No SDK applications yet. Register your product to receive an application ID and backend secret.</div>}</div>
      {!admin && <p>Up to {Math.min(10, data.user.plan?.apiKeyQuota || 0)} active SDK applications on your plan. Normal registry updates take up to 15 seconds; an unavailable registry disables managed access after 45 seconds.</p>}
    </section>
    <section className="p-panel"><div className="p-section-heading"><h2>Connect your application</h2><Link href="/docs">SDK and encrypted storage docs</Link></div>
      <p>Install the SDK, authenticate your users on your backend, and authorize their devices. Choose External or Hybrid history to save ciphertext in your database.</p>
      <div className="p-terminal"><div className="p-terminal-top">Install the browser SDK</div><pre><code>npm install https://muvlk.vercel.app/downloads/muvlk-sdk-0.2.0.tgz</code></pre></div>
      <p>Every API key includes an App ID. Website origins and create/read permissions register the same key for SDK sessions automatically. Existing keys can use SDK setup in API keys; independent applications use their own backend secret.</p>
    </section>
    {editor && <ApplicationEditor Modal={Modal} application={editor.appId ? editor : null} users={users} user={!admin ? data.user : null}
      admin={admin} run={run} busy={busy} error={error} onClose={result => { setEditor(null); if (result?.applicationSecret) setSecret(result); }} />}
    {secret && <Secret Modal={Modal} result={secret} onClose={() => setSecret(null)} />}
  </>;
}
