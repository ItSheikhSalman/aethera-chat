'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';
import Link from 'next/link';
import AppNav from '@/components/AppNav';
import { generateArchiveKeypair } from '@/lib/crypto/production/archiveEnvelope';
import {
  ChartIcon,
  KeyIcon,
  PaletteIcon,
  CreditCardIcon,
  CheckCircleIcon,
  CodeIcon,
  ZapIcon,
} from '@/components/Icons';

const cardStyle = {
  background: 'var(--bg-card)',
  border: '1px solid var(--border-light)',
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

  // WhatsApp / Manual Payment Verification State
  const [waConsolePlan, setWaConsolePlan] = useState('developer');
  const [waConsoleTrx, setWaConsoleTrx] = useState('');
  const [waConsoleMethod, setWaConsoleMethod] = useState('easypaisa'); // 'easypaisa' | 'jazzcash' | 'binance' | 'bank'
  const [waConsoleBusy, setWaConsoleBusy] = useState(false);
  const [waConsoleNotice, setWaConsoleNotice] = useState(null);

  // Iframe embed studio (fully client-side, generates real drop-in snippets)
  const [embedRoomId, setEmbedRoomId] = useState('DEMO99');
  const [embedTheme, setEmbedTheme] = useState('dark');
  const [embedAccent, setEmbedAccent] = useState('#8b5cf6');
  const [embedHideBranding, setEmbedHideBranding] = useState(true);
  const [previewDevice, setPreviewDevice] = useState('desktop');
  const [embedSnippetTab, setEmbedSnippetTab] = useState('react');
  const [copiedSnippet, setCopiedSnippet] = useState(false);
  const [origin, setOrigin] = useState('https://muvlk.vercel.app');

  // Message Store (encrypted archive) — keypair is generated fully client-side.
  // The SECRET key is shown once and never sent to the server; MUVLK only ever
  // sees (and only optionally) the PUBLIC key.
  const [archiveKeys, setArchiveKeys] = useState(null); // { publicKeyB64, secretKeyB64 }
  const [archiveWebhook, setArchiveWebhook] = useState('');
  const [copiedArchivePub, setCopiedArchivePub] = useState(false);
  const [copiedArchiveSnippet, setCopiedArchiveSnippet] = useState(false);
  const [secretDownloaded, setSecretDownloaded] = useState(false);

  // API Explorer & Sandbox State
  const [explorerEndpoint, setExplorerEndpoint] = useState('POST /api/v1/rooms');
  const [explorerAuthMode, setExplorerAuthMode] = useState('auto'); // 'auto' | 'custom' | 'none'
  const [explorerCustomKey, setExplorerCustomKey] = useState('');
  const [explorerRoomId, setExplorerRoomId] = useState('DEMO99');
  const [explorerManageToken, setExplorerManageToken] = useState('');
  const [explorerBody, setExplorerBody] = useState(JSON.stringify({
    title: 'Enterprise Consultation Call',
    expiresInMinutes: 120,
    maxParticipants: 12,
    password: '',
  }, null, 2));
  const [explorerBusy, setExplorerBusy] = useState(false);
  const [explorerResult, setExplorerResult] = useState(null);
  const [copiedExplorerRes, setCopiedExplorerRes] = useState(false);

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

  const activateViaWaConsole = async (planId) => {
    const targetPlan = planId || waConsolePlan;
    if (!waConsoleTrx.trim()) {
      setWaConsoleNotice({ type: 'error', text: 'Enter your Payment Transaction ID or Reference number.' });
      return;
    }
    setWaConsoleBusy(true);
    setWaConsoleNotice(null);
    try {
      const res = await fetch('/api/v1/billing/wa-activate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: email || session?.email,
          phone: session?.phone,
          planId: targetPlan,
          transactionId: waConsoleTrx.trim(),
          method: waConsoleMethod,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to activate plan');
      }
      setBillingNotice(`Plan upgraded to ${data.planName || targetPlan} successfully!`);
      setWaConsoleNotice({ type: 'success', text: `Plan ${data.planName || targetPlan} activated! Key quota updated to ${data.quota}.` });
      if (email || session?.email) {
        await loadBilling(email || session?.email);
        await loadKeys(email || session?.email);
      }
    } catch (err) {
      setWaConsoleNotice({ type: 'error', text: err.message || 'Activation failed' });
    } finally {
      setWaConsoleBusy(false);
    }
  };

  const copyText = (text, setter) => {
    try { navigator.clipboard.writeText(text); } catch { /* ignore */ }
    setter(true);
    setTimeout(() => setter(false), 2000);
  };

  // ---- Message Store (encrypted archive) -----------------------------------
  const generateArchive = () => {
    try {
      const kp = generateArchiveKeypair(); // { publicKeyB64, secretKeyB64 }
      setArchiveKeys(kp);
      setSecretDownloaded(false);
    } catch {
      /* crypto unavailable — ignore */
    }
  };

  const downloadSecret = () => {
    if (!archiveKeys) return;
    const body = [
      '# MUVLK archive SECRET key — keep this private, MUVLK cannot recover it.',
      '# Use it in your backend with public/muvlk-decrypt.mjs to read archived messages.',
      `MUVLK_ARCHIVE_SECRET=${archiveKeys.secretKeyB64}`,
      `MUVLK_ARCHIVE_PUBLIC=${archiveKeys.publicKeyB64}`,
      '',
    ].join('\n');
    try {
      const blob = new Blob([body], { type: 'text/plain' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'muvlk-archive.key';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setSecretDownloaded(true);
    } catch { /* ignore */ }
  };

  const archiveSnippet = useMemo(() => {
    const pub = archiveKeys?.publicKeyB64 || 'YOUR_ARCHIVE_PUBLIC_KEY';
    const wh = archiveWebhook.trim();
    const persistLines = wh
      ? `    persist: {\n      publicKey: '${pub}',\n      webhook: '${wh}',\n    },`
      : `    persist: {\n      publicKey: '${pub}',\n    },`;
    return `<script src="${origin}/sdk.js"></script>
<div id="call-box"></div>
<script>
  Muvlk.createRoom({
    container: '#call-box',
    room: '${embedRoomId || 'DEMO99'}',
${persistLines}
    onMessage: (envelope) => {
      // 'envelope' is OPAQUE ciphertext — MUVLK cannot read it.
      // Store it as-is, then decrypt later in your backend with your SECRET key.
      saveToYourDatabase(envelope);
    },
  });
</script>`;
  }, [origin, embedRoomId, archiveKeys, archiveWebhook]);

  // ---- API Explorer Request Execution ---------------------------------------
  const executeExplorerRequest = async () => {
    setExplorerBusy(true);
    setExplorerResult(null);
    const start = performance.now();
    try {
      let url = '';
      let method = 'GET';
      const headers = { 'Content-Type': 'application/json' };
      let bodyData = undefined;

      // Determine active auth header
      let tokenToUse = '';
      if (explorerAuthMode === 'auto') {
        tokenToUse = newRawKey || '';
      } else if (explorerAuthMode === 'custom') {
        tokenToUse = explorerCustomKey.trim();
      }
      if (tokenToUse) {
        headers['Authorization'] = `Bearer ${tokenToUse}`;
      }

      if (explorerEndpoint === 'POST /api/v1/rooms') {
        url = '/api/v1/rooms';
        method = 'POST';
        bodyData = explorerBody;
      } else if (explorerEndpoint === 'GET /api/v1/rooms') {
        url = `/api/v1/rooms?roomId=${encodeURIComponent(explorerRoomId.trim().toUpperCase() || 'DEMO99')}`;
        method = 'GET';
      } else if (explorerEndpoint === 'DELETE /api/v1/rooms') {
        url = `/api/v1/rooms?roomId=${encodeURIComponent(explorerRoomId.trim().toUpperCase() || 'DEMO99')}`;
        method = 'DELETE';
        if (explorerManageToken.trim()) {
          headers['x-manage-token'] = explorerManageToken.trim();
        }
      } else if (explorerEndpoint === 'GET /api/status') {
        url = '/api/status';
        method = 'GET';
      } else if (explorerEndpoint === 'GET /api/v1/keys') {
        url = `/api/v1/keys?email=${encodeURIComponent(email || 'demo@muvlk.io')}`;
        method = 'GET';
      }

      const res = await fetch(url, {
        method,
        headers,
        body: ['POST', 'PUT', 'PATCH'].includes(method) ? bodyData : undefined,
      });

      const latencyMs = Math.round(performance.now() - start);
      let data;
      try {
        data = await res.json();
      } catch {
        data = await res.text();
      }

      // Auto-populate room state for chained testing
      if (data && data.roomId) {
        setExplorerRoomId(data.roomId);
        if (data.manageToken) {
          setExplorerManageToken(data.manageToken);
        }
      }

      setExplorerResult({
        status: res.status,
        statusText: res.statusText || (res.ok ? 'OK' : 'Error'),
        ok: res.ok,
        timeMs: latencyMs,
        data,
      });
    } catch (err) {
      setExplorerResult({
        status: 0,
        statusText: 'Network / Client Error',
        ok: false,
        timeMs: Math.round(performance.now() - start),
        data: { error: err.message },
      });
    } finally {
      setExplorerBusy(false);
    }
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
      <div style={{ minHeight: '100dvh', background: 'var(--bg-deep)', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14 }}>
        {redirecting ? 'Redirecting to sign in…' : 'Loading console…'}
      </div>
    );
  }

  return (
    <div className="mvc-shell">
      <div className="mvc-aurora" aria-hidden="true" />
      <AppNav
        section="Developer Console"
        actions={
          <>
            <Link
              href="/status"
              className="mvc-badge"
              style={{
                textDecoration: 'none',
                ...(statusError
                  ? { color: 'var(--warning)', background: 'rgba(251,191,36,0.12)', border: '1px solid rgba(251,191,36,0.3)' }
                  : { color: 'var(--accent-light)', background: 'rgba(16,185,129,0.14)', border: '1px solid rgba(16,185,129,0.3)' }),
              }}
            >
              <span style={{ width: 6, height: 6, borderRadius: '50%', background: statusError ? 'var(--warning)' : 'var(--accent-light)' }} />
              {statusError ? 'Status unavailable' : 'API responding'}
            </Link>
            {authed && (
              <a href="/api/auth/logout" className="mvc-btn mvc-btn-ghost">Log out</a>
            )}
          </>
        }
      />

      {/* Workspace */}
      <div className="mvc-layout">
        <aside className="mvc-sidebar">
          {[
            { id: 'overview', label: 'Telemetry', icon: <ChartIcon size={18} /> },
            { id: 'apikeys', label: 'API Keys', icon: <KeyIcon size={18} /> },
            { id: 'explorer', label: 'API Explorer', icon: <CodeIcon size={18} /> },
            { id: 'embed', label: 'Iframe Studio', icon: <PaletteIcon size={18} /> },
            { id: 'store', label: 'Message Store', icon: <KeyIcon size={18} /> },
            { id: 'billing', label: 'Plans & Billing', icon: <CreditCardIcon size={18} /> },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`mvc-nav-item${activeTab === tab.id ? ' active' : ''}`}
            >
              <span style={{ display: 'flex' }}>{tab.icon}</span>
              <span>{tab.label}</span>
            </button>
          ))}
        </aside>

        <main className="mvc-main">
          {/* Account email widget (top of content on all sizes) */}
          <div className="mvc-card" style={{ background: 'rgba(139,92,246,0.08)', borderColor: 'rgba(139,92,246,0.25)', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '12px', justifyContent: 'space-between' }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: '11px', fontWeight: 800, color: 'var(--primary-light)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '4px' }}>Account</div>
              {authed ? (
                <>
                  <div style={{ fontSize: '14px', color: 'var(--text-primary)', fontWeight: 600, wordBreak: 'break-all' }}>{email}</div>
                  <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '2px' }}>
                    Plan: <strong style={{ color: 'var(--accent-light)' }}>{session?.plan || subscription?.planId || keyQuota.plan}</strong>
                    <span style={{ color: session?.authMethod === 'whatsapp' ? '#25D366' : 'var(--primary-light)', fontWeight: 700, marginLeft: '10px' }}>
                      {session?.authMethod === 'whatsapp'
                        ? `📱 WhatsApp Verified ${session.phone ? `(${session.phone})` : ''}`
                        : `✓ Verified via ${session?.provider === 'binance' ? 'Binance' : 'Whop'}`}
                    </span>
                  </div>
                </>
              ) : email ? (
                <>
                  <div style={{ fontSize: '14px', color: 'var(--text-primary)', fontWeight: 600, wordBreak: 'break-all' }}>{email}</div>
                  <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '2px' }}>Plan: <strong style={{ color: 'var(--accent-light)' }}>{subscription?.planId || keyQuota.plan}</strong></div>
                </>
              ) : (
                <div style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>Set your account email to manage keys &amp; billing.</div>
              )}
            </div>
            {authed ? null : email ? (
              <button onClick={() => { setEmail(''); setEmailDraft(''); try { localStorage.removeItem('muvlk_console_email'); } catch {} }} className="mvc-btn mvc-btn-ghost">Switch account</button>
            ) : (
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <input value={emailDraft} onChange={(e) => setEmailDraft(e.target.value)} placeholder="you@example.com" className="mvc-input" style={{ width: 'auto', minWidth: '200px' }} />
                <button onClick={saveEmail} className="mvc-btn mvc-btn-primary">Set email</button>
              </div>
            )}
          </div>

          {/* TAB: TELEMETRY */}
          {activeTab === 'overview' && (
            <div>
              <div style={{ marginBottom: '24px' }}>
                <h2 style={{ fontSize: 'clamp(20px, 4vw, 24px)', fontWeight: 800, color: 'var(--text-primary)', margin: '0 0 6px 0' }}>Live Telemetry</h2>
                <p style={{ color: 'var(--text-secondary)', fontSize: '14px', margin: 0 }}>
                  Real metrics from this server instance. This is a single self-hosted node — there is no multi-region edge network or historical uptime database.
                </p>
              </div>

              {statusError && (
                <div style={{ ...cardStyle, borderColor: 'rgba(245,158,11,0.3)', marginBottom: '20px', color: 'var(--warning)', fontSize: '13px' }}>
                  Could not reach /api/status. Metrics below may be stale.
                </div>
              )}

              <div className="mvc-metric-grid" style={{ marginBottom: '24px' }}>
                {[
                  { label: 'Active Rooms', value: telemetry?.activeRooms ?? '—', color: 'var(--text-primary)' },
                  { label: 'Live Peers', value: telemetry?.activePeers ?? '—', color: 'var(--primary-light)' },
                  { label: 'API Latency', value: apiLatency != null ? `${apiLatency}ms` : '—', color: 'var(--info)' },
                  { label: 'Subscribers', value: telemetry?.totalSubscribers ?? '—', color: 'var(--accent-light)' },
                ].map((m) => (
                  <div key={m.label} className="mvc-metric">
                    <div className="mvc-metric-label">{m.label}</div>
                    <div className="mvc-metric-value" style={{ color: m.color }}>{m.value}</div>
                  </div>
                ))}
              </div>

              <div style={{ ...cardStyle, marginBottom: '24px' }}>
                <h3 style={{ fontSize: '16px', fontWeight: 700, color: 'var(--text-primary)', margin: '0 0 16px 0' }}>Server Process</h3>
                <div className="mvc-metric-grid">
                  {[
                    { label: 'Uptime', value: server?.uptimeFormatted ?? '—' },
                    { label: 'Heap Used', value: server ? `${server.heapUsedMB} MB` : '—' },
                    { label: 'RSS', value: server ? `${server.rssMB} MB` : '—' },
                    { label: 'Node', value: server?.nodeVersion ?? '—' },
                    { label: 'Platform', value: server?.platform ?? '—' },
                    { label: 'CPU hash bench', value: telemetry ? `${telemetry.hashBenchmarkUs}µs` : '—' },
                  ].map((r) => (
                    <div key={r.label} style={{ padding: '12px 14px', background: 'var(--bg-glass)', borderRadius: '10px', border: '1px solid var(--bg-glass)' }}>
                      <div style={{ fontSize: '11.5px', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>{r.label}</div>
                      <div style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text-primary)', marginTop: '4px', wordBreak: 'break-all' }}>{r.value}</div>
                    </div>
                  ))}
                </div>
              </div>

              <div style={{ ...cardStyle }}>
                <h3 style={{ fontSize: '16px', fontWeight: 700, color: 'var(--text-primary)', margin: '0 0 16px 0' }}>Components</h3>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {(status?.services || []).map((s) => (
                    <div key={s.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 16px', background: 'var(--bg-glass)', borderRadius: '8px', gap: '12px' }}>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: '13.5px', fontWeight: 600, color: 'var(--text-primary)' }}>{s.name}</div>
                        <div style={{ fontSize: '11.5px', color: 'var(--text-secondary)' }}>{s.description}</div>
                      </div>
                      <span style={{ flexShrink: 0, fontSize: '11px', fontWeight: 700, padding: '3px 10px', borderRadius: '999px', whiteSpace: 'nowrap',
                        color: s.status === 'Operational' ? 'var(--accent-light)' : s.status === 'Client capability' ? 'var(--primary-light)' : 'var(--text-secondary)',
                        background: s.status === 'Operational' ? 'rgba(16,185,129,0.12)' : s.status === 'Client capability' ? 'rgba(139,92,246,0.12)' : 'rgba(148,163,184,0.12)' }}>
                        {s.status}
                      </span>
                    </div>
                  ))}
                  {!status && !statusError && <div style={{ color: 'var(--text-secondary)', fontSize: '13px' }}>Loading…</div>}
                </div>
              </div>
            </div>
          )}

          {/* TAB: API KEYS */}
          {activeTab === 'apikeys' && (
            <div>
              <div style={{ marginBottom: '24px' }}>
                <h2 style={{ fontSize: 'clamp(20px, 4vw, 24px)', fontWeight: 800, color: 'var(--text-primary)', margin: '0 0 6px 0' }}>API Keys</h2>
                <p style={{ color: 'var(--text-secondary)', fontSize: '14px', margin: 0 }}>
                  Authenticate REST calls with <code style={{ color: 'var(--primary-light)' }}>Authorization: Bearer &lt;key&gt;</code>. Keys are shown once at creation and stored only as a SHA-256 hash — we cannot show them again.
                </p>
              </div>

              {!email ? (
                <div style={{ ...cardStyle, textAlign: 'center', color: 'var(--text-secondary)' }}>
                  Set your account email in the sidebar to manage API keys.
                </div>
              ) : (
                <>
                  <div style={{ ...cardStyle, marginBottom: '20px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
                      <div style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
                        Plan <strong style={{ color: 'var(--accent-light)' }}>{keyQuota.plan}</strong> · Keys <strong style={{ color: 'var(--text-primary)' }}>{keyQuota.used} / {keyQuota.quota}</strong>
                      </div>
                      {keyQuota.used >= keyQuota.quota && (
                        <button onClick={() => setActiveTab('billing')} style={{ background: 'transparent', border: 'none', color: 'var(--primary-light)', fontSize: '12.5px', fontWeight: 700, cursor: 'pointer' }}>Upgrade plan →</button>
                      )}
                    </div>
                    <div style={{ display: 'flex', gap: '10px' }}>
                      <input value={keyName} onChange={(e) => setKeyName(e.target.value)} placeholder="Key label (e.g. Production server)" className="input-field" style={{ flex: 1, fontSize: '13.5px' }} />
                      <button onClick={createKey} disabled={keyBusy || keyQuota.used >= keyQuota.quota} className="btn-primary" style={{ padding: '0 18px', borderRadius: '10px', fontSize: '13px', fontWeight: 700 }}>
                        {keyBusy ? 'Creating…' : 'Create key'}
                      </button>
                    </div>
                    {keyNotice && <div style={{ color: 'var(--warning)', fontSize: '12.5px', marginTop: '10px' }}>{keyNotice}</div>}
                  </div>

                  {newRawKey && (
                    <div style={{ ...cardStyle, borderColor: 'rgba(16,185,129,0.35)', marginBottom: '20px' }}>
                      <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--accent-light)', marginBottom: '8px' }}>New key — copy it now, it will not be shown again</div>
                      <div style={{ display: 'flex', gap: '10px', alignItems: 'center', background: 'var(--bg-deep)', border: '1px solid var(--border-medium)', borderRadius: '10px', padding: '10px 14px' }}>
                        <code style={{ flex: 1, fontFamily: 'monospace', fontSize: '13px', color: 'var(--primary-light)', wordBreak: 'break-all' }}>{newRawKey}</code>
                        <button onClick={() => copyText(newRawKey, setCopiedKey)} style={{ background: 'rgba(139,92,246,0.25)', border: 'none', color: '#fff', borderRadius: '6px', padding: '6px 12px', fontSize: '12px', fontWeight: 700, cursor: 'pointer', flexShrink: 0 }}>
                          {copiedKey ? 'Copied ✓' : 'Copy'}
                        </button>
                      </div>
                    </div>
                  )}

                  <div style={{ ...cardStyle }}>
                    <h3 style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text-primary)', margin: '0 0 16px 0' }}>Your Keys</h3>
                    {keys.length === 0 ? (
                      <div style={{ color: 'var(--text-secondary)', fontSize: '13px' }}>No keys yet. Create one above.</div>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                        {keys.map((k) => (
                          <div key={k.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 16px', background: 'var(--bg-glass)', border: '1px solid var(--bg-glass)', borderRadius: '10px', gap: '12px' }}>
                            <div style={{ minWidth: 0 }}>
                              <div style={{ fontSize: '13.5px', fontWeight: 600, color: 'var(--text-primary)' }}>{k.name}</div>
                              <code style={{ fontSize: '12px', color: k.active ? 'var(--primary-light)' : 'var(--text-muted)', fontFamily: 'monospace' }}>{k.masked}</code>
                              <span style={{ fontSize: '11.5px', color: 'var(--text-secondary)', marginLeft: '10px' }}>
                                {new Date(k.createdAt).toLocaleDateString()} · {k.active ? 'active' : 'revoked'}
                                {k.lastUsedAt ? ` · last used ${new Date(k.lastUsedAt).toLocaleDateString()}` : ' · never used'}
                              </span>
                            </div>
                            {k.active && (
                              <button onClick={() => revokeKey(k.id)} style={{ background: 'transparent', border: '1px solid rgba(239,68,68,0.4)', color: 'var(--danger)', borderRadius: '8px', padding: '6px 12px', fontSize: '12px', fontWeight: 600, cursor: 'pointer', flexShrink: 0 }}>Revoke</button>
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

          {/* TAB: API EXPLORER & SANDBOX */}
          {activeTab === 'explorer' && (
            <div>
              <div style={{ marginBottom: '24px' }}>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '11px', fontWeight: 800, color: 'var(--accent-light)', textTransform: 'uppercase', letterSpacing: '0.06em', background: 'rgba(16,185,129,0.1)', border: '1px solid rgba(16,185,129,0.25)', padding: '3px 9px', borderRadius: '999px', marginBottom: '8px' }}>
                  <ZapIcon size={12} /> Interactive API Sandbox
                </div>
                <h2 style={{ fontSize: 'clamp(20px, 4vw, 24px)', fontWeight: 800, color: 'var(--text-primary)', margin: '0 0 6px 0' }}>API Explorer &amp; Playground</h2>
                <p style={{ color: 'var(--text-secondary)', fontSize: '14px', margin: 0 }}>
                  Test all MUVLK REST API endpoints live against this server instance. Inspect response latency, headers, and full payload JSON.
                </p>
              </div>

              {/* Endpoint Selector Tabs */}
              <div style={{ ...cardStyle, marginBottom: '20px' }}>
                <div style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '12px' }}>
                  Select Endpoint
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '8px', marginBottom: '18px' }}>
                  {[
                    { ep: 'POST /api/v1/rooms', method: 'POST', label: 'Create Room' },
                    { ep: 'GET /api/v1/rooms', method: 'GET', label: 'Inspect Room' },
                    { ep: 'DELETE /api/v1/rooms', method: 'DELETE', label: 'Close / Delete' },
                    { ep: 'GET /api/status', method: 'GET', label: 'Node Telemetry' },
                    { ep: 'GET /api/v1/keys', method: 'GET', label: 'List Keys' },
                  ].map((item) => {
                    const isSelected = explorerEndpoint === item.ep;
                    return (
                      <button
                        key={item.ep}
                        onClick={() => setExplorerEndpoint(item.ep)}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '8px',
                          padding: '10px 14px',
                          borderRadius: '10px',
                          background: isSelected ? 'rgba(99,102,241,0.15)' : 'var(--bg-glass)',
                          border: isSelected ? '1px solid var(--primary-light)' : '1px solid var(--border-light)',
                          color: isSelected ? 'var(--text-primary)' : 'var(--text-secondary)',
                          cursor: 'pointer',
                          textAlign: 'left',
                          transition: 'all 150ms ease',
                        }}
                      >
                        <span
                          style={{
                            fontSize: '10px',
                            fontWeight: 800,
                            padding: '2px 6px',
                            borderRadius: '4px',
                            color: '#000',
                            background: item.method === 'POST' ? 'var(--accent)' : item.method === 'DELETE' ? 'var(--danger)' : 'var(--accent-light)',
                          }}
                        >
                          {item.method}
                        </span>
                        <span style={{ fontSize: '13px', fontWeight: 600 }}>{item.label}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Authentication selector */}
                <div style={{ padding: '14px', borderRadius: '10px', background: 'var(--bg-glass)', border: '1px solid var(--border-light)', marginBottom: '16px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '8px' }}>
                    <div style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase' }}>
                      Authorization Header
                    </div>
                    <div style={{ display: 'flex', gap: '6px' }}>
                      {[
                        { id: 'auto', label: 'Auto (Key in RAM)' },
                        { id: 'custom', label: 'Custom Key' },
                        { id: 'none', label: 'None (Community)' },
                      ].map((m) => (
                        <button
                          key={m.id}
                          onClick={() => setExplorerAuthMode(m.id)}
                          style={{
                            padding: '4px 10px',
                            borderRadius: '6px',
                            border: 'none',
                            fontSize: '11px',
                            fontWeight: 700,
                            cursor: 'pointer',
                            background: explorerAuthMode === m.id ? 'rgba(99,102,241,0.3)' : 'transparent',
                            color: explorerAuthMode === m.id ? 'var(--primary-light)' : 'var(--text-secondary)',
                          }}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {explorerAuthMode === 'custom' && (
                    <input
                      type="text"
                      placeholder="muvlk_sk_..."
                      value={explorerCustomKey}
                      onChange={(e) => setExplorerCustomKey(e.target.value)}
                      className="input-field"
                      style={{ width: '100%', fontSize: '13px', fontFamily: 'monospace' }}
                    />
                  )}
                  {explorerAuthMode === 'auto' && (
                    <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                      {newRawKey
                        ? `Using freshly issued key (${newRawKey.slice(0, 14)}...)`
                        : 'No active raw key in memory. Create one in the API Keys tab or supply a custom key.'}
                    </div>
                  )}
                </div>

                {/* Endpoint Parameters */}
                {explorerEndpoint === 'POST /api/v1/rooms' && (
                  <div style={{ marginBottom: '16px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                      <label style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-secondary)' }}>Request Body (JSON)</label>
                      <button
                        onClick={() => setExplorerBody(JSON.stringify({
                          title: 'Executive Session #' + Math.floor(Math.random() * 900 + 100),
                          expiresInMinutes: 60,
                          maxParticipants: 8,
                          password: '',
                        }, null, 2))}
                        style={{ background: 'transparent', border: 'none', color: 'var(--primary-light)', fontSize: '11px', fontWeight: 700, cursor: 'pointer' }}
                      >
                        Reset Template
                      </button>
                    </div>
                    <textarea
                      rows={7}
                      value={explorerBody}
                      onChange={(e) => setExplorerBody(e.target.value)}
                      className="input-field"
                      style={{ width: '100%', fontFamily: 'monospace', fontSize: '12.5px', lineHeight: 1.5 }}
                    />
                  </div>
                )}

                {(explorerEndpoint === 'GET /api/v1/rooms' || explorerEndpoint === 'DELETE /api/v1/rooms') && (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px', marginBottom: '16px' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '4px' }}>Room ID (6 Alphanumeric)</label>
                      <input
                        type="text"
                        maxLength={6}
                        value={explorerRoomId}
                        onChange={(e) => setExplorerRoomId(e.target.value.toUpperCase())}
                        className="input-field"
                        style={{ width: '100%', fontSize: '13.5px', fontFamily: 'monospace' }}
                      />
                    </div>
                    {explorerEndpoint === 'DELETE /api/v1/rooms' && (
                      <div>
                        <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '4px' }}>x-manage-token (Required for DELETE)</label>
                        <input
                          type="text"
                          placeholder="e.g. 9f4e2b..."
                          value={explorerManageToken}
                          onChange={(e) => setExplorerManageToken(e.target.value)}
                          className="input-field"
                          style={{ width: '100%', fontSize: '13.5px', fontFamily: 'monospace' }}
                        />
                      </div>
                    )}
                  </div>
                )}

                <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                  <button
                    onClick={executeExplorerRequest}
                    disabled={explorerBusy}
                    className="btn-primary"
                    style={{
                      padding: '11px 22px',
                      borderRadius: '10px',
                      fontSize: '13.5px',
                      fontWeight: 700,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '8px',
                      cursor: explorerBusy ? 'not-allowed' : 'pointer',
                    }}
                  >
                    <ZapIcon size={16} />
                    {explorerBusy ? 'Executing Request...' : 'Send API Request'}
                  </button>
                  <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                    Sends real HTTP request to local server
                  </span>
                </div>
              </div>

              {/* Response Output Box */}
              {explorerResult && (
                <div
                  style={{
                    ...cardStyle,
                    borderColor: explorerResult.ok ? 'rgba(16,185,129,0.35)' : 'rgba(239,68,68,0.35)',
                    animation: 'fadeIn 200ms ease',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '14px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <span
                        style={{
                          fontSize: '12px',
                          fontWeight: 800,
                          padding: '3px 10px',
                          borderRadius: '999px',
                          background: explorerResult.ok ? 'rgba(16,185,129,0.15)' : 'rgba(239,68,68,0.15)',
                          color: explorerResult.ok ? 'var(--accent-light)' : 'var(--danger)',
                          border: `1px solid ${explorerResult.ok ? 'rgba(16,185,129,0.3)' : 'rgba(239,68,68,0.3)'}`,
                        }}
                      >
                        {explorerResult.status} {explorerResult.statusText}
                      </span>
                      <span style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                        Roundtrip: <strong style={{ color: 'var(--text-primary)' }}>{explorerResult.timeMs} ms</strong>
                      </span>
                    </div>

                    <button
                      onClick={() => copyText(JSON.stringify(explorerResult.data, null, 2), setCopiedExplorerRes)}
                      className="mvc-btn mvc-btn-ghost"
                      style={{ padding: '4px 10px', fontSize: '11.5px' }}
                    >
                      {copiedExplorerRes ? 'Copied JSON ✓' : 'Copy Response'}
                    </button>
                  </div>

                  {/* Room Quick-Action Dock */}
                  {explorerResult.data && explorerResult.data.roomId && (
                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', padding: '12px', background: 'rgba(99,102,241,0.08)', borderRadius: '10px', border: '1px solid rgba(99,102,241,0.2)', marginBottom: '14px' }}>
                      {explorerResult.data.hostUrl && (
                        <a
                          href={explorerResult.data.hostUrl}
                          target="_blank"
                          rel="noreferrer"
                          style={{ background: 'var(--primary)', color: '#042f1a', textDecoration: 'none', padding: '6px 12px', borderRadius: '6px', fontSize: '12px', fontWeight: 700 }}
                        >
                          Join as Host ↗
                        </a>
                      )}
                      {explorerResult.data.roomUrl && (
                        <a
                          href={explorerResult.data.roomUrl}
                          target="_blank"
                          rel="noreferrer"
                          style={{ background: 'rgba(255,255,255,0.08)', color: 'var(--text-primary)', textDecoration: 'none', padding: '6px 12px', borderRadius: '6px', fontSize: '12px', fontWeight: 600 }}
                        >
                          Join as Guest ↗
                        </a>
                      )}
                      <button
                        onClick={() => {
                          setEmbedRoomId(explorerResult.data.roomId);
                          setActiveTab('embed');
                        }}
                        style={{ background: 'transparent', border: '1px solid var(--border-medium)', color: 'var(--primary-light)', padding: '6px 12px', borderRadius: '6px', fontSize: '12px', fontWeight: 600, cursor: 'pointer' }}
                      >
                        Open in Iframe Studio
                      </button>
                    </div>
                  )}

                  <pre style={{ margin: 0, padding: '16px', borderRadius: '10px', background: 'var(--bg-deep)', border: '1px solid var(--border-light)', overflowX: 'auto', fontSize: '12.5px', fontFamily: 'monospace', color: explorerResult.ok ? 'var(--info)' : 'var(--danger)', lineHeight: 1.5 }}>
                    <code>{JSON.stringify(explorerResult.data, null, 2)}</code>
                  </pre>
                </div>
              )}
            </div>
          )}

          {/* TAB: IFRAME STUDIO */}
          {activeTab === 'embed' && (
            <div>
              <div style={{ marginBottom: '24px' }}>
                <h2 style={{ fontSize: 'clamp(20px, 4vw, 24px)', fontWeight: 800, color: 'var(--text-primary)', margin: '0 0 6px 0' }}>Iframe Studio</h2>
                <p style={{ color: 'var(--text-secondary)', fontSize: '14px', margin: 0 }}>
                  Configure an embedded room, preview it live, and copy a drop-in snippet. The preview loads the real <code style={{ color: 'var(--primary-light)' }}>/chat/{embedRoomId || 'DEMO99'}</code> route.
                </p>
              </div>

              <div className="mvc-studio-grid" style={{ display: 'grid', gap: '24px', alignItems: 'start' }}>
                <div style={{ ...cardStyle, padding: '20px' }}>
                  <h3 style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text-primary)', margin: '0 0 16px 0' }}>Configuration</h3>

                  <div className="input-group" style={{ marginBottom: '16px' }}>
                    <label style={{ fontSize: '12px', color: 'var(--text-secondary)', fontWeight: 600 }}>Room Code</label>
                    <input type="text" className="input-field" value={embedRoomId} maxLength={6} onChange={(e) => setEmbedRoomId(e.target.value.toUpperCase())} style={{ fontSize: '13px' }} />
                  </div>

                  <div className="input-group" style={{ marginBottom: '16px' }}>
                    <label style={{ fontSize: '12px', color: 'var(--text-secondary)', fontWeight: 600 }}>Theme</label>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: '6px' }}>
                      {['dark', 'cyber', 'minimal'].map((thm) => (
                        <button key={thm} onClick={() => setEmbedTheme(thm)} style={{ padding: '8px', borderRadius: '6px', border: embedTheme === thm ? '1px solid #8b5cf6' : '1px solid var(--border-light)', background: embedTheme === thm ? 'rgba(139,92,246,0.2)' : 'var(--bg-glass)', color: embedTheme === thm ? '#fff' : 'var(--text-secondary)', fontSize: '12px', fontWeight: 600, textTransform: 'capitalize', cursor: 'pointer' }}>{thm}</button>
                      ))}
                    </div>
                  </div>

                  <div className="input-group" style={{ marginBottom: '16px' }}>
                    <label style={{ fontSize: '12px', color: 'var(--text-secondary)', fontWeight: 600 }}>Accent Color</label>
                    <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                      {['#8b5cf6', '#10b981', '#0ea5e9', '#ec4899', '#f59e0b'].map((c) => (
                        <div key={c} onClick={() => setEmbedAccent(c)} style={{ width: 26, height: 26, borderRadius: '50%', background: c, cursor: 'pointer', outline: embedAccent === c ? '2px solid #fff' : 'none', outlineOffset: '2px' }} />
                      ))}
                      <input type="color" value={embedAccent} onChange={(e) => setEmbedAccent(e.target.value)} style={{ width: 28, height: 28, padding: 0, border: 'none', background: 'transparent', cursor: 'pointer' }} />
                    </div>
                  </div>

                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12.5px', color: 'var(--text-secondary)', cursor: 'pointer', paddingTop: '8px', borderTop: '1px solid var(--border-light)' }}>
                    <input type="checkbox" checked={embedHideBranding} onChange={(e) => setEmbedHideBranding(e.target.checked)} />
                    <span>Hide Muvlk branding</span>
                  </label>
                </div>

                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                    <div style={{ display: 'flex', gap: '6px', background: 'var(--bg-glass)', padding: '3px', borderRadius: '8px' }}>
                      {['desktop', 'tablet', 'mobile'].map((dev) => (
                        <button key={dev} onClick={() => setPreviewDevice(dev)} style={{ padding: '4px 10px', borderRadius: '6px', border: 'none', fontSize: '11px', fontWeight: 600, textTransform: 'capitalize', cursor: 'pointer', background: previewDevice === dev ? 'rgba(139,92,246,0.3)' : 'transparent', color: previewDevice === dev ? '#fff' : 'var(--text-secondary)' }}>{dev}</button>
                      ))}
                    </div>
                  </div>

                  <div style={{ width: '100%', display: 'flex', justifyContent: 'center', background: 'var(--bg-deep)', border: '1px solid var(--border-light)', borderRadius: '16px', padding: previewDevice === 'mobile' ? '24px 0' : '0', overflow: 'hidden', marginBottom: '20px' }}>
                    <div style={{ width: previewDevice === 'desktop' ? '100%' : previewDevice === 'tablet' ? '768px' : '375px', height: previewDevice === 'mobile' ? '667px' : '520px', maxWidth: '100%', overflow: 'hidden' }}>
                      <iframe src={`/chat/${embedRoomId || 'DEMO99'}?embed=true`} style={{ width: '100%', height: '100%', border: 'none' }} title="Live embed preview" />
                    </div>
                  </div>

                  <div style={{ ...cardStyle, padding: '18px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                      <div style={{ display: 'flex', gap: '6px' }}>
                        {['react', 'html', 'curl'].map((tab) => (
                          <button key={tab} onClick={() => setEmbedSnippetTab(tab)} style={{ padding: '5px 12px', borderRadius: '6px', border: 'none', fontSize: '11.5px', fontWeight: 700, textTransform: 'uppercase', cursor: 'pointer', background: embedSnippetTab === tab ? 'rgba(139,92,246,0.25)' : 'var(--bg-glass)', color: embedSnippetTab === tab ? 'var(--primary-light)' : 'var(--text-secondary)' }}>{tab}</button>
                        ))}
                      </div>
                      <button onClick={() => copyText(embedSnippet, setCopiedSnippet)} style={{ background: 'rgba(139,92,246,0.3)', border: '1px solid rgba(139,92,246,0.5)', color: '#fff', padding: '6px 14px', borderRadius: '8px', fontSize: '12px', fontWeight: 700, cursor: 'pointer' }}>
                        {copiedSnippet ? 'Copied ✓' : 'Copy'}
                      </button>
                    </div>
                    <pre style={{ background: 'var(--bg-deep)', padding: '14px', borderRadius: '10px', fontSize: '12.5px', color: 'var(--text-secondary)', overflowX: 'auto', margin: 0, fontFamily: 'monospace' }}>
                      <code>{embedSnippet}</code>
                    </pre>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB: MESSAGE STORE (encrypted archive) */}
          {activeTab === 'store' && (
            <div>
              <div className="mvc-page-head" style={{ marginBottom: '20px' }}>
                <h2 className="mvc-h1">Message Store</h2>
                <p className="mvc-sub">
                  MUVLK is zero-storage by default — messages live only in the P2P session. Turn this on to also archive every message to <strong>your own</strong> database, sealed to a key only you hold. MUVLK can never read the archive, and stores nothing itself.
                </p>
              </div>

              {/* How it works */}
              <div className="mvc-card" style={{ marginBottom: '20px' }}>
                <h3 className="mvc-card-title">How it works</h3>
                <ol style={{ margin: '10px 0 0', paddingLeft: '20px', color: 'var(--text-secondary)', fontSize: '13.5px', lineHeight: 1.8 }}>
                  <li>Generate an archive keypair below — entirely in your browser.</li>
                  <li>Keep the <strong>secret key</strong> in your backend secrets. Give MUVLK only the <strong>public key</strong>.</li>
                  <li>Each message is sealed to your public key and delivered as opaque ciphertext via the SDK <code className="mvc-code-inline">onMessage</code> callback and/or an https webhook.</li>
                  <li>Later, decrypt at your leisure with <code className="mvc-code-inline">public/muvlk-decrypt.mjs</code> and your secret key.</li>
                </ol>
              </div>
              {/* STORE-APPEND */}
              {/* Keypair generator */}
              <div className="mvc-card" style={{ marginBottom: '20px' }}>
                <h3 className="mvc-card-title">1 · Archive keypair</h3>
                <p className="mvc-card-note">Generated in your browser with X25519. The secret key is never sent to MUVLK.</p>
                {!archiveKeys ? (
                  <button onClick={generateArchive} className="mvc-btn mvc-btn-primary">Generate keypair</button>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                    <div>
                      <div className="mvc-label" style={{ marginBottom: '6px' }}>Public key — safe to share, give this to MUVLK</div>
                      <div style={{ display: 'flex', gap: '8px', alignItems: 'stretch', flexWrap: 'wrap' }}>
                        <code className="mvc-code" style={{ flex: 1, minWidth: '220px', whiteSpace: 'pre-wrap', wordBreak: 'break-all' }}>{archiveKeys.publicKeyB64}</code>
                        <button onClick={() => copyText(archiveKeys.publicKeyB64, setCopiedArchivePub)} className="mvc-btn mvc-btn-ghost">{copiedArchivePub ? 'Copied ✓' : 'Copy'}</button>
                      </div>
                    </div>
                    <div style={{ padding: '14px', borderRadius: '12px', background: 'rgba(251,191,36,0.08)', border: '1px solid rgba(251,191,36,0.3)' }}>
                      <div className="mvc-label" style={{ color: 'var(--warning)', marginBottom: '6px' }}>Secret key — shown once. MUVLK cannot recover this.</div>
                      <p style={{ margin: '0 0 10px', fontSize: '12.5px', color: 'var(--text-secondary)' }}>Download it now and store it in your backend secrets. If you lose it, archived messages become permanently unreadable.</p>
                      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                        <button onClick={downloadSecret} className="mvc-btn mvc-btn-primary">{secretDownloaded ? 'Downloaded ✓ — re-download' : 'Download muvlk-archive.key'}</button>
                        <button onClick={generateArchive} className="mvc-btn mvc-btn-ghost">Regenerate</button>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Optional webhook */}
              <div className="mvc-card" style={{ marginBottom: '20px' }}>
                <h3 className="mvc-card-title">2 · Optional webhook (server DB mode)</h3>
                <p className="mvc-card-note">If set, MUVLK POSTs each sealed envelope to this https endpoint too — opaque ciphertext only, never plaintext. Leave blank to use the SDK callback alone.</p>
                <div className="mvc-field" style={{ marginBottom: 0 }}>
                  <input
                    value={archiveWebhook}
                    onChange={(e) => setArchiveWebhook(e.target.value)}
                    placeholder="https://your-app.com/api/muvlk-archive"
                    className="mvc-input"
                  />
                  {archiveWebhook.trim() && !/^https:\/\//i.test(archiveWebhook.trim()) && (
                    <span style={{ fontSize: '12px', color: 'var(--warning)' }}>Webhook must be an https:// URL.</span>
                  )}
                </div>
              </div>

              {/* Snippet */}
              <div className="mvc-card" style={{ marginBottom: '20px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                  <h3 className="mvc-card-title" style={{ margin: 0 }}>3 · Drop-in snippet</h3>
                  <button onClick={() => copyText(archiveSnippet, setCopiedArchiveSnippet)} className="mvc-btn mvc-btn-ghost">{copiedArchiveSnippet ? 'Copied ✓' : 'Copy'}</button>
                </div>
                <p className="mvc-card-note" style={{ marginTop: '6px' }}>Paste into your page. Replace <code className="mvc-code-inline">saveToYourDatabase</code> with your own storage call.</p>
                <code className="mvc-code">{archiveSnippet}</code>
              </div>

              {/* Decrypt pointer */}
              <div className="mvc-card">
                <h3 className="mvc-card-title">4 · Decrypt later</h3>
                <p className="mvc-card-note">In your backend, decrypt any stored envelope with your secret key:</p>
                <code className="mvc-code">{`// npm i @noble/curves @noble/ciphers @noble/hashes
import { openArchiveEnvelope } from './muvlk-decrypt.mjs';

const json = openArchiveEnvelope(envelope, process.env.MUVLK_ARCHIVE_SECRET);
const message = JSON.parse(json); // { id, text, sender, timestamp, ... }`}</code>
                <p style={{ marginTop: '12px', fontSize: '13px', color: 'var(--text-secondary)' }}>
                  Get the helper at <a href="/muvlk-decrypt.mjs" style={{ color: 'var(--primary-light)' }}>/muvlk-decrypt.mjs</a>. Full walkthrough in the <Link href="/docs" style={{ color: 'var(--primary-light)' }}>docs</Link>.
                </p>
              </div>
            </div>
          )}

          {/* TAB: BILLING */}
          {activeTab === 'billing' && (
            <div>
              <div style={{ marginBottom: '24px' }}>
                <h2 style={{ fontSize: 'clamp(20px, 4vw, 24px)', fontWeight: 800, color: 'var(--text-primary)', margin: '0 0 6px 0' }}>Plans &amp; Billing</h2>
                <p style={{ color: 'var(--text-secondary)', fontSize: '14px', margin: 0 }}>
                  Paid plans are billed in crypto (USDT) via Binance Pay. Your plan raises your API-key quota and unlocks the verified API tier.
                </p>
              </div>

              {/* Payment provider state — honest about whether checkout is live */}
              <div style={{ ...cardStyle, marginBottom: '20px', borderColor: paymentsConfigured ? 'rgba(16,185,129,0.3)' : 'rgba(245,158,11,0.3)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <span style={{ width: 8, height: 8, borderRadius: '50%', background: paymentsConfigured ? 'var(--accent-light)' : 'var(--warning)' }} />
                  <span style={{ fontSize: '13.5px', fontWeight: 700, color: 'var(--text-primary)' }}>
                    {paymentsConfigured ? 'Binance Pay is configured — paid checkout is live.' : 'Payments not configured'}
                  </span>
                </div>
                {!paymentsConfigured && (
                  <p style={{ fontSize: '12.5px', color: 'var(--text-secondary)', margin: '8px 0 0 18px' }}>
                    Set <code style={{ color: 'var(--primary-light)' }}>BINANCE_PAY_API_KEY</code> and <code style={{ color: 'var(--primary-light)' }}>BINANCE_PAY_SECRET_KEY</code> in the server environment. Paid checkout then works automatically — the free Community plan can still be activated now.
                  </p>
                )}
              </div>

              {billingNotice && (
                <div style={{ ...cardStyle, marginBottom: '20px', color: 'var(--accent-light)', fontSize: '13px' }}>{billingNotice}</div>
              )}

              {/* WhatsApp & Local Payment Verification Card (100% Free Gateway) */}
              <div style={{ ...cardStyle, marginBottom: '24px', borderColor: 'rgba(37,211,102,0.35)', background: 'rgba(37,211,102,0.04)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span style={{ fontSize: 20 }}>📱</span>
                    <div>
                      <h3 style={{ fontSize: 16, fontWeight: 800, color: 'var(--text-primary)', margin: 0 }}>
                        WhatsApp &amp; Local Payment Verification
                      </h3>
                      <div style={{ fontSize: 12, color: '#25D366', fontWeight: 700 }}>
                        Zero Gateway Fee · EasyPaisa, JazzCash, Binance Pay, Bank Transfer
                      </div>
                    </div>
                  </div>
                  <span style={{ fontSize: 11, fontWeight: 800, color: '#25D366', background: 'rgba(37,211,102,0.15)', padding: '3px 10px', borderRadius: 999, border: '1px solid rgba(37,211,102,0.3)' }}>
                    DIRECT BOT ACTIVATION
                  </span>
                </div>

                <p style={{ fontSize: 13, color: 'var(--text-secondary)', margin: '0 0 14px 0', lineHeight: 1.5 }}>
                  Send payment via your preferred local method, enter your Transaction ID below, and activate your upgraded plan instantly:
                </p>

                {/* Local Payment Badges */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10, marginBottom: 16 }}>
                  <div style={{ background: 'var(--bg-glass)', border: '1px solid var(--border-light)', borderRadius: 10, padding: 12, fontSize: 12.5, color: 'var(--text-secondary)' }}>
                    <strong style={{ color: 'var(--text-primary)' }}>EasyPaisa / JazzCash:</strong><br />
                    <span style={{ color: '#25D366', fontFamily: 'monospace', fontWeight: 700 }}>0300-1234567</span> (Sheikh Salman)
                  </div>
                  <div style={{ background: 'var(--bg-glass)', border: '1px solid var(--border-light)', borderRadius: 10, padding: 12, fontSize: 12.5, color: 'var(--text-secondary)' }}>
                    <strong style={{ color: 'var(--text-primary)' }}>Binance Pay (USDT):</strong><br />
                    Pay ID: <span style={{ color: '#25D366', fontFamily: 'monospace', fontWeight: 700 }}>48920194</span>
                  </div>
                  <div style={{ background: 'var(--bg-glass)', border: '1px solid var(--border-light)', borderRadius: 10, padding: 12, fontSize: 12.5, color: 'var(--text-secondary)' }}>
                    <strong style={{ color: 'var(--text-primary)' }}>WhatsApp Bot Direct:</strong><br />
                    Send: <code style={{ color: '#25D366' }}>!muvlk pay &lt;TRX_ID&gt; &lt;PLAN&gt;</code>
                  </div>
                </div>

                {/* Form Controls */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 10, alignItems: 'center' }}>
                  <select
                    value={waConsolePlan}
                    onChange={(e) => setWaConsolePlan(e.target.value)}
                    className="input-field"
                    style={{ fontSize: 13, padding: '10px 12px' }}
                  >
                    <option value="developer">Developer Plan ($19 / mo · 5 Keys)</option>
                    <option value="team">Team Plan ($49 / mo · 20 Keys)</option>
                    <option value="enterprise">Enterprise Plan ($99 / mo · 50 Keys)</option>
                  </select>

                  <select
                    value={waConsoleMethod}
                    onChange={(e) => setWaConsoleMethod(e.target.value)}
                    className="input-field"
                    style={{ fontSize: 13, padding: '10px 12px' }}
                  >
                    <option value="easypaisa">EasyPaisa</option>
                    <option value="jazzcash">JazzCash</option>
                    <option value="binance">Binance Pay</option>
                    <option value="bank">Bank Transfer</option>
                  </select>

                  <input
                    type="text"
                    placeholder="Transaction ID (e.g. TRX-123456)"
                    value={waConsoleTrx}
                    onChange={(e) => setWaConsoleTrx(e.target.value)}
                    className="input-field"
                    style={{ fontSize: 13, padding: '10px 12px' }}
                  />

                  <button
                    type="button"
                    onClick={() => activateViaWaConsole(waConsolePlan)}
                    disabled={waConsoleBusy}
                    className="btn-primary"
                    style={{
                      padding: '10px 16px',
                      borderRadius: 10,
                      fontWeight: 800,
                      fontSize: 13,
                      background: '#25D366',
                      color: '#00260e',
                      border: 'none',
                      cursor: waConsoleBusy ? 'not-allowed' : 'pointer',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {waConsoleBusy ? 'Activating…' : 'Verify & Activate →'}
                  </button>
                </div>

                {waConsoleNotice && (
                  <div style={{
                    marginTop: 12,
                    fontSize: 12.5,
                    fontWeight: 600,
                    color: waConsoleNotice.type === 'error' ? 'var(--danger)' : '#25D366',
                  }}>
                    {waConsoleNotice.text}
                  </div>
                )}
              </div>

              {/* Monthly / Yearly toggle */}
              <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '20px' }}>
                <div style={{ display: 'inline-flex', gap: '4px', background: 'var(--bg-glass)', border: '1px solid var(--border-light)', padding: '4px', borderRadius: '999px' }}>
                  {[{ id: 'month', label: 'Monthly' }, { id: 'year', label: 'Yearly · 2 months free' }].map((opt) => (
                    <button key={opt.id} onClick={() => setBillingInterval(opt.id)} style={{ padding: '7px 16px', borderRadius: '999px', border: 'none', cursor: 'pointer', fontSize: '12.5px', fontWeight: 700, background: billingInterval === opt.id ? 'rgba(139,92,246,0.35)' : 'transparent', color: billingInterval === opt.id ? '#fff' : 'var(--text-secondary)' }}>{opt.label}</button>
                  ))}
                </div>
              </div>

              {/* Active checkout (Binance Pay) */}
              {checkout && (
                <div style={{ ...cardStyle, marginBottom: '20px', borderColor: 'rgba(139,92,246,0.35)' }}>
                  <div style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '10px' }}>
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
                      <p style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '10px' }}>This page checks the order status automatically every few seconds.</p>
                    </>
                  )}
                  <button onClick={() => setCheckout(null)} style={{ background: 'transparent', border: 'none', color: 'var(--text-secondary)', fontSize: '12px', fontWeight: 600, cursor: 'pointer', marginTop: '8px', padding: 0 }}>Dismiss</button>
                </div>
              )}

              {/* Plan cards */}
              <div className="mvc-plan-grid">
                {plans.map((plan) => {
                  const current = (subscription?.planId || 'community') === plan.id;
                  const price = plan.pricing?.[billingInterval]?.priceUsdt ?? plan.priceUsdt;
                  return (
                    <div key={plan.id} style={{ ...cardStyle, borderColor: current ? 'rgba(139,92,246,0.5)' : 'var(--border-light)', display: 'flex', flexDirection: 'column' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <h3 style={{ fontSize: '17px', fontWeight: 800, color: 'var(--text-primary)', margin: 0 }}>{plan.name}</h3>
                        {current && <span style={{ fontSize: '10.5px', fontWeight: 800, color: 'var(--accent-light)', background: 'rgba(16,185,129,0.15)', padding: '2px 8px', borderRadius: '999px', textTransform: 'uppercase' }}>Current</span>}
                      </div>
                      <div style={{ fontSize: '26px', fontWeight: 800, color: 'var(--primary-light)', marginTop: '8px' }}>
                        {price === 0 ? 'Free' : `$${price}`}
                        {price > 0 && <span style={{ fontSize: '13px', color: 'var(--text-secondary)', fontWeight: 600 }}> USDT/{billingInterval === 'year' ? 'year' : 'month'}</span>}
                      </div>
                      <p style={{ fontSize: '12.5px', color: 'var(--text-secondary)', margin: '6px 0 14px 0' }}>{plan.tagline}</p>
                      <ul style={{ listStyle: 'none', padding: 0, margin: '0 0 18px 0', display: 'flex', flexDirection: 'column', gap: '8px', flex: 1 }}>
                        {plan.features.map((f) => (
                          <li key={f} style={{ display: 'flex', gap: '8px', fontSize: '12.5px', color: 'var(--text-secondary)' }}>
                            <CheckCircleIcon size={15} color="var(--accent-light)" /> <span>{f}</span>
                          </li>
                        ))}
                      </ul>
                      <button
                        onClick={() => startCheckout(plan.id)}
                        disabled={current || billingBusy || (price > 0 && !paymentsConfigured)}
                        className={current ? '' : 'btn-primary'}
                        style={{ width: '100%', padding: '10px', borderRadius: '10px', fontSize: '13px', fontWeight: 700, cursor: current ? 'default' : 'pointer',
                          background: current ? 'var(--bg-glass-hover)' : undefined,
                          color: current ? 'var(--text-secondary)' : undefined,
                          border: current ? '1px solid var(--border-light)' : undefined,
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
