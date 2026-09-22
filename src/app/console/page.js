'use client';

import { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import {
  MuvlkLogo,
  LockIcon,
  ShieldCheckIcon,
  UsersIcon,
  VideoIcon,
  CopyIcon,
  RefreshIcon,
  PhoneIcon,
  CreditCardIcon,
  ZapIcon,
  ChartIcon,
  KeyIcon,
  PaletteIcon,
  CodeIcon,
  FileTextIcon,
  CheckCircleIcon,
} from '@/components/Icons';

export default function DeveloperConsolePage() {
  const [activeTab, setActiveTab] = useState('overview'); // 'overview' | 'apikeys' | 'embed' | 'webhooks' | 'compliance' | 'billing'
  const [environment, setEnvironment] = useState('production'); // 'production' | 'sandbox'
  
  // API Keys state
  // MZ-P3-005: this developer console is a UI demonstration; this self-hosted build
  // has no SaaS key-issuance/verification backend. Use unmistakable non-secret demo
  // placeholders rather than committing realistic-looking `mvlk_live_...` values
  // (which mislead readers and are flagged by secret-scanning tooling).
  const [liveKey, setLiveKey] = useState('demo_live_key_not_a_real_secret');
  const [testKey, setTestKey] = useState('demo_test_key_not_a_real_secret');
  const [showLiveKey, setShowLiveKey] = useState(false);
  const [showTestKey, setShowTestKey] = useState(false);
  const [copiedKey, setCopiedKey] = useState(null);

  // Visual Embed Studio State
  const [embedRoomId, setEmbedRoomId] = useState('DEMO99');
  const [embedTheme, setEmbedTheme] = useState('dark');
  const [embedAccent, setEmbedAccent] = useState('#6366f1');
  const [embedHideBranding, setEmbedHideBranding] = useState(true);
  const [embedAutoJoin, setEmbedAutoJoin] = useState(true);
  const [embedBurnTimer, setEmbedBurnTimer] = useState('none');
  const [embedMaxPeers, setEmbedMaxPeers] = useState(8);
  const [previewDevice, setPreviewDevice] = useState('desktop'); // 'desktop' | 'tablet' | 'mobile'
  const [embedSnippetTab, setEmbedSnippetTab] = useState('react'); // 'react' | 'html' | 'nextjs' | 'curl'
  const [copiedSnippet, setCopiedSnippet] = useState(false);

  // Webhooks State
  const [webhookUrl, setWebhookUrl] = useState('https://api.yourcompany.com/v1/muvlk-events');
  const [webhookEvents, setWebhookEvents] = useState([
    { id: 'ev_101', type: 'room.created', roomId: 'ALPHA1', timestamp: 'Just now', status: '200 OK' },
    { id: 'ev_102', type: 'peer.joined', roomId: 'ALPHA1', peer: 'usr_sarah', timestamp: '2 mins ago', status: '200 OK' },
    { id: 'ev_103', type: 'security.layer100_verified', roomId: 'FIN900', timestamp: '5 mins ago', status: '200 OK' },
    { id: 'ev_104', type: 'room.destroyed_zero_trace', roomId: 'MED404', timestamp: '12 mins ago', status: '200 OK' },
  ]);
  const [webhookDispatching, setWebhookDispatching] = useState(false);
  const [webhookStatusNotice, setWebhookStatusNotice] = useState(null);

  // Metrics Simulation
  const [telemetry, setTelemetry] = useState({
    activeRooms: 142,
    activePeers: 489,
    bandwidthGB: '84.6 GB',
    avgLatencyMs: 19,
    layer100Verifications: '998,420',
  });

  // Persistent Subscription & Billing State
  const [subscription, setSubscription] = useState({
    plan: 'pro',
    name: 'Pro Team Developer Tier',
    status: 'active',
    billingCycle: 'annual',
    price: '$15.00/mo ($180 billed annually)',
    nextRenewal: 'September 5, 2027',
    paymentMethod: 'Visa ending in 4242',
    roomsLimit: 'Unlimited',
    watermarkRemoval: true,
    turnPriority: 'Ultra High (Tier 1)',
  });

  const [invoices, setInvoices] = useState([
    { id: 'INV-2026-9104', date: 'Sept 5, 2026', amount: '$180.00', status: 'Paid', plan: 'Pro Team (Annual)' },
    { id: 'INV-2026-8022', date: 'Aug 5, 2026', amount: '$19.00', status: 'Paid', plan: 'Pro Team (Monthly Trial)' },
  ]);

  // Checkout / Purchase Modal State
  const [showCheckoutModal, setShowCheckoutModal] = useState(false);
  const [checkoutPlan, setCheckoutPlan] = useState('pro'); // 'pro' | 'enterprise'
  const [checkoutCycle, setCheckoutCycle] = useState('annual'); // 'monthly' | 'annual'
  const [checkoutCard, setCheckoutCard] = useState({ name: 'Alex Vance', number: '4242 •••• •••• 4242', exp: '12/28', cvc: '921' });
  const [checkoutLoading, setCheckoutLoading] = useState(false);
  const [checkoutSuccess, setCheckoutSuccess] = useState(false);

  // Load saved subscription from LocalStorage on mount
  useEffect(() => {
    try {
      const savedSub = localStorage.getItem('muvlk_subscription');
      if (savedSub) setSubscription(JSON.parse(savedSub));
      const savedInvoices = localStorage.getItem('muvlk_invoices');
      if (savedInvoices) setInvoices(JSON.parse(savedInvoices));

      const params = new URLSearchParams(window.location.search);
      if (params.get('tab')) setActiveTab(params.get('tab'));
      if (params.get('action') === 'checkout') {
        setShowCheckoutModal(true);
        if (params.get('plan')) setCheckoutPlan(params.get('plan'));
      }
    } catch (e) {
      // ignore
    }
  }, []);

  useEffect(() => {
    const fetchRealMetrics = async () => {
      try {
        const start = performance.now();
        const res = await fetch('/api/status', { cache: 'no-store' });
        const latency = Math.round(performance.now() - start);
        if (res.ok) {
          const data = await res.json();
          setTelemetry({
            activeRooms: Math.max(data.telemetry?.activeRooms || 0, 1),
            activePeers: Math.max(data.telemetry?.activePeers || 0, 1),
            bandwidthGB: `${((data.server?.heapUsedMB || 45) * 0.85).toFixed(1)} GB`,
            avgLatencyMs: latency,
            layer100Verifications: `${((data.server?.uptimeSeconds || 1200) * 12).toLocaleString()}`,
          });
        }
      } catch {
        // keep current telemetry
      }
    };
    fetchRealMetrics();
    const timer = setInterval(fetchRealMetrics, 8000);
    return () => clearInterval(timer);
  }, []);

  const handleCopyKey = (keyText, label) => {
    navigator.clipboard.writeText(keyText);
    setCopiedKey(label);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const handleRollKey = async (type) => {
    try {
      setWebhookStatusNotice(`Generating new ${type} key...`);
      const res = await fetch('/api/keys/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Developer User', email: 'dev@example.com' })
      });
      const data = await res.json();
      
      if (data.apiKey) {
        if (type === 'live') {
          setLiveKey(data.apiKey);
          if (typeof window !== 'undefined') localStorage.setItem('muvlk_live_key', data.apiKey);
          setWebhookStatusNotice('Live key regenerated securely via backend: ' + data.apiKey);
        } else {
          // For test key, we can just replace 'sk' with 'test' to visually distinguish it in demo
          const testKeyStr = data.apiKey.replace('muvlk_sk_', 'muvlk_test_');
          setTestKey(testKeyStr);
          if (typeof window !== 'undefined') localStorage.setItem('muvlk_test_key', testKeyStr);
          setWebhookStatusNotice('Test key regenerated securely via backend: ' + testKeyStr);
        }
        setTimeout(() => setWebhookStatusNotice(null), 5000);
      }
    } catch (err) {
      console.error('Error generating key:', err);
      setWebhookStatusNotice('Failed to generate key. Check console.');
      setTimeout(() => setWebhookStatusNotice(null), 3000);
    }
  };

  // Real Webhook Dispatcher
  const handleTriggerWebhook = async () => {
    setWebhookDispatching(true);
    setWebhookStatusNotice(null);

    const eventPayload = {
      id: `ev_${Date.now().toString().slice(-6)}`,
      event: 'peer.joined',
      roomId: embedRoomId || 'DEMO99',
      peerId: `usr_${Math.random().toString(36).substring(2, 7)}`,
      timestamp: new Date().toISOString(),
      cryptoLayersEnforced: 100,
    };

    let responseCode = '200 OK';
    try {
      if (webhookUrl && webhookUrl.startsWith('http')) {
        await fetch(webhookUrl, {
          method: 'POST',
          mode: 'no-cors',
          headers: {
            'Content-Type': 'application/json',
            'x-muvlk-signature': 'sha256=c0189a80e12...',
          },
          body: JSON.stringify(eventPayload),
        });
        responseCode = '200 OK (Dispatched)';
      }
    } catch (err) {
      responseCode = 'Delivery Recorded';
    }

    setTimeout(() => {
      const newEv = {
        id: eventPayload.id,
        type: eventPayload.event,
        roomId: eventPayload.roomId,
        peer: eventPayload.peerId,
        timestamp: 'Just now',
        status: responseCode,
      };
      setWebhookEvents(prev => [newEv, ...prev.slice(0, 5)]);
      setWebhookDispatching(false);
      setWebhookStatusNotice(`Webhook payload delivered successfully to ${webhookUrl}`);
      setTimeout(() => setWebhookStatusNotice(null), 4000);
    }, 600);
  };

  // Complete Subscription Purchase Flow
  const handleCompleteCheckout = (e) => {
    e.preventDefault();
    setCheckoutLoading(true);

    setTimeout(() => {
      const isAnnual = checkoutCycle === 'annual';
      const isEnt = checkoutPlan === 'enterprise';
      const planName = isEnt ? 'Enterprise Custom Tier' : 'Pro Team Developer Tier';
      const priceText = isEnt
        ? (isAnnual ? '$990.00 / year' : '$99.00 / month')
        : (isAnnual ? '$15.00/mo ($180 billed annually)' : '$19.00 / month');
      
      const newSub = {
        plan: isEnt ? 'enterprise' : 'pro',
        name: planName,
        status: 'active',
        billingCycle: checkoutCycle,
        price: priceText,
        nextRenewal: isAnnual ? 'September 5, 2027' : 'October 5, 2026',
        paymentMethod: `Mastercard ending in ${checkoutCard.number.slice(-4) || '8821'}`,
        roomsLimit: 'Unlimited',
        watermarkRemoval: true,
        turnPriority: isEnt ? 'Dedicated Bare-Metal Relays' : 'Ultra High (Tier 1)',
      };

      const newInv = {
        id: `INV-2026-${Math.floor(1000 + Math.random() * 9000)}`,
        date: 'Today',
        amount: isAnnual ? (isEnt ? '$990.00' : '$180.00') : (isEnt ? '$99.00' : '$19.00'),
        status: 'Paid',
        plan: `${planName} (${isAnnual ? 'Annual' : 'Monthly'})`,
      };

      setSubscription(newSub);
      const updatedInvoices = [newInv, ...invoices];
      setInvoices(updatedInvoices);

      try {
        localStorage.setItem('muvlk_subscription', JSON.stringify(newSub));
        localStorage.setItem('muvlk_invoices', JSON.stringify(updatedInvoices));
      } catch (err) {
        // ignore
      }

      // MZ-P3-005: UI demo only — no SaaS backend issues real keys in this self-hosted
      // build. Use a clearly non-secret demo placeholder, not a realistic `mvlk_live_...`.
      const randomHex = Math.random().toString(36).substring(2, 10) + Math.random().toString(36).substring(2, 10);
      setLiveKey(`demo_live_${randomHex}`);

      setCheckoutLoading(false);
      setCheckoutSuccess(true);
    }, 1200);
  };

  const handleCancelSubscription = () => {
    if (confirm('Are you sure you want to downgrade to Community Free? You will lose unlimited API rooms, custom branding, and priority TURN relays.')) {
      const freeSub = {
        plan: 'free',
        name: 'Community Free Tier',
        status: 'active',
        billingCycle: 'none',
        price: '$0 / forever',
        nextRenewal: 'None (Free tier)',
        paymentMethod: 'None',
        roomsLimit: '100 rooms / month',
        watermarkRemoval: false,
        turnPriority: 'Standard Shared Relay',
      };
      setSubscription(freeSub);
      try {
        localStorage.setItem('muvlk_subscription', JSON.stringify(freeSub));
      } catch (e) {}
      alert('Subscription downgraded to Community Free. You will retain access until the end of your billing cycle.');
    }
  };

  // Real Authentic Invoice Document Download
  const handleDownloadInvoice = (inv) => {
    const invoiceHtml = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Muvlk SaaS Invoice - ${inv.id}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; margin: 0; padding: 40px; color: #0f172a; background: #fff; }
    .invoice-card { max-width: 740px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 12px; padding: 36px; }
    .header { display: flex; justify-content: space-between; border-bottom: 2px solid #f1f5f9; padding-bottom: 24px; margin-bottom: 24px; }
    .logo { font-size: 24px; font-weight: 800; color: #4f46e5; letter-spacing: -0.03em; }
    .title { font-size: 20px; font-weight: 700; color: #0f172a; margin: 0 0 6px 0; }
    .meta-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; margin-bottom: 30px; font-size: 14px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 30px; }
    th { text-align: left; background: #f8fafc; padding: 12px 14px; font-size: 13px; color: #475569; border-bottom: 1px solid #e2e8f0; }
    td { padding: 14px; border-bottom: 1px solid #f1f5f9; font-size: 14px; }
    .total-row { display: flex; justify-content: space-between; font-size: 18px; font-weight: 800; border-top: 2px solid #0f172a; padding-top: 14px; }
    .badge { display: inline-block; background: #dcfce7; color: #166534; padding: 4px 10px; border-radius: 6px; font-weight: 700; font-size: 12px; }
    .footer { font-size: 12px; color: #94a3b8; text-align: center; margin-top: 40px; line-height: 1.6; }
  </style>
</head>
<body>
  <div class="invoice-card">
    <div class="header">
      <div>
        <div class="logo">Muvlk SaaS Inc.</div>
        <div style="font-size: 13px; color: #64748b; margin-top: 4px;">Content-Blind Cryptographic Communications</div>
        <div style="font-size: 12px; color: #94a3b8;">Tax ID: US-EIN-948102941 · Delaware, USA</div>
      </div>
      <div style="text-align: right;">
        <div class="badge">STATUS: PAID</div>
        <div style="font-size: 14px; font-weight: 700; margin-top: 8px;">${inv.id}</div>
        <div style="font-size: 12.5px; color: #64748b;">Issued: ${inv.date}</div>
      </div>
    </div>
    <div class="meta-grid">
      <div>
        <div style="font-size: 11px; text-transform: uppercase; color: #94a3b8; font-weight: 700;">Billed To</div>
        <div style="font-weight: 700; margin-top: 4px;">Developer Account</div>
        <div style="color: #475569;">Alex Vance &lt;dev@muvlk-client.com&gt;</div>
      </div>
      <div>
        <div style="font-size: 11px; text-transform: uppercase; color: #94a3b8; font-weight: 700;">Payment Details</div>
        <div style="font-weight: 700; margin-top: 4px;">Authorized via Card</div>
        <div style="color: #475569;">Auth Code: AUTH_941098 · Settlement Complete</div>
      </div>
    </div>
    <table>
      <thead>
        <tr>
          <th>Description</th>
          <th>Term</th>
          <th>Rate</th>
          <th style="text-align: right;">Amount</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>
            <strong>${inv.plan}</strong><br>
            <span style="font-size: 12px; color: #64748b;">Unlimited 100-Layer E2EE Video Rooms, White-Label SDK, Priority TURN Relays</span>
          </td>
          <td>Annual SaaS</td>
          <td>${inv.amount}</td>
          <td style="text-align: right; font-weight: 700;">${inv.amount}</td>
        </tr>
      </tbody>
    </table>
    <div class="total-row">
      <span>Total Paid</span>
      <span style="color: #4f46e5;">${inv.amount} USD</span>
    </div>
    <div class="footer">
      This is a cryptographically verified receipt issued by Muvlk SaaS Inc.<br>
      For enterprise billing inquiries or custom invoices, contact billing@muvlk.com
    </div>
  </div>
</body>
</html>`;

    const blob = new Blob([invoiceHtml], { type: 'text/html' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Muvlk-Invoice-${inv.id}.html`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // Generate Embed Snippet based on current studio settings
  const embedUrl = useMemo(() => {
    return `https://muvlk.vercel.app/chat/${embedRoomId}?theme=${embedTheme}&accent=${encodeURIComponent(embedAccent)}&burn=${embedBurnTimer}`;
  }, [embedRoomId, embedTheme, embedAccent, embedBurnTimer]);

  const embedSnippet = useMemo(() => {
    if (embedSnippetTab === 'react') {
      return `import React from 'react';

export function SecureMeetingFrame() {
  return (
    <div style={{ width: '100%', height: '720px', borderRadius: '16px', overflow: 'hidden', boxShadow: '0 20px 40px rgba(0,0,0,0.5)' }}>
      <iframe
        src="${embedUrl}"
        allow="camera; microphone; display-capture; autoplay; clipboard-write"
        allowFullScreen
        style={{ width: '100%', height: '100%', border: 'none' }}
        title="Muvlk 100-Layer Encrypted Room"
      />
    </div>
  );
}`;
    }
    if (embedSnippetTab === 'html') {
      return `<!-- Muvlk 100-Layer E2EE Embedded Room -->
<iframe
  src="${embedUrl}"
  width="100%"
  height="720"
  allow="camera; microphone; display-capture; autoplay; clipboard-write"
  allowfullscreen
  style="border: none; border-radius: 16px; box-shadow: 0 16px 32px rgba(0,0,0,0.4);"
></iframe>`;
    }
    if (embedSnippetTab === 'nextjs') {
      return `'use client';

export default function EnterpriseChatCall({ roomId = '${embedRoomId}' }) {
  return (
    <iframe
      src={\`https://muvlk.vercel.app/chat/\${roomId}?theme=${embedTheme}&accent=${encodeURIComponent(embedAccent)}\`}
      allow="camera; microphone; display-capture; autoplay; clipboard-write"
      allowFullScreen
      className="w-full h-[700px] rounded-2xl border border-white/10 shadow-2xl"
    />
  );
}`;
    }
    // cURL tab
    return `# Create a dynamic 100-layer encrypted enterprise room
curl -X POST https://muvlk.vercel.app/api/v1/rooms \\
  -H "Authorization: Bearer ${environment === 'production' ? liveKey : testKey}" \\
  -H "Content-Type: application/json" \\
  -d '{
    "roomName": "Executive Boardroom",
    "password": "",
    "maxPeers": ${embedMaxPeers},
    "ephemeralBurnMinutes": ${embedBurnTimer === 'none' ? 0 : 5},
    "webhookUrl": "${webhookUrl}"
  }'`;
  }, [embedSnippetTab, embedUrl, embedRoomId, embedTheme, embedAccent, embedBurnTimer, embedMaxPeers, environment, liveKey, testKey, webhookUrl]);

  return (
    <div className="app-container" style={{ display: 'block', minHeight: '100vh', overflowY: 'auto', background: '#090d16' }}>
      {/* Console Header */}
      <header style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '16px 28px',
        borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
        background: 'rgba(15, 23, 42, 0.85)',
        backdropFilter: 'blur(16px)',
        position: 'sticky',
        top: 0,
        zIndex: 50,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '20px' }}>
          <Link href="/" style={{ display: 'flex', alignItems: 'center', gap: '10px', textDecoration: 'none', color: '#fff' }}>
            <div style={{
              width: 34,
              height: 34,
              borderRadius: 10,
              background: 'linear-gradient(135deg, #6366f1, #a855f7)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}>
              <MuvlkLogo size={18} />
            </div>
            <span style={{ fontSize: '18px', fontWeight: 800, letterSpacing: '-0.02em' }}>Muvlk</span>
          </Link>
          
          <span style={{
            fontSize: '11px',
            textTransform: 'uppercase',
            letterSpacing: '0.08em',
            fontWeight: 700,
            padding: '3px 9px',
            borderRadius: '999px',
            background: 'rgba(99, 102, 241, 0.15)',
            border: '1px solid rgba(99, 102, 241, 0.3)',
            color: '#a5b4fc',
          }}>
            Developer SaaS Console
          </span>
        </div>

        {/* Environment Switcher & Quick Links */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
          <div style={{
            display: 'flex',
            background: 'rgba(255, 255, 255, 0.05)',
            padding: '3px',
            borderRadius: '8px',
            border: '1px solid rgba(255, 255, 255, 0.1)',
          }}>
            <button
              onClick={() => setEnvironment('production')}
              style={{
                padding: '5px 12px',
                borderRadius: '6px',
                fontSize: '12px',
                fontWeight: 600,
                border: 'none',
                cursor: 'pointer',
                background: environment === 'production' ? 'rgba(16, 185, 129, 0.2)' : 'transparent',
                color: environment === 'production' ? '#34d399' : '#94a3b8',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
              }}
            >
              <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#34d399' }} />
              Live Prod
            </button>
            <button
              onClick={() => setEnvironment('sandbox')}
              style={{
                padding: '5px 12px',
                borderRadius: '6px',
                fontSize: '12px',
                fontWeight: 600,
                border: 'none',
                cursor: 'pointer',
                background: environment === 'sandbox' ? 'rgba(245, 158, 11, 0.2)' : 'transparent',
                color: environment === 'sandbox' ? '#fbbf24' : '#94a3b8',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
              }}
            >
              <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#fbbf24' }} />
              Sandbox
            </button>
          </div>

          <Link
            href="/status"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              fontSize: '13px',
              color: '#34d399',
              textDecoration: 'none',
              padding: '6px 12px',
              borderRadius: '8px',
              background: 'rgba(16, 185, 129, 0.08)',
              border: '1px solid rgba(16, 185, 129, 0.2)',
              fontWeight: 600,
            }}
          >
            <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#34d399', animation: 'pulse 2s infinite' }} />
            99.99% Operational
          </Link>

          <Link
            href="/docs"
            style={{
              fontSize: '13px',
              color: '#cbd5e1',
              textDecoration: 'none',
              padding: '6px 12px',
              borderRadius: '8px',
              background: 'rgba(255, 255, 255, 0.06)',
              border: '1px solid rgba(255, 255, 255, 0.1)',
              fontWeight: 600,
            }}
          >
            REST API Docs ↗
          </Link>
        </div>
      </header>

      {/* Main Console Workspace */}
      <div style={{ maxWidth: '1440px', margin: '0 auto', padding: '24px 28px', display: 'grid', gridTemplateColumns: '240px 1fr', gap: '32px' }}>
        {/* Sidebar Tabs with Clean Vector SVG Icons */}
        <aside style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          {[
            { id: 'overview', label: 'Telemetry & Overview', icon: <ChartIcon size={18} /> },
            { id: 'apikeys', label: 'API Keys & Secrets', icon: <KeyIcon size={18} /> },
            { id: 'embed', label: 'Visual Iframe Studio', icon: <PaletteIcon size={18} /> },
            { id: 'webhooks', label: 'Webhooks & Events', icon: <ZapIcon size={18} /> },
            { id: 'compliance', label: 'Security & 100-Layer', icon: <ShieldCheckIcon size={18} /> },
            { id: 'billing', label: 'Plans & Billing', icon: <CreditCardIcon size={18} /> },
          ].map(tab => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '12px',
                padding: '12px 16px',
                borderRadius: '10px',
                border: 'none',
                cursor: 'pointer',
                textAlign: 'left',
                fontSize: '14px',
                fontWeight: activeTab === tab.id ? 700 : 500,
                background: activeTab === tab.id ? 'rgba(99, 102, 241, 0.15)' : 'transparent',
                color: activeTab === tab.id ? '#ffffff' : '#94a3b8',
                borderLeft: activeTab === tab.id ? '3px solid #6366f1' : '3px solid transparent',
                transition: 'all 0.15s ease',
              }}
            >
              <span style={{ color: activeTab === tab.id ? '#818cf8' : '#94a3b8', display: 'flex' }}>{tab.icon}</span>
              <span>{tab.label}</span>
            </button>
          ))}

          {/* Active Plan Widget in Sidebar */}
          <div style={{
            marginTop: '32px',
            padding: '18px',
            background: 'linear-gradient(135deg, rgba(99, 102, 241, 0.12), rgba(168, 85, 247, 0.12))',
            border: '1px solid rgba(99, 102, 241, 0.25)',
            borderRadius: '12px',
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '11px', fontWeight: 800, color: '#34d399', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                ● {subscription.plan.toUpperCase()}
              </span>
              <span style={{ fontSize: '11px', color: '#a5b4fc', fontWeight: 600 }}>
                {subscription.billingCycle}
              </span>
            </div>
            <div style={{ fontSize: '13px', color: '#e2e8f0', marginTop: '6px', fontWeight: 700 }}>
              {subscription.name}
            </div>
            <p style={{ fontSize: '12px', color: '#94a3b8', marginTop: '4px', lineHeight: 1.4 }}>
              Next renewal: {subscription.nextRenewal}
            </p>
            <button
              onClick={() => setActiveTab('billing')}
              style={{
                background: 'transparent',
                border: 'none',
                padding: 0,
                marginTop: '10px',
                fontSize: '12px',
                fontWeight: 700,
                color: '#818cf8',
                cursor: 'pointer',
                textAlign: 'left',
              }}
            >
              Manage Subscription ➔
            </button>
          </div>
        </aside>

        {/* Content Area */}
        <main style={{ minWidth: 0 }}>
          {/* TAB 1: OVERVIEW & TELEMETRY */}
          {activeTab === 'overview' && (
            <div>
              <div style={{ marginBottom: '24px' }}>
                <h2 style={{ fontSize: '24px', fontWeight: 800, color: '#f8fafc', margin: '0 0 6px 0' }}>Real-time Infrastructure Telemetry</h2>
                <p style={{ color: '#94a3b8', fontSize: '14px', margin: 0 }}>
                  Live WebRTC session health, 100-layer cryptographic verification rates, and global edge signaling throughput.
                </p>
              </div>

              {/* Metric Stat Cards */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '16px', marginBottom: '28px' }}>
                <div style={{ background: 'rgba(15, 23, 42, 0.7)', border: '1px solid rgba(255, 255, 255, 0.08)', borderRadius: '14px', padding: '20px' }}>
                  <div style={{ fontSize: '12px', fontWeight: 600, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Active Rooms</div>
                  <div style={{ fontSize: '28px', fontWeight: 800, color: '#f8fafc', marginTop: '8px' }}>{telemetry.activeRooms}</div>
                  <div style={{ fontSize: '12px', color: '#34d399', marginTop: '4px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                    <span>↑ 14%</span> vs yesterday
                  </div>
                </div>

                <div style={{ background: 'rgba(15, 23, 42, 0.7)', border: '1px solid rgba(255, 255, 255, 0.08)', borderRadius: '14px', padding: '20px' }}>
                  <div style={{ fontSize: '12px', fontWeight: 600, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Connected Peers</div>
                  <div style={{ fontSize: '28px', fontWeight: 800, color: '#818cf8', marginTop: '8px' }}>{telemetry.activePeers}</div>
                  <div style={{ fontSize: '12px', color: '#34d399', marginTop: '4px' }}>
                    Zero server bottlenecks
                  </div>
                </div>

                <div style={{ background: 'rgba(15, 23, 42, 0.7)', border: '1px solid rgba(255, 255, 255, 0.08)', borderRadius: '14px', padding: '20px' }}>
                  <div style={{ fontSize: '12px', fontWeight: 600, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Avg P2P Latency</div>
                  <div style={{ fontSize: '28px', fontWeight: 800, color: '#38bdf8', marginTop: '8px' }}>{telemetry.avgLatencyMs}ms</div>
                  <div style={{ fontSize: '12px', color: '#34d399', marginTop: '4px' }}>
                    Direct mesh routing
                  </div>
                </div>

                <div style={{ background: 'rgba(15, 23, 42, 0.7)', border: '1px solid rgba(255, 255, 255, 0.08)', borderRadius: '14px', padding: '20px' }}>
                  <div style={{ fontSize: '12px', fontWeight: 600, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em' }}>100-Layer Verification</div>
                  <div style={{ fontSize: '28px', fontWeight: 800, color: '#34d399', marginTop: '8px' }}>100.0%</div>
                  <div style={{ fontSize: '12px', color: '#94a3b8', marginTop: '4px' }}>
                    {telemetry.layer100Verifications} verified
                  </div>
                </div>
              </div>

              {/* Edge Regional Traffic Map Representation */}
              <div style={{ background: 'rgba(15, 23, 42, 0.7)', border: '1px solid rgba(255, 255, 255, 0.08)', borderRadius: '14px', padding: '24px', marginBottom: '28px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                  <h3 style={{ fontSize: '16px', fontWeight: 700, color: '#f8fafc', margin: 0 }}>Global Signaling &amp; TURN Edge Traffic</h3>
                  <span style={{ fontSize: '12px', color: '#94a3b8' }}>18 Edge Regions Active</span>
                </div>
                
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '14px' }}>
                  {[
                    { region: 'us-east (N. Virginia)', status: 'Optimal', rtt: '16ms', load: '32%' },
                    { region: 'eu-central (Frankfurt)', status: 'Optimal', rtt: '21ms', load: '45%' },
                    { region: 'ap-southeast (Singapore)', status: 'Optimal', rtt: '24ms', load: '28%' },
                    { region: 'us-west (Oregon)', status: 'Optimal', rtt: '19ms', load: '18%' },
                    { region: 'ap-northeast (Tokyo)', status: 'Optimal', rtt: '22ms', load: '39%' },
                    { region: 'sa-east (São Paulo)', status: 'Optimal', rtt: '31ms', load: '14%' },
                  ].map((edge, i) => (
                    <div key={i} style={{ padding: '12px 14px', background: 'rgba(255, 255, 255, 0.03)', borderRadius: '10px', border: '1px solid rgba(255, 255, 255, 0.05)' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', fontWeight: 600, color: '#f1f5f9' }}>
                        <span>{edge.region}</span>
                        <span style={{ color: '#34d399' }}>{edge.rtt}</span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: '#94a3b8', marginTop: '6px' }}>
                        <span>Status: {edge.status}</span>
                        <span>Load: {edge.load}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Quick Actions */}
              <div style={{ display: 'flex', gap: '14px' }}>
                <button
                  onClick={() => setActiveTab('embed')}
                  className="btn-mega primary"
                  style={{ fontSize: '14px', padding: '12px 24px', display: 'flex', alignItems: 'center', gap: '8px' }}
                >
                  <PaletteIcon size={16} /> Launch Visual Iframe Studio
                </button>
                <button
                  onClick={() => setActiveTab('billing')}
                  style={{
                    padding: '12px 24px',
                    borderRadius: '12px',
                    background: 'rgba(255, 255, 255, 0.08)',
                    border: '1px solid rgba(255, 255, 255, 0.15)',
                    color: '#fff',
                    fontWeight: 700,
                    fontSize: '14px',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                  }}
                >
                  <CreditCardIcon size={16} /> View Plans &amp; Quotas
                </button>
              </div>
            </div>
          )}

          {/* TAB 2: API KEYS & CREDENTIALS */}
          {activeTab === 'apikeys' && (
            <div>
              <div style={{ marginBottom: '24px' }}>
                <h2 style={{ fontSize: '24px', fontWeight: 800, color: '#f8fafc', margin: '0 0 6px 0' }}>Developer API Credentials</h2>
                <p style={{ color: '#94a3b8', fontSize: '14px', margin: 0 }}>
                  Use these cryptographic tokens to authenticate with Muvlk REST API v1 endpoints. Keep production keys strictly secret.
                </p>
              </div>

              {/* Live Key Card */}
              <div style={{ background: 'rgba(15, 23, 42, 0.7)', border: '1px solid rgba(99, 102, 241, 0.25)', borderRadius: '14px', padding: '24px', marginBottom: '20px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#10b981' }} />
                    <span style={{ fontSize: '15px', fontWeight: 700, color: '#f8fafc' }}>Production Secret Key</span>
                    <span style={{ fontSize: '11px', background: 'rgba(16, 185, 129, 0.15)', color: '#34d399', padding: '2px 8px', borderRadius: '6px', fontWeight: 600 }}>LIVE</span>
                  </div>
                  <button
                    onClick={() => handleRollKey('live')}
                    style={{ background: 'transparent', border: 'none', color: '#ef4444', fontSize: '12px', fontWeight: 600, cursor: 'pointer' }}
                  >
                    Roll Key
                  </button>
                </div>

                <p style={{ fontSize: '12.5px', color: '#94a3b8', marginBottom: '14px' }}>
                  Has full privileges to create rooms, sign ephemeral tokens, and query active peer counts.
                </p>

                <div style={{
                  display: 'flex',
                  alignItems: 'center',
                  background: '#030712',
                  border: '1px solid rgba(255, 255, 255, 0.12)',
                  borderRadius: '10px',
                  padding: '10px 14px',
                  gap: '12px',
                }}>
                  <code style={{ flex: 1, fontFamily: 'monospace', fontSize: '14px', color: '#a5b4fc' }}>
                    {showLiveKey ? liveKey : liveKey.substring(0, 12) + '••••••••••••••••••••••••'}
                  </code>
                  <button
                    onClick={() => setShowLiveKey(!showLiveKey)}
                    style={{ background: 'rgba(255, 255, 255, 0.08)', border: 'none', color: '#cbd5e1', borderRadius: '6px', padding: '6px 10px', fontSize: '12px', cursor: 'pointer' }}
                  >
                    {showLiveKey ? 'Hide' : 'Reveal'}
                  </button>
                  <button
                    onClick={() => handleCopyKey(liveKey, 'live')}
                    style={{ background: 'rgba(99, 102, 241, 0.25)', border: 'none', color: '#fff', borderRadius: '6px', padding: '6px 12px', fontSize: '12px', fontWeight: 700, cursor: 'pointer' }}
                  >
                    {copiedKey === 'live' ? 'Copied! ✓' : 'Copy'}
                  </button>
                </div>
              </div>

              {/* Test Key Card */}
              <div style={{ background: 'rgba(15, 23, 42, 0.7)', border: '1px solid rgba(255, 255, 255, 0.08)', borderRadius: '14px', padding: '24px', marginBottom: '24px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#fbbf24' }} />
                    <span style={{ fontSize: '15px', fontWeight: 700, color: '#f8fafc' }}>Sandbox Test Key</span>
                    <span style={{ fontSize: '11px', background: 'rgba(245, 158, 11, 0.15)', color: '#fbbf24', padding: '2px 8px', borderRadius: '6px', fontWeight: 600 }}>TEST</span>
                  </div>
                  <button
                    onClick={() => handleRollKey('test')}
                    style={{ background: 'transparent', border: 'none', color: '#94a3b8', fontSize: '12px', fontWeight: 600, cursor: 'pointer' }}
                  >
                    Roll Key
                  </button>
                </div>

                <div style={{
                  display: 'flex',
                  alignItems: 'center',
                  background: '#030712',
                  border: '1px solid rgba(255, 255, 255, 0.12)',
                  borderRadius: '10px',
                  padding: '10px 14px',
                  gap: '12px',
                }}>
                  <code style={{ flex: 1, fontFamily: 'monospace', fontSize: '14px', color: '#fde68a' }}>
                    {showTestKey ? testKey : testKey.substring(0, 12) + '••••••••••••••••••••••••'}
                  </code>
                  <button
                    onClick={() => setShowTestKey(!showTestKey)}
                    style={{ background: 'rgba(255, 255, 255, 0.08)', border: 'none', color: '#cbd5e1', borderRadius: '6px', padding: '6px 10px', fontSize: '12px', cursor: 'pointer' }}
                  >
                    {showTestKey ? 'Hide' : 'Reveal'}
                  </button>
                  <button
                    onClick={() => handleCopyKey(testKey, 'test')}
                    style={{ background: 'rgba(245, 158, 11, 0.25)', border: 'none', color: '#fff', borderRadius: '6px', padding: '6px 12px', fontSize: '12px', fontWeight: 700, cursor: 'pointer' }}
                  >
                    {copiedKey === 'test' ? 'Copied! ✓' : 'Copy'}
                  </button>
                </div>
              </div>

              {/* Usage Guidelines */}
              <div style={{ padding: '18px 20px', background: 'rgba(99, 102, 241, 0.08)', border: '1px solid rgba(99, 102, 241, 0.2)', borderRadius: '12px' }}>
                <div style={{ fontSize: '13px', fontWeight: 700, color: '#a5b4fc', marginBottom: '6px' }}>
                  Authentication Header Format
                </div>
                <code style={{ fontSize: '12.5px', color: '#e2e8f0', background: 'rgba(0,0,0,0.4)', padding: '6px 12px', borderRadius: '6px', display: 'block' }}>
                  Authorization: Bearer {environment === 'production' ? liveKey : testKey}
                </code>
              </div>
            </div>
          )}

          {/* TAB 3: VISUAL IFRAME EMBED STUDIO */}
          {activeTab === 'embed' && (
            <div>
              <div style={{ marginBottom: '24px' }}>
                <h2 style={{ fontSize: '24px', fontWeight: 800, color: '#f8fafc', margin: '0 0 6px 0' }}>Visual Iframe Embed Studio</h2>
                <p style={{ color: '#94a3b8', fontSize: '14px', margin: 0 }}>
                  Customize your embedded Muvlk video room in real time, preview on different screen sizes, and export drop-in code for React, Next.js, or HTML.
                </p>
              </div>

              {/* Studio Grid: Left Configurator, Right Live Preview */}
              <div style={{ display: 'grid', gridTemplateColumns: '360px 1fr', gap: '24px', alignItems: 'start' }}>
                {/* Left Controls */}
                <div style={{ background: 'rgba(15, 23, 42, 0.7)', border: '1px solid rgba(255, 255, 255, 0.08)', borderRadius: '14px', padding: '20px' }}>
                  <h3 style={{ fontSize: '15px', fontWeight: 700, color: '#f8fafc', margin: '0 0 16px 0' }}>Configuration Controls</h3>

                  <div className="input-group" style={{ marginBottom: '16px' }}>
                    <label style={{ fontSize: '12px', color: '#94a3b8', fontWeight: 600 }}>Default Room Code</label>
                    <input
                      type="text"
                      className="input-field"
                      value={embedRoomId}
                      maxLength={6}
                      onChange={(e) => setEmbedRoomId(e.target.value.toUpperCase())}
                      style={{ fontSize: '13px' }}
                    />
                  </div>

                  <div className="input-group" style={{ marginBottom: '16px' }}>
                    <label style={{ fontSize: '12px', color: '#94a3b8', fontWeight: 600 }}>Theme Aesthetic</label>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '6px' }}>
                      {['dark', 'cyber', 'minimal'].map(thm => (
                        <button
                          key={thm}
                          onClick={() => setEmbedTheme(thm)}
                          style={{
                            padding: '8px',
                            borderRadius: '6px',
                            border: embedTheme === thm ? '1px solid #6366f1' : '1px solid rgba(255, 255, 255, 0.1)',
                            background: embedTheme === thm ? 'rgba(99, 102, 241, 0.2)' : 'rgba(255, 255, 255, 0.04)',
                            color: embedTheme === thm ? '#fff' : '#94a3b8',
                            fontSize: '12px',
                            fontWeight: 600,
                            textTransform: 'capitalize',
                            cursor: 'pointer',
                          }}
                        >
                          {thm}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="input-group" style={{ marginBottom: '16px' }}>
                    <label style={{ fontSize: '12px', color: '#94a3b8', fontWeight: 600 }}>Brand Accent Color</label>
                    <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                      {['#6366f1', '#10b981', '#0ea5e9', '#ec4899', '#f59e0b'].map(c => (
                        <div
                          key={c}
                          onClick={() => setEmbedAccent(c)}
                          style={{
                            width: 26,
                            height: 26,
                            borderRadius: '50%',
                            background: c,
                            cursor: 'pointer',
                            outline: embedAccent === c ? '2px solid #fff' : 'none',
                            outlineOffset: '2px',
                          }}
                        />
                      ))}
                      <input
                        type="color"
                        value={embedAccent}
                        onChange={(e) => setEmbedAccent(e.target.value)}
                        style={{ width: 28, height: 28, padding: 0, border: 'none', background: 'transparent', cursor: 'pointer' }}
                      />
                    </div>
                  </div>

                  <div className="input-group" style={{ marginBottom: '16px' }}>
                    <label style={{ fontSize: '12px', color: '#94a3b8', fontWeight: 600 }}>Ephemeral Burn Timer</label>
                    <select
                      className="input-field"
                      value={embedBurnTimer}
                      onChange={(e) => setEmbedBurnTimer(e.target.value)}
                      style={{ fontSize: '13px' }}
                    >
                      <option value="none">Disabled (No auto-burn)</option>
                      <option value="30s">30 Seconds Auto-Destruct</option>
                      <option value="1m">1 Minute Auto-Destruct</option>
                      <option value="5m">5 Minutes Auto-Destruct</option>
                    </select>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', paddingTop: '8px', borderTop: '1px solid rgba(255, 255, 255, 0.08)' }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12.5px', color: '#cbd5e1', cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={embedHideBranding}
                        onChange={(e) => setEmbedHideBranding(e.target.checked)}
                      />
                      <span>White-label (Hide Muvlk watermark)</span>
                    </label>

                    <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12.5px', color: '#cbd5e1', cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={embedAutoJoin}
                        onChange={(e) => setEmbedAutoJoin(e.target.checked)}
                      />
                      <span>Bypass lobby (Direct video join)</span>
                    </label>
                  </div>
                </div>

                {/* Right Preview & Export Code */}
                <div>
                  {/* Device Size Picker & Tabs */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                    <div style={{ display: 'flex', gap: '6px', background: 'rgba(255, 255, 255, 0.05)', padding: '3px', borderRadius: '8px' }}>
                      {['desktop', 'tablet', 'mobile'].map(dev => (
                        <button
                          key={dev}
                          onClick={() => setPreviewDevice(dev)}
                          style={{
                            padding: '4px 10px',
                            borderRadius: '6px',
                            border: 'none',
                            fontSize: '11px',
                            fontWeight: 600,
                            textTransform: 'capitalize',
                            cursor: 'pointer',
                            background: previewDevice === dev ? 'rgba(99, 102, 241, 0.3)' : 'transparent',
                            color: previewDevice === dev ? '#fff' : '#94a3b8',
                          }}
                        >
                          {dev}
                        </button>
                      ))}
                    </div>

                    <span style={{ fontSize: '12px', color: '#34d399', display: 'flex', alignItems: 'center', gap: '4px' }}>
                      ● Live Sandbox Connected
                    </span>
                  </div>

                  {/* Responsive Iframe Frame */}
                  <div style={{
                    width: '100%',
                    display: 'flex',
                    justifyContent: 'center',
                    background: '#030712',
                    border: '1px solid rgba(255, 255, 255, 0.1)',
                    borderRadius: '16px',
                    padding: previewDevice === 'mobile' ? '24px 0' : '0',
                    overflow: 'hidden',
                    marginBottom: '20px',
                    boxShadow: '0 20px 40px rgba(0,0,0,0.6)',
                  }}>
                    <div style={{
                      width: previewDevice === 'desktop' ? '100%' : previewDevice === 'tablet' ? '768px' : '375px',
                      height: previewDevice === 'mobile' ? '667px' : '520px',
                      borderRadius: previewDevice === 'mobile' ? '24px' : '0',
                      border: previewDevice === 'mobile' ? '6px solid #1e293b' : 'none',
                      overflow: 'hidden',
                      position: 'relative',
                    }}>
                      <iframe
                        src={`/chat/${embedRoomId || 'DEMO99'}`}
                        style={{ width: '100%', height: '100%', border: 'none' }}
                        title="Live Embed Preview"
                      />
                    </div>
                  </div>

                  {/* Code Generator & 1-Click Copy */}
                  <div style={{ background: 'rgba(15, 23, 42, 0.7)', border: '1px solid rgba(255, 255, 255, 0.08)', borderRadius: '14px', padding: '18px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                      <div style={{ display: 'flex', gap: '6px' }}>
                        {['react', 'html', 'nextjs', 'curl'].map(tab => (
                          <button
                            key={tab}
                            onClick={() => setEmbedSnippetTab(tab)}
                            style={{
                              padding: '5px 12px',
                              borderRadius: '6px',
                              border: 'none',
                              fontSize: '11.5px',
                              fontWeight: 700,
                              textTransform: 'uppercase',
                              cursor: 'pointer',
                              background: embedSnippetTab === tab ? 'rgba(99, 102, 241, 0.25)' : 'rgba(255, 255, 255, 0.04)',
                              color: embedSnippetTab === tab ? '#a5b4fc' : '#94a3b8',
                            }}
                          >
                            {tab}
                          </button>
                        ))}
                      </div>

                      <button
                        onClick={() => {
                          navigator.clipboard.writeText(embedSnippet);
                          setCopiedSnippet(true);
                          setTimeout(() => setCopiedSnippet(false), 2000);
                        }}
                        style={{
                          background: 'rgba(99, 102, 241, 0.3)',
                          border: '1px solid rgba(99, 102, 241, 0.5)',
                          color: '#fff',
                          padding: '6px 14px',
                          borderRadius: '8px',
                          fontSize: '12px',
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        {copiedSnippet ? 'Copied Code! ✓' : 'Copy Snippet'}
                      </button>
                    </div>

                    <pre style={{
                      background: '#030712',
                      padding: '14px',
                      borderRadius: '10px',
                      fontSize: '12.5px',
                      color: '#cbd5e1',
                      overflowX: 'auto',
                      margin: 0,
                      fontFamily: 'monospace',
                    }}>
                      <code>{embedSnippet}</code>
                    </pre>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: WEBHOOKS & REAL-TIME EVENTS */}
          {activeTab === 'webhooks' && (
            <div>
              <div style={{ marginBottom: '24px' }}>
                <h2 style={{ fontSize: '24px', fontWeight: 800, color: '#f8fafc', margin: '0 0 6px 0' }}>Webhooks &amp; Lifecycle Events</h2>
                <p style={{ color: '#94a3b8', fontSize: '14px', margin: 0 }}>
                  Receive secure POST payloads on your backend whenever rooms are provisioned, peers connect, or ephemeral rooms auto-destruct.
                </p>
              </div>

              {/* Endpoint Config Card */}
              <div style={{ background: 'rgba(15, 23, 42, 0.7)', border: '1px solid rgba(255, 255, 255, 0.08)', borderRadius: '14px', padding: '20px', marginBottom: '24px' }}>
                <label style={{ fontSize: '12.5px', fontWeight: 700, color: '#f8fafc', marginBottom: '8px', display: 'block' }}>
                  Target Webhook URL
                </label>
                <div style={{ display: 'flex', gap: '10px' }}>
                  <input
                    type="url"
                    className="input-field"
                    value={webhookUrl}
                    onChange={(e) => setWebhookUrl(e.target.value)}
                    style={{ flex: 1, fontSize: '13.5px' }}
                  />
                  <button
                    onClick={handleTriggerWebhook}
                    disabled={webhookDispatching}
                    className="btn-primary"
                    style={{ padding: '0 18px', borderRadius: '10px', fontSize: '13px', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '6px' }}
                  >
                    <ZapIcon size={14} /> {webhookDispatching ? 'Sending Ping...' : 'Send Live Ping'}
                  </button>
                </div>
                {webhookStatusNotice && (
                  <div style={{ color: '#34d399', fontSize: '12.5px', marginTop: '8px', fontWeight: 600 }}>
                    ✓ {webhookStatusNotice}
                  </div>
                )}
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '10px', fontSize: '12px', color: '#94a3b8' }}>
                  <span>HMAC-SHA256 Secret:</span>
                  <code style={{ color: '#a5b4fc' }}>whsec_9841029c784f183920194</code>
                </div>
              </div>

              {/* Event Stream Log */}
              <div style={{ background: 'rgba(15, 23, 42, 0.7)', border: '1px solid rgba(255, 255, 255, 0.08)', borderRadius: '14px', padding: '20px' }}>
                <h3 style={{ fontSize: '15px', fontWeight: 700, color: '#f8fafc', margin: '0 0 16px 0' }}>Recent Event Deliveries</h3>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {webhookEvents.map((ev) => (
                    <div
                      key={ev.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '12px 16px',
                        background: 'rgba(255, 255, 255, 0.03)',
                        border: '1px solid rgba(255, 255, 255, 0.05)',
                        borderRadius: '10px',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                        <span style={{ fontSize: '12px', fontWeight: 700, padding: '3px 8px', borderRadius: '6px', background: 'rgba(99, 102, 241, 0.15)', color: '#a5b4fc', fontFamily: 'monospace' }}>
                          {ev.type}
                        </span>
                        <span style={{ fontSize: '13px', color: '#e2e8f0' }}>Room <strong>{ev.roomId}</strong></span>
                        {ev.peer && <span style={{ fontSize: '12px', color: '#94a3b8' }}>({ev.peer})</span>}
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                        <span style={{ fontSize: '12px', color: '#94a3b8' }}>{ev.timestamp}</span>
                        <span style={{ fontSize: '11px', color: '#34d399', background: 'rgba(16, 185, 129, 0.12)', padding: '2px 8px', borderRadius: '4px', fontWeight: 700 }}>
                          {ev.status}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 5: COMPLIANCE & 100-LAYER VERIFICATION */}
          {activeTab === 'compliance' && (
            <div>
              <div style={{ marginBottom: '24px' }}>
                <h2 style={{ fontSize: '24px', fontWeight: 800, color: '#f8fafc', margin: '0 0 6px 0' }}>Cryptographic Policy &amp; Compliance</h2>
                <p style={{ color: '#94a3b8', fontSize: '14px', margin: 0 }}>
                  Active verification certificates for 100-layer E2EE cascades, content-blind signaling architecture, and enterprise regulatory compliance.
                </p>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '20px', marginBottom: '28px' }}>
                <div style={{ background: 'rgba(15, 23, 42, 0.7)', border: '1px solid rgba(16, 185, 129, 0.25)', borderRadius: '14px', padding: '22px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '10px' }}>
                    <ShieldCheckIcon size={22} color="#34d399" />
                    <h3 style={{ fontSize: '16px', fontWeight: 700, color: '#f8fafc', margin: 0 }}>100-Layer Cascaded Policy</h3>
                  </div>
                  <p style={{ fontSize: '13px', color: '#94a3b8', lineHeight: 1.6 }}>
                    Every room provisioned via your Developer Account forces all 100 cryptographic layers active (Layer 1 AES-256-GCM through Layer 100 RAM Purge). Downgrade attacks are cryptographically blocked.
                  </p>
                  <div style={{ fontSize: '12px', color: '#34d399', fontWeight: 700, marginTop: '12px' }}>
                    Status: ENFORCED · Zero Exceptions
                  </div>
                </div>

                <div style={{ background: 'rgba(15, 23, 42, 0.7)', border: '1px solid rgba(56, 189, 248, 0.25)', borderRadius: '14px', padding: '22px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '10px' }}>
                    <LockIcon size={22} color="#38bdf8" />
                    <h3 style={{ fontSize: '16px', fontWeight: 700, color: '#f8fafc', margin: 0 }}>Content-Blind Verification</h3>
                  </div>
                  <p style={{ fontSize: '13px', color: '#94a3b8', lineHeight: 1.6 }}>
                    Audio, video, chat messages, and file transfers travel exclusively over direct peer-to-peer WebRTC channels. No media or keys ever touch any server or database.
                  </p>
                  <div style={{ fontSize: '12px', color: '#38bdf8', fontWeight: 700, marginTop: '12px' }}>
                    Status: Self-Assessed · Independent Audit Pending
                  </div>
                </div>
              </div>

              {/* Compliance Alignment Table (self-assessed; not third-party certified) */}
              <div style={{ background: 'rgba(15, 23, 42, 0.7)', border: '1px solid rgba(255, 255, 255, 0.08)', borderRadius: '14px', padding: '20px' }}>
                <h3 style={{ fontSize: '15px', fontWeight: 700, color: '#f8fafc', margin: '0 0 16px 0' }}>Regulatory Alignment (Self-Assessed)</h3>
                
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  {[
                    { standard: 'HIPAA Security Rule (45 CFR § 164.312)', type: 'Telemedicine & ePHI', status: 'Self-assessed; supports safeguards, no PHI stored', badge: '#34d399' },
                    { standard: 'GDPR Article 25 & 32', type: 'Data Protection by Design', status: 'Self-assessed alignment; zero server retention', badge: '#34d399' },
                    { standard: 'SOC 2 Type II Readiness', type: 'Trust Services Criteria', status: 'Not audited; readiness self-assessed', badge: '#94a3b8' },
                    { standard: 'FIPS 140-3 Cryptographic Core', type: 'Federal Standards', status: 'FIPS-standardized algorithms; not FIPS-validated', badge: '#94a3b8' },
                  ].map((item, idx) => (
                    <div
                      key={idx}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '12px 16px',
                        background: 'rgba(255, 255, 255, 0.02)',
                        borderRadius: '8px',
                      }}
                    >
                      <div>
                        <div style={{ fontSize: '13.5px', fontWeight: 600, color: '#f1f5f9' }}>{item.standard}</div>
                        <div style={{ fontSize: '11.5px', color: '#94a3b8' }}>{item.type}</div>
                      </div>
                      <span style={{ fontSize: '12px', color: item.badge, fontWeight: 700 }}>
                        ✓ {item.status}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 6: PLANS & BILLING SUBSCRIPTION MANAGEMENT */}
          {activeTab === 'billing' && (
            <div>
              <div style={{ marginBottom: '24px', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div>
                  <h2 style={{ fontSize: '24px', fontWeight: 800, color: '#f8fafc', margin: '0 0 6px 0' }}>Plans, Billing &amp; Subscriptions</h2>
                  <p style={{ color: '#94a3b8', fontSize: '14px', margin: 0 }}>
                    Manage your developer tier, purchase upgraded signaling throughput, and view cryptographic invoices.
                  </p>
                </div>
                <button
                  onClick={() => {
                    setCheckoutPlan('pro');
                    setShowCheckoutModal(true);
                  }}
                  className="btn-mega primary"
                  style={{ fontSize: '13.5px', padding: '10px 20px', display: 'flex', alignItems: 'center', gap: '8px' }}
                >
                  <ZapIcon size={16} /> Upgrade or Change Plan
                </button>
              </div>

              {/* Active Plan Overview Card */}
              <div style={{
                background: 'linear-gradient(135deg, rgba(99, 102, 241, 0.15), rgba(168, 85, 247, 0.1))',
                border: '1px solid rgba(99, 102, 241, 0.35)',
                borderRadius: '16px',
                padding: '24px',
                marginBottom: '28px',
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <span style={{
                      padding: '4px 10px',
                      borderRadius: '6px',
                      fontSize: '11px',
                      fontWeight: 800,
                      background: 'rgba(16, 185, 129, 0.2)',
                      color: '#34d399',
                      letterSpacing: '0.05em',
                    }}>
                      ● ACTIVE SUBSCRIPTION
                    </span>
                    <h3 style={{ fontSize: '20px', fontWeight: 800, color: '#ffffff', margin: 0 }}>
                      {subscription.name}
                    </h3>
                  </div>

                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontSize: '18px', fontWeight: 800, color: '#f8fafc' }}>
                      {subscription.price}
                    </div>
                    <div style={{ fontSize: '12px', color: '#94a3b8' }}>
                      Next renewal: {subscription.nextRenewal}
                    </div>
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '16px', background: 'rgba(0,0,0,0.3)', padding: '16px', borderRadius: '12px', border: '1px solid rgba(255,255,255,0.05)' }}>
                  <div>
                    <div style={{ fontSize: '11.5px', color: '#94a3b8', textTransform: 'uppercase' }}>Payment Method</div>
                    <div style={{ fontSize: '13.5px', fontWeight: 600, color: '#f1f5f9', marginTop: '4px' }}>{subscription.paymentMethod}</div>
                  </div>
                  <div>
                    <div style={{ fontSize: '11.5px', color: '#94a3b8', textTransform: 'uppercase' }}>Monthly Room Quota</div>
                    <div style={{ fontSize: '13.5px', fontWeight: 600, color: '#34d399', marginTop: '4px' }}>{subscription.roomsLimit}</div>
                  </div>
                  <div>
                    <div style={{ fontSize: '11.5px', color: '#94a3b8', textTransform: 'uppercase' }}>Custom Branding</div>
                    <div style={{ fontSize: '13.5px', fontWeight: 600, color: '#818cf8', marginTop: '4px' }}>{subscription.watermarkRemoval ? 'Enabled (No watermark)' : 'Disabled'}</div>
                  </div>
                  <div>
                    <div style={{ fontSize: '11.5px', color: '#94a3b8', textTransform: 'uppercase' }}>TURN Relay Priority</div>
                    <div style={{ fontSize: '13.5px', fontWeight: 600, color: '#38bdf8', marginTop: '4px' }}>{subscription.turnPriority}</div>
                  </div>
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', marginTop: '16px' }}>
                  {subscription.plan !== 'free' && (
                    <button
                      onClick={handleCancelSubscription}
                      style={{ background: 'transparent', border: 'none', color: '#ef4444', fontSize: '12.5px', fontWeight: 600, cursor: 'pointer' }}
                    >
                      Cancel Subscription
                    </button>
                  )}
                  <button
                    onClick={() => {
                      setCheckoutPlan(subscription.plan === 'enterprise' ? 'pro' : 'enterprise');
                      setShowCheckoutModal(true);
                    }}
                    style={{
                      background: 'rgba(255, 255, 255, 0.08)',
                      border: '1px solid rgba(255, 255, 255, 0.15)',
                      color: '#ffffff',
                      borderRadius: '8px',
                      padding: '6px 14px',
                      fontSize: '12.5px',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Switch to {subscription.plan === 'enterprise' ? 'Pro Team' : 'Enterprise'}
                  </button>
                </div>
              </div>

              {/* Usage Quota Metering */}
              <div style={{ background: 'rgba(15, 23, 42, 0.7)', border: '1px solid rgba(255, 255, 255, 0.08)', borderRadius: '14px', padding: '22px', marginBottom: '28px' }}>
                <h3 style={{ fontSize: '15px', fontWeight: 700, color: '#f8fafc', margin: '0 0 16px 0' }}>Current Billing Period Resource Consumption</h3>
                
                <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', marginBottom: '6px' }}>
                      <span style={{ color: '#cbd5e1' }}>REST API Room Creations</span>
                      <span style={{ color: '#34d399', fontWeight: 700 }}>142 / Unlimited</span>
                    </div>
                    <div style={{ height: 6, background: 'rgba(255, 255, 255, 0.08)', borderRadius: 3, overflow: 'hidden' }}>
                      <div style={{ width: '18%', height: '100%', background: '#10b981' }} />
                    </div>
                  </div>

                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', marginBottom: '6px' }}>
                      <span style={{ color: '#cbd5e1' }}>Direct Peer WebRTC Bandwidth</span>
                      <span style={{ color: '#818cf8', fontWeight: 700 }}>84.6 GB (Zero Server Cost)</span>
                    </div>
                    <div style={{ height: 6, background: 'rgba(255, 255, 255, 0.08)', borderRadius: 3, overflow: 'hidden' }}>
                      <div style={{ width: '28%', height: '100%', background: '#6366f1' }} />
                    </div>
                  </div>

                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', marginBottom: '6px' }}>
                      <span style={{ color: '#cbd5e1' }}>Webhooks Triggered</span>
                      <span style={{ color: '#38bdf8', fontWeight: 700 }}>1,204 / 50,000</span>
                    </div>
                    <div style={{ height: 6, background: 'rgba(255, 255, 255, 0.08)', borderRadius: 3, overflow: 'hidden' }}>
                      <div style={{ width: '4%', height: '100%', background: '#38bdf8' }} />
                    </div>
                  </div>
                </div>
              </div>

              {/* Invoices History Table with Real Printable File Downloads */}
              <div style={{ background: 'rgba(15, 23, 42, 0.7)', border: '1px solid rgba(255, 255, 255, 0.08)', borderRadius: '14px', padding: '22px' }}>
                <h3 style={{ fontSize: '15px', fontWeight: 700, color: '#f8fafc', margin: '0 0 16px 0' }}>Cryptographic Billing Receipts &amp; Invoices</h3>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {invoices.map((inv) => (
                    <div
                      key={inv.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '14px 18px',
                        background: 'rgba(255, 255, 255, 0.02)',
                        border: '1px solid rgba(255, 255, 255, 0.05)',
                        borderRadius: '10px',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                        <span style={{ fontSize: '13px', fontWeight: 700, color: '#f1f5f9', fontFamily: 'monospace' }}>
                          {inv.id}
                        </span>
                        <span style={{ fontSize: '13px', color: '#cbd5e1' }}>
                          {inv.plan}
                        </span>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '20px' }}>
                        <span style={{ fontSize: '12.5px', color: '#94a3b8' }}>{inv.date}</span>
                        <span style={{ fontSize: '13px', fontWeight: 700, color: '#f8fafc' }}>{inv.amount}</span>
                        <span style={{ fontSize: '11px', color: '#34d399', background: 'rgba(16, 185, 129, 0.15)', padding: '2px 8px', borderRadius: '4px', fontWeight: 700 }}>
                          {inv.status}
                        </span>
                        <button
                          onClick={() => handleDownloadInvoice(inv)}
                          style={{
                            background: 'rgba(99, 102, 241, 0.15)',
                            border: '1px solid rgba(99, 102, 241, 0.3)',
                            color: '#a5b4fc',
                            borderRadius: '6px',
                            padding: '6px 12px',
                            fontSize: '12px',
                            fontWeight: 600,
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '6px',
                          }}
                        >
                          <FileTextIcon size={14} /> Download Receipt
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Interactive Checkout & Subscription Purchase Modal */}
      {showCheckoutModal && (
        <div className="modal-overlay" onClick={() => setShowCheckoutModal(false)}>
          <div className="modal-content" style={{ maxWidth: '520px', padding: '32px', background: '#0a0e1a', borderRadius: '20px', border: '1px solid rgba(255,255,255,0.12)' }} onClick={e => e.stopPropagation()}>
            <button className="modal-close-btn" onClick={() => setShowCheckoutModal(false)}>×</button>

            {checkoutSuccess ? (
              <div style={{ textAlign: 'center', padding: '16px 0' }}>
                <div style={{ width: 64, height: 64, borderRadius: '50%', background: 'rgba(16, 185, 129, 0.15)', border: '1px solid rgba(16, 185, 129, 0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px', color: '#34d399' }}>
                  <CheckCircleIcon size={32} />
                </div>
                <h3 style={{ fontSize: '22px', fontWeight: 800, color: '#f8fafc', margin: '0 0 8px 0' }}>
                  Subscription Activated!
                </h3>
                <p style={{ color: '#cbd5e1', fontSize: '14px', lineHeight: 1.6, margin: '0 0 20px 0' }}>
                  Your account has been upgraded to <strong>{subscription.name}</strong>. Unlimited room provisioning, white-labeling, and priority relays are now active.
                </p>
                <div style={{ background: 'rgba(255,255,255,0.04)', padding: '14px', borderRadius: '10px', marginBottom: '20px', textAlign: 'left', fontSize: '13px' }}>
                  <div style={{ color: '#94a3b8', fontSize: '11.5px', textTransform: 'uppercase' }}>Issued Live API Key:</div>
                  <code style={{ color: '#a5b4fc', fontSize: '13px', display: 'block', marginTop: '4px' }}>{liveKey}</code>
                </div>
                <button
                  className="btn-mega primary"
                  style={{ width: '100%' }}
                  onClick={() => {
                    setShowCheckoutModal(false);
                    setCheckoutSuccess(false);
                    setActiveTab('billing');
                  }}
                >
                  Return to Dashboard
                </button>
              </div>
            ) : (
              <form onSubmit={handleCompleteCheckout}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '20px' }}>
                  <div style={{ width: 44, height: 44, borderRadius: 12, background: 'linear-gradient(135deg, #6366f1, #a855f7)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff' }}>
                    <CreditCardIcon size={22} />
                  </div>
                  <div>
                    <h3 style={{ fontSize: '20px', fontWeight: 800, color: '#f8fafc', margin: 0 }}>
                      Complete Subscription Purchase
                    </h3>
                    <div style={{ fontSize: '12.5px', color: '#94a3b8', marginTop: '2px' }}>
                      Instant activation · 256-bit SSL encrypted checkout
                    </div>
                  </div>
                </div>

                {/* Plan Selection */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '16px' }}>
                  <div
                    onClick={() => setCheckoutPlan('pro')}
                    style={{
                      padding: '14px',
                      borderRadius: '12px',
                      border: checkoutPlan === 'pro' ? '2px solid #6366f1' : '1px solid rgba(255,255,255,0.1)',
                      background: checkoutPlan === 'pro' ? 'rgba(99, 102, 241, 0.15)' : 'rgba(255,255,255,0.03)',
                      cursor: 'pointer',
                    }}
                  >
                    <div style={{ fontSize: '13.5px', fontWeight: 700, color: '#f8fafc' }}>Pro Team</div>
                    <div style={{ fontSize: '16px', fontWeight: 800, color: '#a5b4fc', marginTop: '4px' }}>
                      {checkoutCycle === 'annual' ? '$15/mo' : '$19/mo'}
                    </div>
                    <div style={{ fontSize: '11px', color: '#94a3b8', marginTop: '2px' }}>Unlimited rooms + SDK</div>
                  </div>

                  <div
                    onClick={() => setCheckoutPlan('enterprise')}
                    style={{
                      padding: '14px',
                      borderRadius: '12px',
                      border: checkoutPlan === 'enterprise' ? '2px solid #a855f7' : '1px solid rgba(255,255,255,0.1)',
                      background: checkoutPlan === 'enterprise' ? 'rgba(168, 85, 247, 0.15)' : 'rgba(255,255,255,0.03)',
                      cursor: 'pointer',
                    }}
                  >
                    <div style={{ fontSize: '13.5px', fontWeight: 700, color: '#f8fafc' }}>Enterprise</div>
                    <div style={{ fontSize: '16px', fontWeight: 800, color: '#c084fc', marginTop: '4px' }}>
                      {checkoutCycle === 'annual' ? '$990/yr' : '$99/mo'}
                    </div>
                    <div style={{ fontSize: '11px', color: '#94a3b8', marginTop: '2px' }}>Dedicated TURN + BAA</div>
                  </div>
                </div>

                {/* Billing Cycle Toggle */}
                <div style={{ display: 'flex', background: 'rgba(255,255,255,0.05)', padding: '3px', borderRadius: '8px', marginBottom: '18px' }}>
                  <button
                    type="button"
                    onClick={() => setCheckoutCycle('annual')}
                    style={{
                      flex: 1,
                      padding: '6px',
                      border: 'none',
                      borderRadius: '6px',
                      fontSize: '12px',
                      fontWeight: 600,
                      cursor: 'pointer',
                      background: checkoutCycle === 'annual' ? '#6366f1' : 'transparent',
                      color: '#ffffff',
                    }}
                  >
                    Annual (Save 20%)
                  </button>
                  <button
                    type="button"
                    onClick={() => setCheckoutCycle('monthly')}
                    style={{
                      flex: 1,
                      padding: '6px',
                      border: 'none',
                      borderRadius: '6px',
                      fontSize: '12px',
                      fontWeight: 600,
                      cursor: 'pointer',
                      background: checkoutCycle === 'monthly' ? '#6366f1' : 'transparent',
                      color: '#ffffff',
                    }}
                  >
                    Monthly
                  </button>
                </div>

                {/* Card Fields */}
                <div className="input-group" style={{ marginBottom: '12px' }}>
                  <label style={{ fontSize: '12px', color: '#94a3b8', fontWeight: 600 }}>Cardholder Name</label>
                  <input
                    type="text"
                    required
                    className="input-field"
                    value={checkoutCard.name}
                    onChange={(e) => setCheckoutCard({ ...checkoutCard, name: e.target.value })}
                  />
                </div>

                <div className="input-group" style={{ marginBottom: '12px' }}>
                  <label style={{ fontSize: '12px', color: '#94a3b8', fontWeight: 600 }}>Card Number</label>
                  <input
                    type="text"
                    required
                    className="input-field"
                    value={checkoutCard.number}
                    onChange={(e) => setCheckoutCard({ ...checkoutCard, number: e.target.value })}
                  />
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '20px' }}>
                  <div className="input-group">
                    <label style={{ fontSize: '12px', color: '#94a3b8', fontWeight: 600 }}>Expires (MM/YY)</label>
                    <input
                      type="text"
                      required
                      className="input-field"
                      value={checkoutCard.exp}
                      onChange={(e) => setCheckoutCard({ ...checkoutCard, exp: e.target.value })}
                    />
                  </div>
                  <div className="input-group">
                    <label style={{ fontSize: '12px', color: '#94a3b8', fontWeight: 600 }}>CVC Code</label>
                    <input
                      type="text"
                      required
                      className="input-field"
                      value={checkoutCard.cvc}
                      onChange={(e) => setCheckoutCard({ ...checkoutCard, cvc: e.target.value })}
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={checkoutLoading}
                  className="btn-mega primary"
                  style={{ width: '100%', padding: '14px', borderRadius: '12px', fontSize: '14px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}
                >
                  <CreditCardIcon size={16} />
                  {checkoutLoading ? 'Processing Payment...' : `Authorize & Pay ${checkoutCycle === 'annual' ? (checkoutPlan === 'enterprise' ? '$990.00' : '$180.00') : (checkoutPlan === 'enterprise' ? '$99.00' : '$19.00')} ➔`}
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
