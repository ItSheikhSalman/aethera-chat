import { forwardIntegration } from '@/lib/server/integrationProxy';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const GET = forwardIntegration;
export const POST = forwardIntegration;
export const DELETE = forwardIntegration;
export const PUT = forwardIntegration;
export const PATCH = forwardIntegration;
export const OPTIONS = forwardIntegration;
