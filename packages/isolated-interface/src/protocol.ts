export const PROTOCOL = 'muvlk-isolated-v1';
export const OPAQUE = /^[A-Za-z0-9_-]{43}$/;
export const STATUSES = ['ready', 'authorizing', 'connecting', 'joined', 'connected', 'disconnected', 'expired', 'revoked', 'closed', 'blocked'] as const;
export type IsolatedStatus = typeof STATUSES[number];
export type Command = 'ping' | 'status' | 'disconnect' | 'close';
export interface Launch {
  version: 1; frameUrl: string; parentOrigin: string; binding: string;
  sessionId: string; token: string; expiresAt: number;
}
export function exact(value: unknown, fields: string[]): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).length === fields.length && Object.keys(value).every(key => fields.includes(key));
}
export function origin(value: string): string {
  const url = new URL(value);
  if (url.origin !== value || !(url.protocol === 'https:' || (url.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)))) throw new Error('isolation_origin');
  return value;
}
export function opaque(): string {
  return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}
export function bounded(value: unknown): boolean {
  try { return JSON.stringify(value).length <= 1024; } catch { return false; }
}
