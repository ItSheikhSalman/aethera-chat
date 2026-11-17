'use client';

import { useState, useEffect, useRef } from 'react';
import QRCode from 'qrcode';
import ProductIcon from './ProductIcon';

export default function QRCodeModal({ isOpen, onClose, roomId, secret = '' }) {
  const dialog = useRef(null);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://muvlk.vercel.app';
  const inviteUrl = secret ? origin + '/j/' + roomId + '#' + secret : origin + '/j/' + roomId;

  useEffect(() => {
    const element = dialog.current;
    if (isOpen && !element.open) element.showModal();
    if (!isOpen && element.open) element.close();
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || !roomId) return;
    let active = true;
    setQrDataUrl(''); setNotice(''); setError('');
    // Keep the invitation fragment in the QR; it never goes to the server.
    QRCode.toDataURL(inviteUrl, { width: 320, margin: 2, color: { dark: '#232321', light: '#ffffff' }, errorCorrectionLevel: 'H' })
      .then(value => { if (active) setQrDataUrl(value); })
      .catch(() => { if (active) setError('Could not generate the QR code. You can still copy the invite link.'); });
    return () => { active = false; };
  }, [isOpen, roomId, inviteUrl]);

  async function copy(value, message) {
    try { await navigator.clipboard.writeText(value); setNotice(message); setError(''); }
    catch { setError('Clipboard access is unavailable. Select and copy the invite link below.'); }
  }

  return <dialog ref={dialog} className="qr-dialog" aria-labelledby="qr-title" onCancel={onClose} onClick={event => {
    const bounds = event.currentTarget.getBoundingClientRect();
    if (event.target === event.currentTarget && (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom)) onClose();
  }}>
    <header><span className="qr-symbol"><ProductIcon name="grid" size={20} /></span><button type="button" className="btn-icon" aria-label="Close invite" onClick={onClose}><ProductIcon name="close" /></button></header>
    <h2 id="qr-title">Bring someone into the room</h2>
    <p>Scan the code or share a private invite link.</p>
    <div className="qr-image">{qrDataUrl ? <img src={qrDataUrl} alt={'Invite QR code for room ' + roomId} width="240" height="240" /> : <span role="status">{error ? 'QR code unavailable' : 'Generating QR code...'}</span>}</div>
    <div className="qr-room-code"><div><span>Room code</span><strong>{roomId}</strong></div><button type="button" className="product-button secondary" onClick={() => void copy(roomId, 'Room code copied')}><ProductIcon name="copy" size={16} />Copy</button></div>
    <label className="qr-link-label" htmlFor="qr-invite-link">Invite link</label><input id="qr-invite-link" className="input-field" value={inviteUrl} readOnly onFocus={event => event.target.select()} />
    <button type="button" className="product-button qr-copy-link" onClick={() => void copy(inviteUrl, 'Invite link copied')}><ProductIcon name="copy" size={16} />Copy invite link</button>
    {notice && <p className="qr-notice" role="status">{notice}</p>}{error && <p className="qr-error" role="alert">{error}</p>}
    <p className="qr-assurance"><ProductIcon name="lock" size={14} />Share this invitation with people you trust.</p>
  </dialog>;
}
