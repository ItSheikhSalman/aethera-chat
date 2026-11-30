'use client';

import Link from 'next/link';
import { MuvlkLogo } from '@/components/Icons';
import ProductIcon from '@/components/ProductIcon';
import ThemeToggle from '@/components/ThemeToggle';
import SdkApplications from './SdkApplications';
import { validSdkBrowserOrigin } from '@/lib/sdkOrigins.mjs';
import { useCallback, useEffect, useRef, useState } from 'react';

export async function api(path, method = 'GET', body) {
  const response = await fetch('/api/portal/' + path, { method, credentials: 'same-origin', cache: 'no-store', headers: body ? { 'Content-Type': 'application/json' } : {}, ...(body ? { body: JSON.stringify(body) } : {}) });
  const data = await response.json();
  if (!response.ok) { const error = new Error(data.error || 'Please try again.'); error.status = response.status; throw error; }
  return data;
}
const money = p => `${p.currency} ${Number(p.price).toLocaleString('en', { maximumFractionDigits: 2 })}`;
const date = value => value ? new Date(value).toLocaleDateString('en', { month: 'short', day: 'numeric', year: 'numeric' }) : 'No expiry';
function Brand() { return <Link className="portal-brand" href="/" aria-label="MUVLK home"><span className="product-mark"><MuvlkLogo size={23} /></span>muvlk<small>Developers</small></Link>; }
export function Header() {
  const [open, setOpen] = useState(false);
  return <header className="portal-header"><Brand /><button type="button" className="p-nav-toggle" aria-label={open ? 'Close navigation' : 'Open navigation'} aria-expanded={open} aria-controls="portal-main-navigation" onClick={() => setOpen(!open)}><ProductIcon name={open ? 'close' : 'grid'} /></button><nav id="portal-main-navigation" className={open ? 'is-open' : ''} aria-label="Main navigation"><Link href="/docs">Docs</Link><Link href="/developer">Console</Link><Link href="/login">Log in</Link><ThemeToggle /><Link className="p-button primary" href="/signup">Create account</Link></nav></header>;
}
function Notice({ error, note }) { return <>{error && <div className="p-notice error" role="alert">{error}</div>}{note && <div className="p-notice success" role="status">{note}</div>}</>; }
export function AuthForm({ admin = false, mode = 'login', onSuccess }) {
  const signup = mode === 'signup';
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [show, setShow] = useState(false);
  async function submit(event) {
    event.preventDefault(); setBusy(true); setError('');
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    try {
      const result = await api(admin ? 'admin/login' : signup ? 'signup' : 'login', 'POST', fields);
      if (onSuccess) onSuccess(result); else window.location.assign('/developer');
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  return <div className="p-auth-card"><div className="p-eyebrow">{admin ? 'Administration' : 'Developer account'}</div><h1>{admin ? 'Admin sign in' : signup ? 'Create your account' : 'Log in to MUVLK'}</h1><p>{admin ? 'Manage users, plans and API access' : signup ? 'Your API keys and plan, in one workspace' : 'Access your developer workspace'}</p><form onSubmit={submit}>
    {signup && <label>Name<input name="name" autoComplete="name" maxLength={80} required /></label>}
    {!admin && <label>Email<input name="email" type="email" autoComplete="username" maxLength={160} required /></label>}
    <label>Password<input name="password" type={show ? 'text' : 'password'} autoComplete={signup ? 'new-password' : 'current-password'} minLength={signup ? 8 : undefined} maxLength={128} required aria-describedby={signup ? 'password-hint' : undefined} /></label>
    {signup && <small id="password-hint">Use at least 8 characters</small>}
    <label className="p-checkbox"><input type="checkbox" checked={show} onChange={e => setShow(e.target.checked)} />Show password</label>
    <Notice error={error} /><button className="p-button primary full" disabled={busy}>{busy ? 'Signing in...' : admin ? 'Open admin panel' : signup ? 'Create account' : 'Log in'}</button>
  </form>{!admin && <div className="p-auth-switch">{signup ? 'Already have an account?' : 'New to MUVLK?'} <Link href={signup ? '/login' : '/signup'}>{signup ? 'Log in' : 'Create account'}</Link></div>}</div>;
}
export function AuthPage({ mode }) { return <><Header /><main id="main-content" className="p-auth-page"><div className="p-auth-intro"><div className="p-eyebrow">MUVLK API</div><h2>Build conversations into your product</h2><p>Create an account, request a plan, and manage the API keys for your integration</p><div className="p-terminal"><div className="p-terminal-top">Your backend</div><pre><code>{'GET /api/v1/account\nAuthorization: Bearer muvlk_sk_...\n\n200 OK\n{ "plan": "developer" }'}</code></pre></div><Link href="/docs">Read the integration docs <span aria-hidden="true">&rarr;</span></Link></div><AuthForm mode={mode} /></main></>; }
function Modal({ title, children, onClose }) {
  const ref = useRef(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return <dialog className="p-dialog" ref={ref} aria-labelledby="dialog-title" onCancel={onClose} onClose={onClose}><div className="p-dialog-heading"><h2 id="dialog-title">{title}</h2><button className="p-button quiet" onClick={onClose} aria-label="Close dialog">Close</button></div>{children}</dialog>;
}
function PermissionFields({ values = [], onChange, scopes, prefix = 'scope' }) { return <fieldset className="p-permissions"><legend>API permissions</legend>{scopes.map(scope => <label className="p-checkbox" key={scope}><input type="checkbox" name={`${prefix}-${scope}`} checked={values.includes(scope)} onChange={e => onChange(e.target.checked ? [...values, scope] : values.filter(x => x !== scope))} /><code>{scope}</code></label>)}</fieldset>; }
function PasswordForm({ admin, run, busy }) {
  const [error, setError] = useState('');
  return <section className="p-panel narrow"><h2>Change password</h2><p>Changing your password signs out every session</p><form onSubmit={async e => { e.preventDefault(); setError(''); const body = Object.fromEntries(new FormData(e.currentTarget)); if (body.password !== body.confirmPassword) { setError('New passwords must match.'); return; } if (await run((admin ? 'admin/' : '') + 'password', 'POST', body, 'Password changed. Sign in again.')) window.location.assign(admin ? '/admin' : '/login'); }}>
    <label>Current password<input name="currentPassword" type="password" autoComplete="current-password" required maxLength={128} /></label><label>New password<input name="password" type="password" autoComplete="new-password" required minLength={8} maxLength={128} /></label><label>Confirm new password<input name="confirmPassword" type="password" autoComplete="new-password" required minLength={8} maxLength={128} /></label><Notice error={error} /><button className="p-button primary" disabled={busy}>Change password</button>
  </form></section>;
}
function UserEditor({ user, plans, run, busy, error, onClose }) {
  return <Modal title="Edit user access" onClose={onClose}><p className="p-wrap">{user.email}</p><form onSubmit={async e => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.currentTarget)); if (await run(`admin/users?id=${user.id}`, 'PATCH', { planId: f.planId || null, status: f.status, apiEnabled: f.apiEnabled === 'on', planExpiresAt: f.planExpiresAt ? new Date(f.planExpiresAt + 'T23:59:59').toISOString() : null }, 'User access updated')) onClose(); }}>
    <label>Assigned plan<select name="planId" defaultValue={user.planId || ''}><option value="">No plan</option>{plans.filter(p => p.active || p.id === user.planId).map(p => <option key={p.id} value={p.id}>{p.name}{!p.active ? ' (disabled)' : ''}</option>)}</select></label>
    <label>Account status<select name="status" defaultValue={user.status}><option value="active">Active</option><option value="suspended">Suspended</option></select></label><label>Plan expiry<input name="planExpiresAt" type="date" defaultValue={user.planExpiresAt?.slice(0, 10) || ''} /><small>Leave empty for no expiry</small></label><label className="p-checkbox"><input name="apiEnabled" type="checkbox" defaultChecked={user.apiEnabled} />Allow API access</label><button className="p-button primary" disabled={busy}>Save changes</button><Notice error={error} />
  </form></Modal>;
}
function PlanEditor({ plan, scopes, run, busy, error, onClose }) {
  const [permissions, setPermissions] = useState(plan?.scopes || scopes);
  return <Modal title={plan ? 'Edit plan' : 'Create plan'} onClose={onClose}><form onSubmit={async e => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.currentTarget)); const body = { id: plan?.id || f.id, name: f.name, description: f.description, price: Number(f.price), currency: f.currency.toUpperCase(), interval: f.interval, apiKeyQuota: Number(f.apiKeyQuota), rateLimit: Number(f.rateLimit), active: f.active === 'on', scopes: permissions }; if (await run('admin/plans', 'POST', body, 'Plan saved')) onClose(); }}>
    <label>Plan ID<input name="id" defaultValue={plan?.id || ''} readOnly={Boolean(plan)} pattern="[a-z][a-z0-9-]{0,39}" maxLength={40} required /></label><label>Plan name<input name="name" defaultValue={plan?.name || ''} maxLength={80} required /></label><label>Description<input name="description" defaultValue={plan?.description || ''} maxLength={240} required /></label>
    <div className="p-form-grid"><label>Price<input name="price" type="number" min="0" max="1000000" step="0.01" defaultValue={plan?.price ?? 0} required /></label><label>Currency<input name="currency" defaultValue={plan?.currency || 'USD'} pattern="[A-Za-z]{3,6}" maxLength={6} required /></label></div>
    <label>Billing interval<select name="interval" defaultValue={plan?.interval || 'month'}><option value="month">Monthly</option><option value="year">Yearly</option><option value="once">One time</option></select></label><div className="p-form-grid"><label>API key limit<input name="apiKeyQuota" type="number" min="0" max="1000" defaultValue={plan?.apiKeyQuota ?? 5} required /></label><label>Requests per minute<input name="rateLimit" type="number" min="1" max="10000" defaultValue={plan?.rateLimit ?? 60} required /></label></div><PermissionFields values={permissions} onChange={setPermissions} scopes={scopes} /><label className="p-checkbox"><input name="active" type="checkbox" defaultChecked={plan?.active ?? true} />Available to developers</label><button className="p-button primary" disabled={busy}>Save plan</button><Notice error={error} />
  </form></Modal>;
}
const sdkStatusText = {
  registered: 'SDK registered', origins_required: 'Add website origins for SDK chat',
  permissions_required: 'SDK needs rooms:create and rooms:read permissions',
  service_setup_required: 'SDK registration saved; service setup pending', revoked: 'SDK access revoked',
  application_limit: 'SDK application exceeds the current plan limit',
};
function KeyEditor({ users, user, scopes, run, busy, error, admin, onClose, integration }) {
  const [selected, setSelected] = useState(user?.id || users?.[0]?.id || '');
  const current = user || users?.find(u => u.id === selected);
  const allowed = current?.plan?.scopes || [];
  const [permissions, setPermissions] = useState(allowed);
  const [validation, setValidation] = useState('');
  const errorRef = useRef(null);
  const sdkPermissions = ['rooms:create', 'rooms:read'].every(scope => permissions.includes(scope));
  return <Modal title="Create API key" onClose={onClose}><form aria-busy={busy} onSubmit={async event => {
    event.preventDefault(); setValidation('');
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    const origins = (fields.origins || '').split(/\r?\n/).map(value => value.trim()).filter(Boolean);
    if ((sdkPermissions && !origins.length) || origins.length > 8 || origins.some(value => !validSdkBrowserOrigin(value))) {
      setValidation('Add one to eight exact HTTPS or HTTP loopback website origins.');
      requestAnimationFrame(() => errorRef.current?.focus()); return;
    }
    const result = await run((admin ? 'admin/' : '') + 'keys', 'POST', {
      name: fields.name, userId: selected, scopes: permissions,
      ...(origins.length ? { origins, maxParticipants: 2 } : {}),
    }, 'API key and App ID created');
    if (result) onClose(result); else requestAnimationFrame(() => errorRef.current?.focus());
  }}>
    {admin && <label>Developer<select value={selected} onChange={event => {
      setSelected(event.target.value); setPermissions(users.find(u => u.id === event.target.value)?.plan?.scopes || []); setValidation('');
    }} required><option value="" disabled>Select a developer</option>{users.map(u => <option value={u.id} key={u.id}>{u.email} - {u.plan?.name || 'No plan'}</option>)}</select></label>}
    <label>Key name<input name="name" placeholder="Production backend" maxLength={80} required /></label>
    <p>Every key includes an App ID. With create and read permissions, your website origins automatically register this key for SDK chat.</p>
    <PermissionFields values={permissions} onChange={setPermissions} scopes={scopes.filter(scope => allowed.includes(scope))} />
    <label>Website origins<textarea name="origins" rows={2} maxLength={2048} required={sdkPermissions}
      placeholder="https://your-website.example" aria-describedby="key-origins-hint" />
      <small id="key-origins-hint">One exact HTTPS origin per line. HTTP loopback is supported for local development. You can edit these later in Website origins.</small>
    </label>
    {sdkPermissions && !integration?.configured && <div className="p-notice" role="status">Your key, App ID and origins can be saved now. The service operator must enable the signaling registry before SDK sessions connect.</div>}
    <p>Keep the API key on your backend. The App ID can be used in your browser configuration.</p>
    {(validation || error) && <div className="p-notice error" role="alert" tabIndex={-1} ref={errorRef}>{validation || error}</div>}
    <button className="p-button primary" disabled={busy || !permissions.length || !current?.accessActive}>{busy ? 'Creating...' : 'Create API key'}</button>
  </form></Modal>;
}
function KeySdkEditor({ Modal, item, admin, run, busy, error, onClose }) {
  const [validation, setValidation] = useState('');
  return <Modal title="Website origins" onClose={onClose}><form aria-busy={busy} onSubmit={async event => {
    event.preventDefault(); setValidation('');
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    const origins = fields.origins.split(/\r?\n/).map(value => value.trim()).filter(Boolean);
    if (!origins.length || origins.length > 8 || origins.some(value => !validSdkBrowserOrigin(value))) {
      setValidation('Add one to eight exact HTTPS or HTTP loopback origins.'); return;
    }
    const result = await run((admin ? 'admin/' : '') + 'keys/sdk?id=' + encodeURIComponent(item.id), 'POST', {
      origins, maxParticipants: Number(fields.maxParticipants),
    }, 'Website origins saved for this API key and App ID');
    if (result) onClose();
  }}>
    <p>Use your existing backend API key with this App ID. No replacement secret is needed.</p>
    <label>App ID<input className="p-mono" value={item.appId} readOnly /></label>
    <label>Website origins<textarea name="origins" rows={3} maxLength={2048} defaultValue={item.origins?.join('\n') || ''} required placeholder="https://your-website.example" /></label>
    <label>Device slots per session<input name="maxParticipants" type="number" min={2} max={10} defaultValue={item.maxParticipants || 2} required /></label>
    <p>{item.sdkEligible ? 'Changes normally reach signaling within 15 seconds. Connected devices may need to reconnect.' : 'These origins are saved with your key. Chat requires rooms:create and rooms:read on both the key and its plan.'}</p>
    <Notice error={validation || error} />
    <button className="p-button primary" disabled={busy}>{busy ? 'Saving...' : 'Save origins'}</button>
  </form></Modal>;
}
function RawKey({ value: result, onClose }) {
  const value = typeof result === 'string' ? result : result.apiKey;
  const appId = typeof result === 'object' && (result.appId || result.key?.appId || result.application?.appId);
  const configuration = appId ? `MUVLK_API_KEY=${value}\nMUVLK_APP_ID=${appId}\nMUVLK_CONTROL_ORIGIN=${result.configuration.controlOrigin}` : '';
  const [message, setMessage] = useState('');
  const copy = async text => { try { await navigator.clipboard.writeText(text); setMessage('Copied to clipboard'); } catch { setMessage('Select the value and copy it manually'); } };
  return <Modal title="Save your API key" onClose={onClose}>
    <p>The full key is shown once. Store it securely on your backend.</p>
    <label htmlFor="new-api-key">API key</label><textarea id="new-api-key" className="p-mono" aria-label="API key" value={value} readOnly rows={3} onFocus={event => event.target.select()} />
    <button className="p-button primary" onClick={() => void copy(value)}>Copy key</button>
    {appId && <div className="p-sdk-key-info">
      <label htmlFor="new-app-id">App ID</label><input id="new-app-id" className="p-mono" value={appId} readOnly onFocus={event => event.target.select()} />
      <button className="p-button quiet" onClick={() => void copy(appId)}>Copy App ID</button>
      <label htmlFor="sdk-key-configuration">SDK backend configuration</label>
      <textarea id="sdk-key-configuration" className="p-mono" value={configuration} readOnly rows={5} onFocus={event => event.target.select()} />
      <button className="p-button quiet" onClick={() => void copy(configuration)}>Copy integration configuration</button>
      <p>{sdkStatusText[result.key?.sdkStatus] || 'App ID created'}</p>
      <p>You can copy this App ID again from API keys. Choose Website origins to manage your development and production URLs. <Link href="/docs/quickstart">Read the quickstart</Link></p>
    </div>}
    <p role="status">{message}</p>
  </Modal>;
}
function KeyTable({ keys, admin, busy, run, error, onKeyRotated }) {
  const [setup, setSetup] = useState(null), [message, setMessage] = useState('');
  return <><div className="p-table-wrap" tabIndex={0} role="region" aria-label="API keys"><table>
    <thead><tr>{admin && <th>Developer</th>}<th>Key and App ID</th><th>Permissions</th><th>Status</th><th>Last used</th><th><span className="p-sr-only">Actions</span></th></tr></thead>
    <tbody>{keys.map(key => <tr key={key.id}>
      {admin && <td className="p-wrap">{key.email}</td>}
      <td><strong>{key.name}</strong><code className="p-key-prefix">{key.masked}</code>
        <code className="p-row-secondary p-wrap">{key.appId}</code>
        <button className="p-button quiet" disabled={busy || !key.appId} onClick={async () => {
          try { await navigator.clipboard.writeText(key.appId); setMessage('App ID copied for ' + key.name); }
          catch { setMessage('Select the App ID and copy it manually'); }
        }}>Copy App ID</button>
      </td>
      <td><div className="p-scope-list">{key.scopes.map(scope => <code key={scope}>{scope}</code>)}</div></td>
      <td><span className={'p-status ' + (key.usable ? 'active' : '')}>{!key.active ? 'Revoked' : key.usable ? 'Active' : 'Access disabled'}</span>
        <small className="p-row-secondary p-wrap">{sdkStatusText[key.sdkStatus]}</small></td>
      <td>{key.lastUsedAt ? date(key.lastUsedAt) : 'Never'}</td>
      <td>{key.active && <div className="p-row-actions">
        <button className="p-button quiet" disabled={busy || !key.usable || key.sdkStatus === 'revoked'} onClick={() => setSetup(key)}>Website origins</button>
        <button className="p-button quiet" disabled={busy || !key.usable} onClick={async () => {
          if (!window.confirm(`Rotate the API key for ${key.name}? Replace the key on your backend. Connected SDK sessions will need to reconnect.`)) return;
          const result = await run(`${admin ? 'admin/' : ''}keys/rotate?id=${key.id}`, 'POST', {}, 'API key rotated');
          if (result) onKeyRotated(result);
        }}>Rotate key</button>
        <button className="p-button danger" disabled={busy} onClick={() => {
          if (window.confirm(`Revoke ${key.name}? Applications using this key will lose access.`)) void run(`${admin ? 'admin/' : ''}keys?id=${key.id}`, 'DELETE', undefined, 'Key revoked');
        }}>Revoke</button>
      </div>}</td>
    </tr>)}</tbody>
  </table>{!keys.length && <div className="p-empty">No API keys yet. Create a key after a plan is assigned.</div>}</div>
    <p role="status">{message}</p>
    {setup && <KeySdkEditor Modal={Modal} item={setup} admin={admin} run={run} busy={busy} error={error} onClose={() => setSetup(null)} />}
  </>;
}
export default function Portal({ admin = false }) {
  const [data, setData] = useState(null), [loading, setLoading] = useState(true), [signedOut, setSignedOut] = useState(false), [error, setError] = useState(''), [note, setNote] = useState(''), [busy, setBusy] = useState(false), [tab, setTab] = useState(admin ? 'Users' : 'Overview'), [modal, setModal] = useState(null), [rawKey, setRawKey] = useState(''), [search, setSearch] = useState('');
  const refresh = useCallback(async () => { try { const result = await api(admin ? 'admin/session' : 'session'); setData(result); setSignedOut(false); } catch (e) { if (e.status === 401) { setSignedOut(true); setData(null); } else setError(e.message); } finally { setLoading(false); } }, [admin]);
  useEffect(() => { void refresh(); const timer = setInterval(() => { if (document.visibilityState === 'visible') void refresh(); }, 30000); return () => clearInterval(timer); }, [refresh]);
  async function run(path, method, body, message) {
    setBusy(true); setError(''); setNote('');
    try { const result = await api(path, method, body); if (message) setNote(message); await refresh(); return result; } catch (e) { setError(e.message); if (e.status === 401) void refresh(); return null; } finally { setBusy(false); }
  }
  const close = result => { setModal(null); if (typeof result === 'string' || result?.apiKey) setRawKey(result); };
  if (loading) return <><Header /><main id="main-content" className="p-loading" role="status">Loading workspace...</main></>;
  if (signedOut) return <><Header /><main id="main-content" className="p-auth-single"><AuthForm admin={admin} onSuccess={() => void refresh()} /></main></>;
  if (!data) return <><Header /><main id="main-content" className="p-auth-single"><Notice error={error} /><button className="p-button primary" onClick={() => { setError(''); setLoading(true); void refresh(); }}>Retry</button></main></>;
  const tabs = admin ? ['Users', 'Plans', 'Requests', 'Applications', 'API keys', 'Activity', 'Settings'] : ['Overview', 'Applications', 'API keys', 'Plans', 'Settings'];
  const users = admin ? data.users.filter(u => (u.email + ' ' + u.name).toLowerCase().includes(search.toLowerCase())) : [];
  const pending = data.requests.filter(r => r.status === 'pending');
  return <div className="p-workspace"><aside className="p-sidebar"><Brand /><div className="p-sidebar-context">{admin ? 'Admin panel' : 'Developer console'}</div><nav aria-label="Workspace navigation">{tabs.map(item => <button key={item} aria-current={tab === item ? 'page' : undefined} onClick={() => { setTab(item); setError(''); setNote(''); }}><span className="p-nav-label"><ProductIcon name={({ Overview: 'grid', Users: 'users', Plans: 'card', Requests: 'clock', Applications: 'code', 'API keys': 'key', Activity: 'refresh', Settings: 'settings' })[item]} size={18} />{item}</span>{item === 'Requests' && pending.length > 0 && <small>{pending.length}</small>}</button>)}</nav><div className="p-sidebar-bottom"><Link href="/docs">Integration docs <span aria-hidden="true">&#8599;</span></Link><Link href={admin ? '/developer' : '/'}>{admin ? 'Developer website' : 'Back to website'}</Link><div className="p-identity">{admin ? 'Administrator' : data.user.email}</div><button className="p-button quiet" disabled={busy} onClick={async () => { if (await run(admin ? 'admin/logout' : 'logout', 'POST', {})) { setData(null); setSignedOut(true); } }}>Log out</button></div></aside>
    <main id="main-content" className="p-main"><header className="p-workspace-top"><span>MUVLK / {admin ? 'Administration' : 'Workspace'}</span><div className="p-top-actions"><ThemeToggle /><button className="p-button quiet" disabled={busy} onClick={() => void refresh()}><ProductIcon name="refresh" size={16} />Refresh</button></div></header><div className="p-page-heading"><div><h1>{tab}</h1><p>{admin ? { Users: 'Manage developer accounts and their access', Plans: 'Set pricing, permissions and API limits', Requests: 'Review developer plan requests', Applications: 'Manage SDK applications and their access', 'API keys': 'Issue and revoke access for developers', Activity: 'Recent administrative changes', Settings: 'Manage administrator credentials' }[tab] : { Overview: 'Your plan and integration access', Applications: 'Register products for encrypted SDK messaging', 'API keys': 'Manage the credentials for your backend', Plans: 'Choose a plan for your integration', Settings: 'Manage your account password' }[tab]}</p></div>{tab === 'Plans' && admin && <button className="p-button primary" disabled={busy} onClick={() => setModal({ type: 'plan' })}>Create plan</button>}{tab === 'API keys' && <button className="p-button primary" disabled={busy || (admin ? !data.users.some(u => u.accessActive) : !data.user.accessActive)} onClick={() => setModal({ type: 'key' })}>Create API key</button>}</div><Notice error={error} note={note} />
      {!admin && tab === 'Overview' && <><section className="p-account-summary"><div><span className="p-eyebrow">Assigned plan</span><h2>{data.user.plan?.name || 'No plan assigned'}</h2><p>{data.user.plan ? `${money(data.user.plan)} / ${data.user.plan.interval}` : 'Request a plan to enable your API access'}</p><button className="p-button quiet" onClick={() => setTab('Plans')}>View plans <span aria-hidden="true">&rarr;</span></button></div><dl><div><dt>API access</dt><dd><span className={'p-status ' + (data.user.accessActive ? 'active' : '')}>{data.user.accessActive ? 'Active' : 'Not active'}</span></dd></div><div><dt>Active API keys</dt><dd>{data.user.keyCount} / {data.user.plan?.apiKeyQuota || 0}</dd></div><div><dt>Requests per minute</dt><dd>{data.user.plan?.rateLimit || 0}</dd></div><div><dt>Plan expiry</dt><dd>{data.user.planId ? date(data.user.planExpiresAt) : 'No plan'}</dd></div></dl></section>{pending.length > 0 && <div className="p-notice" role="status">Your {data.plans.find(p => p.id === pending[0].planId)?.name || pending[0].planId} plan request is waiting for admin review</div>}<section className="p-panel"><div className="p-section-heading"><h2>Start with one request</h2><Link href="/docs">Read the docs <span aria-hidden="true">&rarr;</span></Link></div><p>Use your API key from your backend to check your account access</p><div className="p-terminal"><div className="p-terminal-top"><span className="p-method">GET</span> /api/v1/account</div><pre><code>{'curl "$MUVLK_URL/api/v1/account" \\\n  -H "Authorization: Bearer $MUVLK_API_KEY"'}</code></pre></div></section></>}
      {admin && tab === 'Users' && <><div className="p-stats"><div><span>Developers</span><strong>{data.users.length}</strong></div><div><span>Active API access</span><strong>{data.users.filter(u => u.accessActive).length}</strong></div><div><span>Pending requests</span><strong>{pending.length}</strong></div></div><section className="p-panel"><div className="p-section-heading"><h2>All developers</h2><label className="p-search"><span className="p-sr-only">Search users</span><input type="search" placeholder="Search name or email" value={search} onChange={e => setSearch(e.target.value)} /></label></div><div className="p-table-wrap" tabIndex={0} role="region" aria-label="Developer accounts"><table><thead><tr><th>Developer</th><th>Plan</th><th>Account</th><th>API access</th><th>Keys</th><th>Expiry</th><th><span className="p-sr-only">Actions</span></th></tr></thead><tbody>{users.map(u => <tr key={u.id}><td><strong>{u.name}</strong><span className="p-row-secondary p-wrap">{u.email}</span></td><td>{u.plan?.name || 'No plan'}</td><td>{u.status === 'active' ? 'Active' : 'Suspended'}</td><td><span className={'p-status ' + (u.accessActive ? 'active' : '')}>{u.accessActive ? 'Enabled' : 'Disabled'}</span></td><td>{u.keyCount}</td><td>{u.planId ? date(u.planExpiresAt) : '-'}</td><td><div className="p-row-actions"><button className="p-button quiet" disabled={busy} onClick={() => setModal({ type: 'user', value: u })}>Edit</button><button className="p-button danger" disabled={busy} aria-label={`Delete ${u.email}`} onClick={() => { if (window.confirm(`Delete ${u.email} and all their API keys? This cannot be undone.`)) void run(`admin/users?id=${u.id}`, 'DELETE', undefined, 'User deleted'); }}>Delete</button></div></td></tr>)}</tbody></table>{!users.length && <div className="p-empty">{search ? 'No users match this search' : 'No developers yet. New signups will appear here.'}</div>}</div></section></>}
      {tab === 'Plans' && <div className="p-plans">{data.plans.map(p => <section className="p-plan" key={p.id}><div className="p-section-heading"><h2>{p.name}</h2>{admin && <span className={'p-status ' + (p.active ? 'active' : '')}>{p.active ? 'Available' : 'Disabled'}</span>}</div><p>{p.description}</p><div className="p-price">{money(p)} <small>/ {p.interval}</small></div><dl><div><dt>API keys</dt><dd>{p.apiKeyQuota}</dd></div><div><dt>Requests per minute</dt><dd>{p.rateLimit}</dd></div></dl><div className="p-plan-scopes">{p.scopes.map(s => <code key={s}>{s}</code>)}</div>{admin ? <div className="p-row-actions"><button className="p-button primary" disabled={busy} onClick={() => setModal({ type: 'plan', value: p })}>Edit plan</button><button className="p-button danger" disabled={busy} onClick={() => { if (window.confirm(`Delete the ${p.name} plan?`)) void run(`admin/plans?id=${p.id}`, 'DELETE', undefined, 'Plan deleted'); }}>Delete</button></div> : <button className="p-button primary" disabled={busy || data.user.planId === p.id || pending.some(r => r.planId === p.id)} onClick={() => void run('requests', 'POST', { planId: p.id }, 'Plan requested. An admin will review it.')}>{data.user.planId === p.id ? 'Current plan' : pending.some(r => r.planId === p.id) ? 'Awaiting review' : 'Request plan'}</button>}</section>)}{!data.plans.length && <div className="p-empty">No plans are available yet</div>}{!admin && <p className="p-plan-note">Plan requests are reviewed by an administrator. Access begins after approval.</p>}</div>}
      {tab === 'API keys' && <section className="p-panel">{!admin && !data.user.accessActive && <div className="p-notice">API access requires an active plan assigned by an admin</div>}<KeyTable keys={data.keys} admin={admin} run={run} busy={busy} error={error} onKeyRotated={setRawKey} /></section>}
      {tab === 'Applications' && <SdkApplications Modal={Modal} data={data} admin={admin} run={run} busy={busy} error={error} onKeyRotated={setRawKey} />}
      {admin && tab === 'Requests' && <section className="p-panel"><div className="p-table-wrap" tabIndex={0} role="region" aria-label="Plan requests"><table><thead><tr><th>Developer</th><th>Requested plan</th><th>Date</th><th>Status</th><th><span className="p-sr-only">Actions</span></th></tr></thead><tbody>{data.requests.map(r => <tr key={r.id}><td className="p-wrap">{r.email}</td><td>{r.planName || r.planId}</td><td>{date(r.createdAt)}</td><td>{r.status}</td><td>{r.status === 'pending' && <div className="p-row-actions"><button className="p-button primary" disabled={busy} onClick={() => void run(`admin/requests?id=${r.id}`, 'PATCH', { status: 'approved' }, 'Plan approved')}>Approve</button><button className="p-button quiet" disabled={busy} onClick={() => void run(`admin/requests?id=${r.id}`, 'PATCH', { status: 'rejected' }, 'Request rejected')}>Reject</button></div>}</td></tr>)}</tbody></table>{!data.requests.length && <div className="p-empty">No plan requests yet</div>}</div></section>}
      {admin && tab === 'Activity' && <section className="p-panel"><div className="p-table-wrap" tabIndex={0} role="region" aria-label="Administrative activity"><table><thead><tr><th>Action</th><th>Target</th><th>Date</th></tr></thead><tbody>{data.audit.map(a => <tr key={a.id}><td>{a.action.replaceAll('.', ' ')}</td><td className="p-wrap">{a.target}</td><td>{new Date(a.at).toLocaleString('en')}</td></tr>)}</tbody></table>{!data.audit.length && <div className="p-empty">No admin changes yet</div>}</div></section>}
      {tab === 'Settings' && <PasswordForm admin={admin} run={run} busy={busy} />}
      <footer className="p-workspace-footer">MUVLK Developer Platform <span>API v1</span></footer>
    </main>{modal?.type === 'user' && <UserEditor user={modal.value} plans={data.plans} run={run} busy={busy} error={error} onClose={close} />}{modal?.type === 'plan' && <PlanEditor plan={modal.value} scopes={data.scopes} run={run} busy={busy} error={error} onClose={close} />}{modal?.type === 'key' && <KeyEditor integration={data.sdkIntegration} admin={admin} users={admin ? data.users.filter(u => u.accessActive) : undefined} user={!admin ? data.user : undefined} scopes={data.scopes} run={run} busy={busy} error={error} onClose={close} />}{rawKey && <RawKey value={rawKey} onClose={() => setRawKey('')} />}
  </div>;
}
