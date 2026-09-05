'use client';

import { useState, useEffect } from 'react';
import { CloseIcon, MuvlkLogo, ShieldCheckIcon, VideoIcon } from './Icons';

export default function InstallModal({ isOpen, onClose }) {
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [isIOS, setIsIOS] = useState(false);
  const [isInstalled, setIsInstalled] = useState(false);

  useEffect(() => {
    // Detect iOS
    if (typeof window !== 'undefined') {
      const userAgent = window.navigator.userAgent.toLowerCase();
      const isIosDevice = /iphone|ipad|ipod/.test(userAgent);
      setIsIOS(isIosDevice);

      // Check if already in standalone mode
      if (window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone) {
        setIsInstalled(true);
      }
    }

    // Capture PWA install prompt
    const handleBeforeInstallPrompt = (e) => {
      e.preventDefault();
      setDeferredPrompt(e);
      window._muvlkInstallPrompt = e;
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);

    // If previously captured on window
    if (window._muvlkInstallPrompt) {
      setDeferredPrompt(window._muvlkInstallPrompt);
    }

    return () => window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
  }, []);

  if (!isOpen) return null;

  const handleInstallClick = async () => {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === 'accepted') {
        setIsInstalled(true);
        setDeferredPrompt(null);
        window._muvlkInstallPrompt = null;
        onClose();
      }
    }
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 11000,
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
          maxWidth: '440px',
          background: 'linear-gradient(180deg, rgba(21, 21, 35, 0.96) 0%, rgba(13, 13, 22, 0.98) 100%)',
          borderRadius: '24px',
          border: '1px solid rgba(99, 102, 241, 0.3)',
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
          }}
          title="Close"
        >
          <CloseIcon size={16} />
        </button>

        {/* App Logo */}
        <div
          style={{
            width: '64px',
            height: '64px',
            borderRadius: '18px',
            background: 'linear-gradient(135deg, rgba(99, 102, 241, 0.25), rgba(6, 182, 212, 0.25))',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#818cf8',
            border: '1px solid rgba(99, 102, 241, 0.35)',
            marginBottom: '16px',
            boxShadow: '0 8px 24px rgba(99, 102, 241, 0.2)',
          }}
        >
          <MuvlkLogo size={36} />
        </div>

        <h3 style={{ fontSize: '20px', fontWeight: 800, color: '#f8fafc', margin: '0 0 8px', letterSpacing: '-0.4px' }}>
          Install Muvlk App
        </h3>
        <p style={{ fontSize: '13px', color: '#94a3b8', textAlign: 'center', margin: '0 0 24px', lineHeight: 1.5 }}>
          Enjoy fullscreen ultra-fast P2P video calling and encrypted chats right from your home screen or desktop.
        </p>

        {isInstalled ? (
          <div style={{ textAlign: 'center', padding: '16px', background: 'rgba(16, 185, 129, 0.1)', border: '1px solid rgba(16, 185, 129, 0.3)', borderRadius: '12px', width: '100%' }}>
            <span style={{ color: '#34d399', fontWeight: 700, fontSize: '15px' }}>✓ Muvlk is already installed!</span>
            <p style={{ fontSize: '12px', color: '#94a3b8', margin: '6px 0 0' }}>Launch it directly from your home screen or desktop applications.</p>
          </div>
        ) : isIOS ? (
          /* iOS Instructions */
          <div style={{ width: '100%', background: 'rgba(255, 255, 255, 0.03)', border: '1px solid rgba(255, 255, 255, 0.08)', borderRadius: '16px', padding: '18px', marginBottom: '16px' }}>
            <div style={{ fontSize: '12px', fontWeight: 700, color: '#a5b4fc', textTransform: 'uppercase', letterSpacing: '0.8px', marginBottom: '12px' }}>
              How to install on iPhone &amp; iPad:
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', fontSize: '13px', color: '#cbd5e1' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <span style={{ width: '24px', height: '24px', borderRadius: '50%', background: 'rgba(99, 102, 241, 0.2)', color: '#818cf8', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: '12px' }}>1</span>
                <span>Tap the Safari <strong>Share button</strong> (box with arrow <span style={{ fontSize: '16px' }}>⎋</span>) at the bottom.</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <span style={{ width: '24px', height: '24px', borderRadius: '50%', background: 'rgba(99, 102, 241, 0.2)', color: '#818cf8', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: '12px' }}>2</span>
                <span>Scroll down and tap <strong>&ldquo;Add to Home Screen&rdquo;</strong> (<span style={{ fontSize: '16px' }}>⊞</span>).</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <span style={{ width: '24px', height: '24px', borderRadius: '50%', background: 'rgba(99, 102, 241, 0.2)', color: '#818cf8', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: '12px' }}>3</span>
                <span>Tap <strong>&ldquo;Add&rdquo;</strong> at the top right to complete installation.</span>
              </div>
            </div>
          </div>
        ) : (
          /* Android & Desktop Chrome / Edge Install */
          <div style={{ width: '100%' }}>
            {deferredPrompt ? (
              <button
                onClick={handleInstallClick}
                style={{
                  width: '100%',
                  background: 'linear-gradient(135deg, #4f46e5 0%, #6366f1 100%)',
                  border: 'none',
                  borderRadius: '12px',
                  padding: '14px 20px',
                  color: '#ffffff',
                  fontSize: '15px',
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                  boxShadow: '0 4px 24px rgba(99, 102, 241, 0.4)',
                  transition: 'all 180ms ease',
                  marginBottom: '14px',
                }}
              >
                <MuvlkLogo size={18} />
                Install Muvlk Desktop / Mobile
              </button>
            ) : (
              <div style={{ width: '100%', background: 'rgba(255, 255, 255, 0.03)', border: '1px solid rgba(255, 255, 255, 0.08)', borderRadius: '16px', padding: '16px', marginBottom: '16px', textAlign: 'left', fontSize: '13px', color: '#cbd5e1' }}>
                <div style={{ fontWeight: 700, color: '#a5b4fc', marginBottom: '6px' }}>Browser Installation:</div>
                <p style={{ margin: '0 0 8px' }}>
                  Click the <strong>Install Muvlk icon (⊕)</strong> in your browser&apos;s address bar, or open your browser menu (<span style={{ fontSize: '16px' }}>⋮</span>) and select <strong>&ldquo;Install Muvlk&rdquo;</strong>.
                </p>
              </div>
            )}
          </div>
        )}

        {/* Feature Pills */}
        <div style={{ display: 'flex', gap: '16px', marginTop: '12px', fontSize: '11.5px', color: '#64748b' }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
            <ShieldCheckIcon size={13} style={{ color: '#10b981' }} /> 100% Encrypted
          </span>
          <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
            <VideoIcon size={13} style={{ color: '#818cf8' }} /> HD Hardware Video
          </span>
          <span>Zero Cloud Storage</span>
        </div>
      </div>
    </div>
  );
}
