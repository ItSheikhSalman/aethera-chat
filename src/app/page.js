'use client';

import { useState, useEffect, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { motion, AnimatePresence, useScroll, useSpring } from 'framer-motion';
import ThreeScrollScene from '@/components/ThreeScrollScene';
import ThemeToggle from '@/components/ThemeToggle';
import { generateRoomCode } from '@/lib/utils';
import { generateHostAuthority } from '@/lib/crypto/production/hostAuth';
import {
  MuvlkLogo,
  LockIcon,
  VideoIcon,
  VideoOffIcon,
  MicIcon,
  MicOffIcon,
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
  ChatIcon,
  FileIcon,
  PlayIcon,
  PauseIcon,
} from '@/components/Icons';
import { SECURITY_LAYERS_100 } from '@/lib/crypto/production/encryption';

// ============================================================
// Static Data & Specifications
// ============================================================
const NAV_LINKS = [
  { href: '#tour', label: 'Product Tour' },
  { href: '#architecture', label: 'Architecture' },
  { href: '#security', label: 'Post-Quantum' },
  { href: '#compare', label: 'Comparison' },
  { href: '#developers', label: 'Developers' },
  { href: '#faq', label: 'FAQ' },
];

const HERO_STATS = [
  { value: '0', label: 'Accounts or emails required' },
  { value: '100%', label: 'Browser-to-browser P2P media' },
  { value: 'ML-KEM-1024', label: 'NIST FIPS 203 key encapsulation' },
  { value: '∞', label: 'Direct DataChannel file size' },
];

const ARCH_CHIPS = [
  { icon: GlobeIcon, color: 'var(--primary)', label: 'Transport', value: 'Native WebRTC' },
  { icon: ShieldCheckIcon, color: 'var(--primary-light)', label: 'Cryptography', value: 'Hybrid Post-Quantum' },
  { icon: LockIcon, color: 'var(--info)', label: 'State', value: 'Zero Cloud Storage' },
  { icon: CheckCircleIcon, color: 'var(--primary)', label: 'Signaling', value: 'Content-Blind RAM' },
];

const COMPARISON_PRODUCTS = ['MUVLK', 'Signal', 'WhatsApp', 'Zoom', 'Discord', 'Telegram'];
const COMPARISON_ROWS = [
  { feature: 'Instant browser access (zero signup or app install)', cells: ['yes', 'no', 'no', 'part', 'part', 'no'] },
  { feature: 'No phone number or email requirement', cells: ['yes', 'no', 'no', 'no', 'no', 'no'] },
  { feature: '100% P2P media (zero intermediate relay recording)', cells: ['yes', 'no', 'no', 'no', 'no', 'no'] },
  { feature: 'Unlimited direct file transfer via DataChannel', cells: ['yes', 'no', 'no', 'no', 'no', 'no'] },
  { feature: 'Zero server database persistence (RAM-only ephemeral)', cells: ['yes', 'no', 'no', 'no', 'no', 'no'] },
  { feature: 'Post-quantum key encapsulation (ML-KEM-1024 Kyber)', cells: ['yes', 'part', 'no', 'no', 'no', 'no'] },
  { feature: 'Host cryptographic admission & secret rotation', cells: ['yes', 'no', 'no', 'no', 'no', 'no'] },
  { feature: 'Optional 100-layer authenticated defense-in-depth', cells: ['yes', 'no', 'no', 'no', 'no', 'no'] },
  { feature: 'Self-destructing ephemeral rooms (burn on exit)', cells: ['yes', 'no', 'no', 'no', 'no', 'no'] },
  { feature: 'Zero telemetry, analytics, or behavioral cookies', cells: ['yes', 'yes', 'no', 'no', 'no', 'no'] },
];

const CONN_MODES = [
  { badge: 'DEFAULT · FASTEST', tone: 'accent', title: 'DIRECT', desc: 'Direct WebRTC between peers with sub-20ms latency. Counterparties negotiate ICE directly for highest throughput.' },
  { badge: 'FAILS CLOSED · ANONYMOUS', tone: 'danger', title: 'RELAY_ONLY', desc: 'Forces traffic through an authorized TURN relay so counterparty peers never discover your IP address. Never silently downgrades.' },
  { badge: 'AIR-GAPPED · SUBNET', tone: 'neutral', title: 'LAN_ONLY', desc: 'Direct local-network communication isolated from external public networks. Ideal for secure facilities and internal teams.' },
  { badge: 'ZERO SIGNALING', tone: 'neutral', title: 'MANUAL', desc: 'Exchange SDP session descriptors out-of-band by hand when public signaling networks are inaccessible or untrusted.' },
];

const NO_STORE = [
  'Centralized message logs',
  'Voice or video recordings',
  'File attachments or blobs',
  'Private cryptographic keys',
  'Contact graphs or address books',
  'IP access logs or history',
];

const CODE_EXAMPLES = {
  js: `import { MuvlkPeer } from '@muvlk/sdk';

// Initialize zero-knowledge peer session with ML-KEM-1024
const peer = new MuvlkPeer({
  roomId: 'ZK-9041',
  role: 'host',
  cipherSuite: 'HYBRID_ML_KEM_1024_X25519',
  connectionMode: 'direct' // or 'relay'
});

// Authenticated session established
peer.on('connected', ({ peerId, sasSafetyNumber }) => {
  console.log(\`[MUVLK] E2EE pipe established with \${peerId}\`);
  console.log(\`[MUVLK] Verified Short Auth String: \${sasSafetyNumber}\`);
  
  // Stream unlimited file direct over encrypted DataChannel
  peer.sendFile(new File([binaryData], 'audit_firmware.iso'));
});

// Receive real-time encrypted events
peer.on('message', ({ sender, plaintext, timestamp }) => {
  console.log(\`Received encrypted message from \${sender}: \${plaintext}\`);
});`,

  react: `import { useState } from 'react';
import { useMuvlkRoom } from '@muvlk/react';

export function SecureChannel() {
  const { isConnected, peers, messages, sendMessage, sendFile } = useMuvlkRoom({
    roomId: 'ZK-9041',
    mode: 'relay', // Shield IP via TURN
    pqLevel: 'ML-KEM-1024'
  });

  return (
    <div className="secure-channel">
      <header>
        <span>Status: {isConnected ? '● P2P Encrypted' : 'Connecting...'}</span>
        <span>Peers Online: {peers.length}</span>
      </header>
      
      <main>
        {messages.map(m => (
          <div key={m.id} className="bubble">
            <strong>{m.sender}:</strong> {m.text}
          </div>
        ))}
      </main>

      <button onClick={() => sendMessage('Zero-knowledge payload')}>
        Send Encrypted
      </button>
    </div>
  );
}`,

  curl: `# Content-blind ephemeral signaling rendezvous (RAM-only)
curl -X POST https://muvlk.vercel.app/api/signaling/publish \\
  -H "Content-Type: application/json" \\
  -d '{
    "roomId": "ZK-9041",
    "senderId": "client-a82f",
    "type": "pq-offer",
    "payload": {
      "mlKemPublicKey": "0a9b4f2c8d1e...",
      "classicalEcdh": "3d5f812a...",
      "timestamp": 1776700800
    }
  }'

# Response: 200 OK (Blindly dispatched to connected peer via WebSocket)`,

  python: `from muvlk import SecurePeerSession, CipherSuite

# Autonomous Python client for secure automated data pipes
session = SecurePeerSession(
    room_id="ZK-9041",
    cipher_suite=CipherSuite.ML_KEM_1024_HYBRID,
    relay_only=True
)

@session.on_peer_join
def handle_join(peer):
    print(f"Peer connected: {peer.id} | SAS: {peer.sas_number}")
    # Stream encrypted binary stream directly
    peer.stream_file("./telemetry_dataset.parquet")

session.connect()`,
};

const FAQS = [
  {
    q: 'How does MUVLK guarantee zero data retention?',
    a: 'MUVLK has no user database or message database. Signaling servers act purely as transient in-memory rendezvous relays to help two browsers exchange ICE candidates and post-quantum public keys. Once the WebRTC peer connection is established, communication flows browser-to-browser with client-side ratcheted encryption.',
  },
  {
    q: 'What is ML-KEM-1024 and why does post-quantum cryptography matter today?',
    a: 'National security adversaries are executing "Harvest Now, Decrypt Later" (HNDL) attacks, recording encrypted internet traffic today to decrypt once cryptanalytically relevant quantum computers (CRQCs) emerge. MUVLK uses NIST FIPS 203 standard ML-KEM-1024 (Kyber) combined with classical Curve25519 so your communications remain secure against both classical and quantum adversaries.',
  },
  {
    q: 'Can peers see each other\'s IP addresses during a conversation?',
    a: 'In DIRECT mode, browsers connect directly using standard WebRTC ICE candidates, which naturally reveals peer IP addresses to Counterparties for sub-millisecond latency. If you require complete network anonymity from the counterparty, select RELAY_ONLY mode: all traffic is forced through an authorized TURN relay so counterparty peers only see the relay IP.',
  },
  {
    q: 'What are the limits on file transfers?',
    a: 'There are no file size limits. Because files are sliced into encrypted chunks and streamed directly between browsers via WebRTC DataChannels (bypassing any cloud storage bucket or server bandwidth limit), you can transfer 5 GB, 50 GB, or larger files as long as both peers remain connected.',
  },
  {
    q: 'What is the Extreme100 defense-in-depth mode?',
    a: 'Extreme100 is an opt-in mode that applies 100 sequential passes of authenticated encryption (50 passes of XChaCha20-Poly1305 and 50 passes of AES-256-GCM) with independently HKDF-derived per-layer keys. It is designed for maximum defense-in-depth against single-algorithm implementation flaws.',
  },
  {
    q: 'Can a room host kick participants or rotate invite codes?',
    a: 'Yes. The room creator receives a client-side host authority key pair (ML-DSA-87 / ECDSA). The host can lock the room, kick participants, review admission requests, and rotate the room secret at will. Rotating the secret invalidates existing invite links while maintaining currently connected encrypted sessions.',
  },
];

function Mark({ state }) {
  if (state === 'yes') return <span className="mv-mark yes" aria-label="Yes">✓</span>;
  if (state === 'part') return <span className="mv-mark part" aria-label="Partial">–</span>;
  return <span className="mv-mark no" aria-label="No">✕</span>;
}

function Reveal({ children, delay = 0, y = 24, className = '', style }) {
  return (
    <motion.div
      className={className}
      style={style}
      initial={{ opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-40px' }}
      transition={{ duration: 0.55, delay, ease: [0.16, 1, 0.3, 1] }}
    >
      {children}
    </motion.div>
  );
}

function SectionHead({ eyebrow, title, sub, accent }) {
  return (
    <Reveal className="mv-head">
      {eyebrow && <span className="mv-eyebrow">{eyebrow}</span>}
      <h2 className="mv-h2" style={accent ? { color: accent } : undefined}>{title}</h2>
      {sub && <p className="mv-sub">{sub}</p>}
    </Reveal>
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

  // Core Authentication & Launch State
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

  // Interactive Product Showcase State
  const [activeShowcaseTab, setActiveShowcaseTab] = useState('chat');
  const [demoVoicePlaying, setDemoVoicePlaying] = useState(false);
  const [demoMicMuted, setDemoMicMuted] = useState(false);
  const [demoCameraOff, setDemoCameraOff] = useState(false);

  // Developer Sandbox State
  const [activeCodeLang, setActiveCodeLang] = useState('js');
  const [codeCopied, setCodeCopied] = useState(false);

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
    const finalSecret = roomPassword
      ? `PW:${btoa(encodeURIComponent(roomPassword))}_${pubKeyHex}`
      : `${secretHex}_${pubKeyHex}`;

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
    let finalSecret = '';
    if (inviteSecret) finalSecret = inviteSecret;
    else if (roomPassword) finalSecret = `PW:${btoa(encodeURIComponent(roomPassword))}`;
    if (finalSecret) sessionStorage.setItem(`muvlk:room:${code}:auth`, finalSecret);

    window.location.href = `/chat/${code}`;
  };

  const regenerateCode = () => setGeneratedCode(generateRoomCode());

  const copyCode = () => {
    navigator.clipboard.writeText(generatedCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 1400);
  };

  const copySnippet = () => {
    navigator.clipboard.writeText(CODE_EXAMPLES[activeCodeLang]);
    setCodeCopied(true);
    setTimeout(() => setCodeCopied(false), 1400);
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (action === 'create') handleCreateRoom();
      else handleJoinRoom();
    }
  };

  const openModal = (mode) => {
    setAction(mode);
    setError('');
    setIsModalOpen(true);
    setMobileMenuOpen(false);
  };

  useEffect(() => {
    const handleEsc = (e) => {
      if (e.key === 'Escape') {
        setIsModalOpen(false);
        setMobileMenuOpen(false);
      }
    };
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

      {/* ============ NAVIGATION HEADER ============ */}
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
            <ThemeToggle />
            <button className="mv-btn mv-btn-ghost mv-nav-signin" onClick={() => openModal('join')}>Join</button>
            <button className="mv-btn mv-btn-primary" onClick={() => openModal('create')}>Launch Room</button>
            <button className="mv-nav-burger" onClick={() => setMobileMenuOpen(true)} aria-label="Open menu">
              <MenuIcon size={22} />
            </button>
          </div>
        </nav>
      </header>

      {/* Mobile Drawer */}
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
                <button className="mv-drawer-close" onClick={() => setMobileMenuOpen(false)} aria-label="Close menu">
                  <CloseIcon size={20} />
                </button>
              </div>
              <div className="mv-drawer-links">
                {NAV_LINKS.map((l) => (
                  <a key={l.href} href={l.href} onClick={() => setMobileMenuOpen(false)}>{l.label}</a>
                ))}
                <Link href="/status" onClick={() => setMobileMenuOpen(false)}>Network Status</Link>
                <Link href="/docs" onClick={() => setMobileMenuOpen(false)}>API & SDK Docs</Link>
                <Link href="/developer" onClick={() => setMobileMenuOpen(false)}>Developer Portal</Link>
              </div>
              <button className="mv-btn mv-btn-primary mv-drawer-cta" onClick={() => openModal('create')}>
                Launch Secure Room
              </button>
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      <main id="top" className="mv-main">
        {/* ============ HERO SECTION ============ */}
        <section className="mv-hero">
          <motion.div className="mv-hero-badge"
            initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}>
            <LockIcon size={13} />
            <span>NIST FIPS 203 & 204 COMPLIANT · HYBRID POST-QUANTUM P2P</span>
            <span className="mv-hero-badge-live"><span className="mv-pulse-dot" /> active</span>
          </motion.div>

          <motion.h1 className="mv-hero-title"
            initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.65, delay: 0.05, ease: [0.16, 1, 0.3, 1] }}>
            Zero-Knowledge Communication.<br />
            <span className="mv-gradient-text">Real Peer-to-Peer.</span>
          </motion.h1>

          <motion.p className="mv-hero-sub"
            initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.65, delay: 0.12 }}>
            MUVLK connects browsers directly using ML-KEM-1024 post-quantum key encapsulation, continuous forward secrecy ratcheting, and unlimited peer file transfers. No accounts, no phone numbers, and zero server retention.
          </motion.p>

          {/* Inline Instant Room Launcher Dock */}
          <motion.div className="mv-hero-dock"
            initial={{ opacity: 0, y: 28 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, delay: 0.2 }}>
            <div className="mv-dock-tabs">
              <button
                className={`mv-dock-tab ${action === 'create' ? 'active' : ''}`}
                onClick={() => { setAction('create'); setError(''); }}
              >
                <VideoIcon size={14} /> Create Room
              </button>
              <button
                className={`mv-dock-tab ${action === 'join' ? 'active' : ''}`}
                onClick={() => { setAction('join'); setError(''); }}
              >
                <UsersIcon size={14} /> Join by Code
              </button>
            </div>

            <div className="mv-dock-inputs">
              <div className="mv-dock-row">
                <input
                  type="text"
                  className="mv-input"
                  placeholder="Your display name…"
                  value={username}
                  onChange={(e) => { setUsername(e.target.value); setError(''); }}
                  onKeyDown={handleKeyDown}
                  maxLength={24}
                  autoComplete="off"
                />

                {action === 'create' ? (
                  <div className="mv-code-box" style={{ padding: '6px 10px', minWidth: 160 }}>
                    <span className="mv-code" style={{ fontSize: 18, letterSpacing: 2 }}>{generatedCode}</span>
                    <div className="mv-code-actions">
                      <button onClick={copyCode} title="Copy code" className={copied ? 'copied' : ''}>
                        {copied ? <CheckCircleIcon size={14} /> : <CopyIcon size={14} />}
                      </button>
                      <button onClick={regenerateCode} title="Regenerate code">
                        <RefreshIcon size={14} />
                      </button>
                    </div>
                  </div>
                ) : (
                  <input
                    type="text"
                    className="mv-input mv-code-input"
                    style={{ fontSize: 16, letterSpacing: 3, maxWidth: 140 }}
                    placeholder="CODE"
                    value={roomCode}
                    onChange={handleRoomCodeChange}
                    onKeyDown={handleKeyDown}
                    maxLength={6}
                    autoComplete="off"
                  />
                )}
              </div>

              <div className="mv-dock-opts">
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <label htmlFor="dock-mode" style={{ color: 'var(--text-muted)' }}>Routing:</label>
                  <select
                    id="dock-mode"
                    value={connectionMode}
                    onChange={(e) => setConnectionMode(e.target.value)}
                  >
                    <option value="direct">Direct P2P (Lowest Latency)</option>
                    <option value="relay">Relay-Only (Shield IP via TURN)</option>
                    <option value="lan">LAN-Only (Subnet)</option>
                  </select>
                </div>

                <button
                  className="mv-btn mv-btn-primary"
                  style={{ padding: '8px 18px', fontSize: 13 }}
                  onClick={action === 'create' ? handleCreateRoom : handleJoinRoom}
                  disabled={isStarting}
                >
                  {isStarting ? (
                    <><span className="spin" style={{ display: 'inline-block', width: 12, height: 12, border: '2px solid currentColor', borderTopColor: 'transparent', borderRadius: '50%' }} /> Starting…</>
                  ) : action === 'create' ? (
                    'Initialize Room →'
                  ) : (
                    'Connect →'
                  )}
                </button>
              </div>

              {error && (
                <div className="mv-modal-error" style={{ margin: '4px 0 0' }}>
                  <AlertTriangleIcon size={14} color="var(--danger)" />
                  <span>{error}</span>
                </div>
              )}
            </div>
          </motion.div>

          {/* Hero Trust Badges */}
          <motion.div className="mv-hero-trust"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.8, delay: 0.35 }}>
            <span><CheckCircleIcon size={14} color="var(--primary)" /> Zero Account Registration</span>
            <span><CheckCircleIcon size={14} color="var(--primary)" /> Browser-Native WebRTC</span>
            <span><CheckCircleIcon size={14} color="var(--primary)" /> Ephemeral RAM State Only</span>
          </motion.div>

          {/* Key Metrics */}
          <motion.div className="mv-stats"
            initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, delay: 0.45 }}>
            {HERO_STATS.map((s) => (
              <div className="mv-stat" key={s.label}>
                <div className="mv-stat-value">{s.value}</div>
                <div className="mv-stat-label">{s.label}</div>
              </div>
            ))}
          </motion.div>

          {/* Architecture Chips */}
          <div className="mv-arch-strip">
            {ARCH_CHIPS.map((c) => (
              <div className="mv-arch-chip" key={c.label}>
                <c.icon size={14} color={c.color} />
                <span>{c.label}: <strong>{c.value}</strong></span>
              </div>
            ))}
          </div>

          {/* ============ LIVE INTERACTIVE PRODUCT SHOWCASE ============ */}
          <div id="tour" className="mv-showcase">
            <div className="mv-showcase-titlebar">
              <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                <div className="mv-window-dots">
                  <span className="mv-window-dot red" />
                  <span className="mv-window-dot yellow" />
                  <span className="mv-window-dot green" />
                </div>
                <span className="mv-showcase-badge">
                  <span className="mv-pulse-dot" /> ML-KEM-1024 DIRECT · 14ms · SAS #8294
                </span>
              </div>

              <div className="mv-showcase-tabs">
                <button
                  className={`mv-showcase-tab ${activeShowcaseTab === 'chat' ? 'active' : ''}`}
                  onClick={() => setActiveShowcaseTab('chat')}
                >
                  <ChatIcon size={13} /> Chat & P2P Files
                </button>
                <button
                  className={`mv-showcase-tab ${activeShowcaseTab === 'calls' ? 'active' : ''}`}
                  onClick={() => setActiveShowcaseTab('calls')}
                >
                  <VideoIcon size={13} /> HD Calling Grid
                </button>
                <button
                  className={`mv-showcase-tab ${activeShowcaseTab === 'crypto' ? 'active' : ''}`}
                  onClick={() => setActiveShowcaseTab('crypto')}
                >
                  <ShieldCheckIcon size={13} /> Cryptographic Inspector
                </button>
              </div>
            </div>

            <div className="mv-showcase-body">
              {activeShowcaseTab === 'chat' && (
                <>
                  <div className="mv-sc-sidebar">
                    <div className="mv-sc-room-card">
                      <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-muted)', letterSpacing: '0.08em' }}>ACTIVE ROOM</span>
                      <div style={{ fontSize: 16, fontWeight: 700, fontFamily: 'var(--font-mono)', color: 'var(--text-primary)', marginTop: 2 }}>ZK-9041</div>
                      <div style={{ fontSize: 11, color: 'var(--primary)', marginTop: 2, display: 'flex', alignItems: 'center', gap: 4 }}>
                        <LockIcon size={10} /> Ratchet Epoch #14
                      </div>
                    </div>

                    <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                      Participants (3)
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12 }}>
                        <div style={{ width: 24, height: 24, borderRadius: '50%', background: '#10B981', color: '#042f1a', display: 'grid', placeItems: 'center', fontWeight: 700, fontSize: 10 }}>AL</div>
                        <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>Alice (Host)</span>
                        <span style={{ marginLeft: 'auto', width: 6, height: 6, borderRadius: '50%', background: '#10B981' }} />
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12 }}>
                        <div style={{ width: 24, height: 24, borderRadius: '50%', background: '#3B82F6', color: '#FFFFFF', display: 'grid', placeItems: 'center', fontWeight: 700, fontSize: 10 }}>BO</div>
                        <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>Bob (Guest)</span>
                        <span style={{ marginLeft: 'auto', width: 6, height: 6, borderRadius: '50%', background: '#10B981' }} />
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12 }}>
                        <div style={{ width: 24, height: 24, borderRadius: '50%', background: '#F59E0B', color: '#18181B', display: 'grid', placeItems: 'center', fontWeight: 700, fontSize: 10 }}>PQ</div>
                        <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>Sentinel Bot</span>
                        <span style={{ marginLeft: 'auto', width: 6, height: 6, borderRadius: '50%', background: '#10B981' }} />
                      </div>
                    </div>
                  </div>

                  <div className="mv-sc-main">
                    <div className="mv-sc-header">
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <div style={{ width: 8, height: 8, borderRadius: '50%', background: '#10B981' }} />
                        <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)' }}>#general-direct-channel</span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12, fontSize: 11, color: 'var(--text-muted)' }}>
                        <span>P2P DataChannel: OPEN</span>
                        <span style={{ color: 'var(--primary)' }}>E2EE Verified</span>
                      </div>
                    </div>

                    <div className="mv-sc-messages">
                      <div style={{ alignSelf: 'flex-start', maxWidth: '78%' }}>
                        <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 3 }}>Alice · 10:42 AM</div>
                        <div style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-light)', padding: '10px 14px', borderRadius: 8, fontSize: 13, color: 'var(--text-primary)', lineHeight: 1.5 }}>
                          Streaming the signed kernel firmware build directly to you via WebRTC DataChannel. Bypassing cloud disks completely.
                        </div>
                      </div>

                      {/* Unlimited P2P File Card */}
                      <div style={{ alignSelf: 'flex-start', width: '340px', background: 'var(--bg-card)', border: '1px solid var(--border-light)', borderRadius: 10, padding: 12 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <div style={{ width: 36, height: 36, borderRadius: 8, background: 'rgba(16, 185, 129, 0.12)', color: 'var(--primary)', display: 'grid', placeItems: 'center' }}>
                            <FileIcon size={20} />
                          </div>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text-primary)' }} className="truncate">firmware-v4.2-signed.iso</div>
                            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>4.82 GB · 84.6 MB/s (Direct P2P)</div>
                          </div>
                        </div>
                        <div style={{ marginTop: 10, height: 4, borderRadius: 2, background: 'var(--border-subtle)', overflow: 'hidden' }}>
                          <div style={{ width: '74%', height: '100%', background: 'var(--primary)' }} />
                        </div>
                      </div>

                      {/* Interactive Simulated Voice Player */}
                      <div style={{ alignSelf: 'flex-end', width: '310px', background: 'var(--primary)', borderRadius: 10, padding: '10px 14px', color: '#042f1a' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <button
                            onClick={() => setDemoVoicePlaying(v => !v)}
                            style={{ width: 28, height: 28, borderRadius: '50%', background: '#042f1a', color: '#FFFFFF', border: 'none', display: 'grid', placeItems: 'center', cursor: 'pointer' }}
                          >
                            {demoVoicePlaying ? <PauseIcon size={12} /> : <PlayIcon size={12} />}
                          </button>
                          <div style={{ flex: 1 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 2, height: 20 }}>
                              {[40, 70, 90, 50, 80, 100, 60, 45, 85, 95, 60, 40, 75, 88, 55, 35, 90, 65, 45].map((h, i) => (
                                <span
                                  key={i}
                                  style={{
                                    flex: 1,
                                    height: `${h}%`,
                                    background: '#042f1a',
                                    borderRadius: 1,
                                    opacity: demoVoicePlaying && i < 11 ? 1 : 0.45
                                  }}
                                />
                              ))}
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5, fontWeight: 600, marginTop: 4 }}>
                              <span>{demoVoicePlaying ? '0:14 / 0:28' : '0:00 / 0:28'}</span>
                              <span>🔒 E2EE Voice Memo</span>
                            </div>
                          </div>
                        </div>
                      </div>

                      <div style={{ alignSelf: 'flex-end', maxWidth: '78%' }}>
                        <div style={{ background: 'var(--primary)', color: '#042f1a', padding: '10px 14px', borderRadius: 8, fontSize: 13, fontWeight: 500 }}>
                          Received chunk stream. Cryptographic signature verified against host authority ML-DSA-87.
                        </div>
                      </div>
                    </div>

                    {/* Floating Call Bar */}
                    <div className="mv-sc-call-dock">
                      <button
                        onClick={() => setDemoMicMuted(m => !m)}
                        style={{ width: 32, height: 32, borderRadius: '50%', background: demoMicMuted ? '#EF4444' : 'var(--bg-surface)', color: demoMicMuted ? '#FFF' : 'var(--text-primary)', border: '1px solid var(--border-light)', display: 'grid', placeItems: 'center', cursor: 'pointer' }}
                        title="Toggle Mic"
                      >
                        {demoMicMuted ? <MicOffIcon size={14} /> : <MicIcon size={14} />}
                      </button>
                      <button
                        onClick={() => setDemoCameraOff(c => !c)}
                        style={{ width: 32, height: 32, borderRadius: '50%', background: demoCameraOff ? '#EF4444' : 'var(--bg-surface)', color: demoCameraOff ? '#FFF' : 'var(--text-primary)', border: '1px solid var(--border-light)', display: 'grid', placeItems: 'center', cursor: 'pointer' }}
                        title="Toggle Video"
                      >
                        {demoCameraOff ? <VideoOffIcon size={14} /> : <VideoIcon size={14} />}
                      </button>
                      <button
                        style={{ width: 32, height: 32, borderRadius: '50%', background: 'var(--bg-surface)', color: 'var(--text-primary)', border: '1px solid var(--border-light)', display: 'grid', placeItems: 'center', cursor: 'pointer' }}
                        title="Share Screen"
                      >
                        <ScreenShareIcon size={14} />
                      </button>
                      <div style={{ width: 1, height: 18, background: 'var(--border-medium)' }} />
                      <button
                        style={{ background: '#EF4444', color: '#FFF', border: 'none', padding: '6px 12px', borderRadius: 9999, fontSize: 12, fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4 }}
                      >
                        <PhoneIcon size={12} /> Leave
                      </button>
                    </div>

                    <div className="mv-sc-inputbar">
                      <input
                        type="text"
                        className="mv-input"
                        placeholder="Type an end-to-end encrypted message…"
                        readOnly
                        value="Protected by continuous ML-KEM double ratchets..."
                        style={{ fontSize: 13 }}
                      />
                      <button className="mv-btn mv-btn-primary" style={{ padding: '8px 14px', fontSize: 13 }}>
                        Send
                      </button>
                    </div>
                  </div>
                </>
              )}

              {activeShowcaseTab === 'calls' && (
                <div style={{ flex: 1, padding: 18, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, background: '#09090B' }}>
                  <div style={{ position: 'relative', borderRadius: 10, background: '#141417', border: '2px solid var(--primary)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
                    <div style={{ width: 64, height: 64, borderRadius: '50%', background: '#10B981', color: '#042f1a', display: 'grid', placeItems: 'center', fontSize: 24, fontWeight: 800 }}>AL</div>
                    <span style={{ position: 'absolute', bottom: 12, left: 12, background: 'rgba(0,0,0,0.7)', padding: '3px 8px', borderRadius: 4, fontSize: 11, fontWeight: 600, color: '#FAFAFA' }}>
                      Alice (Active Speaker)
                    </span>
                    <span style={{ position: 'absolute', top: 12, right: 12, background: 'rgba(16,185,129,0.15)', color: '#34D399', border: '1px solid rgba(16,185,129,0.3)', padding: '2px 6px', borderRadius: 4, fontSize: 10, fontWeight: 700 }}>
                      DIRECT P2P
                    </span>
                  </div>

                  <div style={{ position: 'relative', borderRadius: 10, background: '#141417', border: '1px solid var(--border-light)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
                    <div style={{ width: 64, height: 64, borderRadius: '50%', background: '#3B82F6', color: '#FFF', display: 'grid', placeItems: 'center', fontSize: 24, fontWeight: 800 }}>BO</div>
                    <span style={{ position: 'absolute', bottom: 12, left: 12, background: 'rgba(0,0,0,0.7)', padding: '3px 8px', borderRadius: 4, fontSize: 11, fontWeight: 600, color: '#FAFAFA' }}>
                      Bob (You)
                    </span>
                  </div>

                  <div style={{ position: 'relative', borderRadius: 10, background: '#141417', border: '1px solid var(--border-light)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
                    <div style={{ width: 64, height: 64, borderRadius: '50%', background: '#8B5CF6', color: '#FFF', display: 'grid', placeItems: 'center', fontSize: 24, fontWeight: 800 }}>CA</div>
                    <span style={{ position: 'absolute', bottom: 12, left: 12, background: 'rgba(0,0,0,0.7)', padding: '3px 8px', borderRadius: 4, fontSize: 11, fontWeight: 600, color: '#FAFAFA' }}>
                      Carol
                    </span>
                  </div>

                  <div style={{ position: 'relative', borderRadius: 10, background: '#141417', border: '1px solid var(--border-light)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
                    <div style={{ width: 64, height: 64, borderRadius: '50%', background: '#EC4899', color: '#FFF', display: 'grid', placeItems: 'center', fontSize: 24, fontWeight: 800 }}>DA</div>
                    <span style={{ position: 'absolute', bottom: 12, left: 12, background: 'rgba(0,0,0,0.7)', padding: '3px 8px', borderRadius: 4, fontSize: 11, fontWeight: 600, color: '#FAFAFA' }}>
                      David
                    </span>
                  </div>
                </div>
              )}

              {activeShowcaseTab === 'crypto' && (
                <div style={{ flex: 1, padding: 24, overflowY: 'auto', background: '#0D0D10', fontFamily: 'var(--font-mono)', fontSize: 12 }}>
                  <div style={{ color: 'var(--primary)', fontWeight: 700, marginBottom: 14 }}>
                    PROTOCOL NEGOTIATION TRACE · SESSION ID: f92a8e41-01b8-4c22-b2d9
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10, color: '#A1A1AA' }}>
                    <div>[00.012s] [CLIENT-A] Generated Ephemeral Classical X25519 KeyPair (Curve25519)</div>
                    <div>[00.015s] [CLIENT-A] Encapsulated NIST FIPS 203 ML-KEM-1024 Kyber Ciphertext (1,568 bytes)</div>
                    <div>[00.021s] [CLIENT-A] Signed payload with Host Authority ML-DSA-87 Dilithium (NIST FIPS 204)</div>
                    <div>[00.038s] [SIGNALING] Transited blind rendezvous channel (Zero plaintext inspection)</div>
                    <div>[00.044s] [CLIENT-B] Decapsulated ML-KEM-1024 Shared Secret (K_pq)</div>
                    <div>[00.048s] [CLIENT-B] Combined K_classical + K_pq into HKDF-Extract(Salt, IKM)</div>
                    <div style={{ color: 'var(--primary)', fontWeight: 600 }}>[00.052s] [RATCHET] Derived 256-bit Root Key (RK) & Initial Sending Chain Key (CK_s)</div>
                    <div>[00.055s] [VERIFY] Short Authentication String (SAS) computed: #8294 (Safety Number Match)</div>
                    <div>[00.060s] [TRANSPORT] WebRTC Direct SCTP DataChannel Open: e2ee_v3_ratchet READY</div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* ============ EDITORIAL SPLIT-SCREEN 1: TRUE P2P ============ */}
        <section id="architecture" className="mv-section">
          <div className="mv-editorial-grid">
            <Reveal className="mv-editorial-content">
              <span className="mv-eyebrow">Zero Cloud Retention</span>
              <h3>No central servers storing your messages or media.</h3>
              <p>
                Legacy communication tools (Slack, Zoom, WhatsApp, Discord) store message histories, attachments, and call logs in database clusters. Even when encrypted, metadata regarding who you speak to and when remains exposed.
              </p>
              <div className="mv-editorial-list">
                <div className="mv-editorial-item">
                  <div className="mv-editorial-item-icon">✓</div>
                  <div className="mv-editorial-item-text">
                    <strong>Browser-to-Browser WebRTC Direct Pipes</strong>
                    <span>Audio, video, and file streams route directly between participants without transiting intermediate storage disks.</span>
                  </div>
                </div>
                <div className="mv-editorial-item">
                  <div className="mv-editorial-item-icon">✓</div>
                  <div className="mv-editorial-item-text">
                    <strong>RAM-Only Ephemeral Signaling</strong>
                    <span>Signaling servers only broker initial ICE rendezvous. State evaporates immediately upon room teardown.</span>
                  </div>
                </div>
                <div className="mv-editorial-item">
                  <div className="mv-editorial-item-icon">✓</div>
                  <div className="mv-editorial-item-text">
                    <strong>Unlimited Direct File Transfers</strong>
                    <span>Stream gigabytes of documents or disk images without cloud bandwidth caps or upload size limits.</span>
                  </div>
                </div>
              </div>
            </Reveal>

            <Reveal delay={0.15} className="mv-editorial-visual">
              <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', letterSpacing: '0.08em', marginBottom: 16 }}>
                DATA FLOW COMPARISON
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div style={{ padding: 14, borderRadius: 8, background: 'rgba(239, 68, 68, 0.08)', border: '1px solid rgba(239, 68, 68, 0.2)' }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color: '#EF4444', marginBottom: 6 }}>Legacy Cloud SaaS</div>
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                    Client A ➔ Cloud Ingest Server ➔ Postgres / S3 Storage DB ➔ Analytics Worker ➔ Client B
                  </div>
                </div>
                <div style={{ padding: 14, borderRadius: 8, background: 'rgba(16, 185, 129, 0.08)', border: '1.5px solid var(--primary)' }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--primary)', marginBottom: 6 }}>MUVLK Direct Architecture</div>
                  <div style={{ fontSize: 12, color: 'var(--text-primary)', lineHeight: 1.5 }}>
                    Client A ⟷ [Direct Authenticated WebRTC Pipe] ⟷ Client B
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--primary)', marginTop: 6, fontWeight: 600 }}>
                    ★ 0 bytes cloud storage · 0 databases · Sub-20ms latency
                  </div>
                </div>
              </div>
            </Reveal>
          </div>
        </section>

        {/* ============ EDITORIAL SPLIT-SCREEN 2: POST-QUANTUM ============ */}
        <section id="security" className="mv-section mv-section-alt">
          <div className="mv-editorial-grid">
            <Reveal className="mv-editorial-visual">
              <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', letterSpacing: '0.08em', marginBottom: 16 }}>
                CRYPTOGRAPHIC PRIMITIVES (NIST FIPS 203 / 204)
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 14px', borderRadius: 6, background: 'var(--bg-surface)', border: '1px solid var(--border-light)', fontSize: 12 }}>
                  <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>ML-KEM-1024 (Kyber)</span>
                  <span style={{ color: 'var(--primary)', fontWeight: 700 }}>Post-Quantum KEM</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 14px', borderRadius: 6, background: 'var(--bg-surface)', border: '1px solid var(--border-light)', fontSize: 12 }}>
                  <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>Curve25519 (X25519)</span>
                  <span style={{ color: 'var(--info)', fontWeight: 700 }}>Classical Diffie-Hellman</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 14px', borderRadius: 6, background: 'var(--bg-surface)', border: '1px solid var(--border-light)', fontSize: 12 }}>
                  <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>ML-DSA-87 (Dilithium)</span>
                  <span style={{ color: 'var(--primary)', fontWeight: 700 }}>Post-Quantum Signatures</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 14px', borderRadius: 6, background: 'var(--bg-surface)', border: '1px solid var(--border-light)', fontSize: 12 }}>
                  <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>XChaCha20-Poly1305</span>
                  <span style={{ color: 'var(--text-muted)', fontWeight: 700 }}>Authenticated Cipher</span>
                </div>
              </div>
            </Reveal>

            <Reveal delay={0.15} className="mv-editorial-content">
              <span className="mv-eyebrow">Quantum Defense</span>
              <h3>Protection against Harvest-Now-Decrypt-Later threats.</h3>
              <p>
                Hostile state actors systematically archive encrypted internet traffic today in anticipation of cryptanalytically relevant quantum computers. Classical RSA and ECC algorithms will fail against Shor&apos;s algorithm.
              </p>
              <div className="mv-editorial-list">
                <div className="mv-editorial-item">
                  <div className="mv-editorial-item-icon">✓</div>
                  <div className="mv-editorial-item-text">
                    <strong>NIST FIPS 203 Hybrid Combiner</strong>
                    <span>MUVLK binds classical ECDH keys with ML-KEM-1024, ensuring session security survives even if one primitive is compromised.</span>
                  </div>
                </div>
                <div className="mv-editorial-item">
                  <div className="mv-editorial-item-icon">✓</div>
                  <div className="mv-editorial-item-text">
                    <strong>Continuous Forward Secrecy Ratchets</strong>
                    <span>Session keys evolve with every message and call session. Compromising a future key does not reveal past conversations.</span>
                  </div>
                </div>
                <div className="mv-editorial-item">
                  <div className="mv-editorial-item-icon">✓</div>
                  <div className="mv-editorial-item-text">
                    <strong>Client-Side Authority Verification</strong>
                    <span>Host identity and participant admissions are signed client-side with post-quantum digital signatures.</span>
                  </div>
                </div>
              </div>
            </Reveal>
          </div>
        </section>

        {/* ============ ROUTING & PRIVACY MODES ============ */}
        <section id="modes" className="mv-section">
          <SectionHead
            eyebrow="Fail-Closed Routing"
            title="Configure your privacy profile"
            sub="Choose how your browser negotiates WebRTC ICE candidates based on threat model and network requirements."
          />
          <div className="mv-modes-grid">
            {CONN_MODES.map((m, i) => (
              <Reveal key={m.title} delay={i * 0.08} className="mv-card">
                <div className="mv-card-inner">
                  <span className={`mv-mode-badge mv-mode-${m.tone}`}>{m.badge}</span>
                  <div className="mv-mode-title">{m.title}</div>
                  <p className="mv-feat-desc">{m.desc}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </section>

        {/* ============ EXTREME100 DEFENSE-IN-DEPTH ============ */}
        <section className="mv-section mv-section-alt">
          <SectionHead
            eyebrow="Optional Multi-Layer Security"
            title="Extreme100 defense-in-depth"
            sub="For users requiring mathematical redundancy against single-cipher algorithmic failure."
          />
          <Reveal className="mv-x100">
            <h3 className="mv-x100-title">100 Sequential Encryption Passes</h3>
            <p className="mv-x100-body">
              Extreme100 layers 100 authenticated-encryption passes using domain-separated per-layer keys derived via HKDF-SHA512.
            </p>
            <div className="mv-x100-formula">
              <span className="mv-pill mv-pill-purple">50 × XChaCha20-Poly1305</span>
              <span className="mv-x100-plus">+</span>
              <span className="mv-pill mv-pill-blue">50 × AES-256-GCM</span>
            </div>
            <p className="mv-x100-disclaimer">
              <strong>Technical Scope:</strong> Extreme100 provides defense-in-depth against cryptanalytic breakthroughs in a specific algorithm. It is not a claim of &ldquo;100× security&rdquo; and preserves authenticated protocol integrity.
            </p>
            <button className="mv-btn mv-btn-glass mv-x100-toggle" onClick={() => setShowAll100Layers(v => !v)}>
              <ShieldCheckIcon size={15} /> {showAll100Layers ? 'Hide layer inspection' : 'Inspect all 100 cryptographic passes'}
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

        {/* ============ COMPARISON MATRIX ============ */}
        <section id="compare" className="mv-section">
          <SectionHead
            eyebrow="Product Comparison"
            title="Architectural reality check"
            sub="How MUVLK compares to traditional centralized and consumer messaging platforms."
          />
          <Reveal className="mv-table-wrap">
            <table className="mv-table">
              <thead>
                <tr>
                  <th className="mv-table-feat">Capability</th>
                  {COMPARISON_PRODUCTS.map((p, i) => (
                    <th key={p} className={i === 0 ? 'mv-table-us' : ''}>
                      {p}{i === 0 && <span className="mv-table-tag">MUVLK</span>}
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
            <span className="mv-mark yes">✓</span> Supported · <span className="mv-mark part">–</span> Partial / optional · <span className="mv-mark no">✕</span> Unsupported.
            Reflects default consumer configuration. All product trademarks belong to their respective owners.
          </p>
        </section>

        {/* ============ DEVELOPER PORTAL & SDK ============ */}
        <section id="developers" className="mv-section mv-section-alt">
          <SectionHead
            eyebrow="Headless Platform"
            title="Integrate MUVLK into your applications"
            sub="Use our client-side WebRTC state machines, ML-KEM key exchange, and ephemeral signaling APIs in your software."
          />
          <Reveal className="mv-code-sandbox">
            <div className="mv-code-nav">
              <div className="mv-code-tabs">
                <button
                  className={`mv-code-tab ${activeCodeLang === 'js' ? 'active' : ''}`}
                  onClick={() => setActiveCodeLang('js')}
                >
                  TypeScript SDK
                </button>
                <button
                  className={`mv-code-tab ${activeCodeLang === 'react' ? 'active' : ''}`}
                  onClick={() => setActiveCodeLang('react')}
                >
                  React Hook
                </button>
                <button
                  className={`mv-code-tab ${activeCodeLang === 'curl' ? 'active' : ''}`}
                  onClick={() => setActiveCodeLang('curl')}
                >
                  Signaling cURL
                </button>
                <button
                  className={`mv-code-tab ${activeCodeLang === 'python' ? 'active' : ''}`}
                  onClick={() => setActiveCodeLang('python')}
                >
                  Python Client
                </button>
              </div>

              <button className="mv-code-copy-btn" onClick={copySnippet}>
                {codeCopied ? <CheckCircleIcon size={13} color="var(--primary)" /> : <CopyIcon size={13} />}
                <span>{codeCopied ? 'Copied' : 'Copy Code'}</span>
              </button>
            </div>

            <pre className="mv-code-content">
              <code>{CODE_EXAMPLES[activeCodeLang]}</code>
            </pre>
          </Reveal>
        </section>

        {/* ============ HONEST PRIVACY: WHAT WE DON'T STORE ============ */}
        <section className="mv-section">
          <SectionHead
            eyebrow="Transparency"
            title="What MUVLK is engineered never to store"
            sub="No marketing euphemisms. The protocol is structured so the host server is blind to your conversations."
          />
          <div className="mv-nostore-grid">
            {NO_STORE.map((n, i) => (
              <Reveal key={n} delay={i * 0.05} className="mv-nostore-card">
                <span className="mv-nostore-x">✕</span>
                <span>{n}</span>
              </Reveal>
            ))}
          </div>
        </section>

        {/* ============ FAQ ACCORDION ============ */}
        <section id="faq" className="mv-section mv-section-alt">
          <SectionHead
            eyebrow="Knowledge Base"
            title="Frequently asked questions"
            sub="Rigorous, factual details on networking, cryptography, and protocol implementation."
          />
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
                        transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}>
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
            <span className="mv-eyebrow">Enterprise-Grade Communication</span>
            <h2 className="mv-final-title">Private communication starts with the participants.</h2>
            <p className="mv-sub">Spin up an encrypted room directly from your browser in seconds — zero signups required.</p>
            <div className="mv-hero-cta" style={{ marginTop: 24 }}>
              <button className="mv-btn mv-btn-primary mv-btn-lg" onClick={() => openModal('create')}>
                <VideoIcon size={18} /> Initialize Secure Room
              </button>
              <button className="mv-btn mv-btn-glass mv-btn-lg" onClick={() => openModal('join')}>
                <UsersIcon size={18} /> Join Existing Room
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
            <p>Production-grade peer-to-peer communication platform with hybrid post-quantum cryptography.</p>
          </div>
          <div className="mv-footer-col">
            <h4>Product</h4>
            <a href="#tour">Product Tour</a>
            <a href="#architecture">Architecture</a>
            <a href="#security">Post-Quantum</a>
            <Link href="/status">Network Status</Link>
          </div>
          <div className="mv-footer-col">
            <h4>Developers</h4>
            <Link href="/docs">Documentation</Link>
            <Link href="/developer">Developer Console</Link>
            <a href="https://github.com/ItSheikhSalman/muvlk-chat" target="_blank" rel="noopener noreferrer">GitHub Repository</a>
          </div>
          <div className="mv-footer-col">
            <h4>Security</h4>
            <a href="#faq">Security Policy</a>
            <a href="https://github.com/ItSheikhSalman/muvlk-chat/security/advisories/new" target="_blank" rel="noopener noreferrer">Report Vulnerability</a>
            <a href="#compare">Comparison Matrix</a>
          </div>
        </div>
        <div className="mv-footer-bottom">
          <span>&copy; 2026 MUVLK. All rights reserved.</span>
          <span>NIST FIPS 203 & 204 implementation. Browser-native WebRTC peer transport. Zero central retention.</span>
        </div>
      </footer>

      {/* ============ AUTH / ROOM LAUNCH MODAL ============ */}
      <AnimatePresence>
        {isModalOpen && (
          <motion.div className="mv-modal-overlay"
            onClick={(e) => { if (e.target === e.currentTarget) setIsModalOpen(false); }}
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <motion.div className="mv-modal"
              initial={{ opacity: 0, y: 30, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 20, scale: 0.97 }}
              transition={{ type: 'spring', stiffness: 260, damping: 26 }}>
              <button className="mv-modal-close" onClick={() => setIsModalOpen(false)} aria-label="Close">
                <CloseIcon size={18} />
              </button>

              <div className="mv-modal-head">
                <span className="mv-brand-logo mv-modal-logo"><MuvlkLogo size={22} /></span>
                <h2>{action === 'create' ? 'Create a Secure Room' : 'Join a Secure Room'}</h2>
                <p>ML-KEM-1024 Encrypted · RAM Ephemeral</p>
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
                <label htmlFor="mv-name">Display Name</label>
                <input id="mv-name" type="text" className="mv-input" placeholder="Enter your display name…" value={username}
                  onChange={(e) => { setUsername(e.target.value); setError(''); }} onKeyDown={handleKeyDown} maxLength={24} autoComplete="off" />
              </div>

              {action === 'create' ? (
                <>
                  <div className="mv-field">
                    <label>Share Room Code</label>
                    <div className="mv-code-box">
                      <span className="mv-code">{generatedCode}</span>
                      <div className="mv-code-actions">
                        <button onClick={copyCode} title="Copy code" className={copied ? 'copied' : ''}>
                          {copied ? <CheckCircleIcon size={16} /> : <CopyIcon size={16} />}
                        </button>
                        <button onClick={regenerateCode} title="Generate new code">
                          <RefreshIcon size={16} />
                        </button>
                      </div>
                    </div>
                  </div>
                  <div className="mv-field">
                    <label htmlFor="mv-cpw">Room Password (Optional)</label>
                    <input id="mv-cpw" type="password" className="mv-input" placeholder="Derives encrypted rendezvous" value={roomPassword}
                      onChange={(e) => setRoomPassword(e.target.value)} onKeyDown={handleKeyDown} />
                  </div>
                  <div className="mv-field">
                    <label htmlFor="mv-cmode">Routing Profile</label>
                    <select id="mv-cmode" className="mv-input mv-select" value={connectionMode} onChange={(e) => setConnectionMode(e.target.value)}>
                      <option value="direct">Direct P2P (Default, sub-20ms latency)</option>
                      <option value="relay">Relay-Only (Shields IP via TURN)</option>
                      <option value="lan">LAN-Only (Local Subnet)</option>
                    </select>
                  </div>
                  {error && <div className="mv-modal-error"><AlertTriangleIcon size={15} color="var(--danger)" /><span>{error}</span></div>}
                  <button className="mv-btn mv-btn-primary mv-btn-block" onClick={handleCreateRoom} disabled={isStarting}>
                    {isStarting ? <><span className="spin" /> Initializing…</> : <><VideoIcon size={17} /> Initialize Room</>}
                  </button>
                </>
              ) : (
                <>
                  <div className="mv-field">
                    <label htmlFor="mv-code">6-Digit Room Code</label>
                    <input id="mv-code" type="text" className={`mv-input mv-code-input ${error ? 'err' : ''}`} placeholder="ROOM" value={roomCode}
                      onChange={handleRoomCodeChange} onKeyDown={handleKeyDown} maxLength={6} autoFocus={!roomCode} autoComplete="off" />
                  </div>
                  <div className="mv-field">
                    <label htmlFor="mv-jpw">Room Password (If required)</label>
                    <input id="mv-jpw" type="password" className="mv-input" placeholder="Required if host protected room" value={roomPassword}
                      onChange={(e) => setRoomPassword(e.target.value)} onKeyDown={handleKeyDown} />
                  </div>
                  <div className="mv-field">
                    <label htmlFor="mv-jmode">Routing Profile</label>
                    <select id="mv-jmode" className="mv-input mv-select" value={connectionMode} onChange={(e) => setConnectionMode(e.target.value)}>
                      <option value="direct">Direct P2P (Default, sub-20ms latency)</option>
                      <option value="relay">Relay-Only (Shields IP via TURN)</option>
                      <option value="lan">LAN-Only (Local Subnet)</option>
                    </select>
                  </div>
                  {error && <div className="mv-modal-error"><AlertTriangleIcon size={15} color="var(--danger)" /><span>{error}</span></div>}
                  <button className="mv-btn mv-btn-primary mv-btn-block" onClick={handleJoinRoom} disabled={isStarting}>
                    {isStarting ? <><span className="spin" /> Connecting…</> : <><UsersIcon size={17} /> Connect to Peer</>}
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
