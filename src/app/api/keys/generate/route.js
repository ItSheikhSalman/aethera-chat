import { NextResponse } from 'next/server';
import { issueKey } from '@/lib/server/apiKeys';

// POST /api/keys/generate  { name, email }
// Legacy endpoint kept for the docs "live tester". Backed by the same hashed
// key store as /api/v1/keys (only a SHA-256 hash is persisted, never the key).
export async function POST(req) {
  try {
    const { name, email } = await req.json();
    if (!name || !email) {
      return NextResponse.json({ error: 'Name and email are required' }, { status: 400 });
    }
    const { raw } = await issueKey({ name, email, plan: 'community' });
    return NextResponse.json(
      { success: true, apiKey: raw, message: 'API key generated successfully' },
      { status: 201 }
    );
  } catch (error) {
    console.error('Error generating API key:', error);
    return NextResponse.json({ error: 'Failed to generate API key' }, { status: 500 });
  }
}
