/**
 * Whop OAuth + membership checks for developer login (scaffold).
 *
 * Flow: /api/auth/whop/login redirects the developer to Whop's hosted sign-in;
 * Whop redirects back to /api/auth/whop/callback?code=..., which exchanges the
 * code for an access token, reads the user's email, and checks that they hold a
 * valid membership. Only then is a signed session issued. This makes login and
 * the paywall the same gate — no separate password store on our side.
 *
 * Env:
 *   WHOP_CLIENT_ID       — OAuth app client id
 *   WHOP_CLIENT_SECRET   — OAuth app client secret
 *   WHOP_OAUTH_REDIRECT  — optional absolute callback URL (else derived from host)
 *   WHOP_API_BASE        — optional, defaults to https://api.whop.com
 *   WHOP_OAUTH_SCOPE     — optional, defaults to a read scope
 *   WHOP_API_KEY         — optional, enables server-side membership verification
 *
 * NOTE (scaffold): endpoint paths and JSON field names follow current Whop docs
 * (https://docs.whop.com/developer/guides/oauth) but should be re-confirmed with
 * a live sandbox app before go-live, since they are the parts we cannot test
 * here without real credentials.
 */
const API_BASE = process.env.WHOP_API_BASE || 'https://api.whop.com';
const AUTHORIZE_URL = 'https://whop.com/oauth';

export function isOAuthConfigured() {
  return Boolean(process.env.WHOP_CLIENT_ID && process.env.WHOP_CLIENT_SECRET);
}

export function buildAuthorizeUrl(redirectUri, state) {
  const u = new URL(AUTHORIZE_URL);
  u.searchParams.set('client_id', process.env.WHOP_CLIENT_ID || '');
  u.searchParams.set('redirect_uri', redirectUri);
  u.searchParams.set('response_type', 'code');
  u.searchParams.set('scope', process.env.WHOP_OAUTH_SCOPE || 'user:read');
  if (state) u.searchParams.set('state', state);
  return u.toString();
}

export async function exchangeCode(code, redirectUri) {
  const res = await fetch(`${API_BASE}/api/v5/oauth/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      grant_type: 'authorization_code',
      code,
      client_id: process.env.WHOP_CLIENT_ID,
      client_secret: process.env.WHOP_CLIENT_SECRET,
      redirect_uri: redirectUri,
    }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e = new Error(`Whop token exchange failed: ${json.error || res.status}`);
    e.raw = json;
    throw e;
  }
  return { accessToken: json.access_token || json.token || null };
}

export async function fetchUser(accessToken) {
  const res = await fetch(`${API_BASE}/api/v5/me`, {
    headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e = new Error(`Whop /me failed: ${res.status}`);
    e.raw = json;
    throw e;
  }
  const u = json.data || json;
  return { id: u.id || null, email: u.email || null, username: u.username || u.name || null };
}

/**
 * Does this user currently hold a valid membership? Prefers the access-token
 * scoped memberships list; returns false (fail closed) on any error.
 */
export async function fetchHasValidMembership(accessToken) {
  try {
    const res = await fetch(`${API_BASE}/api/v5/me/memberships`, {
      headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
    });
    if (!res.ok) return false;
    const json = await res.json().catch(() => ({}));
    const list = Array.isArray(json) ? json : json.data || json.memberships || [];
    return list.some((m) => {
      const status = (m.status || m.membership_status || '').toLowerCase();
      return m.valid === true || status === 'valid' || status === 'active' || status === 'completed';
    });
  } catch {
    return false;
  }
}
