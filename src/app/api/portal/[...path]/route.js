import { portalRequest } from '@/lib/server/portalHttp';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
async function handle(request, context) {
  const { path } = await context.params;
  return portalRequest(request, path.join('/'));
}
export { handle as GET, handle as POST, handle as PATCH, handle as DELETE };
