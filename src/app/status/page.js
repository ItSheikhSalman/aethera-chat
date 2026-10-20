'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import ThreeScrollScene from '@/components/ThreeScrollScene';
import ThemeToggle from '@/components/ThemeToggle';
import {
  MuvlkLogo,
  ShieldCheckIcon,
  RefreshIcon,
  CheckCircleIcon,
  ZapIcon,
  GlobeIcon,
  CodeIcon,
  FileTextIcon,
  ChartIcon,
} from '@/components/Icons';
import { getIceConfig } from '@/lib/transport/iceConfig';
import { ConnectionMode } from '@/lib/transport/transportTypes';

// The same peer-connection flow shown on the landing page — reused here so the
// status page tells the same honest story about how a session is established.
const STEPS = [
  { n: '01', title: 'You', sub: 'Browser client opens a room' },
  { n: '02', title: 'Signaling', sub: 'Encrypted rendezvous only' },
  { n: '03', title: 'Discovery', sub: 'ICE candidate negotiation' },
  { n: '04', title: 'WebRTC', sub: 'Direct or relayed channel' },
  { n: '05', title: 'Handshake', sub: 'Post-quantum key exchange' },
  { n: '06', title: 'Connected', sub: 'End-to-end encrypted peer' },
];

// Where developers find the tools, docs and API — surfaced directly on status.
const DEV_RESOURCES = [
  { icon: FileTextIcon, tint: '139, 92, 246', title: 'API Documentation', desc: 'Full REST reference, iframe embed guide and copy-paste cURL / JS / Python / React snippets.', href: '/docs', cta: 'Open the docs' },
  { icon: ChartIcon, tint: '16, 185, 129', title: 'Developer Console', desc: 'Issue and revoke API keys, watch live telemetry, build iframe embeds and manage plans & billing.', href: '/console', cta: 'Open the console' },
  { icon: ZapIcon, tint: '56, 189, 248', title: 'Live API Tester', desc: 'Fire a real request at this server and get back a working room, URLs and a scannable QR code.', href: '/docs#live-tester', cta: 'Try it live' },
];

