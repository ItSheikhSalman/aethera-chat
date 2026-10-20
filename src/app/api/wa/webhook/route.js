import { NextResponse } from 'next/server';
import { getBotProvider } from '@/lib/bot/providers';
import { handleMessage } from '@/lib/bot/engine';

export const dynamic = 'force-dynamic';

// GET /api/wa/webhook — Meta Cloud API verification handshake.
export async function GET(request) {
  const provider = getBotProvider();
  const { searchParams } = new URL(request.url);
  const challenge = provider?.handleVerification?.({
    mode: searchParams.get('hub.mode'),
    token: searchParams.get('hub.verify_token'),
    challenge: searchParams.get('hub.challenge'),
  });
  if (challenge) return new NextResponse(challenge, { status: 200 });
  return new NextResponse('Forbidden', { status: 403 });
}

// POST /api/wa/webhook — inbound WhatsApp messages.
export async function POST(request) {
  const provider = getBotProvider();
  const raw = await request.text();

  // When an app secret is configured, reject payloads that fail Meta's
  // X-Hub-Signature-256 HMAC. If no secret is set we can't verify, so we accept
  // (documented) — set WHATSAPP_APP_SECRET in production to enforce this.
  if (provider?.verifySignature) {
    const sig = request.headers.get('x-hub-signature-256');
    const { configured, valid } = provider.verifySignature(raw, sig);
    if (configured && !valid) {
      return new NextResponse('invalid signature', { status: 401 });
    }
  }

  let body = {};
  try { body = JSON.parse(raw); } catch { body = {}; }

  const sentReplies = [];
  try {
    let messages = provider?.parseIncoming?.(body) || [];
    // Also accept direct Baileys / Yuxli format: { from, text, name }
    if (messages.length === 0 && (body.from || body.sender || body.text)) {
      messages = [{
        from: body.from || body.sender || '',
        text: body.text || body.message || '',
        name: body.name || 'Developer',
      }];
    }

    for (const m of messages) {
      if (!m.from || !m.text) continue;
      const replies = await handleMessage({
        providerId: provider?.providerId || 'whatsapp-cloud',
        from: m.from,
        text: m.text,
        name: m.name,
      });
      for (const r of replies) {
        sentReplies.push({ to: m.from, text: r });
        try {
          if (provider && provider.isConfigured?.()) {
            await provider.sendText(m.from, r);
          }
        } catch (e) {
          console.log('[wa] Meta send notice:', e.message);
        }
      }
    }
  } catch (err) {
    console.error('[wa webhook] processing error:', err.message);
  }
  // Return ok and replies for direct Baileys bridge or HTTP callers
  return NextResponse.json({ ok: true, replies: sentReplies });
}
