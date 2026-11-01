/**
 * Muvlk room embed SDK. Provision a room on your backend first, then pass
 * its embedUrl (participant) or private hostUrl (host) to createRoom.
 */
(function (global) {
  'use strict';
  var scriptUrl = typeof document !== 'undefined' && document.currentScript && document.currentScript.src;
  var DEFAULT_ORIGIN = scriptUrl ? new URL(scriptUrl).origin :
    (typeof location !== 'undefined' ? location.origin : 'https://muvlk.vercel.app');
  var Muvlk = {
    version: '1.3.0',
    algorithms: {
      kem: 'X25519 + ML-KEM, according to the negotiated Protocol V3 suite',
      hostSignature: 'ECDSA P-256',
      messages: 'XChaCha20-Poly1305 with a hybrid message ratchet',
      media: 'WebRTC transport encryption with required supported per-frame encryption; calls fail closed when unavailable',
    },
    // A suggested code is not a registered room. Pass it as customCode to the API.
    generateRoomCode: function () {
      if (!global.crypto || !global.crypto.getRandomValues) throw new Error('[Muvlk SDK] Secure randomness is unavailable.');
      var bytes = new Uint8Array(6), chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
      global.crypto.getRandomValues(bytes);
      return Array.from(bytes, function (n) { return chars[n % 32]; }).join('');
    },
    buildRoomUrl: function (options) {
      options = options || {};
      var supplied = options.url || options.embedUrl || options.hostUrl;
      if (options.host && !options.hostUrl && !(supplied && new URL(supplied, DEFAULT_ORIGIN).hash.startsWith('#host='))) {
        throw new Error('[Muvlk SDK] Host access requires the private hostUrl returned by the room API.');
      }
      var url;
      if (supplied) url = new URL(supplied, options.baseUrl || DEFAULT_ORIGIN);
      else {
        var roomId = String(options.room || '').trim().toUpperCase();
        if (!/^[A-Z0-9]{6}$/.test(roomId)) throw new Error('[Muvlk SDK] Provide an API-created six-character room code or returned room URL.');
        url = new URL('/chat/' + roomId, options.baseUrl || DEFAULT_ORIGIN);
      }
      if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || !/^\/(chat|j)\/[A-Z0-9]{6}\/?$/i.test(url.pathname)) {
        throw new Error('[Muvlk SDK] Provide a valid HTTP or HTTPS Muvlk room URL.');
      }
      if (url.protocol !== 'https:' && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) throw new Error('[Muvlk SDK] HTTPS is required outside local testing.');
      // Keep capability fragments and archive options from API-returned URLs.
      url.pathname = url.pathname.replace(/^\/j\//, '/chat/');
      url.searchParams.delete('host');
      url.searchParams.set('embed', options.embed === false ? 'false' : 'true');
      url.searchParams.set('theme', options.theme || url.searchParams.get('theme') || 'light');
      if (options.user) url.searchParams.set('user', options.user);
      if (options.accent) url.searchParams.set('accent', options.accent);
      if (options.hideBranding) url.searchParams.set('hideBranding', '1');
      if (typeof location !== 'undefined' && /^https?:$/.test(location.protocol)) url.searchParams.set('parentOrigin', location.origin);
      var persist = options.persist || {};
      if (persist.publicKey) url.searchParams.set('persistKey', persist.publicKey);
      if (persist.webhook) url.searchParams.set('persistWebhook', persist.webhook);
      return url.href;
    },
    // Mount an existing room. API keys and management tokens stay on your backend.
    createRoom: function (options) {
      options = options || {};
      var container = typeof options.container === 'string' ? document.querySelector(options.container) : options.container;
      if (!container) throw new Error('[Muvlk SDK] Target container element not found.');
      var roomUrl = Muvlk.buildRoomUrl(options), parsed = new URL(roomUrl);
      var roomId = parsed.pathname.split('/')[2].toUpperCase(), trustedOrigin = parsed.origin;
      var iframe = document.createElement('iframe');
      iframe.src = roomUrl;
      iframe.referrerPolicy = 'no-referrer';
      iframe.style.width = options.width || '100%';
      iframe.style.height = options.height || '650px';
      iframe.style.border = options.border || '1px solid #e3e8ef';
      iframe.style.borderRadius = options.borderRadius || '12px';
      iframe.style.background = options.theme === 'dark' ? '#171e29' : '#ffffff';
      iframe.style.boxShadow = options.boxShadow || 'none';
      iframe.allow = 'camera; microphone; display-capture; autoplay; clipboard-write';
      iframe.title = 'Muvlk room ' + roomId;
      container.replaceChildren(iframe);
      var messageHandler = function (event) {
        if (event.origin !== trustedOrigin || event.source !== iframe.contentWindow) return;
        if (!event.data || typeof event.data !== 'object' || event.data.source !== 'muvlk') return;
        var evt = event.data.event;
        if (typeof options.onEvent === 'function') options.onEvent(event.data);
        if (evt === 'message' && typeof options.onMessage === 'function') options.onMessage(event.data.envelope, event.data);
        if (evt === 'ready' && typeof options.onReady === 'function') options.onReady(event.data);
        if (evt === 'call-started') {
          if (typeof options.onCallStart === 'function') options.onCallStart(event.data);
          if (typeof options.onPeerJoin === 'function') options.onPeerJoin(event.data);
        }
        if (evt === 'call-ended' && typeof options.onCallEnd === 'function') options.onCallEnd(event.data);
      };
      global.addEventListener('message', messageHandler);
      return {
        iframe: iframe, roomId: roomId, roomUrl: roomUrl,
        sendAction: function (action, payload) {
          if (iframe.contentWindow) iframe.contentWindow.postMessage({ source: 'muvlk-parent', action: action, payload: payload }, trustedOrigin);
        },
        destroy: function () {
          global.removeEventListener('message', messageHandler);
          if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
        },
      };
    },
  };
  if (global.customElements && !global.customElements.get('muvlk-room')) {
    class MuvlkRoomElement extends HTMLElement {
      connectedCallback() {
        if (this._instance) this._instance.destroy();
        var wrapper = document.createElement('div');
        wrapper.style.width = this.getAttribute('width') || '100%';
        wrapper.style.height = this.getAttribute('height') || '650px';
        this.replaceChildren(wrapper);
        this._instance = Muvlk.createRoom({
          container: wrapper, room: this.getAttribute('room'), url: this.getAttribute('url'),
          hostUrl: this.getAttribute('host-url'), host: this.getAttribute('host') === 'true',
          theme: this.getAttribute('theme') || 'light', width: '100%', height: '100%',
          user: this.getAttribute('user'), accent: this.getAttribute('accent'),
          baseUrl: this.getAttribute('base-url') || DEFAULT_ORIGIN,
          persist: { publicKey: this.getAttribute('persist-key'), webhook: this.getAttribute('persist-webhook') },
        });
      }
      disconnectedCallback() { if (this._instance) { this._instance.destroy(); this._instance = null; } }
    }
    global.customElements.define('muvlk-room', MuvlkRoomElement);
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = Muvlk;
  global.Muvlk = Muvlk;
})(typeof globalThis !== 'undefined' ? globalThis : this);
