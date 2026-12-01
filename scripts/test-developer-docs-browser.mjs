import { chromium, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import fs from 'node:fs/promises';
import path from 'node:path';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { pages } from '../src/lib/docs/navigation.mjs';

const folder = await fs.mkdtemp(path.resolve('artifacts/phase5-browser-'));
const portProbe = net.createServer(); await new Promise(resolve => portProbe.listen(0, '127.0.0.1', resolve));
const port = portProbe.address().port; await new Promise(resolve => portProbe.close(resolve));
const base = `http://127.0.0.1:${port}`;
const settings = path.join(folder, 'settings.json'); await fs.writeFile(settings, '{}');
const server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-p', String(port), '-H', '127.0.0.1'], {
  env: { ...process.env, NODE_ENV: 'production', NEXT_DIST_DIR: process.env.NEXT_DIST_DIR || 'artifacts/phase5-production-build', MUVLK_STATE_BACKEND: 'file', MUVLK_PORTAL_TEST_MODE: '1', MUVLK_STORAGE_SECRET: randomBytes(32).toString('hex'), MUVLK_DATA_DIR: path.join(folder, 'data'), MUVLK_BOT_SETTINGS_FILE: settings, SESSION_SECRET: randomBytes(32).toString('hex'), WHATSAPP_BRIDGE_SECRET: '', MUVLK_INTEGRATION_ENABLED: '0' }, stdio: ['ignore', 'pipe', 'pipe'],
});
let log = '', browser;
server.stdout.on('data', data => { log += data; }); server.stderr.on('data', data => { log += data; });
const results = { pages: [], interactions: [], accessibility: [], performance: [], externalRequests: [], errors: [] };
try {
  await expect.poll(async () => { try { return (await fetch(base + '/api/status')).status; } catch { return 0; } }, { timeout: 60000 }).toBe(200);
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, permissions: ['clipboard-read', 'clipboard-write'] });
  await context.route('**/*', route => {
    if (new URL(route.request().url()).origin !== base) { results.externalRequests.push(route.request().url().split('?')[0]); return route.abort(); }
    return route.continue();
  });
  const page = await context.newPage();
  page.on('pageerror', error => results.errors.push(error.message));
  for (const route of [...pages.map(page => page.href), '/developers', '/status', '/developer']) {
    const response = await page.goto(base + route); expect(response.status(), route).toBe(200);
    await expect(page.locator('h1'), route + ' primary heading').toHaveCount(1);
    if (route.startsWith('/docs')) {
      await expect(page.getByLabel('Search documentation')).toBeVisible();
      await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href', 'https://muvlk.vercel.app' + route);
      expect(await page.title()).toContain('Muvlk');
      const brokenAnchors = await page.locator('a[href^="#"]').evaluateAll(links => links.map(a => a.getAttribute('href').slice(1)).filter(id => id && !document.getElementById(id)));
      expect(brokenAnchors, route + ' anchors').toEqual([]);
    }
    const issues = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
    results.accessibility.push({ route, violations: issues.violations.map(v => ({ id: v.id, impact: v.impact, nodes: v.nodes.map(n => n.target) })) });
    // Collect all route findings before the final assertion so one issue does not hide others.
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), route + ' desktop width').toBe(true);
    results.pages.push(route);
    if (['/docs', '/docs/sdk', '/developers'].includes(route)) {
      results.performance.push({ route, ...await page.evaluate(() => {
        const nav = performance.getEntriesByType('navigation')[0];
        return { durationMs: Math.round(nav.duration), domContentLoadedMs: Math.round(nav.domContentLoadedEventEnd), transferBytes: nav.transferSize, resourceCount: performance.getEntriesByType('resource').length };
      }) });
    }
  }
  await page.goto(base + '/docs/rooms');
  const roomBlocks = await page.locator('.docs-article').evaluate(article => {
    const headings = [];
    return [...article.querySelectorAll('h2,h3,h4,pre')].map(node => {
      if (/^H[234]$/.test(node.tagName)) {
        const level = Number(node.tagName.slice(1));
        headings.length = level; headings[level - 1] = node.textContent;
      }
      return { code: node.tagName === 'PRE' ? node.textContent : '', local: headings.some(text => /local development/i.test(text)) };
    }).filter(block => block.code);
  });
  expect(roomBlocks.filter(block => !block.local).every(block => !/(?:https?|wss?):\/\/(?:localhost|127\.0\.0\.1|\[::1\])/.test(block.code))).toBe(true);
  expect(roomBlocks[0].code).toContain("process.env.MUVLK_API_ORIGIN || 'https://muvlk.vercel.app'");
  expect(roomBlocks[0].code).toContain('export async function createRoom');
  expect(roomBlocks.some(block => block.code.includes("fetch('/api/v1/rooms?roomId='"))).toBe(true);
  for (const theme of ['light', 'dark']) {
    await page.setViewportSize({ width: 1440, height: 1000 });
    if (await page.locator('html').getAttribute('data-theme') !== theme) await page.getByRole('button', { name: `Switch to ${theme} theme` }).click();
    for (const width of [1440, 390, 360]) {
      await page.setViewportSize({ width, height: 900 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
      await page.screenshot({ path: path.join(folder, `rooms-${theme}-${width}.png`) });
    }
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.getByRole('button', { name: 'Switch to light theme' }).click();
  results.interactions.push('rendered production room examples, relative browser API, light/dark and 360/390/1440 widths');
  await page.goto(base + '/docs');
  await expect.poll(async () => { await page.keyboard.press('Control+k'); return page.evaluate(() => document.activeElement?.id); }).toBe('docs-search');
  await page.getByLabel('Search documentation').fill('vault');
  await expect(page.locator('#docs-search-results a').first()).toBeVisible();
  const searchTarget = await page.locator('#docs-search-results a').first().getAttribute('href');
  await page.locator('#docs-search-results a').first().click(); await expect(page).toHaveURL(base + searchTarget);
  await page.getByLabel('Search documentation').fill('zzzznonexistent'); await expect(page.locator('#docs-search-results [role=status]')).toContainText('No results');
  await page.keyboard.press('Escape'); await expect(page.getByLabel('Search documentation')).toHaveValue('');
  results.interactions.push('search results, empty state, keyboard shortcut and Escape');
  await page.goto(base + '/docs/quickstart');
  const block = page.locator('.doc-code').first(), code = await block.locator('code').innerText();
  await block.getByRole('button', { name: /Copy/ }).click(); await expect(block.getByRole('status')).toHaveText('Copied');
  expect((await page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, '\n')).toBe(code);
  results.interactions.push('exact clipboard contents');
  await page.getByRole('link', { name: 'Connect two authorized devices', exact: true }).last().click();
  await expect(page).toHaveURL(base + '/docs/quickstart#connect-two-authorized-devices');
  await expect(page.locator('.docs-toc a[aria-current=location]')).toContainText('Local Development');
  results.interactions.push('deep links and active heading');
  await page.screenshot({ path: path.join(folder, 'quickstart-desktop.png') });
  await page.getByRole('button', { name: 'Switch to dark theme' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations).toEqual([]);
  await page.screenshot({ path: path.join(folder, 'quickstart-dark.png') });
  await page.getByRole('button', { name: 'Switch to light theme' }).click();
  await page.goto(base + '/docs/examples'); await page.getByRole('tab', { name: 'JavaScript', exact: true }).focus(); await page.keyboard.press('ArrowRight'); await expect(page.getByRole('tab', { name: 'TypeScript', exact: true })).toHaveAttribute('aria-selected', 'true');
  results.interactions.push('theme and keyboard language tabs');
  await page.goto(base + '/docs/playground');
  const mutations = []; page.on('request', request => { if (!['GET', 'HEAD'].includes(request.method())) mutations.push(request.url()); });
  await page.getByLabel('Test request JSON (no secrets)').fill('{"ttlSeconds":0}'); await expect(page.locator('.docs-builder [role=alert]')).toHaveText('Invalid ttlSeconds range.');
  await page.getByLabel('Test request JSON (no secrets)').fill('{"ttlSeconds":60}'); await expect(page.locator('.docs-builder [role=alert]')).toHaveCount(0);
  expect(mutations).toEqual([]); expect(await page.locator('input[type=password]').count()).toBe(0);
  results.interactions.push('request validation and no mutation or credential input');
  await page.goto(base + '/docs#persistence'); await expect(page).toHaveURL(base + '/docs/rooms#archives');
  results.interactions.push('legacy bookmark redirect');
  const missing = await page.goto(base + '/docs/not-a-page'); expect(missing.status()).toBe(404); await expect(page.locator('h1')).toHaveText('Documentation not found');
  await page.goto(base + '/console'); await expect(page).toHaveURL(base + '/developer');
  results.interactions.push('404 and unauthenticated console redirect');
  await page.goto(base + '/developers'); await page.screenshot({ path: path.join(folder, 'developers-desktop.png') });
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 844 });
    for (const route of ['/', '/developers', '/docs/storage', '/developer', '/status']) {
      await page.goto(base + route);
      await page.evaluate(() => {
        const scroller = document.querySelector('.room-home') || document.scrollingElement;
        scroller.scrollTo({ top: 700, behavior: 'instant' });
      });
      const header = await page.locator('header').first().boundingBox();
      expect(Math.abs(header.y), route + ' pinned navigation at ' + width).toBeLessThan(1);
      expect(header.width, route + ' navigation width').toBeLessThanOrEqual(width);
      if (route.startsWith('/docs')) {
        const heading = page.locator('.docs-article h2').first();
        await heading.locator('a').click();
        await expect.poll(async () => (await heading.boundingBox()).y).toBeGreaterThanOrEqual(header.height);
      }
    }
  }
  results.interactions.push('fixed top navigation on five routes at desktop/mobile widths; unobscured docs anchors');
  await page.setViewportSize({ width: 390, height: 844 });
  for (const route of pages.map(page => page.href)) {
    await page.goto(base + route);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), route + ' mobile width').toBe(true);
  }
  await page.goto(base + '/docs'); await page.getByRole('button', { name: 'Browse docs' }).click();
  await expect(page.getByRole('navigation', { name: 'Documentation', exact: true })).toBeVisible();
  await page.getByRole('navigation', { name: 'Documentation', exact: true }).getByRole('link', { name: 'Encrypted storage' }).click();
  await expect(page).toHaveURL(base + '/docs/storage'); await expect(page.getByRole('button', { name: 'Browse docs' })).toHaveAttribute('aria-expanded', 'false');
  await page.screenshot({ path: path.join(folder, 'storage-mobile.png') });
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations).toEqual([]);
  results.interactions.push('all docs mobile widths and mobile navigation');
  const sitemap = await context.request.get(base + '/sitemap.xml'); expect(sitemap.status()).toBe(200);
  const sitemapText = await sitemap.text(); for (const entry of pages) expect(sitemapText).toContain('https://muvlk.vercel.app' + entry.href);
  const robots = await context.request.get(base + '/robots.txt'); expect(await robots.text()).toContain('Disallow: /console');
  const openapi = await context.request.get(base + '/docs/openapi.json'); const spec = await openapi.json();
  expect(spec.openapi).toBe('3.1.0');
  expect(spec.servers.map(server => server.url)).toEqual(['https://muvlk.vercel.app', 'https://muvlk.onrender.com']);
  results.interactions.push('public sitemap, robots and OpenAPI');
  const status = await (await context.request.get(base + '/api/status')).json();
  expect(status.services.filter(service => service.status === 'operational')).toHaveLength(1);
  expect(status.server).toBeUndefined(); expect(status.telemetry).toBeUndefined();
  expect(new Date(status.timestamp).getTime()).toBeGreaterThan(Date.now() - 10000);
  await page.route('**/api/status', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ status: 'degraded', timestamp: new Date().toISOString(), services: [] }) }));
  await page.goto(base + '/status'); await expect(page.locator('.service-summary h2')).toHaveText('Degraded');
  await page.route('**/api/status', route => route.abort()); await page.getByRole('button', { name: 'Refresh status' }).click(); await expect(page.locator('.service-summary h2')).toHaveText('Unavailable');
  results.interactions.push('truthful health scope, degraded and unavailable states');
  expect(results.accessibility.filter(item => item.violations.length), 'Automated accessibility findings').toEqual([]);
  expect(results.errors).toEqual([]); expect(results.externalRequests).toEqual([]);
  await fs.writeFile(path.join(folder, 'result.json'), JSON.stringify({ passed: true, timestamp: new Date().toISOString(), ...results }, null, 2));
  console.log('PASS: production docs routes, accessibility, mobile, search/copy/tabs, links, status and auth navigation. Evidence: ' + folder);
} catch (error) {
  await fs.writeFile(path.join(folder, 'failure.json'), JSON.stringify({ error: error.message, ...results }, null, 2)); throw error;
} finally { await browser?.close(); server.kill(); await fs.writeFile(path.join(folder, 'server.log'), log); }
