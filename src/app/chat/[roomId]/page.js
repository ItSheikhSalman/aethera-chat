'use client';

import { useParams, useSearchParams } from 'next/navigation';
import { useEffect, useState, Suspense } from 'react';
import { useRouter } from 'next/navigation';
import dynamic from 'next/dynamic';

const ChatRoom = dynamic(() => import('@/components/ChatRoom'), {
  ssr: false,
  loading: () => (
    <div className="chat-hub" style={{ justifyContent: 'center', alignItems: 'center' }}>
      <div className="spinner" />
      <p style={{ marginTop: '16px', color: 'var(--text-secondary)' }}>Loading secure room...</p>
    </div>
  ),
});

export default function ChatRoomPage() {
  return (
    <Suspense fallback={
      <div className="chat-hub" style={{ justifyContent: 'center', alignItems: 'center' }}>
        <div className="spinner" />
        <p style={{ marginTop: '16px', color: 'var(--text-secondary)' }}>Loading secure room...</p>
      </div>
    }>
      <ChatRoomContent />
    </Suspense>
  );
}

function ChatRoomContent() {
  const params = useParams();
  const searchParams = useSearchParams();
  const router = useRouter();

  const roomId = params?.roomId;
  const userParam = searchParams.get('user');
  const isHost = searchParams.get('host') === 'true';
  const isEmbed = searchParams.get('embed') === 'true';

  const [username, setUsername] = useState(() => {
    if (userParam) return userParam;
    if (typeof window !== 'undefined') {
      const stored = localStorage.getItem('sv_username');
      if (stored) return stored;
      
      const arr = new Uint32Array(1);
      crypto.getRandomValues(arr);
      const guestId = arr[0] % 900 + 100;
      if (isEmbed) return `Guest_${guestId}`;
    }
    
    const arr2 = new Uint32Array(1);
    const guestId2 = typeof crypto !== 'undefined' ? (crypto.getRandomValues(arr2)[0] % 900 + 100) : Math.floor(100 + Math.random() * 900);
    return isEmbed ? `Guest_${guestId2}` : '';
  });

  useEffect(() => {
    if (!roomId) {
      router.push('/');
      return;
    }
    if (!username) {
      const stored = localStorage.getItem('sv_username');
      if (stored) {
        setUsername(stored);
      } else if (isEmbed) {
        const arr = new Uint32Array(1);
        crypto.getRandomValues(arr);
        setUsername(`Guest_${arr[0] % 900 + 100}`);
      } else {
        router.push(`/?room=${roomId}`);
        return;
      }
    }
  }, [roomId, username, isHost, router]);

  const [roomPassword, setRoomPassword] = useState('');
  // Whether we've had a chance to read the invite secret from the URL fragment.
  // ChatRoom must NOT mount before this is true: the invite secret (#s=) is the
  // room's canonical auth material, and mounting with an empty secret makes
  // peer.init() throw MissingRoomSecretError -> "CONNECTION FAILED", then race a
  // re-init once the secret finally arrives. Gating the mount removes that race,
  // so peer.init() runs exactly once with the correct secret.
  const [secretResolved, setSecretResolved] = useState(false);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const hash = window.location.hash;
      if (hash && hash.startsWith('#s=')) {
        const storedPass = decodeURIComponent(hash.slice(3));
        setRoomPassword(storedPass);
        // Clear fragment to hide it from address bar after reading
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
      }
    }
    setSecretResolved(true);
  }, []);

  if (!roomId || !username || !secretResolved) {
    return (
      <div className="chat-hub" style={{ justifyContent: 'center', alignItems: 'center' }}>
        <div className="spinner" />
        <p style={{ marginTop: '16px', color: 'var(--text-secondary)' }}>
          Loading secure room...
        </p>
      </div>
    );
  }

  return <ChatRoom roomId={roomId} username={username} isHost={isHost} isEmbed={isEmbed} options={{ password: roomPassword }} />;
}

