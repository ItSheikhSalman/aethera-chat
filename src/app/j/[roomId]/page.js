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
        try {
          // 1. Store secret capability
          sessionStorage.setItem(`muvlk:room:${roomId}:auth`, secret);

          // 2. Mark user as guest (role)
          sessionStorage.setItem(`muvlk:room:${roomId}:role`, 'guest');

          // 3. Username fallback
          const existingUsername = localStorage.getItem('sv_username');
          if (existingUsername) {
            sessionStorage.setItem(`muvlk:room:${roomId}:username`, existingUsername);
          } else {
            // Generate temporary guest name
            const arr = new Uint32Array(1);
            crypto.getRandomValues(arr);
            const guestId = arr[0] % 900 + 100;
            sessionStorage.setItem(`muvlk:room:${roomId}:username`, `Guest_${guestId}`);
          }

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
    <div className="chat-hub" style={{ justifyContent: 'center', alignItems: 'center', height: '100vh', display: 'flex', flexDirection: 'column', backgroundColor: 'var(--bg-base)' }}>
      <div className="spinner" />
      <p style={{ marginTop: '16px', color: 'var(--text-secondary)' }}>Accepting secure invite...</p>
    </div>
  );
}
