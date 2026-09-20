import { defineWebSocketHandler } from 'nitropack/runtime';

export default defineWebSocketHandler({
  open(peer) {
    peer.context.subscribedRooms = new Set();
    peer.context.peerId = null;
    peer.context.rendezvousId = null;
  },

  message(peer, message) {
    let dataStr;
    try {
      dataStr = typeof message.text === 'function' ? message.text() : message.toString();
    } catch {
      return;
    }

    let msg;
    try {
      msg = JSON.parse(dataStr);
    } catch {
      return;
    }

    if (!msg || typeof msg !== 'object' || !msg.type) return;

    // Heartbeat
    if (msg.type === 'PING') {
      peer.send(JSON.stringify({ type: 'PONG', timestamp: Date.now() }));
      return;
    }

    // Room Join & Topic Subscription
    if (msg.type === 'ROOM_JOIN' && msg.rendezvousId && msg.peerId) {
      const topic = `room:${msg.rendezvousId}`;
      peer.subscribe(topic);
      peer.context.subscribedRooms.add(topic);
      peer.context.peerId = msg.peerId;
      peer.context.rendezvousId = msg.rendezvousId;

      // Acknowledge joining peer with empty PEER_LIST (ephemeral presence discovery)
      peer.send(JSON.stringify({
        type: 'PEER_LIST',
        peers: [],
      }));

      // Broadcast presence to room topic
      peer.publish(topic, JSON.stringify({
        type: 'ROOM_JOIN',
        peerId: msg.peerId,
        rendezvousId: msg.rendezvousId,
      }));
      return;
    }

    // Room Leave
    if (msg.type === 'ROOM_LEAVE' && msg.rendezvousId) {
      const topic = `room:${msg.rendezvousId}`;
      peer.unsubscribe(topic);
      peer.context.subscribedRooms.delete(topic);
      peer.publish(topic, JSON.stringify({
        type: 'ROOM_LEAVE',
        peerId: msg.peerId || peer.context.peerId,
        rendezvousId: msg.rendezvousId,
      }));
      return;
    }

    // WebRTC Signaling Envelopes (OFFER, ANSWER, ICE_CANDIDATE, etc.)
    if (msg.rendezvousId) {
      const topic = `room:${msg.rendezvousId}`;
      peer.publish(topic, dataStr);
    }
  },

  close(peer) {
    if (!peer.context) return;
    for (const topic of peer.context.subscribedRooms || []) {
      peer.unsubscribe(topic);
      if (peer.context.peerId && peer.context.rendezvousId) {
        peer.publish(topic, JSON.stringify({
          type: 'ROOM_LEAVE',
          peerId: peer.context.peerId,
          rendezvousId: peer.context.rendezvousId,
        }));
      }
    }
  },

  error(peer, error) {
    console.error('[Nitro Signaling] WebSocket error:', peer?.id, error?.message);
  }
});
