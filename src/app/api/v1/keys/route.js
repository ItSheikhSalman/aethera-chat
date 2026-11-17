import { portalRequest } from '@/lib/server/portalHttp';
export const GET = request => portalRequest(request, 'keys');
export const POST = request => portalRequest(request, 'keys');
export const DELETE = request => portalRequest(request, 'keys');
