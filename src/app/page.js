'use client';

import { useState, useEffect, useRef, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { generateRoomCode } from '@/lib/utils';
import {
  AetheraLogo,
  LockIcon,
  VideoIcon,
  UsersIcon,
  CopyIcon,
  RefreshIcon,
} from '@/components/Icons';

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

  // Prefetch route so navigation is instant
  useEffect(() => {
    if (generatedCode) {
      router.prefetch(`/chat/${generatedCode}`);
    }
  }, [generatedCode, router]);

  useEffect(() => {
    const urlAction = searchParams.get('action');
    const urlRoom = searchParams.get('room');
    const savedName = typeof localStorage !== 'undefined' ? localStorage.getItem('sv_username') : '';
    if (savedName && !username) setUsername(savedName);

    if (urlAction === 'join' || urlRoom) {
      setAction('join');
      if (urlRoom && urlRoom.length === 6) {
        setRoomCode(urlRoom.toUpperCase());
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

  const handleCreateRoom = () => {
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
    router.push(`/chat/${code}?host=true&user=${encodeURIComponent(username.trim())}`);
  };

  const handleJoinRoom = () => {
    if (!username.trim()) { setError('Please enter your name'); return; }
    if (!roomCode.trim() || roomCode.trim().length < 6) { setError('Please enter a 6-character room code'); return; }
    setError('');
    setIsStarting(true);
    const code = roomCode.trim().toUpperCase();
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

  return (
    <div className="app-container">
      <div className="bg-mesh">
        <div className="mesh-orb" />
      </div>

      {/* Top Navbar */}
      <nav className="top-navbar">
        <div className="nav-brand">
          <div className="logo-icon">
            <AetheraLogo size={20} />
          </div>
          <span>Aethera</span>
        </div>
        <div className="nav-links">
          <a href="https://github.com/ItSheikhSalman/aethera-chat" target="_blank" rel="noreferrer">
            GitHub
          </a>
        </div>
      </nav>

      {/* Main Hero Section */}
      <main className="home-page">
        <div className="hero-container">
          
          {/* Hero Content (Left) */}
          <div className="hero-content">
            <div className="hero-badge">
              <LockIcon size={14} />
              <span>Military-Grade Security</span>
            </div>
            <h1>The Most Secure Way to Chat.</h1>
            <p>
              Experience ultra-fast, serverless communication. 
              Aethera uses Military-Grade End-to-End Encryption to ensure your conversations 
              stay strictly between you and your peers. No servers, no logs, total privacy.
            </p>
          </div>

          {/* Action Card (Right) */}
          <div className="hero-card-wrapper">
            <div className="home-card">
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
                  <VideoIcon size={16} /> Create
                </button>
                <button
                  className={`action-tab ${action === 'join' ? 'active' : ''}`}
                  onClick={() => { setAction('join'); setError(''); }}
                >
                  <UsersIcon size={16} /> Join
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
                      <button className="code-action-btn" onClick={copyCode} title="Copy code">
                        <CopyIcon size={16} />
                      </button>
                      <button className="code-action-btn" onClick={regenerateCode} title="New code">
                        <RefreshIcon size={16} />
                      </button>
                    </div>
                  </div>

                  <div className="input-group" style={{ marginBottom: '20px' }}>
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
                  <div className="input-group" style={{ marginBottom: '24px' }}>
                    <label htmlFor="room-code-input">Room Code</label>
                    <input
                      id="room-code-input"
                      type="text"
                      className="input-field"
                      placeholder="Enter 6-digit code"
                      value={roomCode}
                      onChange={handleRoomCodeChange}
                      onKeyDown={handleKeyDown}
                      maxLength={6}
                      autoFocus={!roomCode}
                      style={{ textAlign: 'center', fontSize: '24px', letterSpacing: '8px', fontWeight: 800, fontFamily: 'var(--font-mono)' }}
                      autoComplete="off"
                    />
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

                  <button
                    className="btn btn-primary btn-lg"
                    style={{ width: '100%' }}
                    onClick={handleJoinRoom}
                    disabled={isStarting || roomCode.length < 6}
                  >
                    {isStarting ? (
                      <><div className="spinner spinner-sm" /> Connecting...</>
                    ) : (
                      <><UsersIcon size={18} /> Join Secure Room</>
                    )}
                  </button>
                </>
              )}

              {error && (
                <p style={{ color: 'var(--danger)', fontSize: '13px', marginTop: '16px', textAlign: 'center', fontWeight: 600 }}>
                  {error}
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Feature Grid */}
        <div className="features-grid">
          <div className="feature-card">
            <div className="feature-icon-wrapper">
              <LockIcon size={24} />
            </div>
            <h3>End-to-End Encrypted</h3>
            <p>Every message is secured so only you and your peers can read it. Not even we can see your data or decryption keys.</p>
          </div>
          <div className="feature-card">
            <div className="feature-icon-wrapper">
              <UsersIcon size={24} />
            </div>
            <h3>Peer-to-Peer Network</h3>
            <p>No central servers store your data. Your connection is directly established with your peers via advanced WebRTC mesh topology.</p>
          </div>
          <div className="feature-card">
            <div className="feature-icon-wrapper">
              <VideoIcon size={24} />
            </div>
            <h3>Instant & HD Quality</h3>
            <p>Experience zero-latency messaging, HD animated stickers, and lightning-fast file transfers with no size limits.</p>
          </div>
        </div>

        {/* Footer */}
        <footer className="home-footer">
          <div>&copy; {new Date().getFullYear()} Aethera Chat. All rights reserved.</div>
          <div className="footer-badges">
            <div className="badge"><LockIcon size={12} /> End-to-End Encrypted</div>
            <div className="badge"><UsersIcon size={12} /> Serverless</div>
          </div>
        </footer>
      </main>
    </div>
  );
}
