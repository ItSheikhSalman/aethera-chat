import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { readStore, writeStore, updateStore } from './store.js';
const scrypt = promisify(crypto.scrypt);
let passwordJobs = 0;
async function passwordDigest(password, salt) {
  if (passwordJobs >= 4) throw new Error('Room password verification is busy. Please retry shortly.');
  passwordJobs++;
  try { return await scrypt(password, salt, 32); }
  finally { passwordJobs--; }
}
const rooms = globalThis.__muvlkDirectory ||= new Map();
const attempts = globalThis.__muvlkRoomAttempts ||= new Map();
const limits = globalThis.__muvlkDirectoryLimits ||= new Map();
const EMPTY = { rooms: [] };
let imported = Boolean(globalThis.__muvlkEncryptedDirectoryMigrated);
function refreshRooms() {
  const data = readStore('rooms', EMPTY), now = Date.now();
  const live = data.rooms.filter(room => room.expiresAt > now);
  let changed = live.length !== data.rooms.length;
  if (!imported) {
    for (const room of rooms.values()) {
      if (room.expiresAt > now && !live.some(value => value.roomId === room.roomId)) { live.push(room); changed = true; }
    }
  }
  if (changed) writeStore('rooms', { rooms: live });
  imported = true; globalThis.__muvlkEncryptedDirectoryMigrated = true;
  rooms.clear();
  for (const room of live) rooms.set(room.roomId, room);
}
export function rateLimitRoom(key, limit = 30) {
  const now = Date.now();
  for (const [id, value] of limits) if (value.until <= now) limits.delete(id);
  const bucket = limits.get(key) || { count: 0, until: now + 60000 };
  if (++bucket.count > limit || limits.size > 20000) throw new Error('Too many requests. Please wait a minute.');
  limits.set(key, bucket);
}
function liveRoom(id) {
  refreshRooms();
  const room = rooms.get(String(id || '').trim().toUpperCase());
  if (!room || room.expiresAt <= Date.now()) { if (room) rooms.delete(room.roomId); return null; }
  return room;
}
export function publicRoom(id) {
  const room = liveRoom(id);
  if (!room) return null;
  return { roomId: room.roomId, title: room.title, hasPassword: Boolean(room.passwordHash), requiresApproval: room.requiresApproval, locked: room.locked, expiresAt: new Date(room.expiresAt).toISOString() };
}
export async function registerRoom({ title = 'Private room', password = '', requiresApproval = false, hostPub, expiresInMinutes = 240, customCode = '' }) {
  refreshRooms();
  for (const [id, value] of rooms) if (value.expiresAt <= Date.now()) rooms.delete(id);
  if (rooms.size >= 10000) throw new Error('Room capacity reached. Please try again later.');
  if (!/^[a-f0-9]{130}$/i.test(hostPub || '')) throw new Error('A valid host public key is required.');
  if (typeof password !== 'string' || password.length > 128) throw new Error('Password must be at most 128 characters.');
  if (customCode && !/^[A-Z0-9]{6}$/.test(customCode)) throw new Error('Room code must be six letters or numbers.');
  let roomId = customCode;
  if (roomId && liveRoom(roomId)) throw new Error('This room code is already in use.');
  if (!roomId) do { roomId = Array.from(crypto.randomBytes(6), n => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[n % 32]).join(''); } while (rooms.has(roomId));
  const salt = crypto.randomBytes(16).toString('hex');
  const room = { roomId, title: String(title).slice(0, 100), requiresApproval: Boolean(requiresApproval), hostPub, secret: crypto.randomBytes(32).toString('hex'), manageToken: crypto.randomBytes(32).toString('hex'), salt, passwordHash: password ? (await passwordDigest(password, salt)).toString('hex') : null, locked: false, expiresAt: Date.now() + Math.min(1440, Math.max(5, Number(expiresInMinutes) || 240)) * 60000 };
  if (liveRoom(roomId)) throw new Error('This room code is already in use.');
  await updateStore('rooms', EMPTY, data => {
    data.rooms = data.rooms.filter(value => value.expiresAt > Date.now());
    if (data.rooms.some(value => value.roomId === roomId)) throw new Error('This room code is already in use.');
    if (data.rooms.length >= 10000) throw new Error('Room capacity reached. Please try again later.');
    data.rooms.push(room);
  });
  return { ...publicRoom(roomId), secret: room.secret, hostPub: room.hostPub, manageToken: room.manageToken };
}
export async function joinDirectoryRoom({ roomId, password = '', client = 'local' }) {
  const room = liveRoom(roomId);
  if (!room) throw new Error('Room not found or expired. Check the code with your host.');
  if (room.locked) throw new Error('The host has locked this room.');
  const key = client + ':' + room.roomId;
  const now = Date.now();
  for (const [id, value] of attempts) if (value.until <= now) attempts.delete(id);
  if (!attempts.has(key) && attempts.size >= 20000) throw new Error('Room access is busy. Please retry shortly.');
  const entry = attempts.get(key) || { count: 0, until: now + 60000 };
  if (entry.count >= 5) throw new Error('Too many incorrect passwords. Try again in one minute.');
  if (room.passwordHash) {
    const expectedHash = room.passwordHash;
    if (typeof password !== 'string' || !password || password.length > 128) throw new Error('Enter the room password.');
    entry.count++; attempts.set(key, entry);
    const actual = await passwordDigest(password, room.salt);
    if (!crypto.timingSafeEqual(actual, Buffer.from(expectedHash, 'hex'))) throw new Error('Incorrect room password. Please try again.');
  }
  const current = liveRoom(roomId);
  if (!current || current.secret !== room.secret) throw new Error('Room not found or expired.');
  if (current.locked) throw new Error('The host has locked this room.');
  if (current.passwordHash !== room.passwordHash) throw new Error('Room access changed while checking your password. Please try again.');
  attempts.delete(key);
  return { ...publicRoom(room.roomId), secret: room.secret, hostPub: room.hostPub };
}
export async function manageDirectoryRoom(id, token, changes) {
  const room = liveRoom(id);
  if (!room || typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token) || !crypto.timingSafeEqual(Buffer.from(token), Buffer.from(room.manageToken))) throw new Error('Invalid room management credentials.');
  if (changes.end) return updateStore('rooms', EMPTY, data => {
    const current = data.rooms.find(value => value.roomId === room.roomId);
    if (!current || current.manageToken !== token) throw new Error('Invalid room management credentials.');
    data.rooms = data.rooms.filter(value => value !== current);
    rooms.delete(room.roomId);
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
  return publicRoom(room.roomId);
}
