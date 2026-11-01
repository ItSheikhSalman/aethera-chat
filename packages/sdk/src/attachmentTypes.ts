export interface AttachmentHooks {
  send(peer: string, topic: string, body: unknown): void;
  active(peer: string): void;
  emit(event: AttachmentEvent): void;
}
export type AttachmentState = 'offered' | 'sending' | 'receiving' | 'completed' | 'cancelled' | 'failed';
export interface AttachmentEvent {
  id: string; peerId: string; name: string; mime: string; size: number;
  state: AttachmentState; transferred: number; reason?: string;
}
export interface AttachmentReceipt { id: string; completion: Promise<AttachmentEvent>; cancel(): void }
export interface AttachmentDownload { blob: Blob; name: string; mime: string }
