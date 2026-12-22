// Regenerates the README media in docs/: one screenshot per stage, a short
// animated GIF tour and a WebM trailer. The final stage is deliberately left
// out of all of them: it is a surprise for players who get that far. Uses the built-in autopilot (?demo=1).
// Run with: npm run media
import { mkdirSync, writeFileSync, renameSync, rmSync } from 'node:fs';
import { chromium } from 'playwright';
import gifenc from 'gifenc';
import { serve } from './serve.mjs';

const { GIFEncoder, quantize, applyPalette } = gifenc;
const PORT = 8126, URL = `http://127.0.0.1:${PORT}/?demo=1&mute=1&seed=1986`;
const NAMES = ['classic', 'infection', 'acid', 'geometry', 'desktop', 'invaders', 'corruption'];
const only = process.argv[2]; // "shots" | "gif" | "video" | undefined (all)
mkdirSync('docs', { recursive: true });
const server = await serve(PORT);
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const go = (page, n) => page.evaluate((n) => { const b = window.__brickmas; b.start(n); b.game.s.autopilot = true; }, n);

if (!only || only === 'shots') {
  const page = await browser.newPage({ viewport: { width: 880, height: 772 } });
  await page.goto(`http://127.0.0.1:${PORT}/?mute=1`);
  await page.waitForTimeout(1500);
  await page.locator('#win').screenshot({ path: 'docs/title.png' });
  await page.goto(URL);
  for (let n = 0; n < NAMES.length; n++) {
    await go(page, n);
    await page.waitForTimeout(n === 4 ? 9000 : 6500);
    await page.locator('#win').screenshot({ path: `docs/stage-${n}-${NAMES[n]}.png` });
    console.log('shot', NAMES[n]);
  }
  await page.close();
}

if (!only || only === 'gif') {
  const GW = 384, GH = 288, MS = 90;
  const page = await browser.newPage({ viewport: { width: 880, height: 772 } });
  await page.goto(URL);
  const gif = GIFEncoder();
  for (const [n, warm, secs] of [[0, 3, 2.2], [1, 9, 1.8], [2, 4, 2.4], [3, 4, 2.2], [4, 7, 2.4], [5, 4, 2.4], [6, 4, 2.8]]) {
    await go(page, n);
    await page.waitForTimeout(warm * 1000);
    const frames = await page.evaluate(async ({ GW, GH, MS, count }) => {
      const src = document.getElementById('game'), c = document.createElement('canvas');
      c.width = GW; c.height = GH;
      const x = c.getContext('2d', { willReadFrequently: true });
      const out = [];
      for (let i = 0; i < count; i++) {
        x.drawImage(src, 0, 0, GW, GH);
        const d = x.getImageData(0, 0, GW, GH).data;
        let bin = '';
        for (let k = 0; k < d.length; k += 0x8000) bin += String.fromCharCode.apply(null, d.subarray(k, k + 0x8000));
        out.push(btoa(bin));
        await new Promise((r) => setTimeout(r, MS));
      }
      return out;
    }, { GW, GH, MS, count: Math.round(secs * 1000 / MS) });
    for (const f of frames) {
      const rgba = new Uint8Array(Buffer.from(f, 'base64'));
      const palette = quantize(rgba, 128);
      gif.writeFrame(applyPalette(rgba, palette), GW, GH, { palette, delay: MS });
    }
    console.log('gif', NAMES[n], frames.length, 'frames');
  }
  gif.finish();
  writeFileSync('docs/tour.gif', gif.bytes());
  console.log('docs/tour.gif', (gif.bytes().length / 1e6).toFixed(1), 'MB');
  await page.close();
}

if (!only || only === 'video') {
  const ctx = await browser.newContext({ viewport: { width: 880, height: 772 }, recordVideo: { dir: 'docs/.video', size: { width: 880, height: 772 } } });
  const page = await ctx.newPage();
  await page.goto(URL);
  for (const [n, secs] of [[0, 6], [1, 5], [2, 6], [3, 6], [4, 7], [5, 7], [6, 8]]) { await go(page, n); await page.waitForTimeout(secs * 1000); }
  const video = page.video();
  await ctx.close();
  renameSync(await video.path(), 'docs/trailer.webm');
  rmSync('docs/.video', { recursive: true, force: true });
  console.log('docs/trailer.webm');
}
await browser.close(); server.close();
