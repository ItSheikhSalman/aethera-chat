'use client';
import { useEffect, useState } from 'react';
import type { MuvlkClient } from '@muvlk/sdk';
import { openChat } from './client';

// React/Next client component for the existing loopback example's API routes.
// Get user configuration from authenticated /api/me, after accepting the booking.
export function BookingChat({ user, deviceId }: { user: { appId: string; participantId: string; signalingUrl: string }; deviceId: string }) {
  const [client, setClient] = useState<MuvlkClient | null>(null);
  const [messages, setMessages] = useState<string[]>([]), [text, setText] = useState(''), [status, setStatus] = useState('Connecting');
  useEffect(() => {
    let cancelled = false, close: (() => void) | undefined;
    setClient(null); setMessages([]); setStatus('Connecting');
    void openChat(user, deviceId, value => { if (!cancelled) setMessages(previous => [...previous.slice(-99), value]); }).then(handle => {
      close = handle.close;
      if (cancelled) { close(); return; }
      handle.client.on('status', value => { if (!cancelled) setStatus(value); });
      setStatus(handle.client.status); setClient(handle.client);
    }).catch(() => { if (!cancelled) setStatus('Connection denied or unavailable'); });
    return () => { cancelled = true; close?.(); };
  }, [user.appId, user.participantId, user.signalingUrl, deviceId]);
  async function send(event: React.FormEvent) {
    event.preventDefault();
    const peer = client?.connectedPeerIds[0];
    if (!client || !peer) { setStatus('Wait for a connected peer'); return; }
    try { const receipt = client.sendText(peer, text); setText(''); setStatus((await receipt.completion).status); }
    catch { setStatus('Message rejected'); }
  }
  return <section aria-label="Booking conversation"><p role="status">{status}</p><ol>{messages.map((value, index) => <li key={index}>{value}</li>)}</ol><form onSubmit={send}><label htmlFor="booking-message">Message</label><input id="booking-message" value={text} onChange={event => setText(event.target.value)} maxLength={16000}/><button disabled={!client || !text}>Send</button></form></section>;
}
