import { chromium } from '@playwright/test';
for (const flags of [[], ['--disable-gpu'], ['--disable-video-capture-use-gpu-memory-buffer']]) {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', ...flags] });
  try {
    const page = await browser.newPage({ permissions: ['camera', 'microphone'] });
    await page.goto('http://localhost:3000');
    console.log(JSON.stringify({ flags, result: await page.evaluate(async () => {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 360 } }, audio: false });
      const initial = stream.getVideoTracks()[0].readyState;
      const video = document.createElement('video'); video.muted = true; video.srcObject = stream; await video.play().catch(() => {});
      await new Promise(r => setTimeout(r, 2500));
      const result = { initial, final: stream.getVideoTracks()[0].readyState, width: video.videoWidth, frames: video.getVideoPlaybackQuality().totalVideoFrames };
      stream.getTracks().forEach(t => t.stop()); return result;
    }) }));
  } finally { await browser.close(); }
}
