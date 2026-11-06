'use client';

export default function OwnerConnection({ view, busy, waking, remaining, onConnect, onCancel, onWake }) {
  const status = view?.status || {}, active = status.connection === 'connected';
  const pending = ['queued', 'delivered'].includes(view?.command?.state);
  const qr = remaining > 0 && status.qr;
  const pairing = status.connection === 'pairing', connecting = status.connection === 'connecting';
  const ready = Boolean(view?.controlsEnabled && view?.config && view?.workerOnline);
  let message = 'Preparing your private connection. Your saved administrator stays in control.';
  if (view && !view.controlsEnabled) message = 'Connection setup is pending on the server. Your owner account is ready.';
  else if (view && !view.config) message = 'Save your WhatsApp number once in Bot settings. It will also be your administrator number.';
  else if (view && !view.workerOnline) message = 'The connection service is unavailable. You can request a wake-up below.';
  else if (status.error === 'DATABASE_UNAVAILABLE') message = 'The saved database connection needs attention. Check the server database settings.';
  else if (status.error === 'STATE_UNAVAILABLE') message = 'The saved WhatsApp session is unavailable. Check the server storage before reconnecting.';
  else if (status.error === 'IDENTITY_MISMATCH') message = 'Scan with the WhatsApp number saved in Bot settings. This account does not match it.';
  else if (status.error === 'PAIRING_EXPIRED') message = 'The QR expired. Press Connect WhatsApp to try again.';
  else if (status.bridge === 'mismatch' || status.error === 'BRIDGE_CONFIGURATION_MISMATCH') message = 'The website and WhatsApp worker could not verify their connection. Their bridge secret must match.';
  else if (status.error === 'WHATSAPP_CONNECTION_FAILED') message = 'WhatsApp has not returned a QR. The worker is retrying; you can cancel and connect again.';
  else if (view?.command?.state === 'blocked' || view?.command?.state === 'expired') message = 'The connection request did not complete. Press Connect WhatsApp to try again.';
  else if (status.error && status.error !== 'CONFIGURATION_REQUIRED') message = 'The connection could not start. Check Bot settings and try again.';
  else if (connecting) message = 'Connecting to WhatsApp. OTP and plan replies start automatically when ready.';
  else if (ready) message = 'Press Connect WhatsApp and scan with your phone. The same number handles OTP and plan approvals.';
  return <section className="ow-card ow-connect" aria-label="WhatsApp connection">
    <div className="ow-connect-copy"><span className="ow-card-kicker">YOUR WHATSAPP BOT</span>
      <h2>{active ? 'Your bot is connected' : qr ? 'Scan to connect' : pending || connecting ? 'Connecting your WhatsApp bot' : 'Connect your WhatsApp bot'}</h2>
      <p className="ow-muted">{active ? 'Developers can send otp or login. For the same bot/admin number, plan requests arrive in Message yourself.' : qr ? 'On your phone, open WhatsApp > Linked Devices > Link a device.' : message}</p>
      <ol className="ow-simple-steps"><li><strong>Developer login</strong><span>Developers send <code>otp</code> or <code>login</code> to your number, then enter the reply on the website.</span></li><li><strong>Plan requests</strong><span>Plan requests arrive in your administrator chat: Message yourself when using one number.</span></li><li><strong>Approve a plan</strong><span>Confirm the payment, then reply <code>done</code> to that request. The developer receives activation confirmation.</span></li></ol>
    </div>
    <div className="ow-connect-action">
      {qr ? <><img src={qr} alt="Private WhatsApp Linked Devices QR" width="260" height="260"/><p className="ow-help">This private QR expires in {remaining}s.</p></> : <><div className="ow-connect-symbol" aria-hidden="true">W</div><p className="ow-help">{active ? 'Connected' : pending || connecting ? 'Connecting. Please wait...' : 'Scan with the WhatsApp number saved in Bot settings.'}</p><button className="ow-button ow-primary" disabled={busy || !ready || active || pending || pairing || connecting} onClick={onConnect}>{pending || connecting ? 'Connecting...' : status.registered ? 'Reconnect WhatsApp' : 'Connect WhatsApp'}</button></>}
      {(pairing || connecting || remaining > 0) && <button className="ow-link" disabled={busy || pending} onClick={onCancel}>Cancel pairing</button>}
      {view?.controlsEnabled && !view.workerOnline && <button className="ow-link" disabled={busy || waking} onClick={onWake}>{waking ? 'Waking connection service...' : 'Wake connection service'}</button>}
    </div>
  </section>;
}
