import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

async function refused(script, environment) {
  const child = spawn(process.execPath, [fileURLToPath(new URL('../../' + script, import.meta.url))], { env: { ...process.env, ...environment }, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  let output = ''; for (const stream of [child.stdout, child.stderr]) stream.on('data', data => { output += data; });
  const timeout = setTimeout(() => child.kill(), 5000);
  const code = await new Promise((resolve, reject) => { child.once('error', reject); child.once('exit', resolve); });
  clearTimeout(timeout); assert.equal(code, 1); assert.match(output, /Startup refused/); assert(!output.includes('Listening'));
}
test('Production standalone bot refuses ephemeral/unverified state before listening', async () => {
  const environment = { NODE_ENV: 'production', RENDER: 'true', MUVLK_BOT_ENABLED: '1', MUVLK_BOT_STATE_DIR: '', MUVLK_BOT_STORAGE_POLICY: '', WHATSAPP_STATE_SECRET: 'DO-NOT-PRINT-THIS' };
  await refused('services/whatsapp-bot/server.mjs', environment);
});

for (const [enabled,policy,owner='0'] of [['0',''], ['1',''], ['false','supabase-postgres-v1','false'], ['0','supabase-postgres-v1','1']]) test('Actual combined command serves signaling with bot enabled=' + enabled + ', owner control=' + owner + ' and unavailable ' + (policy || 'local') + ' state', async () => {
  const child = spawn(process.execPath, ['--max-old-space-size=192', fileURLToPath(new URL('./combined.mjs', import.meta.url))], {
    env: { ...process.env, NODE_ENV:'production', RENDER:'true', PORT:'0', SIGNALING_HOST:'127.0.0.1', MUVLK_BOT_ENABLED:enabled,
      MUVLK_BOT_OWNER_CONTROL_ENABLED:owner, MUVLK_OWNER_CONTROL_SECRET:'', WHATSAPP_BRIDGE_SECRET:'',
      MUVLK_BOT_STATE_DIR:'', MUVLK_BOT_STORAGE_POLICY:policy, ALLOWED_ORIGINS:'https://muvlk.vercel.app', MUVLK_INTEGRATION_ENABLED:'0',
      WHATSAPP_STATE_SECRET:'SYNTHETIC_NEVER_PRINT_THIS' }, windowsHide:true, stdio:['ignore','pipe','pipe'],
  });
  let output='', timer;
  const exited = new Promise(resolve => child.once('exit',resolve));
  try {
    const base = await new Promise((resolve,reject) => {
      timer=setTimeout(() => reject(new Error('Combined listener timeout')),10000);
      child.once('error',reject);
      child.stdout.on('data',data => { output+=data; const match=output.match(/Listening on 127\.0\.0\.1:(\d+)/); if(match)resolve('http://127.0.0.1:'+match[1]); });
      child.stderr.on('data',data => { output+=data; });
    });
    clearTimeout(timer);
    assert.equal((await fetch(base+'/healthz')).status,200);
    assert.deepEqual(await (await fetch(base+'/health')).json(),{status:'ok'});
    {
      const until=Date.now()+5000;
      while(!output.includes('Private bot unavailable')) { if(Date.now()>until)assert.fail('Worker refusal not observed'); await new Promise(resolve=>setTimeout(resolve,20)); }
      assert.equal((await fetch(base+'/healthz')).status,200);
    }
    for(const route of ['/bot','/owner','/api/owner/status','/api/owner/worker'])assert.equal((await fetch(base+route)).status,404);
    assert(!output.includes('SYNTHETIC_NEVER_PRINT_THIS'));
  } finally { clearTimeout(timer); child.kill(); await exited; }
});
