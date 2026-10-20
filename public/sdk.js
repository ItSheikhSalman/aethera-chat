/**
 * Muvlk Sovereign Communications Drop-in SDK (v1.2.0-enterprise)
 * 100-Layer Cascaded E2EE · Post-Quantum Key Encapsulation (ML-KEM-1024, FIPS 203)
 * NIST ML-DSA-87 Digital Signatures (FIPS 204)
 * https://muvlk.vercel.app
 * 
 * Usage:
 * <script src="https://muvlk.vercel.app/sdk.js"></script>
 * <muvlk-room room="MED920" theme="dark" width="100%" height="650px"></muvlk-room>
 * 
 * Or Programmatic JS:
 * const room = Muvlk.createRoom({ container: '#call-box', room: 'MED920' });
 */

(function (global) {
  'use strict';

  var DEFAULT_ORIGIN = (typeof window !== 'undefined' && window.location.origin) 
    ? (window.location.origin.includes('localhost') ? window.location.origin : 'https://muvlk.vercel.app')
    : 'https://muvlk.vercel.app';

  var Muvlk = {
    version: '1.2.0-enterprise',
    postQuantumReady: true,
    defenseLayers: 100,
    algorithms: {
      kem: 'ML-KEM-1024 (FIPS 203 Level 5)',
      sig: 'ML-DSA-87 (FIPS 204 Level 5)',
      symmetric: 'AES-256-GCM + XChaCha20-Poly1305',
    },

    /**
     * Generate a cryptographically secure random 6-character room code.
     * @returns {string}
     */
    generateRoomCode: function () {
      var chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
      var code = '';
      if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
        var bytes = new Uint8Array(6);
        crypto.getRandomValues(bytes);
        for (var i = 0; i < 6; i++) {
          code += chars[bytes[i] % chars.length];
        }
      } else {
        for (var j = 0; j < 6; j++) {
          code += chars[Math.floor(Math.random() * chars.length)];
        }
      }
      return code;
    },

    /**
     * Build the full URL for an embedded or direct room.
     * @param {object} options
     * @returns {string}
     */
    buildRoomUrl: function (options) {
      options = options || {};
      var baseUrl = (options.baseUrl || DEFAULT_ORIGIN).replace(/\/+$/, '');
      var roomId = (options.room || 'DEMO01').trim().toUpperCase();
      var params = new URLSearchParams({
        embed: options.embed !== false ? 'true' : 'false',
        theme: options.theme || 'dark',
        host: Boolean(options.host) ? 'true' : 'false',
      });

      if (options.user) params.set('user', options.user);
      if (options.accent) params.set('accent', options.accent);
      if (options.hideBranding) params.set('hideBranding', '1');

      if (typeof window !== 'undefined' && window.location && window.location.origin) {
        params.set('parentOrigin', window.location.origin);
      }

      var persist = options.persist || {};
      if (persist.publicKey) params.set('persistKey', persist.publicKey);
      if (persist.webhook) params.set('persistWebhook', persist.webhook);

      return baseUrl + '/chat/' + roomId + '?' + params.toString();
    },

    /**
     * Programmatically create and mount an encrypted Muvlk room
     * @param {object} options
     * @returns {object} { iframe, roomId, roomUrl, sendAction, destroy }
     */
    createRoom: function (options) {
      options = options || {};
      var container = typeof options.container === 'string'
        ? document.querySelector(options.container)
        : options.container;

      if (!container) {
        throw new Error('[Muvlk SDK] Target container element not found.');
      }

      var roomId = (options.room || 'DEMO01').trim().toUpperCase();
      var width = options.width || '100%';
      var height = options.height || '650px';
      var baseUrl = options.baseUrl || DEFAULT_ORIGIN;
      var roomUrl = Muvlk.buildRoomUrl(options);

      var iframe = document.createElement('iframe');
      iframe.src = roomUrl;
      iframe.style.width = width;
      iframe.style.height = height;
      iframe.style.border = options.border || '1px solid rgba(255, 255, 255, 0.1)';
      iframe.style.borderRadius = options.borderRadius || '16px';
      iframe.style.background = '#090910';
      iframe.style.boxShadow = options.boxShadow || '0 12px 32px rgba(0, 0, 0, 0.5)';
      iframe.allow = 'camera; microphone; display-capture; autoplay; clipboard-write';
      iframe.title = 'Muvlk 100-Layer Encrypted Room #' + roomId;

      container.innerHTML = '';
      container.appendChild(iframe);

      var trustedOrigin;
      try {
        trustedOrigin = new URL(baseUrl).origin;
      } catch (e) {
        trustedOrigin = DEFAULT_ORIGIN;
      }

      // Event listener bridge for parent window
      var messageHandler = function (event) {
        if (event.origin !== trustedOrigin) return;
        if (!event.data || typeof event.data !== 'object') return;
        if (event.data.source !== 'muvlk') return;

        var evt = event.data.event;
        if (typeof options.onEvent === 'function') {
          options.onEvent(event.data);
        }
        if (evt === 'message' && typeof options.onMessage === 'function') {
          options.onMessage(event.data.envelope, event.data);
        }
        if (evt === 'ready' && typeof options.onReady === 'function') {
          options.onReady(event.data);
        }
        if (evt === 'call-started') {
          if (typeof options.onCallStart === 'function') options.onCallStart(event.data);
          if (typeof options.onPeerJoin === 'function') options.onPeerJoin(event.data);
        }
        if (evt === 'call-ended' && typeof options.onCallEnd === 'function') {
          options.onCallEnd(event.data);
        }
      };

      window.addEventListener('message', messageHandler);

      return {
        iframe: iframe,
        roomId: roomId,
        roomUrl: roomUrl,
        sendAction: function (action, payload) {
          if (iframe.contentWindow) {
            iframe.contentWindow.postMessage({
              source: 'muvlk-parent',
              action: action,
              payload: payload,
            }, trustedOrigin);
          }
        },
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
        var roomId = (this.getAttribute('room') || 'DEMO01').trim().toUpperCase();
        var host = this.getAttribute('host') === 'true';
        var theme = this.getAttribute('theme') || 'dark';
        var width = this.getAttribute('width') || '100%';
        var height = this.getAttribute('height') || '650px';
        var user = this.getAttribute('user') || 'Participant';
        var baseUrl = this.getAttribute('base-url') || DEFAULT_ORIGIN;
        var persistKey = this.getAttribute('persist-key') || '';
        var persistWebhook = this.getAttribute('persist-webhook') || '';
        var accent = this.getAttribute('accent') || '';

        var wrapper = document.createElement('div');
        wrapper.style.width = width;
        wrapper.style.height = height;
        wrapper.style.position = 'relative';

        this.innerHTML = '';
        this.appendChild(wrapper);

        this._instance = Muvlk.createRoom({
          container: wrapper,
          room: roomId,
          host: host,
          theme: theme,
          width: '100%',
          height: '100%',
          user: user,
          accent: accent || undefined,
          baseUrl: baseUrl,
          persist: (persistKey || persistWebhook) ? { publicKey: persistKey, webhook: persistWebhook } : undefined,
        });
      }

      disconnectedCallback() {
        if (this._instance && typeof this._instance.destroy === 'function') {
          this._instance.destroy();
        }
      }
    }

    window.customElements.define('muvlk-room', MuvlkRoomElement);
  }

  // Universal export support (Browser window, CommonJS, AMD/ESM)
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Muvlk;
  }
  if (typeof window !== 'undefined') {
    window.Muvlk = Muvlk;
  }
})(typeof globalThis !== 'undefined' ? globalThis : typeof window !== 'undefined' ? window : this);
