import type { ApprovedDevice, Enrollment, StorageScopeV1 } from './types.js';
import type { UnlockedDeviceVault } from './vault.js';

export interface VaultScopeV1 {
  version: 1; appId: string; accountId: string; participantId: string; deviceId: string; origin: string;
}
export interface HistoryEnvelopeV1 {
  version: 1; purpose: 'muvlk-history-v1'; algorithm: 'crypto_box_curve25519xsalsa20poly1305';
  appId: string; conversationId: string; sessionId: string; id: string;
  sender: ApprovedDevice; recipient: ApprovedDevice; target: ApprovedDevice;
  copy: 'recipient' | 'sender'; createdAt: number; liveExpiresAt: number; retainUntil: number;
  nonce: string; ciphertext: string;
}
export interface HistoryAuthorizationV1 {
  version: 1; scope: StorageScopeV1; participantId: string; origin: string; token: string;
  expiresAt: number; permissions: ('read' | 'write' | 'delete')[]; canSend: boolean;
  retentionSeconds: number; sessions: { sessionId: string; devices: ApprovedDevice[] }[];
  activeSessionId?: string;
}
export type PersistenceStatus = 'pending' | 'local' | 'synced' | 'failed';
export interface StorageReceipt {
  id: string; status: PersistenceStatus; inserted?: boolean; attempts?: number; reason?: string;
  localSaved?: boolean;
}
export interface EncryptedHistoryPage {
  version: 1; envelopes: HistoryEnvelopeV1[]; cursor?: string;
}
export interface HistoryQuery { cursor?: string; limit?: number; direction?: 'older' | 'newer' }
export interface EncryptedMessageStorageAdapter {
  readonly version: 2;
  save(scope: StorageScopeV1, envelopes: HistoryEnvelopeV1[], access: HistoryAuthorizationV1, signal: AbortSignal): Promise<{ inserted: boolean }>;
  list(scope: StorageScopeV1, query: HistoryQuery, access: HistoryAuthorizationV1, signal: AbortSignal): Promise<EncryptedHistoryPage>;
  delete(scope: StorageScopeV1, access: HistoryAuthorizationV1, signal: AbortSignal): Promise<void>;
  close(): Promise<void>;
}
export interface HistoryMessage {
  id: string; text: string; sessionId: string; createdAt: number; retainUntil: number;
  sender: ApprovedDevice; recipient: ApprovedDevice; copy: 'recipient' | 'sender'; persistence: PersistenceStatus;
}
export interface HistoryPage { messages: HistoryMessage[]; failures: { id: string; reason: string }[]; cursor?: string }
export type StorageConfiguration = { mode: 'ephemeral' } | {
  mode: 'local' | 'external' | 'hybrid'; vault: UnlockedDeviceVault; conversationId: string;
  authorize: (scope: StorageScopeV1, enrollment: Enrollment, signal: AbortSignal) => Promise<HistoryAuthorizationV1>;
  adapter?: EncryptedMessageStorageAdapter; retentionSeconds?: number;
};
