'use client';

import { useState, useEffect } from 'react';
import QRCode from 'qrcode';
import { CloseIcon, CopyIcon, QrCodeIcon, ShieldCheckIcon } from './Icons';

export default function QRCodeModal({ isOpen, onClose, roomId, secret = '' }) {
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [copied, setCopied] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  // Route through the homepage join flow (so the scanner can enter a name) and carry
  // the invite secret in the #s= fragment. The secret is the room's canonical auth
  // material — without it a scanned link cannot authenticate and the guest is stopped
  // at the "invite link required" screen. A code-only /chat/ link never connects.
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://muvlk.vercel.app';
  const inviteUrl = secret
    ? `${origin}/?action=join&room=${roomId}#s=${encodeURIComponent(secret)}`
    : `${origin}/?action=join&room=${roomId}`;

  useEffect(() => {
    if (!roomId) return;
    QRCode.toDataURL(inviteUrl, {
      width: 320,
      margin: 2,
      color: {
        dark: '#000000',
        light: '#ffffff',
      },
      errorCorrectionLevel: 'H',
    })
      .then(url => setQrDataUrl(url))
      .catch(err => console.error('QR Code generation failed:', err));
  }, [roomId, inviteUrl]);

  if (!isOpen) return null;

  const handleCopyLink = () => {
    navigator.clipboard.writeText(inviteUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleCopyCode = () => {
    navigator.clipboard.writeText(roomId);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 10500,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'rgba(5, 5, 10, 0.82)',
        backdropFilter: 'blur(16px)',
        padding: '16px',
        animation: 'fadeIn 200ms ease-out',
      }}
      onClick={onClose}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '420px',
          background: 'linear-gradient(180deg, rgba(21, 21, 35, 0.95) 0%, rgba(13, 13, 22, 0.98) 100%)',
          borderRadius: '24px',
          border: '1px solid rgba(99, 102, 241, 0.25)',
          boxShadow: '0 24px 64px rgba(0, 0, 0, 0.7), 0 0 40px rgba(99, 102, 241, 0.15)',
          padding: '28px',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          position: 'relative',
          animation: 'slideUp 250ms cubic-bezier(0.16, 1, 0.3, 1)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Close Button */}
        <button
          onClick={onClose}
          style={{
            position: 'absolute',
            top: '20px',
            right: '20px',
            background: 'rgba(255, 255, 255, 0.05)',
            border: '1px solid rgba(255, 255, 255, 0.08)',
            borderRadius: '50%',
            width: '34px',
            height: '34px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#94a3b8',
            cursor: 'pointer',
            transition: 'all 150ms ease',
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.background = 'rgba(255, 255, 255, 0.12)';
            e.currentTarget.style.color = '#fff';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.background = 'rgba(255, 255, 255, 0.05)';
            e.currentTarget.style.color = '#94a3b8';
          }}
          title="Close"
        >
          <CloseIcon size={16} />
        </button>

        {/* Modal Header */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '6px' }}>
          <div
            style={{
              width: '38px',
              height: '38px',
              borderRadius: '12px',
              background: 'linear-gradient(135deg, rgba(99, 102, 241, 0.25), rgba(6, 182, 212, 0.25))',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#818cf8',
              border: '1px solid rgba(99, 102, 241, 0.3)',
            }}
          >
            <QrCodeIcon size={20} />
          </div>
          <div>
            <h3 style={{ fontSize: '18px', fontWeight: 700, color: '#f8fafc', letterSpacing: '-0.3px', margin: 0 }}>
              Scan to Join Room
            </h3>
          </div>
        </div>

        <p style={{ fontSize: '13px', color: '#94a3b8', textAlign: 'center', margin: '4px 0 20px', lineHeight: 1.4 }}>
          Scan this QR code with any mobile camera or scanner to enter directly without typing room code.
        </p>

        {/* QR Code Container */}
        <div
          style={{
            background: '#ffffff',
            padding: '16px',
            borderRadius: '20px',
            boxShadow: '0 12px 36px rgba(0, 0, 0, 0.4), 0 0 0 1px rgba(255, 255, 255, 0.1)',
            marginBottom: '20px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            minWidth: '240px',
            minHeight: '240px',
          }}
        >
          {qrDataUrl ? (
            <img
              src={qrDataUrl}
              alt={`QR Code for room ${roomId}`}
              style={{
                width: '240px',
                height: '240px',
                display: 'block',
                borderRadius: '8px',
              }}
            />
          ) : (
            <div style={{ width: '240px', height: '240px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#64748b' }}>
              Generating QR...
            </div>
          )}
        </div>

        {/* Room Code Badge */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            width: '100%',
            background: 'rgba(255, 255, 255, 0.03)',
            border: '1px solid rgba(255, 255, 255, 0.08)',
            borderRadius: '12px',
            padding: '10px 14px',
            marginBottom: '12px',
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <span style={{ fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.8px', color: '#64748b', fontWeight: 600 }}>
              Room Code
            </span>
            <span style={{ fontSize: '18px', fontWeight: 800, letterSpacing: '3px', color: '#f1f5f9', fontFamily: 'monospace' }}>
              {roomId}
            </span>
          </div>
          <button
            onClick={handleCopyCode}
            style={{
              background: copiedCode ? 'rgba(16, 185, 129, 0.15)' : 'rgba(99, 102, 241, 0.12)',
              border: `1px solid ${copiedCode ? 'rgba(16, 185, 129, 0.4)' : 'rgba(99, 102, 241, 0.3)'}`,
              color: copiedCode ? '#34d399' : '#a5b4fc',
              borderRadius: '8px',
              padding: '6px 12px',
              fontSize: '12px',
              fontWeight: 600,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              transition: 'all 150ms ease',
            }}
          >
            <CopyIcon size={13} />
            {copiedCode ? 'Copied!' : 'Copy'}
          </button>
        </div>

        {/* Direct Link Box */}
        <button
          onClick={handleCopyLink}
          style={{
            width: '100%',
            background: copied
              ? 'linear-gradient(135deg, #059669 0%, #10b981 100%)'
              : 'linear-gradient(135deg, #4f46e5 0%, #6366f1 100%)',
            border: 'none',
            borderRadius: '12px',
            padding: '12px 16px',
            color: '#ffffff',
            fontSize: '14px',
            fontWeight: 600,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '8px',
            boxShadow: copied
              ? '0 4px 20px rgba(16, 185, 129, 0.35)'
              : '0 4px 20px rgba(99, 102, 241, 0.35)',
            transition: 'all 180ms ease',
          }}
          onMouseEnter={(e) => e.currentTarget.style.transform = 'translateY(-1px)'}
          onMouseLeave={(e) => e.currentTarget.style.transform = 'translateY(0)'}
        >
          <CopyIcon size={16} />
          {copied ? 'Invite Link Copied to Clipboard!' : 'Copy Direct Invite Link'}
        </button>

        {/* E2E Note */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '16px', fontSize: '11px', color: '#64748b' }}>
          <ShieldCheckIcon size={13} style={{ color: '#10b981' }} />
          <span>Instant P2P connection · End-to-end encrypted</span>
        </div>
      </div>
    </div>
  );
}
