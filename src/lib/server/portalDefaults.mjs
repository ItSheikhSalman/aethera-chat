export const SCOPES = ['account:read', 'rooms:create', 'rooms:read', 'rooms:delete'];

export function ensurePortal(data) {
  data.portal ||= {
    version: 1, users: [], keys: [], applications: [], requests: [], sessions: {}, limits: {}, audit: [],
    plans: [
      { id: 'developer', name: 'Developer', description: 'For building and testing integrations', price: 19, currency: 'USD', interval: 'month', apiKeyQuota: 5, rateLimit: 60, scopes: [...SCOPES], active: true },
      { id: 'business', name: 'Business', description: 'For production workloads and teams', price: 99, currency: 'USD', interval: 'month', apiKeyQuota: 50, rateLimit: 300, scopes: [...SCOPES], active: true },
    ],
  };
  data.portal.applications ||= [];
  return data.portal;
}

// Operator-only setup persists the initial hash inside the encrypted billing record.
// Rerunning setup must never replace credentials changed from the admin panel.
export function bootstrapAdministrator(data, encoded) {
  if (!/^scrypt[:$][a-f0-9]{32}[:$][a-f0-9]{128}$/.test(encoded || '')) throw new Error('A valid administrator password hash is required.');
  const existing = data.portal?.adminPasswordHash;
  if (existing) return false;
  ensurePortal(data).adminPasswordHash = encoded;
  return true;
}
