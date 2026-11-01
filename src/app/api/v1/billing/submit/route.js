import { withStateErrors, isStateError } from '@/lib/server/stateResponse';
import { NextResponse } from 'next/server';
import { developerSession, sameOrigin } from '@/lib/server/developerSession';
import { submitPaymentProof, findManualOrder, publicManualOrder } from '@/lib/server/manualBilling';

export const dynamic = 'force-dynamic';
export const POST = withStateErrors(async (request) => {
  const session = (await developerSession(request));
  if (!session) return NextResponse.json({ error: 'Sign in required.' }, { status: 401 });
  if (!sameOrigin(request)) return NextResponse.json({ error: 'Invalid origin.' }, { status: 403 });
  try {
    if (!request.headers.get('content-type')?.startsWith('application/json')) return NextResponse.json({ error: 'Submit only your transaction ID. Uploads are not supported.' }, { status: 415 });
    const reader = request.body?.getReader(), chunks = []; let size = 0;
    if (!reader) throw new Error('A transaction ID is required.');
    while (true) {
      const chunk = await reader.read(); if (chunk.done) break;
      size += chunk.value.byteLength;
      if (size > 1024) { await reader.cancel(); return NextResponse.json({ error: 'Payment request is too large.' }, { status: 413 }); }
      chunks.push(Buffer.from(chunk.value));
    }
    const raw = Buffer.concat(chunks).toString('utf8');
    const body = JSON.parse(raw);
    if ('screenshot' in body || 'proof' in body) return NextResponse.json({ error: 'Uploads are not supported. Submit only your transaction ID.' }, { status: 400 });
    const orderId = String(body.orderId || '');
    const existing = (await findManualOrder(orderId));
    if (!existing || existing.phone !== session.phone) return NextResponse.json({ error: 'Order not found.' }, { status: 404 });
    const order = await submitPaymentProof({ phone: session.phone, orderId, transactionId: body.transactionId, name: session.name });
    return NextResponse.json({ success: true, order: publicManualOrder(order) }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    if (isStateError(error)) throw error;
    return NextResponse.json({ error: error.message }, { status: 400 });
  }
});
