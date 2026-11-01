import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium, expect } from '@playwright/test';
import { startExample } from '../examples/gharwork/server.mjs';
const output = await fs.mkdtemp(path.resolve('../../artifacts/sdk-phase3-example-'));
const example = await startExample({ ttlSeconds: 300, grantTtlSeconds: 120, storageFile: path.join(output, 'history.json') });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const contexts = [], checks = [];
try {
  const pages = [];
  for (const role of ['customer', 'provider']) {
    const context = await browser.newContext(); contexts.push(context); const page = await context.newPage(); pages.push(page);
    await page.goto(example.origin); await expect(page.locator('#mode')).toHaveValue('ephemeral'); await expect(page.locator('#history')).toBeDisabled();
    await page.locator('#user').selectOption(role); await page.locator('#login').click(); await expect(page.locator('#error')).toContainText('Logged in as');
    await page.locator('#mode').selectOption('external'); await page.locator('#unlock-secret').fill('test-only browser demo unlock phrase');
    await page.locator('#create-vault').click(); await expect(page.locator('#error')).toContainText('Saved device created', { timeout: 10000 });
  }
  const [a, b] = pages; await b.locator('#accept').click(); await a.locator('#connect').click(); await b.locator('#connect').click();
  for (const page of pages) await expect(page.locator('#status')).toHaveText('connected', { timeout: 15000 });
  await a.locator('#text').fill('Own-interface encrypted history'); await a.locator('#compose button').click();
  await expect(b.locator('#messages')).toContainText('Own-interface encrypted history'); await expect(a.locator('#persistence')).toContainText('synced');
  checks.push('standalone own UI defaults to ephemeral and exchanges encrypted text with external persistence after explicit vault creation');
  for (const page of pages) {
    await page.reload(); await page.locator('#mode').selectOption('external'); await page.locator('#unlock-secret').fill('test-only browser demo unlock phrase');
    await page.locator('#unlock-vault').click(); await expect(page.locator('#error')).toContainText('restored and unlocked', { timeout: 10000 });
    await page.locator('#history').click(); await expect(page.locator('#messages')).toContainText('Own-interface encrypted history');
    await page.screenshot({ path: path.join(output, page === a ? 'customer-history.png' : 'provider-history.png') });
  }
  checks.push('both example browser interfaces refresh, unlock identical saved devices and decrypt authorized history');
  await a.locator('#connect').click(); await b.locator('#connect').click(); for (const page of pages) await expect(page.locator('#status')).toHaveText('connected', { timeout: 15000 });
  await b.locator('#end').click(); await expect(a.locator('#status')).toHaveText('revoked'); await a.locator('#history').click(); await expect(a.locator('#messages')).toContainText('Own-interface encrypted history');
  await a.locator('#logout').click(); await expect(a.locator('#messages li')).toHaveCount(0);
  assert.equal((await fs.readFile(path.join(output, 'history.json'), 'utf8')).includes('Own-interface encrypted history'), false);
  checks.push('session termination closes SDK channels but authorized retained history remains; logout clears displayed account content');
  await fs.writeFile(path.join(output, 'result.json'), JSON.stringify({ passed: true, checks, realUI: true, realWebRTC: true }, null, 2)); console.log(`Example browser checks: ${checks.length} passed. ${output}`);
} catch (error) { await fs.writeFile(path.join(output, 'result.json'), JSON.stringify({ passed: false, checks, error: error.message }, null, 2)); throw error; }
finally { for (const context of contexts) await context.close(); await browser.close(); await example.close(); }
