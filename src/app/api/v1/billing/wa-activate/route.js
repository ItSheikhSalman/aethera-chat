import { NextResponse } from 'next/server';
export async function POST() {
  return NextResponse.json({ error: 'Direct activation is disabled. Submit payment proof to the WhatsApp bot for administrator review.' }, { status: 410 });
}
