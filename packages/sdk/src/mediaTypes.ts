export interface MediaHooks {
  send(peer: string, topic: string, body: unknown): void;
  active(peer: string): void;
  localPeerId(): string;
  ice(): RTCConfiguration;
  emit(event: MediaEvent): void;
}
export type CallState = 'incoming' | 'ringing' | 'connecting' | 'connected' | 'ended' | 'failed';
export interface MediaEvent {
  id: string; peerId: string; state: CallState; video: boolean;
  localStream?: MediaStream; remoteStream?: MediaStream; screenStream?: MediaStream; reason?: string;
}
