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
  CloseIcon,
  RefreshIcon
} from '@/components/Icons';

export default function ChatHubPage() {
  return (
    <Suspense fallback={
      <div className="chat-hub">
        <div className="bg-gradient" />
        <div className="spinner" />
      </div>
    }>
      <ChatHubContent />
    </Suspense>
  );
}

function ChatHubContent() {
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


  const [action, setAction] = useState('create'); // 'create' | 'join'
  const [roomCode, setRoomCode] = useState('');
  const [username, setUsername] = useState('');
  const [generatedCode, setGeneratedCode] = useState('');
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);

  // Private room & lobby configurations
  const [isPrivate, setIsPrivate] = useState(false);
  const [roomPassword, setRoomPassword] = useState('');
  const [requiresApproval, setRequiresApproval] = useState(false);
  const [joinPassword, setJoinPassword] = useState('');
  const [joinPrivate, setJoinPrivate] = useState(false);

  // Cache preflight result to avoid double network round-trip on join
  const roomCheckCache = { code: null, result: null };

  useEffect(() => {
    const urlAction = searchParams.get('action');
    const urlRoom = searchParams.get('room');

    // Restore saved username
    const savedName = typeof localStorage !== 'undefined' ? localStorage.getItem('sv_username') : '';
    if (savedName && !username) setUsername(savedName);

    if (urlAction === 'join') {
      setAction('join');
      if (urlRoom && urlRoom.length === 6) {
        // Auto-fill room code from invite link — user only needs to enter name
        const code = urlRoom.toUpperCase();
        setRoomCode(code);
        // Auto-trigger preflight check for the code
        setChecking(true);
        checkRoomActive(code).then(res => {
          setChecking(false);
          roomCheckCache.code = code;
          roomCheckCache.result = res;
          if (res.active) {
            if (res.isLocked) setError('Room is locked. The host has blocked new entries.');
            else if (res.isPrivate) setJoinPrivate(true);
          } else if (res.kicked) {
            setError('You have been removed from this room.');
          } else {
            setError('Room not found. Make sure the Host is online.');
          }
        });
      }
    } else {
      setAction('create');
      setGeneratedCode(urlRoom || generateRoomCode());
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);


  const handleCreateRoom = () => {
    if (!username.trim()) {
      setError('Please enter your name');
      return;
    }
    if (isPrivate && !roomPassword.trim()) {
      setError('Please enter a room password');
      return;
    }
    localStorage.setItem('sv_username', username.trim());
    
    let url = `/chat/${generatedCode}?host=true&user=${encodeURIComponent(username.trim())}`;
    if (isPrivate) {
      url += `&private=true&password=${encodeURIComponent(roomPassword.trim())}`;
    }
    if (requiresApproval) {
      url += `&approval=true`;
    }
    router.push(url);
  };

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
          if (!resolved) {
            resolved = true;
            resolve({ active: false });
          }
        }, 1800);

        const doResolve = (result) => {
          if (!resolved) {
            resolved = true;
            clearTimeout(timeout);
            resolve(result);
          }
        };

        const conn = peer.connect(`sv_${targetRoomCode}_host`, {
          reliable: true,
          serialization: 'binary',
        });

        conn.on('open', () => {
          // connection opened, wait for host to challenge
        });

        conn.on('data', (data) => {
          if (data.type === 'auth-challenge') {
            doResolve({ active: true, isPrivate: data.isPrivate || false, salt: data.salt });
            conn.close();
          } else if (data.type === 'auth-rejected') {
            if (data.reason === 'room-locked') {
              doResolve({ active: true, isLocked: true, isPrivate: false });
            } else if (data.reason === 'kicked') {
              doResolve({ active: false, kicked: true });
            } else {
              doResolve({ active: true, isPrivate: false });
            }
            conn.close();
          } else {
            doResolve({ active: true, isPrivate: false });
            conn.close();
          }
        });

        conn.on('error', () => {
          doResolve({ active: false });
        });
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
    setJoinPrivate(false);
    // Clear cache when code changes
    roomCheckCache.code = null;
    roomCheckCache.result = null;

    if (val.length === 6) {
      setChecking(true);
      const res = await checkRoomActive(val);
      setChecking(false);

      // Cache the result for use in handleJoinRoom
      roomCheckCache.code = val;
      roomCheckCache.result = res;

      if (res.active) {
        if (res.isLocked) {
          setError('Room is locked. The host has blocked new entries.');
        } else if (res.isPrivate) {
          setJoinPrivate(true);
        }
      } else if (res.kicked) {
        setError('You have been removed from this room.');
      } else {
        setError('Room not active. Make sure the Host is online.');
      }
    }
  };

  const handleJoinRoom = async () => {
    if (!username.trim()) {
      setError('Please enter your name');
      return;
    }
    if (!roomCode.trim()) {
      setError('Please enter the room code');
      return;
    }

    const code = roomCode.trim().toUpperCase();

    // Use cached preflight result if available (avoids double 4-second delay)
    let res = (roomCheckCache.code === code && roomCheckCache.result)
      ? roomCheckCache.result
      : null;

    if (!res) {
      setChecking(true);
      setError('');
      res = await checkRoomActive(code);
      setChecking(false);
    }

    if (res.active) {
      if (res.isLocked) {
        setError('Room is locked. The host has blocked new entries.');
        return;
      }
      if (res.isPrivate) {
        setJoinPrivate(true);
        if (!joinPassword.trim()) {
          setError('This room is private. Please enter the password.');
          return;
        }
        localStorage.setItem('sv_username', username.trim());
        router.push(`/chat/${code}?host=false&user=${encodeURIComponent(username.trim())}&private=true&password=${encodeURIComponent(joinPassword.trim())}`);
      } else {
        localStorage.setItem('sv_username', username.trim());
        router.push(`/chat/${code}?host=false&user=${encodeURIComponent(username.trim())}`);
      }
    } else if (res.kicked) {
      setError('You have been removed from this room.');
    } else {
      setError('Room not active. Make sure the Host has started the room and is online.');
    }
  };

  const regenerateCode = () => {
    setGeneratedCode(generateRoomCode());
  };

  const copyCode = () => {
    navigator.clipboard.writeText(generatedCode);
  };

  return (
    <div className="chat-hub">
      <div className="bg-gradient" />

      <div className="chat-hub-container">
        {/* Left illustrative column */}
        <div className="chat-hub-info-panel">
          <div>
            <div className="info-panel-header">
              <AetheraLogo size={20} />
              <span className="logo-text" style={{ fontSize: '15px', fontWeight: 600 }}>Aethera</span>
            </div>
            
            <h2 className="info-panel-title">
              Private P2P Connections,
              <br />
              Zero Server Logging.
            </h2>
            <p className="info-panel-desc">
              Direct connection between you and your peer. We exchange signaling handshakes but never inspect or store your conversations.
            </p>

            <div className="encryption-features-list">
              <div className="encryption-feature-item">
                <div className="icon">
                  <LockIcon size={16} />
                </div>
                <div>
                  <div className="title">AES-256-GCM Encryption</div>
                  <div className="desc">Every packet is encrypted locally using custom keys. Your messages stay encrypted inside the pipeline.</div>
                </div>
              </div>

              <div className="encryption-feature-item">
                <div className="icon">
                  <VideoIcon size={16} />
                </div>
                <div>
                  <div className="title">WebRTC Call Engines</div>
                  <div className="desc">Fully integrated audio & video call streaming directly from your browser. Perfect latency-free synchronization.</div>
                </div>
              </div>

              <div className="encryption-feature-item">
                <div className="icon">
                  <UsersIcon size={16} />
                </div>
                <div>
                  <div className="title">Zero Database Registry</div>
                  <div className="desc">No registration, no accounts, no password stores. Simply launch a room code and chat freely.</div>
                </div>
              </div>
            </div>
          </div>

          <div className="info-panel-footer">
            AETHERA PROTOCOL // SECURE NODE v1.0
          </div>
        </div>

        {/* Right setup column */}
        <div className="chat-hub-form-panel">
          <h1>{action === 'create' ? 'Create a Room' : 'Join a Room'}</h1>
          <p className="subtitle">
            {action === 'create'
              ? 'Start an encrypted conversation and share the code'
              : 'Enter the room code to join an encrypted chat'}
          </p>

          {/* Username Input */}
          <div className="username-setup" style={{ marginBottom: '20px' }}>
            <div className="input-group">
              <label htmlFor="username-input">Your Name</label>
              <input
                id="username-input"
                type="text"
                className="input-field"
                placeholder="Enter your display name..."
                value={username}
                onChange={(e) => { setUsername(e.target.value); setError(''); }}
                maxLength={20}
              />
            </div>
          </div>

          {/* Action Tabs */}
          <div style={{ display: 'flex', gap: '8px', marginBottom: '20px' }}>
            <button
              className={`btn btn-sm ${action === 'create' ? 'btn-primary' : 'btn-secondary'}`}
              style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}
              onClick={() => {
                setAction('create');
                if (!generatedCode) setGeneratedCode(generateRoomCode());
                setError('');
              }}
            >
              <VideoIcon size={16} /> Create
            </button>
            <button
              className={`btn btn-sm ${action === 'join' ? 'btn-primary' : 'btn-secondary'}`}
              style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}
              onClick={() => { setAction('join'); setError(''); }}
            >
              <UsersIcon size={16} /> Join
            </button>
          </div>

          {action === 'create' ? (
            <>
              <p style={{ fontSize: '13px', color: 'var(--text-secondary)', marginBottom: '8px' }}>
                Share this code with the person you want to chat with:
              </p>

              <div className="room-code-display" style={{ justifyContent: 'center', gap: '16px' }}>
                <span className="code">{generatedCode}</span>
                <div style={{ display: 'flex', gap: '10px', borderLeft: '1px solid var(--border-medium)', paddingLeft: '14px', alignItems: 'center' }}>
                  <button className="copy-btn" onClick={copyCode} title="Copy code" style={{ opacity: 0.8, cursor: 'pointer', display: 'flex', alignItems: 'center' }}>
                    <CopyIcon size={15} />
                  </button>
                  <button className="copy-btn" onClick={regenerateCode} title="New code" style={{ opacity: 0.8, cursor: 'pointer', display: 'flex', alignItems: 'center' }}>
                    <RefreshIcon size={15} />
                  </button>
                </div>
              </div>

              {/* Private Settings Toggle */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', margin: '16px 0', borderTop: '1px solid var(--border-medium)', paddingTop: '16px' }}>
                <div className={`option-card ${isPrivate ? 'active' : ''}`} onClick={() => { setIsPrivate(!isPrivate); setError(''); }}>
                  <div className="option-card-header">
                    <span className="option-card-title">Private Room Mode</span>
                    <span className="option-switch-pill">{isPrivate ? 'ON' : 'OFF'}</span>
                  </div>
                  <p className="option-card-desc">Require guests to authenticate via secure ZK-CRP password verification</p>
                </div>

                {isPrivate && (
                  <div className="input-group" style={{ marginTop: '4px', animation: 'slideInDown 0.2s ease-out' }}>
                    <label htmlFor="room-password-input">Room Password</label>
                    <input
                      id="room-password-input"
                      type="password"
                      className="input-field"
                      placeholder="Enter room password..."
                      value={roomPassword}
                      onChange={(e) => { setRoomPassword(e.target.value); setError(''); }}
                    />
                  </div>
                )}

                <div className={`option-card ${requiresApproval ? 'active' : ''}`} onClick={() => { setRequiresApproval(!requiresApproval); setError(''); }}>
                  <div className="option-card-header">
                    <span className="option-card-title">Require Host Approval</span>
                    <span className="option-switch-pill">{requiresApproval ? 'ON' : 'OFF'}</span>
                  </div>
                  <p className="option-card-desc">Place guests in a lobby waiting room until you manually approve entry</p>
                </div>
              </div>

              <button
                className="btn btn-primary"
                style={{ width: '100%', marginTop: '12px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}
                onClick={handleCreateRoom}
                id="start-room-btn"
              >
                <VideoIcon size={18} /> Start Room
              </button>
            </>
          ) : (
            <>
              {/* Room Code — editable or auto-filled from invite link */}
              {roomCode.length === 6 && roomCheckCache.code === roomCode ? (
                <div style={{ marginBottom: '16px' }}>
                  <label style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: '8px', display: 'block' }}>
                    Room Code
                  </label>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', background: 'var(--bg-glass)', border: '1px solid var(--border-accent)', borderRadius: 'var(--radius-sm)', padding: '10px 16px' }}>
                    <div style={{ flex: 1, display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <span style={{ fontSize: '22px', fontWeight: 800, letterSpacing: '4px', color: 'var(--primary-light)', fontFamily: 'monospace' }}>{roomCode}</span>
                      {checking && <div className="spinner spinner-sm" />}
                      {!checking && !error && roomCheckCache.result?.active && <span style={{ fontSize: '11px', color: '#22c55e', fontWeight: 600 }}>● Online</span>}
                    </div>
                    <button
                      onClick={() => { setRoomCode(''); roomCheckCache.code = null; roomCheckCache.result = null; setError(''); setJoinPrivate(false); }}
                      style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: '4px', display: 'flex', alignItems: 'center' }}
                      title="Change room code"
                    >
                      <CloseIcon size={14} />
                    </button>
                  </div>
                </div>
              ) : (
                <div className="input-group">
                  <label htmlFor="room-code-input">Room Code</label>
                  <input
                    id="room-code-input"
                    type="text"
                    className="input-field"
                    placeholder="Enter 6-character room code..."
                    value={roomCode}
                    onChange={handleRoomCodeChange}
                    maxLength={6}
                    autoFocus={!roomCode}
                    style={{ textAlign: 'center', fontSize: '24px', letterSpacing: '4px', fontWeight: 800 }}
                  />
                  {checking && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '8px', color: 'var(--text-secondary)', fontSize: '12px' }}>
                      <div className="spinner spinner-sm" /> Checking room...
                    </div>
                  )}
                </div>
              )}

              {joinPrivate && (
                <div className="input-group" style={{ marginTop: '12px', animation: 'slideInDown 0.2s ease-out' }}>
                  <label htmlFor="join-password-input">Room Password</label>
                  <input
                    id="join-password-input"
                    type="password"
                    className="input-field"
                    placeholder="Enter password to join..."
                    value={joinPassword}
                    onChange={(e) => { setJoinPassword(e.target.value); setError(''); }}
                  />
                </div>
              )}

              <button
                className="btn btn-accent"
                style={{ width: '100%', marginTop: '16px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}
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
            <p style={{ color: 'var(--danger)', fontSize: '13px', marginTop: '8px', textAlign: 'center' }}>
              {error}
            </p>
          )}

          <div className="divider">or</div>

          <button
            className="btn btn-secondary btn-sm"
            style={{ width: '100%' }}
            onClick={() => router.push('/')}
          >
            Back to Home
          </button>
        </div>
      </div>
    </div>
  );
}
