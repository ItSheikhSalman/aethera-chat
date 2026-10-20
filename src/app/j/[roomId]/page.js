'use client';

import { useEffect } from 'react';
import { useParams } from 'next/navigation';

export default function BootstrapInvitePage() {
  const params = useParams();
  const roomId = params?.roomId;

  useEffect(() => {
    if (!roomId) return;

    if (typeof window !== 'undefined') {
      const hash = window.location.hash;
      let secret = '';
      if (hash && hash.startsWith('#')) {
        secret = hash.slice(1);
      }

      if (secret) {
        // Enforce Invite join TTL (§10)
        if (secret.includes('_exp')) {
          const parts = secret.split('_exp');
          const expiresAt = parseInt(parts[1], 10);
          if (!isNaN(expiresAt) && Date.now() > expiresAt) {
            alert('This invite link has expired. Please ask the host for a new one.');
            window.location.replace('/');
            return;
          }
          secret = parts[0];
        }

        try {
          // 1. Store secret capability
          sessionStorage.setItem(`muvlk:room:${roomId}:auth`, secret);

          // 2. Mark user as guest (role)
          sessionStorage.setItem(`muvlk:room:${roomId}:role`, 'guest');

          // 2b. Connection mode. Invite links carry only the secret in the
          // fragment (/j/<room>#<secret>), so a link-joining guest has no mode
          // picker; default to 'direct' (fastest, most compatible). Written
          // explicitly so the chat page never reads a stale key. Guests who want
          // RELAY_ONLY/LAN_ONLY can join via the main form, which has the picker.
          sessionStorage.setItem(`muvlk:room:${roomId}:connectionMode`, 'direct');

          // 3. (Username will be prompted in the chat room component)

          // 4. Clean redirect to remove secret from history
          window.location.replace(`/chat/${roomId}`);
        } catch (e) {
          console.error("Failed to bootstrap room:", e);
          window.location.replace(`/chat/${roomId}`);
        }
      } else {
        // No secret fragment, fail closed -> go to chat room which will reject them
        window.location.replace(`/chat/${roomId}`);
      }
    }
  }, [roomId]);

  return (
    <div className="chat-hub" style={{ justifyContent: 'center', alignItems: 'center', height: '100dvh', display: 'flex', flexDirection: 'column', backgroundColor: 'var(--bg-base)' }}>
      <div className="spinner" />
      <p style={{ marginTop: '16px', color: 'var(--text-secondary)' }}>Accepting secure invite...</p>
    </div>
  );
}
