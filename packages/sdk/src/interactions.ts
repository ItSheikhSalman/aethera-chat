import { check, object, id } from './validation.js';
import { textSize } from './envelope.js';
import type { ChatEvent } from './types.js';

interface Hooks { send(peer: string, topic: string, body: unknown): void; emit(event: ChatEvent): void }
interface Message { peer: string; outgoing: boolean; revision: number; deleted: boolean; read: boolean }

// Live interaction state is bounded and contains no message text. Historical
// mutations need an independently persisted event contract; these are live only.
export class MessageInteractions {
  #messages = new Map<string, Message>();
  #typing = new Map<string, ReturnType<typeof setTimeout>>();
  #lastTyping = new Map<string, number>();
  constructor(private hooks: Hooks) {}
  remember(messageId: string, peer: string, outgoing: boolean): void {
    const key = JSON.stringify([peer, messageId]);
    check(!this.#messages.has(key), 'message_id_conflict');
    if (this.#messages.size >= 4096) this.#messages.delete(this.#messages.keys().next().value!);
    this.#messages.set(key, { peer, outgoing, revision: 0, deleted: false, read: false });
  }
  #message(peer: string, messageId: string, outgoing?: boolean): Message {
    const message = this.#messages.get(JSON.stringify([peer, messageId]));
    check(message && message.peer === peer && (outgoing === undefined || message.outgoing === outgoing), 'message_unknown');
    return message;
  }
  typing(peer: string, active: boolean): void {
    check(typeof active === 'boolean');
    const now = performance.now();
    if (active && now - (this.#lastTyping.get(peer) ?? -Infinity) < 1000) return;
    this.hooks.send(peer, 'chat', { action: 'typing', active }); this.#lastTyping.set(peer, now);
  }
  read(peer: string, messageId: string): void {
    const message = this.#message(peer, messageId, false);
    if (message.read) return;
    this.hooks.send(peer, 'chat', { action: 'read', id: messageId }); message.read = true;
  }
  edit(peer: string, messageId: string, text: string): void {
    textSize(text); const message = this.#message(peer, messageId, true); check(!message.deleted, 'message_deleted');
    this.hooks.send(peer, 'chat', { action: 'edit', id: messageId, revision: message.revision + 1, text }); message.revision++;
  }
  delete(peer: string, messageId: string): void {
    const message = this.#message(peer, messageId, true); check(!message.deleted, 'message_deleted');
    this.hooks.send(peer, 'chat', { action: 'delete', id: messageId, revision: message.revision + 1 }); message.revision++; message.deleted = true;
  }
  react(peer: string, messageId: string, reaction: string, remove = false): void {
    const message = this.#message(peer, messageId); check(!message.deleted, 'message_deleted'); this.#reaction(reaction); check(typeof remove === 'boolean');
    this.hooks.send(peer, 'chat', { action: 'reaction', id: messageId, reaction, remove });
  }
  #reaction(value: unknown): asserts value is string {
    check(typeof value === 'string' && value.length > 0 && new TextEncoder().encode(value).length <= 64 && !/[\u0000-\u001f\u007f]/.test(value), 'reaction_invalid');
  }
  handle(peer: string, body: unknown): void {
    check(body !== null && typeof body === 'object' && !Array.isArray(body));
    const value = body as Record<string, unknown>, action = value.action;
    if (action === 'typing') {
      object(value, ['action', 'active']); check(typeof value.active === 'boolean');
      clearTimeout(this.#typing.get(peer)); this.#typing.delete(peer);
      if (value.active) this.#typing.set(peer, setTimeout(() => {
        this.#typing.delete(peer); this.hooks.emit({ action: 'typing', peerId: peer, active: false });
      }, 5000));
      this.hooks.emit({ action, peerId: peer, active: value.active }); return;
    }
    check(id(value.id)); const messageId = value.id;
    if (action === 'read') {
      object(value, ['action', 'id']); const message = this.#message(peer, messageId, true);
      if (!message.read) { message.read = true; this.hooks.emit({ action, id: messageId, peerId: peer }); } return;
    }
    const message = this.#message(peer, messageId, action === 'reaction' ? undefined : false);
    check(!message.deleted, 'message_deleted');
    if (action === 'reaction') {
      object(value, ['action', 'id', 'reaction', 'remove']); this.#reaction(value.reaction); check(typeof value.remove === 'boolean');
      this.hooks.emit({ action, id: messageId, peerId: peer, reaction: value.reaction, remove: value.remove }); return;
    }
    check(action === 'edit' || action === 'delete');
    object(value, action === 'edit' ? ['action', 'id', 'revision', 'text'] : ['action', 'id', 'revision']);
    check(Number.isSafeInteger(value.revision) && value.revision === message.revision + 1, 'message_revision');
    if (action === 'edit') { textSize(value.text as string); this.hooks.emit({ action, id: messageId, peerId: peer, revision: value.revision as number, text: value.text as string }); }
    else { message.deleted = true; this.hooks.emit({ action, id: messageId, peerId: peer, revision: value.revision as number }); }
    message.revision++;
  }
  cleanup(peer?: string): void {
    for (const [key, timer] of this.#typing) if (!peer || key === peer) { clearTimeout(timer); this.#typing.delete(key); this.hooks.emit({ action: 'typing', peerId: key, active: false }); }
    for (const [key, message] of this.#messages) if (!peer || message.peer === peer) this.#messages.delete(key);
    if (peer) this.#lastTyping.delete(peer); else this.#lastTyping.clear();
  }
}
