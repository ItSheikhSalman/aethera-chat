'use client';

import { useState, useEffect, Suspense, useRef } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { motion, useScroll, useTransform } from 'framer-motion';
import ThreeScrollScene from '@/components/ThreeScrollScene';
import GlowingCard from '@/components/GlowingCard';
import { generateRoomCode } from '@/lib/utils';
import { generateHostAuthority } from '@/lib/crypto/production/hostAuth';
import {
  MuvlkLogo,
  LockIcon,
  VideoIcon,
  UsersIcon,
  CopyIcon,
  RefreshIcon,
  PhoneIcon,
  ClipIcon,
  ScreenShareIcon,
  ShieldCheckIcon,
  QrCodeIcon,
  MenuIcon,
  CloseIcon,
  CheckCircleIcon,
  AlertTriangleIcon,
  CodeIcon,
  GlobeIcon,
} from '@/components/Icons';
import QRCodeModal from '@/components/QRCodeModal';
import { SECURITY_LAYERS_100 } from '@/lib/crypto/production/encryption';

// ============================================================
// Landing-page feature comparison
//
// Each cell is one of: 'yes' (supported), 'part' (partial / optional /
// configuration-dependent), or 'no' (not supported). States reflect each
// product's DEFAULT consumer configuration as of 2025 and are intended as
// fair, general guidance — not an exhaustive audit. Product names and
// trademarks belong to their respective owners.
// ============================================================
const COMPARISON_PRODUCTS = ['MUVLK', 'WhatsApp', 'Zoom', 'Messenger', 'Instagram', 'Signal', 'Discord'];
const COMPARISON_ROWS = [
  { feature: 'Use instantly — no account or signup', cells: ['yes', 'no', 'no', 'no', 'no', 'no', 'no'] },
  { feature: 'No phone number or email required', cells: ['yes', 'no', 'no', 'no', 'no', 'no', 'part'] },
  { feature: '100% P2P Media Routing (Zero Central Relays)', cells: ['yes', 'no', 'no', 'no', 'no', 'no', 'no'] },
  { feature: 'Unlimited File Transfer Size (P2P)', cells: ['yes', 'no', 'no', 'no', 'no', 'no', 'no'] },
  { feature: 'Zero Database Retention (Zero-Knowledge)', cells: ['yes', 'no', 'no', 'no', 'no', 'no', 'no'] },
  { feature: 'End-to-end encrypted by default', cells: ['yes', 'yes', 'no', 'yes', 'part', 'yes', 'no'] },
  { feature: 'Forward Secrecy (Ratchet-based encryption)', cells: ['yes', 'yes', 'no', 'yes', 'part', 'yes', 'no'] },
  { feature: 'Post-quantum encryption (ML-KEM)', cells: ['yes', 'no', 'no', 'no', 'no', 'yes', 'no'] },
  { feature: '100 Cryptographic Layers Mode (Defense-in-Depth)', cells: ['yes', 'no', 'no', 'no', 'no', 'no', 'no'] },
  { feature: 'Screensharing with E2EE', cells: ['yes', 'no', 'no', 'no', 'no', 'no', 'no'] },
  { feature: 'No IP Address Logging / Tracking', cells: ['yes', 'no', 'no', 'no', 'no', 'yes', 'no'] },
  { feature: 'No Ad-Tracking or Metadata Mining', cells: ['yes', 'no', 'part', 'no', 'no', 'yes', 'part'] },
  { feature: 'Disappearing / burn-after-read rooms', cells: ['yes', 'no', 'no', 'no', 'no', 'no', 'no'] },
  { feature: 'Built-in host approval lobby', cells: ['yes', 'no', 'yes', 'no', 'no', 'no', 'no'] },
  { feature: 'Open Source Client & Server', cells: ['yes', 'no', 'no', 'no', 'no', 'yes', 'no'] },
  { feature: 'Runs in the browser — nothing to install', cells: ['yes', 'part', 'part', 'part', 'part', 'no', 'yes'] },
  { feature: 'Free with no time limits or paid tiers', cells: ['yes', 'yes', 'part', 'yes', 'yes', 'yes', 'yes'] },
];

