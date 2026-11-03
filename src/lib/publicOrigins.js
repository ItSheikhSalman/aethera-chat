export const WEBSITE_ORIGIN = 'https://muvlk.vercel.app';
export const SIGNALING_HTTP_ORIGIN = 'https://muvlk.onrender.com';
export const SIGNALING_WEBSOCKET_URL = 'wss://muvlk.onrender.com/v1';

export function resolveSignalingUrl(configured, page, environment) {
  if (configured) return configured;
  if (page && ['localhost', '127.0.0.1', '[::1]'].includes(page.hostname)) {
    return `${page.protocol === 'https:' ? 'wss:' : 'ws:'}//${page.hostname}:8080/v1`;
  }
  // Local Development: headless test clients can use the isolated local service.
  if (!page && environment !== 'production') return 'ws://localhost:8080/v1';
  return SIGNALING_WEBSOCKET_URL;
}
