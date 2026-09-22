import { NextResponse } from 'next/server';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

// Define path to the JSON file for API keys
const API_KEYS_FILE = path.join(process.cwd(), 'api_keys.json');

// Initialize the file if it doesn't exist
function initStore() {
  if (!fs.existsSync(API_KEYS_FILE)) {
    fs.writeFileSync(API_KEYS_FILE, JSON.stringify({ keys: {} }, null, 2));
  }
}

export async function POST(req) {
  try {
    initStore();
    const body = await req.json();
    const { name, email } = body;

    if (!name || !email) {
      return NextResponse.json({ error: 'Name and email are required' }, { status: 400 });
    }

    // Generate a secure API key
    const rawKey = crypto.randomBytes(32).toString('hex');
    const apiKey = `muvlk_sk_${rawKey}`;

    // Store it
    const data = JSON.parse(fs.readFileSync(API_KEYS_FILE, 'utf8'));
    
    // In a real app we'd hash the key before storing, but since this is file-based demo:
    data.keys[apiKey] = {
      name,
      email,
      createdAt: new Date().toISOString(),
      active: true,
      tier: 'developer'
    };

    fs.writeFileSync(API_KEYS_FILE, JSON.stringify(data, null, 2));

    return NextResponse.json({ success: true, apiKey, message: 'API key generated successfully' }, { status: 201 });
  } catch (error) {
    console.error('Error generating API key:', error);
    return NextResponse.json({ error: 'Failed to generate API key' }, { status: 500 });
  }
}
