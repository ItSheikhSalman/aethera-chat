'use client';

export default function OwnerConnection({ view, busy, remaining, onConnect, onCancel, onWake }) {
  const status = view?.status || {}, active = status.connection === 'connected';
  const pending = ['queued', 'delivered'].includes(view?.command?.state);
  const qr = remaining > 0 && status.qr;
  const pairing = status.connection === 'pairing';
  const ready = Boolean(view?.config && view?.workerOnline);
  let message = 'Preparing your private connection. Your saved administrator stays in control.';
  if (view && !view.controlsEnabled) message = 'Connection setup is pending on the server. Your owner account is ready.';
  else if (view && !view.config) message = 'Save your bot and administrator accounts once in Advanced settings.';
  else if (view && !view.workerOnline) message = 'The connection service is unavailable. You can request a wake-up below.';
  else if (status.error === 'RECOVERY_REQUIRED') message = 'A backup and restore check is still required before this connection can start.';
  else if (status.error === 'DATABASE_UNAVAILABLE') message = 'The bot database connection needs attention in Advanced settings.';
  else if (status.error && status.error !== 'CONFIGURATION_REQUIRED') message = 'The connection could not be verified. Review its status in Advanced settings.';
  else if (ready) message = 'Connect, verify your identity, then scan with the bot phone. Connection checks run automatically.';
  return <section className="ow-card ow-connect" aria-label="WhatsApp connection">
    <div className="ow-connect-copy"><span className="ow-card-kicker">YOUR WHATSAPP BOT</span>
      <h2>{active ? 'Your bot is connected' : qr ? 'Scan to connect' : pending ? 'Checking your connection' : 'Connect your WhatsApp bot'}</h2>
      <p className="ow-muted">{active ? 'Developers can send otp or login. Plan requests arrive in your administrator chat.' : qr ? 'On the dedicated bot phone, open WhatsApp > Linked Devices > Link a device.' : message}</p>
      <ol className="ow-simple-steps"><li><strong>Developer login</strong><span>Send <code>otp</code> or <code>login</code> to the bot, then enter the reply on the website.</span></li><li><strong>Plan requests</strong><span>Select a plan on the website or in WhatsApp. The bot notifies your administrator.</span></li><li><strong>Approve a plan</strong><span>Confirm the payment, then reply <code>done</code> to that request. The developer receives activation confirmation.</span></li></ol>
    </div>
    <div className="ow-connect-action">
      {qr ? <><img src={qr} alt="Private WhatsApp Linked Devices QR" width="260" height="260"/><p className="ow-help">This private QR expires in {remaining}s.</p></> : <><div className="ow-connect-symbol" aria-hidden="true">W</div><p className="ow-help">{active ? 'Connected' : pending ? 'Checking database, saved state and recovery...' : 'Use the separate bot account to scan.'}</p><button className="ow-button ow-primary" disabled={busy || !ready || active || pending || pairing} onClick={onConnect}>{pending ? 'Checking connection...' : status.registered ? 'Reconnect WhatsApp' : 'Connect WhatsApp'}</button></>}
      {pairing && <button className="ow-link" disabled={busy} onClick={onCancel}>Cancel pairing</button>}
      {view?.controlsEnabled && !view.workerOnline && <button className="ow-link" disabled={busy} onClick={onWake}>Wake connection service</button>}
    </div>
  </section>;
}
