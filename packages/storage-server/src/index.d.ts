import type { ApprovedDevice, HistoryEnvelopeV1, HistoryQuery, EncryptedHistoryPage, StorageScopeV1 } from '../../sdk/dist/types/index.js';
export interface TrustedStorageAccess {
  appId: string; accountId: string; conversationId: string; deviceId: string;
  participantId: string; device: ApprovedDevice; expiresAt: number;
  permissions: ('read' | 'write' | 'delete')[]; retentionSeconds: number;
  accounts: Record<string, string>;
  sessions: { sessionId: string; devices: ApprovedDevice[]; createdAt: number; expiresAt: number; endedAt?: number }[];
}
export interface CursorConfiguration { currentKeyId: string; keys: Record<string, string> }
export interface CiphertextRecord {
  key: string; appId: string; conversationId: string; accountId: string; deviceId: string;
  retainUntil: number; envelope: HistoryEnvelopeV1; hash: string; bytes: number;
}
export interface DatabaseEncryptedStorage {
  initialize(): Promise<void>;
  createConversation(appId: string, conversationId: string): Promise<void>;
  save(access: TrustedStorageAccess, records: CiphertextRecord[], signal?: AbortSignal): Promise<{inserted: boolean}>;
  list(access: TrustedStorageAccess, query: HistoryQuery, signal?: AbortSignal): Promise<EncryptedHistoryPage>;
  delete(access: TrustedStorageAccess, signal?: AbortSignal): Promise<{deleted: boolean}>;
  deleteConversation(appId: string, conversationId: string, signal?: AbortSignal): Promise<void>;
  close(): Promise<void>;
}
export class StorageError extends Error { code: string; status: number; constructor(code: string, status?: number) }
export class CursorCodec {
  constructor(config: CursorConfiguration);
  encode(scope: StorageScopeV1 | TrustedStorageAccess, direction: 'older' | 'newer', edge: number): string;
  decode(cursor: string | undefined, scope: StorageScopeV1 | TrustedStorageAccess, direction: 'older' | 'newer'): number;
}
export const POSTGRES_SCHEMA: string;
export class PostgresEncryptedStorage implements DatabaseEncryptedStorage {
  constructor(options: { pool: {connect(): Promise<{query(...args: any[]): Promise<any>; release(destroy?: boolean): void}>; query(...args: any[]): Promise<any>; end(): Promise<any>}; cursors: CursorConfiguration; maxRecords?: number; maxBytes?: number });
  initialize(): Promise<void>; createConversation(appId: string, conversationId: string): Promise<void>;
  save(access: TrustedStorageAccess, records: CiphertextRecord[], signal?: AbortSignal): Promise<{inserted: boolean}>;
  list(access: TrustedStorageAccess, query: HistoryQuery, signal?: AbortSignal): Promise<EncryptedHistoryPage>;
  delete(access: TrustedStorageAccess, signal?: AbortSignal): Promise<{deleted: boolean}>;
  deleteConversation(appId: string, conversationId: string, signal?: AbortSignal): Promise<void>; close(): Promise<void>;
}
export class MongoEncryptedStorage implements DatabaseEncryptedStorage {
  constructor(options: {client: {startSession(): any; close(): Promise<any>}; db: {collection(name: string): any}; cursors: CursorConfiguration; maxRecords?: number; maxBytes?: number});
  initialize(): Promise<void>; createConversation(appId: string, conversationId: string): Promise<void>;
  save(access: TrustedStorageAccess, records: CiphertextRecord[], signal?: AbortSignal): Promise<{inserted: boolean}>;
  list(access: TrustedStorageAccess, query: HistoryQuery, signal?: AbortSignal): Promise<EncryptedHistoryPage>;
  delete(access: TrustedStorageAccess, signal?: AbortSignal): Promise<{deleted: boolean}>;
  deleteConversation(appId: string, conversationId: string, signal?: AbortSignal): Promise<void>; close(): Promise<void>;
}
export class EncryptedStorageService {
  constructor(options: {adapter: DatabaseEncryptedStorage; allowedOrigin: string; authenticate(request: Request): Promise<unknown> | unknown; authorize(principal: unknown, conversationId: string, action: 'read' | 'write' | 'delete', request: Request): Promise<TrustedStorageAccess>; audit?(event: Readonly<Record<string, unknown>>): void});
  handle(request: Request, action: 'save' | 'list' | 'delete'): Promise<Response>;
}
