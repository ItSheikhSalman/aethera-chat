const $ = id => document.getElementById(id);
let configured = false;
let configuredNumber = '';
async function api(path, method = 'GET', body) {
  const response = await fetch('./api/' + path, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, ...(body ? { body: JSON.stringify(body) } : {}) });
  const data = await response.json();
  if (!response.ok) throw Object.assign(new Error(data.error || 'Request failed.'), { status: response.status });
  return data;
}
function notice(message, error = false) { $('notice').textContent = message; $('notice').hidden = false; $('notice').className = error ? 'error' : 'success'; }
function addMethod(method = {}) {
  const row = document.createElement('div'); row.className = 'method-row';
  for (const [key, label, placeholder] of [['id', 'Method ID', 'bank'], ['name', 'Name', 'Bank transfer'], ['instructions', 'Account and payment instructions', 'Account holder, account number and payment reference instructions']]) {
    const field = document.createElement('label'); field.textContent = label;
    const input = document.createElement(key === 'instructions' ? 'textarea' : 'input');
    input.dataset.field = key; input.placeholder = placeholder; input.value = method[key] || ''; input.required = true;
    input.maxLength = key === 'instructions' ? 2000 : key === 'name' ? 60 : 30; field.append(input); row.append(field);
  }
  const remove = document.createElement('button'); remove.type = 'button'; remove.className = 'remove-method'; remove.textContent = 'Remove'; remove.addEventListener('click', () => row.remove()); row.append(remove); $('methods').append(row);
}
async function refresh() {
  try {
    const data = await api('control');
    $('login').hidden = true; $('panel').hidden = false; $('logout').hidden = false;
    if (!configured) {
      $('bot-number').value = data.settings.botNumber; $('admins').value = data.settings.adminNumbers; $('public-url').value = data.settings.publicUrl; $('api-url').value = data.settings.apiUrl; $('auto-connect').checked = data.settings.autoConnect;
      $('methods').replaceChildren(); data.settings.paymentMethods.forEach(addMethod); configured = true;
      configuredNumber = data.settings.botNumber;
    }
    if (!$('bot-number').value || $('bot-number').value === configuredNumber) {
      configuredNumber = data.connected ? data.phone : data.settings.botNumber;
      $('bot-number').value = configuredNumber;
    }
    $('status').textContent = data.state; $('status').className = 'badge ' + (data.connected ? 'live' : '');
    $('connected-phone').textContent = data.connected ? '+' + data.phone : data.state === 'pairing' ? 'Scan to connect' : data.state === 'connecting' ? 'Requesting WhatsApp QR...' : 'Ready to connect';
    $('connection-help').textContent = data.connected ? 'WhatsApp is connected and ready to receive messages.' : data.state === 'connecting' ? 'Waiting for WhatsApp. The QR will appear here automatically.' : 'Click Connect, then scan the QR code from WhatsApp > Linked devices. Use Generate fresh QR if an old session will not reconnect.';
    $('qr-wrap').hidden = !data.qrImage; if (data.qrImage) $('qr').src = data.qrImage; else $('qr').removeAttribute('src');
    $('connection-error').hidden = !data.lastError; $('connection-error').textContent = data.lastError || '';
    $('connect').disabled = ['connected', 'connecting', 'pairing'].includes(data.state); $('disconnect').disabled = data.state === 'disconnected';
  } catch (error) {
    if (error.status === 401) { $('login').hidden = false; $('panel').hidden = true; $('logout').hidden = true; configured = false; }
    else notice(error.message, true);
  }
}
$('login-form').addEventListener('submit', async event => { event.preventDefault(); try { await api('login', 'POST', { password: $('password').value }); $('password').value = ''; $('notice').hidden = true; await refresh(); } catch (error) { notice(error.message, true); } });
$('settings-form').addEventListener('submit', async event => {
  event.preventDefault(); $('save').disabled = true;
  try {
    const paymentMethods = [...$('methods').children].map(row => Object.fromEntries([...row.querySelectorAll('[data-field]')].map(input => [input.dataset.field, input.value])));
    await api('config', 'PUT', { botNumber: $('bot-number').value, adminNumbers: $('admins').value, publicUrl: $('public-url').value, apiUrl: $('api-url').value, autoConnect: $('auto-connect').checked, paymentMethods });
    notice('Settings saved. Environment variables override these values if configured.');
  } catch (error) { notice(error.message, true); } finally { $('save').disabled = false; }
});
$('add-method').addEventListener('click', () => addMethod());
for (const action of ['connect', 'disconnect', 'relink']) $(action).addEventListener('click', async () => { $(action).disabled = true; try { await api(action, 'POST', {}); await refresh(); } catch (error) { notice(error.message, true); $(action).disabled = false; } finally { if (action === 'relink') $(action).disabled = false; } });
$('logout').addEventListener('click', async () => { try { await api('logout', 'POST', {}); await refresh(); } catch (error) { notice(error.message, true); } });
refresh(); setInterval(refresh, 1500);