export default function StatusPage() {
  const [serverData, setServerData] = useState(null);
  const [realApiLatency, setRealApiLatency] = useState(null);
  const [realStunLatency, setRealStunLatency] = useState(null);
  const [clientInfo, setClientInfo] = useState(null);
  const [origin, setOrigin] = useState('');

  const [lastChecked, setLastChecked] = useState('Checking...');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [subscribeEmail, setSubscribeEmail] = useState('');
  const [subscribeStatus, setSubscribeStatus] = useState(null); // null | 'loading' | 'success' | 'error'
  const [subscribeMessage, setSubscribeMessage] = useState('');

  // Diagnostic runner state
  const [diagnosticRunning, setDiagnosticRunning] = useState(false);
  const [diagnosticStep, setDiagnosticStep] = useState(0); // 0 idle, 1 http, 2 stun, 3 hash, 4 complete
  const [diagnosticResults, setDiagnosticResults] = useState(null);

  // Measure real WebRTC STUN RTT via RTCPeerConnection ICE candidate gathering.
  // Resolves null (never a fabricated number) when it cannot be measured.
  const measureRealStunPing = useCallback(async () => {
    if (typeof window === 'undefined' || !window.RTCPeerConnection) return null;
    return new Promise((resolve) => {
      const startTime = performance.now();
      let resolved = false;
      const done = (val) => { if (!resolved) { resolved = true; resolve(val); } };
      try {
        const iceConfig = getIceConfig(ConnectionMode.DIRECT);
        const pc = new RTCPeerConnection(iceConfig);
        pc.createDataChannel('latency-probe');
        pc.onicecandidate = (event) => {
          if (event && event.candidate && !resolved) {
            const rtt = Math.round(performance.now() - startTime);
            try { pc.close(); } catch {}
            done(rtt);
          }
        };
        pc.createOffer().then(offer => pc.setLocalDescription(offer)).catch(() => {
          try { pc.close(); } catch {}
          done(null);
        });
        // Timed out: report unavailable rather than a fabricated RTT.
        setTimeout(() => {
          try { pc.close(); } catch {}
          done(null);
        }, 1500);
      } catch {
        done(null);
      }
    });
  }, []);

  // Real client-side CPU hash micro-benchmark (FNV-1a). This is a rough CPU
  // gauge only, NOT a measurement of the app's real client-side encryption.
  const measureHashBenchmark = useCallback(() => {
    const start = performance.now();
    let hash = 0x811c9dc5;
    for (let i = 0; i < 25000; i++) {
      hash = (hash ^ (i & 0xff)) * 0x01000193 >>> 0;
    }
    return Math.round((performance.now() - start) * 1000);
  }, []);

  // Fetch real status from backend API and take real client-side measurements.
  const fetchRealStatus = useCallback(async () => {
    try {
      const fetchStart = performance.now();
      const res = await fetch('/api/status', { cache: 'no-store' });
      const apiRtt = Math.round(performance.now() - fetchStart);
      setRealApiLatency(apiRtt);

      if (res.ok) {
        const data = await res.json();
        setServerData(data);
      }

      const stunRtt = await measureRealStunPing();
      setRealStunLatency(stunRtt); // may be null (unavailable)

      setLastChecked(new Date().toLocaleTimeString());
    } catch {
      setLastChecked(new Date().toLocaleTimeString());
    }
  }, [measureRealStunPing]);

  // Initial load
  useEffect(() => {
    fetchRealStatus();

    if (typeof window !== 'undefined') {
      setOrigin(window.location.origin);
      const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
      setClientInfo({
        online: navigator.onLine,
        downlink: conn?.downlink ? `${conn.downlink} Mbps` : 'Unknown',
        effectiveType: conn?.effectiveType ? conn.effectiveType.toUpperCase() : 'Unknown',
        hardwareConcurrency: navigator.hardwareConcurrency ? `${navigator.hardwareConcurrency} Cores` : 'Unknown',
        userAgent: navigator.userAgent.includes('Windows') ? 'Windows' : navigator.userAgent.includes('Mac') ? 'macOS' : navigator.userAgent.includes('Android') ? 'Android' : navigator.userAgent.includes('iPhone') ? 'iOS' : 'Linux',
      });

      const savedEmail = localStorage.getItem('muvlk_status_subscribed_email');
      if (savedEmail) {
        setSubscribeStatus('success');
        setSubscribeMessage(`Saved as ${savedEmail} (local demo only)`);
      }
    }

    // Live heartbeat every 10 seconds with REAL fetch + measurements
    const interval = setInterval(fetchRealStatus, 10000);
    return () => clearInterval(interval);
  }, [fetchRealStatus]);

  const handleManualRefresh = async () => {
    setIsRefreshing(true);
    await fetchRealStatus();
    setIsRefreshing(false);
  };

  // Run a real live diagnostic: HTTP round-trip, WebRTC STUN, and a client CPU benchmark.
  const runLiveDiagnostic = async () => {
    setDiagnosticRunning(true);
    setDiagnosticResults(null);
    setDiagnosticStep(1);

    const t0 = performance.now();
    try { await fetch('/api/status', { cache: 'no-store' }); } catch {}
    const httpLatency = Math.round(performance.now() - t0);
    setDiagnosticStep(2);

    const stunLatency = await measureRealStunPing();
    setDiagnosticStep(3);

    const hashUs = measureHashBenchmark();
    setDiagnosticStep(4);

    setDiagnosticResults({
      httpLatency: `${httpLatency} ms`,
      stunLatency: stunLatency != null ? `${stunLatency} ms` : 'Unavailable',
      hashBench: `${(hashUs / 1000).toFixed(2)} ms`,
    });

    setDiagnosticRunning(false);
  };

  // Subscribe (in-memory demo only — the server sends no emails)
  const handleSubscribe = async (e) => {
    e.preventDefault();
    if (!subscribeEmail.trim()) return;

    setSubscribeStatus('loading');
    try {
      const res = await fetch('/api/status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: subscribeEmail.trim() }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setSubscribeStatus('success');
        setSubscribeMessage(data.message || 'Saved (local demo only)');
        if (typeof window !== 'undefined') {
          localStorage.setItem('muvlk_status_subscribed_email', subscribeEmail.trim());
        }
      } else {
        setSubscribeStatus('error');
        setSubscribeMessage(data.error || 'Request failed. Please check your email.');
      }
    } catch {
      setSubscribeStatus('error');
      setSubscribeMessage('Unable to reach the server. Please try again.');
    }
  };

  const stunDisplay = realStunLatency != null
    ? `${realStunLatency} ms`
    : (lastChecked === 'Checking...' ? 'Measuring...' : 'Unavailable');

  const fallbackServices = [
    { id: 'rest_api', name: 'Muvlk REST API (this server instance)', status: 'Operational', detail: 'Connecting...', description: 'Room lifecycle, signaling and status endpoints served by this Node process.' },
    { id: 'ephemeral_discovery', name: 'Ephemeral Peer Discovery (in-RAM presence registry)', status: 'Operational', detail: 'Connecting...', description: 'RAM-only presence heartbeat registry; nothing is persisted and it is cleared on restart.' },
    { id: 'blind_signaling', name: 'Content-Blind Encrypted Signaling', status: 'Operational', detail: 'Served by this instance', description: 'Signaling envelopes are brokered for rendezvous without inspecting message contents.' },
    { id: 'post_quantum_lattice', name: 'Post-Quantum Key Encapsulation (ML-KEM-768, FIPS 203)', status: 'Client capability', detail: 'Runs in the browser', description: 'Lattice-based key encapsulation performed client-side; not a server-monitored service.' },
    { id: 'layered_encryption', name: 'Layered Client-Side Encryption', status: 'Client capability', detail: 'Runs in the browser', description: 'Multi-stage key derivation and message encryption performed entirely on the client.' },
    { id: 'webrtc_mesh', name: 'WebRTC Mesh (peer-to-peer)', status: 'Client capability', detail: 'Established directly between peers', description: 'Peer-to-peer data and media sessions negotiated between clients; not routed through this server.' },
    { id: 'stun_turn', name: 'STUN / TURN (external relays)', status: 'Not monitored', detail: 'External dependency', description: 'NAT traversal via third-party STUN/TURN servers; their availability is not measured here.' },
  ];
  const services = serverData?.services || fallbackServices;
  const statusColorFor = (s) => s === 'Operational' ? 'var(--accent-light)' : s === 'Client capability' ? 'var(--primary-light)' : 'var(--text-secondary)';

  const onCardMove = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty('--mx', `${e.clientX - r.left}px`);
    e.currentTarget.style.setProperty('--my', `${e.clientY - r.top}px`);
  };

  const reveal = {
    initial: { opacity: 0, y: 30 },
    whileInView: { opacity: 1, y: 0 },
    viewport: { once: true, margin: '-60px' },
    transition: { duration: 0.6, ease: [0.16, 1, 0.3, 1] },
  };

  return (
    <div className="mv-landing app-container" style={{ display: 'block', overflowY: 'auto', height: '100dvh', position: 'relative' }}>
      <ThreeScrollScene />
      <div className="mv-aurora" aria-hidden />
      <div className="mv-grid-overlay" aria-hidden />

      {/* ============ NAVBAR ============ */}
      <header className="mv-nav-wrap">
        <nav className="mv-nav" aria-label="Status navigation">
          <Link href="/" className="mv-brand">
            <span className="mv-brand-logo"><MuvlkLogo size={20} /></span>
            <span className="mv-brand-name">MUVLK</span>
          </Link>
          <div className="mv-nav-links">
            <Link href="/#features">Features</Link>
            <Link href="/docs">Docs</Link>
            <Link href="/console">Console</Link>
            <span className="mv-nav-status"><span className="mv-pulse-dot" /> Status</span>
          </div>
          <div className="mv-nav-actions">
            <ThemeToggle />
            <button className="mv-btn mv-btn-ghost mv-st-diag-btn" onClick={runLiveDiagnostic}>
              <ZapIcon size={15} /> Run Diagnostic
            </button>
            <button className="mv-btn mv-btn-glass" onClick={handleManualRefresh} style={{ padding: '9px 16px' }}>
              <RefreshIcon size={15} className={isRefreshing ? 'spin' : ''} /> {isRefreshing ? 'Measuring…' : 'Refresh'}
            </button>
            <Link href="/" className="mv-btn mv-btn-primary" style={{ padding: '9px 18px' }}>Launch App</Link>
          </div>
        </nav>
      </header>

      <main className="mv-main">
        {/* ============ STATUS HERO ============ */}
        <section className="mv-section" style={{ paddingTop: '52px', paddingBottom: '40px' }}>
          <motion.div className="mv-head" style={{ marginBottom: 34 }}
            initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }}>
            <span className="mv-eyebrow"><span className="mv-pulse-dot" style={{ marginRight: 6 }} /> Live System Status</span>
            <h1 className="mv-h2" style={{ fontSize: 'clamp(2rem, 5vw, 3.2rem)' }}>This instance is online</h1>
            <p className="mv-sub">
              Everything below is measured live from your browser and this server instance. This is a
              single-instance, self-hosted deployment — there is no multi-region monitoring and no historical
              uptime database, so no global uptime percentage is shown. Messages are end-to-end encrypted on
              the client and are never recorded or retained by the server.
            </p>
          </motion.div>

          {/* Live peer banner */}
          <motion.div className="mv-st-banner" {...reveal}>
            <div className="mv-st-banner-live">
              <span className="mv-st-online-dot" />
              <div>
                <div className="mv-st-banner-count">{serverData?.telemetry ? serverData.telemetry.activePeers : '—'}</div>
                <div className="mv-st-banner-label">live peers in {serverData?.telemetry?.activeRooms ?? 0} room(s)</div>
              </div>
            </div>
            <div className="mv-st-banner-meta">
              <span>Last checked: <strong>{lastChecked}</strong></span>
              <span className="mv-st-banner-note">Values that cannot be measured are shown as “Unavailable”, never estimated.</span>
            </div>
          </motion.div>

          {/* ============ LIVE TELEMETRY METRICS ============ */}
          <div className="mv-st-metrics">
            {[
              { icon: ZapIcon, color: 'var(--accent-light)', label: 'Measured WebRTC STUN RTT', value: stunDisplay, note: 'Real ICE probe from your browser' },
              { icon: RefreshIcon, color: 'var(--primary-light)', label: 'Measured API Latency', value: realApiLatency != null ? `${realApiLatency} ms` : 'Measuring…', note: 'Round-trip HTTP to /api/status' },
              { icon: ShieldCheckIcon, color: 'var(--info)', label: 'Server Heap / Uptime', value: serverData?.server ? `${serverData.server.heapUsedMB} MB · ${serverData.server.uptimeFormatted}` : 'Connecting…', note: serverData?.server ? `Node ${serverData.server.nodeVersion} · ${serverData.server.platform}` : 'Node · process' },
              { icon: GlobeIcon, color: 'var(--warning)', label: 'Client Network State', value: clientInfo ? `${clientInfo.effectiveType} · ${clientInfo.downlink}` : 'Detecting…', note: clientInfo ? `${clientInfo.userAgent} · ${clientInfo.hardwareConcurrency}` : 'Client' },
            ].map((m, i) => (
              <motion.div key={m.label} className="mv-card mv-st-metric" onMouseMove={onCardMove}
                initial={{ opacity: 0, y: 30 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: '-40px' }}
                transition={{ duration: 0.5, delay: i * 0.06, ease: [0.16, 1, 0.3, 1] }}>
                <span className="mv-card-spot" aria-hidden />
                <div className="mv-card-inner">
                  <div className="mv-st-metric-label"><m.icon size={14} color={m.color} /> {m.label}</div>
                  <div className="mv-st-metric-value" style={{ color: m.color }}>{m.value}</div>
                  <div className="mv-st-metric-note">{m.note}</div>
                </div>
              </motion.div>
            ))}
          </div>

          {/* Live Diagnostic result box */}
          {(diagnosticRunning || diagnosticResults) && (
            <motion.div className="mv-st-diag" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}>
              <div className="mv-st-diag-head">
                <span><ZapIcon size={17} color="var(--primary-light)" /> Live Diagnostic (measured from your browser)</span>
                <span style={{ color: diagnosticRunning ? 'var(--warning)' : 'var(--accent-light)' }}>
                  {diagnosticRunning ? '● Test in progress…' : '✓ Diagnostic complete'}
                </span>
              </div>
              {diagnosticRunning ? (
                <div className="mv-st-diag-step">
                  <span className="mv-spin" style={{ width: 14, height: 14 }} />
                  <span>Step {diagnosticStep}/4: {
                    diagnosticStep === 1 ? 'Measuring HTTP round-trip latency to this server…' :
                    diagnosticStep === 2 ? 'Probing WebRTC STUN NAT traversal (your connection)…' :
                    diagnosticStep === 3 ? 'Running a client CPU hash micro-benchmark (FNV-1a)…' :
                    'Aggregating measured results…'
                  }</span>
                </div>
              ) : diagnosticResults && (
                <div className="mv-st-diag-grid">
                  <div><span>HTTP round-trip</span><strong style={{ color: 'var(--accent-light)' }}>{diagnosticResults.httpLatency}</strong></div>
                  <div><span>WebRTC STUN RTT</span><strong style={{ color: 'var(--info)' }}>{diagnosticResults.stunLatency}</strong></div>
                  <div><span>CPU hash bench (FNV-1a)</span><strong style={{ color: 'var(--primary-light)' }}>{diagnosticResults.hashBench}</strong></div>
                </div>
              )}
            </motion.div>
          )}
        </section>

        {/* ============ CONNECTION FLOW ============ */}
        <section className="mv-section mv-section-alt">
          <div className="mv-head">
            <span className="mv-eyebrow">The flow</span>
            <h2 className="mv-h2">How a connection is established</h2>
            <p className="mv-sub">Signaling only helps two browsers find each other. Once connected, content is encrypted end-to-end directly between the peers.</p>
          </div>
          <div className="mv-flow">
            {STEPS.map((s, i) => (
              <motion.div key={s.n} className="mv-flow-item"
                initial={{ opacity: 0, y: 30 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: '-40px' }}
                transition={{ duration: 0.5, delay: i * 0.06, ease: [0.16, 1, 0.3, 1] }}>
                <div className="mv-flow-card">
                  <span className="mv-flow-num">{s.n}</span>
                  <div className="mv-flow-title">{s.title}</div>
                  <div className="mv-flow-sub">{s.sub}</div>
                </div>
                {i < STEPS.length - 1 && <span className="mv-flow-arrow" aria-hidden>→</span>}
              </motion.div>
            ))}
          </div>
        </section>

        {/* ============ DEVELOPER RESOURCES ============ */}
        <section id="developers" className="mv-section">
          <div className="mv-head">
            <span className="mv-eyebrow mv-eyebrow-purple">Developer tools</span>
            <h2 className="mv-h2">Where the tools, docs & API live</h2>
            <p className="mv-sub">MUVLK ships a real REST API and an embed SDK. Everything below is live on this instance — pick a starting point.</p>
          </div>
          <div className="mv-st-dev-grid">
            {DEV_RESOURCES.map((d, i) => (
              <motion.div key={d.title} className="mv-card mv-st-dev-card" onMouseMove={onCardMove}
                initial={{ opacity: 0, y: 34 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: '-40px' }}
                transition={{ duration: 0.55, delay: i * 0.07, ease: [0.16, 1, 0.3, 1] }}>
                <span className="mv-card-spot" aria-hidden />
                <div className="mv-card-inner">
                  <div className="mv-feat-icon" style={{ background: `rgba(${d.tint}, 0.12)`, color: `rgb(${d.tint})`, boxShadow: `0 0 30px rgba(${d.tint}, 0.18)` }}>
                    <d.icon size={22} />
                  </div>
                  <h3 className="mv-feat-title">{d.title}</h3>
                  <p className="mv-feat-desc">{d.desc}</p>
                  <span className="mv-dev-link" style={{ marginTop: 16 }}>{d.cta} <span aria-hidden>→</span></span>
                  <Link href={d.href} className="mv-dev-overlay" aria-label={d.cta} />
                </div>
              </motion.div>
            ))}
          </div>

          {/* Endpoint reference */}
          <motion.div className="mv-st-endpoints" {...reveal}>
            <div className="mv-st-endpoints-head">
              <CodeIcon size={16} color="var(--primary-light)" />
              <span>REST API — base URL <code>{origin || 'https://your-instance'}</code></span>
            </div>
            {[
              { m: 'POST', path: '/api/v1/rooms', desc: 'Create an encrypted room — returns roomId, host/room/embed URLs, QR code and a manageToken.', auth: 'API key optional' },
              { m: 'GET', path: '/api/v1/rooms?roomId=', desc: 'Inspect a room’s live status and active peers. Never returns the password.', auth: 'Public' },
              { m: 'DELETE', path: '/api/v1/rooms?roomId=', desc: 'Close a room. Requires the x-manage-token header returned at creation.', auth: 'Manage token' },
              { m: 'GET · POST · DELETE', path: '/api/v1/keys', desc: 'List, issue (shown once) and revoke API keys. Quota is enforced per plan.', auth: 'Account email' },
              { m: 'GET', path: '/api/v1/billing/plans', desc: 'List plans, payment providers and your current subscription.', auth: 'Account email' },
              { m: 'POST', path: '/api/v1/billing/checkout', desc: 'Start a Binance Pay checkout for a paid plan (honest 503 until credentials are configured).', auth: 'Account email' },
              { m: 'GET', path: '/api/status', desc: 'The live telemetry feed powering this page.', auth: 'Public' },
            ].map((e) => (
              <div key={e.path + e.m} className="mv-st-endpoint">
                <span className={`mv-st-method mv-st-method-${e.m.startsWith('POST') ? 'post' : e.m.startsWith('DELETE') ? 'del' : e.m.startsWith('GET') ? 'get' : 'multi'}`}>{e.m}</span>
                <code className="mv-st-endpoint-path">{e.path}</code>
                <span className="mv-st-endpoint-desc">{e.desc}</span>
                <span className="mv-st-endpoint-auth">{e.auth}</span>
              </div>
            ))}
            <div className="mv-st-endpoints-foot">
              <span>Authenticate a request by sending your key as <code>Authorization: Bearer muvlk_sk_…</code> — a verified key is upgraded to its plan tier; anything else stays on the Community tier. Manage keys and plans in the <Link href="/console">Console</Link>, or read the full guide in the <Link href="/docs">Docs</Link>.</span>
            </div>
          </motion.div>
        </section>

        {/* ============ CORE COMPONENTS ============ */}
        <section className="mv-section mv-section-alt">
          <div className="mv-head">
            <span className="mv-eyebrow">Components</span>
            <h2 className="mv-h2">Core components</h2>
            <p className="mv-sub">“Operational” means this server instance is currently serving that component. Client capabilities run in your browser; external dependencies are not monitored here.</p>
          </div>
          <motion.div className="mv-st-svc-list" {...reveal}>
            {services.map((service, index) => (
              <div key={service.id || index} className="mv-st-svc">
                <div className="mv-st-svc-main">
                  <ShieldCheckIcon size={18} color={statusColorFor(service.status)} />
                  <div>
                    <div className="mv-st-svc-name">{service.name}</div>
                    {service.description && <div className="mv-st-svc-desc">{service.description}</div>}
                  </div>
                </div>
                <div className="mv-st-svc-right">
                  {service.detail && <span className="mv-st-svc-detail">{service.detail}</span>}
                  <span className="mv-st-svc-pill" style={{ color: statusColorFor(service.status), borderColor: `${statusColorFor(service.status)}55` }}>
                    {service.status}
                  </span>
                </div>
              </div>
            ))}
          </motion.div>
        </section>

        {/* ============ CLIENT-SIDE CRYPTO SUBSYSTEMS ============ */}
        <section className="mv-section">
          <div className="mv-head">
            <span className="mv-eyebrow mv-eyebrow-purple">Client-side</span>
            <h2 className="mv-h2">Cryptographic subsystems</h2>
            <p className="mv-sub">Capabilities shipped in the app and run in your browser. These are code features, not live-monitored services, so no uptime is claimed.</p>
          </div>
          <div className="mv-st-crypto-grid">
            {[
              { name: 'Secure Vault', tag: 'CLIENT-SIDE', tone: 'violet', desc: 'Encrypted local container with Argon2id (m=64MiB, t=3) & XChaCha20-Poly1305.' },
              { name: 'Crypto-Agility', tag: 'CLIENT-SIDE', tone: 'violet', desc: 'Strict binary object versioning registry and algorithm lifecycle management.' },
              { name: 'Migration Engine', tag: 'CLIENT-SIDE', tone: 'violet', desc: 'Transactional atomic rollbacks and cryptographic object version migrator.' },
              { name: 'Tamper-Evident Audit', tag: 'CLIENT-SIDE', tone: 'violet', desc: 'SHA3-512 hash-chained audit log with ML-DSA-87 signatures.' },
              { name: 'Encrypted Backup', tag: 'CLIENT-SIDE', tone: 'violet', desc: 'Encrypted export/import package (MUVLK_BACKUP_V1) with Argon2id protection.' },
              { name: '3-of-5 Recovery', tag: 'CLIENT-SIDE', tone: 'violet', desc: 'Shamir 3-of-5 threshold recovery via MUVLK’s in-house constant-time GF(256) engine — leading coefficient forced non-zero, so the PVY-01-002 threshold-collapse defect is structurally impossible.' },
            ].map((c, i) => (
              <motion.div key={c.name} className="mv-card mv-st-crypto-card" onMouseMove={onCardMove}
                initial={{ opacity: 0, y: 28 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: '-40px' }}
                transition={{ duration: 0.5, delay: (i % 3) * 0.06, ease: [0.16, 1, 0.3, 1] }}>
                <span className="mv-card-spot" aria-hidden />
                <div className="mv-card-inner">
                  <div className="mv-st-crypto-top">
                    <span className="mv-feat-title" style={{ margin: 0, fontSize: '1.05rem' }}>{c.name}</span>
                    <span className={`mv-st-crypto-tag mv-st-tag-${c.tone}`}>{c.tag}</span>
                  </div>
                  <p className="mv-feat-desc" style={{ marginTop: 8 }}>{c.desc}</p>
                </div>
              </motion.div>
            ))}
          </div>
        </section>

        {/* ============ SUBSCRIBE (honest demo) ============ */}
        <section className="mv-section" style={{ paddingTop: 0 }}>
          <motion.div className="mv-st-subscribe" {...reveal}>
            <div style={{ maxWidth: 560 }}>
              <h3 className="mv-feat-title" style={{ marginBottom: 6 }}>Incident notifications (demo)</h3>
              <p className="mv-feat-desc">
                This is an in-memory demo: your address is stored in a list that resets when the server restarts, and
                no emails are sent. There is no incident-notification delivery yet.
              </p>
            </div>
            {subscribeStatus === 'success' ? (
              <div className="mv-st-sub-ok"><CheckCircleIcon size={18} /><span>{subscribeMessage || 'Saved (local demo only)'}</span></div>
            ) : (
              <form onSubmit={handleSubscribe} className="mv-st-sub-form">
                <input type="email" required placeholder="you@example.com" value={subscribeEmail}
                  onChange={(e) => setSubscribeEmail(e.target.value)} className="mv-input mv-st-sub-input" />
                <button type="submit" disabled={subscribeStatus === 'loading'} className="mv-btn mv-btn-primary">
                  {subscribeStatus === 'loading' ? 'Saving…' : 'Save (demo)'}
                </button>
              </form>
            )}
            {subscribeStatus === 'error' && <div className="mv-st-sub-err">{subscribeMessage}</div>}
          </motion.div>
        </section>
      </main>

      {/* ============ FOOTER ============ */}
      <footer className="mv-footer">
        <div className="mv-footer-bottom" style={{ justifyContent: 'center', gap: 16, flexWrap: 'wrap' }}>
          <span>&copy; 2026 MUVLK.</span>
          <Link href="/" style={{ color: 'var(--mv-dim)' }}>Home</Link>
          <Link href="/docs" style={{ color: 'var(--mv-dim)' }}>Docs</Link>
          <Link href="/console" style={{ color: 'var(--mv-dim)' }}>Console</Link>
          <span>Single-instance self-hosted deployment · metrics measured live.</span>
        </div>
      </footer>
    </div>
  );
}
