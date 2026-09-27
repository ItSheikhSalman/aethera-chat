'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  MuvlkLogo,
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
  const [testTitle, setTestTitle] = useState('My Medical App Consultation');
  const [testExpires, setTestExpires] = useState(60);
  const [testPassword, setTestPassword] = useState('');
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
      const res = await fetch('/api/v1/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: testTitle,
          expiresInMinutes: Number(testExpires) || 60,
          password: testPassword || undefined,
        }),
      });
      const data = await res.json();
      setTestResponse(data);
    } catch (err) {
      setTestResponse({ error: err.message });
    } finally {
      setTestLoading(false);
    }
  };

  const codeSnippets = {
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
  };

  return (
    <div style={{ minHeight: '100vh', background: '#07070d', color: '#f1f5f9', fontFamily: 'var(--font-sans)' }}>
      {/* Top Docs Header */}
      <header style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.08)', background: 'rgba(10, 10, 18, 0.85)', backdropFilter: 'blur(20px)', position: 'sticky', top: 0, zIndex: 100 }}>
        <div style={{ maxWidth: '1300px', margin: '0 auto', padding: '0 24px', height: '64px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
            <Link href="/" style={{ display: 'flex', alignItems: 'center', gap: '8px', textDecoration: 'none', color: '#fff' }}>
              <div style={{ width: '32px', height: '32px', borderRadius: '10px', background: 'linear-gradient(135deg, rgba(99, 102, 241, 0.3), rgba(6, 182, 212, 0.3))', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#818cf8', border: '1px solid rgba(99, 102, 241, 0.4)' }}>
                <MuvlkLogo size={18} />
              </div>
              <span style={{ fontSize: '18px', fontWeight: 800, letterSpacing: '-0.4px' }}>Muvlk</span>
            </Link>
            <span style={{ background: 'rgba(99, 102, 241, 0.15)', border: '1px solid rgba(99, 102, 241, 0.3)', color: '#a5b4fc', fontSize: '11px', fontWeight: 700, padding: '2px 8px', borderRadius: '9999px', textTransform: 'uppercase', letterSpacing: '0.6px' }}>
              API &amp; Docs v1.0
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
            <a href="#get-started" style={{ color: '#94a3b8', textDecoration: 'none', fontSize: '14px', fontWeight: 500 }}>Get Started</a>
            <a href="#embed" style={{ color: '#94a3b8', textDecoration: 'none', fontSize: '14px', fontWeight: 500 }}>Embed</a>
            <a href="#api" style={{ color: '#94a3b8', textDecoration: 'none', fontSize: '14px', fontWeight: 500 }}>REST API</a>
            <a href="#auth" style={{ color: '#94a3b8', textDecoration: 'none', fontSize: '14px', fontWeight: 500 }}>Auth &amp; Keys</a>
            <a href="#schemas" style={{ color: '#94a3b8', textDecoration: 'none', fontSize: '14px', fontWeight: 500 }}>Responses</a>
            <a href="#errors" style={{ color: '#94a3b8', textDecoration: 'none', fontSize: '14px', fontWeight: 500 }}>Errors</a>
            <a href="#live-tester" style={{ color: '#a5b4fc', textDecoration: 'none', fontSize: '14px', fontWeight: 600 }}>⚡ Live Tester</a>
            <Link href="/console" style={{ color: '#94a3b8', textDecoration: 'none', fontSize: '14px', fontWeight: 500 }}>Console</Link>
            <Link href="/status" style={{ color: '#94a3b8', textDecoration: 'none', fontSize: '14px', fontWeight: 500 }}>Status</Link>
            <Link
              href="/"
              style={{
                background: 'linear-gradient(135deg, #4f46e5 0%, #6366f1 100%)',
                color: '#fff',
                textDecoration: 'none',
                padding: '8px 16px',
                borderRadius: '8px',
                fontSize: '13px',
                fontWeight: 600,
                boxShadow: '0 2px 12px rgba(99, 102, 241, 0.35)',
              }}
            >
              Launch App ➔
            </Link>
          </div>
        </div>
      </header>

      {/* Main Container */}
      <div style={{ maxWidth: '1200px', margin: '0 auto', padding: '48px 24px 80px', display: 'grid', gridTemplateColumns: '1fr', gap: '48px' }}>

        {/* Hero Introduction */}
        <section>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', padding: '4px 12px', background: 'rgba(16, 185, 129, 0.1)', border: '1px solid rgba(16, 185, 129, 0.3)', borderRadius: '9999px', color: '#34d399', fontSize: '12px', fontWeight: 600, marginBottom: '16px' }}>
            <ShieldCheckIcon size={14} /> Content-Blind WebRTC Signaling Infrastructure
          </div>
          <h1 style={{ fontSize: '42px', fontWeight: 900, letterSpacing: '-1px', margin: '0 0 16px', lineHeight: 1.15 }}>
            Muvlk Developer API &amp; Embed SDK
          </h1>
          <p style={{ fontSize: '17px', color: '#94a3b8', maxWidth: '800px', lineHeight: 1.6, margin: 0 }}>
            Embed end-to-end encrypted video calls, audio conferences, and P2P file transfers — secured with AES-256-GCM and XChaCha20-Poly1305 plus post-quantum ML-KEM-768 key exchange — directly into your website, telemedicine portal, online tutoring app, or SaaS in minutes.
          </p>
        </section>

        {/* 3 Core Integration Pillars */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '20px' }}>
          <div style={{ background: 'rgba(21, 21, 35, 0.6)', border: '1px solid rgba(255, 255, 255, 0.08)', borderRadius: '16px', padding: '24px' }}>
            <div style={{ width: '40px', height: '40px', borderRadius: '10px', background: 'rgba(99, 102, 241, 0.15)', color: '#818cf8', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '16px' }}>
              <VideoIcon size={20} />
            </div>
            <h3 style={{ fontSize: '18px', fontWeight: 700, margin: '0 0 8px' }}>1-Line Iframe Embed</h3>
            <p style={{ fontSize: '13.5px', color: '#94a3b8', margin: 0, lineHeight: 1.5 }}>
              Drop an iframe directly into any website (HTML, WordPress, Webflow, Shopify, React). No complex WebRTC setup required.
            </p>
          </div>

          <div style={{ background: 'rgba(21, 21, 35, 0.6)', border: '1px solid rgba(255, 255, 255, 0.08)', borderRadius: '16px', padding: '24px' }}>
            <div style={{ width: '40px', height: '40px', borderRadius: '10px', background: 'rgba(6, 182, 212, 0.15)', color: '#22d3ee', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '16px' }}>
              <LockIcon size={20} />
            </div>
            <h3 style={{ fontSize: '18px', fontWeight: 700, margin: '0 0 8px' }}>Automated REST API</h3>
            <p style={{ fontSize: '13.5px', color: '#94a3b8', margin: 0, lineHeight: 1.5 }}>
              Generate dynamic rooms from your backend (Node.js, Python, Laravel) with custom passwords, expiration timers, and auto-generated QR codes.
            </p>
          </div>

          <div style={{ background: 'rgba(21, 21, 35, 0.6)', border: '1px solid rgba(255, 255, 255, 0.08)', borderRadius: '16px', padding: '24px' }}>
            <div style={{ width: '40px', height: '40px', borderRadius: '10px', background: 'rgba(16, 185, 129, 0.15)', color: '#34d399', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '16px' }}>
              <ShieldCheckIcon size={20} />
            </div>
            <h3 style={{ fontSize: '18px', fontWeight: 700, margin: '0 0 8px' }}>Zero Server Bandwidth Costs</h3>
            <p style={{ fontSize: '13.5px', color: '#94a3b8', margin: 0, lineHeight: 1.5 }}>
              All video, audio, and large files stream directly device-to-device. Never pay expensive per-minute bandwidth bills like Twilio or Agora.
            </p>
          </div>
        </div>

        {/* Section 0: Getting Started / Sign-up flow */}
        <section id="get-started" style={{ background: 'rgba(14, 14, 24, 0.7)', border: '1px solid rgba(139, 92, 246, 0.28)', borderRadius: '20px', padding: '32px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '12px' }}>
            <span style={{ fontSize: '12px', fontWeight: 700, color: '#a78bfa', textTransform: 'uppercase', letterSpacing: '0.8px' }}>Start here</span>
          </div>
          <h2 style={{ fontSize: '26px', fontWeight: 800, margin: '0 0 12px' }}>Getting Started (Paid — No Free Tier)</h2>
          <p style={{ color: '#94a3b8', fontSize: '14.5px', margin: '0 0 24px', lineHeight: 1.6 }}>
            MUVLK developer access is <strong style={{ color: '#e2e8f0' }}>paid only</strong> — there is no free signup.
            You sign in <em>and</em> pay with <strong style={{ color: '#e2e8f0' }}>Whop</strong> (Whop is both your login and your payment).
            Your account activates the moment payment clears, and your API key is tied to that subscription.
          </p>

          <div style={{ display: 'grid', gap: '12px', marginBottom: '24px' }}>
            {[
              { n: '1', t: 'Open the developer portal', d: <>Go to <Link href="/developer" style={{ color: '#a5b4fc' }}>/developer</Link>. It explains the paid-only model and lists the plans.</> },
              { n: '2', t: 'Pick a plan & billing cycle', d: <>Choose <strong>Developer</strong> ($19/mo or $190/yr) or <strong>Business</strong> ($99/mo or $990/yr). Toggle <strong>Monthly / Yearly</strong> — yearly gives you 2 months free.</> },
              { n: '3', t: 'Pay with Whop', d: <>Enter the email you use on Whop, then click <strong>Get access</strong>. You are sent to Whop&apos;s hosted checkout. Card & other methods are handled by Whop.</> },
              { n: '4', t: 'Sign in with Whop', d: <>Back on MUVLK, click <strong>Sign in with Whop</strong>. We verify your active membership and drop a signed, http-only session cookie — no password is ever stored.</> },
              { n: '5', t: 'Open the Console', d: <>You land in the <Link href="/console" style={{ color: '#a5b4fc' }}>/console</Link>. Your email is verified via Whop and locked to your subscription.</> },
              { n: '6', t: 'Generate an API key', d: <>In <strong>Console → API Keys</strong>, create a key. It is shown <strong>exactly once</strong> (only a SHA-256 hash is stored). Use it in the REST API below.</> },
            ].map((s) => (
              <div key={s.n} style={{ display: 'flex', gap: '14px', background: '#0a0a12', border: '1px solid rgba(255,255,255,0.08)', borderRadius: '12px', padding: '16px 18px' }}>
                <div style={{ flexShrink: 0, width: '28px', height: '28px', borderRadius: '8px', background: 'rgba(139,92,246,0.2)', color: '#c4b5fd', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: '13px' }}>{s.n}</div>
                <div>
                  <div style={{ fontSize: '14.5px', fontWeight: 700, color: '#f1f5f9', marginBottom: '3px' }}>{s.t}</div>
                  <div style={{ fontSize: '13px', color: '#94a3b8', lineHeight: 1.55 }}>{s.d}</div>
                </div>
              </div>
            ))}
          </div>

          <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
            <Link href="/developer" style={{ background: 'linear-gradient(135deg, #7c3aed 0%, #6366f1 100%)', color: '#fff', textDecoration: 'none', padding: '11px 22px', borderRadius: '10px', fontSize: '14px', fontWeight: 700, boxShadow: '0 4px 18px rgba(124,58,237,0.4)' }}>Get access — go to /developer ➔</Link>
            <Link href="/console" style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.14)', color: '#cbd5e1', textDecoration: 'none', padding: '11px 22px', borderRadius: '10px', fontSize: '14px', fontWeight: 700 }}>Already paid? Open Console</Link>
          </div>

          <p style={{ fontSize: '12.5px', color: '#64748b', margin: '18px 0 0', lineHeight: 1.6 }}>
            <strong style={{ color: '#94a3b8' }}>Note:</strong> the room API below does not hard-reject keyless calls — an unauthenticated request runs at the
            self-hosted <strong>Community</strong> tier. Sending a valid key from a paid plan upgrades that request to your plan tier and quota.
          </p>
        </section>

        {/* Section 1: Embed Mode */}
        <section id="embed" style={{ background: 'rgba(14, 14, 24, 0.7)', border: '1px solid rgba(255, 255, 255, 0.08)', borderRadius: '20px', padding: '32px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '12px' }}>
            <span style={{ fontSize: '12px', fontWeight: 700, color: '#818cf8', textTransform: 'uppercase', letterSpacing: '0.8px' }}>Integration Method 1</span>
          </div>
          <h2 style={{ fontSize: '26px', fontWeight: 800, margin: '0 0 12px' }}>Embed Muvlk Video Room via Iframe</h2>
          <p style={{ color: '#94a3b8', fontSize: '14.5px', margin: '0 0 20px', lineHeight: 1.6 }}>
            The fastest way to add video calling to your app. Simply append <code style={{ color: '#a5b4fc', background: 'rgba(99, 102, 241, 0.15)', padding: '2px 6px', borderRadius: '4px' }}>?embed=true</code> to any room URL to launch in clean, borderless widget mode.
          </p>

          <div style={{ position: 'relative', background: '#0a0a12', borderRadius: '12px', border: '1px solid rgba(255, 255, 255, 0.08)', padding: '20px', marginBottom: '20px' }}>
            <button
              onClick={() => copyToClipboard(`<iframe src="${baseUrl}/chat/YOUR_ROOM_CODE?embed=true" allow="camera; microphone; display-capture; autoplay" style="width:100%;height:650px;border:none;border-radius:16px;"></iframe>`, 'iframe')}
              style={{ position: 'absolute', top: '16px', right: '16px', background: 'rgba(255, 255, 255, 0.08)', border: 'none', color: '#cbd5e1', padding: '6px 12px', borderRadius: '6px', fontSize: '12px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px' }}
            >
              <CopyIcon size={12} />
              {copiedSection === 'iframe' ? 'Copied!' : 'Copy Snippet'}
            </button>
            <pre style={{ margin: 0, overflowX: 'auto', fontSize: '13.5px', color: '#e2e8f0', fontFamily: 'var(--font-mono)' }}>
              <code>{`<iframe
  src="${baseUrl}/chat/YOUR_ROOM_CODE?embed=true"
  allow="camera; microphone; display-capture; autoplay"
  style="width: 100%; height: 650px; border: none; border-radius: 16px;"
></iframe>`}</code>
            </pre>
          </div>

          <div style={{ fontSize: '13px', color: '#94a3b8', display: 'flex', gap: '16px', flexWrap: 'wrap' }}>
            <span>✓ <strong>allow=&quot;camera; microphone&quot;</strong> is required by browsers for WebRTC.</span>
            <span>✓ Supports optional <strong>&amp;user=GuestName</strong> param to pre-fill participant display name.</span>
          </div>
        </section>

        {/* Section 2: REST API Reference & Code Tabs */}
        <section id="api" style={{ background: 'rgba(14, 14, 24, 0.7)', border: '1px solid rgba(255, 255, 255, 0.08)', borderRadius: '20px', padding: '32px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '12px' }}>
            <span style={{ fontSize: '12px', fontWeight: 700, color: '#06b6d4', textTransform: 'uppercase', letterSpacing: '0.8px' }}>Integration Method 2</span>
          </div>
          <h2 style={{ fontSize: '26px', fontWeight: 800, margin: '0 0 12px' }}>REST API: Create Room</h2>
          <p style={{ color: '#94a3b8', fontSize: '14.5px', margin: '0 0 20px', lineHeight: 1.6 }}>
            Programmatically create encrypted rooms on demand, complete with custom passwords, QR codes, and duration limits.
          </p>

          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', background: 'rgba(255, 255, 255, 0.03)', border: '1px solid rgba(255, 255, 255, 0.08)', padding: '10px 16px', borderRadius: '10px', marginBottom: '20px', fontFamily: 'var(--font-mono)', fontSize: '14px' }}>
            <span style={{ background: '#10b981', color: '#000', fontWeight: 800, padding: '2px 8px', borderRadius: '6px', fontSize: '12px' }}>POST</span>
            <span style={{ color: '#f1f5f9' }}>{baseUrl}/api/v1/rooms</span>
          </div>

          {/* Language Selector Tabs */}
          <div style={{ display: 'flex', gap: '8px', borderBottom: '1px solid rgba(255, 255, 255, 0.08)', paddingBottom: '12px', marginBottom: '16px' }}>
            {[
              { id: 'curl', label: 'cURL' },
              { id: 'javascript', label: 'JavaScript / Node.js' },
              { id: 'python', label: 'Python' },
              { id: 'react', label: 'React Component' },
            ].map(tab => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                style={{
                  background: activeTab === tab.id ? 'rgba(99, 102, 241, 0.2)' : 'transparent',
                  border: `1px solid ${activeTab === tab.id ? 'rgba(99, 102, 241, 0.4)' : 'transparent'}`,
                  color: activeTab === tab.id ? '#a5b4fc' : '#94a3b8',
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
          <div style={{ position: 'relative', background: '#0a0a12', borderRadius: '12px', border: '1px solid rgba(255, 255, 255, 0.08)', padding: '20px' }}>
            <button
              onClick={() => copyToClipboard(codeSnippets[activeTab], activeTab)}
              style={{ position: 'absolute', top: '16px', right: '16px', background: 'rgba(255, 255, 255, 0.08)', border: 'none', color: '#cbd5e1', padding: '6px 12px', borderRadius: '6px', fontSize: '12px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px' }}
            >
              <CopyIcon size={12} />
              {copiedSection === activeTab ? 'Copied!' : 'Copy Code'}
            </button>
            <pre style={{ margin: 0, overflowX: 'auto', fontSize: '13.5px', color: '#e2e8f0', fontFamily: 'var(--font-mono)', lineHeight: 1.6 }}>
              <code>{codeSnippets[activeTab]}</code>
            </pre>
          </div>
        </section>

        {/* Section 2b: Authentication & API Keys */}
        <section id="auth" style={{ background: 'rgba(14, 14, 24, 0.7)', border: '1px solid rgba(255, 255, 255, 0.08)', borderRadius: '20px', padding: '32px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '12px' }}>
            <KeyIcon size={16} className="" />
            <span style={{ fontSize: '12px', fontWeight: 700, color: '#a5b4fc', textTransform: 'uppercase', letterSpacing: '0.8px' }}>Authentication</span>
          </div>
          <h2 style={{ fontSize: '26px', fontWeight: 800, margin: '0 0 12px' }}>API Keys &amp; Authentication</h2>
          <p style={{ color: '#94a3b8', fontSize: '14.5px', margin: '0 0 20px', lineHeight: 1.6 }}>
            API keys are issued from a <strong style={{ color: '#e2e8f0' }}>paid plan</strong> — subscribe with Whop first (see <a href="#get-started" style={{ color: '#a5b4fc' }}>Getting Started</a>), then
            generate and revoke keys in the <Link href="/console" style={{ color: '#a5b4fc' }}>Developer Console</Link> or via the keys API below.
            A valid key upgrades your request to your plan tier and quota; a request with no key stays on the self-hosted Community tier rather than being rejected.
            Keys look like <code style={{ color: '#a5b4fc', background: 'rgba(99,102,241,0.15)', padding: '2px 6px', borderRadius: '4px' }}>muvlk_sk_…</code> and are shown <strong>exactly once</strong> — only a SHA-256 hash is ever stored, never the raw key.
          </p>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '12px', marginBottom: '20px' }}>
            {[
              { m: 'POST', p: '/api/v1/keys', d: 'Issue a key — body { name, email }. Quota enforced per plan.' },
              { m: 'GET', p: '/api/v1/keys?email=', d: 'List your keys with plan, quota and used count. No secrets returned.' },
              { m: 'DELETE', p: '/api/v1/keys?id=&email=', d: 'Revoke a key by id.' },
            ].map((e) => (
              <div key={e.p} style={{ background: '#0a0a12', border: '1px solid rgba(255,255,255,0.08)', borderRadius: '10px', padding: '14px 16px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px', fontFamily: 'var(--font-mono)', fontSize: '12.5px' }}>
                  <span style={{ background: e.m === 'POST' ? '#38bdf8' : e.m === 'DELETE' ? '#fb7185' : '#34d399', color: '#000', fontWeight: 800, padding: '1px 7px', borderRadius: '5px', fontSize: '11px' }}>{e.m}</span>
                  <span style={{ color: '#e2e8f0' }}>{e.p}</span>
                </div>
                <div style={{ fontSize: '12px', color: '#94a3b8', lineHeight: 1.5 }}>{e.d}</div>
              </div>
            ))}
          </div>

          <div style={{ position: 'relative', background: '#0a0a12', borderRadius: '12px', border: '1px solid rgba(255, 255, 255, 0.08)', padding: '20px' }}>
            <button
              onClick={() => copyToClipboard(`# 1) Issue a key (returns apiKey ONCE)\ncurl -X POST ${baseUrl}/api/v1/keys \\\n  -H "Content-Type: application/json" \\\n  -d '{"name":"My Backend","email":"you@example.com"}'\n\n# 2) Use the key to create a room on your plan tier\ncurl -X POST ${baseUrl}/api/v1/rooms \\\n  -H "Authorization: Bearer muvlk_sk_your_key_here" \\\n  -H "Content-Type: application/json" \\\n  -d '{"title":"Team Sync"}'`, 'auth')}
              style={{ position: 'absolute', top: '16px', right: '16px', background: 'rgba(255, 255, 255, 0.08)', border: 'none', color: '#cbd5e1', padding: '6px 12px', borderRadius: '6px', fontSize: '12px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px' }}
            >
              <CopyIcon size={12} />
              {copiedSection === 'auth' ? 'Copied!' : 'Copy'}
            </button>
            <pre style={{ margin: 0, overflowX: 'auto', fontSize: '13px', color: '#e2e8f0', fontFamily: 'var(--font-mono)', lineHeight: 1.6 }}>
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
          <p style={{ fontSize: '12.5px', color: '#64748b', margin: '14px 0 0', lineHeight: 1.6 }}>
            A valid, active key is upgraded to its plan tier on the response (<code style={{ color: '#a5b4fc' }}>tier</code>/<code style={{ color: '#a5b4fc' }}>authenticated</code> fields). An invalid or missing key is not rejected — the request simply stays on the Community tier. Send the key as an <code style={{ color: '#a5b4fc' }}>Authorization: Bearer</code> header or an <code style={{ color: '#a5b4fc' }}>x-api-key</code> header.
          </p>
        </section>

        {/* Section 2c: Plans & Billing */}
        <section id="billing" style={{ background: 'rgba(14, 14, 24, 0.7)', border: '1px solid rgba(255, 255, 255, 0.08)', borderRadius: '20px', padding: '32px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '12px' }}>
            <CreditCardIcon size={16} className="" />
            <span style={{ fontSize: '12px', fontWeight: 700, color: '#34d399', textTransform: 'uppercase', letterSpacing: '0.8px' }}>Plans &amp; Billing</span>
          </div>
          <h2 style={{ fontSize: '26px', fontWeight: 800, margin: '0 0 12px' }}>Plans, Quotas &amp; Payments</h2>
          <p style={{ color: '#94a3b8', fontSize: '14.5px', margin: '0 0 20px', lineHeight: 1.6 }}>
            Your plan sets your API-key quota. Signup is <strong style={{ color: '#e2e8f0' }}>paid only</strong> — pick a plan from
            <Link href="/developer" style={{ color: '#34d399' }}> /developer</Link> or the <Link href="/console" style={{ color: '#34d399' }}>Console → Plans &amp; Billing</Link> tab.
            Paid plans are billed through <strong>Whop</strong> (Binance Pay in USDT is kept as a fallback provider). Your subscription
            activates only after the payment provider verifies the charge — orders are never marked paid optimistically.
          </p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '14px', marginBottom: '18px' }}>
            {[
              { name: 'Developer', monthly: '$19 / mo', yearly: '$190 / yr', quota: '5 API keys', tone: '#a5b4fc', badge: 'Minimum paid plan' },
              { name: 'Business', monthly: '$99 / mo', yearly: '$990 / yr', quota: '50 API keys', tone: '#34d399', badge: 'Best for teams' },
            ].map((p) => (
              <div key={p.name} style={{ background: '#0a0a12', border: `1px solid ${p.tone}44`, borderRadius: '12px', padding: '18px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <div style={{ fontSize: '13px', fontWeight: 700, color: p.tone }}>{p.name}</div>
                  <div style={{ fontSize: '10px', fontWeight: 700, color: p.tone, background: `${p.tone}1a`, padding: '2px 7px', borderRadius: '9999px' }}>{p.badge}</div>
                </div>
                <div style={{ fontSize: '22px', fontWeight: 800, color: '#f1f5f9', margin: '8px 0 2px' }}>{p.monthly}</div>
                <div style={{ fontSize: '12.5px', color: '#64748b', marginBottom: '8px' }}>or {p.yearly} · 2 months free</div>
                <div style={{ fontSize: '12.5px', color: '#94a3b8' }}>{p.quota}</div>
              </div>
            ))}
          </div>
          <p style={{ fontSize: '12.5px', color: '#64748b', margin: '0 0 6px', lineHeight: 1.6 }}>
            <strong style={{ color: '#94a3b8' }}>Community</strong> is not a purchasable tier — it is the default, unauthenticated self-hosted level
            (1 key, keyless room creation). It never appears as a signup option.
          </p>
          <p style={{ fontSize: '12.5px', color: '#64748b', margin: 0, lineHeight: 1.6 }}>
            Billing endpoints: <code style={{ color: '#a5b4fc' }}>GET /api/v1/billing/plans</code>, <code style={{ color: '#a5b4fc' }}>POST /api/v1/billing/checkout</code> (body <code style={{ color: '#a5b4fc' }}>{'{ planId, email, interval }'}</code> where <code style={{ color: '#a5b4fc' }}>interval</code> is <code style={{ color: '#a5b4fc' }}>&quot;month&quot;</code> or <code style={{ color: '#a5b4fc' }}>&quot;year&quot;</code>), <code style={{ color: '#a5b4fc' }}>GET /api/v1/billing/order?id=</code>.
            Until a payment provider&apos;s credentials are configured on the server, checkout for paid plans honestly returns <code style={{ color: '#fca5a5' }}>503</code> rather than faking success.
          </p>
        </section>

        {/* Section 3: Interactive Live API Tester */}
        <section id="live-tester" style={{ background: 'linear-gradient(180deg, rgba(21, 21, 35, 0.9) 0%, rgba(13, 13, 22, 0.95) 100%)', border: '1px solid rgba(99, 102, 241, 0.35)', borderRadius: '24px', padding: '32px', boxShadow: '0 20px 60px rgba(0,0,0,0.5), 0 0 40px rgba(99,102,241,0.1)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '8px' }}>
            <span style={{ fontSize: '12px', fontWeight: 700, color: '#f59e0b', textTransform: 'uppercase', letterSpacing: '0.8px' }}>Interactive Sandbox</span>
          </div>
          <h2 style={{ fontSize: '26px', fontWeight: 800, margin: '0 0 8px' }}>⚡ Try Live API Right Now</h2>
          <p style={{ color: '#94a3b8', fontSize: '14px', margin: '0 0 24px' }}>
            Click the button below to test the real live API endpoint on your server and generate an actual working P2P room with QR code!
          </p>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px', marginBottom: '20px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: '#cbd5e1', marginBottom: '6px' }}>Meeting Title</label>
              <input
                type="text"
                value={testTitle}
                onChange={(e) => setTestTitle(e.target.value)}
                style={{ width: '100%', background: '#0a0a12', border: '1px solid rgba(255, 255, 255, 0.1)', borderRadius: '8px', padding: '10px 12px', color: '#fff', fontSize: '13.5px' }}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: '#cbd5e1', marginBottom: '6px' }}>Expires In (Minutes)</label>
              <input
                type="number"
                value={testExpires}
                onChange={(e) => setTestExpires(e.target.value)}
                style={{ width: '100%', background: '#0a0a12', border: '1px solid rgba(255, 255, 255, 0.1)', borderRadius: '8px', padding: '10px 12px', color: '#fff', fontSize: '13.5px' }}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: '#cbd5e1', marginBottom: '6px' }}>Password (Optional)</label>
              <input
                type="text"
                placeholder="Leave blank for open room"
                value={testPassword}
                onChange={(e) => setTestPassword(e.target.value)}
                style={{ width: '100%', background: '#0a0a12', border: '1px solid rgba(255, 255, 255, 0.1)', borderRadius: '8px', padding: '10px 12px', color: '#fff', fontSize: '13.5px' }}
              />
            </div>
          </div>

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
            {testLoading ? 'Calling /api/v1/rooms...' : '⚡ Execute Live API Request'}
          </button>

          {/* Test Results */}
          {testResponse && (
            <div style={{ marginTop: '24px', background: '#080810', border: '1px solid rgba(16, 185, 129, 0.3)', borderRadius: '16px', padding: '24px', animation: 'fadeIn 200ms ease' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#34d399', fontWeight: 700, fontSize: '14px' }}>
                  <span>✓ 201 Created (Success)</span>
                </div>
                {(testResponse.hostUrl || testResponse.roomUrl) && (
                  <a
                    href={testResponse.hostUrl || `${testResponse.roomUrl}?host=true`}
                    target="_blank"
                    rel="noreferrer"
                    style={{ background: 'rgba(99, 102, 241, 0.2)', border: '1px solid rgba(99, 102, 241, 0.4)', color: '#a5b4fc', textDecoration: 'none', padding: '6px 14px', borderRadius: '8px', fontSize: '12.5px', fontWeight: 600 }}
                  >
                    Open Created Room ➔
                  </a>
                )}
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: testResponse.qrCode ? '1fr 200px' : '1fr', gap: '20px', alignItems: 'center' }}>
                <pre style={{ margin: 0, overflowX: 'auto', fontSize: '12.5px', color: '#a5f3fc', fontFamily: 'var(--font-mono)', lineHeight: 1.5, background: 'rgba(0,0,0,0.4)', padding: '16px', borderRadius: '10px' }}>
                  <code>{JSON.stringify(testResponse, null, 2)}</code>
                </pre>
                {testResponse.qrCode && (
                  <div style={{ textAlign: 'center', background: '#fff', padding: '10px', borderRadius: '12px' }}>
                    <img src={testResponse.qrCode} alt="Room QR" style={{ width: '160px', height: '160px', display: 'block' }} />
                    <span style={{ fontSize: '11px', color: '#000', fontWeight: 700 }}>Scan with Phone</span>
                  </div>
                )}
              </div>
            </div>
          )}
        </section>

        {/* Section 4: Webhooks & Client Events */}
        <section style={{ background: 'rgba(14, 14, 24, 0.7)', border: '1px solid rgba(255, 255, 255, 0.08)', borderRadius: '20px', padding: '32px' }}>
          <h2 style={{ fontSize: '24px', fontWeight: 800, margin: '0 0 12px' }}>Parent Window PostMessage Events</h2>
          <p style={{ color: '#94a3b8', fontSize: '14.5px', margin: '0 0 16px', lineHeight: 1.6 }}>
            When embedding Muvlk in an iframe, the iframe sends real-time events to your parent window via HTML5 <code style={{ color: '#a5b4fc' }}>postMessage</code>:
          </p>

          <div style={{ background: '#0a0a12', borderRadius: '12px', border: '1px solid rgba(255, 255, 255, 0.08)', padding: '20px' }}>
            <pre style={{ margin: 0, overflowX: 'auto', fontSize: '13.5px', color: '#e2e8f0', fontFamily: 'var(--font-mono)', lineHeight: 1.6 }}>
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
    }
  }
});`}</code>
            </pre>
          </div>
        </section>

        {/* Section 5: Manage rooms (GET / DELETE) */}
        <section style={{ background: 'rgba(14, 14, 24, 0.7)', border: '1px solid rgba(255, 255, 255, 0.08)', borderRadius: '20px', padding: '32px' }}>
          <h2 style={{ fontSize: '24px', fontWeight: 800, margin: '0 0 12px' }}>Inspect &amp; Close Rooms</h2>
          <p style={{ color: '#94a3b8', fontSize: '14.5px', margin: '0 0 16px', lineHeight: 1.6 }}>
            <code style={{ color: '#a5b4fc' }}>GET</code> returns a room&apos;s live status; it never returns the password.
            <code style={{ color: '#a5b4fc' }}> DELETE</code> closes a room and <strong>requires the <code style={{ color: '#a5b4fc' }}>manageToken</code></strong> returned
            when the room was created — pass it as the <code style={{ color: '#a5b4fc' }}>x-manage-token</code> header or a
            <code style={{ color: '#a5b4fc' }}>?manageToken=</code> query parameter. Without it the API responds <code style={{ color: '#fca5a5' }}>403</code>.
          </p>
          <div style={{ background: '#0a0a12', borderRadius: '12px', border: '1px solid rgba(255, 255, 255, 0.08)', padding: '20px' }}>
            <pre style={{ margin: 0, overflowX: 'auto', fontSize: '13.5px', color: '#e2e8f0', fontFamily: 'var(--font-mono)', lineHeight: 1.6 }}>
              <code>{`# Check room status (public, read-only)
curl "${baseUrl}/api/v1/rooms?roomId=ABC123"

# Close a room — manageToken from the POST response is REQUIRED
curl -X DELETE "${baseUrl}/api/v1/rooms?roomId=ABC123" \\
  -H "x-manage-token: <manageToken-from-create-response>"`}</code>
            </pre>
          </div>
        </section>

        {/* Section 6: Connection Modes */}
        <section style={{ background: 'rgba(14, 14, 24, 0.7)', border: '1px solid rgba(255, 255, 255, 0.08)', borderRadius: '20px', padding: '32px' }}>
          <h2 style={{ fontSize: '24px', fontWeight: 800, margin: '0 0 12px' }}>Connection Modes</h2>
          <p style={{ color: '#94a3b8', fontSize: '14.5px', margin: '0 0 16px', lineHeight: 1.6 }}>
            Each participant chooses how their WebRTC traffic is routed when creating or joining a room:
          </p>
          <ul style={{ color: '#cbd5e1', fontSize: '14px', lineHeight: 1.8, margin: 0, paddingLeft: '20px' }}>
            <li><strong style={{ color: '#f1f5f9' }}>Direct P2P</strong> — default, lowest latency. Uses your self-hosted STUN and TURN as fallback.</li>
            <li><strong style={{ color: '#f1f5f9' }}>Relay-Only</strong> — forces all media through your TURN relay so the other party never sees your IP. <em>Fail-closed:</em> if TURN is unavailable the connection is refused rather than downgraded.</li>
            <li><strong style={{ color: '#f1f5f9' }}>LAN-Only</strong> — same-network only; no STUN/TURN relays are used (signaling still brokers the initial handshake).</li>
          </ul>
        </section>

        {/* Section 7: Response Schemas */}
        <section id="schemas" style={{ background: 'rgba(14, 14, 24, 0.7)', border: '1px solid rgba(255, 255, 255, 0.08)', borderRadius: '20px', padding: '32px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '12px' }}>
            <span style={{ fontSize: '12px', fontWeight: 700, color: '#22d3ee', textTransform: 'uppercase', letterSpacing: '0.8px' }}>Reference</span>
          </div>
          <h2 style={{ fontSize: '26px', fontWeight: 800, margin: '0 0 12px' }}>API Response Schemas</h2>
          <p style={{ color: '#94a3b8', fontSize: '14.5px', margin: '0 0 24px', lineHeight: 1.6 }}>
            Exactly what each endpoint returns. All responses are JSON. Timestamps are ISO-8601 strings; prices are in USDT.
          </p>

          <div style={{ display: 'grid', gap: '20px' }}>

            {/* POST /api/v1/rooms */}
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '10px', fontFamily: 'var(--font-mono)', fontSize: '13.5px' }}>
                <span style={{ background: '#10b981', color: '#000', fontWeight: 800, padding: '2px 8px', borderRadius: '6px', fontSize: '12px' }}>POST</span>
                <span style={{ color: '#f1f5f9' }}>/api/v1/rooms</span>
                <span style={{ color: '#34d399', fontSize: '12px' }}>→ 201 Created</span>
              </div>
              <p style={{ fontSize: '12.5px', color: '#94a3b8', margin: '0 0 10px', lineHeight: 1.6, fontFamily: 'var(--font-sans)' }}>
                Body (all optional): <code style={{ color: '#a5b4fc' }}>title</code>, <code style={{ color: '#a5b4fc' }}>password</code>, <code style={{ color: '#a5b4fc' }}>expiresInMinutes</code> (default 120), <code style={{ color: '#a5b4fc' }}>customCode</code> (6 alphanumeric), <code style={{ color: '#a5b4fc' }}>maxParticipants</code> (default 12, clamped 2–50).
              </p>
              <div style={{ background: '#0a0a12', borderRadius: '12px', border: '1px solid rgba(255,255,255,0.08)', padding: '18px' }}>
                <pre style={{ margin: 0, overflowX: 'auto', fontSize: '12.5px', color: '#a5f3fc', fontFamily: 'var(--font-mono)', lineHeight: 1.55 }}><code>{`{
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
              <p style={{ fontSize: '12px', color: '#64748b', margin: '8px 0 0', lineHeight: 1.6 }}>
                With a valid key, <code style={{ color: '#a5b4fc' }}>authenticated</code> is <code style={{ color: '#a5b4fc' }}>true</code> and <code style={{ color: '#a5b4fc' }}>tier</code> becomes e.g. <code style={{ color: '#a5b4fc' }}>&quot;Developer (verified)&quot;</code>.
              </p>
            </div>

            {/* GET /api/v1/rooms */}
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '10px', fontFamily: 'var(--font-mono)', fontSize: '13.5px' }}>
                <span style={{ background: '#34d399', color: '#000', fontWeight: 800, padding: '2px 8px', borderRadius: '6px', fontSize: '12px' }}>GET</span>
                <span style={{ color: '#f1f5f9' }}>/api/v1/rooms?roomId=ABC234</span>
                <span style={{ color: '#34d399', fontSize: '12px' }}>→ 200 OK</span>
              </div>
              <div style={{ background: '#0a0a12', borderRadius: '12px', border: '1px solid rgba(255,255,255,0.08)', padding: '18px' }}>
                <pre style={{ margin: 0, overflowX: 'auto', fontSize: '12.5px', color: '#a5f3fc', fontFamily: 'var(--font-mono)', lineHeight: 1.55 }}><code>{`{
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
              <p style={{ fontSize: '12px', color: '#64748b', margin: '8px 0 0', lineHeight: 1.6 }}>
                The password is never returned — only the <code style={{ color: '#a5b4fc' }}>hasPassword</code> boolean. Unknown/expired room → <code style={{ color: '#fca5a5' }}>404</code> <code style={{ color: '#a5f3fc' }}>{'{ "exists": false, "error": "Room not found or expired" }'}</code>.
              </p>
            </div>

            {/* DELETE /api/v1/rooms */}
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '10px', fontFamily: 'var(--font-mono)', fontSize: '13.5px' }}>
                <span style={{ background: '#fb7185', color: '#000', fontWeight: 800, padding: '2px 8px', borderRadius: '6px', fontSize: '12px' }}>DELETE</span>
                <span style={{ color: '#f1f5f9' }}>/api/v1/rooms?roomId=ABC234</span>
                <span style={{ color: '#34d399', fontSize: '12px' }}>→ 200 OK</span>
              </div>
              <p style={{ fontSize: '12.5px', color: '#94a3b8', margin: '0 0 10px', lineHeight: 1.6, fontFamily: 'var(--font-sans)' }}>
                Requires the <code style={{ color: '#a5b4fc' }}>manageToken</code> from the create response, as an <code style={{ color: '#a5b4fc' }}>x-manage-token</code> header or <code style={{ color: '#a5b4fc' }}>?manageToken=</code> query param. Wrong/missing token → <code style={{ color: '#fca5a5' }}>403</code>.
              </p>
              <div style={{ background: '#0a0a12', borderRadius: '12px', border: '1px solid rgba(255,255,255,0.08)', padding: '18px' }}>
                <pre style={{ margin: 0, overflowX: 'auto', fontSize: '12.5px', color: '#a5f3fc', fontFamily: 'var(--font-mono)', lineHeight: 1.55 }}><code>{`{ "success": true, "message": "Room ABC234 has been deleted." }`}</code></pre>
              </div>
            </div>

            {/* POST /api/v1/keys */}
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '10px', fontFamily: 'var(--font-mono)', fontSize: '13.5px' }}>
                <span style={{ background: '#38bdf8', color: '#000', fontWeight: 800, padding: '2px 8px', borderRadius: '6px', fontSize: '12px' }}>POST</span>
                <span style={{ color: '#f1f5f9' }}>/api/v1/keys</span>
                <span style={{ color: '#34d399', fontSize: '12px' }}>→ 201 Created</span>
              </div>
              <p style={{ fontSize: '12.5px', color: '#94a3b8', margin: '0 0 10px', lineHeight: 1.6, fontFamily: 'var(--font-sans)' }}>
                Body <code style={{ color: '#a5b4fc' }}>{'{ name, email }'}</code>. The raw <code style={{ color: '#a5b4fc' }}>apiKey</code> is returned <strong>once</strong>. Quota exceeded → <code style={{ color: '#fca5a5' }}>403</code>.
              </p>
              <div style={{ background: '#0a0a12', borderRadius: '12px', border: '1px solid rgba(255,255,255,0.08)', padding: '18px' }}>
                <pre style={{ margin: 0, overflowX: 'auto', fontSize: '12.5px', color: '#a5f3fc', fontFamily: 'var(--font-mono)', lineHeight: 1.55 }}><code>{`{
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
                <span style={{ background: '#34d399', color: '#000', fontWeight: 800, padding: '2px 8px', borderRadius: '6px', fontSize: '12px' }}>GET</span>
                <span style={{ color: '#f1f5f9' }}>/api/v1/keys?email=you@example.com</span>
                <span style={{ color: '#34d399', fontSize: '12px' }}>→ 200 OK</span>
              </div>
              <div style={{ background: '#0a0a12', borderRadius: '12px', border: '1px solid rgba(255,255,255,0.08)', padding: '18px' }}>
                <pre style={{ margin: 0, overflowX: 'auto', fontSize: '12.5px', color: '#a5f3fc', fontFamily: 'var(--font-mono)', lineHeight: 1.55 }}><code>{`{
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
              <p style={{ fontSize: '12px', color: '#64748b', margin: '8px 0 0', lineHeight: 1.6 }}>
                Secrets are never returned — only a masked preview. <code style={{ color: '#a5b4fc' }}>DELETE /api/v1/keys?id=&amp;email=</code> revokes a key → <code style={{ color: '#a5f3fc' }}>{'{ "success": true }'}</code> (404 if the id is unknown).
              </p>
            </div>

            {/* POST /api/v1/billing/checkout */}
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '10px', fontFamily: 'var(--font-mono)', fontSize: '13.5px' }}>
                <span style={{ background: '#38bdf8', color: '#000', fontWeight: 800, padding: '2px 8px', borderRadius: '6px', fontSize: '12px' }}>POST</span>
                <span style={{ color: '#f1f5f9' }}>/api/v1/billing/checkout</span>
                <span style={{ color: '#34d399', fontSize: '12px' }}>→ 200 OK</span>
              </div>
              <p style={{ fontSize: '12.5px', color: '#94a3b8', margin: '0 0 10px', lineHeight: 1.6, fontFamily: 'var(--font-sans)' }}>
                Body <code style={{ color: '#a5b4fc' }}>{'{ planId, email, interval }'}</code>. Redirect the user to <code style={{ color: '#a5b4fc' }}>checkoutUrl</code>. Free/hidden plan → <code style={{ color: '#fca5a5' }}>400</code>; provider not configured → <code style={{ color: '#fca5a5' }}>503</code>.
              </p>
              <div style={{ background: '#0a0a12', borderRadius: '12px', border: '1px solid rgba(255,255,255,0.08)', padding: '18px' }}>
                <pre style={{ margin: 0, overflowX: 'auto', fontSize: '12.5px', color: '#a5f3fc', fontFamily: 'var(--font-mono)', lineHeight: 1.55 }}><code>{`{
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
                <span style={{ background: '#34d399', color: '#000', fontWeight: 800, padding: '2px 8px', borderRadius: '6px', fontSize: '12px' }}>GET</span>
                <span style={{ color: '#f1f5f9' }}>/api/v1/billing/order?id=MV1a2b3c</span>
                <span style={{ color: '#34d399', fontSize: '12px' }}>→ 200 OK</span>
              </div>
              <p style={{ fontSize: '12.5px', color: '#94a3b8', margin: '0 0 10px', lineHeight: 1.6, fontFamily: 'var(--font-sans)' }}>
                Live status. If still <code style={{ color: '#a5b4fc' }}>PENDING</code>, MUVLK re-queries the provider. <code style={{ color: '#a5b4fc' }}>status</code> is one of <code style={{ color: '#a5b4fc' }}>PENDING · PAID · CANCELED · EXPIRED · REFUNDED · ERROR</code>.
              </p>
              <div style={{ background: '#0a0a12', borderRadius: '12px', border: '1px solid rgba(255,255,255,0.08)', padding: '18px' }}>
                <pre style={{ margin: 0, overflowX: 'auto', fontSize: '12.5px', color: '#a5f3fc', fontFamily: 'var(--font-mono)', lineHeight: 1.55 }}><code>{`{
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
              <p style={{ fontSize: '12px', color: '#64748b', margin: '8px 0 0', lineHeight: 1.6 }}>
                <code style={{ color: '#a5b4fc' }}>GET /api/v1/billing/plans</code> returns <code style={{ color: '#a5f3fc' }}>{'{ plans[], providers[], paymentsConfigured, subscription }'}</code> — the plan catalogue (hidden plans excluded) plus which providers are configured.
              </p>
            </div>

          </div>
        </section>

        {/* Section 8: Errors & Rate Limits */}
        <section id="errors" style={{ background: 'rgba(14, 14, 24, 0.7)', border: '1px solid rgba(255, 255, 255, 0.08)', borderRadius: '20px', padding: '32px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '12px' }}>
            <span style={{ fontSize: '12px', fontWeight: 700, color: '#fca5a5', textTransform: 'uppercase', letterSpacing: '0.8px' }}>Reference</span>
          </div>
          <h2 style={{ fontSize: '26px', fontWeight: 800, margin: '0 0 12px' }}>Error Codes &amp; Rate Limits</h2>
          <p style={{ color: '#94a3b8', fontSize: '14.5px', margin: '0 0 20px', lineHeight: 1.6 }}>
            Errors return the matching HTTP status with a JSON body <code style={{ color: '#a5f3fc' }}>{'{ "error": "…" }'}</code> (some also include a <code style={{ color: '#a5b4fc' }}>hint</code>). Handle these codes:
          </p>

          <div style={{ display: 'grid', gap: '10px', marginBottom: '28px' }}>
            {[
              { c: '400', color: '#fbbf24', t: 'Bad Request', d: 'Missing/invalid field — e.g. no roomId, invalid email, customCode not 6 alphanumeric chars, or a free/hidden plan at checkout.' },
              { c: '403', color: '#fb7185', t: 'Forbidden', d: 'Wrong or missing manageToken on DELETE room, or API-key quota reached when issuing a key.' },
              { c: '404', color: '#f472b6', t: 'Not Found', d: 'Room, order, or key id does not exist (or the room expired).' },
              { c: '429', color: '#f59e0b', t: 'Too Many Requests', d: 'Rate limit hit. Body: "Rate limit exceeded — slow down and retry shortly." Respect the Retry-After header.' },
              { c: '500', color: '#ef4444', t: 'Server Error', d: 'Unexpected failure (e.g. key issuance error). Safe to retry with backoff.' },
              { c: '503', color: '#fca5a5', t: 'Service Unavailable', d: 'Payments not configured on this server yet — checkout returns this honestly instead of faking success.' },
            ].map((e) => (
              <div key={e.c} style={{ display: 'flex', gap: '14px', alignItems: 'flex-start', background: '#0a0a12', border: '1px solid rgba(255,255,255,0.08)', borderRadius: '10px', padding: '13px 16px' }}>
                <span style={{ flexShrink: 0, fontFamily: 'var(--font-mono)', fontWeight: 800, fontSize: '14px', color: e.color, minWidth: '38px' }}>{e.c}</span>
                <div>
                  <span style={{ fontSize: '13.5px', fontWeight: 700, color: '#f1f5f9' }}>{e.t}</span>
                  <span style={{ fontSize: '13px', color: '#94a3b8', lineHeight: 1.5 }}> — {e.d}</span>
                </div>
              </div>
            ))}
          </div>

          <h3 style={{ fontSize: '18px', fontWeight: 800, margin: '0 0 10px' }}>Rate Limits</h3>
          <p style={{ color: '#94a3b8', fontSize: '14px', margin: '0 0 14px', lineHeight: 1.6 }}>
            Limits are applied per client IP in a fixed 60-second window across the whole <code style={{ color: '#a5b4fc' }}>/api/</code> surface:
          </p>
          <ul style={{ color: '#cbd5e1', fontSize: '14px', lineHeight: 1.8, margin: '0 0 14px', paddingLeft: '20px' }}>
            <li><strong style={{ color: '#f1f5f9' }}>120 requests / min</strong> — general reads (GET room status, list keys, plans, order status).</li>
            <li><strong style={{ color: '#f1f5f9' }}>20 requests / min</strong> — sensitive writes (create room, issue key, checkout, webhook).</li>
          </ul>
          <p style={{ color: '#94a3b8', fontSize: '13px', margin: '0 0 14px', lineHeight: 1.6 }}>
            A <code style={{ color: '#fca5a5' }}>429</code> response includes <code style={{ color: '#a5b4fc' }}>Retry-After</code>, <code style={{ color: '#a5b4fc' }}>X-RateLimit-Limit</code>, <code style={{ color: '#a5b4fc' }}>X-RateLimit-Remaining</code> and <code style={{ color: '#a5b4fc' }}>X-RateLimit-Reset</code> headers. This is a best-effort, per-edge-instance limiter — it blunts single-source bursts, not a distributed guarantee.
          </p>

          <div style={{ background: '#0a0a12', borderRadius: '12px', border: '1px solid rgba(255,255,255,0.08)', padding: '18px' }}>
            <pre style={{ margin: 0, overflowX: 'auto', fontSize: '12.5px', color: '#a5f3fc', fontFamily: 'var(--font-mono)', lineHeight: 1.55 }}><code>{`HTTP/1.1 429 Too Many Requests
Retry-After: 42
X-RateLimit-Limit: 20
X-RateLimit-Remaining: 0

{ "error": "Rate limit exceeded — slow down and retry shortly." }`}</code></pre>
          </div>
        </section>

      </div>

      {/* Docs Footer */}
      <footer style={{ borderTop: '1px solid rgba(255, 255, 255, 0.08)', padding: '32px 24px', textAlign: 'center', color: '#64748b', fontSize: '13px' }}>
        <div>&copy; {new Date().getFullYear()} Muvlk. Content-Blind Peer-to-Peer Communication API.</div>
        <div style={{ marginTop: '8px' }}>
          <Link href="/" style={{ color: '#818cf8', textDecoration: 'none', marginRight: '16px' }}>Home</Link>
          <a href="#quickstart" style={{ color: '#94a3b8', textDecoration: 'none', marginRight: '16px' }}>Documentation</a>
          <a href="https://github.com/ItSheikhSalman/muvlk-chat" target="_blank" rel="noreferrer" style={{ color: '#94a3b8', textDecoration: 'none' }}>GitHub Repository</a>
        </div>
      </footer>
    </div>
  );
}
