import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../../js/core.js';
import { W, H, TOP, PADDLE_Y, MAX_BALLS, STAGES, LAST, XMAS_WAVES, buildFormation } from '../../js/assets.js';

import { VERSION, QR } from '../../js/about.js';
import { readFileSync } from 'node:fs';

const DT = 1 / 120;
function run(game, secs, each) {
  for (let i = 0; i < secs * 120; i++) { game.update(DT); each?.(game.s); game.s.events.length = 0; }
}

test('every formation fits inside the playfield and has bricks', () => {
  for (let n = 0; n <= LAST; n++) for (let w = 0; w < (n === LAST ? XMAS_WAVES.length : 1); w++) {
    const { bricks } = buildFormation(n, w);
    assert.ok(bricks.length >= 20, `stage ${n} wave ${w} has ${bricks.length} bricks`);
    for (const b of bricks) assert.ok(b.w > 0 && b.h > 0 && b.hp >= 1);
  }
});

test('moving formations never leave the field or reach the paddle', () => {
  for (let n = 0; n <= LAST; n++) for (let w = 0; w < (n === LAST ? XMAS_WAVES.length : 1); w++) {
    const g = createGame({ seed: 7 });
    g.start(n); g.s.wave = w;
    if (w) { g.s.bricks.forEach((b) => (b.alive = false)); g.s.inv.list = []; g.s.wave = w - 1; g.update(DT); }
    run(g, 20, (s) => {
      for (const b of s.bricks) if (b.alive) {
        assert.ok(b.x >= -1 && b.x + b.w <= W + 1, `stage ${n}/${w} x ${b.x}`);
        assert.ok(b.y >= TOP - 1 && b.y + b.h < 440, `stage ${n}/${w} y ${b.y}`);
      }
    });
  }
});

test('ball waits on the paddle until launched, and the clock waits with it', () => {
  const g = createGame({ seed: 1 });
  g.start(0); run(g, 5);
  assert.equal(g.s.balls[0].stuck, true);
  assert.equal(g.s.clock, 0);
  assert.equal(g.launch(), true);
  run(g, 1);
  assert.ok(g.s.clock > 0.9);
  assert.ok(g.s.balls[0].vy !== 0);
});

test('keyboard and pointer both move the paddle and keep it on screen', () => {
  const g = createGame({ seed: 1 });
  g.start(0);
  g.setDir(1); run(g, 0.25);
  assert.ok(g.s.paddle.x > W / 2 + 80, 'keyboard is brisk');
  g.setDir(-1); run(g, 5);
  assert.equal(g.s.paddle.x, g.s.paddle.w / 2);
  g.setDir(0);
  g.setPaddleX(99999); g.update(DT);
  assert.equal(g.s.paddle.x, W - g.s.paddle.w / 2);
});

test('a ball at top speed never tunnels through the paddle', () => {
  for (let i = 0; i < 300; i++) {
    const g = createGame({ seed: i });
    g.start(6); g.s.bricks = buildFormation(6).bricks; g.launch();
    const b = g.s.balls[0], sp = 700;
    g.s.baseSpeed = sp;
    b.x = 100 + (i * 37) % 560; b.y = 400 + (i % 13);
    const a = ((i % 21) - 10) / 10;
    b.vx = Math.sin(a) * sp; b.vy = Math.cos(a) * sp;
    g.s.paddle.x = Math.max(60, Math.min(W - 60, b.x + b.vx * ((PADDLE_Y - b.y) / b.vy)));
    let saved = false;
    for (let k = 0; k < 60 && !saved; k++) { g.update(DT); saved = g.s.events.some((e) => e.type === 'paddle'); g.s.events.length = 0; }
    assert.ok(saved, `seed ${i} tunnelled`);
  }
});

test('multiball is capped', () => {
  const g = createGame({ seed: 3, autopilot: true });
  g.start(2); g.launch();
  for (let i = 0; i < 6; i++) g.split();
  assert.equal(g.s.balls.length, MAX_BALLS);
});

test('clearing every brick advances the stage and jumps the clock', () => {
  const g = createGame({ seed: 3 });
  g.start(0); g.launch(); run(g, 0.5);
  g.s.bricks.forEach((b) => (b.alive = false));
  g.update(DT);
  assert.equal(g.s.stage, 1);
  assert.ok(g.s.clock >= STAGES[1].at);
  assert.ok(g.s.bricks.some((b) => b.alive));
});

test('time alone carries a hopeless player through every stage', () => {
  const g = createGame({ seed: 5 });
  g.start(0); g.launch();
  const seen = new Set();
  run(g, 520, (s) => seen.add(s.stage)); // lost balls pause the clock, so allow extra
  assert.deepEqual([...seen].sort(), [0, 1, 2, 3, 4, 5, 6, 7]);
  assert.ok(g.s.finale);
  assert.ok(g.s.lives >= 1 && g.s.lives <= 5);
});

test('surviving bricks are kept when time (not skill) moves the early stages on', () => {
  const g = createGame({ seed: 5, autopilot: true });
  g.start(0); g.launch();
  const before = g.s.bricks;
  g.s.clock = STAGES[1].at - 0.01; run(g, 0.1);
  assert.equal(g.s.stage, 1);
  assert.equal(g.s.bricks, before);
});

