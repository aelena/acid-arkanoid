// Game rules and simulation. No DOM, no canvas, no audio: the browser shell
// (main.js) feeds input in and drains `events` for sound and particles, and
// the unit tests run whole five-minute games headlessly in Node.
import {
  W, H, TOP, PADDLE_Y, MAX_BALLS, STAGES, LAST, FINALE_AT, ALIEN_W, ALIEN_H,
  POWER_KINDS, POWER_WEIGHTS, POWER_NAMES, buildFormation, mulberry32,
} from './assets.js';
import { circleRect, paddleBounce, normalise, substeps } from './physics.js';

const PADDLE_W = 104, PADDLE_WIDE = 160, PADDLE_H = 12, BALL_R = 6;
const KEY_SPEED = 640, KEY_ACCEL = 9000;
const SHOT_SPEED = 820, SHOT_BUFFER = 0.2; // one laser in flight, like the arcades
const DANMAKU_SECS = 5, DANMAKU_GAP = 0.09, DANMAKU_SPEED = 330;
const SURPRISES = {
  1: [[10, 'ball', 'GLITCH: EXTRA BALL']],
  2: [[1.5, 'M', 'ACID MULTIBALL']],
  4: [[6, 'drop', 'FREE UPDATE AVAILABLE']],
  5: [[3, 'hint', 'CANNON ONLINE. FIRE!']],
  6: [[2, 'M', 'REALITY OVERFLOW']],
  7: [[4, 'drop', 'A GIFT FOR YOU']],
};

