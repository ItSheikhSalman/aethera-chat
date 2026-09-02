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

  const preflightPeerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (preflightPeerRef.current) {
        preflightPeerRef.current.destroy();
      }
    };
  }, []);

  const getPreflightPeer = async () => {
    if (preflightPeerRef.current && !preflightPeerRef.current.destroyed && preflightPeerRef.current.open) {
      return preflightPeerRef.current;
    }
    const { default: Peer } = await import('peerjs');
    return new Promise((resolve) => {
      const peer = new Peer();
      preflightPeerRef.current = peer;
      peer.on('open', () => resolve(peer));
      peer.on('error', (err) => {
        console.error('[Preflight Peer] error:', err);
        resolve(peer);
      });
    });
  };

  const [action, setAction] = useState('create');
  const [roomCode, setRoomCode] = useState('');
  const [username, setUsername] = useState('');
  const [generatedCode, setGeneratedCode] = useState(() => generateRoomCode());
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);
  const [isStarting, setIsStarting] = useState(false);

  // Prefetch route so navigation is instant
  useEffect(() => {
    if (generatedCode) {
      router.prefetch(`/chat/${generatedCode}`);
    }
  }, [generatedCode, router]);

  const roomCheckCache = { code: null, result: null };

  useEffect(() => {
    const urlAction = searchParams.get('action');
    const urlRoom = searchParams.get('room');
    const savedName = typeof localStorage !== 'undefined' ? localStorage.getItem('sv_username') : '';
    if (savedName && !username) setUsername(savedName);

    if (urlAction === 'join') {
      setAction('join');
      if (urlRoom && urlRoom.length === 6) {
        const code = urlRoom.toUpperCase();
        setRoomCode(code);
        setChecking(true);
        checkRoomActive(code).then(res => {
          setChecking(false);
          roomCheckCache.code = code;
          roomCheckCache.result = res;
          if (!res.active) {
            if (res.kicked) setError('You have been removed from this room.');
            else setError('Room not found. Make sure the Host is online.');
          }
        });
      }
    } else {
      setAction('create');
      if (!generatedCode) {
        setGeneratedCode(generateRoomCode());
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  const checkRoomActive = async (targetRoomCode) => {
    return new Promise(async (resolve) => {
      try {
        const peer = await getPreflightPeer();
        if (!peer || peer.destroyed) {
          resolve({ active: false });
          return;
        }
        let resolved = false;
        const timeout = setTimeout(() => {
          if (!resolved) { resolved = true; resolve({ active: false }); }
        }, 1800);
        const doResolve = (result) => {
          if (!resolved) { resolved = true; clearTimeout(timeout); resolve(result); }
        };
        const conn = peer.connect(`sv_${targetRoomCode}_host`, {
          reliable: true,
          serialization: 'binary',
        });
        conn.on('data', (data) => {
          if (data.type === 'auth-challenge') {
            doResolve({ active: true });
            conn.close();
          } else if (data.type === 'auth-rejected') {
            if (data.reason === 'kicked') doResolve({ active: false, kicked: true });
            else doResolve({ active: true });
            conn.close();
          } else {
            doResolve({ active: true });
            conn.close();
          }
        });
        conn.on('error', () => doResolve({ active: false }));
      } catch (e) {
        console.error('Failed to run pre-flight check:', e);
        resolve({ active: false });
      }
    });
  };

  const handleRoomCodeChange = async (e) => {
    const val = e.target.value.toUpperCase().slice(0, 6);
    setRoomCode(val);
    setError('');
    roomCheckCache.code = null;
    roomCheckCache.result = null;

    if (val.length === 6) {
      setChecking(true);
      const res = await checkRoomActive(val);
      setChecking(false);
      roomCheckCache.code = val;
      roomCheckCache.result = res;
      if (!res.active) {
        if (res.kicked) setError('You have been removed from this room.');
        else setError('Room not active. Make sure the Host is online.');
      }
    }
  };

  const handleCreateRoom = () => {
    if (!username.trim()) { setError('Please enter your name'); return; }
    setError('');
    setIsStarting(true);
    const code = generatedCode || generateRoomCode();
    localStorage.setItem('sv_username', username.trim());
    router.push(`/chat/${code}?host=true&user=${encodeURIComponent(username.trim())}`);
  };

  const handleJoinRoom = async () => {
    if (!username.trim()) { setError('Please enter your name'); return; }
    if (!roomCode.trim()) { setError('Please enter the room code'); return; }
    const code = roomCode.trim().toUpperCase();
    let res = (roomCheckCache.code === code && roomCheckCache.result) ? roomCheckCache.result : null;
    if (!res) {
      setChecking(true);
      setError('');
      res = await checkRoomActive(code);
      setChecking(false);
    }
    if (res.active) {
      localStorage.setItem('sv_username', username.trim());
      router.push(`/chat/${code}?host=false&user=${encodeURIComponent(username.trim())}`);
    } else if (res.kicked) {
      setError('You have been removed from this room.');
    } else {
      setError('Room not active. Make sure the Host is online.');
    }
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

      <div className="home-card">
        {/* Logo */}
        <div className="home-logo">
          <div className="logo-icon">
            <AetheraLogo size={20} />
          </div>
          <span className="logo-text">Aethera</span>
        </div>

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
              {checking && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '4px', color: 'var(--text-secondary)', fontSize: '12px' }}>
                  <div className="spinner spinner-sm" /> Checking room...
                </div>
              )}
            </div>

            <button
              className="btn btn-primary btn-lg"
              style={{ width: '100%' }}
              onClick={handleJoinRoom}
              id="join-btn"
              disabled={checking || roomCode.length < 6}
            >
              {checking ? (
                <><div className="spinner" /> Verifying...</>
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
