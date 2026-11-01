import { verifySession, SESSION_COOKIE } from './session.js';
export async function developerSession(request) {
  try {
    const session = (await verifySession(request.cookies.get(SESSION_COOKIE)?.value));
    return session?.authMethod === 'whatsapp' && session.phone && session.email === session.phone + '@whatsapp.muvlk.io' ? session : null;
  } catch (error) { if (error?.name === 'StateUnavailable') throw error; return null; }
}
export function requestOrigin(request) {
    const url = new URL(request.url);
    // Next's internal request URL can use localhost behind a custom server.
    // Browser Origin must match the actual Host it requested.
    let host = request.headers.get('host') || url.host, protocol = url.protocol;
    if (process.env.TRUST_PROXY === '1') {
      host = request.headers.get('x-forwarded-host')?.split(',')[0].trim() || host;
      const forwarded = request.headers.get('x-forwarded-proto')?.split(',')[0].trim();
      if (forwarded === 'http' || forwarded === 'https') protocol = forwarded + ':';
    }
    if (host.length > 260 || !/^(?:[a-z0-9.-]+|\[[a-f0-9:]+\])(?::\d{1,5})?$/i.test(host)) throw new Error('Invalid request host.');
    const parsed = new URL(protocol + '//' + host);
    if (parsed.username || parsed.password || parsed.pathname !== '/' || parsed.search || parsed.hash || parsed.host.toLowerCase() !== host.toLowerCase()) throw new Error('Invalid request host.');
    return parsed.origin;
}
export function sameOrigin(request) {
  const fetchSite = request.headers.get('sec-fetch-site');
  if (fetchSite === 'cross-site') return false;
  const origin = request.headers.get('origin');
  if (!origin) return !fetchSite || fetchSite === 'same-origin';
  try {
    return new URL(origin).origin === requestOrigin(request);
  } catch { return false; }
}
