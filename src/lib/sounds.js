// ============================================================
// SecureVault Chat — Sound Effects (Web Audio API)
// No external audio files needed — generates sounds programmatically
// ============================================================

let audioContext = null;

function getAudioContext() {
  if (!audioContext) {
    audioContext = new (window.AudioContext || window.webkitAudioContext)();
  }
  return audioContext;
}

/**
 * Play a notification beep sound
 */
export function playMessageSound() {
  try {
    const ctx = getAudioContext();
    const oscillator = ctx.createOscillator();
    const gainNode = ctx.createGain();

    oscillator.connect(gainNode);
    gainNode.connect(ctx.destination);

    oscillator.frequency.setValueAtTime(800, ctx.currentTime);
    oscillator.frequency.exponentialRampToValueAtTime(600, ctx.currentTime + 0.1);
    oscillator.type = 'sine';

    gainNode.gain.setValueAtTime(0.15, ctx.currentTime);
    gainNode.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.15);

    oscillator.start(ctx.currentTime);
    oscillator.stop(ctx.currentTime + 0.15);
  } catch (e) {
    // Audio not available
  }
}

/**
 * Play a call ringtone
 */
export function playRingtone() {
  try {
    const ctx = getAudioContext();
    const now = ctx.currentTime;

    // Play two-tone ring pattern
    for (let i = 0; i < 3; i++) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.frequency.setValueAtTime(440, now + i * 0.6);
      osc.frequency.setValueAtTime(480, now + i * 0.6 + 0.15);
      osc.type = 'sine';

      gain.gain.setValueAtTime(0.12, now + i * 0.6);
      gain.gain.setValueAtTime(0.12, now + i * 0.6 + 0.25);
      gain.gain.exponentialRampToValueAtTime(0.01, now + i * 0.6 + 0.3);

      osc.start(now + i * 0.6);
      osc.stop(now + i * 0.6 + 0.3);
    }
  } catch (e) {
    // Audio not available
  }
}

/**
 * Play a connection success sound
 */
export function playConnectSound() {
  try {
    const ctx = getAudioContext();
    const now = ctx.currentTime;

    [523.25, 659.25, 783.99].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.frequency.setValueAtTime(freq, now + i * 0.12);
      osc.type = 'sine';

      gain.gain.setValueAtTime(0.12, now + i * 0.12);
      gain.gain.exponentialRampToValueAtTime(0.01, now + i * 0.12 + 0.2);

      osc.start(now + i * 0.12);
      osc.stop(now + i * 0.12 + 0.2);
    });
  } catch (e) {
    // Audio not available
  }
}

/**
 * Play disconnect sound
 */
export function playDisconnectSound() {
  try {
    const ctx = getAudioContext();
    const now = ctx.currentTime;

    [400, 300].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.frequency.setValueAtTime(freq, now + i * 0.15);
      osc.type = 'sine';

      gain.gain.setValueAtTime(0.1, now + i * 0.15);
      gain.gain.exponentialRampToValueAtTime(0.01, now + i * 0.15 + 0.2);

      osc.start(now + i * 0.15);
      osc.stop(now + i * 0.15 + 0.2);
    });
  } catch (e) {
    // Audio not available
  }
}

/**
 * Play call end sound
 */
export function playCallEndSound() {
  try {
    const ctx = getAudioContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.frequency.setValueAtTime(500, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(200, ctx.currentTime + 0.4);
    osc.type = 'sine';

    gain.gain.setValueAtTime(0.1, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.4);

    osc.start(ctx.currentTime);
    osc.stop(ctx.currentTime + 0.4);
  } catch (e) {
    // Audio not available
  }
}
