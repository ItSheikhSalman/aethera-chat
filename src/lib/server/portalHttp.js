import { NextResponse } from 'next/server.js';
import * as portal from './portal.mjs';
import { sameOrigin } from './developerSession.js';
import { privateJSON } from './privateRequest.js';

export async function portalRequest(request, operation) {
  const method = request.method;
  const admin = operation.startsWith('admin/');
  const cookie = admin ? portal.ADMIN_COOKIE : portal.PORTAL_COOKIE;
  const token = request.cookies.get(cookie)?.value;
  const headers = { 'Cache-Control': 'no-store, max-age=0' };
  const json = (data, status = 200) => NextResponse.json(data, { status, headers });
  try {
    if (method !== 'GET' && (!request.headers.get('origin') || !sameOrigin(request))) return json({ error: 'Invalid request origin.' }, 403);
    const ip = process.env.TRUST_PROXY === '1' ? (request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown') : 'local';
    const body = ['POST', 'PATCH'].includes(method) ? await privateJSON(request, 8192) : {};
    const id = new URL(request.url).searchParams.get('id');
    let data;
    let auth;
    if (operation === 'signup' && method === 'POST') auth = await portal.signup(body, ip);
    else if (operation === 'login' && method === 'POST') auth = await portal.login(body, ip);
    else if (operation === 'admin/login' && method === 'POST') auth = await portal.login(body, ip, true);
    else if (operation === 'session' && method === 'GET') data = await portal.getDashboard(token);
    else if (operation === 'admin/session' && method === 'GET') data = await portal.getAdminDashboard(token);
    else if ((operation === 'logout' || operation === 'admin/logout') && method === 'POST') data = await portal.logout(token, admin ? 'admin' : 'user');
    else if (operation === 'plans' && method === 'GET') data = { plans: await portal.publicPlans() };
    else if (operation === 'requests' && method === 'POST') data = await portal.requestPlan(token, body.planId);
    else if (operation === 'keys' && method === 'GET') { const d = await portal.getDashboard(token); data = { keys: d.keys, plan: d.user.planId, quota: d.user.accessActive ? d.user.plan.apiKeyQuota : 0, used: d.user.keyCount }; }
    else if ((operation === 'keys' || operation === 'admin/keys') && method === 'POST') data = await portal.issuePortalKey(token, body, admin);
    else if ((operation === 'keys/sdk' || operation === 'admin/keys/sdk') && method === 'POST') data = await portal.configureKeyApplication(token, id, body, admin);
    else if ((operation === 'keys/rotate' || operation === 'admin/keys/rotate') && method === 'POST') data = await portal.rotatePortalKey(token, id, admin);
    else if ((operation === 'keys' || operation === 'admin/keys') && method === 'DELETE') data = await portal.revokePortalKey(token, id, admin);
    else if (operation === 'applications' && method === 'GET') { const d = await portal.getDashboard(token); data = { applications: d.applications, sdkIntegration: d.sdkIntegration }; }
    else if ((operation === 'applications' || operation === 'admin/applications') && method === 'POST') data = await portal.createSdkApplication(token, body, admin);
    else if ((operation === 'applications' || operation === 'admin/applications') && method === 'PATCH') data = await portal.updateSdkApplication(token, id, body, admin);
    else if ((operation === 'applications/rotate' || operation === 'admin/applications/rotate') && method === 'POST') data = await portal.rotateSdkApplication(token, id, admin);
    else if ((operation === 'applications' || operation === 'admin/applications') && method === 'DELETE') data = await portal.revokeSdkApplication(token, id, admin);
    else if (operation === 'admin/users' && method === 'PATCH') data = await portal.updateUser(token, id, body);
    else if (operation === 'admin/users' && method === 'DELETE') data = await portal.deleteUser(token, id);
    else if (operation === 'admin/plans' && ['POST', 'PATCH'].includes(method)) data = await portal.savePlan(token, body);
    else if (operation === 'admin/plans' && method === 'DELETE') data = await portal.deletePlan(token, id);
    else if (operation === 'admin/requests' && method === 'PATCH') data = await portal.reviewRequest(token, id, body);
    else if ((operation === 'password' || operation === 'admin/password') && method === 'POST') data = await portal.changePassword(token, body, admin);
    else return json({ error: 'Endpoint not found.' }, 404);
    const response = json(auth ? auth.data : data, auth && operation === 'signup' ? 201 : 200);
    if (auth || operation.endsWith('logout') || operation.endsWith('password')) {
      const local = ['localhost', '127.0.0.1', '[::1]'].includes(new URL(request.url).hostname);
      response.cookies.set(cookie, auth?.token || '', { httpOnly: true, secure: process.env.NODE_ENV === 'production' && !local, sameSite: 'strict', path: '/', maxAge: auth ? (admin ? 8 * 3600 : 7 * 86400) : 0 });
    }
    return response;
  } catch (error) {
    if (error.name === 'StateUnavailable') return json({ error: 'Account storage is temporarily unavailable. Please retry shortly.' }, 503);
    if (error.status === 429) headers['Retry-After'] = '900';
    return json({ error: error.status ? error.message : 'The request could not be completed. Check the form and try again.' }, error.status || 400);
  }
}
