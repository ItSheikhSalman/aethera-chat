'use client';

import { useState, useEffect, Suspense, useRef } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { motion, AnimatePresence, useScroll, useSpring } from 'framer-motion';
import ThreeScrollScene from '@/components/ThreeScrollScene';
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
  MenuIcon,
  CloseIcon,
  CheckCircleIcon,
  AlertTriangleIcon,
  GlobeIcon,
} from '@/components/Icons';
import { SECURITY_LAYERS_100 } from '@/lib/crypto/production/encryption';

// ============================================================
// Static content data
// ============================================================
const NAV_LINKS = [
  { href: '#features', label: 'Features' },
  { href: '#how', label: 'How It Works' },
  { href: '#compare', label: 'Compare' },
  { href: '#security', label: 'Security' },
  { href: '#developers', label: 'Developers' },
  { href: '#faq', label: 'FAQ' },
];

const HERO_STATS = [
  { value: '0', label: 'Accounts required' },
  { value: '100%', label: 'Peer-to-peer media' },
  { value: 'ML-KEM', label: 'Post-quantum keys' },
  { value: '∞', label: 'File transfer size' },
];

const ARCH_CHIPS = [
  { icon: GlobeIcon, color: '#34d399', label: 'Transport', value: 'Native WebRTC' },
  { icon: ShieldCheckIcon, color: '#a78bfa', label: 'Encryption', value: 'Hybrid Post-Quantum' },
  { icon: LockIcon, color: '#38bdf8', label: 'Messaging', value: 'End-to-End Encrypted' },
  { icon: CheckCircleIcon, color: '#34d399', label: 'Signaling', value: 'Content-Blind' },
];

const FEATURES = [
  { icon: LockIcon, tint: '139, 92, 246', title: 'E2E Encrypted Messaging', desc: 'Real-time text and data over authenticated encrypted peer sessions — never decrypted by any server.' },
  { icon: PhoneIcon, tint: '16, 185, 129', title: 'Encrypted Audio Calls', desc: 'Private browser-to-browser voice using WebRTC with encrypted media transport.' },
  { icon: VideoIcon, tint: '59, 130, 246', title: 'Encrypted Video Calls', desc: 'Face-to-face conversations with zero recordings uploaded anywhere.' },
  { icon: ScreenShareIcon, tint: '6, 182, 212', title: 'Screen Sharing', desc: 'Share a screen, window or tab live during a secure call.' },
  { icon: ClipIcon, tint: '245, 158, 11', title: 'Unlimited P2P Files', desc: 'Send files of any size over encrypted WebRTC DataChannels — no cloud middleman.' },
  { icon: UsersIcon, tint: '168, 85, 247', title: 'Self-Destructing Rooms', desc: 'Spin up a room code, invite peers, and everything vanishes when you leave.' },
  { icon: CheckCircleIcon, tint: '52, 211, 153', title: 'Resilient Sessions', desc: 'Signaling and peer state are separated so live sessions survive network hiccups.' },
];

const STEPS = [
  { n: '01', title: 'You', sub: 'Browser client opens a room' },
  { n: '02', title: 'Signaling', sub: 'Encrypted rendezvous only' },
  { n: '03', title: 'Discovery', sub: 'ICE candidate negotiation' },
  { n: '04', title: 'WebRTC', sub: 'Direct or relayed channel' },
  { n: '05', title: 'Handshake', sub: 'Post-quantum key exchange' },
  { n: '06', title: 'Connected', sub: 'End-to-end encrypted peer' },
];

const SECURITY = [
  { icon: ShieldCheckIcon, title: 'Hybrid Post-Quantum Keys', desc: 'Classical elliptic-curve cryptography combined with ML-KEM-768 / ML-KEM-1024 key establishment.' },
  { icon: RefreshIcon, title: 'Continuous Ratcheting', desc: 'Session keys evolve throughout a conversation instead of trusting one static key forever.' },
  { icon: LockIcon, title: 'Authenticated Encryption', desc: 'Every protected object is tamper-evident — modification is detected, never silently accepted.' },
  { icon: UsersIcon, title: 'Cryptographic Identity', desc: 'Persistent client-side identity with authenticated first-contact verification.' },
  { icon: CheckCircleIcon, title: 'Replay Protection', desc: 'Counters, session binding and state validation reject duplicate or forged protocol traffic.' },
];

