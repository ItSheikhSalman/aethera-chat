import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { readStore, updateStore } from './sharedStore.js';
const scrypt = promisify(crypto.scrypt);
let passwordJobs = 0;
async function passwordDigest(password, salt) {
  if (passwordJobs >= 4) throw new Error('Room password verification is busy. Please retry shortly.');
  passwordJobs++;
  try { return await scrypt(password, salt, 32); }
  finally { passwordJobs--; }
}
const EMPTY = { rooms: [] };
const LIMITS = { attempts: {}, limits: {} };
export async function rateLimitRoom(key, limit = 30) {
  const allowed = await updateStore('room_limits', LIMITS, state => {
    const now = Date.now();
    for (const [id, value] of Object.entries(state.limits)) if (value.until <= now) delete state.limits[id];
    const id = crypto.createHash('sha256').update(key).digest('hex');
    if (!state.limits[id] && Object.keys(state.limits).length >= 20000) return false;
    const bucket = state.limits[id] ||= { count: 0, until: now + 60000 };
    return ++bucket.count <= limit;
  });
  if (!allowed) throw new Error('Too many requests. Please wait a minute.');
}
async function liveRoom(id) {
  const data = await readStore('rooms', EMPTY);
  if (data.rooms.some(room => room.expiresAt <= Date.now())) {
    await updateStore('rooms', EMPTY, current => { current.rooms = current.rooms.filter(room => room.expiresAt > Date.now()); });
  }
  return data.rooms.find(room => room.roomId === String(id || '').trim().toUpperCase() && room.expiresAt > Date.now()) || null;
}
function publicView(room) {
  return { roomId: room.roomId, title: room.title, hasPassword: Boolean(room.passwordHash), requiresApproval: room.requiresApproval, locked: room.locked, expiresAt: new Date(room.expiresAt).toISOString() };
}
export async function publicRoom(id) {
  const room = (await liveRoom(id));
  return room ? publicView(room) : null;
}
export async function registerRoom({ title = 'Private room', password = '', requiresApproval = false, hostPub, expiresInMinutes = 240, customCode = '' }) {
  if (!/^[a-f0-9]{130}$/i.test(hostPub || '')) throw new Error('A valid host public key is required.');
  if (typeof password !== 'string' || password.length > 128) throw new Error('Password must be at most 128 characters.');
  if (customCode && !/^[A-Z0-9]{6}$/.test(customCode)) throw new Error('Room code must be six letters or numbers.');
  let roomId = customCode;
  if (roomId && (await liveRoom(roomId))) throw new Error('This room code is already in use.');
  if (!roomId) do { roomId = Array.from(crypto.randomBytes(6), n => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[n % 32]).join(''); } while (await liveRoom(roomId));
  const salt = crypto.randomBytes(16).toString('hex');
  const room = { roomId, title: String(title).slice(0, 100), requiresApproval: Boolean(requiresApproval), hostPub, secret: crypto.randomBytes(32).toString('hex'), manageToken: crypto.randomBytes(32).toString('hex'), salt, passwordHash: password ? (await passwordDigest(password, salt)).toString('hex') : null, locked: false, expiresAt: Date.now() + Math.min(1440, Math.max(5, Number(expiresInMinutes) || 240)) * 60000 };
  if ((await liveRoom(roomId))) throw new Error('This room code is already in use.');
  await updateStore('rooms', EMPTY, data => {
    data.rooms = data.rooms.filter(value => value.expiresAt > Date.now());
    if (data.rooms.some(value => value.roomId === roomId)) throw new Error('This room code is already in use.');
    if (data.rooms.length >= 10000) throw new Error('Room capacity reached. Please try again later.');
    data.rooms.push(room);
  });
  return { ...(await publicRoom(roomId)), secret: room.secret, hostPub: room.hostPub, manageToken: room.manageToken };
}
export async function joinDirectoryRoom({ roomId, password = '', client = 'local' }) {
  const room = (await liveRoom(roomId));
  if (!room) throw new Error('Room not found or expired. Check the code with your host.');
  if (room.locked) throw new Error('The host has locked this room.');
  // Rooms without a password have nothing to guess, so the per-room attempt
  // counter (two extra database transactions and two extra reads) only made
  // joining slow. The route-level request limit still applies.
  if (!room.passwordHash) return { ...publicView(room), secret: room.secret, hostPub: room.hostPub };
  const key = crypto.createHash('sha256').update(client + ':' + room.roomId).digest('hex');
  const allowed = await updateStore('room_limits', LIMITS, state => {
    const now = Date.now();
    for (const [id, value] of Object.entries(state.attempts)) if (value.until <= now) delete state.attempts[id];
    if (!state.attempts[key] && Object.keys(state.attempts).length >= 20000) return false;
    const entry = state.attempts[key] ||= { count: 0, until: now + 60000 };
    return ++entry.count <= 5;
  });
  if (!allowed) throw new Error('Too many incorrect passwords. Try again in one minute.');
  if (room.passwordHash) {
    const expectedHash = room.passwordHash;
    if (typeof password !== 'string' || !password || password.length > 128) throw new Error('Enter the room password.');
    const actual = await passwordDigest(password, room.salt);
    if (!crypto.timingSafeEqual(actual, Buffer.from(expectedHash, 'hex'))) throw new Error('Incorrect room password. Please try again.');
  }
  const current = (await liveRoom(roomId));
  if (!current || current.secret !== room.secret) throw new Error('Room not found or expired.');
  if (current.locked) throw new Error('The host has locked this room.');
  if (current.passwordHash !== room.passwordHash) throw new Error('Room access changed while checking your password. Please try again.');
  await updateStore('room_limits', LIMITS, state => { delete state.attempts[key]; });
  return { ...(await publicRoom(room.roomId)), secret: room.secret, hostPub: room.hostPub };
}
export async function manageDirectoryRoom(id, token, changes) {
  const room = (await liveRoom(id));
  if (!room || typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token) || !crypto.timingSafeEqual(Buffer.from(token), Buffer.from(room.manageToken))) throw new Error('Invalid room management credentials.');
  if (changes.end) return updateStore('rooms', EMPTY, data => {
    const current = data.rooms.find(value => value.roomId === room.roomId);
    if (!current || current.manageToken !== token) throw new Error('Invalid room management credentials.');
    data.rooms = data.rooms.filter(value => value !== current);
    return { ended: true };
  });
  let nextHash;
  if (Object.hasOwn(changes, 'password')) {
    if (typeof changes.password !== 'string' || changes.password.length > 128) throw new Error('Password must be at most 128 characters.');
    nextHash = changes.password ? (await passwordDigest(changes.password, room.salt)).toString('hex') : null;
  }
  await updateStore('rooms', EMPTY, data => {
    const current = data.rooms.find(value => value.roomId === room.roomId && value.expiresAt > Date.now());
    if (!current || current.manageToken !== token) throw new Error('Room expired while updating its access.');
    if (nextHash !== undefined) current.passwordHash = nextHash;
    if (typeof changes.requiresApproval === 'boolean') current.requiresApproval = changes.requiresApproval;
    if (typeof changes.locked === 'boolean') current.locked = changes.locked;
  });
  return (await publicRoom(room.roomId));
}
