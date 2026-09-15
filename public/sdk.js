/**
 * Muvlk Sovereign Communications Drop-in SDK (v1.0.0-enterprise)
 * 100-Layer Cascaded E2EE · Post-Quantum Lattice (ML-KEM-768)
 * https://muvlk.vercel.app
 * 
 * Usage:
 * <script src="https://muvlk.vercel.app/sdk.js"></script>
 * <muvlk-room room="MED920" theme="dark" width="100%" height="650px"></muvlk-room>
 * 
 * Or Programmatic JS:
 * const room = Muvlk.createRoom({ container: '#call-box', room: 'MED920' });
 */

(function () {
  'use strict';

  const DEFAULT_ORIGIN = (typeof window !== 'undefined' && window.location.origin) 
    ? (window.location.origin.includes('localhost') ? window.location.origin : 'https://muvlk.vercel.app')
    : 'https://muvlk.vercel.app';

  const Muvlk = {
    version: '1.0.0-enterprise',
    postQuantumReady: true,
    defenseLayers: 100,

    /**
     * Programmatically create and mount an encrypted Muvlk room
     */
    createRoom: function (options) {
      options = options || {};
      const container = typeof options.container === 'string'
        ? document.querySelector(options.container)
        : options.container;

      if (!container) {
        throw new Error('[Muvlk SDK] Target container element not found.');
      }

      const roomId = (options.room || 'DEMO01').trim().toUpperCase();
      const host = Boolean(options.host);
      const theme = options.theme || 'dark';
      const user = options.user || 'Guest';
      const width = options.width || '100%';
      const height = options.height || '650px';
      const baseUrl = options.baseUrl || DEFAULT_ORIGIN;

      const iframe = document.createElement('iframe');
      const params = new URLSearchParams({
        embed: 'true',
        host: host ? 'true' : 'false',
        theme: theme,
        user: user,
      });

      // MZ-P2-006: the origin the embedded room will post from. Messages whose
      // event.origin does not match this are rejected in the handler below.
      var trustedOrigin;
      try {
        trustedOrigin = new URL(baseUrl).origin;
      } catch (e) {
        trustedOrigin = DEFAULT_ORIGIN;
      }

      iframe.src = `${baseUrl}/chat/${roomId}?${params.toString()}`;
      iframe.style.width = width;
      iframe.style.height = height;
      iframe.style.border = '1px solid rgba(255, 255, 255, 0.1)';
      iframe.style.borderRadius = options.borderRadius || '16px';
      iframe.style.background = '#090910';
      iframe.style.boxShadow = '0 12px 32px rgba(0, 0, 0, 0.5)';
      iframe.allow = 'camera; microphone; display-capture; autoplay; clipboard-write';
      iframe.title = `Muvlk 100-Layer Encrypted Room #${roomId}`;

      container.innerHTML = '';
      container.appendChild(iframe);

      // Event listener bridge for parent window
      const messageHandler = function (event) {
        // MZ-P2-006: reject messages that do not originate from the embedded
        // room's own origin. Without this, any page could spoof embed events.
        if (event.origin !== trustedOrigin) return;
        if (!event.data || typeof event.data !== 'object') return;
        if (event.data.source === 'muvlk-embed') {
          if (typeof options.onEvent === 'function') {
            options.onEvent(event.data);
          }
          if (event.data.type === 'peer.joined' && typeof options.onPeerJoin === 'function') {
            options.onPeerJoin(event.data);
          }
          if (event.data.type === 'call.ended' && typeof options.onCallEnd === 'function') {
            options.onCallEnd(event.data);
          }
        }
      };

      window.addEventListener('message', messageHandler);

      return {
        iframe: iframe,
        roomId: roomId,
        destroy: function () {
          window.removeEventListener('message', messageHandler);
          if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
        },
      };
    },
  };

  // Define Custom Web Component: <muvlk-room>
  if (typeof window !== 'undefined' && window.customElements && !window.customElements.get('muvlk-room')) {
    class MuvlkRoomElement extends HTMLElement {
      connectedCallback() {
        const roomId = (this.getAttribute('room') || 'DEMO01').trim().toUpperCase();
        const host = this.getAttribute('host') === 'true';
        const theme = this.getAttribute('theme') || 'dark';
        const width = this.getAttribute('width') || '100%';
        const height = this.getAttribute('height') || '650px';
        const user = this.getAttribute('user') || 'Participant';
        const baseUrl = this.getAttribute('base-url') || DEFAULT_ORIGIN;

        const wrapper = document.createElement('div');
        wrapper.style.width = width;
        wrapper.style.height = height;
        wrapper.style.position = 'relative';

        this.innerHTML = '';
        this.appendChild(wrapper);

        Muvlk.createRoom({
          container: wrapper,
          room: roomId,
          host: host,
          theme: theme,
          width: '100%',
          height: '100%',
          user: user,
          baseUrl: baseUrl,
        });
      }
    }

    window.customElements.define('muvlk-room', MuvlkRoomElement);
  }

  window.Muvlk = Muvlk;
})();
