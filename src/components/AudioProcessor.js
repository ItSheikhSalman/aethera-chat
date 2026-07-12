'use client';
/**
 * AudioProcessor — WebAudio API noise suppression + voice enhancement
 * Wraps a raw MediaStream audio track with processing and returns a new stream.
 */
export class AudioProcessor {
  constructor() {
    this.audioCtx = null;
    this.source = null;
    this.destination = null;
    this.nodes = [];
    this.mode = 'normal';
  }

  /**
   * Process an input stream and return a new stream with enhanced audio.
   * @param {MediaStream} inputStream - raw stream from getUserMedia
   * @param {string} mode - 'normal' | 'voice-enhance' | 'noise-gate'
   * @returns {MediaStream}
   */
  async process(inputStream, mode = 'normal') {
    this.mode = mode;
    this.audioCtx = new (window.AudioContext || window.webkitAudioContext)();

    this.source = this.audioCtx.createMediaStreamSource(inputStream);
    this.destination = this.audioCtx.createMediaStreamDestination();
    this.nodes = [];

    if (mode === 'voice-enhance') {
      // High-pass: cut low rumble below 80 Hz
      const highPass = this.audioCtx.createBiquadFilter();
      highPass.type = 'highpass';
      highPass.frequency.value = 80;
      highPass.Q.value = 0.7;
      this.nodes.push(highPass);

      // Presence boost: slight boost at 3kHz for voice clarity
      const presence = this.audioCtx.createBiquadFilter();
      presence.type = 'peaking';
      presence.frequency.value = 3000;
      presence.gain.value = 4;
      presence.Q.value = 1;
      this.nodes.push(presence);

      // Compressor: smooth out volume spikes
      const comp = this.audioCtx.createDynamicsCompressor();
      comp.threshold.value = -24;
      comp.knee.value = 6;
      comp.ratio.value = 4;
      comp.attack.value = 0.003;
      comp.release.value = 0.25;
      this.nodes.push(comp);

    } else if (mode === 'noise-gate') {
      // High-pass: cut rumble
      const highPass = this.audioCtx.createBiquadFilter();
      highPass.type = 'highpass';
      highPass.frequency.value = 100;
      this.nodes.push(highPass);

      // Hard compressor acting as gate
      const gate = this.audioCtx.createDynamicsCompressor();
      gate.threshold.value = -40;
      gate.knee.value = 0;
      gate.ratio.value = 20;
      gate.attack.value = 0.001;
      gate.release.value = 0.1;
      this.nodes.push(gate);

    } else {
      // Normal mode: just pass through
    }

    // Chain nodes
    let current = this.source;
    for (const node of this.nodes) {
      current.connect(node);
      current = node;
    }
    current.connect(this.destination);

    // Return new stream: processed audio + original video tracks
    const processedAudio = this.destination.stream.getAudioTracks()[0];
    const outputStream = new MediaStream();
    if (processedAudio) outputStream.addTrack(processedAudio);
    inputStream.getVideoTracks().forEach(t => outputStream.addTrack(t));

    return outputStream;
  }

  stop() {
    this.nodes.forEach(n => { try { n.disconnect(); } catch(e) {} });
    this.nodes = [];
    if (this.source) { try { this.source.disconnect(); } catch(e) {} }
    if (this.audioCtx) { try { this.audioCtx.close(); } catch(e) {} }
    this.audioCtx = null;
    this.source = null;
    this.destination = null;
  }
}

export const AUDIO_MODES = [
  { id: 'normal',        label: 'Normal',         desc: 'Original audio' },
  { id: 'voice-enhance', label: 'Voice Enhance',  desc: 'Clearer voice, balanced levels' },
  { id: 'noise-gate',    label: 'Noise Gate',     desc: 'Suppress background noise' },
];

/**
 * Build optimized getUserMedia constraints for the best possible audio
 */
export function buildAudioConstraints(mode) {
  const base = {
    echoCancellation: true,
    noiseSuppression: true,
    autoGainControl: mode !== 'noise-gate', // manual gain in noise-gate mode
    sampleRate: 48000,
    channelCount: 1,
  };
  if (mode === 'voice-enhance') {
    base.googEchoCancellation = true;
    base.googNoiseSuppression = true;
    base.googHighpassFilter = true;
    base.googAutoGainControl = true;
  }
  return base;
}
