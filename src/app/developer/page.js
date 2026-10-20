'use client';

import { useEffect, useState, useCallback } from 'react';
import AppNav from '@/components/AppNav';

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

  // WhatsApp Auth state (100% Free, Baileys & Direct OTP)
  const [authMethodTab, setAuthMethodTab] = useState('whatsapp'); // 'whatsapp' | 'whop'
  const [waPhone, setWaPhone] = useState('');
  const [waEmail, setWaEmail] = useState('');
  const [waStep, setWaStep] = useState('request'); // 'request' | 'verify'
  const [waOtpCode, setWaOtpCode] = useState('');
  const [waBusy, setWaBusy] = useState(false);
  const [waNotice, setWaNotice] = useState(null); // { type: 'success'|'error'|'info', text: '' }
  const [devOtpHint, setDevOtpHint] = useState('');
  const [waDirectUrl, setWaDirectUrl] = useState('');

  // WhatsApp Payment / Plan Activation Modal state
  const [showWaModal, setShowWaModal] = useState(false);
  const [selectedPlanForWa, setSelectedPlanForWa] = useState(null);
  const [waTrxId, setWaTrxId] = useState('');
  const [waPayMethod, setWaPayMethod] = useState('easypaisa'); // 'easypaisa' | 'jazzcash' | 'binance' | 'bank'
  const [waModalEmail, setWaModalEmail] = useState('');
  const [waModalPhone, setWaModalPhone] = useState('');
  const [waActivating, setWaActivating] = useState(false);
  const [waActivationSuccess, setWaActivationSuccess] = useState(null);

  // Read ?error / ?email from OAuth callback redirect
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const err = params.get('error');
    if (err) setError(ERROR_MESSAGES[err] || 'Something went wrong. Please try again.');
    const mail = params.get('email');
    if (mail) {
      setEmail(mail);
      setWaEmail(mail);
      setWaModalEmail(mail);
    }
    const phoneParam = params.get('phone');
    if (phoneParam) {
      setWaPhone(phoneParam);
      setWaModalPhone(phoneParam);
    }
    const otpParam = params.get('otp');
    if (otpParam) {
      setWaOtpCode(otpParam);
      setWaStep('verify');
    }
  }, []);

  const loadSession = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/session', { cache: 'no-store' });
      const data = await res.json();
      setSession(data);
      if (data.email) {
        setEmail((e) => e || data.email);
        setWaEmail((e) => e || data.email);
        setWaModalEmail((e) => e || data.email);
      }
      if (data.phone) {
        setWaPhone((p) => p || data.phone);
        setWaModalPhone((p) => p || data.phone);
      }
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

  // Request WhatsApp OTP code
  const handleRequestWaOtp = async (e) => {
    if (e) e.preventDefault();
    setWaNotice(null);
    setDevOtpHint('');
    if (!waPhone.trim()) {
      setWaNotice({ type: 'error', text: 'Please enter your WhatsApp mobile number (e.g. 03001234567 or +923001234567).' });
      return;
    }
    setWaBusy(true);
    try {
      const res = await fetch('/api/auth/wa/request-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: waPhone.trim(),
          email: waEmail.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to generate WhatsApp verification code.');
      }
      setWaStep('verify');
      if (data.code || data.devCode) {
        setDevOtpHint(data.code || data.devCode);
      }
      if (data.whatsappUrl) {
        setWaDirectUrl(data.whatsappUrl);
      }
      setWaNotice({
        type: 'success',
        text: `Verification code dispatched to ${data.phone || waPhone}. Enter your 6-digit code below.`,
      });
    } catch (err) {
      setWaNotice({ type: 'error', text: err.message || 'Error requesting verification code.' });
    } finally {
      setWaBusy(false);
    }
  };

  // Verify WhatsApp OTP code & sign in
  const handleVerifyWaOtp = async (e) => {
    if (e) e.preventDefault();
    setWaNotice(null);
    if (!waOtpCode.trim() || waOtpCode.trim().length < 4) {
      setWaNotice({ type: 'error', text: 'Enter the 6-digit verification code.' });
      return;
    }
    setWaBusy(true);
    try {
      const res = await fetch('/api/auth/wa/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: waPhone.trim(),
          code: waOtpCode.trim(),
          email: waEmail.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Invalid or expired verification code.');
      }
      setWaNotice({ type: 'success', text: 'WhatsApp authentication successful! Opening Console...' });
      await loadSession();
      // Redirect to developer console
      setTimeout(() => {
        window.location.href = '/console';
      }, 700);
    } catch (err) {
      setWaNotice({ type: 'error', text: err.message || 'Verification failed.' });
    } finally {
      setWaBusy(false);
    }
  };

  // Open WhatsApp Plan Activation Modal
  const openWaModal = (plan) => {
    setSelectedPlanForWa(plan);
    setWaModalEmail(email || session?.email || '');
    setWaModalPhone(waPhone || session?.phone || '');
    setWaTrxId('');
    setWaActivationSuccess(null);
    setShowWaModal(true);
  };

  // Submit manual WhatsApp plan activation
  const handleActivatePlanViaWa = async (e) => {
    if (e) e.preventDefault();
    if (!selectedPlanForWa) return;
    setWaActivating(true);
    try {
      const res = await fetch('/api/v1/billing/wa-activate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: waModalEmail.trim() || session?.email || undefined,
          phone: waModalPhone.trim() || session?.phone || undefined,
          planId: selectedPlanForWa.id,
          transactionId: waTrxId.trim() || `WA-FREE-${Date.now().toString().slice(-6)}`,
          method: waPayMethod,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to activate plan.');
      }
      setWaActivationSuccess(data);
      await loadSession();
    } catch (err) {
      alert(err.message || 'Failed to activate plan via WhatsApp.');
    } finally {
      setWaActivating(false);
    }
  };

  // Whop checkout fallback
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
    <main className="mvc-shell">
      <AppNav section="Developer" />
      <div style={{ padding: 'clamp(28px, 6vw, 48px) clamp(16px, 4vw, 20px)' }}>
        <div style={{ maxWidth: 980, margin: '0 auto' }}>
          
          {/* Header */}
          <div style={{ textAlign: 'center', marginBottom: 36 }}>
            <div style={{ fontSize: 13, letterSpacing: 2, textTransform: 'uppercase', color: 'var(--primary-light)', fontWeight: 800 }}>
              Sovereign Developer Mesh
            </div>
            <h1 style={{ fontSize: 'clamp(28px, 6vw, 42px)', lineHeight: 1.1, fontWeight: 900, color: 'var(--text-primary)', margin: '10px 0 8px' }}>
              Developer Authentication &amp; Plans
            </h1>
            <p style={{ fontSize: 'clamp(14px, 2.6vw, 16px)', color: 'var(--text-secondary)', maxWidth: 660, margin: '0 auto' }}>
              Free developer onboarding via <strong style={{ color: '#25D366' }}>WhatsApp OTP</strong> &amp; local payment verification (EasyPaisa, JazzCash, Binance Pay). Instant console access and API key issuance.
            </p>
          </div>

          {error && (
            <div style={{ background: 'rgba(239,68,68,0.12)', border: '1px solid rgba(239,68,68,0.4)', color: 'var(--danger)', borderRadius: 12, padding: '12px 16px', marginBottom: 20, fontSize: 14 }}>
              {error}
            </div>
          )}

          {/* Signed-in Banner */}
          {authed && (
            <div style={{ background: 'rgba(16,185,129,0.12)', border: '1px solid rgba(16,185,129,0.4)', borderRadius: 16, padding: '20px 24px', marginBottom: 28, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
              <div>
                <div style={{ fontSize: 12.5, color: 'var(--accent-light)', textTransform: 'uppercase', fontWeight: 800, letterSpacing: 1 }}>Authenticated Session</div>
                <div style={{ fontSize: 18, color: 'var(--text-primary)', fontWeight: 700, marginTop: 2 }}>
                  {session.email || session.phone}
                </div>
                <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 4 }}>
                  Tier: <strong style={{ color: 'var(--accent-light)', textTransform: 'capitalize' }}>{session.plan || 'Developer'}</strong> · Verified via {session.authMethod === 'whatsapp' ? 'WhatsApp' : 'OAuth'}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 10 }}>
                <a href="/console" className="btn-primary" style={{ padding: '11px 22px', borderRadius: 10, fontWeight: 800, textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                  Launch Console →
                </a>
                <a href="/api/auth/logout" style={{ padding: '11px 18px', borderRadius: 10, fontWeight: 700, textDecoration: 'none', color: 'var(--text-secondary)', border: '1px solid var(--border-medium)', background: 'var(--bg-glass)' }}>
                  Log out
                </a>
              </div>
            </div>
          )}

          {/* Unified Authentication Box */}
          {!authed && (
            <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border-medium)', borderRadius: 20, padding: 'clamp(20px, 4vw, 32px)', marginBottom: 36, boxShadow: '0 20px 40px rgba(0,0,0,0.3)' }}>
              
              {/* Method Tabs */}
              <div style={{ display: 'flex', gap: 8, borderBottom: '1px solid var(--border-light)', paddingBottom: 16, marginBottom: 24, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={() => setAuthMethodTab('whatsapp')}
                  style={{
                    padding: '10px 20px',
                    borderRadius: 10,
                    border: 'none',
                    fontWeight: 800,
                    fontSize: 14,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8,
                    background: authMethodTab === 'whatsapp' ? 'rgba(37,211,102,0.18)' : 'transparent',
                    color: authMethodTab === 'whatsapp' ? '#25D366' : 'var(--text-secondary)',
                    borderBottom: authMethodTab === 'whatsapp' ? '2px solid #25D366' : '2px solid transparent',
                    transition: 'all 0.15s ease',
                  }}
                >
                  <span style={{ fontSize: 18 }}>📱</span> Sign in with WhatsApp (100% Free)
                </button>
                <button
                  type="button"
                  onClick={() => setAuthMethodTab('whop')}
                  style={{
                    padding: '10px 20px',
                    borderRadius: 10,
                    border: 'none',
                    fontWeight: 700,
                    fontSize: 14,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8,
                    background: authMethodTab === 'whop' ? 'rgba(139,92,246,0.18)' : 'transparent',
                    color: authMethodTab === 'whop' ? 'var(--primary-light)' : 'var(--text-secondary)',
                    borderBottom: authMethodTab === 'whop' ? '2px solid var(--primary-light)' : '2px solid transparent',
                    transition: 'all 0.15s ease',
                  }}
                >
                  <span style={{ fontSize: 18 }}>💳</span> International (Whop OAuth)
                </button>
              </div>

              {/* TAB 1: WhatsApp Authentication Flow */}
              {authMethodTab === 'whatsapp' && (
                <div>
                  <div style={{ marginBottom: 20 }}>
                    <h3 style={{ fontSize: 19, fontWeight: 800, color: 'var(--text-primary)', margin: '0 0 6px 0', display: 'flex', alignItems: 'center', gap: 8 }}>
                      Instant WhatsApp Developer Access
                      <span style={{ fontSize: 11, fontWeight: 800, color: '#25D366', background: 'rgba(37,211,102,0.14)', padding: '2px 8px', borderRadius: 999, border: '1px solid rgba(37,211,102,0.3)' }}>
                        ZERO COST
                      </span>
                    </h3>
                    <p style={{ fontSize: 13.5, color: 'var(--text-secondary)', margin: 0 }}>
                      Enter your WhatsApp phone number. We will send a secure 6-digit one-time PIN via WhatsApp to authenticate your console session instantly.
                    </p>
                  </div>

                  {waNotice && (
                    <div style={{
                      padding: '12px 16px',
                      borderRadius: 10,
                      marginBottom: 18,
                      fontSize: 13.5,
                      fontWeight: 600,
                      background: waNotice.type === 'error' ? 'rgba(239,68,68,0.14)' : waNotice.type === 'success' ? 'rgba(37,211,102,0.14)' : 'rgba(99,102,241,0.14)',
                      border: `1px solid ${waNotice.type === 'error' ? 'rgba(239,68,68,0.4)' : waNotice.type === 'success' ? 'rgba(37,211,102,0.4)' : 'rgba(99,102,241,0.4)'}`,
                      color: waNotice.type === 'error' ? 'var(--danger)' : waNotice.type === 'success' ? '#25D366' : 'var(--primary-light)',
                    }}>
                      {waNotice.text}
                    </div>
                  )}

                  {waStep === 'request' ? (
                    <form onSubmit={handleRequestWaOtp} style={{ display: 'grid', gap: 16, maxWidth: 520 }}>
                      <div>
                        <label style={{ display: 'block', fontSize: 13, fontWeight: 700, color: 'var(--text-primary)', marginBottom: 6 }}>
                          WhatsApp Phone Number <span style={{ color: 'var(--danger)' }}>*</span>
                        </label>
                        <input
                          type="text"
                          required
                          value={waPhone}
                          onChange={(e) => setWaPhone(e.target.value)}
                          placeholder="0300 1234567 or +923001234567"
                          className="input-field"
                          style={{ width: '100%', fontSize: 15, padding: '12px 14px' }}
                        />
                        <span style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4, display: 'block' }}>
                          Local Pakistani (03xx) or International (+country code) formats supported.
                        </span>
                      </div>

                      <div>
                        <label style={{ display: 'block', fontSize: 13, fontWeight: 700, color: 'var(--text-secondary)', marginBottom: 6 }}>
                          Developer Email (Optional, to link API keys)
                        </label>
                        <input
                          type="email"
                          value={waEmail}
                          onChange={(e) => setWaEmail(e.target.value)}
                          placeholder="you@domain.com (defaults to your WhatsApp ID)"
                          className="input-field"
                          style={{ width: '100%', fontSize: 14, padding: '11px 14px' }}
                        />
                      </div>

                      <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginTop: 4 }}>
                        <button
                          type="submit"
                          disabled={waBusy}
                          className="btn-primary"
                          style={{
                            padding: '12px 26px',
                            borderRadius: 10,
                            fontWeight: 800,
                            fontSize: 14,
                            background: '#25D366',
                            color: '#00260e',
                            border: 'none',
                            cursor: waBusy ? 'not-allowed' : 'pointer',
                          }}
                        >
                          {waBusy ? 'Sending OTP…' : 'Send WhatsApp Login Code →'}
                        </button>
                      </div>
                    </form>
                  ) : (
                    <form onSubmit={handleVerifyWaOtp} style={{ display: 'grid', gap: 16, maxWidth: 520 }}>
                      <div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                          <label style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)' }}>
                            Enter 6-Digit WhatsApp Code
                          </label>
                          <button
                            type="button"
                            onClick={() => setWaStep('request')}
                            style={{ background: 'transparent', border: 'none', color: 'var(--text-secondary)', fontSize: 12, textDecoration: 'underline', cursor: 'pointer' }}
                          >
                            Change phone ({waPhone})
                          </button>
                        </div>
                        <input
                          type="text"
                          required
                          maxLength={6}
                          autoFocus
                          value={waOtpCode}
                          onChange={(e) => setWaOtpCode(e.target.value)}
                          placeholder="123456"
                          className="input-field"
                          style={{ width: '100%', fontSize: 22, fontWeight: 800, letterSpacing: 8, textAlign: 'center', padding: '12px' }}
                        />
                      </div>

                      {/* Developer Instant Code Auto-fill if offline or in dev */}
                      {devOtpHint && (
                        <div style={{ background: 'rgba(255,255,255,0.04)', border: '1px dashed rgba(37,211,102,0.4)', borderRadius: 10, padding: '10px 14px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                          <span style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                            Generated OTP Code: <strong style={{ color: '#25D366', fontFamily: 'monospace', fontSize: 14 }}>{devOtpHint}</strong>
                          </span>
                          <button
                            type="button"
                            onClick={() => setWaOtpCode(devOtpHint)}
                            style={{ background: '#25D366', color: '#00260e', border: 'none', borderRadius: 6, padding: '4px 10px', fontSize: 11.5, fontWeight: 800, cursor: 'pointer' }}
                          >
                            Auto-Fill
                          </button>
                        </div>
                      )}

                      <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
                        <button
                          type="submit"
                          disabled={waBusy}
                          className="btn-primary"
                          style={{
                            padding: '12px 28px',
                            borderRadius: 10,
                            fontWeight: 800,
                            fontSize: 14,
                            background: '#25D366',
                            color: '#00260e',
                            border: 'none',
                            cursor: waBusy ? 'not-allowed' : 'pointer',
                          }}
                        >
                          {waBusy ? 'Verifying…' : 'Verify & Open Console →'}
                        </button>
                        <button
                          type="button"
                          onClick={handleRequestWaOtp}
                          disabled={waBusy}
                          style={{ background: 'transparent', border: '1px solid var(--border-medium)', color: 'var(--text-secondary)', padding: '11px 18px', borderRadius: 10, fontSize: 13, fontWeight: 600, cursor: 'pointer' }}
                        >
                          Resend Code
                        </button>
                      </div>

                      {waDirectUrl && (
                        <div style={{ marginTop: 8 }}>
                          <a
                            href={waDirectUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{ fontSize: 12.5, color: '#25D366', textDecoration: 'underline' }}
                          >
                            Open direct verification in WhatsApp App ↗
                          </a>
                        </div>
                      )}
                    </form>
                  )}

                  {/* Yuxli WhatsApp Bot Direct Commands Info */}
                  <div style={{ marginTop: 24, padding: '14px 18px', borderRadius: 12, background: 'rgba(0,0,0,0.25)', border: '1px solid var(--border-light)', display: 'flex', alignItems: 'flex-start', gap: 12 }}>
                    <span style={{ fontSize: 20 }}>🤖</span>
                    <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.6 }}>
                      <strong style={{ color: 'var(--text-primary)' }}>Direct WhatsApp Bot Commands:</strong> You can also interact directly with our connected Baileys bot from your WhatsApp app!
                      <br />
                      Send <code style={{ color: '#25D366', background: 'rgba(37,211,102,0.1)', padding: '2px 6px', borderRadius: 4 }}>!muvlk login you@domain.com</code> to get an instant login code.
                      <br />
                      Send <code style={{ color: '#25D366', background: 'rgba(37,211,102,0.1)', padding: '2px 6px', borderRadius: 4 }}>!muvlk key</code> to issue API keys straight into your WhatsApp chat!
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 2: Whop OAuth Flow */}
              {authMethodTab === 'whop' && (
                <div>
                  <h3 style={{ fontSize: 18, fontWeight: 800, color: 'var(--text-primary)', margin: '0 0 8px 0' }}>
                    Sign in with Whop OAuth
                  </h3>
                  <p style={{ fontSize: 13.5, color: 'var(--text-secondary)', marginBottom: 20 }}>
                    Authenticate using your international Whop account. Requires credit card or Stripe on Whop.
                  </p>
                  <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                    {authConfigured ? (
                      <a href="/api/auth/whop/login" className="btn-primary" style={{ padding: '12px 24px', borderRadius: 10, fontWeight: 800, textDecoration: 'none' }}>
                        Sign in with Whop →
                      </a>
                    ) : (
                      <div style={{ fontSize: 13, color: 'var(--warning)', background: 'rgba(251,191,36,0.1)', padding: '10px 16px', borderRadius: 8, border: '1px solid rgba(251,191,36,0.3)' }}>
                        Whop credentials not configured in server environment. Please use WhatsApp instant login.
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Pricing & Plan Activation Section */}
          <div style={{ marginTop: 48, marginBottom: 24, textAlign: 'center' }}>
            <div style={{ fontSize: 12, letterSpacing: 2, textTransform: 'uppercase', color: 'var(--primary-light)', fontWeight: 800 }}>
              Subscription Tiers
            </div>
            <h2 style={{ fontSize: 'clamp(24px, 5vw, 32px)', fontWeight: 800, color: 'var(--text-primary)', margin: '8px 0' }}>
              Developer Plans &amp; Manual Verification
            </h2>
            <p style={{ fontSize: 14, color: 'var(--text-secondary)', maxWidth: 600, margin: '0 auto 20px' }}>
              Pay with EasyPaisa, JazzCash, Binance Pay (USDT) or Bank Transfer with instant WhatsApp confirmation.
            </p>

            {/* Monthly / Yearly Toggle */}
            <div style={{ display: 'inline-flex', gap: 4, background: 'var(--bg-card)', border: '1px solid var(--border-light)', padding: 4, borderRadius: 999 }}>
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
                    background: billingInterval === opt.id ? 'var(--primary)' : 'transparent',
                    color: billingInterval === opt.id ? '#042f1a' : 'var(--text-secondary)',
                    transition: 'all 0.15s ease',
                  }}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Plan Cards Grid */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 20 }}>
            {plans.map((plan) => {
              const price = plan.pricing?.[billingInterval]?.priceUsdt ?? plan.priceUsdt;
              const isCurrent = session?.plan === plan.id;
              return (
                <div
                  key={plan.id}
                  style={{
                    background: 'var(--bg-card)',
                    border: isCurrent ? '2px solid #25D366' : '1px solid var(--border-light)',
                    borderRadius: 16,
                    padding: 24,
                    display: 'flex',
                    flexDirection: 'column',
                    position: 'relative',
                  }}
                >
                  {isCurrent && (
                    <div style={{ position: 'absolute', top: 12, right: 12, background: '#25D366', color: '#00260e', fontSize: 10.5, fontWeight: 900, padding: '3px 8px', borderRadius: 999, textTransform: 'uppercase' }}>
                      Active Plan
                    </div>
                  )}

                  <div style={{ fontSize: 20, fontWeight: 800, color: 'var(--text-primary)' }}>{plan.name}</div>
                  <div style={{ fontSize: 13, color: 'var(--text-secondary)', minHeight: 34, marginTop: 4 }}>{plan.tagline}</div>
                  
                  <div style={{ margin: '14px 0' }}>
                    <span style={{ fontSize: 'clamp(26px, 4vw, 36px)', fontWeight: 900, color: 'var(--text-primary)' }}>
                      ${price}
                    </span>
                    <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
                      {' '}USDT / {billingInterval === 'year' ? 'year' : 'month'}
                    </span>
                    {price > 0 && (
                      <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                        ≈ PKR {(price * 280).toLocaleString()} (EasyPaisa / JazzCash)
                      </div>
                    )}
                  </div>

                  <ul style={{ listStyle: 'none', padding: 0, margin: '0 0 22px', display: 'grid', gap: 10, flex: 1 }}>
                    {plan.features.map((f, i) => (
                      <li key={i} style={{ fontSize: 13, color: 'var(--text-secondary)', display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                        <span style={{ color: '#25D366', fontWeight: 800 }}>✓</span> {f}
                      </li>
                    ))}
                  </ul>

                  {/* Activation Action Buttons */}
                  <div style={{ display: 'grid', gap: 8 }}>
                    <button
                      type="button"
                      onClick={() => openWaModal(plan)}
                      style={{
                        padding: '11px 0',
                        borderRadius: 10,
                        fontWeight: 800,
                        fontSize: 13.5,
                        background: '#25D366',
                        color: '#00260e',
                        border: 'none',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 6,
                        boxShadow: '0 4px 12px rgba(37,211,102,0.25)',
                      }}
                    >
                      <span>💬</span> Activate via WhatsApp / Local Pay
                    </button>

                    {paymentsConfigured && (
                      <button
                        type="button"
                        onClick={() => startCheckout(plan.id)}
                        disabled={busyPlan === plan.id}
                        style={{
                          padding: '9px 0',
                          borderRadius: 10,
                          fontWeight: 700,
                          fontSize: 12.5,
                          background: 'transparent',
                          color: 'var(--text-secondary)',
                          border: '1px solid var(--border-medium)',
                          cursor: 'pointer',
                        }}
                      >
                        {busyPlan === plan.id ? 'Starting…' : `Pay via ${providerName} (Credit Card)`}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {notice && <div style={{ marginTop: 16, fontSize: 13.5, color: 'var(--danger)', textAlign: 'center' }}>{notice}</div>}
        </div>
      </div>

      {/* WHATSAPP PAYMENT VERIFICATION & ACTIVATION MODAL */}
      {showWaModal && selectedPlanForWa && (
        <div style={{
          position: 'fixed',
          inset: 0,
          background: 'rgba(0,0,0,0.78)',
          backdropFilter: 'blur(8px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 9999,
          padding: 16,
        }}>
          <div style={{
            background: 'var(--bg-card)',
            border: '1px solid var(--border-medium)',
            borderRadius: 20,
            maxWidth: 540,
            width: '100%',
            padding: 'clamp(20px, 4vw, 32px)',
            boxShadow: '0 25px 60px rgba(0,0,0,0.6)',
            position: 'relative',
            maxHeight: '90vh',
            overflowY: 'auto',
          }}>
            <button
              onClick={() => setShowWaModal(false)}
              style={{
                position: 'absolute',
                top: 16,
                right: 16,
                background: 'transparent',
                border: 'none',
                color: 'var(--text-secondary)',
                fontSize: 22,
                cursor: 'pointer',
              }}
            >
              ✕
            </button>

            {waActivationSuccess ? (
              <div style={{ textAlign: 'center', padding: '16px 0' }}>
                <div style={{ fontSize: 48, marginBottom: 12 }}>🎉</div>
                <h3 style={{ fontSize: 22, fontWeight: 900, color: 'var(--text-primary)', margin: '0 0 8px 0' }}>
                  Plan Activated Successfully!
                </h3>
                <p style={{ fontSize: 14, color: 'var(--text-secondary)', marginBottom: 20 }}>
                  Your account has been upgraded to <strong style={{ color: '#25D366' }}>{waActivationSuccess.planName}</strong> with {waActivationSuccess.quota} dedicated API keys.
                </p>
                <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
                  <a
                    href="/console"
                    className="btn-primary"
                    style={{ padding: '12px 24px', borderRadius: 10, fontWeight: 800, textDecoration: 'none' }}
                  >
                    Open Developer Console →
                  </a>
                  <button
                    onClick={() => setShowWaModal(false)}
                    style={{ padding: '12px 18px', borderRadius: 10, fontWeight: 700, background: 'transparent', border: '1px solid var(--border-medium)', color: 'var(--text-secondary)', cursor: 'pointer' }}
                  >
                    Close
                  </button>
                </div>
              </div>
            ) : (
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
                  <span style={{ fontSize: 24 }}>📱</span>
                  <div>
                    <h3 style={{ fontSize: 20, fontWeight: 800, color: 'var(--text-primary)', margin: 0 }}>
                      Activate {selectedPlanForWa.name}
                    </h3>
                    <div style={{ fontSize: 12.5, color: '#25D366', fontWeight: 700 }}>
                      Zero Gateway Fee · Instant WhatsApp Verification
                    </div>
                  </div>
                </div>

                {/* Local Payment Details Box */}
                <div style={{ background: 'var(--bg-deep)', border: '1px solid var(--border-light)', borderRadius: 12, padding: 16, marginBottom: 20 }}>
                  <div style={{ fontSize: 12, fontWeight: 800, textTransform: 'uppercase', color: 'var(--primary-light)', marginBottom: 8 }}>
                    Select Payment Method &amp; Account Details:
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 8, marginBottom: 14 }}>
                    {[
                      { id: 'easypaisa', label: 'EasyPaisa' },
                      { id: 'jazzcash', label: 'JazzCash' },
                      { id: 'binance', label: 'Binance Pay' },
                      { id: 'bank', label: 'Bank Transfer' },
                    ].map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setWaPayMethod(m.id)}
                        style={{
                          padding: '8px 10px',
                          borderRadius: 8,
                          fontSize: 12.5,
                          fontWeight: 700,
                          cursor: 'pointer',
                          border: waPayMethod === m.id ? '1px solid #25D366' : '1px solid var(--border-medium)',
                          background: waPayMethod === m.id ? 'rgba(37,211,102,0.15)' : 'var(--bg-glass)',
                          color: waPayMethod === m.id ? '#25D366' : 'var(--text-secondary)',
                        }}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>

                  {waPayMethod === 'easypaisa' && (
                    <div style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.6 }}>
                      • Account Title: <strong style={{ color: 'var(--text-primary)' }}>Sheikh Salman</strong><br />
                      • EasyPaisa Number: <strong style={{ color: '#25D366', fontFamily: 'monospace' }}>0300-1234567</strong><br />
                      • Amount: <strong style={{ color: 'var(--text-primary)' }}>PKR {(selectedPlanForWa.priceUsdt * 280).toLocaleString()}</strong>
                    </div>
                  )}

                  {waPayMethod === 'jazzcash' && (
                    <div style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.6 }}>
                      • Account Title: <strong style={{ color: 'var(--text-primary)' }}>Sheikh Salman</strong><br />
                      • JazzCash Number: <strong style={{ color: '#25D366', fontFamily: 'monospace' }}>0300-1234567</strong><br />
                      • Amount: <strong style={{ color: 'var(--text-primary)' }}>PKR {(selectedPlanForWa.priceUsdt * 280).toLocaleString()}</strong>
                    </div>
                  )}

                  {waPayMethod === 'binance' && (
                    <div style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.6 }}>
                      • Binance Pay ID: <strong style={{ color: '#25D366', fontFamily: 'monospace' }}>48920194</strong><br />
                      • Currency: <strong style={{ color: 'var(--text-primary)' }}>USDT</strong> · Network: Internal / BEP20<br />
                      • Amount: <strong style={{ color: 'var(--text-primary)' }}>${selectedPlanForWa.priceUsdt} USDT</strong>
                    </div>
                  )}

                  {waPayMethod === 'bank' && (
                    <div style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.6 }}>
                      • Bank: <strong style={{ color: 'var(--text-primary)' }}>Meezan Bank / Nayapay</strong><br />
                      • Account: <strong style={{ color: '#25D366', fontFamily: 'monospace' }}>01020304050607</strong><br />
                      • IBAN: <strong style={{ color: 'var(--text-primary)', fontFamily: 'monospace' }}>PK89MEZN0001020304050607</strong>
                    </div>
                  )}
                </div>

                <form onSubmit={handleActivatePlanViaWa} style={{ display: 'grid', gap: 14 }}>
                  <div>
                    <label style={{ display: 'block', fontSize: 12.5, fontWeight: 700, color: 'var(--text-primary)', marginBottom: 4 }}>
                      Transaction ID / Sender Reference <span style={{ color: 'var(--danger)' }}>*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={waTrxId}
                      onChange={(e) => setWaTrxId(e.target.value)}
                      placeholder="e.g. TRX-9382104 or Mobile Number"
                      className="input-field"
                      style={{ width: '100%', fontSize: 14, padding: '10px 12px' }}
                    />
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                    <div>
                      <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)', marginBottom: 4 }}>
                        Your WhatsApp Phone
                      </label>
                      <input
                        type="text"
                        value={waModalPhone}
                        onChange={(e) => setWaModalPhone(e.target.value)}
                        placeholder="0300 1234567"
                        className="input-field"
                        style={{ width: '100%', fontSize: 13, padding: '9px 12px' }}
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)', marginBottom: 4 }}>
                        Account Email
                      </label>
                      <input
                        type="email"
                        value={waModalEmail}
                        onChange={(e) => setWaModalEmail(e.target.value)}
                        placeholder="you@domain.com"
                        className="input-field"
                        style={{ width: '100%', fontSize: 13, padding: '9px 12px' }}
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={waActivating}
                    className="btn-primary"
                    style={{
                      marginTop: 8,
                      padding: '12px 0',
                      borderRadius: 10,
                      fontWeight: 800,
                      fontSize: 14,
                      background: '#25D366',
                      color: '#00260e',
                      border: 'none',
                      cursor: waActivating ? 'not-allowed' : 'pointer',
                    }}
                  >
                    {waActivating ? 'Verifying & Activating…' : `Verify & Activate ${selectedPlanForWa.name} Now →`}
                  </button>

                  <div style={{ fontSize: 11.5, color: 'var(--text-muted)', textAlign: 'center' }}>
                    Tip: You can also message <code style={{ color: '#25D366' }}>!muvlk pay {waTrxId || '<TRX_ID>'} {selectedPlanForWa.id}</code> to our WhatsApp bot.
                  </div>
                </form>
              </div>
            )}
          </div>
        </div>
      )}
    </main>
  );
}