test('autopilot plays six minutes: sane state, endless xmas waves, invaders appear', () => {
  for (const seed of [1, 2, 3]) {
    const g = createGame({ seed, autopilot: true });
    g.start(0);
    const seen = new Set(); let invaders = 0, maxBalls = 0, waves = 0;
    run(g, 420, (s) => {
      seen.add(s.stage); maxBalls = Math.max(maxBalls, s.balls.length); waves = Math.max(waves, s.wave);
      if (s.inv.list.length) invaders++;
      for (const b of s.balls) {
        assert.ok(Number.isFinite(b.x) && Number.isFinite(b.y));
        assert.ok(b.x >= 0 && b.x <= W && b.y >= TOP && b.y <= H + 40, `ball out of bounds ${b.x},${b.y}`);
      }
      assert.ok(s.balls.length >= 1);
    });
    assert.equal(seen.size, 8);
    assert.ok(maxBalls <= MAX_BALLS && maxBalls > 1);
    assert.ok(invaders > 0);
    assert.equal(g.s.stage, LAST);
    assert.ok(g.s.score > 3000, `score ${g.s.score}`);
    console.log(`seed ${seed}: score ${g.s.score}, waves ${waves}, best combo ${g.s.bestCombo}, continues ${g.s.continues}`);
  }
});

test('the easter egg only pays out once per run', () => {
  const g = createGame({ seed: 1 });
  g.start(0);
  assert.equal(g.egg(), true);
  assert.equal(g.egg(), false);
});

test('the giant error window is rare, stays in bounds, and can be destroyed', () => {
  const plain = createGame({ seed: 4, autopilot: true });
  plain.start(4); run(plain, 12);
  assert.equal(plain.s.popup, null, 'never appears unless the shell asks for it');

  const g = createGame({ seed: 4 });
  g.start(4); g.s.special = true; g.launch();
  g.s.bricks.forEach((b) => (b.hp = 1e9)); // keep the stage alive
  g.s.lives = 1e9;
  let seenAlive = false, killed = false, hits = 0;
  for (let i = 0; i < 120 * 30 && !killed; i++) {
    g.update(DT);
    const q = g.s.popup;
    if (q) {
      seenAlive = true;
      assert.ok(q.x >= 0 && q.x + q.w <= W && q.y >= TOP && q.y + q.h <= 400);
      const b = g.s.balls[0]; // keep firing the ball straight up into it
      if (b && !b.stuck && i % 60 === 0) { b.x = q.x + q.w / 2; b.y = q.y + q.h + 30; b.vx = 0; b.vy = -300; }
    }
    for (const e of g.s.events) if (e.type === 'popup' && !e.spawn) { hits++; killed = e.dead; }
    g.s.events.length = 0;
  }
  assert.ok(seenAlive, 'appears a few seconds into the stage');
  assert.ok(killed, `destroyed after ${hits} hits`);
  assert.equal(hits, 12);
  assert.equal(g.s.popup, null);
  run(g, 10);
  assert.equal(g.s.popup, null, 'only one per stage');
});

test('the cannon works only on the invaders stage, one laser at a time', () => {
  const g = createGame({ seed: 2 });
  g.start(2); g.launch();
  assert.equal(g.fire(), false);
  g.start(5); g.launch();
  g.s.balls[0].x = 20; // keep the ball out of the way
  const a = g.s.inv.list.at(-1), n = g.s.inv.list.length;
  g.s.inv.timer = 1e9; g.s.bricks.forEach((b) => (b.alive = b === g.s.bricks[0])); // squad holds still, bunkers gone
  g.s.bricks[0].hp = 1e9;
  g.setPaddleX(a.x + 16);
  assert.equal(g.fire(), true);
  let most = 0;
  run(g, 0.9, (s) => { most = Math.max(most, s.shots.length); if (a.alive) g.fire(); });
  assert.equal(most, 1);
  assert.equal(a.alive, false, 'laser hit the critter above the bat');
  assert.ok(g.s.inv.list.filter((v) => v.alive).length >= n - 3);
});

test('danmaku fills the screen for a few seconds, then stops; its capsule is rare', () => {
  const g = createGame({ seed: 2 });
  g.start(2); g.launch(); g.give('D');
  let most = 0; const before = g.s.bricks.filter((b) => b.alive).length;
  run(g, 5.1, (s) => { most = Math.max(most, s.shots.length); });
  assert.ok(most > 20 && most < 200, `${most} bullets`);
  assert.equal(g.s.fx.danmaku, 0);
  const left = g.s.bricks.filter((b) => b.alive).length;
  assert.equal(g.s.stage, 2, 'does not swallow the stage');
  assert.ok(left < before * 0.8, `${left} of ${before} left`);
  run(g, 4);
  assert.equal(g.s.shots.length, 0);

  let caught = 0;
  for (let seed = 0; seed < 12; seed++) {
    const h = createGame({ seed: seed * 77, autopilot: true });
    let mine = 0;
    h.start(0); run(h, 300, (s) => { for (const e of s.events) if (e.type === 'power' && e.kind === 'D') mine++; });
    assert.ok(mine <= 1, 'at most one a run');
    caught += mine;
  }
  assert.ok(caught < 10, `${caught} in 12 games`);
});

test('the About window shows the released version and a well-formed QR', () => {
  assert.equal(VERSION, JSON.parse(readFileSync(new URL('../../package.json', import.meta.url))).version);
  assert.equal(QR.length, 29);
  assert.ok(QR.every((r) => /^[#.]{29}$/.test(r)));
});
