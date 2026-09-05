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
      if (isEmbed) return `Guest_${Math.floor(100 + Math.random() * 900)}`;
    }
    return isEmbed ? `Guest_${Math.floor(100 + Math.random() * 900)}` : '';
  });

  const [isVerifying, setIsVerifying] = useState(!isHost && !isEmbed);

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
        setUsername(`Guest_${Math.floor(100 + Math.random() * 900)}`);
      } else {
        router.push(`/?room=${roomId}`);
        return;
      }
    }

    // Guest direct verification: do NOT render ChatRoom if room is offline/invalid
    if (!isHost && roomId) {
      fetch(`/api/room-peers?roomId=${encodeURIComponent(roomId)}`)
        .then(res => res.json())
        .then(data => {
          const roomExists = data.exists === true || (Array.isArray(data.peers) && data.peers.length > 0);
          if (roomExists) {
            setIsVerifying(false);
          } else {
            // Room does not exist or is inactive — bounce back to dashboard immediately
            router.push(`/?error=invalid_room&room=${roomId}`);
          }
        })
        .catch(() => {
          setIsVerifying(false);
        });
    }
  }, [roomId, username, isHost, router]);

  const [roomPassword, setRoomPassword] = useState('');

  useEffect(() => {
    if (typeof window !== 'undefined' && roomId) {
      const storedPass = sessionStorage.getItem(`sv_room_pass_${roomId}`);
      if (storedPass) setRoomPassword(storedPass);
    }
  }, [roomId]);

  if (!roomId || !username || isVerifying) {
    return (
      <div className="chat-hub" style={{ justifyContent: 'center', alignItems: 'center' }}>
        <div className="spinner" />
        <p style={{ marginTop: '16px', color: 'var(--text-secondary)' }}>
          {isVerifying ? 'Verifying secure room...' : 'Loading secure room...'}
        </p>
      </div>
    );
  }

  return <ChatRoom roomId={roomId} username={username} isHost={isHost} isEmbed={isEmbed} options={{ password: roomPassword }} />;
}

