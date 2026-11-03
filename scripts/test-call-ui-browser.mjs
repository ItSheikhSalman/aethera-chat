import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { chromium, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { transform } from 'next/dist/build/swc/index.js';

const baseline = process.env.CALL_UI_BASELINE;
const out = path.resolve(process.env.CALL_UI_OUT || `artifacts/call-ui-${baseline ? 'before' : 'after'}`);
await fs.mkdir(out, { recursive: true });
const files = new Map();
const source = async file => baseline ? execFileSync('git', ['show', `${baseline}:${file}`], { encoding: 'utf8' }) : fs.readFile(file, 'utf8');
for (const name of ['globals', 'refinements', 'product', 'workspace']) files.set(`/${name}.css`, ['text/css', await source(`src/app/${name}.css`)]);
for (const name of ['react', 'react-dom']) files.set(`/${name}.js`, ['text/javascript', await fs.readFile(`node_modules/${name}/umd/${name}.development.js`)]);
files.set('/react.mjs', ['text/javascript', 'export default window.React; export const {useEffect,useRef,useState,useMemo}=window.React;']);
let panel = await source('src/components/MeetingPanel.js');
if (!baseline) {
  const css = await fs.readFile('src/components/MeetingPanel.module.css', 'utf8');
  const classes = Object.fromEntries([...css.matchAll(/\.([a-zA-Z_][\w-]*)/g)].map(([, name]) => [name, `call_${name}`]));
  files.set('/meeting.css', ['text/css', css.replace(/\.([a-zA-Z_][\w-]*)/g, (_, name) => `.${classes[name]}`)]);
  panel = panel.replace("import styles from './MeetingPanel.module.css';", `const styles = ${JSON.stringify(classes)};`);
  files.set('/callPresentation', ['text/javascript', (await fs.readFile('src/components/callPresentation.js', 'utf8')).replace("from 'react'", "from '/react.mjs'")]);
}
for (const [url, code] of [
  ['/MeetingPanel', panel], ['/Icons', await source('src/components/Icons.js')], ['/utils', await source('src/lib/utils.js')], ['/fixture.js', await fs.readFile('scripts/call-ui-fixture.jsx', 'utf8')],
]) {
  const input = code.replaceAll("from 'react'", "from '/react.mjs'").replaceAll("from '@/lib/utils'", "from '/utils'");
  const compiled = await transform(input, { filename: 'fixture.jsx', jsc: { parser: { syntax: 'ecmascript', jsx: true }, target: 'es2022', transform: { react: { runtime: 'classic' } } }, module: { type: 'es6' } });
  files.set(url, ['text/javascript', compiled.code]);
}
files.set('/', ['text/html', `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Muvlk call UI regression</title>${['globals','refinements','product','workspace', ...(!baseline ? ['meeting'] : [])].map(name => `<link rel="stylesheet" href="/${name}.css">`).join('')}</head><body><button id="outside">Outside call</button><div id="root"></div><script src="/react.js"></script><script src="/react-dom.js"></script><script type="module" src="/fixture.js"></script></body></html>`]);
const server = http.createServer(async (request, response) => {
  if (request.url.startsWith('/fonts/')) {
    const name = path.basename(request.url);
    if (['geist-latin.woff2', 'geist-mono-latin.woff2'].includes(name)) { response.setHeader('Content-Type', 'font/woff2'); response.end(await fs.readFile(`public/fonts/${name}`)); return; }
  }
  const entry = files.get(request.url);
  response.writeHead(entry ? 200 : 404, { 'Content-Type': entry?.[0] || 'text/plain' }); response.end(entry?.[1] || 'Not found');
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--autoplay-policy=no-user-gesture-required'] });
const browserContext = await browser.newContext();
const page = await browserContext.newPage();
const errors = [], checks = [];
page.on('pageerror', error => errors.push(error.message));
const configure = async config => { await page.evaluate(value => window.configureCall(value), config); await page.waitForTimeout(160); };
async function layoutCheck(name, audio) {
  // ResizeObserver and React can settle after the first frame on a busy runner.
  // Retry geometry checks, keeping persistent overflow a failure.
  await expect(async () => {
  const result = await page.evaluate(() => {
    const stage = document.querySelector('[data-call-grid]').getBoundingClientRect();
    const tiles = [...document.querySelectorAll('[data-participant]')].map(tile => { const box = tile.getBoundingClientRect(); return { id: tile.dataset.peerId, x: box.x, y: box.y, w: box.width, h: box.height }; });
    const controls = [...document.querySelectorAll('[aria-label="Call controls"] button')].map(button => {
      const r = button.getBoundingClientRect(); return { label: button.ariaLabel, fits: r.x >= 0 && r.y >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, hit: button.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)) };
    });
    return { portrait: document.querySelector('[data-call-grid]').dataset.portraitFocus === 'true', stage: { x: stage.x, y: stage.y, right: stage.right, bottom: stage.bottom }, tiles, controls, overflow: document.documentElement.scrollWidth > innerWidth || document.documentElement.scrollHeight > innerHeight };
  });
  expect(result.overflow, name).toBe(false);
  expect(result.controls.length).toBe(4);
  for (const control of result.controls) { expect(control.fits, `${name} ${control.label} fits`).toBe(true); expect(control.hit, `${name} ${control.label} clickable`).toBe(true); }
  for (const tile of result.tiles) {
    expect(tile.x, name).toBeGreaterThanOrEqual(result.stage.x - 1); expect(tile.y, name).toBeGreaterThanOrEqual(result.stage.y - 1);
    expect(tile.x + tile.w, name).toBeLessThanOrEqual(result.stage.right + 1); expect(tile.y + tile.h, name).toBeLessThanOrEqual(result.stage.bottom + 1);
    if (!audio) expect(Math.abs(tile.w / tile.h - (result.portrait && tile.id !== 'local' ? 3 / 4 : 16 / 9)), `${name} aspect ratio`).toBeLessThan(.03);
  }
  if (audio) await expect(page.locator('video')).toHaveCount(0);
  }).toPass({ timeout: 3000, intervals: [100, 200, 400] });
  checks.push(name);
}
try {
  await page.goto(`http://127.0.0.1:${server.address().port}`);
  await expect(page.getByRole('dialog', { name: 'Meeting' })).toBeVisible();
  for (const theme of ['light', 'dark']) {
    await page.evaluate(theme => document.documentElement.dataset.theme = theme, theme);
    for (const [width, height] of [[360,800],[390,844],[768,1024],[1024,768],[1440,960],[2560,1440],[844,390]]) {
      await page.setViewportSize({ width, height });
      for (const mode of ['video','audio']) {
        for (const count of [1,2,4,10]) {
          await configure({ mode, count, cameraOff: false, share: false });
          const name = `${mode}-${count}-${theme}-${width}`;
          if (!baseline) await layoutCheck(name, mode === 'audio');
          if ([390,1440].includes(width) || count === 10) await page.screenshot({ path: `${out}/${name}.png` });
        }
      }
      await configure({ mode: 'video', count: 4, share: true });
      if (!baseline) await layoutCheck(`share-${theme}-${width}`, false);
      await page.screenshot({ path: `${out}/share-${theme}-${width}.png` });
    }
    if (!baseline) {
      await page.setViewportSize({ width: 390, height: 844 });
      await configure({ mode: 'audio', count: 4, share: false });
      const audit = await new AxeBuilder({ page }).include('[role="dialog"]').withTags(['wcag2a','wcag2aa','wcag21aa']).analyze();
      await fs.writeFile(`${out}/axe-${theme}.json`, JSON.stringify(audit.violations, null, 2));
      expect(audit.violations, `Accessibility ${theme}`).toEqual([]);
      await configure({ mode: 'video', count: 2 });
      await page.getByRole('button', { name: 'Participants (2)' }).click();
      await expect(page.getByRole('button', { name: 'Close participants' })).toBeFocused();
      const panelAudit = await new AxeBuilder({ page }).include('[role="dialog"]').withTags(['wcag2a','wcag2aa','wcag21aa']).analyze();
      await fs.writeFile(`${out}/axe-video-panel-${theme}.json`, JSON.stringify(panelAudit.violations, null, 2));
      expect(panelAudit.violations, `Video panel accessibility ${theme}`).toEqual([]);
      await page.keyboard.press('Escape');
    }
  }
  if (!baseline) {
    await page.setViewportSize({ width: 1440, height: 960 });
    await configure({ mode: 'audio', count: 2 });
    await page.evaluate(() => window.speak(1, true));
    await expect(page.locator('[data-peer-id="peer-1"]')).toHaveAttribute('data-speaking','true');
    await page.evaluate(() => window.speak(1, false));
    await expect(page.locator('[data-peer-id="peer-1"]')).toHaveAttribute('data-speaking','false');
    await page.evaluate(() => window.speak(0, true));
    await expect(page.locator('[data-peer-id="local"]')).toHaveAttribute('data-speaking','true');
    await page.getByTitle('Mute', { exact: true }).click();
    await expect(page.locator('[data-peer-id="local"]')).toHaveAttribute('data-speaking','false');
    checks.push('Real Web Audio activity, silence and mute');
    await page.getByTitle('Turn Camera On', { exact: true }).click();
    await expect(page.locator('[data-call-mode="video"]')).toBeVisible();
    const preview = page.locator('[data-preview="true"]');
    const before = await preview.boundingBox();
    const handle = page.getByRole('button', { name: 'Move self preview' });
    await handle.focus(); await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowUp');
    const moved = await preview.boundingBox(); expect(moved.x).toBeLessThan(before.x); expect(moved.y).toBeLessThan(before.y);
    const grip = await handle.boundingBox();
    await page.mouse.move(grip.x + grip.width / 2, grip.y + 10); await page.mouse.down(); await page.mouse.move(grip.x - 100, grip.y - 100, { steps: 6 }); await page.mouse.up();
    expect((await preview.boundingBox()).x).toBeLessThan(moved.x);
    await page.setViewportSize({ width: 360, height: 800 }); await page.waitForTimeout(160); await layoutCheck('Dragged preview after resize', false);
    await page.getByRole('button', { name: 'Participants (2)' }).click();
    await expect(page.getByRole('complementary', { name: 'Call participants' })).toBeVisible();
    await page.screenshot({ path: `${out}/participants-mobile.png` });
    await page.keyboard.press('Escape'); await expect(page.getByRole('button', { name: 'Participants (2)' })).toBeFocused();
    await configure({ notice: { message: 'Could not access your camera. Check browser permissions.', type: 'error' } });
    await expect(page.getByText('Could not access your camera. Check browser permissions.', { exact: true })).toBeVisible();
    await layoutCheck('Permission notice keeps call controls clear', false);
    await page.screenshot({ path: `${out}/camera-permission-notice.png` });
    await configure({ notice: undefined });
    for (const state of ['joining','connecting','disconnected','failed','connected']) {
      await configure({ state });
      await expect(page.getByRole('dialog')).toHaveAttribute('data-connection', state === 'disconnected' ? 'reconnecting' : state);
      await page.screenshot({ path: `${out}/state-${state}.png` });
    }
    await configure({ count: 3 }); await expect(page.getByText('Jordan Lee joined the call', { exact: true })).toBeVisible();
    await configure({ count: 2 }); await expect(page.getByText('Jordan Lee left the call', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Gallery view', exact: true }).click(); await expect(page.locator('[data-call-grid]')).toHaveAttribute('data-layout','gallery');
    await page.getByRole('button', { name: 'Pin Sam Rivera', exact: true }).click(); await expect(page.locator('[data-call-grid]')).toHaveAttribute('data-layout','spotlight');
    const firstButton = page.getByRole('dialog').getByRole('button').first();
    await firstButton.focus(); await page.keyboard.press('Shift+Tab');
    await expect(page.getByRole('button', { name: 'Leave call', exact: true })).toBeFocused();
    await page.keyboard.press('Tab'); await expect(firstButton).toBeFocused();
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.evaluate(() => window.speak(1, true));
    await expect(page.locator('[data-peer-id="peer-1"]')).toHaveAttribute('data-speaking','true');
    expect(await page.locator('[data-peer-id="peer-1"] i').first().evaluate(el => getComputedStyle(el).animationName)).toBe('none');
    await page.getByRole('button', { name: 'Leave call', exact: true }).click();
    await expect(page.getByText('Call ended', { exact: true })).toBeVisible();
    expect(await page.evaluate(() => window.testTracks.every(track => track.readyState === 'live'))).toBe(true);
    checks.push('Camera upgrade, drag/keyboard, panel, connection states, membership, gallery/pin, reduced motion, no track mutation on unmount');
  }
  expect(errors).toEqual([]);
  await fs.writeFile(`${out}/result.json`, JSON.stringify({ passed: true, baseline, checks, errors }, null, 2));
  console.log(`PASS: ${checks.length} call UI browser checks. ${out}`);
} catch (error) {
  await page.screenshot({ path: `${out}/failure.png` });
  await fs.writeFile(`${out}/result.json`, JSON.stringify({ passed: false, baseline, checks, errors, failure: error.stack }, null, 2));
  throw error;
} finally { await browser.close(); await new Promise(resolve => server.close(resolve)); }
