'use client';

import { useParams } from 'next/navigation';
import { useEffect, useState, Suspense } from 'react';
import { useRouter } from 'next/navigation';
import ChatRoom from '@/components/ChatRoom';

export default function ChatRoomPage() {
  return (
    <Suspense fallback={
      <div className="chat-hub" style={{ justifyContent: 'center', alignItems: 'center', flexDirection: 'row', gap: '12px' }}>
        <div className="spinner" />
        <p style={{ margin: 0, color: 'var(--text-secondary)' }}>Loading secure room...</p>
      </div>
    }>
      <ChatRoomContent />
    </Suspense>
  );
}

function ChatRoomContent() {
  const params = useParams();
  const router = useRouter();
  const roomId = params?.roomId;

  const [username, setUsername] = useState('');
  const [isHost, setIsHost] = useState(false);
  const [roomPassword, setRoomPassword] = useState('');
  const [inviteSecret, setInviteSecret] = useState('');
  const [inviteToken, setInviteToken] = useState('');
  const [secretResolved, setSecretResolved] = useState(false);
  const [failedClosed, setFailedClosed] = useState(false);
  const [hostAuthorityPrivKeyJwk, setHostAuthorityPrivKeyJwk] = useState(null);
  const [hostAuthorityPubHex, setHostAuthorityPubHex] = useState(null);
  const [guestNameInput, setGuestNameInput] = useState('');
  const [connectionMode, setConnectionMode] = useState('direct');

  useEffect(() => {
    if (!roomId) {
      router.push('/');
      return;
    }

    if (typeof window !== 'undefined') {
      const storedRole = sessionStorage.getItem(`muvlk:room:${roomId}:role`);
      const storedUsername = sessionStorage.getItem(`muvlk:room:${roomId}:username`);
      const storedAuth = sessionStorage.getItem(`muvlk:room:${roomId}:auth`);

      if (!storedAuth) {
        // FAIL CLOSED: No room auth secret found for this session
        setFailedClosed(true);
        setSecretResolved(true);
        return;
      }

      // Extract host authority public key from invite secret if present
      // Format: <secret>_<hostPubKeyHex>  where <secret> is either a CSPRNG
      // invite capability (no-password room) or a `PW:<base64>` marker (password
      // room). The host authority pubkey, when present, is 130 hex chars.
      let authSecret = storedAuth;
      const parts = storedAuth.split('_');
      const lastPart = parts[parts.length - 1];
      if (lastPart && lastPart.length === 130 && /^[0-9a-f]+$/i.test(lastPart)) {
        setHostAuthorityPubHex(lastPart);
        // Remove the pubkey from the auth secret for room auth derivation
        authSecret = parts.slice(0, -1).join('_');
      }

      // Split the surviving capability into its two admission models. Password
      // rooms carry `PW:<base64>` → derive rendezvous from the password so an
      // invite-link holder and a code+password joiner converge. Everything else
      // is a CSPRNG invite capability.
      let resolvedInviteSecret = '';
      let resolvedPassword = '';
      if (authSecret.startsWith('PW:')) {
        try {
          resolvedPassword = decodeURIComponent(atob(authSecret.slice(3)));
        } catch (e) {
          resolvedPassword = '';
        }
      } else {
        resolvedInviteSecret = authSecret;
      }

      // Load host private authority key if we are the host
      if (storedRole === 'host') {
        const privKeyStr = sessionStorage.getItem(`muvlk:room:${roomId}:hostPriv`);
        if (privKeyStr) {
          try {
            setHostAuthorityPrivKeyJwk(JSON.parse(privKeyStr));
          } catch (e) {
            console.warn('Failed to parse host authority private key');
          }
        }
      }

      setIsHost(storedRole === 'host');
      setUsername(storedUsername || '');
      setRoomPassword(resolvedPassword);
      setInviteSecret(resolvedInviteSecret);
      setInviteToken(authSecret);
      setConnectionMode(sessionStorage.getItem(`muvlk:room:${roomId}:connectionMode`) || 'direct');
      setSecretResolved(true);
    }
  }, [roomId, router]);

  if (failedClosed) {
    return (
      <div className="chat-hub" style={{ justifyContent: 'center', alignItems: 'center', height: '100dvh', display: 'flex', flexDirection: 'column' }}>
        <div style={{ color: 'var(--accent-red)', marginBottom: '16px' }}>
          <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect>
            <path d="M7 11V7a5 5 0 0 1 10 0v4"></path>
          </svg>
        </div>
        <h2 style={{ color: 'var(--text-primary)', marginBottom: '8px' }}>Secure Invite Required</h2>
        <p style={{ color: 'var(--text-secondary)', textAlign: 'center', maxWidth: '400px' }}>
          You cannot join this room directly via the room code alone. Please ask the host for a Secure Invite link to obtain the cryptographic capability.
        </p>
        <button className="btn btn-primary" style={{ marginTop: 24 }} onClick={() => router.push('/')}>
          Return to Home
        </button>
      </div>
    );
  }

  if (!roomId || !secretResolved) {
    return (
      <div className="chat-hub" style={{ justifyContent: 'center', alignItems: 'center', height: '100dvh', display: 'flex', flexDirection: 'row', gap: '12px' }}>
        <div className="spinner" />
        <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
          Loading secure room...
        </p>
      </div>
    );
  }

  if (!username) {
    const handleGuestSubmit = (e) => {
      e?.preventDefault();
      const clean = guestNameInput.trim();
      if (!clean) return;
      sessionStorage.setItem(`muvlk:room:${roomId}:username`, clean);
      setUsername(clean);
    };

    return (
      <div className="chat-hub" style={{ justifyContent: 'center', alignItems: 'center', height: '100dvh', display: 'flex' }}>
        <div className="modal-content" style={{ maxWidth: '420px', width: '90%', padding: '32px' }}>
          <div style={{ textAlign: 'center', marginBottom: '24px' }}>
            <div style={{ display: 'inline-flex', padding: '12px', background: 'rgba(16, 185, 129, 0.12)', borderRadius: '12px', color: 'var(--primary)', marginBottom: '16px' }}>
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>
                <circle cx="12" cy="7" r="4"></circle>
              </svg>
            </div>
            <h2 style={{ fontSize: '20px', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '8px' }}>
              Join Secure Room
            </h2>
            <p style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
              Enter your display name to request admission to room <span style={{ color: 'var(--primary)', fontWeight: 600 }}>{roomId}</span>.
            </p>
          </div>

          <form onSubmit={handleGuestSubmit}>
            <div className="input-group" style={{ marginBottom: '20px' }}>
              <label htmlFor="guest-name-input">Your Display Name</label>
              <input
                id="guest-name-input"
                type="text"
                className="input-field"
                placeholder="Enter your display name"
                value={guestNameInput}
                onChange={(e) => setGuestNameInput(e.target.value)}
                autoFocus
                maxLength={24}
                required
              />
            </div>

            <button
              type="submit"
              className="btn btn-primary btn-lg"
              style={{ width: '100%' }}
              disabled={!guestNameInput.trim()}
            >
              Request Admission
            </button>
          </form>
        </div>
      </div>
    );
  }

  // Map the URL/session state strings to the ConnectionMode enum expected by PeerManager
  const mappedConnectionMode = connectionMode === 'relay' ? 'RELAY_ONLY' : 
                               connectionMode === 'lan' ? 'LAN_ONLY' : 'DIRECT';

  // Join approval defaults ON for secure rooms (§15). Possession of a valid
  // invite proves the room capability; it does NOT imply human admission.
  // This must be passed explicitly — PeerManager defaults requiresApproval to
  // false, so omitting it silently auto-admits every guest.
  return <ChatRoom roomId={roomId} username={username} isHost={isHost} options={{ password: roomPassword, inviteSecret, inviteToken, requiresApproval: true, hostAuthorityPrivKeyJwk, hostAuthorityPubHex, connectionMode: mappedConnectionMode }} />;
}

