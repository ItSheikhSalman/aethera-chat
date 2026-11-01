// The implementation is bundled from the existing engine, never copied or forked.
// @ts-expect-error Existing application JavaScript has no declaration file.
import { NativeWebRTCTransport as ExistingTransport } from '../../../src/lib/transport/nativeWebRTC.js';
// @ts-expect-error Existing application JavaScript has no declaration file.
import { SignalingClient as ExistingSignaling } from '../../../src/lib/transport/signalingClient.js';

export interface SignalingPort {
  transportPeerId: Uint8Array; ws: WebSocket | null; destroyed: boolean; connected: boolean;
  onPeerJoined: ((peer: string) => void) | null;
  onPeerLeft: ((peer: string) => void) | null;
  onPeerList: ((peers: string[]) => void) | null;
  onOffer: ((peer: string, sdp: RTCSessionDescriptionInit) => void | Promise<void>) | null;
  onAnswer: ((peer: string, sdp: RTCSessionDescriptionInit) => void | Promise<void>) | null;
  onIceCandidate: ((peer: string, candidate: RTCIceCandidateInit) => void | Promise<void>) | null;
  onIceComplete: ((peer: string) => void) | null;
  onIceRestart: ((peer: string) => void) | null;
  onRenegotiate: ((peer: string) => void) | null;
  onDisconnected: (() => void) | null;
  onError: ((error: Error) => void) | null;
  connect(): Promise<void>; destroy(): void;
  _handleMessage(raw: string | ArrayBuffer): void;
  _sendControlMessage(msg: Record<string, unknown>): void;
  _sendSignalingPayload(type: string, to: string, payload: string): void;
  _scheduleReconnect(): void;
}
export interface NativePort {
  onMessage: ((peer: string, data: unknown) => void) | null;
  onPeerConnected: ((peer: string) => void) | null;
  onPeerDisconnected: ((peer: string) => void) | null;
  onConnectionStateChange: ((peer: string, state: string) => void) | null;
  send(peer: string, data: unknown, onSent?: () => void): boolean;
  close(): void; disconnectPeer(peer: string): void;
  getConnectedPeerIds(): string[];
}
export const BaseSignaling = ExistingSignaling as new (url: string, options: { transportPeerId: Uint8Array }) => SignalingPort;
export const NativeTransport = ExistingTransport as new (signal: SignalingPort, options: { iceConfig: RTCConfiguration }) => NativePort;
