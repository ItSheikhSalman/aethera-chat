import { portalRequest } from '@/lib/server/portalHttp';
export const GET = request => portalRequest(request, 'session');