const CONN_MODES = [
  { badge: 'STANDARD', tone: 'neutral', title: 'DIRECT', desc: 'Direct WebRTC between peers for the lowest latency. Peers may see each other’s network address as part of normal WebRTC.' },
  { badge: 'FAILS CLOSED', tone: 'danger', title: 'RELAY_ONLY', desc: 'Forces traffic through an authorized TURN relay so peers never learn each other’s direct address. Never silently downgrades.' },
  { badge: 'OUT-OF-BAND', tone: 'neutral', title: 'MANUAL', desc: 'Exchange connection parameters by hand when external signaling is unavailable or intentionally bypassed.' },
  { badge: 'LOCAL', tone: 'accent', title: 'LAN_ONLY', desc: 'Local-network peer connectivity without routing any media over public networks.' },
];

const NO_STORE = ['Cloud message history', 'Call recordings', 'Conversation archives', 'Private identity keys', 'Session encryption keys'];

const DEV_CARDS = [
  { tag: 'Live', title: 'Managed Signaling', desc: 'Content-blind rendezvous for fast browser peer discovery.', href: '/docs' },
  { tag: 'Live', title: 'TURN Relay', desc: 'On-demand ephemeral relay authorization for NAT traversal.', href: '/docs' },
  { tag: 'Live', title: 'WebRTC SDK', desc: 'Drop-in client state machine for peer connection lifecycle.', href: '/docs' },
  { tag: 'Live', title: 'Secure Sessions', desc: 'Hybrid post-quantum key negotiation and ratcheting.', href: '/docs' },
  { tag: 'Live', title: 'Messaging & Files', desc: 'Authenticated P2P data transport over DataChannels.', href: '/docs' },
  { tag: 'Preview', title: 'Audio / Video', desc: 'Media orchestration with fail-closed security controls.', href: '/docs' },
];

const FAQS = [
  { q: 'Is MUVLK end-to-end encrypted?', a: 'Yes. Protected conversation content is encrypted between clients and is never decrypted by the signaling service.' },
  { q: 'Does MUVLK store my messages?', a: 'No. There is no centralized cloud message-history service for normal peer conversations.' },
  { q: 'Does MUVLK hide all metadata?', a: 'No. Network communication always exposes some metadata. Signaling, TURN relays and ISPs may observe connection metadata even while your content stays encrypted.' },
  { q: 'What is post-quantum protection?', a: 'MUVLK combines classical cryptography with ML-KEM key establishment so session security does not rely on traditional public-key crypto alone.' },
  { q: 'What is Extreme100?', a: 'An optional defense-in-depth mode applying 100 authenticated-encryption passes with independently derived per-layer keys. It is not a claim of "100× security".' },
  { q: 'Can peers see each other’s IP?', a: 'In DIRECT mode peer network info may be exposed as part of normal WebRTC. RELAY_ONLY forces TURN so the counterparty never receives the direct path.' },
  { q: 'Has MUVLK been independently audited?', a: 'Not yet. Internal security testing is complete; independent third-party review remains pending.' },
];

const COMPARISON_PRODUCTS = ['MUVLK', 'WhatsApp', 'Zoom', 'Messenger', 'Signal', 'Discord'];
const COMPARISON_ROWS = [
  { feature: 'Use instantly — no account or signup', cells: ['yes', 'no', 'no', 'no', 'no', 'no'] },
  { feature: 'No phone number or email required', cells: ['yes', 'no', 'no', 'no', 'no', 'part'] },
  { feature: '100% P2P media (zero central relays)', cells: ['yes', 'no', 'no', 'no', 'no', 'no'] },
  { feature: 'Unlimited file transfer size (P2P)', cells: ['yes', 'no', 'no', 'no', 'no', 'no'] },
  { feature: 'Zero database retention', cells: ['yes', 'no', 'no', 'no', 'no', 'no'] },
  { feature: 'End-to-end encrypted by default', cells: ['yes', 'yes', 'no', 'yes', 'yes', 'no'] },
  { feature: 'Forward secrecy (ratchet)', cells: ['yes', 'yes', 'no', 'yes', 'yes', 'no'] },
  { feature: 'Post-quantum encryption (ML-KEM)', cells: ['yes', 'no', 'no', 'no', 'yes', 'no'] },
  { feature: '100 cryptographic layers mode', cells: ['yes', 'no', 'no', 'no', 'no', 'no'] },
  { feature: 'No IP logging / tracking', cells: ['yes', 'no', 'no', 'no', 'yes', 'no'] },
  { feature: 'Disappearing / burn-after-read rooms', cells: ['yes', 'no', 'no', 'no', 'no', 'no'] },
  { feature: 'Runs in the browser — nothing to install', cells: ['yes', 'part', 'part', 'part', 'no', 'yes'] },
];

