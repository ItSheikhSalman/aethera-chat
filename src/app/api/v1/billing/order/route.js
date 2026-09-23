import { NextResponse } from 'next/server';
import { getOrder, markPaid, setOrderStatus } from '@/lib/server/billing';
import { getProvider } from '@/lib/payments';

// GET /api/v1/billing/order?id=ORDERID — live order status
export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const id = searchParams.get('id');
  if (!id) return NextResponse.json({ error: 'id is required' }, { status: 400 });

  let order = getOrder(id);
  if (!order) return NextResponse.json({ error: 'Order not found' }, { status: 404 });

  // If still pending, ask the provider for the authoritative status.
  if (order.status === 'PENDING' && order.provider && order.provider !== 'none') {
    const provider = getProvider(order.provider);
    if (provider && provider.isConfigured()) {
      try {
        const data = await provider.queryOrder(order.orderId);
        const s = String(data.status || '').toUpperCase();
        if (s === 'PAID') {
          order = await markPaid(order.orderId, 'PAID');
        } else if (['CANCELED', 'EXPIRED', 'ERROR', 'REFUNDED'].includes(s)) {
          order = await setOrderStatus(order.orderId, s);
        }
      } catch (err) {
        console.error('[order] query failed:', err.message);
      }
    }
  }

  return NextResponse.json({
    orderId: order.orderId,
    planId: order.planId,
    amount: order.amount,
    currency: order.currency,
    status: order.status,
    provider: order.provider,
    createdAt: order.createdAt,
    paidAt: order.paidAt,
  }, { headers: { 'Cache-Control': 'no-store' } });
}
