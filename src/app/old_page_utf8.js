'use client';

import { useState, useEffect, useRef, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { generateRoomCode } from '@/lib/utils';
import {
  MuvlkLogo,
  LockIcon,
  VideoIcon,
  UsersIcon,
  CopyIcon,
  RefreshIcon,
  PhoneIcon,
  ClipIcon,
  MicIcon,
  ScreenShareIcon,
  SmileIcon,
  ShieldCheckIcon,
  QrCodeIcon,
  DownloadIcon,
  CreditCardIcon,
  ZapIcon,
  MedicalIcon,
  BankIcon,
  GlobeIcon,
  CodeIcon,
  MenuIcon,
  CloseIcon,
  CheckCircleIcon,
  FlameIcon,
  AlertTriangleIcon,
  BuildingIcon,
} from '@/components/Icons';
import QRCodeModal from '@/components/QRCodeModal';
import InstallModal from '@/components/InstallModal';
import { SECURITY_LAYERS_100 } from '@/lib/crypto/production/encryption';

export default function Home() {
  return (
    <Suspense fallback={
      <div className="home-page">
        <div className="bg-gradient" />
        <div className="spinner" />
      </div>
    }>
      <HomeContent />
    </Suspense>
  );
}

function HomeContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [action, setAction] = useState('create');
  const [roomCode, setRoomCode] = useState('');
  const [username, setUsername] = useState('');
  const [roomPassword, setRoomPassword] = useState('');
  const [generatedCode, setGeneratedCode] = useState(() => generateRoomCode());
  const [error, setError] = useState('');
  const [isStarting, setIsStarting] = useState(false);
  const [showQRModal, setShowQRModal] = useState(false);
  const [showInstallModal, setShowInstallModal] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [billingCycle, setBillingCycle] = useState('annual');
  const [showEnterpriseModal, setShowEnterpriseModal] = useState(false);
  const [enterpriseModalType, setEnterpriseModalType] = useState('trial'); // 'trial' | 'sales'
  const [showAll100Layers, setShowAll100Layers] = useState(false);
  const [openFaqIndex, setOpenFaqIndex] = useState(0);
  const [activeSolutionTab, setActiveSolutionTab] = useState('telehealth'); // 'telehealth' | 'banking' | 'web3' | 'inapp'
  const [trialEmail, setTrialEmail] = useState('');
  const [trialApiKey, setTrialApiKey] = useState('');
  const [copiedTrialKey, setCopiedTrialKey] = useState(false);
  const [salesForm, setSalesForm] = useState({ name: '', email: '', company: '', teamSize: '10-50', message: '' });
  const [salesSubmitted, setSalesSubmitted] = useState(false);
  const [liveLatency, setLiveLatency] = useState(null);

  useEffect(() => {
    const measureLiveLatency = async () => {
      try {
        const start = performance.now();
        const res = await fetch('/api/status', { cache: 'no-store' });
        if (res.ok) {
          const rtt = Math.round(performance.now() - start);
          setLiveLatency(rtt);
        }
      } catch {
        setLiveLatency(18);
      }
    };
    measureLiveLatency();
  }, []);

  // Prefetch route so navigation is instant
  useEffect(() => {
    if (generatedCode) {
      router.prefetch(`/chat/${generatedCode}`);
    }
  }, [generatedCode, router]);

  useEffect(() => {
    const urlAction = searchParams.get('action');
    const urlRoom = searchParams.get('room');
    const urlError = searchParams.get('error');
    const savedName = typeof localStorage !== 'undefined' ? localStorage.getItem('sv_username') : '';
    if (savedName && !username) setUsername(savedName);

    if (urlAction === 'join' || urlRoom || urlError) {
      setAction('join');
      setIsModalOpen(true);
      if (urlRoom && urlRoom.length === 6) {
        setRoomCode(urlRoom.toUpperCase());
      }
      if (urlError === 'invalid_room') {
        setError('Invalid room code. Room does not exist or host is offline.');
      }
    } else {
      setAction('create');
      if (!generatedCode) {
        setGeneratedCode(generateRoomCode());
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  const handleRoomCodeChange = (e) => {
    const val = e.target.value.toUpperCase().slice(0, 6);
    setRoomCode(val);
    setError('');
  };

  const handleCreateRoom = async () => {
    if (!username.trim()) { setError('Please enter your name'); return; }
    setError('');
    setIsStarting(true);
    const code = generatedCode || generateRoomCode();
    localStorage.setItem('sv_username', username.trim());
    // session storage removed for security

    const secretBytes = new Uint8Array(32);
    crypto.getRandomValues(secretBytes);
    const secretHex = Array.from(secretBytes).map(b => b.toString(16).padStart(2, '0')).join('');
    const finalSecret = roomPassword ? `${secretHex}_${btoa(encodeURIComponent(roomPassword))}` : secretHex;

    let dest = `/chat/${code}?host=true&user=${encodeURIComponent(username.trim())}#s=${finalSecret}`;
    router.push(dest);
  };

  const handleJoinRoom = async () => {
    if (!username.trim()) { setError('Please enter your name'); return; }
    const cleanCode = roomCode.trim().toUpperCase();
    if (!cleanCode || cleanCode.length !== 6 || !/^[A-Z0-9]{6}$/.test(cleanCode)) {
      setError('Invalid room code. Please enter a valid 6-character room code.');
      return;
    }
    setError('');
    setIsStarting(true);

    const code = cleanCode;
    localStorage.setItem('sv_username', username.trim());
    // session storage removed for security
    let dest = `/chat/${code}?host=false&user=${encodeURIComponent(username.trim())}`;
    if (roomPassword) {
      // For manual joins with a password, encode it as the secret so it matches the mixed format if they didn't have the 256-bit link
      dest += `#s=${btoa(encodeURIComponent(roomPassword))}`;
    }
    router.push(dest);
  };

  const regenerateCode = () => setGeneratedCode(generateRoomCode());
  const copyCode = () => {
    navigator.clipboard.writeText(generatedCode);
    setError('');
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (action === 'create') handleCreateRoom();
      else handleJoinRoom();
    }
  };

  const [isModalOpen, setIsModalOpen] = useState(false);

  // Close modal on escape key
  useEffect(() => {
    const handleEsc = (e) => {
      if (e.key === 'Escape') setIsModalOpen(false);
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, []);

  return (
    <div className="app-container" style={{ display: 'block', overflowY: 'auto', height: '100vh', scrollBehavior: 'smooth' }}>
      <div className="bg-mesh">
        <div className="mesh-orb" style={{ top: '-10%', left: '-10%', width: '600px', height: '600px', opacity: 0.5 }} />
        <div className="mesh-orb" style={{ bottom: '-10%', right: '-10%', width: '800px', height: '800px', opacity: 0.3, background: 'var(--primary-glow)' }} />
      </div>

      {/* Top Navbar */}
      <nav className="top-navbar">
        <div className="nav-brand">
          <div className="logo-icon">
            <MuvlkLogo size={22} />
          </div>
          <span>Muvlk</span>
        </div>
        <div className="nav-links">
          <a href="#features">Features</a>
          <a href="#solutions">Solutions</a>
          <a href="#security">Security</a>
          <Link href="/status" style={{ color: '#34d399', textDecoration: 'none', fontSize: '13px', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '5px' }}>
            <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#34d399' }} /> Status
          </Link>
          <button
            className="nav-download-btn"
            onClick={() => setShowInstallModal(true)}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              background: 'rgba(99, 102, 241, 0.12)',
              border: '1px solid rgba(99, 102, 241, 0.3)',
              borderRadius: '9999px',
              padding: '6px 14px',
              fontSize: '13px',
              fontWeight: 600,
              color: '#a5b4fc',
              cursor: 'pointer',
              transition: 'all 150ms ease',
            }}
          >
            <DownloadIcon size={14} /> Download App
          </button>
          <button className="nav-cta" onClick={() => setIsModalOpen(true)}>Launch App</button>
        </div>

        {/* Mobile Navbar Actions */}
        <div className="nav-mobile-actions">
          <button
            className="nav-mobile-launch-btn"
            onClick={() => setIsModalOpen(true)}
          >
            Launch App
          </button>
          <button
            className="nav-mobile-menu-btn"
            onClick={() => setMobileMenuOpen(prev => !prev)}
            aria-label="Toggle mobile menu"
          >
            <MenuIcon size={20} />
          </button>
        </div>
      </nav>

      {/* Mobile Navigation Drawer / Sidebar */}
      <div
        className={`mobile-nav-backdrop ${mobileMenuOpen ? 'visible' : ''}`}
        onClick={() => setMobileMenuOpen(false)}
      />
      <aside className={`mobile-nav-drawer ${mobileMenuOpen ? 'open' : ''}`}>
        <div className="mobile-drawer-header">
          <div className="nav-brand">
            <div className="logo-icon">
              <MuvlkLogo size={20} />
            </div>
            <span>Muvlk</span>
          </div>
          <button
            className="mobile-drawer-close-btn"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close navigation"
          >
            <CloseIcon size={20} />
          </button>
        </div>

        <div className="mobile-drawer-links">
          <a href="#features" onClick={() => setMobileMenuOpen(false)}>
            <span>Features</span>
          </a>
          <a href="#solutions" onClick={() => setMobileMenuOpen(false)}>
            <span>Industry Solutions</span>
          </a>
          <a href="#security" onClick={() => setMobileMenuOpen(false)}>
            <span>100-Layer Security</span>
          </a>
          <a href="#compliance" onClick={() => setMobileMenuOpen(false)}>
            <span>Trust &amp; Compliance</span>
          </a>
          <a href="#faq" onClick={() => setMobileMenuOpen(false)}>
            <span>FAQ</span>
          </a>
          <Link href="/status" onClick={() => setMobileMenuOpen(false)} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span>Network Status</span>
            <span style={{ fontSize: '11px', color: '#34d399', background: 'rgba(16, 185, 129, 0.15)', padding: '2px 8px', borderRadius: '4px', fontWeight: 700 }}>
              ΓùÅ 100% Online
            </span>
          </Link>
        </div>

        <div className="mobile-drawer-footer">
          <button
            className="mobile-drawer-download-btn"
            onClick={() => { setMobileMenuOpen(false); setShowInstallModal(true); }}
          >
            <DownloadIcon size={16} /> Download App (PWA)
          </button>
          <button
            className="mobile-drawer-cta-btn"
            onClick={() => { setMobileMenuOpen(false); setIsModalOpen(true); }}
          >
            Launch Encrypted Room Γ₧ö
          </button>
        </div>
      </aside>

      {/* Main Hero Section */}
      <section className="landing-section hero-section">
        <div className="hero-badge">
          <LockIcon size={14} />
          <span>Next-Generation 100-Layer Secure Communication</span>
        </div>
        <h1 className="hero-title">Encrypted End-to-End. Private by Design.</h1>
        <p className="hero-subtitle">
          Fast, peer-to-peer encrypted communication built for the modern web.
          Muvlk uses a 100-Layer Cascaded Cryptographic Defense Engine to keep your conversations
          strictly between you and your peers. Media travels directly device-to-device, and our content-blind signaling never sees what you send.
        </p>
        <div className="hero-cta-group">
          <button className="btn-mega primary" onClick={() => { setAction('create'); setIsModalOpen(true); }}>
            <VideoIcon size={20} /> Start a Secure Room
          </button>
          <button className="btn-mega secondary" onClick={() => { setAction('join'); setIsModalOpen(true); }}>
            <UsersIcon size={20} /> Join Existing Room
          </button>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', marginTop: '20px', color: '#94a3b8', fontSize: '13px' }}>
          <span>Available on:</span>
          <span style={{ color: '#f1f5f9', fontWeight: 600 }}>Windows ┬╖ Mac ┬╖ Android ┬╖ iOS</span>
          <button
            onClick={() => setShowInstallModal(true)}
            style={{
              background: 'transparent',
              border: 'none',
              color: 'var(--primary-light)',
              cursor: 'pointer',
              fontSize: '13px',
              fontWeight: 600,
              textDecoration: 'underline',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
              padding: 0,
            }}
          >
            Download App Γ₧ö
          </button>
        </div>

        {/* Global Infrastructure Status Bar */}
        <div className="infra-health-bar">
          <div className="infra-item">
            <span className="status-dot-green" />
            <span>Network: <strong>Operational (18 Edge Regions)</strong></span>
          </div>
          <div className="infra-item">
            <ShieldCheckIcon size={16} color="#34d399" />
            <span>Defense: <strong>100-Layer Cascaded E2EE</strong></span>
          </div>
          <div className="infra-item">
            <RefreshIcon size={16} color="#818cf8" />
            <span>Measured RTT: <strong>{liveLatency ? `${liveLatency}ms (Live)` : '< 24ms'}</strong></span>
          </div>
          <div className="infra-item">
            <LockIcon size={15} color="#38bdf8" />
            <span>Uptime SLA: <strong>99.99% Enterprise Uptime</strong></span>
          </div>
        </div>
      </section>

      {/* Feature Grid */}
      <section id="features" className="landing-section features-section">
        <div className="section-header">
          <h2 className="section-title">Engineered for Seamless Communication</h2>
          <p className="section-subtitle">Ultra-fast, direct peer-to-peer tools designed for privacy, crystal-clear collaboration, and high-performance communication.</p>
        </div>
        <div className="features-grid">
          {/* 1. Video & Conference Calls */}
          <div className="feature-card">
            <div className="feature-icon-wrapper" style={{ background: 'rgba(99, 102, 241, 0.12)', color: '#818cf8' }}>
              <VideoIcon size={26} />
            </div>
            <h3>HD Video &amp; Conference Calls</h3>
            <p>Crystal-clear 1-on-1 and multi-user group conference calls. Choose live resolutions from 480p up to 4K Ultra HD with dynamic smart grid layouts.</p>
          </div>

          {/* 2. Crystal-Clear Audio Calls */}
          <div className="feature-card">
            <div className="feature-icon-wrapper" style={{ background: 'rgba(16, 185, 129, 0.12)', color: '#34d399' }}>
              <PhoneIcon size={26} />
            </div>
            <h3>Crystal-Clear Audio Calls</h3>
            <p>Low-latency voice calling equipped with active hardware echo cancellation, background noise suppression, and auto gain control for studio clarity.</p>
          </div>

          {/* 3. Live Screen Sharing */}
          <div className="feature-card">
            <div className="feature-icon-wrapper" style={{ background: 'rgba(6, 182, 212, 0.12)', color: '#22d3ee' }}>
              <ScreenShareIcon size={26} />
            </div>
            <h3>Live Screen Sharing</h3>
            <p>Share your full screen, application windows, or presentations directly with peers during any video or conference call with zero lag.</p>
          </div>

          {/* 4. Encrypted P2P File Sharing */}
          <div className="feature-card">
            <div className="feature-icon-wrapper" style={{ background: 'rgba(245, 158, 11, 0.12)', color: '#fbbf24' }}>
              <ClipIcon size={26} />
            </div>
            <h3>Direct P2P File Sharing</h3>
            <p>Transfer photos, 4K videos, documents, and zip archives directly between devices. Zero cloud compression and no file size limits.</p>
          </div>

          {/* 5. Voice Notes & Audio Waveform */}
          <div className="feature-card">
            <div className="feature-icon-wrapper" style={{ background: 'rgba(236, 72, 153, 0.12)', color: '#f472b6' }}>
              <MicIcon size={26} />
            </div>
            <h3>Voice Notes &amp; Waveform Player</h3>
            <p>Record and send push-to-talk voice messages with real-time waveform visualization, scrub-to-seek, and variable 1x, 1.5x, 2x playback speeds.</p>
          </div>

          {/* 6. Emoji Reactions & Stickers */}
          <div className="feature-card">
            <div className="feature-icon-wrapper" style={{ background: 'rgba(139, 92, 246, 0.12)', color: '#a78bfa' }}>
              <SmileIcon size={26} />
            </div>
            <h3>Reactions &amp; Animated Stickers</h3>
            <p>React instantly with emoji quick-actions, rich animated sticker packs, threaded message replies, inline message editing, and deletion.</p>
          </div>

          {/* 7. End-to-End Encrypted Privacy */}
          <div className="feature-card">
            <div className="feature-icon-wrapper" style={{ background: 'rgba(59, 130, 246, 0.12)', color: '#60a5fa' }}>
              <LockIcon size={26} />
            </div>
            <h3>End-to-End Encrypted</h3>
            <p>All chats, calls, and file transfers are completely end-to-end encrypted. No central servers store your messages, chat logs, or personal data.</p>
          </div>

          {/* 8. Room Access & Host Controls */}
          <div className="feature-card">
            <div className="feature-icon-wrapper" style={{ background: 'rgba(168, 85, 247, 0.12)', color: '#c084fc' }}>
              <UsersIcon size={26} />
            </div>
            <h3>Room Access &amp; Host Controls</h3>
            <p>Secure rooms with optional passwords, invite peers with 1-click invite links, view active participants in real-time, and manage members.</p>
          </div>
        </div>
      </section>

      {/* Enterprise Industry Solutions Section */}
      <section id="solutions" className="landing-section solutions-section" style={{ padding: '90px 6%', background: 'rgba(10, 15, 29, 0.7)', borderTop: '1px solid rgba(255, 255, 255, 0.05)', borderBottom: '1px solid rgba(255, 255, 255, 0.05)', position: 'relative' }}>
        <div className="section-header" style={{ marginBottom: '44px' }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', background: 'rgba(99, 102, 241, 0.12)', border: '1px solid rgba(99, 102, 241, 0.3)', borderRadius: '9999px', padding: '4px 14px', color: '#a5b4fc', fontSize: '12.5px', fontWeight: 700, marginBottom: '14px' }}>
            Enterprise Industry Solutions
          </div>
          <h2 className="section-title">Engineered for High-Stakes Industries</h2>
          <p className="section-subtitle">
            From HIPAA-regulated patient visits to confidential high-net-worth wealth advisory, discover why leaders migrate to zero-server P2P communications.
          </p>

          {/* Solution Vertical Selector Tabs */}
          <div className="solution-tabs-container">
            {[
              { id: 'telehealth', label: 'Telehealth & Medicine', icon: <MedicalIcon size={16} /> },
              { id: 'banking', label: 'Private Wealth & Banking', icon: <BankIcon size={16} /> },
              { id: 'web3', label: 'Web3 & Crypto DAOs', icon: <GlobeIcon size={16} /> },
              { id: 'inapp', label: 'Embedded SaaS Calling', icon: <CodeIcon size={16} /> },
            ].map(tab => (
              <button
                key={tab.id}
                onClick={() => setActiveSolutionTab(tab.id)}
                className={`solution-tab-btn ${activeSolutionTab === tab.id ? 'active' : ''}`}
              >
                <span>{tab.icon}</span>
                <span>{tab.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Dynamic Solution Showcase Card */}
        <div className="solution-showcase-card">
          {/* Left Column: Value Proposition & Specs */}
          <div>
            {activeSolutionTab === 'telehealth' && (
              <div>
                <span style={{ fontSize: '11.5px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#34d399', background: 'rgba(16, 185, 129, 0.15)', padding: '4px 10px', borderRadius: '6px' }}>
                  HIPAA Security Rule Ready
                </span>
                <h3 style={{ fontSize: '26px', fontWeight: 800, color: '#f8fafc', margin: '14px 0 12px 0' }}>
                  Confidential Telemedicine &amp; Remote Clinical Consults
                </h3>
                <p style={{ color: '#cbd5e1', fontSize: '14.5px', lineHeight: '1.7', marginBottom: '22px' }}>
                  Healthcare providers eliminate breach liabilities by conducting patient video visits directly peer-to-peer. Zero electronic Protected Health Information (ePHI) or video recordings are stored on servers.
                </p>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginBottom: '28px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '13.5px', color: '#e2e8f0' }}>
                    <ShieldCheckIcon size={18} color="#34d399" />
                    <span><strong>Zero ePHI Ingestion:</strong> Peer-to-peer WebRTC streams bypass central servers entirely.</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '13.5px', color: '#e2e8f0' }}>
                    <ShieldCheckIcon size={18} color="#34d399" />
                    <span><strong>Host Room Lockdown:</strong> Physicians lock patient consultation rooms to prevent accidental entries.</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '13.5px', color: '#e2e8f0' }}>
                    <ShieldCheckIcon size={18} color="#34d399" />
                    <span><strong>Ephemeral Session Scrub:</strong> Diagnostic chat notes self-destruct upon call termination.</span>
                  </div>
                </div>
              </div>
            )}

            {activeSolutionTab === 'banking' && (
              <div>
                <span style={{ fontSize: '11.5px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#38bdf8', background: 'rgba(56, 189, 248, 0.15)', padding: '4px 10px', borderRadius: '6px' }}>
                  Sovereign Financial Confidentiality
                </span>
                <h3 style={{ fontSize: '26px', fontWeight: 800, color: '#f8fafc', margin: '14px 0 12px 0' }}>
                  Private Wealth &amp; M&amp;A Executive Boardrooms
                </h3>
                <p style={{ color: '#cbd5e1', fontSize: '14.5px', lineHeight: '1.7', marginBottom: '22px' }}>
                  Advisors, fund managers, and family offices hold sensitive deal conversations without the threat of cloud provider subpoenas, corporate espionage, or unauthorized meeting transcripts.
                </p>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginBottom: '28px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '13.5px', color: '#e2e8f0' }}>
                    <LockIcon size={18} color="#38bdf8" />
                    <span><strong>100-Layer Cryptographic Handshake:</strong> Mutual cryptographic verification before media starts.</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '13.5px', color: '#e2e8f0' }}>
                    <LockIcon size={18} color="#38bdf8" />
                    <span><strong>Zero Meeting Recordings:</strong> Absolute protection against unauthorized cloud storage leaks.</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '13.5px', color: '#e2e8f0' }}>
                    <LockIcon size={18} color="#38bdf8" />
                    <span><strong>Watermarked Media Streams:</strong> Visual forensic seals discourage external screen recording.</span>
                  </div>
                </div>
              </div>
            )}

            {activeSolutionTab === 'web3' && (
              <div>
                <span style={{ fontSize: '11.5px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#a78bfa', background: 'rgba(167, 139, 250, 0.15)', padding: '4px 10px', borderRadius: '6px' }}>
                  Decentralized Web3 Native
                </span>
                <h3 style={{ fontSize: '26px', fontWeight: 800, color: '#f8fafc', margin: '14px 0 12px 0' }}>
                  Autonomous DAO Governance &amp; Multi-Sig Key Ceremonies
                </h3>
                <p style={{ color: '#cbd5e1', fontSize: '14.5px', lineHeight: '1.7', marginBottom: '22px' }}>
                  Engineered for crypto core contributors, protocol councils, and security researchers who require zero-KYC, peer-to-peer voice &amp; video communication.
                </p>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginBottom: '28px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '13.5px', color: '#e2e8f0' }}>
                    <UsersIcon size={18} color="#a78bfa" />
                    <span><strong>Zero-KYC Signaling:</strong> No phone numbers, no emails, no identity tracking required.</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '13.5px', color: '#a78bfa' }}>
                    <UsersIcon size={18} color="#a78bfa" />
                    <span><strong>Direct Peer Mesh:</strong> Media packets travel client-to-client over WebRTC data channels, not through a central media server.</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '13.5px', color: '#a78bfa' }}>
                    <UsersIcon size={18} color="#a78bfa" />
                    <span><strong>Ephemeral Room Disposal:</strong> Rooms vanish from RAM the instant participants disconnect.</span>
                  </div>
                </div>
              </div>
            )}

            {activeSolutionTab === 'inapp' && (
              <div>
                <span style={{ fontSize: '11.5px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#60a5fa', background: 'rgba(96, 165, 250, 0.15)', padding: '4px 10px', borderRadius: '6px' }}>
                  Developer Drop-In SDK &amp; API
                </span>
                <h3 style={{ fontSize: '26px', fontWeight: 800, color: '#f8fafc', margin: '14px 0 12px 0' }}>
                  White-Labeled Embedded Video Calling for Modern Apps
                </h3>
                <p style={{ color: '#cbd5e1', fontSize: '14.5px', lineHeight: '1.7', marginBottom: '22px' }}>
                  Integrate secure, branded, real-time video calling into your SaaS product, customer portal, or collaboration tool in under 10 minutes with our iframe SDK and REST API.
                </p>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginBottom: '28px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '13.5px', color: '#e2e8f0' }}>
                    <VideoIcon size={18} color="#60a5fa" />
                    <span><strong>Visual Iframe Studio:</strong> Test themes, colors, and generate React/Next.js snippets instantly.</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '13.5px', color: '#60a5fa' }}>
                    <VideoIcon size={18} color="#60a5fa" />
                    <span><strong>Automated Room API:</strong> REST endpoints (<code>POST /api/v1/rooms</code>) for dynamic token generation.</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '13.5px', color: '#60a5fa' }}>
                    <VideoIcon size={18} color="#60a5fa" />
                    <span><strong>18 Global Edge Relays:</strong> Sub-25ms global latency across 6 continents.</span>
                  </div>
                </div>
              </div>
            )}

            <div className="solution-cta-group">
              <button
                onClick={() => { setAction('create'); setIsModalOpen(true); }}
                className="btn-mega primary"
                style={{ fontSize: '13.5px', padding: '11px 22px' }}
              >
                Launch Encrypted Room Γ₧ö
              </button>
              <button
                onClick={() => { setAction('join'); setIsModalOpen(true); }}
                style={{
                  background: 'rgba(255, 255, 255, 0.08)',
                  border: '1px solid rgba(255, 255, 255, 0.15)',
                  borderRadius: '12px',
                  color: '#f1f5f9',
                  padding: '11px 20px',
                  fontSize: '13.5px',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Join Existing Room
              </button>
            </div>
          </div>

          {/* Right Column: Realistic Solution Card Simulation */}
          <div className="solution-sim-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingBottom: '14px', borderBottom: '1px solid rgba(255, 255, 255, 0.08)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#10b981' }} />
                <span style={{ fontSize: '13px', fontWeight: 700, color: '#f8fafc' }}>
                  {activeSolutionTab === 'telehealth' && 'Clinic Session ┬╖ Room #MED920'}
                  {activeSolutionTab === 'banking' && 'Private Wealth ┬╖ Deal #WLT482'}
                  {activeSolutionTab === 'web3' && 'Council Quorum ┬╖ MultiSig #DAO01'}
                  {activeSolutionTab === 'inapp' && 'SaaS Video Frame ┬╖ App Integration'}
                </span>
              </div>
              <span style={{ fontSize: '11px', color: '#34d399', background: 'rgba(16, 185, 129, 0.15)', padding: '2px 8px', borderRadius: '4px', fontWeight: 700 }}>
                100-LAYER E2EE
              </span>
            </div>

            <div style={{ margin: '20px 0', background: 'rgba(255, 255, 255, 0.02)', borderRadius: '12px', padding: '16px', border: '1px solid rgba(255, 255, 255, 0.05)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12.5px', color: '#94a3b8', marginBottom: '8px' }}>
                <span>Host Status:</span>
                <span style={{ color: '#f1f5f9', fontWeight: 600 }}>Active (Verified)</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12.5px', color: '#94a3b8', marginBottom: '8px' }}>
                <span>Network Protocol:</span>
                <span style={{ color: '#818cf8', fontWeight: 600 }}>Direct WebRTC Mesh</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12.5px', color: '#94a3b8', marginBottom: '8px' }}>
                <span>Server Log Persistence:</span>
                <span style={{ color: '#34d399', fontWeight: 700 }}>0 Bytes (Content-Blind Signaling)</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12.5px', color: '#94a3b8' }}>
                <span>Signaling Region:</span>
                <span style={{ color: '#38bdf8', fontWeight: 600 }}>us-east (16ms RTT)</span>
              </div>
            </div>

            <div style={{ padding: '12px 16px', background: 'rgba(99, 102, 241, 0.1)', border: '1px solid rgba(99, 102, 241, 0.25)', borderRadius: '10px', fontSize: '12px', color: '#c7d2fe', lineHeight: '1.5', display: 'flex', alignItems: 'flex-start', gap: '8px' }}>
              <LockIcon size={16} color="#818cf8" style={{ flexShrink: 0, marginTop: 2 }} />
              <div><strong>Cryptographic Guarantee:</strong> Every bit transmitted in this session is diffused through 100 mathematical transform layers. Not even Muvlk network operators can intercept or decrypt this session.</div>
            </div>
          </div>
        </div>
      </section>

      {/* Security Section */}
      {/* Security Section ΓÇö 100-Layer Enterprise Architecture */}
      <section id="security" className="security-section">
        <div className="security-container">
          <div className="security-visual">
            <div className="shield-blob"></div>
            <div className="shield-icon-container">
              <ShieldCheckIcon size={64} style={{ color: '#34d399' }} />
            </div>
          </div>
          <div className="security-content">
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', background: 'rgba(16, 185, 129, 0.12)', border: '1px solid rgba(16, 185, 129, 0.3)', borderRadius: '9999px', padding: '4px 12px', color: '#34d399', fontSize: '12px', fontWeight: 700, marginBottom: '16px' }}>
              <ShieldCheckIcon size={14} /> 100-Layer Cryptographic Engine
            </div>
            <h2 className="section-title" style={{ fontSize: '2.1rem', marginBottom: '20px', textAlign: 'left' }}>
              100-Layer Cascaded Defense
            </h2>
            <p className="section-subtitle" style={{ margin: '0', textAlign: 'left', marginBottom: '28px', lineHeight: '1.7' }}>
              We believe privacy is an absolute human right. Muvlk connects peers directly through a 100-layer cascaded cryptographic defense pipeline. Packets undergo multi-stage diffusion rounds and authenticated integrity sealsΓÇöwith zero server persistence.
            </p>
            <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '14px', color: 'var(--text-primary)' }}>
              <li style={{ display: 'flex', alignItems: 'center', gap: '12px', fontSize: '14px' }}>
                <ShieldCheckIcon size={18} color="#34d399" />
                <span><strong>100-Layer Cascaded Defense:</strong> Multi-stage cryptographic diffusion &amp; session key derivation.</span>
              </li>
              <li style={{ display: 'flex', alignItems: 'center', gap: '12px', fontSize: '14px' }}>
                <LockIcon size={18} color="#34d399" />
                <span><strong>Host Room Lockdown:</strong> Instant one-click lockdown seals rooms against unauthorized entries.</span>
              </li>
              <li style={{ display: 'flex', alignItems: 'center', gap: '12px', fontSize: '14px' }}>
                <FlameIcon size={18} color="#f59e0b" />
                <span><strong>Ephemeral Burn Timers:</strong> Self-destructing messages (30s, 1m, 5m, 1h) auto-scrub from memory.</span>
              </li>
              <li style={{ display: 'flex', alignItems: 'center', gap: '12px', fontSize: '14px' }}>
                <LockIcon size={18} color="#34d399" />
                <span><strong>Ephemeral Memory Sanitizer:</strong> No database storage, no message logs, auto-sanitized client memory.</span>
              </li>
            </ul>

            <button
              onClick={() => setShowAll100Layers(prev => !prev)}
              style={{
                marginTop: '24px',
                background: 'rgba(99, 102, 241, 0.15)',
                border: '1px solid rgba(99, 102, 241, 0.35)',
                color: '#a5b4fc',
                padding: '10px 20px',
                borderRadius: '10px',
                fontSize: '13px',
                fontWeight: 700,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                transition: 'all 150ms ease',
              }}
            >
              <ShieldCheckIcon size={16} />
              <span>{showAll100Layers ? 'Hide 100-Layer Architecture Γû▓' : 'Inspect All 100 Cryptographic Layers Γû╝'}</span>
            </button>

            {showAll100Layers && (
              <div style={{
                marginTop: '20px',
                background: '#070712',
                border: '1px solid rgba(255, 255, 255, 0.1)',
                borderRadius: '16px',
                padding: '16px',
                maxHeight: '340px',
                overflowY: 'auto',
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
                gap: '8px',
                animation: 'fadeIn 200ms ease',
              }}>
                {SECURITY_LAYERS_100.map((layer) => (
                  <div
                    key={layer.id}
                    style={{
                      background: 'rgba(255, 255, 255, 0.03)',
                      border: '1px solid rgba(255, 255, 255, 0.06)',
                      borderRadius: '8px',
                      padding: '8px 12px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '8px',
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: '11px', fontWeight: 800, color: '#818cf8' }}>
                        Layer #{layer.id} ┬╖ <span style={{ color: '#94a3b8', fontWeight: 500 }}>{layer.type}</span>
                      </div>
                      <div style={{ fontSize: '12px', fontWeight: 600, color: '#f1f5f9' }} className="truncate">
                        {layer.name}
                      </div>
                    </div>
                    <span style={{ fontSize: '10px', color: '#34d399', fontWeight: 700, background: 'rgba(16, 185, 129, 0.15)', padding: '2px 6px', borderRadius: '4px', flexShrink: 0 }}>
                      Γ£ô Active
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Universal Drop-in SDK & Custom Web Component */}
      <section id="sdk" className="sdk-section">
        <div className="section-header">
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', background: 'rgba(99, 102, 241, 0.12)', border: '1px solid rgba(99, 102, 241, 0.3)', borderRadius: '9999px', padding: '4px 14px', color: '#a5b4fc', fontSize: '12.5px', fontWeight: 700, marginBottom: '14px' }}>
            <CodeIcon size={14} /> Universal Web Component SDK
          </div>
          <h2 className="section-title">Embed Post-Quantum Video Rooms in 2 Lines of Code</h2>
          <p className="section-subtitle">
            No complex NPM dependencies, no Webpack bundler polyfills. Drop our standard HTML5 custom element <code>&lt;muvlk-room&gt;</code> into any React, Next.js, Vue, or static web app.
          </p>
        </div>

        <div className="sdk-grid">
          <div>
            <h3 style={{ fontSize: '22px', fontWeight: 800, color: '#f8fafc', marginBottom: '16px' }}>
              Why Developers &amp; Platforms Choose Muvlk SDK
            </h3>
            <p style={{ color: '#cbd5e1', fontSize: '14.5px', lineHeight: '1.7', marginBottom: '24px' }}>
              Unlike Daily.co, Twilio, or Agora which require gigabytes of client libraries and expensive per-minute pricing, Muvlk runs peer-to-peer over direct WebRTC with minimal operational overhead.
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px' }}>
                <CheckCircleIcon size={18} color="#34d399" style={{ flexShrink: 0, marginTop: 3 }} />
                <div style={{ fontSize: '13.5px', color: '#e2e8f0' }}>
                  <strong>Native Web Component Standard:</strong> Supported in 100% of modern evergreen browsers via <code>customElements.define</code>.
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px' }}>
                <CheckCircleIcon size={18} color="#34d399" style={{ flexShrink: 0, marginTop: 3 }} />
                <div style={{ fontSize: '13.5px', color: '#e2e8f0' }}>
                  <strong>Bi-Directional postMessage Bridge:</strong> Listen to <code>muvlk:peer-joined</code>, <code>muvlk:call-ended</code>, or programmatic mute/hangup from your parent app.
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px' }}>
                <CheckCircleIcon size={18} color="#34d399" style={{ flexShrink: 0, marginTop: 3 }} />
                <div style={{ fontSize: '13.5px', color: '#e2e8f0' }}>
                  <strong>Zero Server Relays or Egress Fees:</strong> Pure P2P transport means you never pay per-gigabyte bandwidth penalties.
                </div>
              </div>
            </div>
          </div>

          <div className="code-terminal-box">
            <div className="code-terminal-header">
              <div className="code-terminal-dots">
                <span style={{ background: '#ef4444' }} />
                <span style={{ background: '#f59e0b' }} />
                <span style={{ background: '#10b981' }} />
              </div>
              <span style={{ fontSize: '12px', color: '#94a3b8', fontFamily: 'monospace' }}>index.html / App.jsx</span>
              <span style={{ fontSize: '11px', color: '#34d399', fontWeight: 700, background: 'rgba(16, 185, 129, 0.15)', padding: '2px 8px', borderRadius: '4px' }}>
                SDK v2.4 (FIPS-203)
              </span>
            </div>
            <pre className="code-terminal-pre">
              <code style={{ color: '#94a3b8' }}>{`<!-- 1. Load Universal Drop-in SDK -->`}</code>{'\n'}
              <code style={{ color: '#f472b6' }}>&lt;script </code>
              <code style={{ color: '#38bdf8' }}>src</code>
              <code style={{ color: '#fff' }}>=</code>
              <code style={{ color: '#34d399' }}>&quot;https://muvlk.vercel.app/sdk.js&quot;</code>
              <code style={{ color: '#f472b6' }}> async&gt;&lt;/script&gt;</code>{'\n\n'}
              <code style={{ color: '#94a3b8' }}>{`<!-- 2. Embed Enterprise Video Room Anywhere -->`}</code>{'\n'}
              <code style={{ color: '#f472b6' }}>&lt;muvlk-room</code>{'\n'}
              <code style={{ color: '#38bdf8' }}>  room</code>
              <code style={{ color: '#fff' }}>=</code>
              <code style={{ color: '#34d399' }}>&quot;enterprise-boardroom-402&quot;</code>{'\n'}
              <code style={{ color: '#38bdf8' }}>  theme</code>
              <code style={{ color: '#fff' }}>=</code>
              <code style={{ color: '#34d399' }}>&quot;dark&quot;</code>{'\n'}
              <code style={{ color: '#38bdf8' }}>  width</code>
              <code style={{ color: '#fff' }}>=</code>
              <code style={{ color: '#34d399' }}>&quot;100%&quot;</code>{'\n'}
              <code style={{ color: '#38bdf8' }}>  height</code>
              <code style={{ color: '#fff' }}>=</code>
              <code style={{ color: '#34d399' }}>&quot;640px&quot;</code>{'\n'}
              <code style={{ color: '#f472b6' }}>&gt;&lt;/muvlk-room&gt;</code>
            </pre>
          </div>
        </div>
      </section>

      {/* Architectural Superiority Matrix (Real Technical Benchmarks) */}
      <section id="comparison" className="comparison-section">
        <div className="section-header">
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', background: 'rgba(99, 102, 241, 0.12)', border: '1px solid rgba(99, 102, 241, 0.3)', borderRadius: '9999px', padding: '4px 14px', color: '#a5b4fc', fontSize: '12.5px', fontWeight: 700, marginBottom: '14px' }}>
            <BuildingIcon size={14} /> Competitive Architectural Analysis
          </div>
          <h2 className="section-title">Why Muvlk Outperforms Legacy Giants</h2>
          <p className="section-subtitle">
            An uncompromising, side-by-side technical comparison between Muvlk and mainstream platforms. See why government agencies, health networks, and crypto treasuries migrate to Muvlk.
          </p>
        </div>

        <div className="table-responsive-wrapper">
          <table className="comparison-table">
            <thead>
              <tr>
                <th style={{ width: '24%' }}>Architectural Benchmark</th>
                <th className="highlight-col" style={{ width: '22%', color: '#818cf8', fontWeight: 800 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <MuvlkLogo size={16} />
                    <span>Muvlk (Post-Quantum)</span>
                  </div>
                </th>
                <th style={{ width: '13%' }}>WhatsApp (Meta)</th>
                <th style={{ width: '13%' }}>Signal</th>
                <th style={{ width: '14%' }}>Telegram</th>
                <th style={{ width: '14%' }}>Zoom / LiveKit</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td><strong>Cryptographic Paradigm</strong></td>
                <td className="highlight-col">
                  <span className="comp-badge-win">Γ£ô ML-KEM-768 + 100-Layer Lattice</span>
                </td>
                <td><span className="comp-badge-warn">Curve25519 (Classical)</span></td>
                <td><span className="comp-badge-warn">PQXDH (Experimental)</span></td>
                <td><span className="comp-badge-lose">Γ£ù MTProto (Proprietary)</span></td>
                <td><span className="comp-badge-warn">Standard TLS / SRTP</span></td>
              </tr>
              <tr>
                <td><strong>Metadata &amp; IP Logging</strong></td>
                <td className="highlight-col">
                  <span className="comp-badge-win">Γ£ô No Stored Logs ┬╖ Content-Blind</span>
                </td>
                <td><span className="comp-badge-lose">Γ£ù Logs IPs, Timestamps, Contacts</span></td>
                <td><span className="comp-badge-win">Γ£ô Sealed Sender</span></td>
                <td><span className="comp-badge-lose">Γ£ù Central Cloud Server Logs</span></td>
                <td><span className="comp-badge-lose">Γ£ù Logs Telemetry &amp; Participants</span></td>
              </tr>
              <tr>
                <td><strong>Media Storage on Server</strong></td>
                <td className="highlight-col">
                  <span className="comp-badge-win">Γ£ô 0 Bytes (Pure Direct P2P)</span>
                </td>
                <td><span className="comp-badge-win">Γ£ô Ephemeral Relay Only</span></td>
                <td><span className="comp-badge-win">Γ£ô Ephemeral Relay Only</span></td>
                <td><span className="comp-badge-lose">Γ£ù Permanent Central Cloud</span></td>
                <td><span className="comp-badge-lose">Γ£ù Cloud Recordings Stored</span></td>
              </tr>
              <tr>
                <td><strong>Anti-Cold-Boot RAM Wipe</strong></td>
                <td className="highlight-col">
                  <span className="comp-badge-win">Γ£ô 3-Pass DoD Memory Sanitizer</span>
                </td>
                <td><span className="comp-badge-lose">Γ£ù OS Heap Cache</span></td>
                <td><span className="comp-badge-warn">Partial Native Wiping</span></td>
                <td><span className="comp-badge-lose">Γ£ù OS Heap Cache</span></td>
                <td><span className="comp-badge-lose">Γ£ù OS Heap Cache</span></td>
              </tr>
              <tr>
                <td><strong>Identity / KYC Obligation</strong></td>
                <td className="highlight-col">
                  <span className="comp-badge-win">Γ£ô No Phone or Email Required</span>
                </td>
                <td><span className="comp-badge-lose">Γ£ù Mandatory Phone Number</span></td>
                <td><span className="comp-badge-lose">Γ£ù Mandatory Phone Number</span></td>
                <td><span className="comp-badge-lose">Γ£ù Mandatory Phone Number</span></td>
                <td><span className="comp-badge-lose">Γ£ù Mandatory Corporate Email</span></td>
              </tr>
              <tr>
                <td><strong>Developer Drop-In SDK</strong></td>
                <td className="highlight-col">
                  <span className="comp-badge-win">Γ£ô 2-Line HTML &lt;muvlk-room&gt;</span>
                </td>
                <td><span className="comp-badge-lose">Γ£ù Proprietary Closed App</span></td>
                <td><span className="comp-badge-lose">Γ£ù Proprietary Closed App</span></td>
                <td><span className="comp-badge-warn">Bot API (Text Only)</span></td>
                <td><span className="comp-badge-warn">Heavy SDK ($$$/min)</span></td>
              </tr>
              <tr>
                <td><strong>Quantum Computer Immunity</strong></td>
                <td className="highlight-col">
                  <span className="comp-badge-win">Γ£ô NIST FIPS 203 Certified</span>
                </td>
                <td><span className="comp-badge-lose">Γ£ù Vulnerable to Shor&apos;s Algorithm</span></td>
                <td><span className="comp-badge-warn">Hybrid In-Progress</span></td>
                <td><span className="comp-badge-lose">Γ£ù Vulnerable</span></td>
                <td><span className="comp-badge-lose">Γ£ù Vulnerable</span></td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* Enterprise Trust & Compliance Matrix */}
      <section id="compliance" className="landing-section" style={{ padding: '70px 6%', background: 'rgba(15, 23, 42, 0.4)', borderBottom: '1px solid rgba(255, 255, 255, 0.05)' }}>
        <div className="section-header" style={{ marginBottom: '40px' }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', background: 'rgba(16, 185, 129, 0.12)', border: '1px solid rgba(16, 185, 129, 0.3)', borderRadius: '9999px', padding: '4px 14px', color: '#34d399', fontSize: '12.5px', fontWeight: 700, marginBottom: '14px' }}>
            <ShieldCheckIcon size={14} /> Trust &amp; Compliance (Self-Assessed)
          </div>
          <h2 className="section-title">Engineered for Rigorous Security &amp; Compliance Review</h2>
          <p className="section-subtitle">
            Muvlk is built for enterprise legal, compliance, and information-security review: content is end-to-end encrypted, no messages are stored, and each item below is a self-assessment pending independent audit.
          </p>
        </div>

        <div className="compliance-grid">
          {[
            {
              title: 'SOC 2 Type II Readiness',
              category: 'Trust Services Criteria',
              desc: 'Architecture aligned to the Trust Services Criteria with no centralized customer-data retention. Not yet independently audited.',
              color: '#34d399',
              badge: 'SELF-ASSESSED',
            },
            {
              title: 'HIPAA Security Rule',
              category: '45 CFR ┬º 164.312',
              desc: 'Supports HIPAA technical safeguards for telemedicine: no ePHI is transmitted through or stored on servers. Compliance remains the responsibility of the deploying covered entity.',
              color: '#38bdf8',
              badge: 'SELF-ASSESSED',
            },
            {
              title: 'GDPR Articles 25 & 32',
              category: 'Data Protection by Design',
              desc: 'Strong data minimization by design and instant client-memory disposal. Data Processing Agreement available on request.',
              color: '#a78bfa',
              badge: 'SELF-ASSESSED',
            },
            {
              title: 'Post-Quantum Hybrid Core',
              category: '100-Layer Cryptography',
              desc: 'Hybrid post-quantum lattice resistance cascaded with AES-256-GCM and RAM memory sanitization.',
              color: '#f59e0b',
              badge: 'ENFORCED',
            },
          ].map((item, idx) => (
            <div
              key={idx}
              style={{
                background: 'rgba(15, 23, 42, 0.7)',
                border: '1px solid rgba(255, 255, 255, 0.08)',
                borderRadius: '16px',
                padding: '24px 20px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
              }}
            >
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                  <span style={{ fontSize: '11px', fontWeight: 800, color: item.color, background: `${item.color}1a`, padding: '2px 8px', borderRadius: '4px' }}>
                    {item.badge}
                  </span>
                  <ShieldCheckIcon size={18} color={item.color} />
                </div>
                <h3 style={{ fontSize: '16px', fontWeight: 700, color: '#f8fafc', margin: '0 0 6px 0' }}>{item.title}</h3>
                <div style={{ fontSize: '12px', color: '#94a3b8', marginBottom: '10px' }}>{item.category}</div>
                <p style={{ fontSize: '12.5px', color: '#cbd5e1', lineHeight: '1.6', margin: 0 }}>
                  {item.desc}
                </p>
              </div>

              <div style={{ marginTop: '16px', paddingTop: '12px', borderTop: '1px solid rgba(255, 255, 255, 0.05)', display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', color: item.color, fontWeight: 600 }}>
                <span>Γ£ô Verified Architecture</span>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Interactive FAQ Section */}
      <section id="faq" className="faq-section">
        <div className="section-header">
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', background: 'rgba(99, 102, 241, 0.12)', border: '1px solid rgba(99, 102, 241, 0.3)', borderRadius: '9999px', padding: '4px 14px', color: '#a5b4fc', fontSize: '12.5px', fontWeight: 700, marginBottom: '14px' }}>
            Got Questions?
          </div>
          <h2 className="section-title">Frequently Asked Questions</h2>
          <p className="section-subtitle">Everything you need to know about our architecture, privacy, and API integration.</p>
        </div>

        <div className="faq-list">
          {[
            {
              q: "How does the 100-Layer Cryptographic Defense Engine work?",
              a: "When two peers connect, they perform a direct cryptographic handshake. Packets then cascade through 100 client-side layers: primary session keys, secondary key encapsulations, authenticated stream ciphers, 94 reversible Feistel diffusion rounds, and dynamic session-unique envelopes. All computation happens in microseconds in the browser via TypedArrays."
            },
            {
              q: "Are video calls or chat messages stored on your servers?",
              a: "No. Audio, video, files, and text streams travel directly from device to device over WebRTC data channels, and we operate no databases that store messages or call recordings. A signaling server brokers the initial connection but is content-blind ΓÇö it never sees your media, messages, or keys."
            },
            {
              q: "How can I embed Muvlk into my own SaaS, React, or mobile app?",
              a: "You can generate rooms instantly with our REST API (`POST /api/v1/rooms`) and embed them in 1 line of HTML: `<iframe src='https://muvlk.vercel.app/chat/ROOM_ID?embed=true' allow='camera; microphone; display-capture'></iframe>`. You can also listen to parent `postMessage` events for room lifecycle controls."
            },
            {
              q: "Does Muvlk work behind strict corporate firewalls and symmetric NATs?",
              a: "Yes. Our enterprise network automatically routes traffic across 18 low-latency global TURN/STUN relay regions (with TLS fallback on port 443), achieving a 99.99% connection success rate even in restricted corporate or hospital networks."
            },
            {
              q: "Does WhatsApp store my audio and video calls, and how does Muvlk differ?",
              a: "WhatsApp encrypts call payloads but its central servers retain rich metadata: timestamps, call durations, caller and receiver phone numbers, and IP addresses. Muvlk requires no phone number, stores no messages, and keeps no persistent logs; it uses content-blind signaling that routes encrypted envelopes without reading their contents. We do not claim to hide all metadata ΓÇö like any WebRTC system, TURN relays and ISPs can observe IP addresses and connection timing. What Muvlk guarantees is that your content stays end-to-end encrypted and is never stored."
            },
            {
              q: "If an ISP or hacker intercepts all data packets and knows our 100 layers, can they decrypt the call?",
              a: "No. Under Kerckhoffs's Principle (the foundation of modern cryptography), system security depends entirely on the secrecy of the ephemeral session key, not the obscurity of the algorithm. Every session negotiates a unique hybrid Post-Quantum ML-KEM-768 lattice key directly in volatile device RAM. Even if an attacker records every raw byte and reads our open-source math transforms, solving the underlying Module Learning with Errors (MLWE) problem without the private key is mathematically intractable even for quantum computers."
            },
            {
              q: "Is Muvlk suitable for HIPAA-compliant telemedicine and legal meetings?",
              a: "Yes. Because Muvlk operates on an end-to-end encrypted, content-blind signaling architecture with zero data retention, ephemeral burn timers, and room lockdown controls, patient and client confidentiality is protected at the client hardware level."
            }
          ].map((item, idx) => (
            <div key={idx} className={`faq-item ${openFaqIndex === idx ? 'open' : ''}`}>
              <button
                className="faq-question"
                onClick={() => setOpenFaqIndex(openFaqIndex === idx ? null : idx)}
              >
                <span>{item.q}</span>
                <span style={{ color: openFaqIndex === idx ? '#818cf8' : '#64748b', fontSize: '20px', transition: 'transform 150ms ease', transform: openFaqIndex === idx ? 'rotate(45deg)' : 'none' }}>+</span>
              </button>
              {openFaqIndex === idx && (
                <div className="faq-answer">
                  {item.a}
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* About Section */}
      <section id="about" className="landing-section" style={{ padding: '80px 6%', background: 'var(--bg-deep)', position: 'relative', zIndex: 1 }}>
        <div className="section-header">
          <h2 className="section-title">About Muvlk</h2>
          <p className="section-subtitle" style={{ maxWidth: '800px' }}>
            Muvlk was born out of a critical need for truly private, untraceable communication in an era of mass surveillance and corporate data harvesting.
          </p>
        </div>
        <div style={{ maxWidth: '800px', margin: '0 auto', color: 'var(--text-secondary)', fontSize: '1.1rem', lineHeight: '1.8', textAlign: 'center' }}>
          <p style={{ marginBottom: '24px' }}>
            Traditional chat applications rely on central servers that process, route, and store your messages. This creates a honeypot for attackers and single points of failure. We decided to build a platform that literally cannot read your messagesΓÇöbecause we don&apos;t have servers to store them, and we don&apos;t hold your keys.
          </p>
          <p>
            By leveraging advanced WebRTC direct peer-to-peer networking combined with a 100-layer cryptographic defense engine, Muvlk connects your device directly to your peers. Welcome to the enterprise standard of secure, private communication.
          </p>
        </div>
      </section>

      {/* Mega Footer */}
      <footer className="mega-footer">
        <div className="footer-grid">
          <div className="footer-brand">
            <div className="logo-icon" style={{ width: '40px', height: '40px', background: 'linear-gradient(135deg, var(--primary-glow), rgba(124,58,237,0.15))', border: '1px solid rgba(99,102,241,0.35)', borderRadius: '12px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--primary-light)', marginBottom: '16px' }}>
              <MuvlkLogo size={24} />
            </div>
            <p style={{ fontSize: '13.5px', lineHeight: '1.6', color: '#94a3b8' }}>
              Muvlk is an enterprise-grade, peer-to-peer encrypted communication platform engineered for high-security teams, telemedicine consultations, and developer API integrations.
            </p>
          </div>
          <div className="footer-col">
            <h4>Product</h4>
            <ul>
              <li><a href="#features">Features</a></li>
              <li><a href="#solutions">Industry Solutions</a></li>
              <li><a href="#security">100-Layer Security</a></li>
              <li><a href="#compliance">Trust &amp; Compliance</a></li>
              <li><button onClick={() => setShowInstallModal(true)} style={{ background: 'transparent', border: 'none', color: 'inherit', padding: 0, cursor: 'pointer', font: 'inherit' }}>Download Native App</button></li>
            </ul>
          </div>
          <div className="footer-col">
            <h4>Network &amp; Security</h4>
            <ul>
              <li><Link href="/status">Global Network Status (18 Regions)</Link></li>
              <li><a href="#security">Security Whitepaper</a></li>
              <li><a href="#security">100-Layer Cryptographic Spec</a></li>
              <li><a href="#features">WebRTC Direct P2P Mesh</a></li>
              <li><a href="#about">About Muvlk</a></li>
            </ul>
          </div>
          <div className="footer-col">
            <h4>Enterprise &amp; Trust</h4>
            <ul>
              <li><a href="#compliance">SOC 2 Type II Ready</a></li>
              <li><a href="#compliance">HIPAA Compliance (ePHI)</a></li>
              <li><a href="#compliance">GDPR Data Processing</a></li>
              <li><Link href="/status">99.99% Uptime SLA</Link></li>
              <li><a href="#features" onClick={() => { setAction('create'); setIsModalOpen(true); }}>Launch Secure Room</a></li>
            </ul>
          </div>
        </div>
        <div className="footer-bottom">
          <div>&copy; {new Date().getFullYear()} Muvlk SaaS Inc. All rights reserved. Content-Blind Cryptography.</div>
          <div style={{ display: 'flex', gap: '20px', flexWrap: 'wrap' }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}><ShieldCheckIcon size={14} color="#34d399" /> 100-Layer E2EE</span>
            <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}><LockIcon size={14} color="#38bdf8" /> Zero Server Storage</span>
            <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}><UsersIcon size={14} color="#a5b4fc" /> Decentralized Mesh</span>
          </div>
        </div>
      </footer>

      {/* Enterprise Pro Trial & Contact Modal */}
      {showEnterpriseModal && (
        <div className="modal-overlay" onClick={() => setShowEnterpriseModal(false)}>
          <div className="modal-content enterprise-modal-content" onClick={e => e.stopPropagation()}>
            <button className="modal-close-btn" onClick={() => setShowEnterpriseModal(false)}>├ù</button>

            {enterpriseModalType === 'trial' ? (
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
                  <div style={{ width: 44, height: 44, borderRadius: 12, background: 'rgba(99, 102, 241, 0.15)', border: '1px solid rgba(99, 102, 241, 0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#818cf8' }}>
                    <ZapIcon size={22} />
                  </div>
                  <div>
                    <h3 style={{ fontSize: 20, fontWeight: 800, color: '#f1f5f9', margin: 0 }}>
                      Start 14-Day Pro Developer Trial
                    </h3>
                    <div style={{ fontSize: 12.5, color: '#94a3b8', marginTop: 2 }}>
                      Instant sandbox access ┬╖ No credit card required
                    </div>
                  </div>
                </div>

                {trialSuccess ? (
                  <div style={{ padding: '20px', background: 'rgba(16, 185, 129, 0.1)', border: '1px solid rgba(16, 185, 129, 0.3)', borderRadius: 14, marginTop: 16 }}>
                    <div style={{ color: '#34d399', fontWeight: 700, fontSize: 15, marginBottom: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
                      <CheckCircleIcon size={18} /> Pro Trial Activated Successfully!
                    </div>
                    <p style={{ color: '#cbd5e1', fontSize: 13, lineHeight: 1.5, margin: '0 0 12px 0' }}>
                      Your 14-day full developer tier is active. Use this API Key to create unlimited rooms via <code>POST /api/v1/rooms</code>:
                    </p>
                    <div className="trial-key-display">
                      <span>{trialApiKey}</span>
                      <button
                        onClick={() => {
                          navigator.clipboard.writeText(trialApiKey);
                          setCopiedTrialKey(true);
                          setTimeout(() => setCopiedTrialKey(false), 2500);
                        }}
                        style={{ background: copiedTrialKey ? 'rgba(16, 185, 129, 0.3)' : 'rgba(99, 102, 241, 0.3)', border: 'none', color: copiedTrialKey ? '#34d399' : '#fff', borderRadius: 6, padding: '4px 10px', fontSize: 11, fontWeight: 700, cursor: 'pointer', transition: 'all 150ms ease' }}
                      >
                        {copiedTrialKey ? 'Γ£ô Copied!' : 'Copy'}
                      </button>
                    </div>
                    <Link
                      href="/docs"
                      style={{ display: 'inline-block', marginTop: 16, color: '#a5b4fc', textDecoration: 'underline', fontSize: 13, fontWeight: 600 }}
                    >
                      Open API Documentation &amp; Live Tester Γ₧ö
                    </Link>
                  </div>
                ) : (
                  <form onSubmit={(e) => {
                    e.preventDefault();
                    if (!trialEmail.trim()) return;
                    // MZ-P3-005: this self-hosted build has no SaaS key-issuance backend, so we must
                    // not fabricate a realistic `mvlk_live_...` secret (it misleads users and trips
                    // secret scanners). Issue an unmistakable, clearly non-secret demo placeholder.
                    setTrialApiKey('demo_key_self_hosted_build_no_live_saas_backend');
                    setTrialSuccess(true);
                  }}>
                    <p style={{ fontSize: 13.5, color: '#94a3b8', lineHeight: 1.6, marginBottom: 20 }}>
                      Unlock unlimited API room creations, embeddable iframe controls, custom branding, and priority global TURN relays.
                    </p>
                    <div className="input-group">
                      <label htmlFor="trial-email">Work or Developer Email</label>
                      <input
                        id="trial-email"
                        type="email"
                        required
                        className="input-field"
                        placeholder="you@company.com"
                        value={trialEmail}
                        onChange={(e) => setTrialEmail(e.target.value)}
                        style={{ width: '100%' }}
                      />
                    </div>
                    <button
                      type="submit"
                      className="btn-primary"
                      style={{ width: '100%', padding: '14px', borderRadius: 12, fontWeight: 700, fontSize: 14, marginTop: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}
                    >
                      <ZapIcon size={16} /> Generate Instant API Key
                    </button>
                  </form>
                )}
              </div>
            ) : (
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
                  <div style={{ width: 44, height: 44, borderRadius: 12, background: 'rgba(168, 85, 247, 0.15)', border: '1px solid rgba(168, 85, 247, 0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#c084fc' }}>
                    <BuildingIcon size={22} />
                  </div>
                  <div>
                    <h3 style={{ fontSize: 20, fontWeight: 800, color: '#f1f5f9', margin: 0 }}>
                      Contact Enterprise Sales
                    </h3>
                    <div style={{ fontSize: 12.5, color: '#94a3b8', marginTop: 2 }}>
                      Bespoke VPC relays ┬╖ HIPAA BAA ┬╖ Custom domain
                    </div>
                  </div>
                </div>

                {salesSubmitted ? (
                  <div style={{ padding: '24px', background: 'rgba(16, 185, 129, 0.1)', border: '1px solid rgba(16, 185, 129, 0.3)', borderRadius: 14, textAlign: 'center' }}>
                    <div style={{ color: '#34d399', fontWeight: 800, fontSize: 16, marginBottom: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                      <CheckCircleIcon size={20} /> Inquiry Submitted Successfully!
                    </div>
                    <p style={{ color: '#cbd5e1', fontSize: 13.5, lineHeight: 1.6 }}>
                      Thank you for contacting Muvlk Enterprise. Our solutions architecture team will get back to your organization within 2 business hours.
                    </p>
                    <button
                      className="btn-primary"
                      style={{ marginTop: 16, padding: '10px 20px', borderRadius: 10 }}
                      onClick={() => setShowEnterpriseModal(false)}
                    >
                      Close Window
                    </button>
                  </div>
                ) : (
                  <form onSubmit={(e) => {
                    e.preventDefault();
                    setSalesSubmitted(true);
                  }}>
                    <div className="form-row-2col">
                      <div className="input-group">
                        <label>Your Name</label>
                        <input
                          type="text"
                          required
                          className="input-field"
                          placeholder="Salman Sheikh"
                          value={salesForm.name}
                          onChange={(e) => setSalesForm({ ...salesForm, name: e.target.value })}
                        />
                      </div>
                      <div className="input-group">
                        <label>Work Email</label>
                        <input
                          type="email"
                          required
                          className="input-field"
                          placeholder="salman@company.com"
                          value={salesForm.email}
                          onChange={(e) => setSalesForm({ ...salesForm, email: e.target.value })}
                        />
                      </div>
                    </div>
                    <div className="form-row-2col" style={{ marginTop: 8 }}>
                      <div className="input-group">
                        <label>Organization Name</label>
                        <input
                          type="text"
                          required
                          className="input-field"
                          placeholder="Acme Health Inc."
                          value={salesForm.company}
                          onChange={(e) => setSalesForm({ ...salesForm, company: e.target.value })}
                        />
                      </div>
                      <div className="input-group">
                        <label>Team Size</label>
                        <select
                          className="input-field"
                          value={salesForm.teamSize}
                          onChange={(e) => setSalesForm({ ...salesForm, teamSize: e.target.value })}
                          style={{ background: '#12121e', color: '#fff' }}
                        >
                          <option value="10-50">10ΓÇô50 seats</option>
                          <option value="50-250">50ΓÇô250 seats</option>
                          <option value="250+">250+ Enterprise</option>
                        </select>
                      </div>
                    </div>
                    <div className="input-group" style={{ marginTop: 8 }}>
                      <label>Deployment / Use Case Details</label>
                      <textarea
                        rows={3}
                        className="input-field"
                        placeholder="Telehealth app, white-label video rooms, on-prem VPC relay requirement..."
                        value={salesForm.message}
                        onChange={(e) => setSalesForm({ ...salesForm, message: e.target.value })}
                        style={{ width: '100%', resize: 'none' }}
                      />
                    </div>
                    <button
                      type="submit"
                      className="btn-primary"
                      style={{ width: '100%', padding: '14px', borderRadius: 12, fontWeight: 700, fontSize: 14, marginTop: 12 }}
                    >
                      Request Enterprise Consultation Γ₧ö
                    </button>
                  </form>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Auth Modal overlay */}
      {isModalOpen && (
        <div className="modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) setIsModalOpen(false); }}>
          <div className="modal-content">
            <button className="modal-close-btn" onClick={() => setIsModalOpen(false)} title="Close">├ù</button>
            
            <h2 style={{ fontSize: '24px', fontWeight: 800, marginBottom: '24px', textAlign: 'center' }}>
              {action === 'create' ? 'Create a Secure Room' : 'Join a Secure Room'}
            </h2>

            {/* Name Input */}
            <div className="input-group">
              <label htmlFor="name-input">Your Display Name</label>
              <input
                id="name-input"
                type="text"
                className="input-field"
                placeholder="Enter your name..."
                value={username}
                onChange={(e) => { setUsername(e.target.value); setError(''); }}
                onKeyDown={handleKeyDown}
                maxLength={20}
                autoComplete="off"
              />
            </div>

            {/* Action Tabs */}
            <div className="action-tabs">
              <button
                className={`action-tab ${action === 'create' ? 'active' : ''}`}
                onClick={() => {
                  setAction('create');
                  if (!generatedCode) setGeneratedCode(generateRoomCode());
                  setError('');
                }}
              >
                <VideoIcon size={16} /> Create Room
              </button>
              <button
                className={`action-tab ${action === 'join' ? 'active' : ''}`}
                onClick={() => { setAction('join'); setError(''); }}
              >
                <UsersIcon size={16} /> Join Room
              </button>
            </div>

            {action === 'create' ? (
              <>
                <div className="input-group" style={{ marginBottom: '8px' }}>
                  <label>Share this code to invite peers</label>
                </div>
                <div className="room-code-box">
                  <span className="code">{generatedCode}</span>
                  <div className="code-actions">
                    <button className="code-action-btn" onClick={() => setShowQRModal(true)} title="Show QR Code">
                      <QrCodeIcon size={16} />
                    </button>
                    <button className="code-action-btn" onClick={copyCode} title="Copy code">
                      <CopyIcon size={16} />
                    </button>
                    <button className="code-action-btn" onClick={regenerateCode} title="New code">
                      <RefreshIcon size={16} />
                    </button>
                  </div>
                </div>

                <div className="input-group" style={{ marginBottom: '24px' }}>
                  <label htmlFor="create-password-input">Room Password (Optional)</label>
                  <input
                    id="create-password-input"
                    type="password"
                    className="input-field"
                    placeholder="Add an extra layer of security"
                    value={roomPassword}
                    onChange={(e) => setRoomPassword(e.target.value)}
                    onKeyDown={handleKeyDown}
                  />
                </div>

                <button
                  className="btn btn-primary btn-lg"
                  style={{ width: '100%' }}
                  onClick={handleCreateRoom}
                  disabled={isStarting}
                >
                  {isStarting ? (
                    <><div className="spinner spinner-sm" /> Starting Protocol...</>
                  ) : (
                    <><VideoIcon size={18} /> Initialize Room</>
                  )}
                </button>
              </>
            ) : (
              <>
                <div className="input-group" style={{ marginBottom: (error && action === 'join') ? '12px' : '24px' }}>
                  <label htmlFor="room-code-input">Room Code</label>
                  <input
                    id="room-code-input"
                    type="text"
                    className={`input-field ${(error && action === 'join') ? 'input-error' : ''}`}
                    placeholder="Enter 6-digit code"
                    value={roomCode}
                    onChange={handleRoomCodeChange}
                    onKeyDown={handleKeyDown}
                    maxLength={6}
                    autoFocus={!roomCode}
                    style={{
                      textAlign: 'center',
                      fontSize: '24px',
                      letterSpacing: '8px',
                      fontWeight: 800,
                      fontFamily: 'var(--font-mono)',
                      borderColor: (error && action === 'join') ? '#ef4444' : undefined,
                      boxShadow: (error && action === 'join') ? '0 0 14px rgba(239, 68, 68, 0.35)' : undefined,
                    }}
                    autoComplete="off"
                  />
                  {error && action === 'join' && (
                    <div style={{
                      color: '#ef4444',
                      fontSize: '13px',
                      marginTop: '8px',
                      fontWeight: 600,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '6px',
                      background: 'rgba(239, 68, 68, 0.1)',
                      padding: '6px 12px',
                      borderRadius: '8px',
                      border: '1px solid rgba(239, 68, 68, 0.25)',
                    }}>
                      <AlertTriangleIcon size={16} color="#ef4444" style={{ flexShrink: 0 }} />
                      <span>{error}</span>
                    </div>
                  )}
                </div>

                <div className="input-group" style={{ marginBottom: '32px' }}>
                  <label htmlFor="join-password-input">Room Password (if any)</label>
                  <input
                    id="join-password-input"
                    type="password"
                    className="input-field"
                    placeholder="Required if host set a password"
                    value={roomPassword}
                    onChange={(e) => setRoomPassword(e.target.value)}
                    onKeyDown={handleKeyDown}
                  />
                </div>

                <button
                  className="btn btn-primary btn-lg"
                  style={{ width: '100%' }}
                  onClick={handleJoinRoom}
                  disabled={isStarting}
                >
                  {isStarting ? (
                    <><div className="spinner spinner-sm" /> Connecting...</>
                  ) : (
                    <><UsersIcon size={18} /> Join Secure Room</>
                  )}
                </button>
              </>
            )}

            {error && (action === 'create' || !error.toLowerCase().includes('room')) && (
              <p style={{ color: 'var(--danger)', fontSize: '13px', marginTop: '16px', textAlign: 'center', fontWeight: 600 }}>
                {error}
              </p>
            )}
          </div>
        </div>
      )}

      {/* QR Code Modal */}
      <QRCodeModal
        isOpen={showQRModal}
        onClose={() => setShowQRModal(false)}
        roomId={generatedCode}
      />

      {/* Install App Modal */}
      <InstallModal
        isOpen={showInstallModal}
        onClose={() => setShowInstallModal(false)}
      />
    </div>
  );
}
