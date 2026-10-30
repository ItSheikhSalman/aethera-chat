const PREFIX = 'muvlk-private-v1:';
const BLOCK_BYTES = 512;
const MAX_BYTES = 256 * 1024;
const encoder = new TextEncoder(), decoder = new TextDecoder('utf-8', { fatal: true });

// Padding hides exact text length. The ratchet authenticates the entire frame.
export function encodePrivatePayload(data, kind = 'chat') {
  if (!['chat', 'control'].includes(kind)) throw new Error('Invalid private payload kind.');
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Invalid private payload data.');
  const body = encoder.encode(JSON.stringify({ kind, data }));
  if (body.length > MAX_BYTES - 4) {
    body.fill(0);
    throw new Error('Private payload is too large.');
  }
  const frame = new Uint8Array(Math.ceil((body.length + 4) / BLOCK_BYTES) * BLOCK_BYTES);
  for (let i = 0; i < frame.length; i += 65536) crypto.getRandomValues(frame.subarray(i, i + 65536));
  new DataView(frame.buffer).setUint32(0, body.length, false);
  frame.set(body, 4);
  let binary = '';
  for (let i = 0; i < frame.length; i += 32768) {
    binary += String.fromCharCode(...frame.subarray(i, i + 32768));
  }
  body.fill(0); frame.fill(0);
  return PREFIX + btoa(binary);
}

export function decodePrivatePayload(text) {
  if (typeof text !== 'string' || !text.startsWith(PREFIX) || text.length > PREFIX.length + Math.ceil(MAX_BYTES / 3) * 4) throw new Error('Invalid private payload.');
  const encoded = text.slice(PREFIX.length), binary = atob(encoded);
  if (btoa(binary) !== encoded || !binary.length || binary.length % BLOCK_BYTES || binary.length > MAX_BYTES) throw new Error('Invalid private frame.');
  const frame = Uint8Array.from(binary, character => character.charCodeAt(0));
  try {
    const size = new DataView(frame.buffer).getUint32(0, false);
    if (size > frame.length - 4 || Math.ceil((size + 4) / BLOCK_BYTES) * BLOCK_BYTES !== frame.length) throw new Error('Invalid private frame size.');
    const payload = JSON.parse(decoder.decode(frame.subarray(4, 4 + size)));
    if (!payload || !['chat', 'control'].includes(payload.kind) || !payload.data || typeof payload.data !== 'object' || Array.isArray(payload.data)) throw new Error('Invalid private payload data.');
    return payload;
  } finally { frame.fill(0); }
}
