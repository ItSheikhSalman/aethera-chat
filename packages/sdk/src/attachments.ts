import { check, decode, encode, id, object, SdkError } from './validation.js';
import { randomId } from './envelope.js';
import type { AttachmentDownload, AttachmentEvent, AttachmentHooks, AttachmentReceipt } from './attachmentTypes.js';

export const ATTACHMENT_MAX_BYTES = 8388608;
export const ATTACHMENT_CHUNK_BYTES = 8192;
const allowedMimes = new Set(['application/pdf', 'application/octet-stream', 'text/plain', 'image/png', 'image/jpeg', 'image/gif', 'image/webp', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document']);
export function safeAttachmentName(input: string): string {
  check(typeof input === 'string' && input.length <= 512, 'attachment_name');
  const name = input.replace(/[^A-Za-z0-9 ._()-]/g, '_').slice(0, 128).replace(/^[. ]+|[. ]+$/g, '');
  return /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name) ? `_${name}` : name || 'attachment';
}
function validateMime(bytes: Uint8Array, mime: string): void {
  const starts = (...signature: number[]) => signature.every((value, index) => bytes[index] === value);
  const ascii = (start: number, end: number) => String.fromCharCode(...bytes.subarray(start, end));
  const valid = mime === 'application/octet-stream' ||
    (mime === 'image/png' && starts(137, 80, 78, 71, 13, 10, 26, 10)) ||
    (mime === 'image/jpeg' && starts(255, 216, 255)) ||
    (mime === 'image/gif' && ['GIF87a', 'GIF89a'].includes(ascii(0, 6))) ||
    (mime === 'image/webp' && ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') ||
    (mime === 'application/pdf' && ascii(0, 5) === '%PDF-') ||
    (mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' && starts(80, 75, 3, 4)) ||
    mime === 'text/plain';
  check(valid, 'attachment_mime_mismatch');
  if (mime === 'text/plain') {
    try { new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
    catch { throw new SdkError('attachment_mime_mismatch', 'Text attachment must use UTF-8.'); }
  }
}
interface Transfer {
  id: string; peer: string; name: string; mime: string; size: number; digest: string;
  outgoing: boolean; next: number; chunks: Uint8Array[]; accepted: boolean; bytes: number;
  blob?: Blob; cancelled: boolean; finishing: boolean; resolve?: (event: AttachmentEvent) => void;
  wait?: { action: string; index: number; resolve(): void; reject(error: Error): void; timer: ReturnType<typeof setTimeout> };
  timer: ReturnType<typeof setTimeout>;
}
export class AttachmentTransfers {
  #transfers = new Map<string, Transfer>();
  #downloads = new Map<string, string>();
  constructor(private hooks: AttachmentHooks) {}
  #event(t: Transfer, state: AttachmentEvent['state'], reason?: string): AttachmentEvent {
    const event: AttachmentEvent = { id: t.id, peerId: t.peer, name: t.name, mime: t.mime, size: t.size, state, transferred: t.bytes, ...(reason ? { reason } : {}) };
    try { this.hooks.emit(event); } catch { /* Consumer exceptions cannot interrupt transfer cleanup. */ } return event;
  }
  #valid(t: Transfer): void { this.hooks.active(t.peer); check(this.#transfers.get(t.id) === t && !t.cancelled, 'attachment_cancelled'); }
  #send(t: Transfer, action: string, data: object = {}): void { this.#valid(t); this.hooks.send(t.peer, 'attachment', { version: 1, id: t.id, action, ...data }); }
  #create(metadata: Pick<Transfer, 'id' | 'peer' | 'name' | 'mime' | 'size' | 'digest' | 'outgoing'>): Transfer {
    check(this.#transfers.size < 4 && [...this.#transfers.values()].reduce((n, t) => n + t.size, metadata.size) <= 16777216, 'attachment_capacity');
    check(!this.#transfers.has(metadata.id), 'attachment_duplicate');
    const t: Transfer = { ...metadata, next: 0, chunks: [], accepted: false, bytes: 0, cancelled: false, finishing: false, timer: setTimeout(() => this.cancel(metadata.id, 'attachment_timeout'), 120000) };
    this.#transfers.set(t.id, t); return t;
  }
  #wait(t: Transfer, action: string, index: number): Promise<void> {
    check(!t.wait, 'attachment_busy');
    const promise = new Promise<void>((resolve, reject) => {
      t.wait = { action, index, resolve, reject, timer: setTimeout(() => {
        t.wait = undefined; reject(new SdkError('attachment_timeout', 'Attachment acknowledgment timed out.'));
      }, 15000) };
    });
    // A synchronous signaling failure may occur before the caller reaches await.
    void promise.catch(() => {}); return promise;
  }
  #ack(t: Transfer, action: string, index: number): void {
    const wait = t.wait; check(wait && wait.action === action && wait.index === index, 'attachment_ack');
    clearTimeout(wait.timer); t.wait = undefined; wait.resolve();
  }
  async send(peer: string, file: File): Promise<AttachmentReceipt> {
    this.hooks.active(peer); check(file instanceof Blob && file.size > 0 && file.size <= ATTACHMENT_MAX_BYTES, 'attachment_size');
    const mime = file.type || 'application/octet-stream'; check(allowedMimes.has(mime), 'attachment_mime');
    const t = this.#create({ id: randomId(), peer, name: safeAttachmentName(file.name || 'attachment'), mime, size: file.size, digest: '', outgoing: true });
    const completion = new Promise<AttachmentEvent>(resolve => { t.resolve = resolve; });
    void this.#upload(t, file);
    return { id: t.id, completion, cancel: () => this.cancel(t.id) };
  }
  async #upload(t: Transfer, file: Blob): Promise<void> {
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      try { this.#valid(t); validateMime(bytes, t.mime); t.digest = encode(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))); this.#valid(t); }
      finally { bytes.fill(0); }
      const acceptance = this.#wait(t, 'accept', -1);
      this.#send(t, 'offer', { name: t.name, mime: t.mime, size: t.size, digest: t.digest }); await acceptance;
      this.#event(t, 'sending');
      for (let offset = 0; offset < file.size; offset += ATTACHMENT_CHUNK_BYTES) {
        this.#valid(t); const chunk = new Uint8Array(await file.slice(offset, offset + ATTACHMENT_CHUNK_BYTES).arrayBuffer());
        const index = offset / ATTACHMENT_CHUNK_BYTES; let ack: Promise<void>;
        try { this.#valid(t); ack = this.#wait(t, 'chunk-ack', index); this.#send(t, 'chunk', { index, data: encode(chunk) }); } finally { chunk.fill(0); }
        await ack; this.#valid(t); t.bytes = Math.min(file.size, offset + ATTACHMENT_CHUNK_BYTES); this.#event(t, 'sending');
      }
      const ack = this.#wait(t, 'complete', -1); this.#send(t, 'finish'); await ack;
      this.#valid(t); clearTimeout(t.timer); t.resolve?.(this.#event(t, 'completed')); this.#transfers.delete(t.id);
    } catch (error) { this.cancel(t.id, error instanceof SdkError ? error.code : 'attachment_failed'); }
  }
  accept(transferId: string): void {
    const t = this.#transfers.get(transferId); check(t && !t.outgoing && !t.accepted, 'attachment_missing'); this.#valid(t);
    t.accepted = true; this.#send(t, 'accept'); this.#event(t, 'receiving');
  }
  cancel(transferId: string, reason = 'cancelled'): void {
    const t = this.#transfers.get(transferId); if (!t) return;
    try { this.#send(t, 'cancel'); } catch {}
    this.#close(t, reason);
  }
  #close(t: Transfer, reason: string): void {
    if (this.#transfers.get(t.id) !== t) return;
    t.cancelled = true; clearTimeout(t.timer); this.#transfers.delete(t.id);
    if (t.wait) { clearTimeout(t.wait.timer); t.wait.reject(new SdkError('attachment_cancelled', 'Attachment transfer ended.')); t.wait = undefined; }
    t.chunks.forEach(chunk => chunk.fill(0)); t.chunks = []; t.blob = undefined;
    for (const [url, transfer] of this.#downloads) if (transfer === t.id) { URL.revokeObjectURL(url); this.#downloads.delete(url); }
    t.resolve?.(this.#event(t, reason === 'cancelled' || reason === 'cleanup' || reason === 'peer_cancelled' ? 'cancelled' : 'failed', reason));
    if (!t.outgoing) this.#event(t, reason === 'cancelled' || reason === 'cleanup' || reason === 'peer_cancelled' ? 'cancelled' : 'failed', reason);
  }
  async handle(peer: string, topic: string, input: unknown): Promise<void> {
    try { await this.#handle(peer, topic, input); }
    catch (error) {
      const transferId = input && typeof input === 'object' ? (input as { id?: unknown }).id : undefined;
      const t = typeof transferId === 'string' ? this.#transfers.get(transferId) : undefined;
      if (t && t.peer === peer) this.cancel(t.id, error instanceof SdkError ? error.code : 'attachment_failed');
      throw error;
    }
  }
  async #handle(peer: string, topic: string, input: unknown): Promise<void> {
    if (topic !== 'attachment') return;
    check(input && typeof input === 'object' && !Array.isArray(input)); const m = input as Record<string, unknown>;
    check(m.version === 1 && id(m.id) && typeof m.action === 'string'); this.hooks.active(peer);
    if (m.action === 'offer') {
      object(m, ['version', 'id', 'action', 'name', 'mime', 'size', 'digest']);
      check(typeof m.name === 'string' && safeAttachmentName(m.name) === m.name && typeof m.mime === 'string' && allowedMimes.has(m.mime), 'attachment_metadata');
      check(Number.isSafeInteger(m.size) && (m.size as number) > 0 && (m.size as number) <= ATTACHMENT_MAX_BYTES, 'attachment_size'); decode(m.digest, 32);
      check(!this.#transfers.has(m.id), 'attachment_duplicate');
      const t = this.#create({ id: m.id, peer, name: m.name, mime: m.mime, size: m.size as number, digest: m.digest as string, outgoing: false });
      this.#event(t, 'offered'); return;
    }
    const t = this.#transfers.get(m.id); check(t && t.peer === peer, 'attachment_missing'); this.#valid(t);
    if (m.action === 'cancel') { object(m, ['version', 'id', 'action']); this.#close(t, 'peer_cancelled'); return; }
    if (m.action === 'accept' || m.action === 'complete') {
      object(m, ['version', 'id', 'action']); check(t.outgoing); this.#ack(t, m.action, -1); return;
    }
    if (m.action === 'chunk-ack') {
      object(m, ['version', 'id', 'action', 'index']); check(t.outgoing && Number.isSafeInteger(m.index)); this.#ack(t, m.action, m.index as number); return;
    }
    check(!t.outgoing && t.accepted && !t.finishing && !t.blob, 'attachment_not_accepted');
    if (m.action === 'chunk') {
      object(m, ['version', 'id', 'action', 'index', 'data']); check(m.index === t.next && typeof m.data === 'string' && m.data.length <= 10923, 'attachment_chunk');
      const chunk = decode(m.data), expected = Math.min(ATTACHMENT_CHUNK_BYTES, t.size - t.bytes);
      check(chunk.length === expected && expected > 0, 'attachment_size'); t.chunks.push(chunk); t.bytes += chunk.length; t.next++;
      this.#send(t, 'chunk-ack', { index: m.index }); this.#event(t, 'receiving'); return;
    }
    check(m.action === 'finish', 'attachment_control_invalid'); object(m, ['version', 'id', 'action']);
    check(t.bytes === t.size, 'attachment_incomplete');
    t.finishing = true;
    const buffer = new Uint8Array(t.size); let offset = 0;
    for (const chunk of t.chunks) { buffer.set(chunk, offset); offset += chunk.length; }
    try {
      check(encode(new Uint8Array(await crypto.subtle.digest('SHA-256', buffer))) === t.digest, 'attachment_integrity'); this.#valid(t);
      validateMime(buffer, t.mime);
      t.blob = new Blob([buffer], { type: t.mime }); this.#send(t, 'complete'); clearTimeout(t.timer);
      t.timer = setTimeout(() => this.release(t.id), 120000);
      t.chunks.forEach(chunk => chunk.fill(0)); t.chunks = []; this.#event(t, 'completed');
    } finally { buffer.fill(0); }
  }
  download(transferId: string): AttachmentDownload {
    const t = this.#transfers.get(transferId); check(t && t.blob && !t.outgoing, 'attachment_missing'); this.#valid(t);
    return { blob: t.blob, name: t.name, mime: t.mime };
  }
  createDownload(transferId: string): { url: string; name: string; revoke(): void } {
    const download = this.download(transferId), url = URL.createObjectURL(download.blob); this.#downloads.set(url, transferId);
    return { url, name: download.name, revoke: () => { URL.revokeObjectURL(url); this.#downloads.delete(url); } };
  }
  release(transferId: string): void {
    const t = this.#transfers.get(transferId); check(!t || (!t.outgoing && t.blob), 'attachment_incomplete');
    if (t) this.#close(t, 'cleanup');
  }
  cleanup(peer?: string): void {
    for (const t of [...this.#transfers.values()]) if (!peer || t.peer === peer) this.#close(t, 'cleanup');
  }
}
