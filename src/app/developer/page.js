'use client';

import { useEffect, useState, useCallback } from 'react';

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

const ERROR_MESSAGES = {
  auth_not_configured: 'Whop login is not configured on this server yet.',
  payment_required: 'You signed in, but an active paid plan is required. Pick a plan below to get access.',
  bad_state: 'Login session expired or was tampered with. Please try again.',
  missing_code: 'Whop did not return an authorization code. Please try again.',
  no_email: 'Your Whop account has no email we can use. Add one on Whop, then retry.',
  no_token: 'Could not complete sign-in with Whop. Please try again.',
  login_failed: 'Sign-in failed. Please try again in a moment.',
};

export default function DeveloperPortal() {
  const [session, setSession] = useState(null);
  const [plans, setPlans] = useState([]);
  const [paymentsConfigured, setPaymentsConfigured] = useState(false);
  const [providerName, setProviderName] = useState('Whop');
  const [email, setEmail] = useState('');
  const [notice, setNotice] = useState('');
  const [busyPlan, setBusyPlan] = useState(null);
  const [error, setError] = useState('');
  const [billingInterval, setBillingInterval] = useState('month'); // 'month' | 'year'

  // Read ?error / ?email from the OAuth callback redirect.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const err = params.get('error');
    if (err) setError(ERROR_MESSAGES[err] || 'Something went wrong. Please try again.');
    const mail = params.get('email');
    if (mail) setEmail(mail);
  }, []);

  const loadSession = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/session', { cache: 'no-store' });
      const data = await res.json();
      setSession(data);
      if (data.email) setEmail((e) => e || data.email);
    } catch { /* offline */ }
  }, []);

  const loadPlans = useCallback(async () => {
    try {
      const res = await fetch('/api/v1/billing/plans', { cache: 'no-store' });
      const data = await res.json();
      setPlans(Array.isArray(data.plans) ? data.plans : []);
      setPaymentsConfigured(Boolean(data.paymentsConfigured));
      const primary = (data.providers || []).find((p) => p.configured) || (data.providers || [])[0];
      if (primary) setProviderName(primary.name);
    } catch { /* offline */ }
  }, []);

  useEffect(() => { loadSession(); loadPlans(); }, [loadSession, loadPlans]);

  const startCheckout = async (planId) => {
    setNotice('');
    const clean = email.trim().toLowerCase();
    if (!EMAIL_RE.test(clean)) { setNotice('Enter the email you use (or will use) on Whop first.'); return; }
    setBusyPlan(planId);
    try {
      const res = await fetch('/api/v1/billing/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ planId, email: clean, interval: billingInterval }),
      });
      const data = await res.json();
      if (res.ok && data.checkoutUrl) {
        window.location.href = data.checkoutUrl;
        return;
      }
      setNotice(data.hint || data.error || 'Could not start checkout.');
    } catch {
      setNotice('Network error starting checkout.');
    } finally {
      setBusyPlan(null);
    }
  };

  const authed = session?.authed;
  const authConfigured = session?.authConfigured;

  return (
    <main style={{ minHeight: '100vh', background: '#090d16', color: '#e2e8f0', padding: '48px 20px' }}>
      <div style={{ maxWidth: 960, margin: '0 auto' }}>
        {/* Header */}
        <div style={{ textAlign: 'center', marginBottom: 36 }}>
          <div style={{ fontSize: 13, letterSpacing: 2, textTransform: 'uppercase', color: '#818cf8', fontWeight: 800 }}>For developers only</div>
          <h1 style={{ fontSize: 40, fontWeight: 900, color: '#f8fafc', margin: '10px 0 8px' }}>Build on MUVLK</h1>
          <p style={{ fontSize: 16, color: '#94a3b8', maxWidth: 620, margin: '0 auto' }}>
            Programmatic access to encrypted rooms, calls and the embeddable widget.
            Access is <strong style={{ color: '#e2e8f0' }}>paid only</strong> — there is no free tier.
            You sign in and pay with {providerName}; your account is active the moment payment clears.
          </p>
        </div>

        {error && (
          <div style={{ background: 'rgba(239,68,68,0.12)', border: '1px solid rgba(239,68,68,0.4)', color: '#fca5a5', borderRadius: 12, padding: '12px 16px', marginBottom: 20, fontSize: 14 }}>
            {error}
          </div>
        )}

        {/* Auth state */}
        <div style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 16, padding: 20, marginBottom: 28, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
          {authed ? (
            <>
              <div>
                <div style={{ fontSize: 13, color: '#94a3b8' }}>Signed in as</div>
                <div style={{ fontSize: 16, color: '#f8fafc', fontWeight: 700 }}>{session.email}</div>
                <div style={{ fontSize: 12.5, color: session.subscription?.status === 'active' ? '#4ade80' : '#fbbf24', marginTop: 2 }}>
                  {session.subscription?.status === 'active' ? `Active — ${session.plan} plan` : 'No active plan yet'}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 10 }}>
                <a href="/console" className="btn-primary" style={{ padding: '10px 18px', borderRadius: 10, fontWeight: 700, textDecoration: 'none' }}>Open console →</a>
                <a href="/api/auth/logout" style={{ padding: '10px 18px', borderRadius: 10, fontWeight: 700, textDecoration: 'none', color: '#cbd5e1', border: '1px solid rgba(255,255,255,0.15)' }}>Log out</a>
              </div>
            </>
          ) : (
            <>
              <div>
                <div style={{ fontSize: 16, color: '#f8fafc', fontWeight: 700 }}>Already have access?</div>
                <div style={{ fontSize: 13.5, color: '#94a3b8', marginTop: 2 }}>Sign in with your {providerName} account to reach the console.</div>
              </div>
              {authConfigured ? (
                <a href="/api/auth/whop/login" className="btn-primary" style={{ padding: '11px 20px', borderRadius: 10, fontWeight: 800, textDecoration: 'none' }}>Sign in with {providerName}</a>
              ) : (
                <span style={{ fontSize: 13, color: '#fbbf24' }}>Login not configured on this server yet.</span>
              )}
            </>
          )}
        </div>

        {/* Email + plans */}
        <div style={{ marginBottom: 16 }}>
          <label style={{ fontSize: 13, color: '#94a3b8', fontWeight: 700 }}>Your email (must match your {providerName} account)</label>
          <input
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            className="input-field"
            style={{ display: 'block', width: '100%', maxWidth: 420, marginTop: 8, fontSize: 14 }}
          />
        </div>

        {!paymentsConfigured && (
          <div style={{ background: 'rgba(251,191,36,0.1)', border: '1px solid rgba(251,191,36,0.35)', color: '#fcd34d', borderRadius: 12, padding: '12px 16px', marginBottom: 20, fontSize: 13.5 }}>
            Payments are not configured on this server yet, so checkout is disabled. An operator must set the {providerName} environment variables.
          </div>
        )}

        {/* Monthly / Yearly toggle */}
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 22 }}>
          <div style={{ display: 'inline-flex', gap: 4, background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', padding: 4, borderRadius: 999 }}>
            {[
              { id: 'month', label: 'Monthly' },
              { id: 'year', label: 'Yearly · 2 months free' },
            ].map((opt) => (
              <button
                key={opt.id}
                onClick={() => setBillingInterval(opt.id)}
                style={{
                  padding: '8px 18px', borderRadius: 999, border: 'none', cursor: 'pointer',
                  fontSize: 13, fontWeight: 700,
                  background: billingInterval === opt.id ? 'rgba(139,92,246,0.35)' : 'transparent',
                  color: billingInterval === opt.id ? '#fff' : '#94a3b8',
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 18 }}>
          {plans.map((plan) => {
            const price = plan.pricing?.[billingInterval]?.priceUsdt ?? plan.priceUsdt;
            return (
            <div key={plan.id} style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(139,92,246,0.25)', borderRadius: 16, padding: 22, display: 'flex', flexDirection: 'column' }}>
              <div style={{ fontSize: 18, fontWeight: 800, color: '#f8fafc' }}>{plan.name}</div>
              <div style={{ fontSize: 13, color: '#94a3b8', minHeight: 34, marginTop: 4 }}>{plan.tagline}</div>
              <div style={{ margin: '14px 0' }}>
                <span style={{ fontSize: 32, fontWeight: 900, color: '#f8fafc' }}>${price}</span>
                <span style={{ fontSize: 13, color: '#94a3b8' }}> / {billingInterval === 'year' ? 'year' : 'month'}</span>
              </div>
              <ul style={{ listStyle: 'none', padding: 0, margin: '0 0 18px', display: 'grid', gap: 8, flex: 1 }}>
                {plan.features.map((f, i) => (
                  <li key={i} style={{ fontSize: 13.5, color: '#cbd5e1', display: 'flex', gap: 8 }}>
                    <span style={{ color: '#a78bfa' }}>✓</span> {f}
                  </li>
                ))}
              </ul>
              <button
                onClick={() => startCheckout(plan.id)}
                disabled={!paymentsConfigured || busyPlan === plan.id}
                className="btn-primary"
                style={{ padding: '11px 0', borderRadius: 10, fontWeight: 800, fontSize: 14, opacity: (!paymentsConfigured || busyPlan === plan.id) ? 0.55 : 1, cursor: paymentsConfigured ? 'pointer' : 'not-allowed' }}
              >
                {busyPlan === plan.id ? 'Starting…' : `Get access — pay with ${providerName}`}
              </button>
            </div>
            );
          })}
        </div>

        {notice && <div style={{ marginTop: 16, fontSize: 13.5, color: '#fca5a5' }}>{notice}</div>}

        <p style={{ marginTop: 32, fontSize: 12.5, color: '#64748b', textAlign: 'center' }}>
          After paying on {providerName}, come back and “Sign in with {providerName}” to open your console.
        </p>
      </div>
    </main>
  );
}
