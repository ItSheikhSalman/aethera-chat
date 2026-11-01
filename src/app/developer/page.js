'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import AppNav from '@/components/AppNav';
import ProductIcon from '@/components/ProductIcon';
import PlanPicker from '@/components/PlanPicker';

export default function DeveloperPortal() {
  const [session, setSession] = useState(null), [code, setCode] = useState(''), [phone, setPhone] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const [availabilityError, setAvailabilityError] = useState('');
  useEffect(() => {
    let active = true, pending = false, authenticated = false;
    async function refreshSession() {
      if (pending) return;
      pending = true;
      try {
        const response = await fetch('/api/auth/session', { cache: 'no-store', signal: AbortSignal.timeout(10000) });
        if (!response.ok) throw new Error('Could not load sign-in.');
        const data = await response.json();
        if (active) { authenticated = data.authed; setSession(data); setAvailabilityError(''); }
      } catch {
        if (active) setAvailabilityError('Cannot reach the website right now. Sign-in availability will update when the connection returns.');
      } finally { pending = false; }
    }
    const refreshVisible = () => { if (document.visibilityState === 'visible') refreshSession(); };
    refreshSession();
    const timer = setInterval(() => { if (!authenticated) refreshVisible(); }, 15000);
    window.addEventListener('focus', refreshVisible);
    document.addEventListener('visibilitychange', refreshVisible);
    return () => { active = false; clearInterval(timer); window.removeEventListener('focus', refreshVisible); document.removeEventListener('visibilitychange', refreshVisible); };
  }, []);
  async function signIn(event) {
    event.preventDefault(); setBusy(true); setError('');
    try {
      const response = await fetch('/api/auth/wa/verify-otp', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code, phone }), signal: AbortSignal.timeout(15000) });
      const result = await response.json().catch(() => ({ error: 'Sign-in is temporarily unavailable. Please try again.' }));
      if (!response.ok || !result.success) throw new Error(result.error || 'Could not verify your code. Please try again.');
      location.assign('/console');
    } catch (e) { setError(['TypeError', 'TimeoutError', 'AbortError'].includes(e.name) ? 'Cannot reach the website right now. Refresh this page and try again when it is online.' : e.message); setBusy(false); }
  }
  return <div className="developer-page"><AppNav section="Developers" />
    <main className="developer-content">
      <div className="developer-breadcrumb"><span>Platform</span><ProductIcon name="chevron" size={12} />Developers</div>
      <section className="developer-hero" id="sign-in">
        <div className="developer-intro"><div className="section-kicker"><ProductIcon name="code" size={16}/> MUVLK FOR DEVELOPERS</div><h1>Real conversations.<br />Inside your product.</h1><p>Add private chat, video and screen sharing to your application. One room API, a ready-to-use embed, and a workspace for your keys and billing.</p>
          <div className="developer-steps">{[
            ['message', 'Verify your number', 'Enter your WhatsApp number and send login to the bot.'],
            ['key', 'Open your workspace', 'Enter your code here. Your WhatsApp number is your account.'],
            ['code', 'Build your integration', 'Choose a plan, create an API key, and connect your product.']
          ].map(([icon,title,description],i) => <div key={title}><span className="step-icon"><ProductIcon name={icon} size={19}/></span><div><small>0{i+1}</small><h3>{title}</h3><p>{description}</p></div></div>)}</div>
          <Link className="product-text-button" href="/docs">Read the documentation<ProductIcon name="arrow" size={16}/></Link>
        </div>
        <div className="developer-login">
          <div className="login-symbol"><ProductIcon name={session?.authed ? 'building' : 'lock'} size={26}/></div>
          <span className="section-kicker">DEVELOPER ACCESS</span>
          <h2>{session?.authed ? 'Welcome back.' : 'Open your workspace.'}</h2>
          <p>{session?.authed ? 'Your workspace is connected to WhatsApp +' + session.phone + '.' : 'Start a conversation with our WhatsApp bot, then enter the code it sends you.'}</p>
          {session?.authed ? <><div className="login-account"><ProductIcon name="shield"/><span>WhatsApp verified<strong>{session.subscription?.status === 'active' ? session.subscription.planId + ' plan' : 'Ready to choose a plan'}</strong></span></div><Link href="/console" className="product-button">Open console<ProductIcon name="arrow" size={17}/></Link><button className="product-text-button" onClick={async () => { await fetch('/api/auth/logout',{method:'POST'}); location.reload(); }}>Sign out</button></> : <>
            <label htmlFor="developer-phone">Your WhatsApp number</label><input id="developer-phone" type="tel" value={phone} onChange={e => setPhone(e.target.value.replace(/[^0-9+ ()-]/g, '').slice(0,24))} placeholder="+92 300 1234567" autoComplete="tel" required aria-describedby="phone-help"/><p id="phone-help" className="field-hint">Include your country code. Use this number to message the bot.</p>
            {availabilityError ? <div className="product-alert" role="status">{availabilityError}</div> : session?.whatsappConfigured && session?.whatsappUrl ? <a className={`product-button whatsapp-action ${phone.replace(/\D/g,'').length < 8 ? 'is-disabled' : ''}`} aria-disabled={phone.replace(/\D/g,'').length < 8} onClick={e => { if (phone.replace(/\D/g,'').length < 8) { e.preventDefault(); setError('Enter your WhatsApp number first.'); } }} href={session.whatsappUrl} target="_blank" rel="noopener noreferrer"><ProductIcon name="message" size={18}/>Get a code on WhatsApp<ProductIcon name="arrow" size={16}/></a> : <div className="product-alert neutral">{session ? 'The operator has not connected WhatsApp yet. Sign-in will be available after setup.' : 'Checking sign-in availability...'}</div>}
            <div className="login-divider"><span>Already have your code?</span></div>
            <form onSubmit={signIn}><label htmlFor="developer-code">Sign-in code</label><input id="developer-code" className="code-input" value={code} onChange={e => setCode(e.target.value.replace(/[^0-9]/g,'').slice(0,8))} placeholder="0000 0000" inputMode="numeric" autoComplete="one-time-code" maxLength={8} required aria-describedby="code-help"/><p id="code-help" className="field-hint">Eight digits. Expires after 10 minutes.</p>
              {error && <div className="product-alert" role="alert">{error}</div>}
              <button className="product-button" disabled={busy || code.length !== 8 || phone.replace(/\D/g,'').length < 8}>{busy ? 'Signing in...' : 'Continue to workspace'}<ProductIcon name="chevron" size={16}/></button>
            </form>
            <div className="login-footnote"><ProductIcon name="shield" size={15}/>No password to remember. No extra account to create.</div>
          </>}
        </div>
      </section>
      <PlanPicker authed={Boolean(session?.authed)} />
      <section className="developer-bottom"><ProductIcon name="code" size={25}/><div><h3>From your first request to your next release.</h3><p>Console keys serve the room API. Direct SDK application registration is operator-controlled.</p></div><Link href="/docs" className="product-button secondary">Explore the docs<ProductIcon name="arrow" size={16}/></Link></section>
    </main><footer className="product-footer"><span>muvlk / Developer platform</span><Link href="/status">Service status</Link><Link href="/">Back to conversations</Link></footer>
  </div>;
}