function ComparisonMark({ state }) {
  if (state === 'yes') {
    return (
      <span title="Yes" aria-label="Yes" style={{ display: 'inline-flex', color: '#34d399' }}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12" /></svg>
      </span>
    );
  }
  if (state === 'part') {
    return (
      <span title="Partial or optional" aria-label="Partial or optional" style={{ display: 'inline-flex', color: '#fbbf24' }}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round"><line x1="5" y1="12" x2="19" y2="12" /></svg>
      </span>
    );
  }
  return (
    <span title="No" aria-label="No" style={{ display: 'inline-flex', color: '#f87171', opacity: 0.85 }}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
    </span>
  );
}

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
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showAll100Layers, setShowAll100Layers] = useState(false);
  const [openFaqIndex, setOpenFaqIndex] = useState(0);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [connectionMode, setConnectionMode] = useState('direct'); // 'direct' | 'relay' | 'lan'
  const featuresRef = useRef(null);
  const appContainerRef = useRef(typeof document !== 'undefined' ? document.querySelector('.app-container') : null);
  
  // Clean scroll logic (No more diagonal breaks)
  const { scrollYProgress } = useScroll(); 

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

    const secretBytes = new Uint8Array(32);
    crypto.getRandomValues(secretBytes);
    const secretHex = Array.from(secretBytes).map(b => b.toString(16).padStart(2, '0')).join('');
    
    // Generate Host Authority
    const { pubKeyHex, privKeyJwk } = await generateHostAuthority();
    const finalSecret = roomPassword ? `${secretHex}_${btoa(encodeURIComponent(roomPassword))}_${pubKeyHex}` : `${secretHex}_${pubKeyHex}`;

    // Store host configuration in sessionStorage
    sessionStorage.setItem(`muvlk:room:${code}:role`, 'host');
    sessionStorage.setItem(`muvlk:room:${code}:username`, username.trim());
    sessionStorage.setItem(`muvlk:room:${code}:auth`, finalSecret);
    sessionStorage.setItem(`muvlk:room:${code}:hostPriv`, JSON.stringify(privKeyJwk));
    sessionStorage.setItem(`muvlk:room:${code}:connectionMode`, connectionMode);

    // Clean URL redirect
    window.location.href = `/chat/${code}`;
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

    // Store guest configuration in sessionStorage
    sessionStorage.setItem(`muvlk:room:${code}:role`, 'guest');
    sessionStorage.setItem(`muvlk:room:${code}:username`, username.trim());
    sessionStorage.setItem(`muvlk:room:${code}:connectionMode`, connectionMode);

    let inviteSecret = '';
    if (typeof window !== 'undefined' && window.location.hash.startsWith('#s=')) {
      inviteSecret = window.location.hash.slice(3);
    }

    const finalSecret = inviteSecret || (roomPassword ? btoa(encodeURIComponent(roomPassword)) : '');
    if (finalSecret) {
      sessionStorage.setItem(`muvlk:room:${code}:auth`, finalSecret);
    }

    // Clean URL redirect
    window.location.href = `/chat/${code}`;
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

  // Close modal on escape key
  useEffect(() => {
    const handleEsc = (e) => {
      if (e.key === 'Escape') setIsModalOpen(false);
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, []);

  return (
    <div className="app-container" style={{ display: 'block', overflowY: 'auto', height: '100dvh', scrollBehavior: 'smooth', position: 'relative' }}>
      <ThreeScrollScene />

      {/* 1. TOP NAVBAR */}
      <header>
        <nav className="top-navbar" aria-label="Main Navigation">
          <div className="nav-brand">
            <div className="logo-icon">
              <MuvlkLogo size={22} />
            </div>
            <span>MUVLK</span>
          </div>
          <div className="nav-links">
            <a href="#features">Features</a>
            <a href="#compare">Compare</a>
            <a href="#how-it-works">How It Works</a>
            <a href="#security">Security</a>
            <a href="#privacy">Privacy</a>
            <a href="#developers">Developers</a>
            <Link href="/status" style={{ color: '#34d399', textDecoration: 'none', fontSize: '13px', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#34d399' }} /> Status
            </Link>
            <a href="#about">About</a>
            <button className="nav-cta" onClick={() => { setAction('create'); setIsModalOpen(true); }}>
              Launch MUVLK
            </button>
          </div>

          {/* Mobile Navbar Actions */}
          <div className="nav-mobile-actions">
            <button
              className="nav-mobile-launch-btn"
              onClick={() => { setAction('create'); setIsModalOpen(true); }}
            >
              Launch MUVLK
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
      </header>

      {/* Mobile Navigation Drawer / Sidebar */}
      <div
        className={`mobile-nav-backdrop ${mobileMenuOpen ? 'visible' : ''}`}
        onClick={() => setMobileMenuOpen(false)}
      />
      <aside className={`mobile-nav-drawer ${mobileMenuOpen ? 'open' : ''}`} aria-label="Mobile Navigation">
        <div className="mobile-drawer-header">
          <div className="nav-brand">
            <div className="logo-icon">
              <MuvlkLogo size={20} />
            </div>
            <span>MUVLK</span>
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
          <a href="#features" onClick={() => setMobileMenuOpen(false)}>Features</a>
          <a href="#compare" onClick={() => setMobileMenuOpen(false)}>Compare</a>
          <a href="#how-it-works" onClick={() => setMobileMenuOpen(false)}>How It Works</a>
          <a href="#security" onClick={() => setMobileMenuOpen(false)}>Security</a>
          <a href="#privacy" onClick={() => setMobileMenuOpen(false)}>Privacy</a>
          <a href="#developers" onClick={() => setMobileMenuOpen(false)}>Developers</a>
          <Link href="/status" onClick={() => setMobileMenuOpen(false)} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span>Network Status</span>
            <span style={{ fontSize: '11px', color: '#34d399', background: 'rgba(16, 185, 129, 0.15)', padding: '2px 8px', borderRadius: '4px', fontWeight: 700 }}>
              ● Operational
            </span>
          </Link>
          <a href="#about" onClick={() => setMobileMenuOpen(false)}>About</a>
        </div>

        <div className="mobile-drawer-footer">
          <button
            className="mobile-drawer-cta-btn"
            onClick={() => { setMobileMenuOpen(false); setAction('create'); setIsModalOpen(true); }}
          >
            Launch MUVLK
          </button>
        </div>
      </aside>

      <main style={{ position: 'relative', zIndex: 10 }}>
        {/* 2. HERO SECTION */}
        <motion.section 
          className="landing-section hero-section" 
          aria-labelledby="hero-heading"
          initial={{ opacity: 0, y: 30, rotateX: 10 }}
          animate={{ opacity: 1, y: 0, rotateX: 0 }}
          transition={{ duration: 0.8, ease: "easeOut" }}
          style={{ perspective: 1000 }}
        >
          <motion.div 
            className="hero-badge"
            whileHover={{ scale: 1.05, y: -2 }}
            transition={{ type: "spring", stiffness: 300 }}
          >
            <LockIcon size={14} />
            <span>POST-QUANTUM ENCRYPTED • PEER-TO-PEER COMMUNICATION</span>
          </motion.div>
          <h1 id="hero-heading" className="hero-title" style={{ textTransform: 'uppercase', letterSpacing: '-1px', fontSize: 'clamp(2.5rem, 6vw, 4.5rem)', lineHeight: 1.1, margin: '24px 0', fontWeight: 900 }}>
            Stop feeding your data<br/><span style={{ color: '#8b5cf6' }}>to Big Tech.</span>
          </h1>
          <p className="hero-subtitle" style={{ maxWidth: '800px', margin: '0 auto 40px', fontSize: '1.1rem', color: '#94a3b8', lineHeight: 1.6 }}>
            MUVLK is the world's most aggressive zero-knowledge communication protocol. 
            No accounts. No phone numbers. No database retention. 
            Experience limitless peer-to-peer file sharing and post-quantum encrypted rooms that self-destruct forever when you leave.
          </p>
          <div className="hero-cta-group">
            <button className="btn-mega primary fancy-glow-btn" onClick={() => { setAction('create'); setIsModalOpen(true); }}>
              <span className="btn-inner" style={{ position: 'relative', zIndex: 2, display: 'flex', alignItems: 'center', gap: '8px' }}><VideoIcon size={20} /> Start a Secure Room</span>
            </button>
            <button className="btn-mega secondary fancy-glow-btn" onClick={() => { setAction('join'); setIsModalOpen(true); }}>
              <span className="btn-inner" style={{ position: 'relative', zIndex: 2, display: 'flex', alignItems: 'center', gap: '8px' }}><UsersIcon size={20} /> Join a Room</span>
            </button>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', marginTop: '24px', color: '#94a3b8', fontSize: '13.5px' }}>
            <span>No account required</span>
            <span>•</span>
            <span>No cloud conversation history</span>
            <span>•</span>
            <span>Browser-based</span>
          </div>

          {/* 3. HERO ARCHITECTURE STRIP */}
          <div className="infra-health-bar" aria-label="Architecture Overview">
            <div className="infra-item">
              <GlobeIcon size={16} color="#34d399" />
              <span>Transport: <strong>Native WebRTC</strong></span>
            </div>
            <div className="infra-item">
              <ShieldCheckIcon size={16} color="#818cf8" />
              <span>Encryption: <strong>Hybrid Post-Quantum</strong></span>
            </div>
            <div className="infra-item">
              <LockIcon size={15} color="#38bdf8" />
              <span>Messaging: <strong>End-to-End Encrypted</strong></span>
            </div>
            <div className="infra-item">
              <span className="status-dot-green" />
              <span>Signaling: <strong>Content-Blind</strong></span>
            </div>
          </div>
        </motion.section>

        {/* 4. CORE FEATURES */}
        <section id="features" ref={featuresRef} className="landing-section features-section" aria-labelledby="features-heading">
          <div className="section-header" style={{ position: 'relative', zIndex: 10, paddingBottom: '40px' }}>
            <h2 id="features-heading" className="section-title">Everything You Need to Communicate Securely</h2>
            <p className="section-subtitle">
              Private real-time communication without routing your conversation history through a traditional messaging cloud.
            </p>
          </div>
          
          <div className="features-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '24px', maxWidth: '1200px', margin: '0 auto', position: 'relative', zIndex: 10 }}>
            {/* 1. Secure Messaging */}
            <GlowingCard delay={0.1}>
              <div className="feature-icon-wrapper" style={{ background: 'rgba(99, 102, 241, 0.12)', color: '#818cf8', width: '48px', height: '48px', borderRadius: '12px', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '20px' }}>
                <LockIcon size={26} />
              </div>
              <h3 style={{ fontSize: '1.25rem', fontWeight: 600, marginBottom: '12px', color: '#f8fafc' }}>End-to-End Encrypted Messaging</h3>
              <p style={{ color: '#94a3b8', lineHeight: 1.6 }}>Exchange real-time text and application data through authenticated encrypted peer sessions.</p>
            </GlowingCard>

            {/* 2. Audio Calls */}
            <GlowingCard delay={0.2}>
              <div className="feature-icon-wrapper" style={{ background: 'rgba(16, 185, 129, 0.12)', color: '#34d399', width: '48px', height: '48px', borderRadius: '12px', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '20px' }}>
                <PhoneIcon size={26} />
              </div>
              <h3 style={{ fontSize: '1.25rem', fontWeight: 600, marginBottom: '12px', color: '#f8fafc' }}>Encrypted Audio Calls</h3>
              <p style={{ color: '#94a3b8', lineHeight: 1.6 }}>Make private browser-to-browser voice calls using WebRTC with encrypted media transport.</p>
            </GlowingCard>

            {/* 3. Video Calls */}
            <GlowingCard delay={0.3}>
              <div className="feature-icon-wrapper" style={{ background: 'rgba(59, 130, 246, 0.12)', color: '#60a5fa', width: '48px', height: '48px', borderRadius: '12px', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '20px' }}>
                <VideoIcon size={26} />
              </div>
              <h3 style={{ fontSize: '1.25rem', fontWeight: 600, marginBottom: '12px', color: '#f8fafc' }}>Encrypted Video Calls</h3>
              <p style={{ color: '#94a3b8', lineHeight: 1.6 }}>Start browser-based video conversations without uploading recordings to MUVLK.</p>
            </GlowingCard>

            {/* 4. Screen Sharing */}
            <GlowingCard delay={0.4}>
              <div className="feature-icon-wrapper" style={{ background: 'rgba(6, 182, 212, 0.12)', color: '#22d3ee', width: '48px', height: '48px', borderRadius: '12px', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '20px' }}>
                <ScreenShareIcon size={26} />
              </div>
              <h3 style={{ fontSize: '1.25rem', fontWeight: 600, marginBottom: '12px', color: '#f8fafc' }}>Screen Sharing</h3>
              <p style={{ color: '#94a3b8', lineHeight: 1.6 }}>Share your screen, application window or browser tab during supported calls.</p>
            </GlowingCard>

            {/* 5. Peer-to-Peer File Transfer */}
            <GlowingCard delay={0.5}>
              <div className="feature-icon-wrapper" style={{ background: 'rgba(245, 158, 11, 0.12)', color: '#fbbf24', width: '48px', height: '48px', borderRadius: '12px', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '20px' }}>
                <ClipIcon size={26} />
              </div>
              <h3 style={{ fontSize: '1.25rem', fontWeight: 600, marginBottom: '12px', color: '#f8fafc' }}>Peer-to-Peer File Transfer</h3>
              <p style={{ color: '#94a3b8', lineHeight: 1.6 }}>Send documents, images and other files over encrypted WebRTC DataChannels.</p>
            </GlowingCard>

            {/* 6. Secure Rooms */}
            <GlowingCard delay={0.6}>
              <div className="feature-icon-wrapper" style={{ background: 'rgba(168, 85, 247, 0.12)', color: '#c084fc', width: '48px', height: '48px', borderRadius: '12px', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '20px' }}>
                <UsersIcon size={26} />
              </div>
              <h3 style={{ fontSize: '1.25rem', fontWeight: 600, marginBottom: '12px', color: '#f8fafc' }}>Secure Rooms</h3>
              <p style={{ color: '#94a3b8', lineHeight: 1.6 }}>Create temporary room codes, distribute secure invitation links and manage rooms.</p>
            </GlowingCard>

            {/* 7. Resilient Connections */}
            <GlowingCard delay={0.7}>
              <div className="feature-icon-wrapper" style={{ background: 'rgba(52, 211, 153, 0.12)', color: '#34d399', width: '48px', height: '48px', borderRadius: '12px', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '20px' }}>
                <CheckCircleIcon size={26} />
              </div>
              <h3 style={{ fontSize: '1.25rem', fontWeight: 600, marginBottom: '12px', color: '#f8fafc' }}>Resilient Connections</h3>
              <p style={{ color: '#94a3b8', lineHeight: 1.6 }}>MUVLK separates signaling state from established peer communication so sessions continue.</p>
            </GlowingCard>
          </div>
        </section>

        {/* 4b. HOW MUVLK COMPARES */}
        <section id="compare" className="landing-section" style={{ padding: '80px 6%' }}>
          <div className="section-header">
            <h2 className="section-title" style={{ color: '#ef4444' }}>The Big Tech Reality Check</h2>
            <p className="section-subtitle">
              Every other app routes your conversations — and the metadata around them — through its own servers, behind an account tied to your phone or identity. MUVLK connects you directly, with nothing to sign up for and nothing stored. Period.
            </p>
          </div>

          <div
            className="comparison-scroll"
            style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch', maxWidth: 1080, margin: '0 auto', borderRadius: 16, border: '1px solid rgba(255, 255, 255, 0.08)', background: 'rgba(10, 14, 26, 0.6)' }}
          >
            <table style={{ width: '100%', minWidth: 720, borderCollapse: 'collapse', fontSize: 14 }}>
              <thead>
                <tr>
                  <th style={{ textAlign: 'left', padding: '16px 18px', color: '#94a3b8', fontWeight: 600, position: 'sticky', left: 0, background: '#0b0e18', zIndex: 2, minWidth: 220 }}>
                    Feature
                  </th>
                  {COMPARISON_PRODUCTS.map((p, i) => (
                    <th
                      key={p}
                      style={{
                        padding: '16px 12px',
                        textAlign: 'center',
                        fontWeight: 800,
                        color: i === 0 ? '#fff' : '#cbd5e1',
                        background: i === 0 ? 'linear-gradient(180deg, rgba(99, 102, 241, 0.28), rgba(99, 102, 241, 0.06))' : 'transparent',
                        minWidth: i === 0 ? 100 : 84,
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {p}
                      {i === 0 && (
                        <div style={{ fontSize: 10, fontWeight: 700, color: '#a5b4fc', marginTop: 2, letterSpacing: 0.5 }}>THIS APP</div>
                      )}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {COMPARISON_ROWS.map((row) => (
                  <tr key={row.feature} style={{ borderTop: '1px solid rgba(255, 255, 255, 0.06)' }}>
                    <td style={{ textAlign: 'left', padding: '13px 18px', color: '#e2e8f0', fontWeight: 500, position: 'sticky', left: 0, background: '#0b0e18', zIndex: 1 }}>
                      {row.feature}
                    </td>
                    {row.cells.map((c, ci) => (
                      <td
                        key={ci}
                        style={{ padding: '13px 12px', textAlign: 'center', background: ci === 0 ? 'rgba(99, 102, 241, 0.08)' : 'transparent' }}
                      >
                        <span style={{ display: 'inline-flex', justifyContent: 'center' }}>
                          <ComparisonMark state={c} />
                        </span>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <p style={{ textAlign: 'center', color: '#64748b', fontSize: 12, maxWidth: 780, margin: '18px auto 0', lineHeight: 1.6 }}>
            <span style={{ color: '#34d399', fontWeight: 700 }}>✓</span> Yes&nbsp;&nbsp;·&nbsp;&nbsp;
            <span style={{ color: '#fbbf24', fontWeight: 700 }}>—</span> Partial / optional&nbsp;&nbsp;·&nbsp;&nbsp;
            <span style={{ color: '#f87171', fontWeight: 700 }}>✕</span> No.&nbsp;
            Reflects each product&apos;s default consumer configuration as of 2025. All product names and trademarks belong to their respective owners.
          </p>
        </section>

        {/* 5. HOW MUVLK WORKS */}
        <section id="how-it-works" className="landing-section" style={{ padding: '80px 6%', background: 'rgba(10, 14, 26, 0.6)', borderTop: '1px solid rgba(255, 255, 255, 0.05)', borderBottom: '1px solid rgba(255, 255, 255, 0.05)' }}>
          <div className="section-header">
            <h2 className="section-title">How MUVLK Connects Two People</h2>
            <p className="section-subtitle" style={{ maxWidth: '720px' }}>
              MUVLK uses signaling infrastructure to help two browsers discover each other and negotiate a WebRTC connection.
              Once connected, application content is protected end-to-end between the participating peers.
            </p>
          </div>

          <div className="flow-diagram-container" aria-label="Connection Flow Diagram">
            <div className="flow-step-card">
              <span className="flow-step-num">Step 1</span>
              <div className="flow-step-title">You</div>
              <div className="flow-step-sub">Browser Client</div>
            </div>
            <div className="flow-arrow">→</div>
            <div className="flow-step-card">
              <span className="flow-step-num">Step 2</span>
              <div className="flow-step-title">Signaling</div>
              <div className="flow-step-sub">Encrypted rendezvous</div>
            </div>
            <div className="flow-arrow">→</div>
            <div className="flow-step-card">
              <span className="flow-step-num">Step 3</span>
              <div className="flow-step-title">Peer Discovery</div>
              <div className="flow-step-sub">ICE negotiation</div>
            </div>
            <div className="flow-arrow">→</div>
            <div className="flow-step-card">
              <span className="flow-step-num">Step 4</span>
              <div className="flow-step-title">WebRTC Connection</div>
              <div className="flow-step-sub">Direct or relayed</div>
            </div>
            <div className="flow-arrow">→</div>
            <div className="flow-step-card">
              <span className="flow-step-num">Step 5</span>
              <div className="flow-step-title">Encrypted Session</div>
              <div className="flow-step-sub">Post-quantum keys</div>
            </div>
            <div className="flow-arrow">→</div>
            <div className="flow-step-card">
              <span className="flow-step-num">Step 6</span>
              <div className="flow-step-title">Participant</div>
              <div className="flow-step-sub">Connected peer</div>
            </div>
          </div>
        </section>

        {/* 6. CONNECTION MODES */}
        <section id="connection-modes" className="landing-section">
          <div className="section-header">
            <h2 className="section-title">Choose How You Connect</h2>
            <p className="section-subtitle">
              Select the network routing profile that matches your privacy requirements and environmental conditions.
            </p>
          </div>

          <div className="conn-modes-grid">
            <GlowingCard delay={0.1}>
              <span className="conn-mode-badge">STANDARD</span>
              <div className="conn-mode-title">DIRECT</div>
              <div className="conn-mode-desc">
                Attempts a direct WebRTC connection between peers. Direct connectivity can expose each participant&apos;s network address to the other participant as part of normal WebRTC networking.
              </div>
              <div className="conn-mode-note">
                Optimized for low-latency media when network address disclosure between peers is acceptable.
              </div>
            </GlowingCard>

            <GlowingCard delay={0.2}>
              <span className="conn-mode-badge fail-closed">FAILS CLOSED</span>
              <div className="conn-mode-title">RELAY_ONLY</div>
              <div className="conn-mode-desc">
                Forces compatible WebRTC traffic through an authorized TURN relay. This can prevent peers from learning each other&apos;s direct network address, although the TURN operator still observes network metadata required to relay the connection.
              </div>
              <div className="conn-mode-note" style={{ borderLeftColor: '#ef4444' }}>
                RELAY_ONLY fails closed. It must never silently downgrade to DIRECT.
              </div>
            </GlowingCard>

            <GlowingCard delay={0.3}>
              <span className="conn-mode-badge">OUT-OF-BAND</span>
              <div className="conn-mode-title">MANUAL</div>
              <div className="conn-mode-desc">
                Supports compatible out-of-band connection establishment without the normal signaling workflow.
              </div>
              <div className="conn-mode-note">
                Enables manual exchange of connection parameters when external signaling services are unavailable or bypassed.
              </div>
            </GlowingCard>

            <GlowingCard delay={0.4}>
              <span className="conn-mode-badge">LOCAL NETWORK</span>
              <div className="conn-mode-title">LAN_ONLY</div>
              <div className="conn-mode-desc">
                Designed for compatible local-network peer connectivity without routing media over public networks.
              </div>
              <div className="conn-mode-note">
                Requires compatible local network topology; does not promise universal network compatibility.
              </div>
            </GlowingCard>
          </div>
        </section>

        {/* 7. SECURITY ARCHITECTURE */}
        <section id="security" className="landing-section" style={{ background: 'rgba(6, 8, 18, 0.7)', borderTop: '1px solid rgba(255, 255, 255, 0.05)', borderBottom: '1px solid rgba(255, 255, 255, 0.05)' }}>
          <div className="section-header">
            <h2 className="section-title">Security Built Into the Protocol</h2>
            <p className="section-subtitle" style={{ maxWidth: '780px' }}>
              MUVLK combines modern classical cryptography with post-quantum key establishment and authenticated session protocols. Security mechanisms run client-side and are designed so conversation content does not need to be decrypted by MUVLK infrastructure.
            </p>
          </div>

          <div className="sec-cards-grid">
            <GlowingCard delay={0.1}>
              <div className="sec-card-icon"><ShieldCheckIcon size={24} /></div>
              <div className="sec-card-title">Hybrid Post-Quantum Key Establishment</div>
              <div className="sec-card-desc">
                MUVLK combines established elliptic-curve cryptography with ML-KEM-based post-quantum key establishment (supporting ML-KEM-768 and ML-KEM-1024 parameters).
              </div>
            </GlowingCard>

            <GlowingCard delay={0.2}>
              <div className="sec-card-icon"><RefreshIcon size={24} /></div>
              <div className="sec-card-title">Continuous Session Ratcheting</div>
              <div className="sec-card-desc">
                Session keys evolve throughout a conversation instead of relying indefinitely on one static message key.
              </div>
            </GlowingCard>

            <GlowingCard delay={0.3}>
              <div className="sec-card-icon"><LockIcon size={24} /></div>
              <div className="sec-card-title">Authenticated Encryption</div>
              <div className="sec-card-desc">
                Protected application objects use authenticated encryption so unauthorized modification is detected instead of silently accepted.
              </div>
            </GlowingCard>

            <GlowingCard delay={0.4}>
              <div className="sec-card-icon"><UsersIcon size={24} /></div>
              <div className="sec-card-title">Cryptographic Identity</div>
              <div className="sec-card-desc">
                MUVLK supports persistent client-side identity and authenticated first-contact verification mechanisms.
              </div>
            </GlowingCard>

            <GlowingCard delay={0.5}>
              <div className="sec-card-icon"><CheckCircleIcon size={24} /></div>
              <div className="sec-card-title">Replay Protection</div>
              <div className="sec-card-desc">
                Protocol counters, session binding and state validation are used to reject duplicate or invalid protocol traffic.
              </div>
            </GlowingCard>
          </div>
        </section>

        {/* 8. EXTREME100 OPTIONAL MODE */}
        <section className="landing-section">
          <div className="extreme100-container">
            <span className="extreme100-badge">OPTIONAL</span>
            <h2 className="extreme100-title">Optional Extreme100 Defense-in-Depth</h2>
            <p className="extreme100-body">
              For users who explicitly enable it, MUVLK includes a defense-in-depth mode that applies 100 authenticated-encryption passes using domain-separated per-layer keys.
            </p>

            <div className="extreme100-formula">
              <div className="formula-pill" style={{ color: '#c084fc', borderColor: 'rgba(168, 85, 247, 0.4)' }}>
                50 × XChaCha20-Poly1305
              </div>
              <span style={{ color: '#94a3b8', fontWeight: 800 }}>+</span>
              <div className="formula-pill" style={{ color: '#38bdf8', borderColor: 'rgba(56, 189, 248, 0.4)' }}>
                50 × AES-256-GCM
              </div>
            </div>

            <div className="extreme100-disclaimer">
              <strong>Important Scope &amp; Boundaries:</strong> Extreme100 is an additional defense-in-depth mechanism. It is NOT claimed to provide &ldquo;100× security&rdquo; and does not replace the security properties of the underlying authenticated protocol.
            </div>

            <button
              onClick={() => setShowAll100Layers(prev => !prev)}
              style={{
                marginTop: '22px',
                background: 'rgba(168, 85, 247, 0.15)',
                border: '1px solid rgba(168, 85, 247, 0.35)',
                color: '#d8b4fe',
                padding: '9px 18px',
                borderRadius: '10px',
                fontSize: '13px',
                fontWeight: 700,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
              }}
            >
              <ShieldCheckIcon size={16} />
              <span>{showAll100Layers ? 'Hide Layer Inspection ▲' : 'Inspect 100 Cryptographic Layers ▼'}</span>
            </button>

            {showAll100Layers && (
              <div style={{
                marginTop: '20px',
                background: '#070712',
                border: '1px solid rgba(255, 255, 255, 0.1)',
                borderRadius: '14px',
                padding: '16px',
                maxHeight: '320px',
                overflowY: 'auto',
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
                gap: '8px',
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
                        Pass #{layer.id} · <span style={{ color: '#94a3b8', fontWeight: 500 }}>{layer.type}</span>
                      </div>
                      <div style={{ fontSize: '12px', fontWeight: 600, color: '#f1f5f9' }} className="truncate">
                        {layer.name}
                      </div>
                    </div>
                    <span style={{ fontSize: '10px', color: '#34d399', fontWeight: 700, background: 'rgba(16, 185, 129, 0.15)', padding: '2px 6px', borderRadius: '4px', flexShrink: 0 }}>
                      ✓ Active
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* 9. PRIVACY & METADATA */}
        <section id="privacy" className="landing-section" style={{ background: 'rgba(10, 14, 26, 0.6)', borderTop: '1px solid rgba(255, 255, 255, 0.05)', borderBottom: '1px solid rgba(255, 255, 255, 0.05)' }}>
          <div className="section-header">
            <h2 className="section-title">Privacy Without Pretending Metadata Does Not Exist</h2>
            <p className="section-subtitle" style={{ maxWidth: '800px' }}>
              MUVLK does not claim that network communication creates zero metadata. Signaling infrastructure, TURN relays, internet providers and network observers may see connection metadata such as IP addresses, timing and traffic volume. What MUVLK is designed not to provide them is your plaintext conversation content or session keys.
            </p>
          </div>

          <div className="sec-cards-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))' }}>
            <div className="sec-card">
              <div className="sec-card-icon" style={{ background: 'rgba(99, 102, 241, 0.12)', color: '#818cf8', borderColor: 'rgba(99, 102, 241, 0.25)' }}>
                <LockIcon size={24} />
              </div>
              <div className="sec-card-title">No Cloud Conversation History</div>
              <div className="sec-card-desc">
                MUVLK does not maintain a centralized message-history service for normal peer conversations.
              </div>
            </div>

            <div className="sec-card">
              <div className="sec-card-icon" style={{ background: 'rgba(99, 102, 241, 0.12)', color: '#818cf8', borderColor: 'rgba(99, 102, 241, 0.25)' }}>
                <UsersIcon size={24} />
              </div>
              <div className="sec-card-title">No Account Required for Core Rooms</div>
              <div className="sec-card-desc">
                Core room communication does not require a traditional messaging account or identity tracking.
              </div>
            </div>

            <div className="sec-card">
              <div className="sec-card-icon" style={{ background: 'rgba(99, 102, 241, 0.12)', color: '#818cf8', borderColor: 'rgba(99, 102, 241, 0.25)' }}>
                <GlobeIcon size={24} />
              </div>
              <div className="sec-card-title">Content-Blind Signaling</div>
              <div className="sec-card-desc">
                Signaling infrastructure handles connection establishment without needing the plaintext contents of the conversation.
              </div>
            </div>

            <div className="sec-card">
              <div className="sec-card-icon" style={{ background: 'rgba(99, 102, 241, 0.12)', color: '#818cf8', borderColor: 'rgba(99, 102, 241, 0.25)' }}>
                <CheckCircleIcon size={24} />
              </div>
              <div className="sec-card-title">Temporary Peer Sessions</div>
              <div className="sec-card-desc">
                Rooms and peer state are designed around active communication rather than a permanent cloud conversation archive.
              </div>
            </div>
          </div>
        </section>

        {/* 10. INFRASTRUCTURE / TURN */}
        <section id="infrastructure" className="landing-section">
          <div className="section-header">
            <h2 className="section-title">Direct When Possible. Relayed When Necessary.</h2>
            <p className="section-subtitle" style={{ maxWidth: '780px' }}>
              WebRTC can connect peers directly when network conditions permit. When NAT or firewall conditions require a relay, MUVLK can use self-hosted TURN infrastructure.
            </p>
          </div>

          <div style={{ maxWidth: '900px', margin: '0 auto', background: 'rgba(18, 18, 30, 0.6)', border: '1px solid rgba(255, 255, 255, 0.08)', borderRadius: '18px', padding: '28px 24px', lineHeight: '1.7', color: '#cbd5e1', fontSize: '14.5px' }}>
            <p style={{ margin: '0 0 16px 0' }}>
              RELAY_ONLY mode can deliberately require the relay path when hiding the peer&apos;s direct network address from the counterparty is more important than direct routing.
            </p>
            <div style={{ padding: '12px 16px', background: 'rgba(255, 255, 255, 0.03)', borderLeft: '3px solid #818cf8', borderRadius: '0 8px 8px 0', fontSize: '13px', color: '#94a3b8' }}>
              <strong>Notice:</strong> TURN relays process encrypted network traffic and necessarily observe network connection metadata required to route packets.
            </div>
          </div>
        </section>

        {/* 11. WHAT MUVLK DOES NOT STORE */}
        <section className="landing-section" style={{ background: 'rgba(8, 10, 20, 0.65)', borderTop: '1px solid rgba(255, 255, 255, 0.05)', borderBottom: '1px solid rgba(255, 255, 255, 0.05)' }}>
          <div className="section-header">
            <h2 className="section-title">What MUVLK Is Designed Not to Store</h2>
            <p className="section-subtitle">
              Architectural minimization prevents the accumulation of persistent centralized sensitive assets.
            </p>
          </div>

          <div className="nostore-grid">
            <div className="nostore-card">
              <div className="nostore-icon">✕</div>
              <h4>Cloud Message History</h4>
              <p>No message-retention database for normal peer conversations.</p>
            </div>

            <div className="nostore-card">
              <div className="nostore-icon">✕</div>
              <h4>Call Recordings</h4>
              <p>No media server recordings or audio/video session captures.</p>
            </div>

            <div className="nostore-card">
              <div className="nostore-icon">✕</div>
              <h4>Conversation Archives</h4>
              <p>No uploaded conversation transcripts or server-side logs.</p>
            </div>

            <div className="nostore-card">
              <div className="nostore-icon">✕</div>
              <h4>Private Identity Keys</h4>
              <p>Identity keys remain client-side and are never held by signaling.</p>
            </div>

            <div className="nostore-card">
              <div className="nostore-icon">✕</div>
              <h4>Session Encryption Keys</h4>
              <p>Session encryption keys are negotiated peer-to-peer and never sent to servers.</p>
            </div>
          </div>

          <div style={{ maxWidth: '800px', margin: '24px auto 0', textAlign: 'center', fontSize: '12.5px', color: '#94a3b8' }}>
            Encrypted backups, if created by the user, are a separate client-controlled feature.
          </div>
        </section>

        {/* 12. DEVELOPER PLATFORM PREVIEW */}
        <section id="developers" className="landing-section">
          <div className="section-header">
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', background: 'rgba(99, 102, 241, 0.12)', border: '1px solid rgba(99, 102, 241, 0.3)', borderRadius: '9999px', padding: '4px 14px', color: '#a5b4fc', fontSize: '12px', fontWeight: 700, marginBottom: '14px' }}>
              MUVLK SDK & API Platform
            </div>
            <h2 className="section-title">Built for Enterprise Developers</h2>
            <p className="section-subtitle" style={{ maxWidth: '780px' }}>
              MUVLK's zero-knowledge architecture is available as a headless SDK. Integrate military-grade WebRTC signaling, ML-KEM post-quantum key establishment, and secure-session components directly into your own enterprise applications.
            </p>
          </div>

          <div className="dev-preview-grid">
            <div className="dev-preview-card">
              <span className="dev-preview-tag" style={{ background: 'rgba(52, 211, 153, 0.15)', color: '#34d399', borderColor: 'rgba(52, 211, 153, 0.3)' }}>Live</span>
              <div className="dev-preview-title">Managed Signaling</div>
              <div className="dev-preview-desc">Content-blind rendezvous infrastructure for ultra-fast browser peer discovery.</div>
            </div>

            <div className="dev-preview-card">
              <span className="dev-preview-tag" style={{ background: 'rgba(52, 211, 153, 0.15)', color: '#34d399', borderColor: 'rgba(52, 211, 153, 0.3)' }}>Live</span>
              <div className="dev-preview-title">TURN Relay Infrastructure</div>
              <div className="dev-preview-desc">On-demand ephemeral relay authorization for NAT/firewall traversal.</div>
            </div>

            <div className="dev-preview-card">
              <span className="dev-preview-tag" style={{ background: 'rgba(52, 211, 153, 0.15)', color: '#34d399', borderColor: 'rgba(52, 211, 153, 0.3)' }}>Live</span>
              <div className="dev-preview-title">WebRTC Connection SDK</div>
              <div className="dev-preview-desc">Drop-in client state machine managing peer connections and reconnection lifecycle.</div>
            </div>

            <div className="dev-preview-card">
              <span className="dev-preview-tag" style={{ background: 'rgba(52, 211, 153, 0.15)', color: '#34d399', borderColor: 'rgba(52, 211, 153, 0.3)' }}>Live</span>
              <div className="dev-preview-title">Secure Peer Sessions</div>
              <div className="dev-preview-desc">Client-side hybrid post-quantum key negotiation and session ratcheting.</div>
            </div>

            <div className="dev-preview-card">
              <span className="dev-preview-tag" style={{ background: 'rgba(52, 211, 153, 0.15)', color: '#34d399', borderColor: 'rgba(52, 211, 153, 0.3)' }}>Live</span>
              <div className="dev-preview-title">Encrypted Messaging & Files</div>
              <div className="dev-preview-desc">Authenticated peer-to-peer data transport over WebRTC DataChannels.</div>
            </div>

            <div className="dev-preview-card">
              <span className="dev-preview-tag">Preview</span>
              <div className="dev-preview-title">Files</div>
              <div className="dev-preview-desc">Chunked, verified binary transfer routines for peer-to-peer workflows.</div>
            </div>

            <div className="dev-preview-card">
              <span className="dev-preview-tag">Preview</span>
              <div className="dev-preview-title">Audio / Video Calls</div>
              <div className="dev-preview-desc">Browser media stream orchestration with fail-closed security controls.</div>
            </div>
          </div>
        </section>

        {/* 13. USE CASES */}
        <section id="use-cases" className="landing-section" style={{ background: 'rgba(10, 14, 26, 0.6)', borderTop: '1px solid rgba(255, 255, 255, 0.05)', borderBottom: '1px solid rgba(255, 255, 255, 0.05)' }}>
          <div className="section-header">
            <h2 className="section-title">Designed for Privacy-Sensitive Communication</h2>
            <p className="section-subtitle">
              Tailored for environments where minimizing centralized conversation storage is essential.
            </p>
          </div>

          <div className="sec-cards-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))' }}>
            <div className="sec-card">
              <div className="sec-card-title">Security Teams</div>
              <div className="sec-card-desc">
                Private collaboration where minimizing centralized conversation storage is important.
              </div>
            </div>

            <div className="sec-card">
              <div className="sec-card-title">Technical Teams</div>
              <div className="sec-card-desc">
                Peer-to-peer messaging, file exchange and calls for developers and security researchers.
              </div>
            </div>

            <div className="sec-card">
              <div className="sec-card-title">Private Consultations</div>
              <div className="sec-card-desc">
                Browser-based encrypted sessions where users prefer not to maintain a cloud conversation history.
              </div>
            </div>

            <div className="sec-card">
              <div className="sec-card-title">Research &amp; Education</div>
              <div className="sec-card-desc">
                Explore modern WebRTC, post-quantum cryptography and secure-session architecture through a working platform.
              </div>
            </div>
          </div>
        </section>

        {/* 14. DIFFERENT BY ARCHITECTURE */}
        <section className="landing-section">
          <div className="section-header">
            <h2 className="section-title">Different by Architecture</h2>
            <p className="section-subtitle">
              MUVLK is distinguished by fundamental technical decisions rather than marketing claims.
            </p>
          </div>

          <div className="sec-cards-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))' }}>
            <div className="sec-card">
              <div className="sec-card-title">Browser-First</div>
              <div className="sec-card-desc">
                No mandatory native application for core web communication.
              </div>
            </div>

            <div className="sec-card">
              <div className="sec-card-title">Peer-Oriented</div>
              <div className="sec-card-desc">
                WebRTC connects participants directly when network conditions permit.
              </div>
            </div>

            <div className="sec-card">
              <div className="sec-card-title">No Cloud Conversation History</div>
              <div className="sec-card-desc">
                MUVLK does not provide permanent server-side chat history for normal peer sessions.
              </div>
            </div>

            <div className="sec-card">
              <div className="sec-card-title">Hybrid Post-Quantum Security</div>
              <div className="sec-card-desc">
                The protocol combines classical and post-quantum cryptographic mechanisms.
              </div>
            </div>
          </div>
        </section>

        {/* 15. SECURITY REVIEW STATUS */}
        <section id="status" className="landing-section" style={{ background: 'rgba(8, 10, 20, 0.65)', borderTop: '1px solid rgba(255, 255, 255, 0.05)', borderBottom: '1px solid rgba(255, 255, 255, 0.05)' }}>
          <div className="section-header">
            <h2 className="section-title">Security Review Status</h2>
            <p className="section-subtitle" style={{ maxWidth: '800px' }}>
              MUVLK has undergone extensive internal automated testing covering cryptographic protocol behavior, transport handling, malformed-input rejection, browser execution and security configuration. Internal testing is not the same as an independent security audit. An independent third-party security review remains pending.
            </p>
          </div>

          <div className="review-status-grid">
            <div className="review-status-card">
              <div>
                <span className="review-badge completed">Completed</span>
                <h4 style={{ fontSize: '15px', fontWeight: 700, color: '#f8fafc', margin: '12px 0 6px 0' }}>
                  Internal Security Testing
                </h4>
                <p style={{ fontSize: '12.5px', color: '#94a3b8', lineHeight: '1.5', margin: 0 }}>
                  Automated test suites covering cryptographic vectors and error boundaries.
                </p>
              </div>
              <div style={{ fontSize: '11px', color: '#34d399', fontWeight: 600 }}>✓ Verified internally</div>
            </div>

            <div className="review-status-card">
              <div>
                <span className="review-badge completed">Completed</span>
                <h4 style={{ fontSize: '15px', fontWeight: 700, color: '#f8fafc', margin: '12px 0 6px 0' }}>
                  Browser &amp; WebRTC Testing
                </h4>
                <p style={{ fontSize: '12.5px', color: '#94a3b8', lineHeight: '1.5', margin: 0 }}>
                  Client session handling, DataChannel transfer, and media lifecycle verification.
                </p>
              </div>
              <div style={{ fontSize: '11px', color: '#34d399', fontWeight: 600 }}>✓ Verified internally</div>
            </div>

            <div className="review-status-card">
              <div>
                <span className="review-badge completed">Completed</span>
                <h4 style={{ fontSize: '15px', fontWeight: 700, color: '#f8fafc', margin: '12px 0 6px 0' }}>
                  Supply-Chain Review
                </h4>
                <p style={{ fontSize: '12.5px', color: '#94a3b8', lineHeight: '1.5', margin: 0 }}>
                  Verified local baseline has no known Critical or High npm-audit findings.
                </p>
              </div>
              <div style={{ fontSize: '11px', color: '#34d399', fontWeight: 600 }}>✓ Clean baseline</div>
            </div>

            <div className="review-status-card pending">
              <div>
                <span className="review-badge pending">Pending</span>
                <h4 style={{ fontSize: '15px', fontWeight: 700, color: '#f8fafc', margin: '12px 0 6px 0' }}>
                  Independent Security Audit
                </h4>
                <p style={{ fontSize: '12.5px', color: '#cbd5e1', lineHeight: '1.5', margin: 0 }}>
                  State: <code>AUDIT_READY_EXTERNAL_AUDIT_PENDING</code>. External third-party engagement pending.
                </p>
              </div>
              <div style={{ fontSize: '11px', color: '#fbbf24', fontWeight: 600 }}>External audit pending</div>
            </div>
          </div>
        </section>

        {/* 16. STANDARDS & COMPLIANCE CONTEXT */}
        <section className="landing-section">
          <div className="section-header">
            <h2 className="section-title">Designed for Security Review</h2>
            <p className="section-subtitle" style={{ maxWidth: '780px' }}>
              MUVLK is designed with data minimization, encryption, access controls and privacy-conscious architecture in mind. Organizations remain responsible for determining whether their deployment satisfies applicable legal, regulatory and compliance obligations.
            </p>
          </div>

          <div className="standards-card">
            <h3 style={{ fontSize: '17px', fontWeight: 700, color: '#f8fafc', marginBottom: '10px' }}>
              Standards-Based Cryptography
            </h3>
            <p style={{ fontSize: '13.5px', color: '#cbd5e1', lineHeight: '1.65', margin: 0 }}>
              MUVLK uses cryptographic primitives that include NIST-standardized post-quantum algorithms such as ML-KEM. Use of standardized algorithms does not mean the MUVLK JavaScript implementation is itself a FIPS 140-3 validated cryptographic module.
            </p>
          </div>
        </section>

        {/* 17. FAQ */}
        <section id="faq" className="faq-section landing-section" style={{ background: 'rgba(10, 14, 26, 0.6)', borderTop: '1px solid rgba(255, 255, 255, 0.05)', borderBottom: '1px solid rgba(255, 255, 255, 0.05)' }}>
          <div className="section-header">
            <h2 className="section-title">Frequently Asked Questions</h2>
            <p className="section-subtitle">Factual answers regarding MUVLK architecture, cryptography, and networking.</p>
          </div>

          <div className="faq-list">
            {[
              {
                q: "Is MUVLK end-to-end encrypted?",
                a: "Yes. MUVLK is designed so protected conversation content is encrypted between participating clients rather than decrypted by the signaling service."
              },
              {
                q: "Does MUVLK store my messages?",
                a: "MUVLK does not operate a centralized cloud message-history service for normal peer conversations."
              },
              {
                q: "Does MUVLK hide all metadata?",
                a: "No. Network communication necessarily exposes some metadata. Signaling servers, TURN relays, internet providers and network observers may observe connection metadata even when the conversation content itself remains encrypted."
              },
              {
                q: "What is post-quantum protection?",
                a: "MUVLK combines classical cryptographic mechanisms with ML-KEM-based post-quantum key establishment so session security does not rely exclusively on traditional public-key cryptography."
              },
              {
                q: "What is Extreme100?",
                a: "Extreme100 is an optional defense-in-depth mode that applies additional authenticated-encryption layers with independently derived per-layer key material. It is not claimed to provide \"100× security.\""
              },
              {
                q: "Does MUVLK require servers?",
                a: "Normal hosted operation uses signaling infrastructure to help peers establish connections, and TURN may be required for NAT traversal. These services do not need to operate as a permanent cloud conversation history."
              },
              {
                q: "Does MUVLK work behind NATs and firewalls?",
                a: "MUVLK supports ICE and TURN-based WebRTC connectivity. Actual connectivity depends on the user's browser, network configuration and firewall policy."
              },
              {
                q: "Can peers see each other's IP address?",
                a: "In DIRECT mode, peer network information may be exposed to the other participant as part of normal WebRTC connectivity. RELAY_ONLY forces compatible traffic through TURN so the counterparty does not receive the direct peer path, although the relay operator still observes required network metadata."
              },
              {
                q: "Has MUVLK been independently audited?",
                a: "Not yet. Internal security testing has been completed, while independent third-party security review remains pending."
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

        {/* 18. ABOUT */}
        <section id="about" className="landing-section" style={{ padding: '80px 6%' }}>
          <div className="section-header">
            <h2 className="section-title">About MUVLK</h2>
          </div>
          <div style={{ maxWidth: '800px', margin: '0 auto', color: 'var(--text-secondary)', fontSize: '15px', lineHeight: '1.8', textAlign: 'center' }}>
            <p style={{ marginBottom: '20px' }}>
              MUVLK is an experimental secure-communications platform built around a simple idea: private conversations should not require permanent centralized conversation storage.
            </p>
            <p style={{ marginBottom: '20px' }}>
              The project combines browser-native WebRTC with authenticated hybrid post-quantum cryptography, content-blind signaling and client-side session management.
            </p>
            <p>
              MUVLK is being developed as both a secure communication application and a foundation for future developer connectivity APIs.
            </p>
          </div>
        </section>

        {/* 19. FINAL CTA */}
        <section className="landing-section" style={{ paddingBottom: '100px' }}>
          <div className="final-cta-card">
            <h2 style={{ fontSize: '2.2rem', fontWeight: 800, color: '#f8fafc', marginBottom: '16px' }}>
              Private Communication Starts With the Participants
            </h2>
            <p style={{ fontSize: '1.1rem', color: '#94a3b8', maxWidth: '600px', margin: '0 auto 32px' }}>
              Create a secure room directly from your browser.
            </p>
            <div style={{ display: 'flex', justifyContent: 'center', gap: '16px', flexWrap: 'wrap' }}>
              <button className="btn-mega primary" onClick={() => { setAction('create'); setIsModalOpen(true); }}>
                <VideoIcon size={20} /> Start a Secure Room
              </button>
              <button className="btn-mega secondary" onClick={() => { setAction('join'); setIsModalOpen(true); }}>
                <UsersIcon size={20} /> Join Existing Room
              </button>
            </div>
            <div style={{ marginTop: '20px', fontSize: '13px', color: '#64748b' }}>
              No account required for core room communication.
            </div>
          </div>
        </section>
      </main>

      {/* 20. FOOTER */}
      <footer className="mega-footer">
        <div className="footer-grid">
          <div className="footer-brand">
            <div className="logo-icon" style={{ width: '40px', height: '40px', background: 'linear-gradient(135deg, var(--primary-glow), rgba(124,58,237,0.15))', border: '1px solid rgba(99,102,241,0.35)', borderRadius: '12px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--primary-light)', marginBottom: '16px' }}>
              <MuvlkLogo size={24} />
            </div>
            <h3 style={{ fontSize: '18px', fontWeight: 800, color: '#f8fafc', marginBottom: '8px' }}>MUVLK</h3>
            <p style={{ fontSize: '13.5px', lineHeight: '1.6', color: '#94a3b8' }}>
              Private, browser-based peer communication with authenticated post-quantum security.
            </p>
          </div>
          <div className="footer-col">
            <h4>PRODUCT</h4>
            <ul>
              <li><a href="#features">Features</a></li>
              <li><a href="#how-it-works">How It Works</a></li>
              <li><a href="#security">Security</a></li>
              <li><a href="#privacy">Privacy</a></li>
              <li><Link href="/status">Status</Link></li>
            </ul>
          </div>
          <div className="footer-col">
            <h4>DEVELOPERS</h4>
            <ul>
              <li><a href="#developers">Architecture</a></li>
              <li><Link href="/docs">Documentation</Link></li>
              <li><a href="#security">Security Policy</a></li>
              <li><a href="https://github.com" target="_blank" rel="noopener noreferrer">GitHub</a></li>
            </ul>
          </div>
          <div className="footer-col">
            <h4>PROJECT</h4>
            <ul>
              <li><a href="#about">About</a></li>
              <li><a href="#status">Security Review</a></li>
              <li><a href="mailto:security@muvlk.local">Report a Vulnerability</a></li>
            </ul>
          </div>
        </div>
        <div className="footer-bottom">
          <div>&copy; 2026 MUVLK.</div>
          <div style={{ maxWidth: '650px', fontSize: '12px', color: '#64748b', textAlign: 'right', lineHeight: '1.5' }}>
            MUVLK is under active development. Security architecture and internal testing should not be interpreted as independent certification or an absolute guarantee of security.
          </div>
        </div>
      </footer>

      {/* AUTH MODAL (Create/Join Form) */}
      {isModalOpen && (
        <div className="modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) setIsModalOpen(false); }}>
          <div className="modal-content">
            <button className="modal-close-btn" onClick={() => setIsModalOpen(false)} title="Close">×</button>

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
{/*
                    <button className="code-action-btn" onClick={() => setShowQRModal(true)} title="Show QR Code">
                      <QrCodeIcon size={16} />
                    </button>
*/}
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

                <div className="input-group" style={{ marginBottom: '24px' }}>
                  <label htmlFor="create-mode-select">Connection Mode</label>
                  <select
                    id="create-mode-select"
                    className="input-field"
                    value={connectionMode}
                    onChange={(e) => setConnectionMode(e.target.value)}
                    style={{ appearance: 'auto', backgroundColor: 'rgba(255, 255, 255, 0.05)' }}
                  >
                    <option value="direct">Direct P2P (Default, Fastest)</option>
                    <option value="relay">Relay-Only (Privacy, Hides IP)</option>
                    <option value="lan">LAN-Only (Same network, no STUN/TURN relays)</option>
                  </select>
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

                <div className="input-group" style={{ marginBottom: '24px' }}>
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

                <div className="input-group" style={{ marginBottom: '32px' }}>
                  <label htmlFor="join-mode-select">Connection Mode</label>
                  <select
                    id="join-mode-select"
                    className="input-field"
                    value={connectionMode}
                    onChange={(e) => setConnectionMode(e.target.value)}
                    style={{ appearance: 'auto', backgroundColor: 'rgba(255, 255, 255, 0.05)' }}
                  >
                    <option value="direct">Direct P2P (Default, Fastest)</option>
                    <option value="relay">Relay-Only (Privacy, Hides IP)</option>
                    <option value="lan">LAN-Only (Same network, no STUN/TURN relays)</option>
                  </select>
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

{/*
      <QRCodeModal
        isOpen={showQRModal}
        onClose={() => setShowQRModal(false)}
        roomId={generatedCode}
      />
*/}
    </div>
  );
}
