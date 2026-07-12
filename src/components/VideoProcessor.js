'use client';
/**
 * VideoProcessor — Canvas-based video effects engine
 * Applies filters to a raw camera stream and returns a processed MediaStream.
 */
export class VideoProcessor {
  constructor() {
    this.sourceVideo = null;
    this.canvas = null;
    this.ctx = null;
    this.animFrame = null;
    this.outputStream = null;
    this.effect = 'none';
    this.mirrored = true;
    this.rotation = 0;
    this.running = false;
  }

  async start(inputStream, effect = 'none') {
    this.effect = effect;
    this.sourceVideo = document.createElement('video');
    this.sourceVideo.srcObject = inputStream;
    this.sourceVideo.muted = true;
    this.sourceVideo.playsInline = true;
    await this.sourceVideo.play();

    const track = inputStream.getVideoTracks()[0];
    const settings = track?.getSettings() || {};
    const W = settings.width || 640;
    const H = settings.height || 480;

    this.canvas = document.createElement('canvas');
    this.canvas.width = W;
    this.canvas.height = H;
    this.ctx = this.canvas.getContext('2d');

    // Apply pre-set rotation if set before start
    if (this.rotation !== 0) {
      this.setRotation(this.rotation);
    }

    this.outputStream = this.canvas.captureStream(30);

    inputStream.getAudioTracks().forEach(t => this.outputStream.addTrack(t));
    this.running = true;
    this._renderLoop();
    return this.outputStream;
  }

  setEffect(effect) { this.effect = effect; }
  setMirrored(m) { this.mirrored = m; }

  setRotation(deg) {
    this.rotation = deg;
    if (!this.canvas) return;
    const W = this.sourceVideo?.videoWidth || 640;
    const H = this.sourceVideo?.videoHeight || 480;
    if (deg === 90 || deg === 270) {
      this.canvas.width = H; this.canvas.height = W;
    } else {
      this.canvas.width = W; this.canvas.height = H;
    }
  }


  _getFilter() {
    switch (this.effect) {
      case 'beauty':    return 'brightness(1.08) contrast(1.05) saturate(1.15)';
      case 'glow':      return 'brightness(1.15) contrast(0.98) saturate(1.2) sepia(0.12)';
      case 'warm':      return 'brightness(1.05) saturate(1.3) sepia(0.2) hue-rotate(-10deg)';
      case 'cool':      return 'brightness(1.02) saturate(0.9) hue-rotate(20deg)';
      case 'vivid':     return 'saturate(1.8) contrast(1.15) brightness(1.05)';
      case 'cinematic': return 'contrast(1.3) brightness(0.9) saturate(0.8)';
      case 'vintage':   return 'sepia(0.55) contrast(1.1) brightness(0.95) saturate(0.85)';
      case 'grayscale': return 'grayscale(1) contrast(1.1)';
      case 'blur-bg':   return 'brightness(1.05) contrast(1.08)';
      default:          return 'none';
    }
  }

  _renderLoop() {
    if (!this.running) return;
    const { ctx, canvas, sourceVideo } = this;
    if (!ctx || !canvas || !sourceVideo) return;
    const W = canvas.width; const H = canvas.height;
    ctx.save();
    ctx.translate(W / 2, H / 2);
    if (this.rotation !== 0) ctx.rotate((this.rotation * Math.PI) / 180);
    if (this.mirrored) ctx.scale(-1, 1);
    const f = this._getFilter();
    ctx.filter = f !== 'none' ? f : 'none';
    const vW = sourceVideo.videoWidth || W;
    const vH = sourceVideo.videoHeight || H;
    ctx.drawImage(sourceVideo, -vW / 2, -vH / 2, vW, vH);
    ctx.restore();
    this.animFrame = requestAnimationFrame(() => this._renderLoop());
  }

  stop() {
    this.running = false;
    if (this.animFrame) { cancelAnimationFrame(this.animFrame); this.animFrame = null; }
    if (this.sourceVideo) { this.sourceVideo.srcObject = null; this.sourceVideo = null; }
    this.outputStream = null; this.canvas = null; this.ctx = null;
  }
}

export const VIDEO_EFFECTS = [
  { id: 'none',      label: 'Normal',   icon: '⬜' },
  { id: 'beauty',    label: 'Beauty',   icon: '✦'  },
  { id: 'glow',      label: 'Glow',     icon: '☀'  },
  { id: 'warm',      label: 'Warm',     icon: '🔆' },
  { id: 'cool',      label: 'Cool',     icon: '🔷' },
  { id: 'vivid',     label: 'Vivid',    icon: '⚡' },
  { id: 'cinematic', label: 'Cinema',   icon: '🎬' },
  { id: 'vintage',   label: 'Vintage',  icon: '📷' },
  { id: 'grayscale', label: 'B&W',      icon: '◐'  },
  { id: 'blur-bg',   label: 'Blur BG',  icon: '⬡'  },
];
