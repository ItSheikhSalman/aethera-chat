'use client';

import { useEffect, useState } from 'react';

export function fitCallGrid(count, width, height, ratio = 16 / 9, gap = 12) {
  let best = { width: 0, columns: 1 };
  for (let columns = 1; columns <= count; columns++) {
    const rows = Math.ceil(count / columns);
    const tileWidth = Math.min((width - gap * (columns - 1)) / columns, (height - gap * (rows - 1)) / rows * ratio);
    if (tileWidth > best.width) best = { width: tileWidth, columns };
  }
  return { ...best, width: Math.max(1, Math.floor(best.width)) };
}

export function getCallConnectionState(localStream, connections, remoteCount) {
  if (!localStream) return 'joining';
  const states = [...(connections?.values() || [])].map(call => call.peerConnection?.connectionState).filter(Boolean);
  if (states.includes('failed')) return 'failed';
  if (states.includes('disconnected')) return 'reconnecting';
  if (states.includes('connecting') || states.includes('new')) return 'connecting';
  return remoteCount ? 'connected' : 'waiting';
}

export function layoutCallTiles(ids, width, height, { audio = false, spotlight = null, floating = false, portrait = false, position = { x: 1, y: 1 } } = {}) {
  const result = {};
  const gap = width < 600 ? 10 : 16;
  const grid = (items, x, y, w, h, ratio = 16 / 9, maxWidth = Infinity) => {
    if (!items.length) return;
    const fitted = fitCallGrid(items.length, w, h, ratio, gap);
    const tw = Math.min(fitted.width, maxWidth), th = tw / ratio;
    const rows = Math.ceil(items.length / fitted.columns);
    items.forEach((id, index) => {
      const row = Math.floor(index / fitted.columns), col = index % fitted.columns;
      const inRow = Math.min(fitted.columns, items.length - row * fitted.columns);
      result[id] = { left: x + (w - inRow * tw - (inRow - 1) * gap) / 2 + col * (tw + gap), top: y + (h - rows * th - (rows - 1) * gap) / 2 + row * (th + gap), width: tw, height: th };
    });
  };
  if (audio) grid(ids, 0, 0, width, height, 1, 240);
  else if (floating) {
    grid(ids.filter(id => id !== 'local'), 0, 0, width, height, portrait ? 3 / 4 : 16 / 9);
    const pw = Math.min(width * (width < 600 ? 0.36 : 0.25), 280, height * 0.42 * 16 / 9);
    const ph = pw * 9 / 16;
    result.local = { width: pw, height: ph, left: (width - pw) * position.x, top: (height - ph) * position.y };
  } else if (spotlight && ids.length > 1) {
    const rest = ids.filter(id => id !== spotlight);
    if (width > 700) {
      const rail = Math.min(240, width * 0.23);
      grid([spotlight], 0, 0, width - rail - gap, height);
      grid(rest, width - rail, 0, rail, height);
    } else {
      const rail = Math.min(height * 0.4, 240);
      grid([spotlight], 0, 0, width, height - rail - gap);
      grid(rest, 0, height - rail, width, rail);
    }
  } else grid(ids, 0, 0, width, height);
  return result;
}

// Observe existing media only. These nodes never feed playback, request devices,
// alter tracks or participate in the call's encryption/transport pipeline.
export function useCallActivity(tiles) {
  const [activity, setActivity] = useState({ speaking: {}, speaker: null });
  useEffect(() => {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;
    let context;
    try { context = new AudioContext(); } catch { return; }
    const meters = new Map();
    const cleanups = [];
    const bind = tile => {
      const previous = meters.get(tile.peerId);
      previous?.source.disconnect();
      previous?.analyser.disconnect();
      meters.delete(tile.peerId);
      const stream = tile.audioStream || tile.stream;
      if (!stream?.getAudioTracks().some(t => t.readyState === 'live')) return;
      try {
        const source = context.createMediaStreamSource(stream);
        const analyser = context.createAnalyser();
        analyser.fftSize = 512;
        source.connect(analyser);
        meters.set(tile.peerId, { source, analyser, samples: new Float32Array(512), until: 0, tile });
      } catch { /* A track may have ended while binding. */ }
    };
    tiles.forEach(tile => {
      bind(tile);
      const stream = tile.audioStream || tile.stream;
      const rebind = () => bind(tile);
      stream?.addEventListener('addtrack', rebind);
      stream?.addEventListener('removetrack', rebind);
      cleanups.push(() => {
        stream?.removeEventListener('addtrack', rebind);
        stream?.removeEventListener('removetrack', rebind);
      });
    });
    const resume = () => { if (context.state === 'suspended') context.resume().catch(() => {}); };
    resume();
    window.addEventListener('pointerdown', resume);
    window.addEventListener('keydown', resume);
    let lastSwitch = 0;
    const timer = setInterval(() => {
      const speaking = {};
      let loudest = null, peak = 0;
      const now = performance.now();
      meters.forEach((meter, id) => {
        const { tile, analyser, samples } = meter;
        const stream = tile.audioStream || tile.stream;
        const live = !tile.isMuted && stream.getAudioTracks().some(t => t.enabled && !t.muted && t.readyState === 'live');
        analyser.getFloatTimeDomainData(samples);
        const rms = live ? Math.sqrt(samples.reduce((sum, value) => sum + value * value, 0) / samples.length) : 0;
        if (rms > 0.025) meter.until = now + 600;
        speaking[id] = live && meter.until > now;
        if (!tile.local && rms > 0.025 && rms > peak) { peak = rms; loudest = id; }
      });
      setActivity(previous => {
        let speaker = tiles.some(t => t.peerId === previous.speaker) ? previous.speaker : null;
        if (loudest && (now - lastSwitch > 1800 || !speaker)) { speaker = loudest; lastSwitch = now; }
        if (speaker === previous.speaker && Object.keys(speaking).length === Object.keys(previous.speaking).length && Object.keys(speaking).every(id => speaking[id] === previous.speaking[id])) return previous;
        return { speaking, speaker };
      });
    }, 120);
    return () => {
      clearInterval(timer);
      window.removeEventListener('pointerdown', resume);
      window.removeEventListener('keydown', resume);
      cleanups.forEach(cleanup => cleanup());
      meters.forEach(({ source, analyser }) => { source.disconnect(); analyser.disconnect(); });
      context.close().catch(() => {});
    };
  }, [tiles]);
  return activity;
}
