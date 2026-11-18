import type { Authorization, Enrollment, ParticipantGrant, SessionSnapshot } from '../dist/types/index.js';
export class MuvlkControlError extends Error {
  constructor(code: string, message: string, status?: number, retryAfter?: number | null);
  code: string; status: number; retryAfter: number | null;
}
export class MuvlkServer {
  constructor(options: { appId: string; applicationSecret?: string; apiKey?: string; controlOrigin?: string; allowLocalDevelopment?: boolean; request?: typeof fetch });
  createSession(options?: { ttlSeconds?: number; maxParticipants?: number; idempotencyKey?: string; signal?: AbortSignal }): Promise<SessionSnapshot>;
  getSession(sessionId: string, options?: { signal?: AbortSignal }): Promise<SessionSnapshot>;
  authorizeDevice(sessionId: string, enrollment: Enrollment, options?: { ttlSeconds?: number; operations?: ParticipantGrant['operations']; signal?: AbortSignal }): Promise<Authorization>;
  revokeParticipant(sessionId: string, participantId: string, options?: { deviceId?: string; signal?: AbortSignal }): Promise<{ revoked: boolean }>;
  endSession(sessionId: string, options?: { signal?: AbortSignal }): Promise<{ sessionId: string; state: string }>;
}
