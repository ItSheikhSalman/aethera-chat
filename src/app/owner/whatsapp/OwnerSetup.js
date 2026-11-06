'use client';
import { useEffect, useRef, useState } from 'react';
import ThemeToggle from '../../../components/ThemeToggle';
import OwnerConnection from './OwnerConnection';
import { actionPayload, base32 } from '../../../lib/owner/protocol.mjs';
import { wakeConnection, wakeMessages } from '../../../lib/owner/wakeConnection.mjs';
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
  WORKER_UNAVAILABLE: 'The private worker is offline or configuration is incomplete.',
  COMMAND_UNRESOLVED: 'The previous operation is unresolved. Review its result before taking another action.',
  PAIRING_PREREQUISITES_REQUIRED: 'Pairing is locked until credentials, encrypted storage and independent recovery are verified.',
  RECOVERY_REQUIRED: 'A verified independent backup and restoration check are required for this exact state.',
  BRIDGE_CONFIGURATION_MISMATCH: 'The saved identities do not match the authorized billing bridge configuration.',
  INVALID_PAYMENT_REVIEW: 'Check the payment reference and include a reason when declining a payment.',
  INVALID_RECOVERY_PROOF: 'Choose a signed restoration receipt from your independent backup custodian.',
};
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

export default function OwnerSetup({ enabled = true }) {
  const [session, setSession] = useState(null), [view, setView] = useState(null), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false), [enrollment, setEnrollment] = useState(null);
  const [remaining, setRemaining] = useState(0), alive = useRef(true);
  const [waking, setWaking] = useState(false), [wakeStatus, setWakeStatus] = useState(''), wakeRequest = useRef(null);
  const [cooldownUntil, setCooldownUntil] = useState(0), [cooldown, setCooldown] = useState(0), [bootstrapRemaining, setBootstrapRemaining] = useState(0), enrolling = useRef(false);
  function acceptSession(data) {
    setSession({ ...data, bootstrapDeadline: Date.now() + (data.bootstrapExpiresInSeconds || 0) * 1000 });
    setCooldownUntil(Date.now() + (data.retryAfterSeconds || 0) * 1000);
    setCooldown(data.retryAfterSeconds || 0); setBootstrapRemaining(data.bootstrapExpiresInSeconds || 0);
    if (!data.setupRequired) setEnrollment(null);
  }
  async function api(operation, input, csrf = session?.csrf, signal) {
    const response = await fetch('/api/owner/' + operation, { method: input === undefined ? 'GET' : 'POST', credentials: 'same-origin', cache: 'no-store', redirect: 'error',
      signal,
      headers: input === undefined ? {} : { 'Content-Type': 'application/json', 'X-Muvlk-Owner-CSRF': csrf || '' }, ...(input === undefined ? {} : { body: JSON.stringify(input) }) });
    const data = await response.json();
    if (!response.ok) {
      if (data.error === 'OWNER_REQUIRED') {
        setSession(null); setView(null);
        const fresh = await fetch('/api/owner/session', { credentials: 'same-origin', cache: 'no-store' });
        if (fresh.ok) acceptSession(await fresh.json());
      }
      if (operation !== 'wake' && data.error === 'RATE_LIMITED' && Number.isInteger(data.retryAfterSeconds) && data.retryAfterSeconds > 0) {
        setCooldownUntil(Date.now() + data.retryAfterSeconds * 1000); setCooldown(data.retryAfterSeconds);
      }
      const failure = new Error(messages[data.error] || 'This operation could not be completed. Review the private configuration.');
      failure.code = data.error; failure.retryAfterSeconds = data.retryAfterSeconds; throw failure;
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
  useEffect(() => () => { wakeRequest.current?.abort(); }, [session?.authenticated]);
  useEffect(() => {
    if (view?.workerOnline && waking) { wakeRequest.current?.abort(); setWaking(false); setWakeStatus('ready'); }
  }, [view?.workerOnline, waking]);
  useEffect(() => {
    const update = () => setRemaining(Math.max(0, Math.ceil(((view?.pairingExpiresAt || 0) - Date.now()) / 1000)));
    update(); const timer = setInterval(update, 1000); return () => clearInterval(timer);
  }, [view?.pairingExpiresAt]);
  useEffect(() => {
    if (['blocked', 'expired'].includes(view?.command?.state) || view?.status?.qr || view?.status?.connection === 'connected') setNotice('');
  }, [view?.command?.state, view?.status?.qr, view?.status?.connection]);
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
  async function propose(action, payload = {}) {
    if (busy) return;
    setError(''); setNotice(''); setWakeStatus('');
    try {
      const checked = actionPayload(action, payload);
      setBusy(true);
      await api('action', { action, payload: checked });
      setView(await api('status'));
      setNotice(action === 'configure' ? 'Bot settings saved. You can connect WhatsApp now.' : 'Request sent. Connection status updates automatically.');

    } catch (e) { setError(messages[e.code] || e.message || 'Check the bot settings.'); }
    finally { setBusy(false); }
  }
  async function refreshSetup() { setBusy(true); setError(''); try { acceptSession(await api('session')); } catch (e) { setError(e.message); } finally { setBusy(false); } }
  async function wake() {
    if (wakeRequest.current || busy) return;
    const controller = new AbortController(); wakeRequest.current = controller;
    setWaking(true); setWakeStatus('unreachable'); setError(''); setNotice('');
    try {
      await wakeConnection({ signal: controller.signal,
        request: () => api('wake', {}, session.csrf, AbortSignal.any([controller.signal, AbortSignal.timeout(15000)])),
        readStatus: async () => { const data = await api('status', undefined, session.csrf, controller.signal); if (!controller.signal.aborted) setView(data); return data; },
        onUpdate: state => { if (!controller.signal.aborted) setWakeStatus(state); },
      });
    } catch (e) { if (!controller.signal.aborted) { setError(e.message); setWakeStatus('timeout'); } }
    finally { if (wakeRequest.current === controller) { wakeRequest.current = null; if (alive.current) setWaking(false); } }
  }
  async function logout() { wakeRequest.current?.abort(); setWakeStatus(''); setBusy(true); try { await api('logout', {}); setView(null); acceptSession(await api('session')); } catch (e) { setError(e.message); } finally { setBusy(false); } }
  const passwordRequired = session?.loginMethod === 'password-totp';
  return <div className="ow-shell">
    <header className="ow-top"><a href="/" className="ow-brand" aria-label="Muvlk home"><span className="ow-mark">m</span>muvlk<span className="ow-separator"/> <span className="ow-private">Owner workspace</span></a><div className="ow-top-actions"><span className="ow-private-label"><Shield/>Private access</span><ThemeToggle/>{session?.authenticated && <button className="ow-link" onClick={logout} disabled={busy}>Sign out</button>}</div></header>
    <main className="ow-main">
      <div className="ow-heading"><div><p className="ow-eyebrow">OWNER WORKSPACE</p><h1>WhatsApp administration<span>.</span></h1><p className="ow-lede">Sign in, connect your bot and manage your workspace.</p></div><div className="ow-heading-icon"><Shield/></div></div>
      {error && <div className="ow-alert" role="alert">{error}</div>}
      {notice && <div className="ow-notice" role="status">{notice}</div>}
      {session?.authenticated && wakeStatus && <div className="ow-notice" role="status">{wakeMessages[wakeStatus]}</div>}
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
        <aside className="ow-intro"><div className="ow-intro-icon"><Shield/></div><h2>Connect once.<br/>Use WhatsApp.</h2><p>Use your WhatsApp number for the bot and plan approvals.</p><ul><li><span>01</span><div><strong>One WhatsApp number</strong><p>Your number runs the bot and approves requests in Message yourself.</p></div></li><li><span>02</span><div><strong>OTP and plans</strong><p>Developers request a login code or plan. You approve plan requests in WhatsApp.</p></div></li><li><span>03</span><div><strong>Private by design</strong><p>Short-lived pairing access. No credentials in your browser.</p></div></li></ul><div className="ow-intro-foot">Sign in once, connect the bot, then scan the WhatsApp QR.</div></aside>
      </section> : <>
        <OwnerConnection view={view} busy={busy} waking={waking} remaining={remaining} onConnect={() => propose('connect')} onCancel={() => propose('cancel')} onWake={wake}/>
        <details className="ow-advanced"><summary>Bot settings</summary><div className="ow-advanced-body">
          <section className="ow-card"><h2>One-time setup</h2><p className="ow-muted">Save your WhatsApp number and database hostname once. The same number runs the bot and approves plan requests.</p>
            {view?.config && <p className="ow-help">WhatsApp settings saved. Database: {view.config.hostname}</p>}
            <form className="ow-form" onSubmit={event => { event.preventDefault(); propose('configure', Object.fromEntries(new FormData(event.currentTarget))); }}>
              <label htmlFor="bot-number">WhatsApp number (bot and admin)<input id="bot-number" name="botNumber" type="tel" autoComplete="off" required maxLength={26} placeholder="+ Country code and number"/></label>
              <label htmlFor="pooler-host">Supavisor hostname<input id="pooler-host" name="hostname" type="text" autoComplete="off" spellCheck="false" required maxLength={253} placeholder="Hostname from Supabase Connect"/></label>
              <button className="ow-button ow-secondary" disabled={busy}>Save bot settings</button>
            </form>
          </section>
          <button className="ow-button ow-secondary" disabled={busy || !view?.controlsEnabled || !view?.workerOnline || ['queued', 'delivered'].includes(view?.command?.state)} onClick={() => propose('disconnect')}>Disconnect WhatsApp</button>
        </div></details>
      </>}
      <footer className="ow-footer"><span><Shield/> Owner access only</span><span>WhatsApp OTP &middot; Plans &middot; Administrator approvals</span></footer>
    </main>
  </div>;
}
