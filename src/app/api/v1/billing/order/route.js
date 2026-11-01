import { withStateErrors } from '@/lib/server/stateResponse';
import { NextResponse } from 'next/server';
import { developerSession } from '@/lib/server/developerSession';
import { findManualOrder, publicManualOrder } from '@/lib/server/manualBilling';
export const GET = withStateErrors(async (request) => {
  const session = (await developerSession(request));
  if (!session) return NextResponse.json({ error: 'Sign in required.' }, { status: 401 });
  const order = (await findManualOrder(new URL(request.url).searchParams.get('orderId')));
  if (!order || order.phone !== session.phone) return NextResponse.json({ error: 'Order not found.' }, { status: 404 });
  return NextResponse.json({ order: publicManualOrder(order) }, { headers: { 'Cache-Control': 'no-store' } });
});
