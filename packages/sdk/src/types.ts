export type ConnectionStatus = 'idle' | 'authorizing' | 'connecting' | 'joined' | 'connected' | 'disconnected' | 'expired' | 'revoked' | 'destroyed';
export type MessageStatus = 'queued' | 'sent' | 'delivered' | 'failed';
export interface DeviceReference { participantId: string; deviceId: string; peerId: string }
export interface Enrollment { participantId: string; deviceId: string; origin: string; authenticationPublicKey: string; encryptionPublicKey: string }
export interface ApprovedDevice extends Enrollment { peerId: string }
export interface ParticipantGrant extends DeviceReference {
  appId: string; sessionId: string; rendezvousId: string; origin: string; token: string;
  expiresAt: number; sessionExpiresAt: number;
  operations: ('signaling:join' | 'signaling:send' | 'turn:credentials')[];
}
export interface SessionSnapshot {
  appId: string; sessionId: string; rendezvousId: string;
  state: 'active' | 'expired' | 'revoked' | 'ended';
  createdAt: number; expiresAt: number; maxParticipants: number; devices: ApprovedDevice[];
}
export interface Authorization { grant: ParticipantGrant; session: SessionSnapshot }
export interface EncryptedEnvelopeV1 {
  version: 1; algorithm: 'crypto_box_curve25519xsalsa20poly1305';
  appId: string; sessionId: string; senderPeerId: string; recipientPeerId: string;
  id: string; createdAt: number; expiresAt: number; nonce: string; ciphertext: string;
}
export interface ReceivedMessage {
  id: string; text: string; sender: DeviceReference; recipient: DeviceReference;
  createdAt: number; receivedAt: number;
}
export interface DeliveryEvent { id: string; recipientPeerId: string; status: MessageStatus; reason?: string }
export interface SendReceipt {
  id: string; recipientPeerId: string; senderCopy: EncryptedEnvelopeV1;
  completion: Promise<DeliveryEvent>;
  persistence?: Promise<import('./storageTypes.js').StorageReceipt>;
}
export type ChatEvent =
  | { action: 'typing'; peerId: string; active: boolean }
  | { action: 'read'; peerId: string; id: string }
  | { action: 'reaction'; peerId: string; id: string; reaction: string; remove: boolean }
  | { action: 'edit'; peerId: string; id: string; revision: number; text: string }
  | { action: 'delete'; peerId: string; id: string; revision: number };
export interface SdkEvents {
  status: ConnectionStatus;
  participant: { device: ApprovedDevice; state: 'joined' | 'connected' | 'left' };
  message: ReceivedMessage;
  delivery: DeliveryEvent;
  error: { code: string; message: string };
  envelope: { direction: 'outbound' | 'sender-copy'; envelope: EncryptedEnvelopeV1 };
  persistence: import('./storageTypes.js').StorageReceipt;
  chat: ChatEvent;
  media: import('./mediaTypes.js').MediaEvent;
  attachment: import('./attachmentTypes.js').AttachmentEvent;
}
export interface ClientOptions {
  enabled: true;
  appId: string;
  signalingUrl: string;
  identity: import('./identity.js').DeviceIdentity;
  pins?: import('./identity.js').IdentityPins;
  authorize: (enrollment: Enrollment, signal: AbortSignal) => Promise<Authorization>;
  fetchSession: (sessionId: string, signal: AbortSignal) => Promise<SessionSnapshot>;
  iceServers?: RTCIceServer[];
  iceTransportPolicy?: RTCIceTransportPolicy;
  storage?: import('./storageTypes.js').StorageConfiguration;
}

// Legacy Phase 2 declarations retained for source compatibility; live envelopes
// must not be used as historical records. Runtime storage uses adapter version 2.
export interface StorageScopeV1 { version: 1; appId: string; accountId: string; conversationId: string; deviceId: string }
export interface EncryptedPageV1 { version: 1; envelopes: EncryptedEnvelopeV1[]; cursor?: string }
export interface CiphertextStorageAdapterV1 {
  readonly version: 1;
  append(scope: StorageScopeV1, envelope: EncryptedEnvelopeV1, signal: AbortSignal): Promise<{ inserted: boolean }>;
  list(scope: StorageScopeV1, options: { cursor?: string; limit: number; signal: AbortSignal }): Promise<EncryptedPageV1>;
  close(): Promise<void>;
}
