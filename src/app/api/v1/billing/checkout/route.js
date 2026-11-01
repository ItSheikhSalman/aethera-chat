import { withStateErrors, isStateError } from '@/lib/server/stateResponse';
import { NextResponse } from 'next/server';
import { developerSession, sameOrigin } from '@/lib/server/developerSession';
import { createManualOrder, publicManualOrder } from '@/lib/server/manualBilling';
import { privateJSON } from '@/lib/server/privateRequest';
export const POST = withStateErrors(async (request) => {
  const session = (await developerSession(request));
  if (!session || !sameOrigin(request)) return NextResponse.json({ error: 'Sign in with WhatsApp to choose a plan.' }, { status: 401 });
  try {
    const { planId, interval, methodId } = await privateJSON(request, 1024);
    const order = await createManualOrder({ phone: session.phone, name: session.name, planId, interval, methodId });
    return NextResponse.json({ order: publicManualOrder(order), paymentUrl: '/checkout/' + order.orderId }, { status: 201, headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    if (isStateError(error)) throw error;
    return NextResponse.json({ error: error.message }, { status: 400 });
  }
});
