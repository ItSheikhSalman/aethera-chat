'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import AppNav from '@/components/AppNav';
import {
  CopyIcon,
  VideoIcon,
  LockIcon,
  ShieldCheckIcon,
  KeyIcon,
  CreditCardIcon,
} from '@/components/Icons';

export default function DocsPage() {
  const [activeTab, setActiveTab] = useState('curl');
  const [copiedSection, setCopiedSection] = useState('');
  // Base URL shown in examples: the live origin when in the browser, with the
  // canonical production URL as the pre-hydration fallback.
  const [baseUrl, setBaseUrl] = useState('https://muvlk.vercel.app');

  useEffect(() => {
    if (typeof window !== 'undefined') setBaseUrl(window.location.origin);
  }, []);

  // Interactive Live Tester state
  const [testMode, setTestMode] = useState('create'); // 'create' | 'inspect' | 'status'
  const [testTitle, setTestTitle] = useState('My Medical App Consultation');
  const [testExpires, setTestExpires] = useState(60);
  const [testPassword, setTestPassword] = useState('');
  const [testRoomId, setTestRoomId] = useState('DEMO99');
  const [testLoading, setTestLoading] = useState(false);
  const [testResponse, setTestResponse] = useState(null);

  const copyToClipboard = (text, id) => {
    navigator.clipboard.writeText(text);
    setCopiedSection(id);
    setTimeout(() => setCopiedSection(''), 2000);
  };

  const handleRunLiveTest = async () => {
    setTestLoading(true);
    setTestResponse(null);
    try {
      let res;
      if (testMode === 'inspect') {
        res = await fetch(`/api/v1/rooms?roomId=${encodeURIComponent(testRoomId.trim().toUpperCase() || 'DEMO99')}`);
      } else if (testMode === 'status') {
        res = await fetch('/api/status');
      } else {
        res = await fetch('/api/v1/rooms', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: testTitle,
            expiresInMinutes: Number(testExpires) || 60,
            password: testPassword || undefined,
          }),
        });
      }
      const data = await res.json();
      setTestResponse({
        status: res.status,
        ok: res.ok,
        data,
      });
      // Auto-set testRoomId if a room was created
      if (data && data.roomId) {
        setTestRoomId(data.roomId);
      }
    } catch (err) {
      setTestResponse({ status: 0, ok: false, data: { error: err.message } });
    } finally {
      setTestLoading(false);
    }
  };

  const codeSnippets = {
    sdk: `// Import the official headless client (Node.js, Bun, or Next.js backend)
import { MuvlkClient } from '@/lib/sdk';

const muvlk = new MuvlkClient({
  apiKey: process.env.MUVLK_API_KEY, // muvlk_sk_... (optional for Community tier)
  baseUrl: '${baseUrl}',
});

// Create a 100-layer encrypted room with 1-line call
const room = await muvlk.createRoom({
  title: 'Executive Board Session',
  expiresInMinutes: 120,
  maxParticipants: 16,
});

console.log('Room Code:', room.roomId);
console.log('Host Link:', room.hostUrl);
console.log('Direct Link:', room.roomUrl);
console.log('Embed URL:', room.embedUrl);`,

    curl: `curl -X POST ${baseUrl}/api/v1/rooms \\
  -H "Content-Type: application/json" \\
  -d '{
    "title": "Doctor Patient Consultation #104",
    "expiresInMinutes": 60,
    "password": "optional_secure_password"
  }'`,

    javascript: `// Browser Fetch or Node.js
const response = await fetch('${baseUrl}/api/v1/rooms', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    title: 'Client Strategy Session',
    expiresInMinutes: 90,
    password: 'ClientPassword123'
  })
});

const data = await response.json();
console.log('Room Code:', data.roomId);
console.log('Meeting Link:', data.roomUrl);
console.log('Embed URL:', data.embedUrl);`,

    python: `import requests

url = "${baseUrl}/api/v1/rooms"
payload = {
    "title": "Telehealth Consultation",
    "expiresInMinutes": 45,
    "password": "SecurePassword"
}

response = requests.post(url, json=payload)
data = response.json()

print(f"Room Created: {data['roomId']}")
print(f"Direct URL: {data['roomUrl']}")
print(f"Iframe Embed: {data['embedUrl']}")`,

    react: `import React from 'react';

export default function VideoCallWidget({ roomId }) {
  return (
    <div style={{ width: '100%', height: '650px', borderRadius: '16px', overflow: 'hidden' }}>
      <iframe
        src={\`${baseUrl}/chat/\${roomId}?embed=true\`}
        allow="camera; microphone; display-capture; autoplay"
        style={{ width: '100%', height: '100%', border: 'none' }}
        title="Muvlk Encrypted Video Room"
      />
    </div>
  );
}`,

    webcomponent: `<!-- Load Drop-in SDK -->
<script src="${baseUrl}/sdk.js"></script>

<!-- Drop-in Custom Web Component Element -->
<muvlk-room
  room="DEMO01"
  theme="dark"
  user="Consultant"
  width="100%"
  height="650px"
></muvlk-room>`,
  };

  return (
    <div className="mvc-shell" style={{ minHeight: '100vh', background: 'var(--bg-dark)', color: 'var(--text-primary)', fontFamily: 'var(--font-sans)' }}>
      {/* Shared App Header */}
      <AppNav section="Docs" />

      {/* Docs quick-nav — a long link row that wraps / scrolls gracefully under 900px */}
      <nav
        className="mvc-docs-links"
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '16px',
          flexWrap: 'wrap',
          overflowX: 'auto',
          maxWidth: '1300px',
          margin: '0 auto',
          padding: '12px clamp(16px, 4vw, 24px)',
          borderBottom: '1px solid var(--border-medium)',
        }}
      >
        <span style={{ background: 'rgba(99, 102, 241, 0.15)', border: '1px solid rgba(99, 102, 241, 0.3)', color: 'var(--primary-light)', fontSize: '11px', fontWeight: 700, padding: '2px 8px', borderRadius: '9999px', textTransform: 'uppercase', letterSpacing: '0.6px', whiteSpace: 'nowrap' }}>
          API &amp; Docs v1.0
        </span>
        <a href="#get-started" style={{ color: 'var(--text-secondary)', textDecoration: 'none', fontSize: '14px', fontWeight: 500, whiteSpace: 'nowrap' }}>Get Started</a>
        <a href="#embed" style={{ color: 'var(--text-secondary)', textDecoration: 'none', fontSize: '14px', fontWeight: 500, whiteSpace: 'nowrap' }}>Embed</a>
        <a href="#api" style={{ color: 'var(--text-secondary)', textDecoration: 'none', fontSize: '14px', fontWeight: 500, whiteSpace: 'nowrap' }}>REST API</a>
        <a href="#auth" style={{ color: 'var(--text-secondary)', textDecoration: 'none', fontSize: '14px', fontWeight: 500, whiteSpace: 'nowrap' }}>Auth &amp; Keys</a>
        <a href="#persistence" style={{ color: 'var(--text-secondary)', textDecoration: 'none', fontSize: '14px', fontWeight: 500, whiteSpace: 'nowrap' }}>Persistence</a>
        <a href="#schemas" style={{ color: 'var(--text-secondary)', textDecoration: 'none', fontSize: '14px', fontWeight: 500, whiteSpace: 'nowrap' }}>Responses</a>
        <a href="#errors" style={{ color: 'var(--text-secondary)', textDecoration: 'none', fontSize: '14px', fontWeight: 500, whiteSpace: 'nowrap' }}>Errors</a>
        <a href="#live-tester" style={{ color: 'var(--primary-light)', textDecoration: 'none', fontSize: '14px', fontWeight: 600, whiteSpace: 'nowrap' }}>⚡ Live Tester</a>
        <Link href="/console" style={{ color: 'var(--text-secondary)', textDecoration: 'none', fontSize: '14px', fontWeight: 500, whiteSpace: 'nowrap' }}>Console</Link>
      </nav>

      {/* Main Container */}
      <div style={{ maxWidth: '1200px', margin: '0 auto', padding: 'clamp(28px, 5vw, 48px) clamp(16px, 4vw, 24px) 80px', display: 'grid', gridTemplateColumns: '1fr', gap: 'clamp(32px, 5vw, 48px)' }}>

        {/* Hero Introduction */}
        <section>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', padding: '4px 12px', background: 'rgba(16, 185, 129, 0.1)', border: '1px solid rgba(16, 185, 129, 0.3)', borderRadius: '9999px', color: 'var(--accent-light)', fontSize: '12px', fontWeight: 600, marginBottom: '16px' }}>
            <ShieldCheckIcon size={14} /> Content-Blind WebRTC Signaling Infrastructure
          </div>
          <h1 style={{ fontSize: 'clamp(28px, 6vw, 42px)', fontWeight: 900, letterSpacing: '-1px', margin: '0 0 16px', lineHeight: 1.15 }}>
            Muvlk Developer API &amp; Embed SDK
          </h1>
          <p style={{ fontSize: '17px', color: 'var(--text-secondary)', maxWidth: '800px', lineHeight: 1.6, margin: 0 }}>
            Embed end-to-end encrypted video calls, audio conferences, and P2P file transfers — secured with AES-256-GCM and XChaCha20-Poly1305 plus post-quantum ML-KEM-768 key exchange — directly into your website, telemedicine portal, online tutoring app, or SaaS in minutes.
          </p>
        </section>

        {/* 3 Core Integration Pillars */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '20px' }}>
          <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border-medium)', borderRadius: '16px', padding: '24px' }}>
            <div style={{ width: '40px', height: '40px', borderRadius: '10px', background: 'rgba(99, 102, 241, 0.15)', color: 'var(--primary-light)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '16px' }}>
              <VideoIcon size={20} />
            </div>
            <h3 style={{ fontSize: '18px', fontWeight: 700, margin: '0 0 8px' }}>1-Line Iframe Embed</h3>
            <p style={{ fontSize: '13.5px', color: 'var(--text-secondary)', margin: 0, lineHeight: 1.5 }}>
              Drop an iframe directly into any website (HTML, WordPress, Webflow, Shopify, React). No complex WebRTC setup required.
            </p>
          </div>

          <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border-medium)', borderRadius: '16px', padding: '24px' }}>
            <div style={{ width: '40px', height: '40px', borderRadius: '10px', background: 'rgba(6, 182, 212, 0.15)', color: 'var(--info)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '16px' }}>
              <LockIcon size={20} />
            </div>
            <h3 style={{ fontSize: '18px', fontWeight: 700, margin: '0 0 8px' }}>Automated REST API</h3>
            <p style={{ fontSize: '13.5px', color: 'var(--text-secondary)', margin: 0, lineHeight: 1.5 }}>
              Generate dynamic rooms from your backend (Node.js, Python, Laravel) with custom passwords, expiration timers, and auto-generated QR codes.
            </p>
          </div>

          <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border-medium)', borderRadius: '16px', padding: '24px' }}>
            <div style={{ width: '40px', height: '40px', borderRadius: '10px', background: 'rgba(16, 185, 129, 0.15)', color: 'var(--accent-light)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '16px' }}>
              <ShieldCheckIcon size={20} />
            </div>
            <h3 style={{ fontSize: '18px', fontWeight: 700, margin: '0 0 8px' }}>Zero Server Bandwidth Costs</h3>
            <p style={{ fontSize: '13.5px', color: 'var(--text-secondary)', margin: 0, lineHeight: 1.5 }}>
              All video, audio, and large files stream directly device-to-device. Never pay expensive per-minute bandwidth bills like Twilio or Agora.
            </p>
          </div>
        </div>

        {/* Section 0: Getting Started / Sign-up flow */}
        <section id="get-started" style={{ background: 'var(--bg-card)', border: '1px solid rgba(139, 92, 246, 0.28)', borderRadius: '20px', padding: '32px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '12px' }}>
            <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--primary-light)', textTransform: 'uppercase', letterSpacing: '0.8px' }}>Start here</span>
          </div>
          <h2 style={{ fontSize: 'clamp(22px, 4vw, 28px)', fontWeight: 800, margin: '0 0 12px' }}>Getting Started (Paid — No Free Tier)</h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: '14.5px', margin: '0 0 24px', lineHeight: 1.6 }}>
            MUVLK developer access is <strong style={{ color: 'var(--text-primary)' }}>paid only</strong> — there is no free signup.
            You sign in <em>and</em> pay with <strong style={{ color: 'var(--text-primary)' }}>Whop</strong> (Whop is both your login and your payment).
            Your account activates the moment payment clears, and your API key is tied to that subscription.
          </p>

          <div style={{ display: 'grid', gap: '12px', marginBottom: '24px' }}>
            {[
              { n: '1', t: 'Open the developer portal', d: <>Go to <Link href="/developer" style={{ color: 'var(--primary-light)' }}>/developer</Link>. It explains the paid-only model and lists the plans.</> },
              { n: '2', t: 'Pick a plan & billing cycle', d: <>Choose <strong>Developer</strong> ($19/mo or $190/yr) or <strong>Business</strong> ($99/mo or $990/yr). Toggle <strong>Monthly / Yearly</strong> — yearly gives you 2 months free.</> },
              { n: '3', t: 'Pay with Whop', d: <>Enter the email you use on Whop, then click <strong>Get access</strong>. You are sent to Whop&apos;s hosted checkout. Card & other methods are handled by Whop.</> },
              { n: '4', t: 'Sign in with Whop', d: <>Back on MUVLK, click <strong>Sign in with Whop</strong>. We verify your active membership and drop a signed, http-only session cookie — no password is ever stored.</> },
              { n: '5', t: 'Open the Console', d: <>You land in the <Link href="/console" style={{ color: 'var(--primary-light)' }}>/console</Link>. Your email is verified via Whop and locked to your subscription.</> },
              { n: '6', t: 'Generate an API key', d: <>In <strong>Console → API Keys</strong>, create a key. It is shown <strong>exactly once</strong> (only a SHA-256 hash is stored). Use it in the REST API below.</> },
            ].map((s) => (
              <div key={s.n} style={{ display: 'flex', gap: '14px', background: 'var(--bg-surface)', border: '1px solid var(--border-medium)', borderRadius: '12px', padding: '16px 18px' }}>
                <div style={{ flexShrink: 0, width: '28px', height: '28px', borderRadius: '8px', background: 'rgba(16,185,129,0.12)', color: 'var(--primary)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: '13px' }}>{s.n}</div>
                <div>
                  <div style={{ fontSize: '14.5px', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '3px' }}>{s.t}</div>
                  <div style={{ fontSize: '13px', color: 'var(--text-secondary)', lineHeight: 1.55 }}>{s.d}</div>
                </div>
              </div>
            ))}
          </div>

          <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
            <Link href="/developer" style={{ background: 'linear-gradient(135deg, #7c3aed 0%, #6366f1 100%)', color: '#fff', textDecoration: 'none', padding: '11px 22px', borderRadius: '10px', fontSize: '14px', fontWeight: 700, boxShadow: '0 4px 18px rgba(124,58,237,0.4)' }}>Get access — go to /developer ➔</Link>
            <Link href="/console" style={{ background: 'var(--bg-glass-hover)', border: '1px solid var(--border-medium)', color: 'var(--text-secondary)', textDecoration: 'none', padding: '11px 22px', borderRadius: '10px', fontSize: '14px', fontWeight: 700 }}>Already paid? Open Console</Link>
          </div>

          <p style={{ fontSize: '12.5px', color: 'var(--text-muted)', margin: '18px 0 0', lineHeight: 1.6 }}>
            <strong style={{ color: 'var(--text-secondary)' }}>Note:</strong> the room API below does not hard-reject keyless calls — an unauthenticated request runs at the
            self-hosted <strong>Community</strong> tier. Sending a valid key from a paid plan upgrades that request to your plan tier and quota.
          </p>
        </section>

        {/* Section 1: Embed Mode */}
        <section id="embed" style={{ background: 'var(--bg-card)', border: '1px solid var(--border-medium)', borderRadius: '20px', padding: '32px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '12px' }}>
            <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--primary-light)', textTransform: 'uppercase', letterSpacing: '0.8px' }}>Integration Method 1</span>
          </div>
          <h2 style={{ fontSize: 'clamp(22px, 4vw, 28px)', fontWeight: 800, margin: '0 0 12px' }}>Embed Muvlk Video Room via Iframe</h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: '14.5px', margin: '0 0 20px', lineHeight: 1.6 }}>
            The fastest way to add video calling to your app. Simply append <code style={{ color: 'var(--primary-light)', background: 'rgba(99, 102, 241, 0.15)', padding: '2px 6px', borderRadius: '4px' }}>?embed=true</code> to any room URL to launch in clean, borderless widget mode.
          </p>

          <div style={{ position: 'relative', background: 'var(--bg-surface)', borderRadius: '12px', border: '1px solid var(--border-medium)', padding: '20px', marginBottom: '20px' }}>
            <button
              onClick={() => copyToClipboard(`<iframe src="${baseUrl}/chat/YOUR_ROOM_CODE?embed=true" allow="camera; microphone; display-capture; autoplay" style="width:100%;height:650px;border:none;border-radius:16px;"></iframe>`, 'iframe')}
              style={{ position: 'absolute', top: '16px', right: '16px', background: 'var(--border-medium)', border: 'none', color: 'var(--text-secondary)', padding: '6px 12px', borderRadius: '6px', fontSize: '12px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px' }}
            >
              <CopyIcon size={12} />
              {copiedSection === 'iframe' ? 'Copied!' : 'Copy Snippet'}
            </button>
            <pre style={{ margin: 0, overflowX: 'auto', fontSize: '13.5px', color: 'var(--text-primary)', fontFamily: 'var(--font-mono)' }}>
              <code>{`<iframe
  src="${baseUrl}/chat/YOUR_ROOM_CODE?embed=true"
  allow="camera; microphone; display-capture; autoplay"
  style="width: 100%; height: 650px; border: none; border-radius: 16px;"
></iframe>`}</code>
            </pre>
          </div>

          <div style={{ fontSize: '13px', color: 'var(--text-secondary)', display: 'flex', gap: '16px', flexWrap: 'wrap' }}>
            <span>✓ <strong>allow=&quot;camera; microphone&quot;</strong> is required by browsers for WebRTC.</span>
            <span>✓ Supports optional <strong>&amp;user=GuestName</strong> param to pre-fill participant display name.</span>
          </div>
        </section>

        {/* Section 2: REST API Reference & Code Tabs */}
        <section id="api" style={{ background: 'var(--bg-card)', border: '1px solid var(--border-medium)', borderRadius: '20px', padding: '32px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '12px' }}>
            <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--info)', textTransform: 'uppercase', letterSpacing: '0.8px' }}>Integration Method 2</span>
          </div>
          <h2 style={{ fontSize: 'clamp(22px, 4vw, 28px)', fontWeight: 800, margin: '0 0 12px' }}>REST API: Create Room</h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: '14.5px', margin: '0 0 20px', lineHeight: 1.6 }}>
            Programmatically create encrypted rooms on demand, complete with custom passwords, QR codes, and duration limits.
          </p>

          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', background: 'var(--bg-glass)', border: '1px solid var(--border-medium)', padding: '10px 16px', borderRadius: '10px', marginBottom: '20px', fontFamily: 'var(--font-mono)', fontSize: '14px' }}>
            <span style={{ background: 'var(--accent)', color: '#000', fontWeight: 800, padding: '2px 8px', borderRadius: '6px', fontSize: '12px' }}>POST</span>
            <span style={{ color: 'var(--text-primary)' }}>{baseUrl}/api/v1/rooms</span>
          </div>

          {/* Language Selector Tabs */}
          <div style={{ display: 'flex', gap: '8px', borderBottom: '1px solid var(--border-medium)', paddingBottom: '12px', marginBottom: '16px', flexWrap: 'wrap' }}>
            {[
              { id: 'sdk', label: 'MuvlkClient (Node/TS)' },
              { id: 'curl', label: 'cURL' },
              { id: 'javascript', label: 'Fetch / JS' },
              { id: 'python', label: 'Python' },
              { id: 'react', label: 'React' },
              { id: 'webcomponent', label: '<muvlk-room>' },
            ].map(tab => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                style={{
                  background: activeTab === tab.id ? 'rgba(99, 102, 241, 0.2)' : 'transparent',
                  border: `1px solid ${activeTab === tab.id ? 'rgba(99, 102, 241, 0.4)' : 'transparent'}`,
                  color: activeTab === tab.id ? 'var(--primary-light)' : 'var(--text-secondary)',
                  padding: '6px 14px',
                  borderRadius: '8px',
                  fontSize: '13px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  transition: 'all 150ms ease',
                }}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Code Display */}
          <div style={{ position: 'relative', background: 'var(--bg-surface)', borderRadius: '12px', border: '1px solid var(--border-medium)', padding: '20px' }}>
            <button
              onClick={() => copyToClipboard(codeSnippets[activeTab], activeTab)}
              style={{ position: 'absolute', top: '16px', right: '16px', background: 'var(--border-medium)', border: 'none', color: 'var(--text-secondary)', padding: '6px 12px', borderRadius: '6px', fontSize: '12px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px' }}
            >
              <CopyIcon size={12} />
              {copiedSection === activeTab ? 'Copied!' : 'Copy Code'}
            </button>
            <pre style={{ margin: 0, overflowX: 'auto', fontSize: '13.5px', color: 'var(--text-primary)', fontFamily: 'var(--font-mono)', lineHeight: 1.6 }}>
              <code>{codeSnippets[activeTab]}</code>
            </pre>
          </div>
        </section>

        {/* Section 2b: Authentication & API Keys */}
        <section id="auth" style={{ background: 'var(--bg-card)', border: '1px solid var(--border-medium)', borderRadius: '20px', padding: '32px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '12px' }}>
            <KeyIcon size={16} className="" />
            <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--primary-light)', textTransform: 'uppercase', letterSpacing: '0.8px' }}>Authentication</span>
          </div>
          <h2 style={{ fontSize: 'clamp(22px, 4vw, 28px)', fontWeight: 800, margin: '0 0 12px' }}>API Keys &amp; Authentication</h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: '14.5px', margin: '0 0 20px', lineHeight: 1.6 }}>
            API keys are issued from a <strong style={{ color: 'var(--text-primary)' }}>paid plan</strong> — subscribe with Whop first (see <a href="#get-started" style={{ color: 'var(--primary-light)' }}>Getting Started</a>), then
            generate and revoke keys in the <Link href="/console" style={{ color: 'var(--primary-light)' }}>Developer Console</Link> or via the keys API below.
            A valid key upgrades your request to your plan tier and quota; a request with no key stays on the self-hosted Community tier rather than being rejected.
            Keys look like <code style={{ color: 'var(--primary)', background: 'rgba(16,185,129,0.1)', padding: '2px 6px', borderRadius: '4px' }}>muvlk_sk_…</code> and are shown <strong>exactly once</strong> — only a SHA-256 hash is ever stored, never the raw key.
          </p>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '12px', marginBottom: '20px' }}>
            {[
              { m: 'POST', p: '/api/v1/keys', d: 'Issue a key — body { name, email }. Quota enforced per plan.' },
              { m: 'GET', p: '/api/v1/keys?email=', d: 'List your keys with plan, quota and used count. No secrets returned.' },
              { m: 'DELETE', p: '/api/v1/keys?id=&email=', d: 'Revoke a key by id.' },
            ].map((e) => (
              <div key={e.p} style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-medium)', borderRadius: '10px', padding: '14px 16px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px', fontFamily: 'var(--font-mono)', fontSize: '12.5px' }}>
                  <span style={{ background: e.m === 'POST' ? 'var(--info)' : e.m === 'DELETE' ? 'var(--danger)' : 'var(--accent-light)', color: '#000', fontWeight: 800, padding: '1px 7px', borderRadius: '5px', fontSize: '11px' }}>{e.m}</span>
                  <span style={{ color: 'var(--text-primary)' }}>{e.p}</span>
                </div>
                <div style={{ fontSize: '12px', color: 'var(--text-secondary)', lineHeight: 1.5 }}>{e.d}</div>
              </div>
            ))}
          </div>

          <div style={{ position: 'relative', background: 'var(--bg-surface)', borderRadius: '12px', border: '1px solid var(--border-medium)', padding: '20px' }}>
            <button
              onClick={() => copyToClipboard(`# 1) Issue a key (returns apiKey ONCE)\ncurl -X POST ${baseUrl}/api/v1/keys \\\n  -H "Content-Type: application/json" \\\n  -d '{"name":"My Backend","email":"you@example.com"}'\n\n# 2) Use the key to create a room on your plan tier\ncurl -X POST ${baseUrl}/api/v1/rooms \\\n  -H "Authorization: Bearer muvlk_sk_your_key_here" \\\n  -H "Content-Type: application/json" \\\n  -d '{"title":"Team Sync"}'`, 'auth')}
              style={{ position: 'absolute', top: '16px', right: '16px', background: 'var(--border-medium)', border: 'none', color: 'var(--text-secondary)', padding: '6px 12px', borderRadius: '6px', fontSize: '12px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px' }}
            >
              <CopyIcon size={12} />
              {copiedSection === 'auth' ? 'Copied!' : 'Copy'}
            </button>
            <pre style={{ margin: 0, overflowX: 'auto', fontSize: '13px', color: 'var(--text-primary)', fontFamily: 'var(--font-mono)', lineHeight: 1.6 }}>
              <code>{`# 1) Issue a key (returns apiKey ONCE — store it securely)
curl -X POST ${baseUrl}/api/v1/keys \\
  -H "Content-Type: application/json" \\
  -d '{"name":"My Backend","email":"you@example.com"}'

# 2) Authenticate requests with the key
curl -X POST ${baseUrl}/api/v1/rooms \\
  -H "Authorization: Bearer muvlk_sk_your_key_here" \\
  -H "Content-Type: application/json" \\
  -d '{"title":"Team Sync"}'`}</code>
            </pre>
          </div>
          <p style={{ fontSize: '12.5px', color: 'var(--text-muted)', margin: '14px 0 0', lineHeight: 1.6 }}>
            A valid, active key is upgraded to its plan tier on the response (<code style={{ color: 'var(--primary-light)' }}>tier</code>/<code style={{ color: 'var(--primary-light)' }}>authenticated</code> fields). An invalid or missing key is not rejected — the request simply stays on the Community tier. Send the key as an <code style={{ color: 'var(--primary-light)' }}>Authorization: Bearer</code> header or an <code style={{ color: 'var(--primary-light)' }}>x-api-key</code> header.
          </p>
        </section>

        {/* Section 2c: Plans & Billing */}
        <section id="billing" style={{ background: 'var(--bg-card)', border: '1px solid var(--border-medium)', borderRadius: '20px', padding: '32px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '12px' }}>
            <CreditCardIcon size={16} className="" />
            <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--accent-light)', textTransform: 'uppercase', letterSpacing: '0.8px' }}>Plans &amp; Billing</span>
          </div>
          <h2 style={{ fontSize: 'clamp(22px, 4vw, 28px)', fontWeight: 800, margin: '0 0 12px' }}>Plans, Quotas &amp; Payments</h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: '14.5px', margin: '0 0 20px', lineHeight: 1.6 }}>
            Your plan sets your API-key quota. Signup is <strong style={{ color: 'var(--text-primary)' }}>paid only</strong> — pick a plan from
            <Link href="/developer" style={{ color: 'var(--accent-light)' }}> /developer</Link> or the <Link href="/console" style={{ color: 'var(--accent-light)' }}>Console → Plans &amp; Billing</Link> tab.
            Paid plans are billed through <strong>Whop</strong> (Binance Pay in USDT is kept as a fallback provider). Your subscription
            activates only after the payment provider verifies the charge — orders are never marked paid optimistically.
          </p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '14px', marginBottom: '18px' }}>
            {[
              { name: 'Developer', monthly: '$19 / mo', yearly: '$190 / yr', quota: '5 API keys', tone: 'var(--primary-light)', tint: 'rgba(139, 92, 246, 0.27)', chip: 'rgba(139, 92, 246, 0.1)', badge: 'Minimum paid plan' },
              { name: 'Business', monthly: '$99 / mo', yearly: '$990 / yr', quota: '50 API keys', tone: 'var(--accent-light)', tint: 'rgba(16, 185, 129, 0.27)', chip: 'rgba(16, 185, 129, 0.1)', badge: 'Best for teams' },
            ].map((p) => (
              <div key={p.name} style={{ background: 'var(--bg-surface)', border: `1px solid ${p.tint}`, borderRadius: '12px', padding: '18px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <div style={{ fontSize: '13px', fontWeight: 700, color: p.tone }}>{p.name}</div>
                  <div style={{ fontSize: '10px', fontWeight: 700, color: p.tone, background: p.chip, padding: '2px 7px', borderRadius: '9999px' }}>{p.badge}</div>
                </div>
                <div style={{ fontSize: '22px', fontWeight: 800, color: 'var(--text-primary)', margin: '8px 0 2px' }}>{p.monthly}</div>
                <div style={{ fontSize: '12.5px', color: 'var(--text-muted)', marginBottom: '8px' }}>or {p.yearly} · 2 months free</div>
                <div style={{ fontSize: '12.5px', color: 'var(--text-secondary)' }}>{p.quota}</div>
              </div>
            ))}
          </div>
          <p style={{ fontSize: '12.5px', color: 'var(--text-muted)', margin: '0 0 6px', lineHeight: 1.6 }}>
            <strong style={{ color: 'var(--text-secondary)' }}>Community</strong> is not a purchasable tier — it is the default, unauthenticated self-hosted level
            (1 key, keyless room creation). It never appears as a signup option.
          </p>
          <p style={{ fontSize: '12.5px', color: 'var(--text-muted)', margin: 0, lineHeight: 1.6 }}>
            Billing endpoints: <code style={{ color: 'var(--primary-light)' }}>GET /api/v1/billing/plans</code>, <code style={{ color: 'var(--primary-light)' }}>POST /api/v1/billing/checkout</code> (body <code style={{ color: 'var(--primary-light)' }}>{'{ planId, email, interval }'}</code> where <code style={{ color: 'var(--primary-light)' }}>interval</code> is <code style={{ color: 'var(--primary-light)' }}>&quot;month&quot;</code> or <code style={{ color: 'var(--primary-light)' }}>&quot;year&quot;</code>), <code style={{ color: 'var(--primary-light)' }}>GET /api/v1/billing/order?id=</code>.
            Until a payment provider&apos;s credentials are configured on the server, checkout for paid plans honestly returns <code style={{ color: 'var(--danger)' }}>503</code> rather than faking success.
          </p>
        </section>

        {/* Section 3: Interactive Live API Tester */}
        <section id="live-tester" style={{ background: 'var(--bg-card)', border: '1px solid var(--border-light)', borderRadius: '16px', padding: '32px', boxShadow: '0 16px 48px rgba(0,0,0,0.45)' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px', marginBottom: '8px' }}>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', color: 'var(--warning)', fontSize: '12px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.8px' }}>
              ⚡ Interactive Sandbox
            </div>
            <Link
              href="/console?tab=explorer"
              style={{
                background: 'rgba(99, 102, 241, 0.15)',
                border: '1px solid rgba(99, 102, 241, 0.35)',
                color: 'var(--primary-light)',
                textDecoration: 'none',
                padding: '6px 14px',
                borderRadius: '8px',
                fontSize: '12.5px',
                fontWeight: 700,
              }}
            >
              Open Full API Explorer in Console ➔
            </Link>
          </div>
          <h2 style={{ fontSize: 'clamp(22px, 4vw, 28px)', fontWeight: 800, margin: '0 0 8px' }}>⚡ Try Live API Right Now</h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: '14px', margin: '0 0 20px' }}>
            Execute real HTTP requests against this server instance with live responses, headers, and working rooms.
          </p>

          {/* Test mode selector */}
          <div style={{ display: 'flex', gap: '8px', marginBottom: '20px', flexWrap: 'wrap' }}>
            {[
              { id: 'create', label: 'POST /api/v1/rooms (Create Room)' },
              { id: 'inspect', label: 'GET /api/v1/rooms (Inspect Room)' },
              { id: 'status', label: 'GET /api/status (Node Health)' },
            ].map((m) => (
              <button
                key={m.id}
                onClick={() => { setTestMode(m.id); setTestResponse(null); }}
                style={{
                  padding: '7px 14px',
                  borderRadius: '8px',
                  border: testMode === m.id ? '1px solid var(--primary-light)' : '1px solid var(--border-medium)',
                  background: testMode === m.id ? 'rgba(99, 102, 241, 0.2)' : 'var(--bg-surface)',
                  color: testMode === m.id ? 'var(--primary-light)' : 'var(--text-secondary)',
                  fontSize: '13px',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                {m.label}
              </button>
            ))}
          </div>

          {testMode === 'create' && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px', marginBottom: '20px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Meeting Title</label>
                <input
                  type="text"
                  value={testTitle}
                  onChange={(e) => setTestTitle(e.target.value)}
                  style={{ width: '100%', background: 'var(--bg-surface)', border: '1px solid var(--border-medium)', borderRadius: '8px', padding: '10px 12px', color: 'var(--text-primary)', fontSize: '13.5px' }}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Expires In (Minutes)</label>
                <input
                  type="number"
                  value={testExpires}
                  onChange={(e) => setTestExpires(e.target.value)}
                  style={{ width: '100%', background: 'var(--bg-surface)', border: '1px solid var(--border-medium)', borderRadius: '8px', padding: '10px 12px', color: 'var(--text-primary)', fontSize: '13.5px' }}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Password (Optional)</label>
                <input
                  type="text"
                  placeholder="Leave blank for open room"
                  value={testPassword}
                  onChange={(e) => setTestPassword(e.target.value)}
                  style={{ width: '100%', background: 'var(--bg-surface)', border: '1px solid var(--border-medium)', borderRadius: '8px', padding: '10px 12px', color: 'var(--text-primary)', fontSize: '13.5px' }}
                />
              </div>
            </div>
          )}

          {testMode === 'inspect' && (
            <div style={{ maxWidth: '340px', marginBottom: '20px' }}>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Room Code (6 Alphanumeric)</label>
              <input
                type="text"
                maxLength={6}
                value={testRoomId}
                onChange={(e) => setTestRoomId(e.target.value.toUpperCase())}
                style={{ width: '100%', background: 'var(--bg-surface)', border: '1px solid var(--border-medium)', borderRadius: '8px', padding: '10px 12px', color: 'var(--text-primary)', fontSize: '13.5px', fontFamily: 'var(--font-mono)' }}
              />
            </div>
          )}

          {testMode === 'status' && (
            <p style={{ fontSize: '13px', color: 'var(--text-secondary)', marginBottom: '20px' }}>
              Queries live node memory, process uptime, active room maps, and CPU micro-benchmarks.
            </p>
          )}

          <button
            onClick={handleRunLiveTest}
            disabled={testLoading}
            style={{
              background: 'linear-gradient(135deg, #4f46e5 0%, #6366f1 100%)',
              color: '#fff',
              border: 'none',
              borderRadius: '10px',
              padding: '12px 24px',
              fontSize: '14px',
              fontWeight: 700,
              cursor: testLoading ? 'not-allowed' : 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              boxShadow: '0 4px 20px rgba(99, 102, 241, 0.4)',
              transition: 'all 150ms ease',
            }}
          >
            {testLoading ? 'Executing Request...' : `⚡ Send ${testMode === 'create' ? 'POST' : 'GET'} Request`}
          </button>

          {/* Test Results */}
          {testResponse && (
            <div style={{ marginTop: '24px', background: 'var(--bg-surface)', border: testResponse.ok ? '1px solid rgba(16, 185, 129, 0.3)' : '1px solid rgba(239, 68, 68, 0.3)', borderRadius: '16px', padding: '24px', animation: 'fadeIn 200ms ease' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px', flexWrap: 'wrap', gap: '10px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: testResponse.ok ? 'var(--accent-light)' : 'var(--danger)', fontWeight: 700, fontSize: '14px' }}>
                  <span>{testResponse.ok ? `✓ ${testResponse.status || 200} (Success)` : `✕ ${testResponse.status || 500} (Error)`}</span>
                </div>
                {(testResponse.data?.hostUrl || testResponse.data?.roomUrl) && (
                  <div style={{ display: 'flex', gap: '8px' }}>
                    {testResponse.data.hostUrl && (
                      <a
                        href={testResponse.data.hostUrl}
                        target="_blank"
                        rel="noreferrer"
                        style={{ background: 'var(--primary)', color: '#042f1a', textDecoration: 'none', padding: '6px 14px', borderRadius: '8px', fontSize: '12.5px', fontWeight: 700 }}
                      >
                        Join as Host ➔
                      </a>
                    )}
                    <a
                      href={testResponse.data.roomUrl}
                      target="_blank"
                      rel="noreferrer"
                      style={{ background: 'rgba(99, 102, 241, 0.2)', border: '1px solid rgba(99, 102, 241, 0.4)', color: 'var(--primary-light)', textDecoration: 'none', padding: '6px 14px', borderRadius: '8px', fontSize: '12.5px', fontWeight: 600 }}
                    >
                      Join as Guest ➔
                    </a>
                  </div>
                )}
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: testResponse.data?.qrCode ? '1fr 200px' : '1fr', gap: '20px', alignItems: 'center' }}>
                <pre style={{ margin: 0, overflowX: 'auto', fontSize: '12.5px', color: testResponse.ok ? 'var(--info)' : 'var(--danger)', fontFamily: 'var(--font-mono)', lineHeight: 1.5, background: 'var(--bg-input)', padding: '16px', borderRadius: '10px' }}>
                  <code>{JSON.stringify(testResponse.data, null, 2)}</code>
                </pre>
                {testResponse.data?.qrCode && (
                  <div style={{ textAlign: 'center', background: '#fff', padding: '10px', borderRadius: '12px' }}>
                    <img src={testResponse.data.qrCode} alt="Room QR" style={{ width: '160px', height: '160px', display: 'block' }} />
                    <span style={{ fontSize: '11px', color: '#000', fontWeight: 700 }}>Scan with Phone</span>
                  </div>
                )}
              </div>
            </div>
          )}
        </section>

        {/* Section 4: Webhooks & Client Events */}
        <section style={{ background: 'var(--bg-card)', border: '1px solid var(--border-medium)', borderRadius: '20px', padding: '32px' }}>
          <h2 style={{ fontSize: 'clamp(20px, 3.5vw, 26px)', fontWeight: 800, margin: '0 0 12px' }}>Parent Window PostMessage Events</h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: '14.5px', margin: '0 0 16px', lineHeight: 1.6 }}>
            When embedding Muvlk in an iframe, the iframe sends real-time events to your parent window via HTML5 <code style={{ color: 'var(--primary-light)' }}>postMessage</code>:
          </p>

          <div style={{ background: 'var(--bg-surface)', borderRadius: '12px', border: '1px solid var(--border-medium)', padding: '20px' }}>
            <pre style={{ margin: 0, overflowX: 'auto', fontSize: '13.5px', color: 'var(--text-primary)', fontFamily: 'var(--font-mono)', lineHeight: 1.6 }}>
              <code>{`// In your parent website's JavaScript:
window.addEventListener('message', (event) => {
  if (event.data?.source === 'muvlk') {
    console.log('Muvlk Event Received:', event.data.event);

    switch (event.data.event) {
      case 'ready':
        console.log('Room is loaded & connected:', event.data.roomId);
        break;
      case 'call-started':
        console.log('User started call:', event.data.type); // 'video' | 'audio'
        break;
      case 'call-ended':
        console.log('Call finished.');
        break;
      case 'message':
        // Only fires when encrypted persistence is enabled (see below).
        // event.data.envelope is OPAQUE ciphertext — store it as-is.
        saveToYourDatabase(event.data.envelope);
        break;
    }
  }
});`}</code>
            </pre>
          </div>
          <p style={{ color: 'var(--text-muted)', fontSize: '13px', margin: '14px 0 0', lineHeight: 1.6 }}>
            The <code style={{ color: 'var(--primary-light)' }}>message</code> event only fires when you enable <a href="#persistence" style={{ color: 'var(--primary-light)' }}>encrypted message persistence</a>. If you use the drop-in <code style={{ color: 'var(--primary-light)' }}>sdk.js</code>, these events are delivered to the <code style={{ color: 'var(--primary-light)' }}>onReady</code>, <code style={{ color: 'var(--primary-light)' }}>onCallStart</code>, <code style={{ color: 'var(--primary-light)' }}>onCallEnd</code> and <code style={{ color: 'var(--primary-light)' }}>onMessage</code> callbacks for you.
          </p>
        </section>

        {/* Section: Encrypted Message Persistence */}
        <section id="persistence" style={{ background: 'var(--bg-card)', border: '1px solid rgba(139, 92, 246, 0.25)', borderRadius: '20px', padding: '32px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '12px' }}>
            <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--primary-light)', textTransform: 'uppercase', letterSpacing: '0.8px' }}>Opt-in · Zero-knowledge</span>
          </div>
          <h2 style={{ fontSize: 'clamp(22px, 4vw, 28px)', fontWeight: 800, margin: '0 0 12px' }}>Encrypted Message Persistence</h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: '14.5px', margin: '0 0 16px', lineHeight: 1.7 }}>
            By default MUVLK is <strong style={{ color: 'var(--text-primary)' }}>zero-storage</strong>: messages are relayed end-to-end encrypted and never touch our servers or disk. Nothing is retained after a room closes. That is the right default for most apps.
          </p>
          <p style={{ color: 'var(--text-secondary)', fontSize: '14.5px', margin: '0 0 16px', lineHeight: 1.7 }}>
            If you need an <strong style={{ color: 'var(--text-primary)' }}>archive</strong> — a read-later history in <em>your own</em> database — you can opt in per room. Each message is sealed to a public key <em>you</em> own before it ever leaves the browser. MUVLK relays and forgets an opaque ciphertext blob; <strong style={{ color: 'var(--text-primary)' }}>we can never read it</strong>. Only the holder of the matching private key (you, offline) can decrypt it later. This is layered <em>on top of</em> the live E2EE transport — it is purely an at-rest envelope.
          </p>

          <h3 style={{ fontSize: '18px', fontWeight: 800, margin: '24px 0 10px', color: 'var(--text-primary)' }}>1 · Generate your keypair</h3>
          <p style={{ color: 'var(--text-secondary)', fontSize: '14px', margin: '0 0 14px', lineHeight: 1.7 }}>
            In the <a href="/console" style={{ color: 'var(--primary-light)' }}>Console → Message Store</a> tab, click <strong style={{ color: 'var(--text-primary)' }}>Generate keypair</strong>. This creates an <code style={{ color: 'var(--primary-light)' }}>X25519</code> keypair entirely in your browser:
          </p>
          <ul style={{ color: 'var(--text-secondary)', fontSize: '14px', lineHeight: 1.8, margin: '0 0 14px', paddingLeft: '20px' }}>
            <li>The <strong style={{ color: 'var(--text-primary)' }}>public key</strong> is what the widget seals messages to. Safe to embed in client code.</li>
            <li>The <strong style={{ color: 'var(--text-primary)' }}>private key</strong> is downloaded once as <code style={{ color: 'var(--primary-light)' }}>muvlk-archive.key</code> and <strong style={{ color: 'var(--danger)' }}>never sent to MUVLK</strong>. Store it in your backend secrets. If you lose it, your archive is unrecoverable — by design.</li>
          </ul>
          <h3 style={{ fontSize: '18px', fontWeight: 800, margin: '24px 0 10px', color: 'var(--text-primary)' }}>2 · Enable it on a room</h3>
          <p style={{ color: 'var(--text-secondary)', fontSize: '14px', margin: '0 0 12px', lineHeight: 1.7 }}>
            Pass your public key (and optionally an <code style={{ color: 'var(--primary-light)' }}>https</code> webhook) when you mount the room. Two channels, use either or both:
          </p>
          <p style={{ color: 'var(--text-secondary)', fontSize: '13.5px', margin: '0 0 8px', lineHeight: 1.6 }}><strong style={{ color: 'var(--text-primary)' }}>A) Drop-in SDK</strong> — sealed envelopes arrive in your <code style={{ color: 'var(--primary-light)' }}>onMessage</code> callback:</p>
          <div style={{ background: 'var(--bg-surface)', borderRadius: '12px', border: '1px solid var(--border-medium)', padding: '20px', marginBottom: '16px' }}>
            <pre style={{ margin: 0, overflowX: 'auto', fontSize: '13.5px', color: 'var(--text-primary)', fontFamily: 'var(--font-mono)', lineHeight: 1.6 }}>
              <code>{`Muvlk.createRoom({
  roomId: 'ABC123',
  target: '#chat',
  persist: {
    publicKey: 'YOUR_ARCHIVE_PUBLIC_KEY', // base64
    webhook: 'https://api.example.com/muvlk-archive', // optional
  },
  onMessage: (envelope) => {
    // envelope is opaque sealed ciphertext — store it as-is.
    saveToYourDatabase(envelope);
  },
});`}</code>
            </pre>
          </div>
          <p style={{ color: 'var(--text-secondary)', fontSize: '13.5px', margin: '0 0 8px', lineHeight: 1.6 }}><strong style={{ color: 'var(--text-primary)' }}>B) REST</strong> — bind persistence at room-create time (server DB / webhook mode):</p>
          <div style={{ background: 'var(--bg-surface)', borderRadius: '12px', border: '1px solid var(--border-medium)', padding: '20px' }}>
            <pre style={{ margin: 0, overflowX: 'auto', fontSize: '13.5px', color: 'var(--text-primary)', fontFamily: 'var(--font-mono)', lineHeight: 1.6 }}>
              <code>{`curl -X POST "${baseUrl}/api/v1/rooms" \\
  -H "Authorization: Bearer <API_KEY>" \\
  -H "Content-Type: application/json" \\
  -d '{
    "title": "Support",
    "persistence": {
      "publicKey": "YOUR_ARCHIVE_PUBLIC_KEY",
      "webhookUrl": "https://api.example.com/muvlk-archive"
    }
  }'`}</code>
            </pre>
          </div>
          <h3 style={{ fontSize: '18px', fontWeight: 800, margin: '24px 0 10px', color: 'var(--text-primary)' }}>3 · What you receive</h3>
          <p style={{ color: 'var(--text-secondary)', fontSize: '14px', margin: '0 0 12px', lineHeight: 1.7 }}>
            Every archived message is a self-contained <strong style={{ color: 'var(--text-primary)' }}>sealed envelope</strong>. Store the whole object verbatim — there is nothing to parse or interpret without the private key.
          </p>
          <div style={{ background: 'var(--bg-surface)', borderRadius: '12px', border: '1px solid var(--border-medium)', padding: '20px', marginBottom: '16px' }}>
            <pre style={{ margin: 0, overflowX: 'auto', fontSize: '13.5px', color: 'var(--text-primary)', fontFamily: 'var(--font-mono)', lineHeight: 1.6 }}>
              <code>{`{
  "v": 1,
  "alg": "x25519-xchacha20poly1305",
  "epk":   "<base64>",  // ephemeral public key (new per message)
  "nonce": "<base64>",  // 24-byte XChaCha20 nonce
  "ct":    "<base64>"   // sealed ciphertext + Poly1305 tag
}`}</code>
            </pre>
          </div>
          <p style={{ color: 'var(--text-secondary)', fontSize: '14px', margin: '0 0 12px', lineHeight: 1.7 }}>
            A fresh ephemeral keypair is used for every message, so the archive has <strong style={{ color: 'var(--text-primary)' }}>forward secrecy</strong> — compromising one message never exposes the rest, and your static private key is the only long-lived secret.
          </p>
          <p style={{ color: 'var(--text-secondary)', fontSize: '13.5px', margin: '0 0 8px', lineHeight: 1.6 }}>If you set a <strong style={{ color: 'var(--text-primary)' }}>webhook</strong>, MUVLK POSTs each envelope to your https endpoint as:</p>
          <div style={{ background: 'var(--bg-surface)', borderRadius: '12px', border: '1px solid var(--border-medium)', padding: '20px' }}>
            <pre style={{ margin: 0, overflowX: 'auto', fontSize: '13.5px', color: 'var(--text-primary)', fontFamily: 'var(--font-mono)', lineHeight: 1.6 }}>
              <code>{`POST https://api.example.com/muvlk-archive
Content-Type: application/json

{
  "roomId": "ABC123",
  "envelope": { "v": 1, "alg": "...", "epk": "...", "nonce": "...", "ct": "..." },
  "ts": 1730000000000
}`}</code>
            </pre>
          </div>
          <h3 style={{ fontSize: '18px', fontWeight: 800, margin: '24px 0 10px', color: 'var(--text-primary)' }}>4 · Store it</h3>
          <p style={{ color: 'var(--text-secondary)', fontSize: '14px', margin: '0 0 12px', lineHeight: 1.7 }}>
            One opaque blob per message is all you need. A minimal schema — note there is <strong style={{ color: 'var(--text-primary)' }}>no plaintext column</strong>, because MUVLK never sees the plaintext:
          </p>
          <div style={{ background: 'var(--bg-surface)', borderRadius: '12px', border: '1px solid var(--border-medium)', padding: '20px' }}>
            <pre style={{ margin: 0, overflowX: 'auto', fontSize: '13.5px', color: 'var(--text-primary)', fontFamily: 'var(--font-mono)', lineHeight: 1.6 }}>
              <code>{`CREATE TABLE muvlk_archive (
  id        BIGSERIAL PRIMARY KEY,
  room_id   TEXT        NOT NULL,
  envelope  JSONB       NOT NULL,  -- the sealed { v, alg, epk, nonce, ct }
  ts        BIGINT      NOT NULL,  -- ms epoch when relayed
  created_at TIMESTAMPTZ DEFAULT now()
);
CREATE INDEX ON muvlk_archive (room_id, ts);`}</code>
            </pre>
          </div>
          <h3 style={{ fontSize: '18px', fontWeight: 800, margin: '24px 0 10px', color: 'var(--text-primary)' }}>5 · Decrypt it, later &amp; offline</h3>
          <p style={{ color: 'var(--text-secondary)', fontSize: '14px', margin: '0 0 12px', lineHeight: 1.7 }}>
            When you want to read the archive, run the drop-in helper <a href="/muvlk-decrypt.mjs" style={{ color: 'var(--primary-light)' }}>muvlk-decrypt.mjs</a> in your own backend with your private key. It has no MUVLK dependency — just the audited noble primitives.
          </p>
          <div style={{ background: 'var(--bg-surface)', borderRadius: '12px', border: '1px solid var(--border-medium)', padding: '20px', marginBottom: '16px' }}>
            <pre style={{ margin: 0, overflowX: 'auto', fontSize: '13.5px', color: 'var(--text-primary)', fontFamily: 'var(--font-mono)', lineHeight: 1.6 }}>
              <code>{`// npm i @noble/curves @noble/ciphers @noble/hashes
import { openArchiveEnvelope } from './muvlk-decrypt.mjs';

const SECRET = process.env.MUVLK_ARCHIVE_SECRET; // base64, from your .key file

for (const row of await db.query('SELECT envelope FROM muvlk_archive ORDER BY ts')) {
  const message = JSON.parse(openArchiveEnvelope(row.envelope, SECRET));
  console.log(message.sender, message.text, new Date(message.timestamp));
}`}</code>
            </pre>
          </div>
          <div style={{ background: 'rgba(251, 191, 36, 0.08)', border: '1px solid rgba(251, 191, 36, 0.3)', borderRadius: '12px', padding: '16px 18px' }}>
            <p style={{ color: 'var(--warning)', fontSize: '13.5px', margin: 0, lineHeight: 1.7 }}>
              <strong>Key custody is yours alone.</strong> MUVLK never receives, stores, or can recover your private key. If it is lost the archive is permanently undecryptable, and if it leaks anyone with it can read every archived message. Treat it like a database master credential: keep it in your secrets manager, rotate by generating a new keypair, and never ship it to the browser.
            </p>
          </div>
        </section>

        {/* Section 5: Manage rooms (GET / DELETE) */}
        <section style={{ background: 'var(--bg-card)', border: '1px solid var(--border-medium)', borderRadius: '20px', padding: '32px' }}>
          <h2 style={{ fontSize: 'clamp(20px, 3.5vw, 26px)', fontWeight: 800, margin: '0 0 12px' }}>Inspect &amp; Close Rooms</h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: '14.5px', margin: '0 0 16px', lineHeight: 1.6 }}>
            <code style={{ color: 'var(--primary-light)' }}>GET</code> returns a room&apos;s live status; it never returns the password.
            <code style={{ color: 'var(--primary-light)' }}> DELETE</code> closes a room and <strong>requires the <code style={{ color: 'var(--primary-light)' }}>manageToken</code></strong> returned
            when the room was created — pass it as the <code style={{ color: 'var(--primary-light)' }}>x-manage-token</code> header or a
            <code style={{ color: 'var(--primary-light)' }}>?manageToken=</code> query parameter. Without it the API responds <code style={{ color: 'var(--danger)' }}>403</code>.
          </p>
          <div style={{ background: 'var(--bg-surface)', borderRadius: '12px', border: '1px solid var(--border-medium)', padding: '20px' }}>
            <pre style={{ margin: 0, overflowX: 'auto', fontSize: '13.5px', color: 'var(--text-primary)', fontFamily: 'var(--font-mono)', lineHeight: 1.6 }}>
              <code>{`# Check room status (public, read-only)
curl "${baseUrl}/api/v1/rooms?roomId=ABC123"

# Close a room — manageToken from the POST response is REQUIRED
curl -X DELETE "${baseUrl}/api/v1/rooms?roomId=ABC123" \\
  -H "x-manage-token: <manageToken-from-create-response>"`}</code>
            </pre>
          </div>
        </section>

        {/* Section 6: Connection Modes */}
        <section style={{ background: 'var(--bg-card)', border: '1px solid var(--border-medium)', borderRadius: '20px', padding: '32px' }}>
          <h2 style={{ fontSize: 'clamp(20px, 3.5vw, 26px)', fontWeight: 800, margin: '0 0 12px' }}>Connection Modes</h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: '14.5px', margin: '0 0 16px', lineHeight: 1.6 }}>
            Each participant chooses how their WebRTC traffic is routed when creating or joining a room:
          </p>
          <ul style={{ color: 'var(--text-secondary)', fontSize: '14px', lineHeight: 1.8, margin: 0, paddingLeft: '20px' }}>
            <li><strong style={{ color: 'var(--text-primary)' }}>Direct P2P</strong> — default, lowest latency. Uses your self-hosted STUN and TURN as fallback.</li>
            <li><strong style={{ color: 'var(--text-primary)' }}>Relay-Only</strong> — forces all media through your TURN relay so the other party never sees your IP. <em>Fail-closed:</em> if TURN is unavailable the connection is refused rather than downgraded.</li>
            <li><strong style={{ color: 'var(--text-primary)' }}>LAN-Only</strong> — same-network only; no STUN/TURN relays are used (signaling still brokers the initial handshake).</li>
          </ul>
        </section>

        {/* Section 7: Response Schemas */}
        <section id="schemas" style={{ background: 'var(--bg-card)', border: '1px solid var(--border-medium)', borderRadius: '20px', padding: '32px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '12px' }}>
            <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--info)', textTransform: 'uppercase', letterSpacing: '0.8px' }}>Reference</span>
          </div>
          <h2 style={{ fontSize: 'clamp(22px, 4vw, 28px)', fontWeight: 800, margin: '0 0 12px' }}>API Response Schemas</h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: '14.5px', margin: '0 0 24px', lineHeight: 1.6 }}>
            Exactly what each endpoint returns. All responses are JSON. Timestamps are ISO-8601 strings; prices are in USDT.
          </p>

          <div style={{ display: 'grid', gap: '20px' }}>

            {/* POST /api/v1/rooms */}
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '10px', fontFamily: 'var(--font-mono)', fontSize: '13.5px' }}>
                <span style={{ background: 'var(--accent)', color: '#000', fontWeight: 800, padding: '2px 8px', borderRadius: '6px', fontSize: '12px' }}>POST</span>
                <span style={{ color: 'var(--text-primary)' }}>/api/v1/rooms</span>
                <span style={{ color: 'var(--accent-light)', fontSize: '12px' }}>→ 201 Created</span>
              </div>
              <p style={{ fontSize: '12.5px', color: 'var(--text-secondary)', margin: '0 0 10px', lineHeight: 1.6, fontFamily: 'var(--font-sans)' }}>
                Body (all optional): <code style={{ color: 'var(--primary-light)' }}>title</code>, <code style={{ color: 'var(--primary-light)' }}>password</code>, <code style={{ color: 'var(--primary-light)' }}>expiresInMinutes</code> (default 120), <code style={{ color: 'var(--primary-light)' }}>customCode</code> (6 alphanumeric), <code style={{ color: 'var(--primary-light)' }}>maxParticipants</code> (default 12, clamped 2–50).
              </p>
              <div style={{ background: 'var(--bg-surface)', borderRadius: '12px', border: '1px solid var(--border-medium)', padding: '18px' }}>
                <pre style={{ margin: 0, overflowX: 'auto', fontSize: '12.5px', color: 'var(--info)', fontFamily: 'var(--font-mono)', lineHeight: 1.55 }}><code>{`{
  "success": true,
  "roomId": "ABC234",
  "hostUrl": "${baseUrl}/chat/ABC234?host=true",
  "roomUrl": "${baseUrl}/chat/ABC234",
  "embedUrl": "${baseUrl}/chat/ABC234?embed=true",
  "qrCode": "data:image/png;base64,iVBORw0KGgo…",
  "title": "Doctor Patient Consultation #104",
  "authenticated": false,
  "tier": "Community (unauthenticated · self-hosted)",
  "manageToken": "e3f1…  (SECRET — required to DELETE this room)",
  "hasPassword": true,
  "createdAt": "2026-09-27T10:00:00.000Z",
  "expiresAt": "2026-09-27T11:00:00.000Z",
  "expiresInMinutes": 60,
  "iframeSnippet": "<iframe src=\\"…?embed=true\\" …></iframe>"
}`}</code></pre>
              </div>
              <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '8px 0 0', lineHeight: 1.6 }}>
                With a valid key, <code style={{ color: 'var(--primary-light)' }}>authenticated</code> is <code style={{ color: 'var(--primary-light)' }}>true</code> and <code style={{ color: 'var(--primary-light)' }}>tier</code> becomes e.g. <code style={{ color: 'var(--primary-light)' }}>&quot;Developer (verified)&quot;</code>.
              </p>
            </div>

            {/* GET /api/v1/rooms */}
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '10px', fontFamily: 'var(--font-mono)', fontSize: '13.5px' }}>
                <span style={{ background: 'var(--accent-light)', color: '#000', fontWeight: 800, padding: '2px 8px', borderRadius: '6px', fontSize: '12px' }}>GET</span>
                <span style={{ color: 'var(--text-primary)' }}>/api/v1/rooms?roomId=ABC234</span>
                <span style={{ color: 'var(--accent-light)', fontSize: '12px' }}>→ 200 OK</span>
              </div>
              <div style={{ background: 'var(--bg-surface)', borderRadius: '12px', border: '1px solid var(--border-medium)', padding: '18px' }}>
                <pre style={{ margin: 0, overflowX: 'auto', fontSize: '12.5px', color: 'var(--info)', fontFamily: 'var(--font-mono)', lineHeight: 1.55 }}><code>{`{
  "exists": true,
  "roomId": "ABC234",
  "active": true,
  "isExpired": false,
  "participantCount": 2,
  "peers": [
    { "peerId": "sv_ABC234_x9", "username": "Host", "isHost": true,  "lastSeen": "2026-09-27T10:04:00.000Z" },
    { "peerId": "sv_ABC234_k2", "username": "Guest","isHost": false, "lastSeen": "2026-09-27T10:04:02.000Z" }
  ],
  "metadata": {
    "title": "Doctor Patient Consultation #104",
    "hasPassword": true,
    "createdAt": "2026-09-27T10:00:00.000Z",
    "expiresAt": "2026-09-27T11:00:00.000Z",
    "maxParticipants": 12
  }
}`}</code></pre>
              </div>
              <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '8px 0 0', lineHeight: 1.6 }}>
                The password is never returned — only the <code style={{ color: 'var(--primary-light)' }}>hasPassword</code> boolean. Unknown/expired room → <code style={{ color: 'var(--danger)' }}>404</code> <code style={{ color: 'var(--info)' }}>{'{ "exists": false, "error": "Room not found or expired" }'}</code>.
              </p>
            </div>

            {/* DELETE /api/v1/rooms */}
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '10px', fontFamily: 'var(--font-mono)', fontSize: '13.5px' }}>
                <span style={{ background: 'var(--danger)', color: '#000', fontWeight: 800, padding: '2px 8px', borderRadius: '6px', fontSize: '12px' }}>DELETE</span>
                <span style={{ color: 'var(--text-primary)' }}>/api/v1/rooms?roomId=ABC234</span>
                <span style={{ color: 'var(--accent-light)', fontSize: '12px' }}>→ 200 OK</span>
              </div>
              <p style={{ fontSize: '12.5px', color: 'var(--text-secondary)', margin: '0 0 10px', lineHeight: 1.6, fontFamily: 'var(--font-sans)' }}>
                Requires the <code style={{ color: 'var(--primary-light)' }}>manageToken</code> from the create response, as an <code style={{ color: 'var(--primary-light)' }}>x-manage-token</code> header or <code style={{ color: 'var(--primary-light)' }}>?manageToken=</code> query param. Wrong/missing token → <code style={{ color: 'var(--danger)' }}>403</code>.
              </p>
              <div style={{ background: 'var(--bg-surface)', borderRadius: '12px', border: '1px solid var(--border-medium)', padding: '18px' }}>
                <pre style={{ margin: 0, overflowX: 'auto', fontSize: '12.5px', color: 'var(--info)', fontFamily: 'var(--font-mono)', lineHeight: 1.55 }}><code>{`{ "success": true, "message": "Room ABC234 has been deleted." }`}</code></pre>
              </div>
            </div>

            {/* POST /api/v1/keys */}
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '10px', fontFamily: 'var(--font-mono)', fontSize: '13.5px' }}>
                <span style={{ background: 'var(--info)', color: '#000', fontWeight: 800, padding: '2px 8px', borderRadius: '6px', fontSize: '12px' }}>POST</span>
                <span style={{ color: 'var(--text-primary)' }}>/api/v1/keys</span>
                <span style={{ color: 'var(--accent-light)', fontSize: '12px' }}>→ 201 Created</span>
              </div>
              <p style={{ fontSize: '12.5px', color: 'var(--text-secondary)', margin: '0 0 10px', lineHeight: 1.6, fontFamily: 'var(--font-sans)' }}>
                Body <code style={{ color: 'var(--primary-light)' }}>{'{ name, email }'}</code>. The raw <code style={{ color: 'var(--primary-light)' }}>apiKey</code> is returned <strong>once</strong>. Quota exceeded → <code style={{ color: 'var(--danger)' }}>403</code>.
              </p>
              <div style={{ background: 'var(--bg-surface)', borderRadius: '12px', border: '1px solid var(--border-medium)', padding: '18px' }}>
                <pre style={{ margin: 0, overflowX: 'auto', fontSize: '12.5px', color: 'var(--info)', fontFamily: 'var(--font-mono)', lineHeight: 1.55 }}><code>{`{
  "success": true,
  "apiKey": "muvlk_sk_9f8a7b…",         // shown ONCE — store it now
  "key": {
    "id": "b1e2…-uuid",
    "name": "My Backend",
    "email": "you@example.com",
    "plan": "developer",
    "active": true,
    "createdAt": "2026-09-27T10:00:00.000Z",
    "lastUsedAt": null,
    "masked": "muvlk_sk_9f8a7b4••••••••"
  }
}`}</code></pre>
              </div>
            </div>

            {/* GET /api/v1/keys */}
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '10px', fontFamily: 'var(--font-mono)', fontSize: '13.5px' }}>
                <span style={{ background: 'var(--accent-light)', color: '#000', fontWeight: 800, padding: '2px 8px', borderRadius: '6px', fontSize: '12px' }}>GET</span>
                <span style={{ color: 'var(--text-primary)' }}>/api/v1/keys?email=you@example.com</span>
                <span style={{ color: 'var(--accent-light)', fontSize: '12px' }}>→ 200 OK</span>
              </div>
              <div style={{ background: 'var(--bg-surface)', borderRadius: '12px', border: '1px solid var(--border-medium)', padding: '18px' }}>
                <pre style={{ margin: 0, overflowX: 'auto', fontSize: '12.5px', color: 'var(--info)', fontFamily: 'var(--font-mono)', lineHeight: 1.55 }}><code>{`{
  "keys": [
    { "id": "b1e2…-uuid", "name": "My Backend", "email": "you@example.com",
      "plan": "developer", "active": true, "createdAt": "2026-09-27T10:00:00.000Z",
      "lastUsedAt": "2026-09-27T10:05:00.000Z", "masked": "muvlk_sk_9f8a7b4••••••••" }
  ],
  "plan": "developer",
  "quota": 5,
  "used": 1
}`}</code></pre>
              </div>
              <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '8px 0 0', lineHeight: 1.6 }}>
                Secrets are never returned — only a masked preview. <code style={{ color: 'var(--primary-light)' }}>DELETE /api/v1/keys?id=&amp;email=</code> revokes a key → <code style={{ color: 'var(--info)' }}>{'{ "success": true }'}</code> (404 if the id is unknown).
              </p>
            </div>

            {/* POST /api/v1/billing/checkout */}
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '10px', fontFamily: 'var(--font-mono)', fontSize: '13.5px' }}>
                <span style={{ background: 'var(--info)', color: '#000', fontWeight: 800, padding: '2px 8px', borderRadius: '6px', fontSize: '12px' }}>POST</span>
                <span style={{ color: 'var(--text-primary)' }}>/api/v1/billing/checkout</span>
                <span style={{ color: 'var(--accent-light)', fontSize: '12px' }}>→ 200 OK</span>
              </div>
              <p style={{ fontSize: '12.5px', color: 'var(--text-secondary)', margin: '0 0 10px', lineHeight: 1.6, fontFamily: 'var(--font-sans)' }}>
                Body <code style={{ color: 'var(--primary-light)' }}>{'{ planId, email, interval }'}</code>. Redirect the user to <code style={{ color: 'var(--primary-light)' }}>checkoutUrl</code>. Free/hidden plan → <code style={{ color: 'var(--danger)' }}>400</code>; provider not configured → <code style={{ color: 'var(--danger)' }}>503</code>.
              </p>
              <div style={{ background: 'var(--bg-surface)', borderRadius: '12px', border: '1px solid var(--border-medium)', padding: '18px' }}>
                <pre style={{ margin: 0, overflowX: 'auto', fontSize: '12.5px', color: 'var(--info)', fontFamily: 'var(--font-mono)', lineHeight: 1.55 }}><code>{`{
  "orderId": "MV1a2b3c…",
  "status": "PENDING",
  "planId": "developer",
  "interval": "month",
  "amount": 19,
  "currency": "USDT",
  "provider": "whop",
  "checkoutUrl": "https://whop.com/checkout/…"
}`}</code></pre>
              </div>
            </div>

            {/* GET /api/v1/billing/order */}
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '10px', fontFamily: 'var(--font-mono)', fontSize: '13.5px' }}>
                <span style={{ background: 'var(--accent-light)', color: '#000', fontWeight: 800, padding: '2px 8px', borderRadius: '6px', fontSize: '12px' }}>GET</span>
                <span style={{ color: 'var(--text-primary)' }}>/api/v1/billing/order?id=MV1a2b3c</span>
                <span style={{ color: 'var(--accent-light)', fontSize: '12px' }}>→ 200 OK</span>
              </div>
              <p style={{ fontSize: '12.5px', color: 'var(--text-secondary)', margin: '0 0 10px', lineHeight: 1.6, fontFamily: 'var(--font-sans)' }}>
                Live status. If still <code style={{ color: 'var(--primary-light)' }}>PENDING</code>, MUVLK re-queries the provider. <code style={{ color: 'var(--primary-light)' }}>status</code> is one of <code style={{ color: 'var(--primary-light)' }}>PENDING · PAID · CANCELED · EXPIRED · REFUNDED · ERROR</code>.
              </p>
              <div style={{ background: 'var(--bg-surface)', borderRadius: '12px', border: '1px solid var(--border-medium)', padding: '18px' }}>
                <pre style={{ margin: 0, overflowX: 'auto', fontSize: '12.5px', color: 'var(--info)', fontFamily: 'var(--font-mono)', lineHeight: 1.55 }}><code>{`{
  "orderId": "MV1a2b3c…",
  "planId": "developer",
  "amount": 19,
  "currency": "USDT",
  "status": "PAID",
  "provider": "whop",
  "createdAt": "2026-09-27T10:00:00.000Z",
  "paidAt": "2026-09-27T10:01:30.000Z"
}`}</code></pre>
              </div>
              <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '8px 0 0', lineHeight: 1.6 }}>
                <code style={{ color: 'var(--primary-light)' }}>GET /api/v1/billing/plans</code> returns <code style={{ color: 'var(--info)' }}>{'{ plans[], providers[], paymentsConfigured, subscription }'}</code> — the plan catalogue (hidden plans excluded) plus which providers are configured.
              </p>
            </div>

            {/* GET /api/status */}
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '10px', fontFamily: 'var(--font-mono)', fontSize: '13.5px' }}>
                <span style={{ background: 'var(--accent-light)', color: '#000', fontWeight: 800, padding: '2px 8px', borderRadius: '6px', fontSize: '12px' }}>GET</span>
                <span style={{ color: 'var(--text-primary)' }}>/api/status</span>
                <span style={{ color: 'var(--accent-light)', fontSize: '12px' }}>→ 200 OK</span>
              </div>
              <p style={{ fontSize: '12.5px', color: 'var(--text-secondary)', margin: '0 0 10px', lineHeight: 1.6, fontFamily: 'var(--font-sans)' }}>
                Live node health, in-memory presence telemetry, and operational state of signaling and crypto services.
              </p>
              <div style={{ background: 'var(--bg-surface)', borderRadius: '12px', border: '1px solid var(--border-medium)', padding: '18px' }}>
                <pre style={{ margin: 0, overflowX: 'auto', fontSize: '12.5px', color: 'var(--info)', fontFamily: 'var(--font-mono)', lineHeight: 1.55 }}><code>{`{
  "status": "operational",
  "timestamp": "2026-10-20T22:00:00.000Z",
  "deployment": "single-instance self-hosted",
  "server": {
    "uptimeSeconds": 7200,
    "uptimeFormatted": "2h 0m 0s",
    "heapUsedMB": 42.15,
    "rssMB": 85.3,
    "nodeVersion": "v20.x",
    "platform": "win32"
  },
  "telemetry": {
    "activeRooms": 3,
    "activePeers": 6,
    "apiLatencyMs": 8
  },
  "services": [
    { "id": "rest_api", "name": "Muvlk REST API", "status": "Operational" },
    { "id": "ephemeral_discovery", "name": "Ephemeral Peer Discovery", "status": "Operational" },
    { "id": "blind_signaling", "name": "Content-Blind Encrypted Signaling", "status": "Operational" },
    { "id": "post_quantum_lattice", "name": "Post-Quantum Key Encapsulation (ML-KEM-1024)", "status": "Client capability" }
  ]
}`}</code></pre>
              </div>
            </div>

          </div>
        </section>

        {/* Section 8: Errors & Rate Limits */}
        <section id="errors" style={{ background: 'var(--bg-card)', border: '1px solid var(--border-medium)', borderRadius: '20px', padding: '32px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '12px' }}>
            <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--danger)', textTransform: 'uppercase', letterSpacing: '0.8px' }}>Reference</span>
          </div>
          <h2 style={{ fontSize: 'clamp(22px, 4vw, 28px)', fontWeight: 800, margin: '0 0 12px' }}>Error Codes &amp; Rate Limits</h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: '14.5px', margin: '0 0 20px', lineHeight: 1.6 }}>
            Errors return the matching HTTP status with a JSON body <code style={{ color: 'var(--info)' }}>{'{ "error": "…" }'}</code> (some also include a <code style={{ color: 'var(--primary-light)' }}>hint</code>). Handle these codes:
          </p>

          <div style={{ display: 'grid', gap: '10px', marginBottom: '28px' }}>
            {[
              { c: '400', color: 'var(--warning)', t: 'Bad Request', d: 'Missing/invalid field — e.g. no roomId, invalid email, customCode not 6 alphanumeric chars, or a free/hidden plan at checkout.' },
              { c: '403', color: 'var(--danger)', t: 'Forbidden', d: 'Wrong or missing manageToken on DELETE room, or API-key quota reached when issuing a key.' },
              { c: '404', color: '#f472b6', t: 'Not Found', d: 'Room, order, or key id does not exist (or the room expired).' },
              { c: '429', color: 'var(--warning)', t: 'Too Many Requests', d: 'Rate limit hit. Body: "Rate limit exceeded — slow down and retry shortly." Respect the Retry-After header.' },
              { c: '500', color: 'var(--danger)', t: 'Server Error', d: 'Unexpected failure (e.g. key issuance error). Safe to retry with backoff.' },
              { c: '503', color: 'var(--danger)', t: 'Service Unavailable', d: 'Payments not configured on this server yet — checkout returns this honestly instead of faking success.' },
            ].map((e) => (
              <div key={e.c} style={{ display: 'flex', gap: '14px', alignItems: 'flex-start', background: 'var(--bg-surface)', border: '1px solid var(--border-medium)', borderRadius: '10px', padding: '13px 16px' }}>
                <span style={{ flexShrink: 0, fontFamily: 'var(--font-mono)', fontWeight: 800, fontSize: '14px', color: e.color, minWidth: '38px' }}>{e.c}</span>
                <div>
                  <span style={{ fontSize: '13.5px', fontWeight: 700, color: 'var(--text-primary)' }}>{e.t}</span>
                  <span style={{ fontSize: '13px', color: 'var(--text-secondary)', lineHeight: 1.5 }}> — {e.d}</span>
                </div>
              </div>
            ))}
          </div>

          <h3 style={{ fontSize: '18px', fontWeight: 800, margin: '0 0 10px' }}>Rate Limits</h3>
          <p style={{ color: 'var(--text-secondary)', fontSize: '14px', margin: '0 0 14px', lineHeight: 1.6 }}>
            Limits are applied per client IP in a fixed 60-second window across the whole <code style={{ color: 'var(--primary-light)' }}>/api/</code> surface:
          </p>
          <ul style={{ color: 'var(--text-secondary)', fontSize: '14px', lineHeight: 1.8, margin: '0 0 14px', paddingLeft: '20px' }}>
            <li><strong style={{ color: 'var(--text-primary)' }}>120 requests / min</strong> — general reads (GET room status, list keys, plans, order status).</li>
            <li><strong style={{ color: 'var(--text-primary)' }}>20 requests / min</strong> — sensitive writes (create room, issue key, checkout, webhook).</li>
          </ul>
          <p style={{ color: 'var(--text-secondary)', fontSize: '13px', margin: '0 0 14px', lineHeight: 1.6 }}>
            A <code style={{ color: 'var(--danger)' }}>429</code> response includes <code style={{ color: 'var(--primary-light)' }}>Retry-After</code>, <code style={{ color: 'var(--primary-light)' }}>X-RateLimit-Limit</code>, <code style={{ color: 'var(--primary-light)' }}>X-RateLimit-Remaining</code> and <code style={{ color: 'var(--primary-light)' }}>X-RateLimit-Reset</code> headers. This is a best-effort, per-edge-instance limiter — it blunts single-source bursts, not a distributed guarantee.
          </p>

          <div style={{ background: 'var(--bg-surface)', borderRadius: '12px', border: '1px solid var(--border-medium)', padding: '18px' }}>
            <pre style={{ margin: 0, overflowX: 'auto', fontSize: '12.5px', color: 'var(--info)', fontFamily: 'var(--font-mono)', lineHeight: 1.55 }}><code>{`HTTP/1.1 429 Too Many Requests
Retry-After: 42
X-RateLimit-Limit: 20
X-RateLimit-Remaining: 0

{ "error": "Rate limit exceeded — slow down and retry shortly." }`}</code></pre>
          </div>
        </section>

      </div>

      {/* Docs Footer */}
      <footer style={{ borderTop: '1px solid var(--border-medium)', padding: '32px 24px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '13px' }}>
        <div>&copy; {new Date().getFullYear()} Muvlk. Content-Blind Peer-to-Peer Communication API.</div>
        <div style={{ marginTop: '8px' }}>
          <Link href="/" style={{ color: 'var(--primary-light)', textDecoration: 'none', marginRight: '16px' }}>Home</Link>
          <a href="#quickstart" style={{ color: 'var(--text-secondary)', textDecoration: 'none', marginRight: '16px' }}>Documentation</a>
          <a href="https://github.com/ItSheikhSalman/muvlk-chat" target="_blank" rel="noreferrer" style={{ color: 'var(--text-secondary)', textDecoration: 'none' }}>GitHub Repository</a>
        </div>
      </footer>
    </div>
  );
}
