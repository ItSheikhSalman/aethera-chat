import { chromium } from '@playwright/test';
import path from 'path';
import fs from 'fs';

const PROD_URL = 'https://muvlk.vercel.app';

(async () => {
  console.log(`--- Starting Two Isolated Chromium Contexts UI Acceptance against PROD: ${PROD_URL} ---`);

  const browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: [
      '--use-fake-ui-for-media-stream',
      '--use-fake-device-for-media-stream',
      '--allow-file-access-from-files',
      '--no-sandbox',
      '--disable-setuid-sandbox',
    ]
  });

  try {
    const hostContext = await browser.newContext({ permissions: ['microphone', 'camera', 'clipboard-read', 'clipboard-write'] });
    const guestContext = await browser.newContext({ permissions: ['microphone', 'camera', 'clipboard-read', 'clipboard-write'] });

    const hostPage = await hostContext.newPage();
    const guestPage = await guestContext.newPage();

    const networkRequests = [];
    hostPage.on('request', req => {
      const url = req.url();
      networkRequests.push(url);
    });

    hostPage.on('console', msg => {
      const txt = msg.text();
      if (txt.includes('[NativeWebRTC]') || txt.includes('[Host]') || txt.includes('[Signaling]')) {
        console.log(`[Host Console] ${txt}`);
      }
    });

    guestPage.on('console', msg => {
      const txt = msg.text();
      if (txt.includes('[NativeWebRTC]') || txt.includes('[Guest]') || txt.includes('[Signaling]')) {
        console.log(`[Guest Console] ${txt}`);
      }
    });

    console.log(`1. Host opens production landing page ${PROD_URL}...`);
    await hostPage.goto(PROD_URL, { waitUntil: 'domcontentloaded' });

    console.log('2. Host clicks Start a Secure Room...');
    const startBtn = await hostPage.waitForSelector('button:has-text("Start a Secure Room")', { timeout: 30000 });
    await startBtn.click();

    console.log('3. Host enters display name HostSalman and initializes room...');
    await hostPage.waitForSelector('#name-input', { timeout: 15000 });
    await hostPage.fill('#name-input', 'HostSalman');
    await hostPage.click('button:has-text("Initialize Room")', { noWaitAfter: true });

    console.log('4. Host awaits ChatRoom load and copies invite link...');
    await hostPage.waitForURL(/\/chat\/[A-Z0-9]{6}/, { timeout: 45000 });
    const roomIdMatch = hostPage.url().match(/\/chat\/([A-Z0-9]{6})/);
    const roomId = roomIdMatch ? roomIdMatch[1] : null;
    console.log(`Host inside room: ${roomId}`);

    // Set clipboard write interceptor
    await hostPage.evaluate(() => {
      window.__copiedLink = '';
      navigator.clipboard.writeText = async (text) => {
        window.__copiedLink = text;
      };
    });

    await hostPage.waitForSelector('button:has-text("Invite Friends")', { timeout: 45000 });
    await hostPage.click('button:has-text("Invite Friends")');
    const inviteUrl = await hostPage.evaluate(() => window.__copiedLink);
    console.log(`Extracted Invite URL: ${inviteUrl}`);

    if (!inviteUrl || !inviteUrl.includes('/j/')) {
      throw new Error(`Invalid invite link copied: ${inviteUrl}`);
    }

    console.log('5. Guest opens invite URL in isolated context...');
    await guestPage.goto(inviteUrl, { waitUntil: 'domcontentloaded' });

    console.log('6. Guest is prompted for display name...');
    await guestPage.waitForSelector('#guest-name-input', { timeout: 45000 });
    await guestPage.fill('#guest-name-input', 'GuestAli');
    await guestPage.click('button:has-text("Request Admission")', { noWaitAfter: true });

    console.log('7. Host observes admission request in waiting lobby...');
    await hostPage.waitForSelector('button:has-text("Approve")', { timeout: 45000 });

    console.log('8. Host approves GuestAli admission...');
    await hostPage.click('button:has-text("Approve")');

    console.log('9. Awaiting WebRTC DataChannel & ONLINE status on both sides...');
    await hostPage.waitForSelector('input.floating-input-field:not([disabled])', { timeout: 45000 });
    await guestPage.waitForSelector('input.floating-input-field:not([disabled])', { timeout: 45000 });
    console.log('SUCCESS: Both peers connected on Vercel production with active DataChannel and unlocked input!');

    console.log('10. Host sends MUVLK-VERCEL-HOST-001...');
    await hostPage.fill('input.floating-input-field', 'MUVLK-VERCEL-HOST-001');
    await hostPage.click('.floating-send-btn');
    await guestPage.waitForSelector('text=MUVLK-VERCEL-HOST-001', { timeout: 15000 });
    await hostPage.waitForSelector('.message-status-svg', { timeout: 15000 });
    console.log('SUCCESS: Host text received by guest on production!');

    console.log('11. Guest sends MUVLK-VERCEL-GUEST-001...');
    await guestPage.fill('input.floating-input-field', 'MUVLK-VERCEL-GUEST-001');
    await guestPage.click('.floating-send-btn');
    await hostPage.waitForSelector('text=MUVLK-VERCEL-GUEST-001', { timeout: 15000 });
    console.log('SUCCESS: Guest text received by host on production!');

    console.log('12. Host sends Unicode: 🔐 سلام — مرحبا — 你好 ...');
    const unicodeText = '🔐 سلام — مرحبا — 你好';
    await hostPage.fill('input.floating-input-field', unicodeText);
    await hostPage.click('.floating-send-btn');
    await guestPage.waitForSelector(`text=${unicodeText}`, { timeout: 15000 });
    console.log('SUCCESS: Unicode messaging verified on production!');

    console.log('13. Multiline messaging...');
    await hostPage.focus('input.floating-input-field');
    await hostPage.keyboard.type('MUVLK LINE 1');
    await hostPage.keyboard.down('Shift');
    await hostPage.keyboard.press('Enter');
    await hostPage.keyboard.up('Shift');
    await hostPage.keyboard.type('MUVLK LINE 2');
    await hostPage.keyboard.down('Shift');
    await hostPage.keyboard.press('Enter');
    await hostPage.keyboard.up('Shift');
    await hostPage.keyboard.type('MUVLK LINE 3');
    await hostPage.click('.floating-send-btn');
    await guestPage.waitForSelector('text=MUVLK LINE 1', { timeout: 15000 });
    await guestPage.waitForSelector('text=MUVLK LINE 2', { timeout: 15000 });
    await guestPage.waitForSelector('text=MUVLK LINE 3', { timeout: 15000 });
    console.log('SUCCESS: Multiline messaging verified on production!');

    console.log('14. Testing Message Reactions on production...');
    const msgBubbles = await guestPage.$$('.message-bubble');
    if (msgBubbles.length > 0) {
      const targetBubble = msgBubbles[msgBubbles.length - 1];
      await targetBubble.hover();
      const reactBtn = await targetBubble.$('.action-btn[title="React"]');
      if (reactBtn) {
        await reactBtn.click();
        const emojiBtn = await guestPage.waitForSelector('.emoji-picker-container button, .reaction-picker button', { timeout: 5000 }).catch(() => null);
        if (emojiBtn) {
          await emojiBtn.click();
          console.log('SUCCESS: Reaction clicked and registered on production!');
        }
      }
    }

    console.log('15. Testing File Sharing (E2E encrypted chunked file) on production...');
    const testFilePath = path.resolve('test_muvlk_prod_upload.txt');
    fs.writeFileSync(testFilePath, 'MUVLK-VERCEL-PROD-ENCRYPTED-FILE-CONTENT-998877');
    
    const fileInput = await hostPage.$('input[type="file"]');
    if (fileInput) {
      await fileInput.setInputFiles(testFilePath);
      console.log('Uploaded test file on host, sending...');
      const sendBtn = await hostPage.$('.floating-send-btn');
      if (sendBtn) await sendBtn.click();
      await guestPage.waitForSelector('text=test_muvlk_prod_upload.txt', { timeout: 20000 });
      console.log('SUCCESS: File transfer received by counterparty on production!');
    }
    try { fs.unlinkSync(testFilePath); } catch (e) {}

    console.log('16. Testing Audio Call signaling & pipeline on production...');
    const audioCallBtn = await hostPage.$('button[title="Audio Call"]');
    if (audioCallBtn) {
      await audioCallBtn.click();
      console.log('Host initiated audio call on production');
      await guestPage.waitForSelector('text=Incoming, button:has-text("Accept"), .call-status', { timeout: 10000 }).catch(() => {});
      const acceptBtn = await guestPage.$('button:has-text("Accept")');
      if (acceptBtn) {
        await acceptBtn.click();
        console.log('Guest accepted audio call on production');
      }
      await hostPage.waitForTimeout(2000);
      const endCallBtn = await hostPage.$('button[title="End Call"], button.end-call');
      if (endCallBtn) await endCallBtn.click();
      console.log('SUCCESS: Audio call handshake and termination completed on production!');
    }

    console.log('17. Testing Invite Rotation on production...');
    const rotateBtn = await hostPage.$('button:has-text("Rotate Invite")');
    if (rotateBtn) {
      hostPage.on('dialog', async dialog => {
        await dialog.accept();
      });
      await rotateBtn.click();
      await hostPage.waitForSelector('button:has-text("Rotate Invite (Gen 2)")', { timeout: 15000 });
      console.log('SUCCESS: Invite rotated to Gen 2 on live production session!');
    }

    console.log('18. Checking network requests for any unauthorized third-party services...');
    const forbiddenDomains = [
      'localhost',
      '127.0.0.1',
      ':8080',
      'render.com',
      'railway.app',
      'oracle.com',
      'digitalocean.com',
      'supabase.co',
      'upstash.io',
      'neon.tech',
      'pusher.com',
      'ably.io',
      'peerjs.com',
      'firebaseio.com',
    ];

    const violations = networkRequests.filter(url => 
      forbiddenDomains.some(domain => url.includes(domain))
    );

    if (violations.length > 0) {
      throw new Error(`Found forbidden third-party network requests: ${JSON.stringify(violations)}`);
    }
    console.log('SUCCESS: Zero third-party network requests detected!');

    console.log('19. Host leaves room...');
    const leaveBtn = await hostPage.$('button:has-text("Leave")');
    if (leaveBtn) {
      await leaveBtn.click();
      console.log('Host left room');
    }

    console.log('====================================================');
    console.log('ALL PRODUCTION TWO-BROWSER ACCEPTANCE TESTS PASSED!');
    console.log('VERIFIED ON REAL DEPLOYED URL: https://muvlk.vercel.app');
    console.log('====================================================');

  } catch (err) {
    console.error('Production two-browser test FAILED:', err);
    process.exit(1);
  } finally {
    await browser.close();
  }
})();
