import { portalRequest } from '@/lib/server/portalHttp';
export const POST = request => portalRequest(request, 'signup');
