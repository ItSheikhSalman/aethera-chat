import { ownerRequest } from '../../../../lib/server/ownerControl.js';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function GET(request, context) { return ownerRequest(request, (await context.params).operation); }
export async function POST(request, context) { return ownerRequest(request, (await context.params).operation); }