function Mark({ state }) {
  if (state === 'yes') return <span className="mv-mark yes" aria-label="Yes">✓</span>;
  if (state === 'part') return <span className="mv-mark part" aria-label="Partial">–</span>;
  return <span className="mv-mark no" aria-label="No">✕</span>;
}

// Scroll-reveal wrapper
function Reveal({ children, delay = 0, y = 36, className = '', style }) {
  return (
    <motion.div
      className={className}
      style={style}
      initial={{ opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-60px' }}
      transition={{ duration: 0.65, delay, ease: [0.16, 1, 0.3, 1] }}
    >
      {children}
    </motion.div>
  );
}

// Section heading
function SectionHead({ eyebrow, title, sub, accent }) {
  return (
    <Reveal className="mv-head">
      {eyebrow && <span className="mv-eyebrow">{eyebrow}</span>}
      <h2 className="mv-h2" style={accent ? { background: accent, WebkitBackgroundClip: 'text', backgroundClip: 'text', color: 'transparent' } : undefined}>{title}</h2>
      {sub && <p className="mv-sub">{sub}</p>}
    </Reveal>
  );
}

// Glow card with pointer-tracked spotlight
function GlowCard({ children, className = '', style, delay = 0 }) {
  const onMove = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty('--mx', `${e.clientX - r.left}px`);
    e.currentTarget.style.setProperty('--my', `${e.clientY - r.top}px`);
  };
  return (
    <motion.div
      className={`mv-card ${className}`}
      style={style}
      onMouseMove={onMove}
      initial={{ opacity: 0, y: 40 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-50px' }}
      transition={{ duration: 0.6, delay, ease: [0.16, 1, 0.3, 1] }}
      whileHover={{ y: -6 }}
    >
      <span className="mv-card-spot" aria-hidden />
      <div className="mv-card-inner">{children}</div>
    </motion.div>
  );
}

export default function Home() {
  return (
    <Suspense fallback={<div className="mv-landing"><div className="mv-aurora" /><div className="mv-boot"><span className="mv-boot-ring" /></div></div>}>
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
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showAll100Layers, setShowAll100Layers] = useState(false);
  const [openFaqIndex, setOpenFaqIndex] = useState(0);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [connectionMode, setConnectionMode] = useState('direct');
  const [copied, setCopied] = useState(false);

  const { scrollYProgress } = useScroll();
  const progress = useSpring(scrollYProgress, { stiffness: 120, damping: 30, mass: 0.4 });

  useEffect(() => {
    if (generatedCode) router.prefetch(`/chat/${generatedCode}`);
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
      if (urlRoom && urlRoom.length === 6) setRoomCode(urlRoom.toUpperCase());
      if (urlError === 'invalid_room') setError('Invalid room code. Room does not exist or host is offline.');
    } else {
      setAction('create');
      if (!generatedCode) setGeneratedCode(generateRoomCode());
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  const handleRoomCodeChange = (e) => {
    setRoomCode(e.target.value.toUpperCase().slice(0, 6));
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

    const { pubKeyHex, privKeyJwk } = await generateHostAuthority();
    const finalSecret = roomPassword ? `${secretHex}_${btoa(encodeURIComponent(roomPassword))}_${pubKeyHex}` : `${secretHex}_${pubKeyHex}`;

    sessionStorage.setItem(`muvlk:room:${code}:role`, 'host');
    sessionStorage.setItem(`muvlk:room:${code}:username`, username.trim());
    sessionStorage.setItem(`muvlk:room:${code}:auth`, finalSecret);
    sessionStorage.setItem(`muvlk:room:${code}:hostPriv`, JSON.stringify(privKeyJwk));
    sessionStorage.setItem(`muvlk:room:${code}:connectionMode`, connectionMode);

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

    sessionStorage.setItem(`muvlk:room:${code}:role`, 'guest');
    sessionStorage.setItem(`muvlk:room:${code}:username`, username.trim());
    sessionStorage.setItem(`muvlk:room:${code}:connectionMode`, connectionMode);

    let inviteSecret = '';
    if (typeof window !== 'undefined' && window.location.hash.startsWith('#s=')) {
      inviteSecret = window.location.hash.slice(3);
    }
    const finalSecret = inviteSecret || (roomPassword ? btoa(encodeURIComponent(roomPassword)) : '');
    if (finalSecret) sessionStorage.setItem(`muvlk:room:${code}:auth`, finalSecret);

    window.location.href = `/chat/${code}`;
  };

  const regenerateCode = () => setGeneratedCode(generateRoomCode());
  const copyCode = () => {
    navigator.clipboard.writeText(generatedCode);
    setError('');
    setCopied(true);
    setTimeout(() => setCopied(false), 1400);
  };
  const handleKeyDown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (action === 'create') handleCreateRoom();
      else handleJoinRoom();
    }
  };
  const openModal = (mode) => { setAction(mode); setError(''); setIsModalOpen(true); setMobileMenuOpen(false); };

  useEffect(() => {
    const handleEsc = (e) => { if (e.key === 'Escape') { setIsModalOpen(false); setMobileMenuOpen(false); } };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, []);

  useEffect(() => {
    document.body.style.overflow = isModalOpen ? 'hidden' : '';
    return () => { document.body.style.overflow = ''; };
  }, [isModalOpen]);

  return (
    <div className="mv-landing app-container" style={{ display: 'block', overflowY: 'auto', height: '100dvh', scrollBehavior: 'smooth', position: 'relative' }}>
      <ThreeScrollScene />
      <div className="mv-aurora" aria-hidden />
      <div className="mv-grid-overlay" aria-hidden />
      <motion.div className="mv-scroll-progress" style={{ scaleX: progress }} aria-hidden />

      {/* ============ NAVBAR ============ */}
      <header className="mv-nav-wrap">
        <nav className="mv-nav" aria-label="Main navigation">
          <a href="#top" className="mv-brand">
            <span className="mv-brand-logo"><MuvlkLogo size={20} /></span>
            <span className="mv-brand-name">MUVLK</span>
          </a>
          <div className="mv-nav-links">
            {NAV_LINKS.map((l) => (
              <a key={l.href} href={l.href}>{l.label}</a>
            ))}
            <Link href="/status" className="mv-nav-status">
              <span className="mv-pulse-dot" /> Status
            </Link>
          </div>
          <div className="mv-nav-actions">
            <button className="mv-btn mv-btn-ghost mv-nav-signin" onClick={() => openModal('join')}>Join</button>
            <button className="mv-btn mv-btn-primary" onClick={() => openModal('create')}>Launch MUVLK</button>
            <button className="mv-nav-burger" onClick={() => setMobileMenuOpen(true)} aria-label="Open menu"><MenuIcon size={22} /></button>
          </div>
        </nav>
      </header>

      {/* Mobile drawer */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <>
            <motion.div className="mv-drawer-backdrop" onClick={() => setMobileMenuOpen(false)}
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} />
            <motion.aside className="mv-drawer" aria-label="Mobile navigation"
              initial={{ x: '100%' }} animate={{ x: 0 }} exit={{ x: '100%' }}
              transition={{ type: 'spring', stiffness: 260, damping: 30 }}>
              <div className="mv-drawer-top">
                <span className="mv-brand"><span className="mv-brand-logo"><MuvlkLogo size={18} /></span><span className="mv-brand-name">MUVLK</span></span>
                <button className="mv-drawer-close" onClick={() => setMobileMenuOpen(false)} aria-label="Close menu"><CloseIcon size={20} /></button>
              </div>
              <div className="mv-drawer-links">
                {NAV_LINKS.map((l) => (
                  <a key={l.href} href={l.href} onClick={() => setMobileMenuOpen(false)}>{l.label}</a>
                ))}
                <Link href="/status" onClick={() => setMobileMenuOpen(false)}>Network Status</Link>
              </div>
              <button className="mv-btn mv-btn-primary mv-drawer-cta" onClick={() => openModal('create')}>Launch MUVLK</button>
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      <main id="top" className="mv-main">
        {/* ============ HERO ============ */}
        <section className="mv-hero">
          <motion.div className="mv-hero-badge"
            initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }}>
            <LockIcon size={13} />
            <span>POST-QUANTUM ENCRYPTED · PEER-TO-PEER</span>
            <span className="mv-hero-badge-live"><span className="mv-pulse-dot" /> live</span>
          </motion.div>

          <motion.h1 className="mv-hero-title"
            initial={{ opacity: 0, y: 28 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, delay: 0.05, ease: [0.16, 1, 0.3, 1] }}>
            Stop feeding your data<br />
            <span className="mv-gradient-text">to Big Tech.</span>
          </motion.h1>

          <motion.p className="mv-hero-sub"
            initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, delay: 0.15 }}>
            MUVLK is a zero-knowledge communication protocol. No accounts, no phone numbers, no database.
            Limitless peer-to-peer file sharing and post-quantum encrypted rooms that self-destruct the moment you leave.
          </motion.p>

          <motion.div className="mv-hero-cta"
            initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, delay: 0.25 }}>
            <button className="mv-btn mv-btn-primary mv-btn-lg" onClick={() => openModal('create')}>
              <VideoIcon size={19} /> Start a Secure Room
            </button>
            <button className="mv-btn mv-btn-glass mv-btn-lg" onClick={() => openModal('join')}>
              <UsersIcon size={19} /> Join a Room
            </button>
          </motion.div>

          <motion.div className="mv-hero-trust"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.8, delay: 0.4 }}>
            <span><CheckCircleIcon size={14} color="#34d399" /> No account required</span>
            <span><CheckCircleIcon size={14} color="#34d399" /> No conversation history</span>
            <span><CheckCircleIcon size={14} color="#34d399" /> Runs in your browser</span>
          </motion.div>

          <motion.div className="mv-stats"
            initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, delay: 0.5 }}>
            {HERO_STATS.map((s) => (
              <div className="mv-stat" key={s.label}>
                <div className="mv-stat-value">{s.value}</div>
                <div className="mv-stat-label">{s.label}</div>
              </div>
            ))}
          </motion.div>

          <div className="mv-arch-strip">
            {ARCH_CHIPS.map((c) => (
              <div className="mv-arch-chip" key={c.label}>
                <c.icon size={15} color={c.color} />
                <span>{c.label}: <strong>{c.value}</strong></span>
              </div>
            ))}
          </div>
        </section>

        {/* ============ FEATURES ============ */}
        <section id="features" className="mv-section">
          <SectionHead
            eyebrow="Capabilities"
            title="Everything you need to communicate securely"
            sub="Private real-time communication without routing a single message through a traditional messaging cloud."
          />
          <div className="mv-features-grid">
            {FEATURES.map((f, i) => (
              <GlowCard key={f.title} delay={(i % 3) * 0.08}>
                <div className="mv-feat-icon" style={{ background: `rgba(${f.tint}, 0.12)`, color: `rgb(${f.tint})`, boxShadow: `0 0 30px rgba(${f.tint}, 0.18)` }}>
                  <f.icon size={24} />
                </div>
                <h3 className="mv-feat-title">{f.title}</h3>
                <p className="mv-feat-desc">{f.desc}</p>
              </GlowCard>
            ))}
          </div>
        </section>

        {/* ============ HOW IT WORKS ============ */}
        <section id="how" className="mv-section mv-section-alt">
          <SectionHead
            eyebrow="The flow"
            title="How MUVLK connects two people"
            sub="Signaling only helps two browsers find each other. Once connected, content is encrypted end-to-end between the peers."
          />
          <div className="mv-flow">
            {STEPS.map((s, i) => (
              <Reveal key={s.n} delay={i * 0.07} className="mv-flow-item">
                <div className="mv-flow-card">
                  <span className="mv-flow-num">{s.n}</span>
                  <div className="mv-flow-title">{s.title}</div>
                  <div className="mv-flow-sub">{s.sub}</div>
                </div>
                {i < STEPS.length - 1 && <span className="mv-flow-arrow" aria-hidden>→</span>}
              </Reveal>
            ))}
          </div>
        </section>

        {/* ============ COMPARE ============ */}
        <section id="compare" className="mv-section">
          <SectionHead
            eyebrow="Reality check"
            title="How MUVLK compares"
            sub="Every other app routes your conversations — and the metadata around them — through its servers behind an account. MUVLK connects you directly, with nothing to sign up for and nothing stored."
          />
          <Reveal className="mv-table-wrap">
            <table className="mv-table">
              <thead>
                <tr>
                  <th className="mv-table-feat">Feature</th>
                  {COMPARISON_PRODUCTS.map((p, i) => (
                    <th key={p} className={i === 0 ? 'mv-table-us' : ''}>
                      {p}{i === 0 && <span className="mv-table-tag">THIS APP</span>}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {COMPARISON_ROWS.map((row) => (
                  <tr key={row.feature}>
                    <td className="mv-table-feat">{row.feature}</td>
                    {row.cells.map((c, ci) => (
                      <td key={ci} className={ci === 0 ? 'mv-table-us' : ''}><Mark state={c} /></td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </Reveal>
          <p className="mv-table-note">
            <span className="mv-mark yes">✓</span> Yes · <span className="mv-mark part">–</span> Partial / optional · <span className="mv-mark no">✕</span> No.
            Reflects each product&apos;s default consumer configuration. All trademarks belong to their respective owners.
          </p>
        </section>

        {/* ============ SECURITY ============ */}
        <section id="security" className="mv-section mv-section-alt">
          <SectionHead
            eyebrow="Architecture"
            title="Security built into the protocol"
            sub="Modern classical cryptography combined with post-quantum key establishment and authenticated session protocols — all running client-side."
          />
          <div className="mv-sec-grid">
            {SECURITY.map((s, i) => (
              <GlowCard key={s.title} delay={(i % 3) * 0.08} className="mv-sec-card">
                <div className="mv-sec-icon"><s.icon size={22} /></div>
                <h3 className="mv-feat-title">{s.title}</h3>
                <p className="mv-feat-desc">{s.desc}</p>
              </GlowCard>
            ))}
          </div>

          {/* Extreme100 highlight */}
          <Reveal className="mv-x100">
            <div className="mv-x100-glow" aria-hidden />
            <span className="mv-eyebrow mv-eyebrow-purple">Optional · Defense-in-depth</span>
            <h3 className="mv-x100-title">Extreme100</h3>
            <p className="mv-x100-body">
              For users who explicitly enable it, MUVLK applies 100 authenticated-encryption passes using domain-separated per-layer keys.
            </p>
            <div className="mv-x100-formula">
              <span className="mv-pill mv-pill-purple">50 × XChaCha20-Poly1305</span>
              <span className="mv-x100-plus">+</span>
              <span className="mv-pill mv-pill-blue">50 × AES-256-GCM</span>
            </div>
            <p className="mv-x100-disclaimer">
              <strong>Scope:</strong> Extreme100 is additional defense-in-depth. It is not claimed to provide &ldquo;100× security&rdquo; and does not replace the underlying authenticated protocol.
            </p>
            <button className="mv-btn mv-btn-glass mv-x100-toggle" onClick={() => setShowAll100Layers(v => !v)}>
              <ShieldCheckIcon size={15} /> {showAll100Layers ? 'Hide layer inspection' : 'Inspect all 100 layers'}
            </button>
            <AnimatePresence>
              {showAll100Layers && (
                <motion.div className="mv-x100-layers"
                  initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.35 }}>
                  {SECURITY_LAYERS_100.map((layer) => (
                    <div className="mv-x100-layer" key={layer.id}>
                      <div className="mv-x100-layer-head">Pass #{layer.id} · <span>{layer.type}</span></div>
                      <div className="mv-x100-layer-name">{layer.name}</div>
                    </div>
                  ))}
                </motion.div>
              )}
            </AnimatePresence>
          </Reveal>
        </section>

        {/* ============ PRIVACY / NO-STORE ============ */}
        <section id="privacy" className="mv-section">
          <SectionHead
            eyebrow="Privacy, honestly"
            title="What MUVLK is designed not to store"
            sub="MUVLK does not pretend metadata disappears. Signaling, TURN relays and ISPs may see connection metadata. What they never get is your plaintext content or session keys."
          />
          <div className="mv-nostore-grid">
            {NO_STORE.map((n, i) => (
              <Reveal key={n} delay={i * 0.06} className="mv-nostore-card">
                <span className="mv-nostore-x">✕</span>
                <span>{n}</span>
              </Reveal>
            ))}
          </div>
        </section>

        {/* ============ CONNECTION MODES ============ */}
        <section id="modes" className="mv-section mv-section-alt">
          <SectionHead
            eyebrow="Routing"
            title="Choose how you connect"
            sub="Pick the network profile that matches your privacy needs and network conditions."
          />
          <div className="mv-modes-grid">
            {CONN_MODES.map((m, i) => (
              <GlowCard key={m.title} delay={(i % 2) * 0.08}>
                <span className={`mv-mode-badge mv-mode-${m.tone}`}>{m.badge}</span>
                <div className="mv-mode-title">{m.title}</div>
                <p className="mv-feat-desc">{m.desc}</p>
              </GlowCard>
            ))}
          </div>
        </section>

        {/* ============ DEVELOPERS ============ */}
        <section id="developers" className="mv-section">
          <SectionHead
            eyebrow="MUVLK SDK & API"
            title="Built for enterprise developers"
            sub="The zero-knowledge stack is available headless. Drop military-grade WebRTC signaling, ML-KEM key establishment and secure sessions into your own apps."
          />
          <div className="mv-dev-grid">
            {DEV_CARDS.map((d, i) => (
              <Reveal key={d.title} delay={(i % 3) * 0.07} className="mv-dev-card">
                <span className={`mv-dev-tag ${d.tag === 'Live' ? 'live' : ''}`}>{d.tag}</span>
                <div className="mv-dev-title">{d.title}</div>
                <p className="mv-feat-desc">{d.desc}</p>
                <span className="mv-dev-link">Read the docs <span aria-hidden="true">→</span></span>
                <Link href={d.href} className="mv-dev-overlay" aria-label={`${d.title} — read the docs`} />
              </Reveal>
            ))}
          </div>
        </section>

        {/* ============ FAQ ============ */}
        <section id="faq" className="mv-section mv-section-alt">
          <SectionHead eyebrow="Questions" title="Frequently asked questions" sub="Factual answers on architecture, cryptography and networking." />
          <div className="mv-faq">
            {FAQS.map((item, idx) => {
              const open = openFaqIndex === idx;
              return (
                <Reveal key={idx} delay={idx * 0.04} className={`mv-faq-item ${open ? 'open' : ''}`}>
                  <button className="mv-faq-q" onClick={() => setOpenFaqIndex(open ? -1 : idx)} aria-expanded={open}>
                    <span>{item.q}</span>
                    <span className="mv-faq-plus">{open ? '−' : '+'}</span>
                  </button>
                  <AnimatePresence initial={false}>
                    {open && (
                      <motion.div className="mv-faq-a"
                        initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}>
                        <p>{item.a}</p>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </Reveal>
              );
            })}
          </div>
        </section>

        {/* ============ FINAL CTA ============ */}
        <section className="mv-section">
          <Reveal className="mv-final">
            <div className="mv-final-glow" aria-hidden />
            <span className="mv-eyebrow">Ready when you are</span>
            <h2 className="mv-final-title">Private communication starts with the participants.</h2>
            <p className="mv-sub">Create a secure room directly from your browser — no account, nothing stored.</p>
            <div className="mv-hero-cta" style={{ marginTop: 8 }}>
              <button className="mv-btn mv-btn-primary mv-btn-lg" onClick={() => openModal('create')}>
                <VideoIcon size={19} /> Start a Secure Room
              </button>
              <button className="mv-btn mv-btn-glass mv-btn-lg" onClick={() => openModal('join')}>
                <UsersIcon size={19} /> Join Existing Room
              </button>
            </div>
          </Reveal>
        </section>
      </main>

      {/* ============ FOOTER ============ */}
      <footer className="mv-footer">
        <div className="mv-footer-grid">
          <div className="mv-footer-brand">
            <span className="mv-brand"><span className="mv-brand-logo"><MuvlkLogo size={22} /></span><span className="mv-brand-name">MUVLK</span></span>
            <p>Private, browser-based peer communication with authenticated post-quantum security.</p>
          </div>
          <div className="mv-footer-col">
            <h4>Product</h4>
            <a href="#features">Features</a>
            <a href="#how">How It Works</a>
            <a href="#security">Security</a>
            <Link href="/status">Status</Link>
          </div>
          <div className="mv-footer-col">
            <h4>Developers</h4>
            <a href="#developers">Architecture</a>
            <Link href="/docs">Documentation</Link>
            <a href="#security">Security Policy</a>
            <a href="https://github.com/ItSheikhSalman/muvlk-chat" target="_blank" rel="noopener noreferrer">GitHub</a>
          </div>
          <div className="mv-footer-col">
            <h4>Project</h4>
            <a href="#faq">FAQ</a>
            <a href="https://github.com/ItSheikhSalman/muvlk-chat/security/advisories/new" target="_blank" rel="noopener noreferrer">Report a Vulnerability</a>
          </div>
        </div>
        <div className="mv-footer-bottom">
          <span>&copy; 2026 MUVLK.</span>
          <span>Under active development. Internal testing is not independent certification or a guarantee of security.</span>
        </div>
      </footer>

      {/* ============ AUTH MODAL ============ */}
      <AnimatePresence>
        {isModalOpen && (
          <motion.div className="mv-modal-overlay"
            onClick={(e) => { if (e.target === e.currentTarget) setIsModalOpen(false); }}
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <motion.div className="mv-modal"
              initial={{ opacity: 0, y: 30, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 20, scale: 0.97 }}
              transition={{ type: 'spring', stiffness: 260, damping: 26 }}>
              <div className="mv-modal-glow" aria-hidden />
              <button className="mv-modal-close" onClick={() => setIsModalOpen(false)} aria-label="Close"><CloseIcon size={18} /></button>

              <div className="mv-modal-head">
                <span className="mv-brand-logo mv-modal-logo"><MuvlkLogo size={22} /></span>
                <h2>{action === 'create' ? 'Create a Secure Room' : 'Join a Secure Room'}</h2>
                <p>End-to-end encrypted · nothing stored</p>
              </div>

              <div className="mv-tabs">
                <button className={`mv-tab ${action === 'create' ? 'active' : ''}`}
                  onClick={() => { setAction('create'); if (!generatedCode) setGeneratedCode(generateRoomCode()); setError(''); }}>
                  <VideoIcon size={15} /> Create
                </button>
                <button className={`mv-tab ${action === 'join' ? 'active' : ''}`} onClick={() => { setAction('join'); setError(''); }}>
                  <UsersIcon size={15} /> Join
                </button>
                <span className="mv-tab-glider" style={{ transform: action === 'create' ? 'translateX(0)' : 'translateX(100%)' }} />
              </div>

              <div className="mv-field">
                <label htmlFor="mv-name">Your display name</label>
                <input id="mv-name" type="text" className="mv-input" placeholder="Enter your name…" value={username}
                  onChange={(e) => { setUsername(e.target.value); setError(''); }} onKeyDown={handleKeyDown} maxLength={20} autoComplete="off" />
              </div>

              {action === 'create' ? (
                <>
                  <div className="mv-field">
                    <label>Share this code to invite peers</label>
                    <div className="mv-code-box">
                      <span className="mv-code">{generatedCode}</span>
                      <div className="mv-code-actions">
                        <button onClick={copyCode} title="Copy code" className={copied ? 'copied' : ''}>{copied ? <CheckCircleIcon size={16} /> : <CopyIcon size={16} />}</button>
                        <button onClick={regenerateCode} title="New code"><RefreshIcon size={16} /></button>
                      </div>
                    </div>
                  </div>
                  <div className="mv-field">
                    <label htmlFor="mv-cpw">Room password (optional)</label>
                    <input id="mv-cpw" type="password" className="mv-input" placeholder="Add an extra layer of security" value={roomPassword}
                      onChange={(e) => setRoomPassword(e.target.value)} onKeyDown={handleKeyDown} />
                  </div>
                  <div className="mv-field">
                    <label htmlFor="mv-cmode">Connection mode</label>
                    <select id="mv-cmode" className="mv-input mv-select" value={connectionMode} onChange={(e) => setConnectionMode(e.target.value)}>
                      <option value="direct">Direct P2P (default, fastest)</option>
                      <option value="relay">Relay-only (privacy, hides IP)</option>
                      <option value="lan">LAN-only (same network)</option>
                    </select>
                  </div>
                  {error && <div className="mv-modal-error"><AlertTriangleIcon size={15} color="#f43f5e" /><span>{error}</span></div>}
                  <button className="mv-btn mv-btn-primary mv-btn-block" onClick={handleCreateRoom} disabled={isStarting}>
                    {isStarting ? <><span className="mv-spin" /> Starting protocol…</> : <><VideoIcon size={17} /> Initialize Room</>}
                  </button>
                </>
              ) : (
                <>
                  <div className="mv-field">
                    <label htmlFor="mv-code">Room code</label>
                    <input id="mv-code" type="text" className={`mv-input mv-code-input ${error ? 'err' : ''}`} placeholder="6-digit code" value={roomCode}
                      onChange={handleRoomCodeChange} onKeyDown={handleKeyDown} maxLength={6} autoFocus={!roomCode} autoComplete="off" />
                  </div>
                  <div className="mv-field">
                    <label htmlFor="mv-jpw">Room password (if any)</label>
                    <input id="mv-jpw" type="password" className="mv-input" placeholder="Required if host set a password" value={roomPassword}
                      onChange={(e) => setRoomPassword(e.target.value)} onKeyDown={handleKeyDown} />
                  </div>
                  <div className="mv-field">
                    <label htmlFor="mv-jmode">Connection mode</label>
                    <select id="mv-jmode" className="mv-input mv-select" value={connectionMode} onChange={(e) => setConnectionMode(e.target.value)}>
                      <option value="direct">Direct P2P (default, fastest)</option>
                      <option value="relay">Relay-only (privacy, hides IP)</option>
                      <option value="lan">LAN-only (same network)</option>
                    </select>
                  </div>
                  {error && <div className="mv-modal-error"><AlertTriangleIcon size={15} color="#f43f5e" /><span>{error}</span></div>}
                  <button className="mv-btn mv-btn-primary mv-btn-block" onClick={handleJoinRoom} disabled={isStarting}>
                    {isStarting ? <><span className="mv-spin" /> Connecting…</> : <><UsersIcon size={17} /> Join Secure Room</>}
                  </button>
                </>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}


