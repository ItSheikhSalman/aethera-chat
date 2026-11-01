import { DeviceIdentity, MuvlkClient } from '@muvlk/sdk';
import type { Authorization, SessionSnapshot } from '@muvlk/sdk';

export async function openChat(user: {
  appId: string; participantId: string; signalingUrl: string;
}, deviceId: string, display: (text: string) => void) {
  const identity = await DeviceIdentity.generate(user.participantId, deviceId, location.origin);
  const client = new MuvlkClient({
    enabled: true, appId: user.appId, signalingUrl: user.signalingUrl,
    identity, iceServers: [], // Loopback only; configure STUN/TURN for real networks.
    authorize: async (enrollment, signal): Promise<Authorization> => {
      const response = await fetch('/api/authorize', {
        method: 'POST', credentials: 'same-origin', signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(enrollment),
      });
      if (!response.ok) throw new Error('Authorization denied');
      return response.json();
    },
    fetchSession: async (_sessionId, signal): Promise<SessionSnapshot> => {
      const response = await fetch('/api/session', { credentials: 'same-origin', signal });
      if (!response.ok) throw new Error('Session denied');
      return response.json();
    },
  });
  client.on('message', message => display(message.text)); // Render as text, never HTML.
  try { await client.connect(); }
  catch (error) { client.destroy(); identity.destroy(); throw error; }
  return { client, close: () => { client.destroy(); identity.destroy(); } };
}

export async function sendFirst(client: MuvlkClient) {
  const peer = client.connectedPeerIds[0];
  if (!peer) throw new Error('Wait for a connected participant');
  return client.sendText(peer, 'Hello from Muvlk').completion;
}
