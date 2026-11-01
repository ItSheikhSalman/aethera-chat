import { mountIsolated } from '/parent.js';
let handle, isolatedOrigin;
const label = document.querySelector('#status');
async function post(url, body) {
  const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!response.ok) throw new Error('Application authorization failed'); return response.json();
}
function action(id, fn) { document.querySelector(id).addEventListener('click', () => fn().catch(() => { label.textContent = 'Authorization failed. Check both logins and booking acceptance.'; })); }
action('#login', async () => {
  const user = await post('/demo/login', { role: document.querySelector('#role').value });
  isolatedOrigin = user.isolatedOrigin;
  document.querySelector('#muvlk-auth').href = user.isolatedOrigin + '/demo-auth'; label.textContent = 'Application login ready. Authenticate on Muvlk origin separately.';
});
action('#accept', async () => { await post('/demo/accept', {}); label.textContent = 'Booking accepted'; });
action('#open', async () => {
  handle?.close();
  const launch = await post('/demo/launch', { mode: document.querySelector('#mode').value });
  handle = mountIsolated({ container: document.querySelector('#mount'), isolatedOrigin, launch, onStatus: state => { label.textContent = state; } });
  handle.frame.width = '100%'; handle.frame.height = '740';
});
