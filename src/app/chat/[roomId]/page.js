'use client';

import { useParams, useSearchParams } from 'next/navigation';
import { useEffect, useState, Suspense } from 'react';
import { useRouter } from 'next/navigation';
import ChatRoom from '@/components/ChatRoom';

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
  const [mounted, setMounted] = useState(false);
  const [ready, setReady] = useState(false);
  const [roomId, setRoomId] = useState('');
  const [username, setUsername] = useState('');
  const [isHost, setIsHost] = useState(false);
  const [options, setOptions] = useState({});

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!mounted) return;
    const room = params.roomId;
    const user = searchParams.get('user') || localStorage.getItem('sv_username');
    const host = searchParams.get('host') === 'true';

    if (!room || !user) {
      router.push('/chat');
      return;
    }

    const isPrivate = searchParams.get('private') === 'true';
    const password = searchParams.get('password') || '';
    const requiresApproval = searchParams.get('approval') === 'true';

    setRoomId(room);
    setUsername(user);
    setIsHost(host);
    setOptions({ isPrivate, password, requiresApproval });
    setReady(true);
  }, [params, searchParams, router, mounted]);

  if (!mounted || !ready) {
    return (
      <div className="chat-hub" style={{ justifyContent: 'center', alignItems: 'center' }}>
        <div className="spinner" />
        <p style={{ marginTop: '16px', color: 'var(--text-secondary)' }}>Loading secure room...</p>
      </div>
    );
  }

  return <ChatRoom roomId={roomId} username={username} isHost={isHost} options={options} />;
}

