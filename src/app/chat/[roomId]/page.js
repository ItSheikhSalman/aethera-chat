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

  const [username, setUsername] = useState(() => {
    if (userParam) return userParam;
    if (typeof window !== 'undefined') return localStorage.getItem('sv_username') || '';
    return '';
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
      } else {
        router.push(`/?room=${roomId}`);
      }
    }
  }, [roomId, username, router]);

  const [roomPassword, setRoomPassword] = useState('');

  useEffect(() => {
    if (typeof window !== 'undefined' && roomId) {
      const storedPass = sessionStorage.getItem(`sv_room_pass_${roomId}`);
      if (storedPass) setRoomPassword(storedPass);
    }
  }, [roomId]);

  if (!roomId || !username) {
    return (
      <div className="chat-hub" style={{ justifyContent: 'center', alignItems: 'center' }}>
        <div className="spinner" />
      </div>
    );
  }

  return <ChatRoom roomId={roomId} username={username} isHost={isHost} options={{ password: roomPassword }} />;
}

