import { chromium } from '@playwright/test';
import fs from 'fs';

(async () => {
  const browser = await chromium.launch({ headless: true }); // Use headless or not? Headless is fine.
  try {
    const hostContext = await browser.newContext();
    const guestContext = await browser.newContext();

    const hostPage = await hostContext.newPage();
    const guestPage = await guestContext.newPage();

    console.log('Host: Navigating to local site...');
    await hostPage.goto('http://localhost:3000');
    
    // Wait for the start room button
    await hostPage.waitForSelector('button:has-text("Start a Secure Room")');
    console.log('Host: Click Start Room');
    
    // Fill the display name
    await hostPage.fill('input[placeholder="Enter your display name"]', 'HostSalman');
    
    // Click Initialize
    await hostPage.click('button:has-text("Initialize Room")');
    
    // Wait for room to be created and chat input to appear or just wait for the copy invite button
    await hostPage.waitForSelector('button:has-text("Copy Secure Invite")');
    console.log('Host: Room initialized.');

    // We can't easily read clipboard in headless. So let's extract the URL from the page or click it and read the fragment.
    // The invite link might be in the current URL if the hash is there.
    let inviteUrl = hostPage.url();
    if (!inviteUrl.includes('#')) {
      // Sometimes it's pushed to history, or we can get it from a text box if available.
      // Let's check if we can intercept the clipboard or find it in the DOM.
      // Easiest is to inject a mock clipboard before clicking.
      await hostPage.evaluate(() => {
        window.navigator.clipboard.writeText = async (text) => {
          window.__inviteUrl = text;
        };
      });
      await hostPage.click('button:has-text("Copy Secure Invite")');
      inviteUrl = await hostPage.evaluate(() => window.__inviteUrl);
    }
    
    console.log('Guest: Navigating to', inviteUrl);
    await guestPage.goto(inviteUrl);

    // Guest enters name and requests admission
    await guestPage.waitForSelector('input[placeholder="Enter your display name"]');
    await guestPage.fill('input[placeholder="Enter your display name"]', 'GuestAli');
    
    await guestPage.click('button:has-text("Request Admission")');
    console.log('Guest: Requested admission');
    
    // Host approves
    await hostPage.waitForSelector('button:has-text("Approve")');
    await hostPage.click('button:has-text("Approve")');
    console.log('Host: Approved admission');
    
    // Wait for both to see ONLINE - 2
    await hostPage.waitForSelector('text=ONLINE — 2');
    await guestPage.waitForSelector('text=ONLINE — 2');
    console.log('Both: ONLINE - 2');
    
    // Host sends message
    const msg1 = "MUVLK-APPROVAL-HOST-TO-GUEST-001";
    await hostPage.fill('input[placeholder="Type a message..."]', msg1); // Assuming input selector
    await hostPage.keyboard.press('Enter');
    console.log('Host: Sent message 1');
    
    // Guest receives
    await guestPage.waitForSelector(`text=${msg1}`);
    console.log('Guest: Received message 1');
    
    // Guest sends message
    const msg2 = "MUVLK-APPROVAL-GUEST-TO-HOST-001";
    await guestPage.fill('input[placeholder="Type a message..."]', msg2); // Assuming input selector
    await guestPage.keyboard.press('Enter');
    console.log('Guest: Sent message 2');
    
    // Host receives
    await hostPage.waitForSelector(`text=${msg2}`);
    console.log('Host: Received message 2');
    
    // Unicode message
    const msg3 = "🔐 سلام MUVLK — 你好 — مرحبا — 123";
    await hostPage.fill('input[placeholder="Type a message..."]', msg3);
    await hostPage.keyboard.press('Enter');
    await guestPage.waitForSelector(`text=${msg3}`);
    console.log('Round-trip unicode successful');
    
    console.log('E2E TEST PASSED');
  } catch (err) {
    console.error('Test failed:', err);
  } finally {
    await browser.close();
  }
})();
