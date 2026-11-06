'use client';
import { useEffect, useRef, useState } from 'react';
import ThemeToggle from '../../../components/ThemeToggle';
import { actionPayload, base32 } from '../../../lib/owner/protocol.mjs';
import './owner.css';

const messages = {
  SETUP_NOT_ENABLED: 'Owner access has not been enabled on this deployment. The bot remains disabled.',
  CONTROL_NOT_ENABLED: 'Worker controls are disabled on this deployment. Owner access can be configured independently.',
  UNAVAILABLE: 'Private setup is unavailable. No operation was confirmed. Contact the deployment owner.',
  AUTHENTICATION_FAILED: 'Verification failed. Use a new authenticator code and check any other required sign-in details.',
  OWNER_SETUP_REQUIRED: 'Owner setup is not complete. Finish first-time activation before signing in.',
  BOOTSTRAP_UNAVAILABLE: 'The one-time activation window has ended or is unavailable. A fresh private activation package must be installed before setup can continue.',
  ENROLLMENT_CODE_INVALID: 'The activation token is valid, but this code does not match the QR on this page. Scan this QR into Google Authenticator, enable automatic time on your phone, then enter a new code from that entry.',
  OWNER_REQUIRED: 'Your private session has expired. Sign in again.',
  RATE_LIMITED: 'Too many attempts. Please try again later.',
  CSRF_REJECTED: 'The security check expired. Reload this page and try again.',
  REAUTHENTICATION_REQUIRED: 'Your approval expired. Verify your identity again.',
  INVALID_SUPAVISOR_HOST: 'Enter only the pooler hostname copied from Supabase Connect, without a URL, port or credentials.',
  INVALID_ACCOUNT: 'Enter a valid international WhatsApp number, including the country code.',
  ACCOUNTS_MUST_DIFFER: 'The bot account must be different from your personal administrator account.',
  WORKER_UNAVAILABLE: 'The private worker is offline or configuration is incomplete.',
  COMMAND_UNRESOLVED: 'The previous operation is unresolved. Review its result before taking another action.',
  PAIRING_PREREQUISITES_REQUIRED: 'Pairing is locked until credentials, encrypted storage and independent recovery are verified.',
  RECOVERY_REQUIRED: 'A verified independent backup and restoration check are required for this exact state.',
  BRIDGE_CONFIGURATION_MISMATCH: 'The saved identities do not match the authorized billing bridge configuration.',
  INVALID_PAYMENT_REVIEW: 'Check the payment reference and include a reason when declining a payment.',
  INVALID_RECOVERY_PROOF: 'Choose a signed restoration receipt from your independent backup custodian.',
};
const actionLabels = { configure: 'Save private configuration', verify: 'Verify prerequisites', pair: 'Start private pairing', cancel: 'Cancel pairing', disconnect: 'Disconnect bot', recover: 'Recover saved connection', 'recovery-proof': 'Install restoration receipt', billing: 'Confirm payment decision' };
function Shield() { return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M12 3 4.5 6v5c0 4.6 3.2 7.5 7.5 10 4.3-2.5 7.5-5.4 7.5-10V6L12 3Z"/><path d="m8.5 12 2.4 2.4 4.6-4.8"/></svg>; }
function pastePrivateValue(event, pattern, compact = false) {
  const copied = event.clipboardData.getData('text').trim(), value = compact ? copied.replace(/\s/g, '') : copied;
  if (pattern.test(value)) { event.preventDefault(); event.currentTarget.value = value; }
}
const duration = seconds => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
function Credentials({ prefix = '', passwordRequired = false }) { return <>
  {passwordRequired && <label htmlFor={prefix + 'password'}>Owner password<input id={prefix + 'password'} name="password" type="password" autoComplete="current-password" minLength={16} maxLength={128} required placeholder="Your private owner password" /></label>}
  <label htmlFor={prefix + 'code'}>Authenticator code<input id={prefix + 'code'} name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required placeholder="6-digit code" onPaste={event => pastePrivateValue(event, /^[0-9]{6}$/, true)} /></label>
  <p className="ow-help">Codes can be used once. If you just signed in, wait for the next code.</p>
</>; }
function Badge({ value }) { return <span className={`ow-badge ${['verified','connected','completed'].includes(value) ? 'ow-good' : ''}`}><i />{value || 'unknown'}</span>; }

export default function OwnerSetup({ enabled = true }) {
  const [session, setSession] = useState(null), [view, setView] = useState(null), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false), [pending, setPending] = useState(null), [enrollment, setEnrollment] = useState(null), [orders, setOrders] = useState(null);
  const [remaining, setRemaining] = useState(0), dialog = useRef(null), alive = useRef(true);
  const [cooldownUntil, setCooldownUntil] = useState(0), [cooldown, setCooldown] = useState(0), [bootstrapRemaining, setBootstrapRemaining] = useState(0), enrolling = useRef(false);
  function acceptSession(data) {
    setSession({ ...data, bootstrapDeadline: Date.now() + (data.bootstrapExpiresInSeconds || 0) * 1000 });
    setCooldownUntil(Date.now() + (data.retryAfterSeconds || 0) * 1000);
    setCooldown(data.retryAfterSeconds || 0); setBootstrapRemaining(data.bootstrapExpiresInSeconds || 0);
    if (!data.setupRequired) setEnrollment(null);
  }
  async function api(operation, input, csrf = session?.csrf) {
    const response = await fetch('/api/owner/' + operation, { method: input === undefined ? 'GET' : 'POST', credentials: 'same-origin', cache: 'no-store', redirect: 'error',
      headers: input === undefined ? {} : { 'Content-Type': 'application/json', 'X-Muvlk-Owner-CSRF': csrf || '' }, ...(input === undefined ? {} : { body: JSON.stringify(input) }) });
    const data = await response.json();
    if (!response.ok) {
      if (data.error === 'OWNER_REQUIRED') {
        setSession(null); setView(null); setOrders(null); setPending(null);
        const fresh = await fetch('/api/owner/session', { credentials: 'same-origin', cache: 'no-store' });
        if (fresh.ok) acceptSession(await fresh.json());
      }
      if (data.error === 'RATE_LIMITED' && Number.isInteger(data.retryAfterSeconds) && data.retryAfterSeconds > 0) {
        setCooldownUntil(Date.now() + data.retryAfterSeconds * 1000); setCooldown(data.retryAfterSeconds);
      }
      const failure = new Error(messages[data.error] || 'This operation could not be completed. Review the private configuration.');
      failure.code = data.error; throw failure;
    }
    return data;
  }
  useEffect(() => {
    alive.current = true;
    if (!enabled) return () => { alive.current = false; };
    api('session').then(data => { if (alive.current) acceptSession(data); }).catch(e => { if (alive.current) setError(e.message); });
    return () => { alive.current = false; };
  }, [enabled]); // Session credentials are deliberately kept in memory only.
  useEffect(() => {
    const update = () => {
      setCooldown(Math.max(0, Math.ceil((cooldownUntil - Date.now()) / 1000)));
      setBootstrapRemaining(Math.max(0, Math.ceil(((session?.bootstrapDeadline || 0) - Date.now()) / 1000)));
    };
    update(); const timer = setInterval(update, 1000); return () => clearInterval(timer);
  }, [cooldownUntil, session?.bootstrapDeadline]);
  useEffect(() => {
    if (!session?.authenticated) return;
    let cancelled = false, timer;
    async function refresh() {
      if (!document.hidden) {
        try { const data = await api('status'); if (!cancelled && !document.hidden) setView(data); }
        catch (e) { if (!cancelled) { setView(null); setError(e.message); } }
      }
      if (!cancelled) timer = setTimeout(refresh, 3000);
    }
    const hide = () => { if (document.hidden) setView(previous => previous ? { ...previous, status: { ...previous.status, qr: undefined } } : previous); };
    document.addEventListener('visibilitychange', hide); void refresh();
    return () => { cancelled = true; clearTimeout(timer); document.removeEventListener('visibilitychange', hide); };
  }, [session?.authenticated]);
  useEffect(() => { if (pending) dialog.current?.showModal(); else { dialog.current?.close(); dialog.current?.querySelector('form')?.reset(); } }, [pending]);
  useEffect(() => {
    const update = () => setRemaining(Math.max(0, Math.ceil(((view?.pairingExpiresAt || 0) - Date.now()) / 1000)));
    update(); const timer = setInterval(update, 1000); return () => clearInterval(timer);
  }, [view?.pairingExpiresAt]);
  async function enroll() {
    if (enrollment || enrolling.current || busy || !session?.bootstrapAvailable || bootstrapRemaining <= 0) return;
    enrolling.current = true; setBusy(true); setError('');
    try {
      const secret = base32(crypto.getRandomValues(new Uint8Array(20)));
      const { default: QRCode } = await import('qrcode');
      const qr = await QRCode.toDataURL(`otpauth://totp/Muvlk:Owner?secret=${secret}&issuer=Muvlk&algorithm=SHA1&digits=6&period=30`, { width: 220, margin: 2 });
      setEnrollment({ secret, qr });
    } catch { setError('Authenticator enrollment could not be prepared.'); }
    finally { enrolling.current = false; setBusy(false); }
  }
  async function signIn(event) {
    event.preventDefault();
    if (busy || cooldown > 0 || (session?.setupRequired && (!enrollment || bootstrapRemaining <= 0))) return;
    setBusy(true); setError('');
    const form = event.currentTarget, fields = new FormData(form);
    try {
      const result = await api(enrollment ? 'bootstrap' : 'login', { ...(fields.has('password') ? { password: fields.get('password') } : {}), code: fields.get('code'), ...(enrollment ? { token: fields.get('token'), secret: enrollment.secret, method: 'authenticator' } : {}) });
      form.reset(); setEnrollment(null); acceptSession(result);
    } catch (e) {
      setError(enrollment && e.code === 'AUTHENTICATION_FAILED' ? 'The activation token was not accepted. Use the private token from the same fresh package installed for this deployment.' : e.message);
      if (['BOOTSTRAP_UNAVAILABLE', 'OWNER_SETUP_REQUIRED', 'CSRF_REJECTED'].includes(e.code)) {
        try {
          acceptSession(await api('session'));
          if (e.code === 'CSRF_REJECTED') setError('The security check was refreshed. Keep this QR and submit a new authenticator code once.');
        } catch { /* Preserve the original safe error and current QR. */ }
      }
    }
    finally { setBusy(false); }
  }
  function propose(action, payload = {}) {
    setError(''); setNotice('');
    try { setPending({ action, payload: actionPayload(action, payload) }); } catch (e) { setError(messages[e.code] || 'Check the private configuration.'); }
  }
  async function confirm(event) {
    event.preventDefault(); if (busy || cooldown > 0) return; setBusy(true); setError('');
    const form = event.currentTarget, fields = new FormData(form);
    try {
      const grant = await api('reauthenticate', { ...pending, ...(fields.has('password') ? { password: fields.get('password') } : {}), code: fields.get('code') });
      await api('action', { ...pending, ticket: grant.ticket });
      form.reset(); setNotice(pending.action === 'configure' ? 'Private configuration saved. Verify prerequisites when the worker is available.' : pending.action === 'billing' ? 'Payment decision recorded.' : 'Operation authorized. Its result will appear here.');
      if (pending.action === 'billing') setOrders(null);
      setPending(null); setView(await api('status'));
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  async function refreshSetup() { setBusy(true); setError(''); try { acceptSession(await api('session')); } catch (e) { setError(e.message); } finally { setBusy(false); } }
  async function logout() { setBusy(true); try { await api('logout', {}); setView(null); setOrders(null); acceptSession(await api('session')); } catch (e) { setError(e.message); } finally { setBusy(false); } }
  const status = view?.status || {};
  const passwordRequired = session?.loginMethod === 'password-totp';
  return <div className="ow-shell">
    <header className="ow-top"><a href="/" className="ow-brand" aria-label="Muvlk home"><span className="ow-mark">m</span>muvlk<span className="ow-separator"/> <span className="ow-private">Owner workspace</span></a><div className="ow-top-actions"><span className="ow-private-label"><Shield/>Private access</span><ThemeToggle/>{session?.authenticated && <button className="ow-link" onClick={logout} disabled={busy}>Sign out</button>}</div></header>
    <main className="ow-main">
      <div className="ow-heading"><div><p className="ow-eyebrow">OWNER WORKSPACE</p><h1>WhatsApp administration<span>.</span></h1><p className="ow-lede">Sign in, connect your bot and manage your workspace.</p></div><div className="ow-heading-icon"><Shield/></div></div>
      {error && !pending && <div className="ow-alert" role="alert">{error}</div>}
      {notice && <div className="ow-notice" role="status">{notice}</div>}
      {!enabled ? <section className="ow-card ow-login" aria-label="Owner setup status"><span className="ow-card-kicker">OWNER SIGN-IN</span><h2>Your bot workspace is here</h2><p className="ow-muted">Owner sign-in is not available on this deployment yet. Complete the one-time enrollment configuration, then return here to sign in with Google Authenticator.</p><p className="ow-help">No bot is connected or account access granted by opening this page.</p><a className="ow-link" href="/">Back to Muvlk</a></section> : !session?.authenticated ? <section className="ow-login-grid">
        <div className="ow-card ow-login"><span className="ow-card-kicker">OWNER SIGN-IN</span><h2>{enrollment ? 'Connect Google Authenticator' : session?.setupRequired ? 'Finish owner setup' : 'Sign in to your bot'}</h2><p className="ow-muted">{enrollment ? 'Scan this QR in Google Authenticator once. Enter your private activation token and the current six-digit code to finish.' : session?.setupRequired ? 'Your owner account has not been created yet. Complete one-time activation to register Google Authenticator.' : passwordRequired ? 'This account uses an owner password and authenticator code.' : 'Enter the current six-digit code from your enrolled Google Authenticator.'}</p>
          {!session && <p className="ow-help">Checking owner setup...</p>}
          {session?.setupRequired && (bootstrapRemaining > 0 ? <p className="ow-help">Activation window remaining: <strong>{duration(bootstrapRemaining)}</strong></p> : <div className="ow-inline-note" role="status">The activation window has ended or is unavailable. Install a fresh private activation package, then select Check setup status. Scanning a QR alone does not create your owner account.</div>)}
          {cooldown > 0 && <p className="ow-inline-note" role="status">Too many attempts. Retry in <strong>{duration(cooldown)}</strong>. Waiting or checking setup status does not extend this timer.</p>}
          {enrollment && <div className="ow-enrollment"><img src={enrollment.qr} width="220" height="220" alt="Owner authenticator enrollment QR"/><details><summary>Enter authenticator key manually</summary><code>{enrollment.secret}</code></details><p className="ow-help">Keep this page open until setup succeeds. Reloading generates a different QR on the next setup attempt; its code must come from the matching Authenticator entry.</p></div>}
          {(enrollment || (session && !session.setupRequired)) && <form onSubmit={signIn} className="ow-form">
            {enrollment && <label htmlFor="bootstrap-token">Private activation token<input id="bootstrap-token" name="token" type="password" autoComplete="off" required minLength={43} maxLength={43} onPaste={event => pastePrivateValue(event, /^[A-Za-z0-9_-]{43}$/)}/></label>}
            <Credentials passwordRequired={!enrollment && passwordRequired}/>
            <button className="ow-button ow-primary" disabled={busy || !session || cooldown > 0 || (session.setupRequired && bootstrapRemaining <= 0)}>{busy ? 'Verifying...' : enrollment ? 'Create owner access' : 'Sign in'}<span aria-hidden="true">&rarr;</span></button>
          </form>}
          {session?.bootstrapAvailable && !enrollment && bootstrapRemaining > 0 && <button className="ow-button ow-primary ow-enroll-button" disabled={busy || cooldown > 0} onClick={enroll}>First visit? Activate owner access</button>}
          <button className="ow-link" disabled={busy} onClick={refreshSetup}>Check setup status</button>
        </div>
        <aside className="ow-intro"><div className="ow-intro-icon"><Shield/></div><h2>Every sensitive action<br/>starts with you.</h2><p>Pair a separate WhatsApp account and keep billing administration in your hands.</p><ul><li><span>01</span><div><strong>Separate identities</strong><p>Your personal account approves. The dedicated bot account connects.</p></div></li><li><span>02</span><div><strong>Recovery before pairing</strong><p>Encrypted storage and an independent restore check must pass first.</p></div></li><li><span>03</span><div><strong>Private by design</strong><p>Short-lived pairing access. No credentials in your browser.</p></div></li></ul><div className="ow-intro-foot">The bot remains disabled until its safeguards pass.</div></aside>
      </section> : <>
        <div className="ow-section-line"><span><i className={view?.workerOnline ? 'ow-online-dot' : 'ow-offline-dot'}/>{view?.workerOnline ? 'Private worker online' : 'Waiting for private worker'}</span><span>{!view?.workerOnline && <button className="ow-link" disabled={busy} onClick={async () => { setBusy(true); try { await api('wake', {}); setNotice('Wake request sent. A sleeping service can take a minute to report.'); } catch (e) { setError(e.message); } finally { setBusy(false); } }}>Wake private worker</button>}</span></div>
        <section className="ow-status-grid" aria-label="System status">{[['Secure database', status.database, 'TLS, hostname and role checks'], ['WhatsApp connection', status.connection, 'Dedicated bot account'], ['Encrypted persistence', status.storage, 'PostgreSQL state and writer lease'], ['Independent recovery', status.recovery, 'Backup and isolated restoration']].map(([label, value, detail]) => <article className="ow-card ow-status-card" key={label}><span className="ow-card-kicker">{label}</span><Badge value={value}/><p>{detail}</p></article>)}</section>
        <div className="ow-work-grid"><section className="ow-card"><div className="ow-card-heading"><div><span className="ow-card-kicker">01 / CONFIGURATION</span><h2>Account &amp; connection</h2></div><span className="ow-small-lock"><Shield/></span></div><p className="ow-muted">Use the separate bot account and your personal administrator account. Saved numbers stay private.</p>
          {view?.config && <div className="ow-inline-note">Both accounts are configured and distinct. Saved host: <strong>{view.config.hostname}</strong></div>}
          <form className="ow-form" onSubmit={event => { event.preventDefault(); const fields = new FormData(event.currentTarget); propose('configure', Object.fromEntries(fields)); }}>
            <label htmlFor="bot-number">Dedicated bot number<input id="bot-number" name="botNumber" type="tel" autoComplete="off" required maxLength={26} placeholder="+ Country code and number"/></label>
            <label htmlFor="admin-number">Your administrator number<input id="admin-number" name="adminNumber" type="tel" autoComplete="off" required maxLength={26} placeholder="+ Your personal WhatsApp number"/></label>
            <label htmlFor="pooler-host">Supavisor hostname<input id="pooler-host" name="hostname" type="text" autoComplete="off" spellCheck="false" required maxLength={253} placeholder="Paste hostname from Supabase Connect"/></label><p className="ow-help">Copy the actual pooler host from your project&apos;s Connect dialog. Enter the hostname only. Passwords and connection strings are never entered here.</p>
            <button className="ow-button ow-secondary" type="submit">Save private configuration <span aria-hidden="true">&rarr;</span></button>
          </form>
        </section><section className="ow-card ow-pair-card"><div className="ow-card-heading"><div><span className="ow-card-kicker">02 / LINKED DEVICES</span><h2>Pair your bot privately</h2></div><Badge value={status.connection}/></div>
          <div className={`ow-qr-area ${status.qr && remaining > 0 ? 'ow-has-qr' : ''}`}>{status.qr && remaining > 0 ? <><img src={status.qr} alt="Private WhatsApp Linked Devices QR" width="260" height="260"/><strong>Pairing authorization expires in {remaining}s</strong><p>Open WhatsApp on the dedicated bot phone, then Linked Devices &rarr; Link a Device.</p></> : <><div className="ow-qr-placeholder"><Shield/></div><h3>{status.canPair ? 'Ready for your approval' : 'Pairing is protected'}</h3><p>{status.canPair ? 'Verify your identity to reveal a short-lived QR for the dedicated bot account.' : 'Verify credentials, durable encrypted state and independent recovery before linking a device.'}</p><span className="ow-lock-caption">QR visible only to the approving owner session</span></>}</div>
          <div className="ow-pair-checks"><div><span>Account separation</span><Badge value={view?.config ? 'verified' : 'unknown'}/></div><div><span>Private billing bridge</span><Badge value={status.bridge}/></div></div>
          <div className="ow-button-row"><button className="ow-button ow-secondary" onClick={() => propose('verify')} disabled={!view?.workerOnline || busy}>Verify prerequisites</button><button className="ow-button ow-primary" onClick={() => propose('pair')} disabled={!status.canPair || busy}>Reveal pairing QR</button></div>
          {status.connection === 'pairing' && <button className="ow-link" onClick={() => propose('cancel')}>Cancel pairing</button>}
          {status.error && <p className="ow-help" role="status">{messages[status.error] || ({ CONFIGURATION_REQUIRED: 'Save configuration and verify the private worker prerequisites.', DATABASE_UNAVAILABLE: 'Database verification failed. Check the installed runtime credentials and exact hostname.', STATE_UNAVAILABLE: 'Encrypted state or its writer lease needs operator review.', IDENTITY_MISMATCH: 'The linked account did not match the configured bot account.', CONTROL_UNAVAILABLE: 'The private worker is not reporting. Pairing remains locked.', PAIRING_EXPIRED: 'Pairing authorization expired. State was preserved.', ACTION_REFUSED: 'The action was refused. Review configuration and recovery evidence.' }[status.error])}</p>}
        </section></div>
        <section className="ow-card ow-recovery-row"><div><span className="ow-card-kicker">03 / CONNECTION MANAGEMENT</span><h2>Disconnect safely. Recover deliberately.</h2><p className="ow-muted">Disconnect preserves encrypted state. Recovery never replaces an identity or takes over a stale writer lease.</p><label className="ow-receipt" htmlFor="recovery-receipt">Signed restoration receipt<input id="recovery-receipt" type="file" accept=".json,application/json" onChange={async event => { const file = event.target.files?.[0]; event.target.value = ''; if (!file) return; if (file.size > 8192) { setError(messages.INVALID_RECOVERY_PROOF); return; } try { propose('recovery-proof', { receipt: await file.text() }); } catch { setError(messages.INVALID_RECOVERY_PROOF); } }}/></label></div><div className="ow-button-row"><button className="ow-button ow-secondary" onClick={() => propose('disconnect')} disabled={!view?.workerOnline || busy}>Disconnect</button><button className="ow-button ow-secondary" onClick={() => propose('recover')} disabled={!status.canRecover || busy}>Recover connection</button></div></section>
        <div className="ow-work-grid"><section className="ow-card"><div className="ow-card-heading"><div><span className="ow-card-kicker">BILLING OPERATIONS</span><h2>Payment review</h2></div><button className="ow-link" onClick={async () => { try { setOrders((await api('billing')).orders); } catch (e) { setError(e.message); } }}>Load reviews</button></div><p className="ow-muted">Review the transaction in your receiving account before approving. Each decision requires fresh verification.</p>{orders?.length === 0 && <p className="ow-empty">No payments are awaiting review.</p>}{orders?.map(order => <article className="ow-order" key={order.orderId}><strong>{order.customerName || 'Customer'} &middot; {order.amount} {order.currency}</strong><p>{order.planId} / {order.methodName}</p><p>Transaction: {order.transactionId}</p><form onSubmit={event => { event.preventDefault(); const fields = new FormData(event.currentTarget); propose('billing', { orderId: order.orderId, approve: event.nativeEvent.submitter.value === 'approve', reason: String(fields.get('reason') || '') }); }}><label htmlFor={'reason-' + order.orderId}>Review note<input id={'reason-' + order.orderId} name="reason" maxLength={500} placeholder="Required when declining"/></label><div className="ow-button-row"><button className="ow-button ow-secondary" value="reject">Decline</button><button className="ow-button ow-primary" value="approve">Approve payment</button></div></form></article>)}</section>
          <section className="ow-card"><span className="ow-card-kicker">PRIVATE ACTIVITY</span><h2>Recent security events</h2>{view?.command && <p className="ow-command">{actionLabels[view.command.action]} <Badge value={view.command.state}/></p>}<ul className="ow-audit">{view?.audit?.map((item, index) => <li key={index}><div><strong>{item.action.replaceAll('_', ' ')}</strong><span>{item.outcome}</span></div><time>{new Date(item.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time></li>)}</ul><p className="ow-help">Activity contains action names and outcomes. No credentials, account numbers or QR values are logged.</p></section></div>
      </>}
      <footer className="ow-footer"><span><Shield/> Owner access only</span><span>Encrypted state &middot; Explicit approvals &middot; Private recovery</span></footer>
    </main>
    <dialog ref={dialog} className="ow-dialog" onCancel={event => { if (busy) event.preventDefault(); else setPending(null); }}><div className="ow-dialog-inner"><span className="ow-card-kicker">FRESH OWNER VERIFICATION</span><h2>{actionLabels[pending?.action]}</h2><p className="ow-muted">This approval applies only to this action and expires in 90 seconds.</p>{pending?.action === 'pair' && <div className="ow-inline-note">Use only the dedicated bot phone. Pairing does not activate billing messages. A new recovery check is required afterward.</div>}{error && <div className="ow-alert" role="alert">{error}</div>}<form className="ow-form" onSubmit={confirm}><Credentials prefix="reauth-" passwordRequired={passwordRequired}/><div className="ow-button-row"><button type="button" className="ow-button ow-secondary" disabled={busy} onClick={() => { setPending(null); setError(''); }}>Cancel</button><button className="ow-button ow-primary" disabled={busy || cooldown > 0}>{busy ? 'Verifying...' : cooldown > 0 ? 'Retry in ' + duration(cooldown) : 'Verify and continue'}</button></div></form></div></dialog>
  </div>;
}
