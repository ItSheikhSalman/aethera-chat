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
} from '@/components/Icons';
import QRCodeModal from '@/components/QRCodeModal';
import InstallModal from '@/components/InstallModal';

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
    if (roomPassword) {
      sessionStorage.setItem(`sv_room_pass_${code}`, roomPassword);
    } else {
      sessionStorage.removeItem(`sv_room_pass_${code}`);
    }

    try {
      await fetch('/api/room-peers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          roomId: code,
          peerId: `sv_${code}_host_init`,
          username: username.trim(),
          isHost: true,
        }),
      });
    } catch (e) {}

    router.push(`/chat/${code}?host=true&user=${encodeURIComponent(username.trim())}`);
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

    // Instant check: verify room exists and is active before navigating
    try {
      const res = await fetch(`/api/room-peers?roomId=${encodeURIComponent(cleanCode)}`);
      if (res.ok) {
        const data = await res.json();
        const activePeers = Array.isArray(data.peers) ? data.peers : [];
        const roomExists = data.exists === true || activePeers.length > 0;
        if (!roomExists) {
          setIsStarting(false);
          setError('Invalid room code. Room does not exist or host is offline.');
          return;
        }
      }
    } catch (e) {
      // Network hiccup fallback
    }

    const code = cleanCode;
    localStorage.setItem('sv_username', username.trim());
    if (roomPassword) {
      sessionStorage.setItem(`sv_room_pass_${code}`, roomPassword);
    } else {
      sessionStorage.removeItem(`sv_room_pass_${code}`);
    }
    router.push(`/chat/${code}?host=false&user=${encodeURIComponent(username.trim())}`);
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
          <a href="#security">Security</a>
          <Link href="/docs" style={{ color: 'var(--text-secondary)', textDecoration: 'none', fontSize: '14px', fontWeight: 500 }}>API &amp; Docs</Link>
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
      </nav>

      {/* Main Hero Section */}
      <section className="landing-section hero-section">
        <div className="hero-badge">
          <LockIcon size={14} />
          <span>Next-Generation Secure Communication</span>
        </div>
        <h1 className="hero-title">The Most Secure Way to Connect.</h1>
        <p className="hero-subtitle">
          Experience ultra-fast, serverless communication built for the modern web. 
          Muvlk uses Military-Grade End-to-End Encryption to ensure your conversations 
          stay strictly between you and your peers. No servers, no logs, total privacy.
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
          <span style={{ color: '#f1f5f9', fontWeight: 600 }}>Windows · Mac · Android · iOS</span>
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
            Download App ➔
          </button>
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

      {/* Security Section */}
      <section id="security" className="security-section">
        <div className="security-container">
          <div className="security-visual">
            <div className="shield-blob"></div>
            <div className="shield-icon-container">
              <LockIcon size={64} />
            </div>
          </div>
          <div className="security-content">
            <h2 className="section-title" style={{ fontSize: '2rem', marginBottom: '24px' }}>Zero-Knowledge Privacy</h2>
            <p className="section-subtitle" style={{ margin: '0', textAlign: 'left', marginBottom: '32px' }}>
              We believe privacy is a fundamental human right. Muvlk connects devices directly with full end-to-end encryption so that your communication never touches or gets saved on any central servers.
            </p>
            <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '16px', color: 'var(--text-primary)' }}>
              <li style={{ display: 'flex', alignItems: 'center', gap: '12px' }}><LockIcon size={18} color="var(--success)" /> Password Protected Rooms</li>
              <li style={{ display: 'flex', alignItems: 'center', gap: '12px' }}><ShieldCheckIcon size={18} color="var(--success)" /> Direct Peer-to-Peer Encrypted Communication</li>
              <li style={{ display: 'flex', alignItems: 'center', gap: '12px' }}><LockIcon size={18} color="var(--success)" /> Ephemeral Sessions (Zero Server Logs Stored)</li>
            </ul>
          </div>
        </div>
      </section>

      {/* About Section */}
      <section id="about" className="landing-section" style={{ padding: '120px 6%', background: 'var(--bg-deep)', position: 'relative', zIndex: 1 }}>
        <div className="section-header">
          <h2 className="section-title">About Muvlk</h2>
          <p className="section-subtitle" style={{ maxWidth: '800px' }}>
            Muvlk was born out of a critical need for truly private, untraceable communication in an era of mass surveillance and data harvesting.
          </p>
        </div>
        <div style={{ maxWidth: '800px', margin: '0 auto', color: 'var(--text-secondary)', fontSize: '1.1rem', lineHeight: '1.8', textAlign: 'center' }}>
          <p style={{ marginBottom: '24px' }}>
            Traditional chat applications rely on central servers that process, route, and often store your messages. This creates a honeypot for attackers and single points of failure. We decided to build a platform that literally cannot read your messages—because we don&apos;t have servers to store them, and we don&apos;t hold your keys.
          </p>
          <p>
            By leveraging advanced WebRTC direct peer-to-peer networking, Muvlk connects your device directly to your peers with end-to-end encryption. Welcome to the modern standard of secure, private communication.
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
            <p>Muvlk is a premium, serverless communication platform designed to provide the highest level of privacy and enterprise-grade security.</p>
          </div>
          <div className="footer-col">
            <h4>Product</h4>
            <ul>
              <li><a href="#features">Features</a></li>
              <li><a href="#security">Security</a></li>
              <li><a href="#">Enterprise Solutions</a></li>
            </ul>
          </div>
          <div className="footer-col">
            <h4>Resources</h4>
            <ul>
              <li><Link href="/docs">API Documentation</Link></li>
              <li><a href="#security">Security Overview</a></li>
              <li><a href="#about">About Muvlk</a></li>
            </ul>
          </div>
          <div className="footer-col">
            <h4>Connect</h4>
            <ul>
              <li><a href="#">Twitter</a></li>
              <li><a href="#">Discord</a></li>
              <li><a href="#">Contact Us</a></li>
            </ul>
          </div>
        </div>
        <div className="footer-bottom">
          <div>&copy; {new Date().getFullYear()} Muvlk. All rights reserved.</div>
          <div style={{ display: 'flex', gap: '16px' }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}><LockIcon size={14} /> End-to-End Encrypted</span>
            <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}><UsersIcon size={14} /> Decentralized P2P</span>
          </div>
        </div>
      </footer>

      {/* Auth Modal overlay */}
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
                      <span>⚠️</span> {error}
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
