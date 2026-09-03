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
    router.push(`/chat/${code}?host=true&user=${encodeURIComponent(username.trim())}`);
  };

  const handleJoinRoom = () => {
    if (!username.trim()) { setError('Please enter your name'); return; }
    if (!roomCode.trim() || roomCode.trim().length < 6) { setError('Please enter a 6-character room code'); return; }
    setError('');
    setIsStarting(true);
    const code = roomCode.trim().toUpperCase();
    localStorage.setItem('sv_username', username.trim());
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
    <div className="home-page">
      <div className="bg-gradient" />
      <div className="orb-container">
        <div className="orb orb-1" />
        <div className="orb orb-2" />
        <div className="orb orb-3" />
      </div>

      <div className="home-card">
        {/* Logo */}
        <div className="home-logo">
          <div className="logo-icon">
            <AetheraLogo size={24} />
          </div>
          <span className="logo-text">Aethera</span>
        </div>
        <p className="home-tagline">Private · Encrypted · Instant</p>

        {/* Name Input */}
        <div className="input-group">
          <label htmlFor="name-input">Your Name</label>
          <input
            id="name-input"
            type="text"
            className="input-field"
            placeholder="Enter your display name..."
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
            <VideoIcon size={15} /> Create
          </button>
          <button
            className={`action-tab ${action === 'join' ? 'active' : ''}`}
            onClick={() => { setAction('join'); setError(''); }}
          >
            <UsersIcon size={15} /> Join
          </button>
        </div>

        {action === 'create' ? (
          <>
            <p style={{ fontSize: '12px', color: 'var(--text-secondary)', marginBottom: '10px' }}>
              Share this code with who you want to chat with:
            </p>

            <div className="room-code-box">
              <span className="code">{generatedCode}</span>
              <div className="code-actions">
                <button className="code-action-btn" onClick={copyCode} title="Copy code">
                  <CopyIcon size={14} />
                </button>
                <button className="code-action-btn" onClick={regenerateCode} title="New code">
                  <RefreshIcon size={14} />
                </button>
              </div>
            </div>

            <button
              className="btn btn-primary btn-lg"
              style={{ width: '100%' }}
              onClick={handleCreateRoom}
              disabled={isStarting}
              id="start-room-btn"
            >
              {isStarting ? (
                <><div className="spinner spinner-sm" /> Starting Room...</>
              ) : (
                <><VideoIcon size={18} /> Start Room</>
              )}
            </button>
          </>
        ) : (
          <>
            <div className="input-group" style={{ marginBottom: '16px' }}>
              <label htmlFor="room-code-input">Room Code</label>
              <input
                id="room-code-input"
                type="text"
                className="input-field"
                placeholder="Enter 6-character code..."
                value={roomCode}
                onChange={handleRoomCodeChange}
                onKeyDown={handleKeyDown}
                maxLength={6}
                autoFocus={!roomCode}
                style={{ textAlign: 'center', fontSize: '22px', letterSpacing: '6px', fontWeight: 800, fontFamily: 'var(--font-mono)' }}
                autoComplete="off"
              />
            </div>

            <button
              className="btn btn-primary btn-lg"
              style={{ width: '100%' }}
              onClick={handleJoinRoom}
              id="join-btn"
              disabled={isStarting || roomCode.length < 6}
            >
              {isStarting ? (
                <><div className="spinner spinner-sm" /> Joining Room...</>
              ) : (
                <><UsersIcon size={18} /> Join Room</>
              )}
            </button>
          </>
        )}

        {error && (
          <p style={{ color: 'var(--danger)', fontSize: '12px', marginTop: '10px', textAlign: 'center', fontWeight: 500 }}>
            {error}
          </p>
        )}

        <div className="home-encryption-badge">
          <LockIcon size={12} />
          End-to-End Encrypted · P2P
        </div>
      </div>
    </div>
  );
}
