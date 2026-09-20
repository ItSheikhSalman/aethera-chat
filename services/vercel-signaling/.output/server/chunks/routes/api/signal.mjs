import { c as defineWebSocketHandler } from '../../_/nitro.mjs';
import 'node:crypto';
import 'node:http';
import 'node:https';
import 'node:events';
import 'node:buffer';
import 'node:fs';
import 'node:url';
import 'node:path';

const signal = defineWebSocketHandler({
  open(peer) {
    peer.context.subscribedRooms = /* @__PURE__ */ new Set();
    peer.context.peerId = null;
    peer.context.rendezvousId = null;
  },
  message(peer, message) {
    let dataStr;
    try {
      dataStr = typeof message.text === "function" ? message.text() : message.toString();
    } catch {
      return;
    }
    let msg;
    try {
      msg = JSON.parse(dataStr);
    } catch {
      return;
    }
    if (!msg || typeof msg !== "object" || !msg.type) return;
    if (msg.type === "PING") {
      peer.send(JSON.stringify({ type: "PONG", timestamp: Date.now() }));
      return;
    }
    if (msg.type === "ROOM_JOIN" && msg.rendezvousId && msg.peerId) {
      const topic = `room:${msg.rendezvousId}`;
      peer.subscribe(topic);
      peer.context.subscribedRooms.add(topic);
      peer.context.peerId = msg.peerId;
      peer.context.rendezvousId = msg.rendezvousId;
      peer.send(JSON.stringify({
        type: "PEER_LIST",
        peers: []
      }));
      peer.publish(topic, JSON.stringify({
        type: "ROOM_JOIN",
        peerId: msg.peerId,
        rendezvousId: msg.rendezvousId
      }));
      return;
    }
    if (msg.type === "ROOM_LEAVE" && msg.rendezvousId) {
      const topic = `room:${msg.rendezvousId}`;
      peer.unsubscribe(topic);
      peer.context.subscribedRooms.delete(topic);
      peer.publish(topic, JSON.stringify({
        type: "ROOM_LEAVE",
        peerId: msg.peerId || peer.context.peerId,
        rendezvousId: msg.rendezvousId
      }));
      return;
    }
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
          type: "ROOM_LEAVE",
          peerId: peer.context.peerId,
          rendezvousId: peer.context.rendezvousId
        }));
      }
    }
  },
  error(peer, error) {
    console.error("[Nitro Signaling] WebSocket error:", peer == null ? void 0 : peer.id, error == null ? void 0 : error.message);
  }
});

export { signal as default };
//# sourceMappingURL=signal.mjs.map
