import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import { promisify } from 'node:util';

async function secretPrompt() {
  if (!process.stdin.isTTY) throw new Error('Run this command in an interactive terminal, or set MUVLK_ADMIN_PASSWORD privately.');
  process.stdout.write('Admin password (at least 8 characters): ');
  process.stdin.setRawMode(true); process.stdin.resume(); process.stdin.setEncoding('utf8');
  return new Promise((resolve, reject) => {
    let value = '';
    const onData = chunk => {
      for (const ch of chunk) {
        if (ch === '\u0003') { cleanup(); reject(new Error('Cancelled.')); return; }
        if (ch === '\r' || ch === '\n') { cleanup(); resolve(value); return; }
        if (ch === '\u007f' || ch === '\b') value = value.slice(0, -1);
        else if (ch >= ' ' && value.length < 128) value += ch;
      }
    };
    function cleanup() { process.stdin.off('data', onData); process.stdin.setRawMode(false); process.stdin.pause(); process.stdout.write('\n'); }
    process.stdin.on('data', onData);
  });
}
try {
  const password = process.env.MUVLK_ADMIN_PASSWORD || await secretPrompt();
  if (password.length < 8 || password.length > 128) throw new Error('Use 8 to 128 characters.');
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = await promisify(crypto.scrypt)(password, salt, 64, { N: 16384, r: 8, p: 1 });
  const encoded = `scrypt:${salt}:${derived.toString('hex')}`;
  let local = ''; try { local = await fs.readFile('.env.local', 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  const line = `MUVLK_ADMIN_PASSWORD_HASH='${encoded}'`;
  local = /^MUVLK_ADMIN_PASSWORD_HASH=.*$/m.test(local) ? local.replace(/^MUVLK_ADMIN_PASSWORD_HASH=.*$/m, line) : local + '\n' + line + '\n';
  await fs.writeFile('.env.local', local, { mode: 0o600 });
  console.log('Admin password hash saved to ignored .env.local. Keep it server-side. Supabase connection settings are unchanged.');
} catch (error) { console.error(error.message); process.exitCode = 1; }
