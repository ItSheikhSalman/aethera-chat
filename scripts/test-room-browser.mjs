import { chromium, expect } from '@playwright/test';
import fs from 'node:fs/promises';

const base = process.env.TEST_BASE_URL || 'http://localhost:3000';
const encryptedMedia = process.env.TEST_MEDIA_E2EE === '1';
const out = encryptedMedia ? 'artifacts/room-browser-e2ee' : 'artifacts/room-browser';
await fs.mkdir(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: [
  '--disable-gpu',
  '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream',
  '--auto-select-desktop-capture-source=Entire screen',
] });
const pages = [];
const errors = [];
let encryptedFileTransfer = false;
async function participant(name) {
  const context = await browser.newContext({ permissions: ['camera', 'microphone'], viewport: { width: 1440, height: 960 } });
  const page = await context.newPage();
  await page.addInitScript(({ encryptedMedia }) => {
    localStorage.setItem('muvlk_media_e2ee', encryptedMedia ? '1' : '0');
    // Use deterministic synthetic display media; never capture the user's desktop.
    window.__testCapturedTracks = [];
    window.__testMediaEvents = [];
    const getMedia = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async constraints => {
      if (window.__denyCapture) throw new DOMException('Test permission denial', 'NotAllowedError');
      let stream;
      try { stream = await getMedia(constraints); }
      catch (error) { window.__testMediaEvents.push({ event: 'capture-error', name: error.name, message: error.message }); throw error; }
      for (const track of stream.getTracks()) {
        window.__testMediaEvents.push({ event: 'capture', kind: track.kind, ready: track.readyState });
        const stop = track.stop.bind(track);
        track.stop = () => { window.__testMediaEvents.push({ event: 'stop', kind: track.kind, stack: new Error().stack }); stop(); };
        track.addEventListener('ended', () => window.__testMediaEvents.push({ event: 'ended', kind: track.kind }));
      }
      window.__testCapturedTracks.push(...stream.getTracks());
      return stream;
    };
    navigator.mediaDevices.getDisplayMedia = async () => {
      const canvas = document.createElement('canvas');
      canvas.width = 960; canvas.height = 540;
      const ctx = canvas.getContext('2d');
      let frame = 0;
      const timer = setInterval(() => {
        ctx.fillStyle = '#4b287c'; ctx.fillRect(0, 0, 960, 540);
        ctx.fillStyle = '#ffffff'; ctx.fillRect((frame++ * 8) % 900, 100, 60, 60);
      }, 50);
      const stream = canvas.captureStream(20);
      const track = stream.getVideoTracks()[0];
      const stop = track.stop.bind(track);
      track.stop = () => { clearInterval(timer); stop(); };
      window.__testCapturedTracks.push(track);
      return stream;
    };
    const NativePC = window.RTCPeerConnection;
    window.__testPCs = [];
    window.RTCPeerConnection = class extends NativePC {
      constructor(...args) { super(...args); window.__testPCs.push(this); }
    };
  }, { encryptedMedia });
  pages.push(page);
  page.on('pageerror', error => { errors.push(`${name}: ${error.message}`); console.error(name, error); });
  page.on('console', msg => { if (msg.type() === 'error') console.log(`${name}: ${msg.text().slice(0, 350)}`); });
  return page;
}
async function displaysSharedScreen(page) {
  return page.locator('[data-participant="remote"] video').evaluate(video => {
    if (!video.videoWidth || video.readyState < 2) return false;
    const sample = document.createElement('canvas');
    sample.width = sample.height = 1;
    const context = sample.getContext('2d');
    context.drawImage(video, 0, 0, 1, 1);
    const [red, green, blue] = context.getImageData(0, 0, 1, 1).data;
    // The synthetic share is purple at every negotiated WebRTC resolution.
    return Math.abs(red - 75) < 16 && Math.abs(green - 40) < 16 && Math.abs(blue - 124) < 16;
  });
}