export function createGame(opts = {}) {
  let rng = mulberry32(opts.seed ?? 1986);
  const s = {
    running: false, autopilot: !!opts.autopilot, hi: opts.hi ?? 0,
    time: 0, clock: 0, stage: 0, stageT: 0, wave: 0, finale: false,
    score: 0, lives: 3, continues: 0, combo: 0, comboT: 0, mult: 1, bestCombo: 0,
    paddle: { x: W / 2, y: PADDLE_Y, w: PADDLE_W, targetW: PADDLE_W, h: PADDLE_H, vx: 0, kv: 0, dir: 0 },
    balls: [], bricks: [], drops: [], flyers: [], baubles: [],
    inv: { list: [], dir: 1, timer: 0, step: 0, total: 0, y0: 0, descend: true },
    fx: { wide: 0, slow: 0, fire: 0, danmaku: 0 },
    // Everything the bat fires: single lasers on the invaders stage, and the
    // bullet curtain of the rare danmaku capsule.
    shots: [], fireT: 0, danT: 0, danN: 0, danK: 0, danmakuDone: false,
    motion: 'none', motionT: 0, ringA: 0,
    baseSpeed: 300, rally: 0, pity: 0, stuckT: 0, everLaunched: false,
    flyT: 12, baubleT: 0, surprise: 0, egg: false, aiAim: 0,
    notice: '', noticeT: 0,
    // Rare giant "critical error" window on the desktop stage. `special` is set
    // by the shell (once every 5-10 visits) or by tests.
    popup: null, special: false, popupDone: false,
    events: [],
  };
  const emit = (type, data) => { if (s.events.length < 400) s.events.push({ type, ...data }); };
  const announce = (text, secs = 2.6) => { s.notice = text; s.noticeT = secs; };
  const alive = (a) => a.alive;

  function newBall() {
    s.balls.push({ x: s.paddle.x, y: PADDLE_Y - BALL_R, vx: 0, vy: 0, r: BALL_R, stuck: true });
    s.stuckT = 0;
  }

  function speed() {
    return s.baseSpeed * (1 + Math.min(0.18, s.rally * 0.012)) * (s.fx.slow > 0 ? 0.68 : 1);
  }

  function launch() {
    if (!s.running) return false;
    let any = false;
    for (const b of s.balls) if (b.stuck) {
      const a = (rng() - 0.5) * 0.7 + Math.max(-0.3, Math.min(0.3, s.paddle.vx / 1500));
      const sp = speed();
      b.stuck = false; b.vx = Math.sin(a) * sp; b.vy = -Math.cos(a) * sp;
      any = true;
    }
    if (any) { s.everLaunched = true; emit('launch', {}); }
    return any;
  }

  /** The bat's cannon, only armed on the invaders stage. One laser at a time. */
  function fire() {
    if (!s.running || s.stage !== 5) return false;
    s.fireT = SHOT_BUFFER; // a tap just before the last laser lands still counts
    return true;
  }

  function split() {
    if (s.balls.some((b) => b.stuck)) launch();
    const src = s.balls.slice();
    for (const b of src) for (const rot of [0.55, -0.55]) {
      if (s.balls.length >= MAX_BALLS) return;
      const c = Math.cos(rot), d = Math.sin(rot);
      s.balls.push({ ...b, vx: b.vx * c - b.vy * d, vy: b.vx * d + b.vy * c });
    }
  }

  function spawnInvaders(rows, hats, y0, descend) {
    const list = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < (hats ? 6 : 8); c++) {
      list.push({ x: 70 + c * (hats ? 84 : 62), y: y0 + r * 40, type: (r + (hats ? c : 0)) % 3, frame: 0, alive: true, hat: hats, bob: rng() * 6.28 });
    }
    s.inv = { list, dir: 1, timer: 0.6, step: 0, total: list.length, y0, descend };
  }

  function spawnFlyer(x, y, dir, type, hat) {
    if (s.flyers.length >= 10) return;
    s.flyers.push({ x, y, baseY: y, vx: dir * (90 + rng() * 70), type, hat, phase: rng() * 6.28, frame: 0, alive: true });
  }

  function spawnBauble() {
    const a = rng() * 6.28;
    s.baubles.push({ x: 80 + rng() * (W - 160), y: 90 + rng() * 200, vx: Math.cos(a) * 70, vy: Math.sin(a) * 45, r: 13, hue: [0, 51, 205, 300, 120][Math.floor(rng() * 5)], alive: true });
  }

  function enter(n, byTime) {
    const old = s.bricks.filter(alive);
    s.stage = n; s.stageT = 0; s.surprise = 0; s.popup = null;
    s.shots = s.shots.filter((q) => q.danmaku); s.fireT = 0;
    const keep = byTime && STAGES[n].keep && old.length >= 10;
    if (keep) {
      s.motion = STAGES[n].motion; s.motionT = 0;
    } else {
      if (old.length) emit('dissolve', { list: old.map((b) => ({ x: b.x, y: b.y, w: b.w, h: b.h, hue: b.hue, lit: b.lit })) });
      const f = buildFormation(n, s.wave);
      s.bricks = f.bricks; s.motion = f.motion; s.motionT = 0; s.ringA = 0;
    }
    // Any critters still alive break formation and flee as independent flyers.
    for (const v of s.inv.list) if (v.alive) spawnFlyer(v.x, v.y, v.x < W / 2 ? -1 : 1, v.type, v.hat);
    s.inv.list = [];
    if (n === 5) spawnInvaders(3, false, 70, true);
    if (n === LAST) {
      if (s.wave % 4 < 2) spawnInvaders(1, true, 82, false);
      else for (const d of [-1, 1]) spawnFlyer(d < 0 ? W + 8 : -40, 90 + rng() * 60, d, Math.floor(rng() * 3), true);
    }
    s.baubles = [];
    if (n === LAST) for (let i = 0; i < 3; i++) spawnBauble();
    s.baubleT = 8;
    s.flyT = n === 6 ? 3 : 9 + rng() * 5;
    s.baseSpeed = STAGES[n].speed * (1 + Math.min(0.2, s.wave * 0.03));
    if (!s.balls.length) newBall();
    const label = n === LAST && s.wave ? `XMAS.EXE WAVE ${s.wave + 1}` : STAGES[n].name;
    announce(label, 3);
    emit('stage', { n, byTime, keep, wave: s.wave });
  }

  function start(stage = 0, seed) {
    if (seed !== undefined) rng = mulberry32(seed);
    Object.assign(s, {
      running: true, time: 0, clock: STAGES[stage].at, wave: 0, finale: false,
      score: 0, lives: 3, continues: 0, combo: 0, comboT: 0, mult: 1, bestCombo: 0,
      balls: [], bricks: [], drops: [], flyers: [], baubles: [],
      rally: 0, pity: 0, everLaunched: false, egg: false, events: [],
      popup: null, special: false, popupDone: false,
      shots: [], fireT: 0, danT: 0, danN: 0, danK: 0, danmakuDone: false,
    });
    s.fx = { wide: 0, slow: 0, fire: 0, danmaku: 0 };
    s.inv.list = [];
    Object.assign(s.paddle, { x: W / 2, w: PADDLE_W, targetW: PADDLE_W, vx: 0, kv: 0 });
    enter(stage, false);
  }

  function applyPower(kind) {
    if (kind === 'M') split();
    else if (kind === 'W') { s.fx.wide = 16; s.paddle.targetW = PADDLE_WIDE; }
    else if (kind === 'S') s.fx.slow = 8;
    else if (kind === 'F') s.fx.fire = 7;
    else if (kind === 'L') s.lives = Math.min(5, s.lives + 1);
    else if (kind === 'D') { s.fx.danmaku = DANMAKU_SECS; s.danT = 0; s.danN = 0; }
    s.score += 50;
    announce(POWER_NAMES[kind], 1.6);
    emit('power', { kind });
  }

  function pickPower() {
    let total = 0;
    for (const k of POWER_KINDS) total += POWER_WEIGHTS[k];
    let roll = rng() * total, kind = 'M';
    for (const k of POWER_KINDS) { roll -= POWER_WEIGHTS[k]; if (roll <= 0) { kind = k; break; } }
    if (kind === 'L' && s.lives >= 5) kind = 'W';
    if (kind === 'M' && s.balls.length >= MAX_BALLS) kind = 'F';
    if (kind === 'D') { if (s.danmakuDone) kind = 'F'; else s.danmakuDone = true; } // at most once a run
    return kind;
  }

  function drop(x, y, force) {
    if (s.stage < 1 && !force) return;
    s.pity++;
    if (!force && !(rng() < 0.1 || s.pity >= 14)) return;
    if (s.drops.length >= 3) return;
    s.pity = 0;
    s.drops.push({ x: Math.max(16, Math.min(W - 16, x)), y, kind: pickPower(), t: 0 });
  }

  function addCombo(base) {
    s.combo++; s.comboT = 1.8;
    s.bestCombo = Math.max(s.bestCombo, s.combo);
    s.mult = Math.min(8, 1 + Math.floor(s.combo / 4));
    const pts = base * s.mult;
    s.score += pts;
    return pts;
  }

  function hitBrick(b, fire) {
    b.hp -= fire ? 9 : 1; b.flash = 1;
    const info = { x: b.x + b.w / 2, y: b.y + b.h / 2, w: b.w, h: b.h, hue: b.hue, lit: b.lit, kind: b.kind };
    if (b.hp <= 0) {
      b.alive = false;
      const pts = addCombo(b.kind === 'hard' || b.kind === 'star' ? 25 : 10);
      emit('brick', { ...info, dead: true, combo: s.combo, pts });
      drop(info.x, info.y, false);
    } else emit('brick', { ...info, dead: false, combo: s.combo, pts: 0 });
  }

  function hitAlien(a) {
    a.alive = false;
    const lone = a.baseY !== undefined;
    const pts = addCombo(lone ? 150 : 50);
    emit('invader', { x: a.x + ALIEN_W / 2, y: a.y + ALIEN_H / 2, type: a.type, hat: a.hat, pts, combo: s.combo });
    drop(a.x + ALIEN_W / 2, a.y, lone);
  }

  function hitBauble(o) {
    o.alive = false;
    emit('bauble', { x: o.x, y: o.y, hue: o.hue, pts: addCombo(100), combo: s.combo });
  }

  function hitPopup(x, y, damage) {
    const q = s.popup;
    q.hp -= damage; q.flash = 1;
    const dead = q.hp <= 0, pts = addCombo(dead ? 1000 : 20);
    emit('popup', { x, y, cx: q.x + q.w / 2, cy: q.y + q.h / 2, dead, pts, combo: s.combo });
    if (dead) { s.popup = null; drop(q.x + q.w / 2, q.y + q.h / 2, true); }
  }

  /** Try to spend a shot on whatever it touches. */
  function shotHits(q) {
    const touches = (o, w, h) => circleRect(q.x, q.y, q.r, o.x, o.y, w, h);
    const b = s.bricks.find((o) => o.alive && touches(o, o.w, o.h));
    if (b) { hitBrick(b, false); return true; }
    const a = s.inv.list.find((o) => o.alive && touches(o, ALIEN_W, ALIEN_H)) || s.flyers.find((o) => o.alive && touches(o, ALIEN_W, ALIEN_H));
    if (a) { hitAlien(a); return true; }
    const o = s.baubles.find((u) => u.alive && Math.hypot(q.x - u.x, q.y - u.y) < q.r + u.r);
    if (o) { hitBauble(o); return true; }
    if (s.popup && touches(s.popup, s.popup.w, s.popup.h)) { hitPopup(q.x, q.y, 0.5); return true; }
    return false;
  }

  function moveShots(dt) {
    const p = s.paddle;
    if (s.autopilot && s.stage === 5 && s.inv.list.some((a) => a.alive && Math.abs(a.x + ALIEN_W / 2 - p.x) < 24)) fire();
    if (s.fireT > 0) {
      s.fireT -= dt;
      if (!s.shots.some((q) => !q.danmaku)) {
        s.fireT = 0;
        s.shots.push({ x: p.x, y: p.y - 12, vx: 0, vy: -SHOT_SPEED, r: 3, danmaku: false });
        emit('shot', {});
      }
    }
    if (s.fx.danmaku > 0 && (s.danT -= dt) <= 0) {
      // Two sweeping three-way fans that cross each other, plus a slow half-ring
      // every so often. Only one bullet in four is solid: if they all were, the
      // capsule would wipe out a whole stage before anyone had seen it.
      s.danT += DANMAKU_GAP;
      const n = s.danN++;
      const add = (a, v) => s.shots.push({ x: p.x, y: p.y - 8, vx: Math.sin(a) * v, vy: -Math.cos(a) * v, r: 5, danmaku: true, solid: s.danK++ % 4 === 0, hue: (n * 14 + a * 60 + 360) % 360 });
      const sweep = Math.sin(n * 0.23) * 0.95 * (n % 2 ? 1 : -1);
      for (const k of [-1, 0, 1]) add(sweep + k * 0.2, DANMAKU_SPEED);
      if (n % 14 === 0) for (let k = -5; k <= 5; k++) add(k * 0.25, DANMAKU_SPEED * 0.6);
      if (n % 2 === 0) emit('danmaku', { n });
    }
    if (!s.shots.length) return;
    for (const q of s.shots) {
      q.x += q.vx * dt; q.y += q.vy * dt;
      q.dead = q.y < TOP || q.x < 0 || q.x > W || (q.solid !== false && shotHits(q));
    }
    s.shots = s.shots.filter((q) => !q.dead);
    s.baubles = s.baubles.filter(alive);
  }

  function moveBricks(dt) {
    const t = (s.motionT += dt);
    const e = Math.min(1, t / 2), k = e * e * (3 - 2 * e);
    if (s.motion === 'ring') s.ringA += dt * 0.5 * k;
    const cx = 384 + Math.sin(t * 0.4) * 60 * k, cy = 215 + Math.sin(t * 0.57) * 20 * k;
    const spin = Math.max(0, t - 1) * 0.35, cs = Math.cos(spin), sn = Math.sin(spin);
    for (const b of s.bricks) {
      if (!b.alive) continue;
      b.age += dt; if (b.flash > 0) b.flash -= dt * 5;
      let x = b.bx, y = b.by;
      switch (s.motion) {
        case 'sway':
          x += Math.sin(t * 0.9 + b.row * 0.5) * 26 * k; y += Math.sin(t * 1.3 + b.col * 0.4) * 8 * k; break;
        case 'slide':
          x += (b.row % 2 ? 1 : -1) * Math.sin(t * 0.8) * 70 * k; y += Math.sin(t * 1.1 + b.col * 0.5) * 14 * k; break;
        case 'flag':
          x += Math.sin(t * 0.5) * 140 * k + Math.sin(t * 2 + b.row * 0.3) * 3 * k;
          y += Math.sin(t * 0.83) * 40 * k + Math.sin(b.col * 0.42 - t * 3.2) * (3 + b.col * 0.55) * k; break;
        case 'ring': {
          const a = b.pa + s.ringA * b.dir;
          x = cx + Math.cos(a) * b.pr - b.w / 2; y = cy + Math.sin(a) * b.pr * 0.62 - b.h / 2; break;
        }
        case 'spin': {
          const dx = b.bx + b.w / 2 - 384, dy = b.by + b.h / 2 - 238;
          x = 384 + dx * cs - dy * sn - b.w / 2; y = 238 + dx * sn + dy * cs - b.h / 2; break;
        }
        case 'tree':
          x += Math.sin(t * 1.1 + b.row * 0.3) * (11 - b.row) * 1.1 * k; y += Math.sin(t * 0.7) * 3 * k; break;
      }
      b.vx = (x - b.x) / dt; b.vy = (y - b.y) / dt; b.x = x; b.y = y;
    }
  }

  function moveInvaders(dt) {
    const v = s.inv, live = v.list.filter(alive);
    if (live.length) {
      v.timer -= dt;
      if (v.timer <= 0) {
        v.timer = 0.16 + 0.38 * (live.length / v.total);
        v.step++;
        const dx = 14 * v.dir;
        if (live.some((a) => a.x + dx < 8 || a.x + dx > W - 8 - ALIEN_W)) {
          v.dir *= -1;
          if (v.descend) for (const a of live) a.y += 15;
        } else for (const a of live) a.x += dx;
        for (const a of live) a.frame ^= 1;
        const low = Math.max(...live.map((a) => a.y));
        if (low + ALIEN_H > 300) {
          const top = Math.min(...live.map((a) => a.y));
          for (const a of live) a.y -= top - v.y0;
          emit('glitch', {});
        }
        emit('invstep', { n: v.step });
      }
    }
    // Lone flyers: surprise cameos that drift across on a sine path.
    s.flyT -= dt;
    if (s.stage >= 3 && s.flyT <= 0) {
      s.flyT = s.stage === 6 ? 3.5 + rng() * 2.5 : 10 + rng() * 6;
      const dir = rng() < 0.5 ? 1 : -1;
      spawnFlyer(dir > 0 ? -40 : W + 8, 80 + rng() * 200, dir, Math.floor(rng() * 3), s.stage === LAST);
    }
    for (const f of s.flyers) {
      f.x += f.vx * dt; f.phase += dt * 3;
      f.y = f.baseY + Math.sin(f.phase) * 26;
      f.frame = (f.phase * 1.2 | 0) & 1;
      if (f.x < -60 || f.x > W + 60) f.alive = false;
    }
    s.flyers = s.flyers.filter(alive);
    if (s.stage === LAST) {
      s.baubleT -= dt;
      if (s.baubleT <= 0 && s.baubles.length < 3) { spawnBauble(); s.baubleT = 7; }
      for (const o of s.baubles) {
        o.x += o.vx * dt; o.y += o.vy * dt;
        if (o.x < o.r) { o.x = o.r; o.vx = Math.abs(o.vx); } else if (o.x > W - o.r) { o.x = W - o.r; o.vx = -Math.abs(o.vx); }
        if (o.y < TOP + o.r) { o.y = TOP + o.r; o.vy = Math.abs(o.vy); } else if (o.y > 400) { o.y = 400; o.vy = -Math.abs(o.vy); }
      }
    }
  }

  function movePopup(dt) {
    if (s.stage === 4 && s.special && !s.popupDone && s.stageT >= 5) {
      s.popupDone = true;
      s.popup = { x: 40 + rng() * 380, y: TOP + 8, w: 300, h: 120, vx: (rng() < 0.5 ? -1 : 1) * 82, vy: 56, hp: 12, flash: 0 };
      announce('CRITICAL ERROR', 2.2);
      emit('popup', { spawn: true, x: s.popup.x + 150, y: s.popup.y + 60 });
    }
    const q = s.popup;
    if (!q) return;
    q.x += q.vx * dt; q.y += q.vy * dt;
    if (q.flash > 0) q.flash -= dt * 5;
    if (q.x < 0) { q.x = 0; q.vx = Math.abs(q.vx); } else if (q.x > W - q.w) { q.x = W - q.w; q.vx = -Math.abs(q.vx); }
    if (q.y < TOP) { q.y = TOP; q.vy = Math.abs(q.vy); } else if (q.y > 400 - q.h) { q.y = 400 - q.h; q.vy = -Math.abs(q.vy); }
  }

  function movePaddle(dt) {
    const p = s.paddle, x0 = p.x;
    if (s.autopilot) {
      let best = null, bt = 1e9;
      for (const b of s.balls) {
        if (b.stuck || b.vy <= 0) continue;
        const tt = (PADDLE_Y - b.r - b.y) / b.vy;
        if (tt < bt) { bt = tt; best = b; }
      }
      let tx = p.x;
      if (best) {
        tx = best.x + best.vx * bt;
        const lo = BALL_R, span = W - 2 * BALL_R;
        tx = ((tx - lo) % (2 * span) + 2 * span) % (2 * span);
        tx = lo + (tx > span ? 2 * span - tx : tx);
        tx -= s.aiAim * p.w * 0.5;
      }
      if ((!best || bt > 0.9) && s.drops.length) tx = s.drops.reduce((a, d) => (d.y > a.y ? d : a)).x;
      else if (!best && s.balls.length && !s.balls[0].stuck) tx = s.balls[0].x;
      const step = 1100 * dt;
      p.x += Math.max(-step, Math.min(step, tx - p.x));
    } else if (p.dir) {
      const target = p.dir * KEY_SPEED;
      const dv = KEY_ACCEL * dt;
      p.kv += Math.max(-dv, Math.min(dv, target - p.kv));
      if (Math.sign(p.kv) !== p.dir) p.kv = 0; // instant reversal: no sliding on ice
      p.x += p.kv * dt;
    } else p.kv = 0;
    if (p.w !== p.targetW) {
      const dw = 240 * dt;
      p.w += Math.max(-dw, Math.min(dw, p.targetW - p.w));
    }
    p.x = Math.max(p.w / 2, Math.min(W - p.w / 2, p.x));
    p.vx = p.vx * 0.8 + ((p.x - x0) / dt) * 0.2;
  }

  /** Absolute paddle position from a pointer. Applied immediately for zero-lag control. */
  function setPaddleX(x) {
    const p = s.paddle;
    p._px = Math.max(p.w / 2, Math.min(W - p.w / 2, x));
  }

  function bounceAway(b, n) {
    if (n.nx) b.vx = Math.abs(b.vx) * n.nx; else b.vy = Math.abs(b.vy) * n.ny;
    b.x += n.nx * n.pen; b.y += n.ny * n.pen;
  }

  function moveBall(b, dt, sp) {
    const p = s.paddle;
    if (b.stuck) { b.x = p.x; b.y = PADDLE_Y - b.r; return; }
    const v = normalise(b.vx, b.vy, sp); b.vx = v.vx; b.vy = v.vy;
    const n = substeps(sp, dt), h = dt / n, fire = s.fx.fire > 0;
    for (let i = 0; i < n; i++) {
      b.x += b.vx * h; b.y += b.vy * h;
      if (b.x < b.r) { b.x = b.r; b.vx = Math.abs(b.vx); emit('wall', { x: b.x, y: b.y }); }
      else if (b.x > W - b.r) { b.x = W - b.r; b.vx = -Math.abs(b.vx); emit('wall', { x: b.x, y: b.y }); }
      if (b.y < TOP + b.r) { b.y = TOP + b.r; b.vy = Math.abs(b.vy); emit('wall', { x: b.x, y: b.y }); }
      if (b.vy > 0 && b.y + b.r >= p.y && b.y <= p.y + p.h && Math.abs(b.x - p.x) <= p.w / 2 + b.r) {
        const out = paddleBounce((b.x - p.x) / (p.w / 2), p.vx, sp);
        b.vx = out.vx; b.vy = out.vy; b.y = p.y - b.r;
        s.rally++; s.aiAim = (rng() - 0.5) * 1.5;
        emit('paddle', { x: b.x, y: b.y });
        continue;
      }
      if (b.y > 420) continue; // nothing but the paddle lives down here
      let best = null, bestN = null;
      for (const q of s.bricks) {
        if (!q.alive) continue;
        const c = circleRect(b.x, b.y, b.r, q.x, q.y, q.w, q.h);
        if (!c) continue;
        if (fire) { hitBrick(q, true); continue; }
        if (!bestN || c.pen > bestN.pen) { best = q; bestN = c; }
      }
      if (best) { bounceAway(b, bestN); hitBrick(best, false); }
      for (const a of s.inv.list.concat(s.flyers)) {
        if (!a.alive) continue;
        const c = circleRect(b.x, b.y, b.r, a.x, a.y, ALIEN_W, ALIEN_H);
        if (!c) continue;
        if (!fire) bounceAway(b, c);
        hitAlien(a);
        break;
      }
      for (const o of s.baubles) {
        if (!o.alive) continue;
        const dx = b.x - o.x, dy = b.y - o.y, d = Math.hypot(dx, dy);
        if (d >= b.r + o.r) continue;
        hitBauble(o);
        if (!fire && d > 0) {
          const nx = dx / d, ny = dy / d, dot = b.vx * nx + b.vy * ny;
          if (dot < 0) { b.vx -= 2 * dot * nx; b.vy -= 2 * dot * ny; }
        }
      }
      if (s.baubles.some((o) => !o.alive)) s.baubles = s.baubles.filter(alive);
      const q = s.popup;
      if (q) {
        const c = circleRect(b.x, b.y, b.r, q.x, q.y, q.w, q.h);
        if (c) {
          bounceAway(b, c); // too big to burn through, even with a fireball
          hitPopup(b.x, b.y, fire ? 3 : 1);
        }
      }
    }
  }

  function loseLife() {
    s.lives--; s.combo = 0; s.mult = 1; s.rally = 0;
    s.fx.wide = s.fx.slow = s.fx.fire = s.fx.danmaku = 0;
    s.paddle.targetW = PADDLE_W;
    s.drops = [];
    emit('lost', {});
    if (s.lives <= 0) {
      s.lives = 3; s.continues++;
      s.score = Math.floor(s.score * 0.75 / 10) * 10;
      announce('CONTINUE? YES. -25% SCORE', 3);
      emit('continue', {});
    }
    newBall();
  }

  function surprises() {
    const list = SURPRISES[s.stage];
    if (!list || s.surprise >= list.length || s.stageT < list[s.surprise][0]) return;
    const [, kind, text] = list[s.surprise++];
    if (kind === 'M') split();
    else if (kind === 'ball') {
      if (s.balls.length < MAX_BALLS) { const sp = speed(); s.balls.push({ x: W / 2, y: TOP + 20, vx: sp * 0.5, vy: sp * 0.85, r: BALL_R, stuck: false }); }
    } else if (kind === 'drop') drop(60 + rng() * (W - 120), TOP + 10, true);
    announce(text, 2.2);
    emit('surprise', { kind });
  }

  function update(dt) {
    if (!s.running) return;
    s.time += dt;
    const p = s.paddle;
    if (p._px !== undefined) { p.x = p._px; p._px = undefined; }
    movePaddle(dt);
    const active = s.balls.some((b) => !b.stuck);
    if (active) { s.clock += dt; s.stageT += dt; }
    else {
      s.stuckT += dt;
      if ((s.everLaunched && s.stuckT > 2.5) || (s.autopilot && s.stuckT > 0.7)) launch();
    }
    if (s.noticeT > 0) s.noticeT -= dt;
    if (s.comboT > 0 && (s.comboT -= dt) <= 0) { s.combo = 0; s.mult = 1; }
    for (const k of ['wide', 'slow', 'fire', 'danmaku']) {
      if (s.fx[k] > 0 && (s.fx[k] -= dt) <= 0) {
        s.fx[k] = 0;
        if (k === 'wide') s.paddle.targetW = PADDLE_W;
        emit('expire', { kind: k });
      }
    }
    moveBricks(dt);
    moveInvaders(dt);
    movePopup(dt);
    const sp = speed();
    for (const b of s.balls) moveBall(b, dt, sp);
    moveShots(dt);
    if (s.balls.some((b) => b.y > H + 20)) {
      s.balls = s.balls.filter((b) => b.y <= H + 20);
      if (!s.balls.length) loseLife();
    }
    for (const d of s.drops) {
      d.y += 135 * dt; d.t += dt;
      if (d.y + 9 >= p.y && d.y - 9 <= p.y + p.h && Math.abs(d.x - p.x) <= p.w / 2 + 14) { d.y = H + 99; applyPower(d.kind); }
    }
    if (s.drops.length) s.drops = s.drops.filter((d) => d.y < H + 20);
    if (active) surprises();

    const clear = !s.bricks.some(alive) && !s.inv.list.some(alive);
    if (clear) {
      const bonus = 250 * (s.stage + 1);
      s.score += bonus;
      emit('clear', { stage: s.stage, bonus });
      if (s.stage < LAST) { s.clock = Math.max(s.clock, STAGES[s.stage + 1].at); enter(s.stage + 1, false); }
      else { s.wave++; enter(LAST, false); }
    } else if (s.stage < LAST && s.clock >= STAGES[s.stage + 1].at) enter(s.stage + 1, true);
    if (!s.finale && s.clock >= FINALE_AT) {
      s.finale = true;
      announce('5:00 - ENDLESS XMAS UNLOCKED', 3.5);
      emit('finale', {});
    }
    if (s.score > s.hi) s.hi = s.score;
  }

  /** Curiosity reward: fires once per run (wired to the fake window's close button). */
  function egg() {
    if (!s.running || s.egg) return false;
    s.egg = true; split();
    announce('YOU CANNOT CLOSE CHRISTMAS', 2.6);
    emit('surprise', { kind: 'egg' });
    return true;
  }

  return { s, start, update, launch, fire, split, setPaddleX, egg, speed, give: applyPower, setDir: (d) => { s.paddle.dir = d; } };
}
