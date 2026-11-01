import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Authorization, Enrollment, SessionSnapshot, HistoryAuthorizationV1 } from '@muvlk/sdk';
import type { Launch } from '../dist/types/protocol.js';
export interface IsolatedClaims {
  appId: string; accountId: string; participantId: string; deviceId: string;
  conversationId: string; sessionId: string; sessionExpiresAt: number;
  parentOrigin: string; mode: 'ephemeral' | 'local'; label: string;
}
export interface IsolatedServiceOptions {
  publicOrigin: string; parentOrigins: string[]; signalingUrl: string;
  allowLoopback?: boolean; trustProxy?: boolean; iceServers?: RTCIceServer[]; iceTransportPolicy?: RTCIceTransportPolicy;
  authorizeLaunch(principal: unknown, request: unknown, signal: AbortSignal): Promise<IsolatedClaims>;
  authenticateFrame(request: IncomingMessage, signal: AbortSignal): Promise<{ accountId: string; subjectId: string } | undefined>;
  authorizeAccess(claims: Readonly<IsolatedClaims>, operation: string, principal: { accountId: string; subjectId: string }, signal: AbortSignal): Promise<boolean>;
  authorizeDevice(claims: Readonly<IsolatedClaims>, enrollment: Enrollment, signal: AbortSignal): Promise<Authorization>;
  fetchSession(claims: Readonly<IsolatedClaims>, signal: AbortSignal): Promise<SessionSnapshot>;
  historyAuthorization?(claims: Readonly<IsolatedClaims>, enrollment: Enrollment, signal: AbortSignal): Promise<HistoryAuthorizationV1>;
}
export declare function createIsolatedService(options: IsolatedServiceOptions): {
  handle(request: IncomingMessage, response: ServerResponse): Promise<void>;
  issueLaunch(principal: unknown, request: unknown): Promise<Launch>;
  close(): void;
};
