'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';
import Link from 'next/link';
import {
  MuvlkLogo,
  ChartIcon,
  KeyIcon,
  PaletteIcon,
  CreditCardIcon,
  CheckCircleIcon,
} from '@/components/Icons';

const cardStyle = {
  background: 'rgba(15, 23, 42, 0.7)',
  border: '1px solid rgba(255, 255, 255, 0.08)',
  borderRadius: '14px',
  padding: '22px',
};

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export default function DeveloperConsolePage() {
  const [activeTab, setActiveTab] = useState('overview'); // overview | apikeys | embed | billing

  // Whop-verified session. When auth is CONFIGURED on this host, the console is
  // gated: unauthenticated visitors are bounced to /developer to sign in + pay.
  // When auth is NOT configured (pure self-hosted), we fall back to the manual
  // email entry below so the console still works locally.
  const [session, setSession] = useState(null);
  const [gateChecked, setGateChecked] = useState(false);

  // Account email — when signed in with Whop this is the verified session email;
  // otherwise (self-hosted, no auth) keys/billing are scoped to whatever email
  // you enter here. Persisted locally so you don't retype it.
  const [email, setEmail] = useState('');
  const [emailDraft, setEmailDraft] = useState('');

  // Live telemetry from /api/status (real process + in-RAM room metrics).
  const [status, setStatus] = useState(null);
  const [apiLatency, setApiLatency] = useState(null);
  const [statusError, setStatusError] = useState(false);

  // API keys
  const [keys, setKeys] = useState([]);
  const [keyQuota, setKeyQuota] = useState({ plan: 'community', quota: 1, used: 0 });
  const [keyName, setKeyName] = useState('');
  const [newRawKey, setNewRawKey] = useState(null); // shown exactly once
  const [keyBusy, setKeyBusy] = useState(false);
  const [keyNotice, setKeyNotice] = useState(null);
  const [copiedKey, setCopiedKey] = useState(false);

  // Billing
  const [plans, setPlans] = useState([]);
  const [subscription, setSubscription] = useState(null);
  const [paymentsConfigured, setPaymentsConfigured] = useState(false);
  const [billingBusy, setBillingBusy] = useState(false);
  const [billingNotice, setBillingNotice] = useState(null);
  const [billingInterval, setBillingInterval] = useState('month'); // 'month' | 'year'
  const [checkout, setCheckout] = useState(null); // { orderId, status, checkoutUrl, qrContent, qrcodeLink }

  // Iframe embed studio (fully client-side, generates real drop-in snippets)
  const [embedRoomId, setEmbedRoomId] = useState('DEMO99');
  const [embedTheme, setEmbedTheme] = useState('dark');
  const [embedAccent, setEmbedAccent] = useState('#8b5cf6');
  const [embedHideBranding, setEmbedHideBranding] = useState(true);
  const [previewDevice, setPreviewDevice] = useState('desktop');
  const [embedSnippetTab, setEmbedSnippetTab] = useState('react');
  const [copiedSnippet, setCopiedSnippet] = useState(false);
  const [origin, setOrigin] = useState('https://muvlk.vercel.app');

  // ---- Telemetry ------------------------------------------------------------
  const loadStatus = useCallback(async () => {
    try {
      const start = performance.now();
      const res = await fetch('/api/status', { cache: 'no-store' });
      const latency = Math.round(performance.now() - start);
      if (!res.ok) throw new Error('status ' + res.status);
      const data = await res.json();
      setStatus(data);
      setApiLatency(latency);
      setStatusError(false);
    } catch {
      setStatusError(true);
    }
  }, []);

  // ---- API keys -------------------------------------------------------------
  const loadKeys = useCallback(async (mail) => {
    if (!mail) return;
    try {
      const res = await fetch(`/api/v1/keys?email=${encodeURIComponent(mail)}`, { cache: 'no-store' });
      const data = await res.json();
      if (res.ok) {
        setKeys(data.keys || []);
        setKeyQuota({ plan: data.plan || 'community', quota: data.quota ?? 1, used: data.used ?? 0 });
      }
    } catch {
      /* leave existing state */
    }
  }, []);

  // ---- Billing --------------------------------------------------------------
  const loadBilling = useCallback(async (mail) => {
    try {
      const res = await fetch(`/api/v1/billing/plans${mail ? `?email=${encodeURIComponent(mail)}` : ''}`, { cache: 'no-store' });
      const data = await res.json();
      if (res.ok) {
        setPlans(data.plans || []);
        setSubscription(data.subscription || null);
        setPaymentsConfigured(Boolean(data.paymentsConfigured));
      }
    } catch {
      /* keep state */
    }
  }, []);

  // ---- Order polling (after returning from Binance Pay) ---------------------
  const pollOrder = useCallback(async (orderId, mail) => {
    try {
      const res = await fetch(`/api/v1/billing/order?id=${encodeURIComponent(orderId)}`, { cache: 'no-store' });
      const data = await res.json();
      if (res.ok) {
        setCheckout((prev) => (prev && prev.orderId === orderId ? { ...prev, status: data.status } : prev));
        if (data.status === 'PAID') {
          setBillingNotice('Payment confirmed — subscription activated.');
          await loadBilling(mail || email);
          await loadKeys(mail || email);
          return true;
        }
        if (['CANCELED', 'EXPIRED', 'ERROR', 'REFUNDED'].includes(data.status)) {
          setBillingNotice(`Order ${data.status.toLowerCase()}.`);
          return true;
        }
      }
    } catch {
      /* transient */
    }
    return false;
  }, [email, loadBilling, loadKeys]);

  // ---- Session gate ---------------------------------------------------------
  // On mount, ask the server who we are. If Whop auth is configured but we are
  // not signed in, the console is off-limits → send them to /developer to sign
  // in and pay. If we ARE signed in, adopt the verified email automatically.
  const loadSessionGate = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/session', { cache: 'no-store' });
      const data = await res.json();
      setSession(data);
      if (data.authConfigured && !data.authed) {
        window.location.href = '/developer';
        return;
      }
      if (data.authed && data.email) {
        const mail = String(data.email).toLowerCase();
        setEmail(mail);
        setEmailDraft(mail);
        try { localStorage.setItem('muvlk_console_email', mail); } catch { /* ignore */ }
      }
    } catch {
      /* offline — fall back to manual email entry */
    } finally {
      setGateChecked(true);
    }
  }, []);

  useEffect(() => { loadSessionGate(); }, [loadSessionGate]);

  // Mount: restore email, origin, handle checkout return params, load telemetry.
  useEffect(() => {
    if (typeof window !== 'undefined') setOrigin(window.location.origin);
    let saved = '';
    try {
      saved = localStorage.getItem('muvlk_console_email') || '';
    } catch { /* ignore */ }
    if (saved) { setEmail(saved); setEmailDraft(saved); }

    const params = new URLSearchParams(window.location.search);
    if (params.get('tab')) setActiveTab(params.get('tab'));
    const checkoutState = params.get('checkout');
    const orderParam = params.get('order');
    if (checkoutState && orderParam) {
      setActiveTab('billing');
      setCheckout({ orderId: orderParam, status: checkoutState === 'cancelled' ? 'CANCELED' : 'PENDING' });
    }

    loadStatus();
    const t = setInterval(loadStatus, 10000);
    return () => clearInterval(t);
  }, [loadStatus]);

  // When the account email is known, load its keys and billing.
  useEffect(() => {
    if (email) {
      loadKeys(email);
      loadBilling(email);
    } else {
      loadBilling('');
    }
  }, [email, loadKeys, loadBilling]);

  // Poll a pending order every 4s until it resolves.
  useEffect(() => {
    if (!checkout || checkout.status !== 'PENDING') return;
    let stop = false;
    const tick = async () => {
      const done = await pollOrder(checkout.orderId, email);
      if (done) stop = true;
    };
    tick();
    const t = setInterval(() => { if (!stop) tick(); }, 4000);
    return () => clearInterval(t);
  }, [checkout, email, pollOrder]);

  // ---- Handlers -------------------------------------------------------------
  const saveEmail = () => {
    const clean = emailDraft.trim().toLowerCase();
    if (!EMAIL_RE.test(clean)) { setKeyNotice('Enter a valid email address.'); return; }
    setEmail(clean);
    try { localStorage.setItem('muvlk_console_email', clean); } catch { /* ignore */ }
    setKeyNotice(null);
  };

  const createKey = async () => {
    if (!email) { setKeyNotice('Set your account email first.'); return; }
    setKeyBusy(true);
    setKeyNotice(null);
    setNewRawKey(null);
    try {
      const res = await fetch('/api/v1/keys', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: keyName.trim() || 'Untitled key', email }),
      });
      const data = await res.json();
      if (res.status === 403) {
        setKeyNotice(data.error || 'Key quota reached. Upgrade your plan or revoke a key.');
      } else if (res.ok && data.apiKey) {
        setNewRawKey(data.apiKey); // shown once, never retrievable again
        setKeyName('');
        await loadKeys(email);
      } else {
        setKeyNotice(data.error || 'Failed to create key.');
      }
    } catch {
      setKeyNotice('Network error creating key.');
    } finally {
      setKeyBusy(false);
    }
  };

  const revokeKey = async (id) => {
    if (!confirm('Revoke this key? Any integration using it will stop working immediately.')) return;
    try {
      const res = await fetch(`/api/v1/keys?id=${encodeURIComponent(id)}&email=${encodeURIComponent(email)}`, { method: 'DELETE' });
      if (res.ok) await loadKeys(email);
    } catch { /* ignore */ }
  };

  const startCheckout = async (planId) => {
    if (!email) { setBillingNotice('Set your account email first.'); return; }
    setBillingBusy(true);
    setBillingNotice(null);
    setCheckout(null);
    try {
      const res = await fetch('/api/v1/billing/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ planId, email, interval: billingInterval }),
      });
      const data = await res.json();
      if (res.status === 503) {
        setBillingNotice(data.hint || data.error || 'Payments are not configured on this server yet.');
      } else if (data.free) {
        setBillingNotice('Free plan activated.');
        await loadBilling(email);
        await loadKeys(email);
      } else if (res.ok && (data.checkoutUrl || data.qrcodeLink || data.qrContent)) {
        setCheckout({
          orderId: data.orderId,
          status: 'PENDING',
          checkoutUrl: data.checkoutUrl,
          qrContent: data.qrContent,
          qrcodeLink: data.qrcodeLink,
          amount: data.amount,
          currency: data.currency,
        });
      } else {
        setBillingNotice(data.error || 'Could not start checkout.');
      }
    } catch {
      setBillingNotice('Network error starting checkout.');
    } finally {
      setBillingBusy(false);
    }
  };

  const copyText = (text, setter) => {
    try { navigator.clipboard.writeText(text); } catch { /* ignore */ }
    setter(true);
    setTimeout(() => setter(false), 2000);
  };

  // ---- Embed snippet generation --------------------------------------------
  const embedUrl = useMemo(() => {
    const params = new URLSearchParams({ theme: embedTheme, accent: embedAccent, embed: 'true' });
    if (embedHideBranding) params.set('hideBranding', '1');
    return `${origin}/chat/${embedRoomId || 'DEMO99'}?${params.toString()}`;
  }, [origin, embedRoomId, embedTheme, embedAccent, embedHideBranding]);

  const embedSnippet = useMemo(() => {
    if (embedSnippetTab === 'react') {
      return `export function MuvlkRoom() {
  return (
    <iframe
      src="${embedUrl}"
      allow="camera; microphone; display-capture; autoplay; clipboard-write"
      allowFullScreen
      style={{ width: '100%', height: '700px', border: 'none', borderRadius: '16px' }}
      title="Muvlk encrypted room"
    />
  );
}`;
    }
    if (embedSnippetTab === 'html') {
      return `<iframe
  src="${embedUrl}"
  width="100%" height="700"
  allow="camera; microphone; display-capture; autoplay; clipboard-write"
  allowfullscreen
  style="border:none;border-radius:16px;"
></iframe>`;
    }
    // cURL — create a room via the REST API using one of your own keys.
    return `curl -X POST ${origin}/api/v1/rooms \\
  -H "Authorization: Bearer YOUR_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{ "title": "Board meeting", "maxParticipants": 8 }'`;
  }, [embedSnippetTab, embedUrl, origin]);

  const telemetry = status?.telemetry;
  const server = status?.server;

  const authed = Boolean(session?.authed);
  const authConfigured = Boolean(session?.authConfigured);
  const redirecting = authConfigured && !authed;

  // While the gate is still checking, or we're bouncing an unauthenticated
  // visitor to /developer, don't flash the console contents.
  if (!gateChecked || redirecting) {
    return (
      <div style={{ minHeight: '100vh', background: '#090d16', color: '#94a3b8', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14 }}>
        {redirecting ? 'Redirecting to sign in…' : 'Loading console…'}
      </div>
    );
  }

  return (
    <div className="app-container" style={{ display: 'block', minHeight: '100vh', overflowY: 'auto', background: '#090d16' }}>
      {/* Header */}
      <header style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        padding: '16px 28px', borderBottom: '1px solid rgba(255,255,255,0.08)',
        background: 'rgba(15,23,42,0.85)', backdropFilter: 'blur(16px)',
        position: 'sticky', top: 0, zIndex: 50,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '20px' }}>
          <Link href="/" style={{ display: 'flex', alignItems: 'center', gap: '10px', textDecoration: 'none', color: '#fff' }}>
            <div style={{ width: 34, height: 34, borderRadius: 10, background: 'linear-gradient(135deg,#8b5cf6,#a855f7)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <MuvlkLogo size={18} />
            </div>
            <span style={{ fontSize: '18px', fontWeight: 800, letterSpacing: '-0.02em' }}>Muvlk</span>
          </Link>
          <span style={{ fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.08em', fontWeight: 700, padding: '3px 9px', borderRadius: '999px', background: 'rgba(139,92,246,0.15)', border: '1px solid rgba(139,92,246,0.3)', color: '#c4b5fd' }}>
            Developer Console
          </span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <Link href="/status" style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px', color: statusError ? '#fbbf24' : '#34d399', textDecoration: 'none', padding: '6px 12px', borderRadius: '8px', background: statusError ? 'rgba(245,158,11,0.08)' : 'rgba(16,185,129,0.08)', border: `1px solid ${statusError ? 'rgba(245,158,11,0.2)' : 'rgba(16,185,129,0.2)'}`, fontWeight: 600 }}>
            <span style={{ width: 6, height: 6, borderRadius: '50%', background: statusError ? '#fbbf24' : '#34d399' }} />
            {statusError ? 'Status unavailable' : 'API responding'}
          </Link>
          <Link href="/docs" style={{ fontSize: '13px', color: '#cbd5e1', textDecoration: 'none', padding: '6px 12px', borderRadius: '8px', background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.1)', fontWeight: 600 }}>
            API Docs ↗
          </Link>
          {authed && (
            <a href="/api/auth/logout" style={{ fontSize: '13px', color: '#cbd5e1', textDecoration: 'none', padding: '6px 12px', borderRadius: '8px', background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.1)', fontWeight: 600 }}>
              Log out
            </a>
          )}
        </div>
      </header>

      {/* Workspace */}
      <div style={{ maxWidth: '1440px', margin: '0 auto', padding: '24px 28px', display: 'grid', gridTemplateColumns: '240px 1fr', gap: '32px' }}>
        <aside style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          {[
            { id: 'overview', label: 'Telemetry', icon: <ChartIcon size={18} /> },
            { id: 'apikeys', label: 'API Keys', icon: <KeyIcon size={18} /> },
            { id: 'embed', label: 'Iframe Studio', icon: <PaletteIcon size={18} /> },
            { id: 'billing', label: 'Plans & Billing', icon: <CreditCardIcon size={18} /> },
          ].map((tab) => (
            <button key={tab.id} onClick={() => setActiveTab(tab.id)} style={{
              display: 'flex', alignItems: 'center', gap: '12px', padding: '12px 16px', borderRadius: '10px',
              border: 'none', cursor: 'pointer', textAlign: 'left', fontSize: '14px',
              fontWeight: activeTab === tab.id ? 700 : 500,
              background: activeTab === tab.id ? 'rgba(139,92,246,0.15)' : 'transparent',
              color: activeTab === tab.id ? '#fff' : '#94a3b8',
              borderLeft: activeTab === tab.id ? '3px solid #8b5cf6' : '3px solid transparent',
            }}>
              <span style={{ color: activeTab === tab.id ? '#a78bfa' : '#94a3b8', display: 'flex' }}>{tab.icon}</span>
              <span>{tab.label}</span>
            </button>
          ))}

          {/* Account email widget */}
          <div style={{ marginTop: '24px', padding: '16px', background: 'rgba(139,92,246,0.1)', border: '1px solid rgba(139,92,246,0.25)', borderRadius: '12px' }}>
            <div style={{ fontSize: '11px', fontWeight: 800, color: '#a78bfa', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '8px' }}>Account</div>
            {authed ? (
              <>
                <div style={{ fontSize: '13px', color: '#e2e8f0', fontWeight: 600, wordBreak: 'break-all' }}>{email}</div>
                <div style={{ fontSize: '12px', color: '#94a3b8', marginTop: '4px' }}>Plan: <strong style={{ color: '#34d399' }}>{session?.plan || subscription?.planId || keyQuota.plan}</strong></div>
                <div style={{ fontSize: '11px', color: '#818cf8', fontWeight: 700, marginTop: '6px' }}>✓ Verified via {session?.provider === 'binance' ? 'Binance' : 'Whop'}</div>
              </>
            ) : email ? (
              <>
                <div style={{ fontSize: '13px', color: '#e2e8f0', fontWeight: 600, wordBreak: 'break-all' }}>{email}</div>
                <div style={{ fontSize: '12px', color: '#94a3b8', marginTop: '4px' }}>Plan: <strong style={{ color: '#34d399' }}>{subscription?.planId || keyQuota.plan}</strong></div>
                <button onClick={() => { setEmail(''); setEmailDraft(''); try { localStorage.removeItem('muvlk_console_email'); } catch {} }} style={{ background: 'transparent', border: 'none', padding: 0, marginTop: '8px', fontSize: '12px', fontWeight: 700, color: '#818cf8', cursor: 'pointer' }}>Switch account</button>
              </>
            ) : (
              <>
                <input value={emailDraft} onChange={(e) => setEmailDraft(e.target.value)} placeholder="you@example.com" className="input-field" style={{ fontSize: '13px', width: '100%' }} />
                <button onClick={saveEmail} className="btn-primary" style={{ marginTop: '8px', width: '100%', padding: '8px', borderRadius: '8px', fontSize: '13px', fontWeight: 700 }}>Set email</button>
              </>
            )}
          </div>
        </aside>

        <main style={{ minWidth: 0 }}>
          {/* TAB: TELEMETRY */}
          {activeTab === 'overview' && (
            <div>
              <div style={{ marginBottom: '24px' }}>
                <h2 style={{ fontSize: '24px', fontWeight: 800, color: '#f8fafc', margin: '0 0 6px 0' }}>Live Telemetry</h2>
                <p style={{ color: '#94a3b8', fontSize: '14px', margin: 0 }}>
                  Real metrics from this server instance. This is a single self-hosted node — there is no multi-region edge network or historical uptime database.
                </p>
              </div>

              {statusError && (
                <div style={{ ...cardStyle, borderColor: 'rgba(245,158,11,0.3)', marginBottom: '20px', color: '#fbbf24', fontSize: '13px' }}>
                  Could not reach /api/status. Metrics below may be stale.
                </div>
              )}

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: '16px', marginBottom: '24px' }}>
                {[
                  { label: 'Active Rooms', value: telemetry?.activeRooms ?? '—', color: '#f8fafc' },
                  { label: 'Live Peers', value: telemetry?.activePeers ?? '—', color: '#a78bfa' },
                  { label: 'API Latency', value: apiLatency != null ? `${apiLatency}ms` : '—', color: '#38bdf8' },
                  { label: 'Subscribers', value: telemetry?.totalSubscribers ?? '—', color: '#34d399' },
                ].map((m) => (
                  <div key={m.label} style={{ ...cardStyle, padding: '20px' }}>
                    <div style={{ fontSize: '12px', fontWeight: 600, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{m.label}</div>
                    <div style={{ fontSize: '28px', fontWeight: 800, color: m.color, marginTop: '8px' }}>{m.value}</div>
                  </div>
                ))}
              </div>

              <div style={{ ...cardStyle, marginBottom: '24px' }}>
                <h3 style={{ fontSize: '16px', fontWeight: 700, color: '#f8fafc', margin: '0 0 16px 0' }}>Server Process</h3>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: '16px' }}>
                  {[
                    { label: 'Uptime', value: server?.uptimeFormatted ?? '—' },
                    { label: 'Heap Used', value: server ? `${server.heapUsedMB} MB` : '—' },
                    { label: 'RSS', value: server ? `${server.rssMB} MB` : '—' },
                    { label: 'Node', value: server?.nodeVersion ?? '—' },
                    { label: 'Platform', value: server?.platform ?? '—' },
                    { label: 'CPU hash bench', value: telemetry ? `${telemetry.hashBenchmarkUs}µs` : '—' },
                  ].map((r) => (
                    <div key={r.label} style={{ padding: '12px 14px', background: 'rgba(255,255,255,0.03)', borderRadius: '10px', border: '1px solid rgba(255,255,255,0.05)' }}>
                      <div style={{ fontSize: '11.5px', color: '#94a3b8', textTransform: 'uppercase' }}>{r.label}</div>
                      <div style={{ fontSize: '15px', fontWeight: 700, color: '#f1f5f9', marginTop: '4px', wordBreak: 'break-all' }}>{r.value}</div>
                    </div>
                  ))}
                </div>
              </div>

              <div style={{ ...cardStyle }}>
                <h3 style={{ fontSize: '16px', fontWeight: 700, color: '#f8fafc', margin: '0 0 16px 0' }}>Components</h3>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {(status?.services || []).map((s) => (
                    <div key={s.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 16px', background: 'rgba(255,255,255,0.02)', borderRadius: '8px', gap: '12px' }}>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: '13.5px', fontWeight: 600, color: '#f1f5f9' }}>{s.name}</div>
                        <div style={{ fontSize: '11.5px', color: '#94a3b8' }}>{s.description}</div>
                      </div>
                      <span style={{ flexShrink: 0, fontSize: '11px', fontWeight: 700, padding: '3px 10px', borderRadius: '999px', whiteSpace: 'nowrap',
                        color: s.status === 'Operational' ? '#34d399' : s.status === 'Client capability' ? '#a78bfa' : '#94a3b8',
                        background: s.status === 'Operational' ? 'rgba(16,185,129,0.12)' : s.status === 'Client capability' ? 'rgba(139,92,246,0.12)' : 'rgba(148,163,184,0.12)' }}>
                        {s.status}
                      </span>
                    </div>
                  ))}
                  {!status && !statusError && <div style={{ color: '#94a3b8', fontSize: '13px' }}>Loading…</div>}
                </div>
              </div>
            </div>
          )}

          {/* TAB: API KEYS */}
          {activeTab === 'apikeys' && (
            <div>
              <div style={{ marginBottom: '24px' }}>
                <h2 style={{ fontSize: '24px', fontWeight: 800, color: '#f8fafc', margin: '0 0 6px 0' }}>API Keys</h2>
                <p style={{ color: '#94a3b8', fontSize: '14px', margin: 0 }}>
                  Authenticate REST calls with <code style={{ color: '#a78bfa' }}>Authorization: Bearer &lt;key&gt;</code>. Keys are shown once at creation and stored only as a SHA-256 hash — we cannot show them again.
                </p>
              </div>

              {!email ? (
                <div style={{ ...cardStyle, textAlign: 'center', color: '#94a3b8' }}>
                  Set your account email in the sidebar to manage API keys.
                </div>
              ) : (
                <>
                  <div style={{ ...cardStyle, marginBottom: '20px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
                      <div style={{ fontSize: '13px', color: '#cbd5e1' }}>
                        Plan <strong style={{ color: '#34d399' }}>{keyQuota.plan}</strong> · Keys <strong style={{ color: '#f8fafc' }}>{keyQuota.used} / {keyQuota.quota}</strong>
                      </div>
                      {keyQuota.used >= keyQuota.quota && (
                        <button onClick={() => setActiveTab('billing')} style={{ background: 'transparent', border: 'none', color: '#a78bfa', fontSize: '12.5px', fontWeight: 700, cursor: 'pointer' }}>Upgrade plan →</button>
                      )}
                    </div>
                    <div style={{ display: 'flex', gap: '10px' }}>
                      <input value={keyName} onChange={(e) => setKeyName(e.target.value)} placeholder="Key label (e.g. Production server)" className="input-field" style={{ flex: 1, fontSize: '13.5px' }} />
                      <button onClick={createKey} disabled={keyBusy || keyQuota.used >= keyQuota.quota} className="btn-primary" style={{ padding: '0 18px', borderRadius: '10px', fontSize: '13px', fontWeight: 700 }}>
                        {keyBusy ? 'Creating…' : 'Create key'}
                      </button>
                    </div>
                    {keyNotice && <div style={{ color: '#fbbf24', fontSize: '12.5px', marginTop: '10px' }}>{keyNotice}</div>}
                  </div>

                  {newRawKey && (
                    <div style={{ ...cardStyle, borderColor: 'rgba(16,185,129,0.35)', marginBottom: '20px' }}>
                      <div style={{ fontSize: '13px', fontWeight: 700, color: '#34d399', marginBottom: '8px' }}>New key — copy it now, it will not be shown again</div>
                      <div style={{ display: 'flex', gap: '10px', alignItems: 'center', background: '#030712', border: '1px solid rgba(255,255,255,0.12)', borderRadius: '10px', padding: '10px 14px' }}>
                        <code style={{ flex: 1, fontFamily: 'monospace', fontSize: '13px', color: '#a5b4fc', wordBreak: 'break-all' }}>{newRawKey}</code>
                        <button onClick={() => copyText(newRawKey, setCopiedKey)} style={{ background: 'rgba(139,92,246,0.25)', border: 'none', color: '#fff', borderRadius: '6px', padding: '6px 12px', fontSize: '12px', fontWeight: 700, cursor: 'pointer', flexShrink: 0 }}>
                          {copiedKey ? 'Copied ✓' : 'Copy'}
                        </button>
                      </div>
                    </div>
                  )}

                  <div style={{ ...cardStyle }}>
                    <h3 style={{ fontSize: '15px', fontWeight: 700, color: '#f8fafc', margin: '0 0 16px 0' }}>Your Keys</h3>
                    {keys.length === 0 ? (
                      <div style={{ color: '#94a3b8', fontSize: '13px' }}>No keys yet. Create one above.</div>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                        {keys.map((k) => (
                          <div key={k.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 16px', background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.05)', borderRadius: '10px', gap: '12px' }}>
                            <div style={{ minWidth: 0 }}>
                              <div style={{ fontSize: '13.5px', fontWeight: 600, color: '#f1f5f9' }}>{k.name}</div>
                              <code style={{ fontSize: '12px', color: k.active ? '#a5b4fc' : '#64748b', fontFamily: 'monospace' }}>{k.masked}</code>
                              <span style={{ fontSize: '11.5px', color: '#94a3b8', marginLeft: '10px' }}>
                                {new Date(k.createdAt).toLocaleDateString()} · {k.active ? 'active' : 'revoked'}
                                {k.lastUsedAt ? ` · last used ${new Date(k.lastUsedAt).toLocaleDateString()}` : ' · never used'}
                              </span>
                            </div>
                            {k.active && (
                              <button onClick={() => revokeKey(k.id)} style={{ background: 'transparent', border: '1px solid rgba(239,68,68,0.4)', color: '#f87171', borderRadius: '8px', padding: '6px 12px', fontSize: '12px', fontWeight: 600, cursor: 'pointer', flexShrink: 0 }}>Revoke</button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          )}

          {/* TAB: IFRAME STUDIO */}
          {activeTab === 'embed' && (
            <div>
              <div style={{ marginBottom: '24px' }}>
                <h2 style={{ fontSize: '24px', fontWeight: 800, color: '#f8fafc', margin: '0 0 6px 0' }}>Iframe Studio</h2>
                <p style={{ color: '#94a3b8', fontSize: '14px', margin: 0 }}>
                  Configure an embedded room, preview it live, and copy a drop-in snippet. The preview loads the real <code style={{ color: '#a78bfa' }}>/chat/{embedRoomId || 'DEMO99'}</code> route.
                </p>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '340px 1fr', gap: '24px', alignItems: 'start' }}>
                <div style={{ ...cardStyle, padding: '20px' }}>
                  <h3 style={{ fontSize: '15px', fontWeight: 700, color: '#f8fafc', margin: '0 0 16px 0' }}>Configuration</h3>

                  <div className="input-group" style={{ marginBottom: '16px' }}>
                    <label style={{ fontSize: '12px', color: '#94a3b8', fontWeight: 600 }}>Room Code</label>
                    <input type="text" className="input-field" value={embedRoomId} maxLength={6} onChange={(e) => setEmbedRoomId(e.target.value.toUpperCase())} style={{ fontSize: '13px' }} />
                  </div>

                  <div className="input-group" style={{ marginBottom: '16px' }}>
                    <label style={{ fontSize: '12px', color: '#94a3b8', fontWeight: 600 }}>Theme</label>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: '6px' }}>
                      {['dark', 'cyber', 'minimal'].map((thm) => (
                        <button key={thm} onClick={() => setEmbedTheme(thm)} style={{ padding: '8px', borderRadius: '6px', border: embedTheme === thm ? '1px solid #8b5cf6' : '1px solid rgba(255,255,255,0.1)', background: embedTheme === thm ? 'rgba(139,92,246,0.2)' : 'rgba(255,255,255,0.04)', color: embedTheme === thm ? '#fff' : '#94a3b8', fontSize: '12px', fontWeight: 600, textTransform: 'capitalize', cursor: 'pointer' }}>{thm}</button>
                      ))}
                    </div>
                  </div>

                  <div className="input-group" style={{ marginBottom: '16px' }}>
                    <label style={{ fontSize: '12px', color: '#94a3b8', fontWeight: 600 }}>Accent Color</label>
                    <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                      {['#8b5cf6', '#10b981', '#0ea5e9', '#ec4899', '#f59e0b'].map((c) => (
                        <div key={c} onClick={() => setEmbedAccent(c)} style={{ width: 26, height: 26, borderRadius: '50%', background: c, cursor: 'pointer', outline: embedAccent === c ? '2px solid #fff' : 'none', outlineOffset: '2px' }} />
                      ))}
                      <input type="color" value={embedAccent} onChange={(e) => setEmbedAccent(e.target.value)} style={{ width: 28, height: 28, padding: 0, border: 'none', background: 'transparent', cursor: 'pointer' }} />
                    </div>
                  </div>

                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12.5px', color: '#cbd5e1', cursor: 'pointer', paddingTop: '8px', borderTop: '1px solid rgba(255,255,255,0.08)' }}>
                    <input type="checkbox" checked={embedHideBranding} onChange={(e) => setEmbedHideBranding(e.target.checked)} />
                    <span>Hide Muvlk branding</span>
                  </label>
                </div>

                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                    <div style={{ display: 'flex', gap: '6px', background: 'rgba(255,255,255,0.05)', padding: '3px', borderRadius: '8px' }}>
                      {['desktop', 'tablet', 'mobile'].map((dev) => (
                        <button key={dev} onClick={() => setPreviewDevice(dev)} style={{ padding: '4px 10px', borderRadius: '6px', border: 'none', fontSize: '11px', fontWeight: 600, textTransform: 'capitalize', cursor: 'pointer', background: previewDevice === dev ? 'rgba(139,92,246,0.3)' : 'transparent', color: previewDevice === dev ? '#fff' : '#94a3b8' }}>{dev}</button>
                      ))}
                    </div>
                  </div>

                  <div style={{ width: '100%', display: 'flex', justifyContent: 'center', background: '#030712', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '16px', padding: previewDevice === 'mobile' ? '24px 0' : '0', overflow: 'hidden', marginBottom: '20px' }}>
                    <div style={{ width: previewDevice === 'desktop' ? '100%' : previewDevice === 'tablet' ? '768px' : '375px', height: previewDevice === 'mobile' ? '667px' : '520px', maxWidth: '100%', overflow: 'hidden' }}>
                      <iframe src={`/chat/${embedRoomId || 'DEMO99'}?embed=true`} style={{ width: '100%', height: '100%', border: 'none' }} title="Live embed preview" />
                    </div>
                  </div>

                  <div style={{ ...cardStyle, padding: '18px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                      <div style={{ display: 'flex', gap: '6px' }}>
                        {['react', 'html', 'curl'].map((tab) => (
                          <button key={tab} onClick={() => setEmbedSnippetTab(tab)} style={{ padding: '5px 12px', borderRadius: '6px', border: 'none', fontSize: '11.5px', fontWeight: 700, textTransform: 'uppercase', cursor: 'pointer', background: embedSnippetTab === tab ? 'rgba(139,92,246,0.25)' : 'rgba(255,255,255,0.04)', color: embedSnippetTab === tab ? '#c4b5fd' : '#94a3b8' }}>{tab}</button>
                        ))}
                      </div>
                      <button onClick={() => copyText(embedSnippet, setCopiedSnippet)} style={{ background: 'rgba(139,92,246,0.3)', border: '1px solid rgba(139,92,246,0.5)', color: '#fff', padding: '6px 14px', borderRadius: '8px', fontSize: '12px', fontWeight: 700, cursor: 'pointer' }}>
                        {copiedSnippet ? 'Copied ✓' : 'Copy'}
                      </button>
                    </div>
                    <pre style={{ background: '#030712', padding: '14px', borderRadius: '10px', fontSize: '12.5px', color: '#cbd5e1', overflowX: 'auto', margin: 0, fontFamily: 'monospace' }}>
                      <code>{embedSnippet}</code>
                    </pre>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB: BILLING */}
          {activeTab === 'billing' && (
            <div>
              <div style={{ marginBottom: '24px' }}>
                <h2 style={{ fontSize: '24px', fontWeight: 800, color: '#f8fafc', margin: '0 0 6px 0' }}>Plans &amp; Billing</h2>
                <p style={{ color: '#94a3b8', fontSize: '14px', margin: 0 }}>
                  Paid plans are billed in crypto (USDT) via Binance Pay. Your plan raises your API-key quota and unlocks the verified API tier.
                </p>
              </div>

              {/* Payment provider state — honest about whether checkout is live */}
              <div style={{ ...cardStyle, marginBottom: '20px', borderColor: paymentsConfigured ? 'rgba(16,185,129,0.3)' : 'rgba(245,158,11,0.3)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <span style={{ width: 8, height: 8, borderRadius: '50%', background: paymentsConfigured ? '#34d399' : '#fbbf24' }} />
                  <span style={{ fontSize: '13.5px', fontWeight: 700, color: '#f1f5f9' }}>
                    {paymentsConfigured ? 'Binance Pay is configured — paid checkout is live.' : 'Payments not configured'}
                  </span>
                </div>
                {!paymentsConfigured && (
                  <p style={{ fontSize: '12.5px', color: '#94a3b8', margin: '8px 0 0 18px' }}>
                    Set <code style={{ color: '#a78bfa' }}>BINANCE_PAY_API_KEY</code> and <code style={{ color: '#a78bfa' }}>BINANCE_PAY_SECRET_KEY</code> in the server environment. Paid checkout then works automatically — the free Community plan can still be activated now.
                  </p>
                )}
              </div>

              {billingNotice && (
                <div style={{ ...cardStyle, marginBottom: '20px', color: '#34d399', fontSize: '13px' }}>{billingNotice}</div>
              )}

              {/* Monthly / Yearly toggle */}
              <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '20px' }}>
                <div style={{ display: 'inline-flex', gap: '4px', background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', padding: '4px', borderRadius: '999px' }}>
                  {[{ id: 'month', label: 'Monthly' }, { id: 'year', label: 'Yearly · 2 months free' }].map((opt) => (
                    <button key={opt.id} onClick={() => setBillingInterval(opt.id)} style={{ padding: '7px 16px', borderRadius: '999px', border: 'none', cursor: 'pointer', fontSize: '12.5px', fontWeight: 700, background: billingInterval === opt.id ? 'rgba(139,92,246,0.35)' : 'transparent', color: billingInterval === opt.id ? '#fff' : '#94a3b8' }}>{opt.label}</button>
                  ))}
                </div>
              </div>

              {/* Active checkout (Binance Pay) */}
              {checkout && (
                <div style={{ ...cardStyle, marginBottom: '20px', borderColor: 'rgba(139,92,246,0.35)' }}>
                  <div style={{ fontSize: '14px', fontWeight: 700, color: '#f8fafc', marginBottom: '10px' }}>
                    Order {checkout.orderId} — {checkout.status === 'PENDING' ? 'awaiting payment…' : checkout.status}
                  </div>
                  {checkout.status === 'PENDING' && (
                    <>
                      {checkout.qrcodeLink && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={checkout.qrcodeLink} alt="Binance Pay QR code" style={{ width: 200, height: 200, borderRadius: '12px', background: '#fff', padding: '8px', display: 'block', marginBottom: '12px' }} />
                      )}
                      {checkout.checkoutUrl && (
                        <a href={checkout.checkoutUrl} target="_blank" rel="noopener noreferrer" className="btn-primary" style={{ display: 'inline-block', padding: '10px 18px', borderRadius: '10px', fontSize: '13px', fontWeight: 700, textDecoration: 'none' }}>
                          Open Binance Pay ↗
                        </a>
                      )}
                      <p style={{ fontSize: '12px', color: '#94a3b8', marginTop: '10px' }}>This page checks the order status automatically every few seconds.</p>
                    </>
                  )}
                  <button onClick={() => setCheckout(null)} style={{ background: 'transparent', border: 'none', color: '#94a3b8', fontSize: '12px', fontWeight: 600, cursor: 'pointer', marginTop: '8px', padding: 0 }}>Dismiss</button>
                </div>
              )}

              {/* Plan cards */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: '16px' }}>
                {plans.map((plan) => {
                  const current = (subscription?.planId || 'community') === plan.id;
                  const price = plan.pricing?.[billingInterval]?.priceUsdt ?? plan.priceUsdt;
                  return (
                    <div key={plan.id} style={{ ...cardStyle, borderColor: current ? 'rgba(139,92,246,0.5)' : 'rgba(255,255,255,0.08)', display: 'flex', flexDirection: 'column' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <h3 style={{ fontSize: '17px', fontWeight: 800, color: '#f8fafc', margin: 0 }}>{plan.name}</h3>
                        {current && <span style={{ fontSize: '10.5px', fontWeight: 800, color: '#34d399', background: 'rgba(16,185,129,0.15)', padding: '2px 8px', borderRadius: '999px', textTransform: 'uppercase' }}>Current</span>}
                      </div>
                      <div style={{ fontSize: '26px', fontWeight: 800, color: '#a78bfa', marginTop: '8px' }}>
                        {price === 0 ? 'Free' : `$${price}`}
                        {price > 0 && <span style={{ fontSize: '13px', color: '#94a3b8', fontWeight: 600 }}> USDT/{billingInterval === 'year' ? 'year' : 'month'}</span>}
                      </div>
                      <p style={{ fontSize: '12.5px', color: '#94a3b8', margin: '6px 0 14px 0' }}>{plan.tagline}</p>
                      <ul style={{ listStyle: 'none', padding: 0, margin: '0 0 18px 0', display: 'flex', flexDirection: 'column', gap: '8px', flex: 1 }}>
                        {plan.features.map((f) => (
                          <li key={f} style={{ display: 'flex', gap: '8px', fontSize: '12.5px', color: '#cbd5e1' }}>
                            <CheckCircleIcon size={15} color="#34d399" /> <span>{f}</span>
                          </li>
                        ))}
                      </ul>
                      <button
                        onClick={() => startCheckout(plan.id)}
                        disabled={current || billingBusy || (price > 0 && !paymentsConfigured)}
                        className={current ? '' : 'btn-primary'}
                        style={{ width: '100%', padding: '10px', borderRadius: '10px', fontSize: '13px', fontWeight: 700, cursor: current ? 'default' : 'pointer',
                          background: current ? 'rgba(255,255,255,0.06)' : undefined,
                          color: current ? '#94a3b8' : undefined,
                          border: current ? '1px solid rgba(255,255,255,0.1)' : undefined,
                          opacity: (price > 0 && !paymentsConfigured && !current) ? 0.5 : 1 }}
                      >
                        {current ? 'Current plan' : price === 0 ? 'Activate free' : paymentsConfigured ? `Pay with ${session?.provider === 'binance' ? 'Binance' : 'Whop'}` : 'Payments not configured'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

        </main>
      </div>
    </div>
  );
}
