// Dev helper: frame rate per stage. Pass "gpu" to try hardware acceleration.
import { chromium } from 'playwright';
import { serve } from './serve.mjs';
const gpu = process.argv[2] === 'gpu';
const server = await serve(8125);
const browser = await chromium.launch(gpu ? { channel: 'chromium', args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu-rasterization'] } : {});
const page = await browser.newPage({ viewport: { width: 1100, height: 900 } });
await page.goto('http://127.0.0.1:8125/?demo=1&mute=1');
const out = [];
for (let n = 0; n < 8; n++) {
  await page.evaluate((n) => { window.__brickmas.start(n); window.__brickmas.game.s.autopilot = true; }, n);
  await page.waitForTimeout(2500);
  const fps = await page.evaluate(() => new Promise((ok) => { let k = 0; const t0 = performance.now(); const f = () => { k++; performance.now() - t0 < 2000 ? requestAnimationFrame(f) : ok(k / 2); }; requestAnimationFrame(f); }));
  out.push(`${n}:${fps.toFixed(0)}fps/${(await page.evaluate(() => window.__brickmas.drawMs)).toFixed(1)}ms`);
}
console.log((gpu ? 'gpu ' : 'software ') + out.join('  '));
await browser.close(); server.close();
