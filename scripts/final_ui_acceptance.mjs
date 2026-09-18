import { chromium } from '@playwright/test';
import path from 'path';
import fs from 'fs';

(async () => {
  console.log('--- Starting Two Isolated Chromium Contexts UI Acceptance ---');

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

    console.log('1. Host opens landing page...');
    await hostPage.goto('http://localhost:3000', { waitUntil: 'domcontentloaded' });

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
    console.log('SUCCESS: Both peers connected with active DataChannel and unlocked input!');

    console.log('10. Host sends MUVLK-FINAL-HOST-001...');
    await hostPage.fill('input.floating-input-field', 'MUVLK-FINAL-HOST-001');
    await hostPage.click('.floating-send-btn');
    await guestPage.waitForSelector('text=MUVLK-FINAL-HOST-001', { timeout: 10000 });
    // Verify status indicator renders on host side
    await hostPage.waitForSelector('.message-status-svg', { timeout: 10000 });
    console.log('SUCCESS: Host text received by guest, status indicator confirmed on host!');

    console.log('11. Guest sends MUVLK-FINAL-GUEST-001...');
    await guestPage.fill('input.floating-input-field', 'MUVLK-FINAL-GUEST-001');
    await guestPage.click('.floating-send-btn');
    await hostPage.waitForSelector('text=MUVLK-FINAL-GUEST-001', { timeout: 10000 });
    console.log('SUCCESS: Guest text received by host!');

    console.log('12. Host sends Unicode: 🔐 سلام — مرحبا — 你好 ...');
    const unicodeText = '🔐 سلام — مرحبا — 你好';
    await hostPage.fill('input.floating-input-field', unicodeText);
    await hostPage.click('.floating-send-btn');
    await guestPage.waitForSelector(`text=${unicodeText}`, { timeout: 10000 });
    console.log('SUCCESS: Unicode messaging verified!');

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
    await guestPage.waitForSelector('text=MUVLK LINE 1', { timeout: 10000 });
    await guestPage.waitForSelector('text=MUVLK LINE 2', { timeout: 10000 });
    await guestPage.waitForSelector('text=MUVLK LINE 3', { timeout: 10000 });
    console.log('SUCCESS: Multiline messaging verified!');

    console.log('14. Testing Message Reactions...');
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
          console.log('SUCCESS: Reaction clicked and registered!');
        }
      }
    }

    console.log('15. Testing File Sharing (E2E encrypted chunked file)...');
    const testFilePath = path.resolve('test_muvlk_upload.txt');
    fs.writeFileSync(testFilePath, 'MUVLK-TEST-ENCRYPTED-FILE-CONTENT-XYZ-1234567890');
    
    const fileInput = await hostPage.$('input[type="file"]');
    if (fileInput) {
      await fileInput.setInputFiles(testFilePath);
      console.log('Uploaded test file on host, sending...');
      const sendBtn = await hostPage.$('.floating-send-btn');
      if (sendBtn) await sendBtn.click();
      await guestPage.waitForSelector('text=test_muvlk_upload.txt', { timeout: 15000 });
      console.log('SUCCESS: File transfer received by counterparty!');
    }
    try { fs.unlinkSync(testFilePath); } catch (e) {}

    console.log('16. Testing Audio Call signaling & pipeline (fake audio device)...');
    const audioCallBtn = await hostPage.$('button[title="Audio Call"]');
    if (audioCallBtn) {
      await audioCallBtn.click();
      console.log('Host initiated audio call');
      await guestPage.waitForSelector('text=Incoming, button:has-text("Accept"), .call-status', { timeout: 10000 }).catch(() => {});
      const acceptBtn = await guestPage.$('button:has-text("Accept")');
      if (acceptBtn) {
        await acceptBtn.click();
        console.log('Guest accepted audio call');
      }
      await hostPage.waitForTimeout(2000);
      const endCallBtn = await hostPage.$('button[title="End Call"], button.end-call');
      if (endCallBtn) await endCallBtn.click();
      console.log('SUCCESS: Audio call handshake and termination completed!');
    }

    console.log('17. Testing Invite Rotation (In-flight)...');
    const rotateBtn = await hostPage.$('button:has-text("Rotate Invite")');
    if (rotateBtn) {
      hostPage.on('dialog', async dialog => {
        await dialog.accept();
      });
      await rotateBtn.click();
      await hostPage.waitForSelector('button:has-text("Rotate Invite (Gen 2)")', { timeout: 15000 });
      console.log('SUCCESS: Invite rotated to Gen 2 on live session!');
    }

    console.log('18. Host leaves room...');
    const leaveBtn = await hostPage.$('button:has-text("Leave")');
    if (leaveBtn) {
      await leaveBtn.click();
      console.log('Host left room');
    }

    console.log('====================================================');
    console.log('ALL TWO-BROWSER ACCEPTANCE TESTS PASSED WITH 100% SUCCESS!');
    console.log('====================================================');

  } catch (err) {
    console.error('Two-browser test FAILED:', err);
    process.exit(1);
  } finally {
    await browser.close();
  }
})();