async function remoteVideo(page, count) {
  await expect.poll(() => page.locator('video').evaluateAll(videos => videos.filter(v =>
    !v.muted && v.srcObject && v.videoWidth > 0 && v.readyState >= 2 && !v.paused &&
    v.getVideoPlaybackQuality().totalVideoFrames > 5
  ).length), { timeout: 30000, message: 'Remote video must actually decode and play frames' }).toBeGreaterThanOrEqual(count);
}
try {
  const host = await participant('Host');
  await host.goto(base, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await host.locator('[data-ready="true"]').waitFor();
  await host.screenshot({ path: `${out}/home.png` });
  await host.locator('input[placeholder*="display name"]').first().fill('Test Host');
  await host.locator('.room-options > summary').click();
  await host.getByLabel('Require host approval').check();
  await host.locator('.mv-hero-dock').getByRole('button', { name: /Initialize Room|Create room|Start room/i }).last().click();
  await host.waitForURL(/\/chat\/[A-Z0-9]{6}/);
  await host.getByTitle('Room security', { exact: true }).click();
  await expect(host.getByRole('region', { name: 'Negotiated encryption' })).toContainText('after a peer completes the handshake');
  await host.getByLabel('Close security details').click();
  await host.evaluate(() => { navigator.clipboard.writeText = async value => { window.__testInvite = value; }; });
  await host.getByRole('button', { name: /Invite Friends|Copy.*Invite/i }).first().click();
  const invite = await host.evaluate(() => window.__testInvite);
  const inviteUrl = new URL(invite || '', base);
  if (inviteUrl.origin !== new URL(base).origin || !/^\/j\/[A-Z0-9]{6}$/.test(inviteUrl.pathname)) throw new Error('Missing room invite');
  console.log('Room created with host approval; room invite captured.');
  const guest = await participant('Guest');
  await guest.goto(invite);
  await guest.locator('#guest-name-input').fill('Test Guest');
  await guest.getByRole('button', { name: 'Request Admission' }).click();
  await host.getByRole('button', { name: /Approve/ }).first().click({ timeout: 45000 });
  const input = page => page.locator('.floating-input-field');
  await expect(input(guest)).toBeEnabled({ timeout: 45000 });
  await input(host).fill('Private regression message');
  await host.locator('.floating-send-btn').click();
  await expect(guest.getByText('Private regression message', { exact: true })).toBeVisible({ timeout: 20000 });
  console.log('Encrypted chat delivered.');
  await host.getByTitle('Room security', { exact: true }).click();
  const suites = host.getByRole('region', { name: 'Negotiated encryption' });
  await expect(suites).toContainText('Test Guest');
  await expect(suites).toContainText(/ML-KEM-(768|1024)/);
  await host.getByLabel('Close security details').click();
  const fileBytes = Buffer.from('Phase 2 standard encrypted attachment regression.\n'.repeat(1700));
  await host.locator('input[type="file"]').setInputFiles({ name: 'phase2-regression.txt', mimeType: 'text/plain', buffer: fileBytes });
  await host.locator('.floating-send-btn').click();
  const receivedFile = guest.locator('.message-file-doc').filter({ has: guest.locator('.file-name', { hasText: 'phase2-regression.txt' }) });
  await expect(receivedFile).toBeVisible({ timeout: 30000 });
  const downloadPromise = guest.waitForEvent('download', { timeout: 30000 });
  await receivedFile.click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('phase2-regression.txt');
  expect(await fs.readFile(await download.path())).toEqual(fileBytes);
  encryptedFileTransfer = true;
  console.log(`PASS: encrypted file transfer downloads all ${fileBytes.length} original bytes.`);
  for (const page of [host, guest]) {
    expect(await page.evaluate(() => [...Object.keys(localStorage), ...Object.keys(sessionStorage)]
      .filter(key => /^(muvlk:chat:|muvlk:room:|muvlk_reactions_|muvlk_myreactions_|muvlk_call_active_)/.test(key)))).toEqual([]);
  }
  await host.screenshot({ path: `${out}/chat.png` });
  await host.getByTitle('Video Call', { exact: true }).click();
  await guest.getByRole('button', { name: /Accept|Answer/ }).click({ timeout: 20000 });
  await Promise.all([remoteVideo(host, 1), remoteVideo(guest, 1)]);
  if (encryptedMedia) {
    for (const page of [host, guest]) {
      expect(await page.evaluate(() => window.__testPCs.filter(pc => pc.connectionState === 'connected').every(pc =>
        [...pc.getSenders(), ...pc.getReceivers()].filter(endpoint => endpoint.track).every(endpoint => endpoint.transform instanceof RTCRtpScriptTransform)
      ))).toBe(true);
    }
  }
  console.log('PASS: two-way video decodes in both isolated browser contexts.');
  await host.screenshot({ path: `${out}/video.png` });
  for (const theme of ['light', 'dark']) {
    await guest.evaluate(theme => document.documentElement.dataset.theme = theme, theme);
    for (const [width, height] of [[360,800],[390,844],[768,1024],[1024,768],[1440,960],[2560,1440],[844,390]]) {
      await guest.setViewportSize({ width, height });
      await expect.poll(() => guest.locator('[aria-label="Call controls"] button').evaluateAll(buttons => buttons.every(button => {
        const rect = button.getBoundingClientRect();
        return rect.left >= 0 && rect.top >= 0 && rect.right <= innerWidth && rect.bottom <= innerHeight && button.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
      }))).toBe(true);
      expect(await guest.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.documentElement.scrollHeight <= innerHeight)).toBe(true);
      await guest.screenshot({ path: `${out}/video-${theme}-${width}.png` });
    }
  }
  await guest.setViewportSize({ width: 1440, height: 960 });
  console.log('PASS: live encrypted video in light/dark at 360, 390, 768, 1024, 1440, 2560 and landscape; controls visible and clickable.');
  await host.getByTitle('Share Screen', { exact: true }).click();
  await expect.poll(() => displaysSharedScreen(guest), { timeout: 20000 }).toBe(true);
  await guest.screenshot({ path: `${out}/screen.png` });
  await guest.getByTitle('Gallery view').click();
  await expect(guest.locator('[data-call-grid]')).toHaveAttribute('data-layout', 'gallery');
  await host.getByTitle('Share Screen', { exact: true }).click();
  await expect.poll(() => displaysSharedScreen(guest), { timeout: 20000 }).toBe(false);
  await host.getByTitle('Turn Camera Off', { exact: true }).click();
  await expect(guest.locator('[data-participant="remote"] [data-call-avatar]')).toContainText('Camera off');
  await host.getByTitle('Turn Camera On', { exact: true }).click();
  await Promise.all([remoteVideo(host, 1), remoteVideo(guest, 1)]);
  await guest.setViewportSize({ width: 390, height: 844 });
  expect(await guest.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await guest.screenshot({ path: `${out}/mobile-call.png` });
  await guest.setViewportSize({ width: 1440, height: 960 });
  const leave = async () => {
    await host.getByTitle('End Call', { exact: true }).click();
    await expect(host.getByRole('dialog', { name: 'Meeting', exact: true })).toHaveCount(0);
    await expect(guest.getByRole('dialog', { name: 'Meeting', exact: true })).toHaveCount(0);
    for (const page of [host, guest]) {
      expect(await page.evaluate(() => window.__testCapturedTracks.every(track => track.readyState === 'ended'))).toBe(true);
    }
  };
  await leave();
  console.log('PASS: screen replacement, camera restoration, gallery, mobile layout and media cleanup.');
  await host.getByTitle('Audio Call', { exact: true }).click();
  await guest.getByRole('button', { name: /Accept|Answer/ }).click({ timeout: 20000 });
  await expect(guest.locator('[data-call-mode="audio"]')).toBeVisible();
  await expect(guest.locator('[data-participant="local"] [data-call-avatar]')).toContainText('Test Guest');
  await expect(guest.locator('[data-call-mode="audio"] video')).toHaveCount(0);
  await expect.poll(() => guest.locator('[data-participant="remote"] audio').evaluate(audio => !audio.paused && audio.readyState >= 2)).toBe(true);
  await guest.screenshot({ path: `${out}/audio.png` });
  await host.getByTitle('Share Screen', { exact: true }).click();
  await remoteVideo(guest, 1);
  await expect.poll(() => displaysSharedScreen(guest), { timeout: 20000 }).toBe(true);
  await host.getByTitle('Share Screen', { exact: true }).click();
  await host.getByTitle('Turn Camera On', { exact: true }).click();
  await remoteVideo(guest, 1);
  await leave();
  console.log('PASS: repeated call, screen sharing from audio-only and camera upgrade.');
  if (encryptedMedia) {
    const captureCount = await guest.evaluate(() => window.__testCapturedTracks.length);
    await guest.getByTitle('User settings').click();
    await guest.getByRole('switch', { name: 'Additional call encryption', exact: true }).click();
    await expect(guest.getByRole('switch', { name: 'Additional call encryption', exact: true })).toHaveAttribute('aria-checked', 'false');
    await guest.getByRole('button', { name: 'Close settings' }).click();
    await host.getByTitle('Video Call', { exact: true }).click();
    await expect(host.getByRole('dialog', { name: 'Meeting', exact: true })).toHaveCount(0, { timeout: 20000 });
    await expect(guest.getByRole('dialog', { name: 'Meeting', exact: true })).toHaveCount(0);
    expect(await guest.evaluate(() => window.__testCapturedTracks.length)).toBe(captureCount);
    await guest.getByTitle('User settings').click();
    await guest.getByRole('switch', { name: 'Additional call encryption', exact: true }).click();
    await guest.getByRole('button', { name: 'Close settings' }).click();
    console.log('PASS: a real ON/OFF encryption mismatch rejects the call before recipient capture.');
  }
  await guest.evaluate(() => { window.__denyCapture = true; });
  await host.getByTitle('Video Call', { exact: true }).click();
  await guest.getByRole('button', { name: /Accept|Answer/ }).click({ timeout: 20000 });
  await expect(guest.getByRole('dialog', { name: 'Meeting', exact: true })).toHaveCount(0);
  await expect(host.getByRole('dialog', { name: 'Meeting', exact: true })).toHaveCount(0);
  await expect(guest.getByText('Microphone permission denied. Allow access in your browser to answer.', { exact: true })).toBeVisible();
  await guest.screenshot({ path: `${out}/permission-denied.png` });
  await expect(host.getByText('Call ended', { exact: true }).last()).toBeVisible();
  await host.screenshot({ path: `${out}/call-ended.png` });
  await guest.evaluate(() => { window.__denyCapture = false; });
  await input(guest).fill('Chat still works after calls');
  await guest.locator('.floating-send-btn').click();
  await expect(host.getByText('Chat still works after calls', { exact: true })).toBeVisible();
  console.log('PASS: failed answer releases media and chat remains connected.');
  expect(errors).toEqual([]);
  await fs.writeFile(`${out}/result.json`, JSON.stringify({ passed: true, encryptedMedia, encryptedFileTransfer, syntheticDisplayCapture: true, errors }, null, 2));
} catch (error) {
  await fs.writeFile(`${out}/result.json`, JSON.stringify({ passed: false, encryptedMedia, encryptedFileTransfer, syntheticDisplayCapture: true, errors, failure: error.message }, null, 2));
  for (let i = 0; i < pages.length; i++) {
    console.log('MEDIA', i, JSON.stringify(await pages[i].evaluate(async () => ({
      events: window.__testMediaEvents,
      media: [...document.querySelectorAll('video,audio')].map(v => ({ tag: v.tagName, muted: v.muted, paused: v.paused, width: v.videoWidth, tracks: v.srcObject?.getTracks().map(t => ({kind:t.kind, ready:t.readyState, enabled:t.enabled, muted:t.muted, settings:t.getSettings()})) })),
      connections: await Promise.all((window.__testPCs || []).map(async pc => ({ state: pc.connectionState, signaling: pc.signalingState, transceivers: pc.getTransceivers().map(t => ({direction:t.direction,current:t.currentDirection,send:t.sender.track?.kind,recv:t.receiver.track?.kind})), stats: [...(await pc.getStats()).values()].filter(s => ['inbound-rtp','outbound-rtp'].includes(s.type)).map(s=>({type:s.type,kind:s.kind,framesDecoded:s.framesDecoded,framesEncoded:s.framesEncoded,bytesReceived:s.bytesReceived,bytesSent:s.bytesSent})) })))
    })).catch(() => 'unavailable'),null,2));
    await pages[i].screenshot({ path: `${out}/failure-${i}.png` }).catch(() => {});
    await fs.writeFile(`${out}/failure-${i}.txt`, await pages[i].locator('body').innerText().catch(() => '')).catch(() => {});
  }
  console.error(error);
  process.exitCode = 1;
} finally {
  await browser.close();
}
