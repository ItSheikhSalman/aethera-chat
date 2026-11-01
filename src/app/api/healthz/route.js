import { NextResponse } from 'next/server';
import { stateBackend } from '@/lib/server/sharedStore';
import { checkStateReadiness } from '@/lib/server/postgresState';

export const dynamic = 'force-dynamic';
let cached, pending;
// Only readiness is cached. Authentication and billing never use this cache.
export async function GET() {
  if (!cached || cached.until <= Date.now()) {
    pending ||= (async () => {
      let ready = false;
      try {
        const backend = stateBackend();
        if (backend === 'postgres') { await checkStateReadiness(); ready = true; }
        else ready = process.env.NODE_ENV !== 'production';
      } catch { /* The public response deliberately omits database diagnostics. */ }
      cached = { ready, until: Date.now() + 3000 };
    })().finally(() => { pending = null; });
    await pending;
  }
  return NextResponse.json({ status: cached.ready ? 'ready' : 'unavailable' }, { status: cached.ready ? 200 : 503, headers: { 'Cache-Control': 'no-store' } });
}
