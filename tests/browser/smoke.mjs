// End-to-end smoke test in headless Chromium: real key, mouse and touch input.
// Run with: npm run test:browser
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { serve } from '../../tools/serve.mjs';

const PORT = 8124, URL = `http://127.0.0.1:${PORT}/acid-arkanoid/`; // served from a sub-path, like GitHub Pages
const server = await serve(PORT);
const browser = await chromium.launch();
const errors = [], foreign = [];
let passed = 0;
const step = async (name, fn) => { await fn(); passed++; console.log('  ok  ' + name); };
const watch = (page) => {
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('request', (r) => { if (!r.url().startsWith(`http://127.0.0.1:${PORT}/`) && !r.url().startsWith('data:')) foreign.push(r.url()); });
};
const state = (page) => page.evaluate(() => {
  const b = window.__brickmas, s = b.game.s;
  return { mode: b.mode, paused: b.paused, stage: s.stage, clock: s.clock, px: s.paddle.x, pw: s.paddle.w, stuck: s.balls.some((x) => x.stuck), balls: s.balls.length, audio: b.audio.ctx?.state, finale: s.finale, wave: s.wave, score: s.score };
});

try {
  const page = await browser.newPage({ viewport: { width: 1100, height: 900 } });
  watch(page);
  await page.goto(URL);
  await page.waitForFunction(() => window.__brickmas);

  await step('boots to the title screen without touching audio', async () => {
    const s = await state(page);
    assert.equal(s.mode, 'title'); assert.equal(s.audio, undefined);
  });
  await step('space starts the game and unlocks audio from the gesture', async () => {
    await page.keyboard.press('Space');
    await page.waitForFunction(() => window.__brickmas.audio.ctx?.state === 'running');
    const s = await state(page);
    assert.equal(s.mode, 'play'); assert.equal(s.stuck, true);
  });
  await step('arrow keys move the bat', async () => {
    const a = await state(page);
    await page.keyboard.down('ArrowRight'); await page.waitForTimeout(300); await page.keyboard.up('ArrowRight');
    const b = await state(page);
    assert.ok(b.px > a.px + 100, `bat moved ${b.px - a.px}`);
    await page.keyboard.down('a'); await page.waitForTimeout(300); await page.keyboard.up('a');
    assert.ok((await state(page)).px < b.px - 100);
  });
  await step('the mouse positions the bat exactly', async () => {
    const box = await page.locator('#game').boundingBox();
    await page.mouse.move(box.x + box.width * 0.25, box.y + box.height * 0.8);
    await page.waitForTimeout(80);
    assert.ok(Math.abs((await state(page)).px - 768 * 0.25) < 3);
  });
  await step('space launches and the clock starts', async () => {
    assert.equal((await state(page)).clock, 0);
    await page.keyboard.press('Space'); await page.waitForTimeout(400);
    const s = await state(page);
    assert.equal(s.stuck, false); assert.ok(s.clock > 0.2);
  });
  await step('pause freezes the clock and suspends audio; resume restores both', async () => {
    await page.keyboard.press('p');
    await page.waitForFunction(() => window.__brickmas.audio.ctx.state === 'suspended');
    const a = await state(page); await page.waitForTimeout(300); const b = await state(page);
    assert.equal(a.paused, true); assert.equal(a.clock, b.clock);
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => window.__brickmas.audio.ctx.state === 'running');
    assert.equal((await state(page)).paused, false);
  });
  await step('losing focus pauses the game', async () => {
    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    assert.equal((await state(page)).paused, true);
    await page.click('#pause');
    assert.equal((await state(page)).paused, false);
  });
  await step('mute button and M key toggle sound', async () => {
    await page.click('#mute'); assert.equal(await page.textContent('#mute'), 'Sound: off');
    await page.keyboard.press('m'); assert.equal(await page.textContent('#mute'), 'Sound: on');
    await page.keyboard.press('m');
  });
  await step('the whole five-minute arc plays through to the endless finale', async () => {
    const seen = await page.evaluate(() => {
      const b = window.__brickmas, seen = new Set();
      b.game.s.autopilot = true;
      for (let i = 0; i < 340; i++) { b.skip(1); seen.add(b.game.s.stage); }
      return [...seen];
    });
    assert.deepEqual(seen.sort(), [0, 1, 2, 3, 4, 5, 6, 7]);
    const s = await state(page);
    assert.equal(s.stage, 7); assert.equal(s.finale, true); assert.ok(s.balls >= 1 && s.balls <= 5);
    await page.waitForTimeout(700); // let the finale render for real
  });
  await step('every stage renders at a playable frame rate', async () => {
    for (const n of [2, 4, 6, 7]) {
      await page.evaluate((n) => { window.__brickmas.start(n); window.__brickmas.game.s.autopilot = true; }, n);
      await page.waitForTimeout(800);
      const fps = await page.evaluate(() => new Promise((ok) => { let k = 0; const t0 = performance.now(); const f = () => { k++; performance.now() - t0 < 1500 ? requestAnimationFrame(f) : ok(k / 1.5); }; requestAnimationFrame(f); }));
      console.log(`      stage ${n}: ${fps.toFixed(0)} fps (headless, software rendering)`);
      assert.ok(fps > 18, `stage ${n} only ${fps} fps`);
    }
  });
  await step('reduced effects still plays', async () => {
    await page.check('#reduced'); await page.waitForTimeout(500);
    const a = await state(page); await page.waitForTimeout(300);
    assert.ok((await state(page)).clock > a.clock);
    await page.uncheck('#reduced');
  });
  await step('reset returns to the title; repeated restarts are clean; high score persists', async () => {
    for (let i = 0; i < 4; i++) {
      await page.click('#restart'); assert.equal((await state(page)).mode, 'title');
      await page.selectOption('#mode', String([0, 4, 6, 0][i]));
      await page.click('#game'); await page.waitForTimeout(150);
      const s = await state(page);
      assert.equal(s.mode, 'play'); assert.equal(s.stage, [0, 4, 6, 0][i]); assert.equal(s.score, 0);
    }
    assert.ok(Number(await page.evaluate(() => localStorage.getItem('brickmas.hi'))) > 0);
  });
  await step('the close button hides a one-time surprise', async () => {
    await page.keyboard.press('Space');
    await page.click('#tb-close'); await page.waitForTimeout(100);
    assert.ok((await state(page)).balls > 1);
  });
  await page.close();

  const phone = await browser.newContext({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  const mob = await phone.newPage();
  watch(mob);
  await mob.goto(URL);
  await mob.waitForFunction(() => window.__brickmas);
  await step('phone layout fits the viewport with no scrolling', async () => {
    const m = await mob.evaluate(() => ({ sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, w: innerWidth, h: innerHeight, cw: document.getElementById('game').getBoundingClientRect().width }));
    assert.ok(m.sw <= m.w && m.sh <= m.h, JSON.stringify(m));
    assert.ok(m.cw > 330, `canvas only ${m.cw}px wide`);
  });
  await step('touch: tap starts, tap launches, drag steers', async () => {
    const box = await mob.locator('#game').boundingBox();
    await mob.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    await mob.waitForFunction(() => window.__brickmas.mode === 'play');
    await mob.touchscreen.tap(box.x + box.width * 0.8, box.y + box.height * 0.9);
    await mob.waitForTimeout(150);
    const s = await state(mob);
    assert.equal(s.stuck, false);
    assert.ok(Math.abs(s.px - 768 * 0.8) < 60, `bat at ${s.px}`);
  });
  await step('invaders: a second finger or the FIRE button shoots without moving the bat', async () => {
    assert.equal(await mob.isVisible('#fire'), false);
    await mob.evaluate(() => { const b = window.__brickmas; b.start(5); b.game.launch(); b.game.s.lives = 5; });
    const box = await mob.locator('#game').boundingBox(), btn = await mob.locator('#fire').boundingBox();
    assert.ok(btn.y > box.y + box.height, 'button is clear of the playfield');
    const cdp = await phone.newCDPSession(mob);
    const send = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
    const one = { x: box.x + box.width * 0.3, y: box.y + box.height * 0.9, id: 1 };
    const shots = () => mob.evaluate(() => window.__brickmas.game.s.shots.length);
    await send('touchStart', [one]); await mob.waitForTimeout(100);
    assert.equal(await shots(), 0, 'steering does not shoot');
    for (const two of [{ x: box.x + box.width * 0.9, y: box.y + box.height * 0.5, id: 2 }, { x: btn.x + btn.width / 2, y: btn.y + btn.height / 2, id: 2 }]) {
      await mob.evaluate(() => { window.__brickmas.game.s.shots = []; });
      await send('touchStart', [one, two]);
      await mob.waitForFunction(() => window.__brickmas.game.s.shots.length === 1);
      assert.ok(Math.abs((await state(mob)).px - 768 * 0.3) < 4, 'bat stayed under the first finger');
      await send('touchEnd', [two]); await mob.waitForTimeout(60);
    }
    await send('touchEnd', []);
  });
  await step('About shows version, QR and URL, and pauses the game', async () => {
    await mob.tap('#about');
    assert.equal((await state(mob)).paused, true);
    assert.match(await mob.textContent('#about-box'), /Version \d+\.\d+\.\d+/);
    assert.equal(await mob.getAttribute('#share-url', 'href'), 'https://aelena.com/acid-arkanoid/');
    const r = await mob.evaluate(() => { const d = document.getElementById('about-box'), b = d.getBoundingClientRect(); return { top: b.top, bottom: b.bottom, h: innerHeight, over: d.scrollHeight > d.clientHeight }; });
    assert.ok(r.top >= 0 && r.bottom <= r.h && !r.over, JSON.stringify(r));
    await mob.tap('#about-ok');
    assert.equal(await mob.isVisible('#about-box'), false);
  });
  await step('Chrome finds nothing that blocks installing', async () => {
    const cdp = await phone.newCDPSession(mob);
    const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors');
    const real = installabilityErrors.filter((e) => e.errorId !== 'in-incognito'); // test contexts are always incognito
    assert.deepEqual(real, []);
  });
  await step('the installed game starts offline', async () => {
    await mob.evaluate(() => navigator.serviceWorker.ready);
    await phone.setOffline(true);
    await mob.reload();
    await mob.waitForFunction(() => window.__brickmas?.mode === 'title');
    await phone.setOffline(false);
  });
  await phone.close();

  await step('no console errors and no external network requests', async () => {
    assert.deepEqual(errors, []); assert.deepEqual(foreign, []);
  });
  console.log(`\n${passed} browser checks passed`);
} catch (e) {
  console.error('\nFAILED:', e.message);
  if (errors.length) console.error('console errors:', errors);
  process.exitCode = 1;
} finally {
  await browser.close(); server.close();
}
