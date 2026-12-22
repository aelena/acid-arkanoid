// Canvas 2D renderer. Reads game state, never writes it (apart from a
// cosmetic `_trail` on balls). Backgrounds are painted into a persistent
// off-screen buffer so they can leave demoscene-style feedback trails while
// the gameplay layer on top stays crisp and legible.
import { W, H, TOP, PX, CELL, PADDLE_Y, STAGES, LAST, ALIENS, ALIEN_HUES, ALIEN_W, SANTA_HAT, POWER_HUES } from './assets.js';
import { drawText, drawMask } from './font.js';

const TAU = Math.PI * 2;
const ZX = ['#0000d7', '#d70000', '#d700d7', '#00d700', '#00d7d7', '#d7d700', '#ffffff'];
const ZXB = ['#00f', '#f00', '#f0f', '#0f0', '#0ff', '#ff0', '#fff'];
const HAT = { R: '#e8202a', W: '#ffffff' };
const hsl = (h, s, l, a = 1) => `hsla(${Math.round(((h % 360) + 360) % 360)},${s}%,${l}%,${a})`;
const snap = (v) => Math.round(v / PX) * PX;

function buffer(w = W, h = H) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

export function createRenderer(canvas) {
  const g = canvas.getContext('2d', { alpha: false });
  // Backgrounds render at half resolution and are scaled up without smoothing:
  // chunky demoscene pixels, and a quarter of the fill cost.
  const bgC = buffer(W / 2, H / 2), bg = bgC.getContext('2d', { alpha: false });
  bg.scale(0.5, 0.5);
  const fa = buffer(), fax = fa.getContext('2d'), fb = buffer(), fbx = fb.getContext('2d');
  g.imageSmoothingEnabled = false;
  let particles = [], floats = [], shake = 0, glitchT = 0, bgStage = -1, T = 0;
  let avgDt = 1 / 60, lite = false; // adaptive quality: slow machines drop the costliest passes
  const stars = Array.from({ length: 70 }, (_, i) => ({ x: (i * 197) % W, y: (i * 89) % H, z: 1 + (i % 3) }));
  const snow = Array.from({ length: 90 }, (_, i) => ({ x: (i * 131) % W, y: (i * 67) % H, z: 1 + (i % 3), p: i }));
  const dialogs = [
    { x: 60, y: 90, vx: 96, vy: 61, w: 228, h: 108, title: 'REALITY.EXE', lines: ['ILLEGAL OPERATION', 'IN MODULE XMAS.DLL'] },
    { x: 420, y: 300, vx: -74, vy: 83, w: 244, h: 96, title: 'ERROR', lines: ['NOT ENOUGH REALITY', 'TO CONTINUE'] },
  ];

  function spark(x, y, n, hue, lit, power = 240, size = 4, life = 0.7) {
    for (let i = 0; i < n && particles.length < 700; i++) {
      const a = Math.random() * TAU, v = power * (0.3 + Math.random() * 0.7);
      particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40, life: life * (0.6 + Math.random() * 0.6), max: life, hue, lit, size });
    }
  }
  function float(x, y, text, hue) {
    if (floats.length > 14) floats.shift();
    floats.push({ x, y, text, hue, life: 0.9 });
  }

  /** React to game events with particles, shake and glitches. */
  function handle(events, s, reduced) {
    for (const e of events) {
      if (e.type === 'stage') { glitchT = e.keep ? 0.35 : 0.6; continue; }
      if (reduced) continue;
      const st = s.stage;
      switch (e.type) {
        case 'brick':
          if (e.dead) {
            if (st === 0) spark(e.x, e.y, 4, e.hue, 50, 120, PX * 2, 0.4);
            else spark(e.x, e.y, st >= 2 ? 12 : 7, e.hue, 60, 260, st === 1 ? 6 : 4);
            if (e.pts >= 30) float(e.x, e.y, '+' + e.pts, e.hue);
            if (st >= 2) shake = Math.min(7, shake + 1.4);
          } else spark(e.x, e.y, 3, 0, 100, 140, 3, 0.3);
          break;
        case 'dissolve':
          for (const b of e.list) spark(b.x + b.w / 2, b.y + b.h / 2, 3, b.hue, 60, 200, 5, 0.9);
          break;
        case 'invader':
          spark(e.x, e.y, 18, ALIEN_HUES[e.type], 60, 300, 6);
          float(e.x, e.y, '+' + e.pts, ALIEN_HUES[e.type]); shake = Math.min(8, shake + 3);
          break;
        case 'bauble':
          spark(e.x, e.y, 16, e.hue, 70, 280, 4, 1); float(e.x, e.y, '+' + e.pts, e.hue);
          break;
        case 'popup':
          if (e.spawn) { glitchT = Math.max(glitchT, 0.4); break; }
          spark(e.x, e.y, 8, 230, 75, 220, 5);
          if (e.dead) { for (let i = 0; i < 9; i++) spark(e.cx + (Math.random() - 0.5) * 280, e.cy + (Math.random() - 0.5) * 100, 12, i % 2 ? 230 : 0, i % 2 ? 40 : 80, 320, 7, 1.2); shake = 10; glitchT = 0.5; }
          float(e.x, e.y - 10, '+' + e.pts, 60);
          break;
        case 'shot': spark(s.paddle.x, PADDLE_Y - 10, 3, 120, 70, 120, 3, 0.2); break;
        case 'paddle': if (st >= 2) spark(e.x, e.y + 4, 4, 180, 70, 150, 3, 0.3); break;
        case 'lost': shake = 10; glitchT = 0.45; break;
        case 'power': float(s.paddle.x, PADDLE_Y - 26, e.kind === 'L' ? '1UP' : 'OK!', POWER_HUES[e.kind]); spark(s.paddle.x, PADDLE_Y, 14, POWER_HUES[e.kind], 65, 260); break;
        case 'glitch': case 'surprise': glitchT = Math.max(glitchT, 0.3); break;
        case 'clear': for (let i = 0; i < 6; i++) spark(80 + Math.random() * (W - 160), 100 + Math.random() * 250, 14, Math.random() * 360, 60, 300, 5, 1.1); break;
      }
    }
  }

  // ---- backgrounds -----------------------------------------------------
  // Sine "raster lines" plotted as chunky blocks rather than stroked paths:
  // rect fills are far cheaper than long anti-aliased strokes, and look the part.
  function sineLines(c, t, count, amp, alpha, hueOf, width = 2) {
    const h = Math.max(2, Math.round(width)), step = lite ? 16 : 8;
    for (let i = 0; i < count; i++) {
      c.fillStyle = hsl(hueOf(i), 100, 58, alpha);
      const base = TOP + (i + 0.5) * (H - TOP) / count, ph = t * 0.9 + i * 0.6, ph2 = i - t * 1.7;
      for (let x = 0; x < W; x += step) {
        const y = base + Math.sin(x * 0.013 + ph) * amp + Math.sin(x * 0.031 + ph2) * amp * 0.3;
        c.fillRect(x, Math.round(y / 2) * 2, step, h);
      }
    }
  }
  function tunnel(c, t, count, pulse, alpha, hueBase, star) {
    for (let i = 0; i < count; i++) {
      const z = (i / count + t * 0.11) % 1, r = z * z * 560 + 6, rot = t * 0.21 + i * 0.23;
      const sides = star ? 12 : 3 + ((Math.floor(t / 7) + (i % 2)) % 4);
      c.strokeStyle = hsl(hueBase + i * 17 + t * 30, star ? 30 : 100, star ? 85 : 60, alpha * (0.3 + z));
      c.lineWidth = 2 + z * 3 + pulse * 2;
      c.beginPath();
      for (let k = 0; k <= sides; k++) {
        const a = rot + k * TAU / sides, rr = star && k % 2 ? r * 0.55 : r;
        const x = W / 2 + Math.cos(a) * rr, y = 250 + Math.sin(a) * rr * 0.8;
        if (k) c.lineTo(x, y); else c.moveTo(x, y);
      }
      c.stroke();
    }
  }
  function bevel(c, x, y, w, h, up = true) {
    c.fillStyle = '#c0c0c0'; c.fillRect(x, y, w, h);
    c.fillStyle = up ? '#ffffff' : '#404040'; c.fillRect(x, y, w, 2); c.fillRect(x, y, 2, h);
    c.fillStyle = up ? '#404040' : '#ffffff'; c.fillRect(x, y + h - 2, w, 2); c.fillRect(x + w - 2, y, 2, h);
  }
  function dialog(c, d) {
    const x = Math.round(d.x / 2) * 2, y = Math.round(d.y / 2) * 2;
    bevel(c, x, y, d.w, d.h);
    c.fillStyle = '#000080'; c.fillRect(x + 4, y + 4, d.w - 8, 22);
    drawText(c, d.title, x + 9, y + 8, 2, '#fff', 'left', false);
    bevel(c, x + d.w - 24, y + 7, 16, 16);
    drawText(c, 'X', x + d.w - 21, y + 12, 1, '#000', 'left', true);
    d.lines.forEach((l, i) => drawText(c, l, x + 14, y + 36 + i * 18, 2, '#000', 'left', false));
    bevel(c, x + d.w / 2 - 32, y + d.h - 30, 64, 22);
    drawText(c, 'OK', x + d.w / 2, y + d.h - 26, 2, '#000', 'center', false);
  }
  // The rare giant error window: a real, destructible obstacle. While it lives
  // it is stamped into the background buffer every few pixels of travel, which
  // leaves the cascading "memory corruption" trail of an un-repainted desktop.
  let stamp = { x: -99, y: -99 };
  function drawPopup(c, px, py) {
    const x = Math.round(px / 2) * 2, y = Math.round(py / 2) * 2, w = 300, h = 120;
    bevel(c, x, y, w, h);
    c.fillStyle = '#0a246a'; c.fillRect(x + 4, y + 4, w - 8, 22);
    drawText(c, 'CRITICAL ERROR', x + 10, y + 8, 2, '#fff', 'left', false);
    bevel(c, x + w - 24, y + 7, 16, 16);
    drawText(c, 'X', x + w - 21, y + 12, 1, '#000', 'left', true);
    c.fillStyle = '#e8321e'; c.beginPath(); c.arc(x + 36, y + 58, 17, 0, TAU); c.fill();
    c.strokeStyle = '#fff'; c.lineWidth = 5; c.beginPath();
    c.moveTo(x + 28, y + 50); c.lineTo(x + 44, y + 66); c.moveTo(x + 44, y + 50); c.lineTo(x + 28, y + 66); c.stroke();
    drawText(c, 'FATAL ERROR 0X1986', x + 64, y + 42, 2, '#000', 'left', false);
    drawText(c, 'AT ADDRESS C0FFEE', x + 64, y + 60, 2, '#000', 'left', false);
    bevel(c, x + 74, y + 88, 68, 22); drawText(c, 'OK', x + 108, y + 92, 2, '#808080', 'center', false);
    bevel(c, x + 158, y + 88, 84, 22); drawText(c, 'REBOOT', x + 200, y + 92, 2, '#000', 'center', false);
  }

  // The candy cane is stroked once into a sprite, then only rotated and blitted.
  const caneC = buffer(96, 96);
  {
    const c = caneC.getContext('2d'), size = 30;
    c.translate(36, 48);
    const path = () => { c.beginPath(); c.moveTo(0, size); c.lineTo(0, -size * 0.4); c.arc(size * 0.4, -size * 0.4, size * 0.4, Math.PI, 0); };
    c.lineCap = 'round'; c.lineWidth = size * 0.26; c.strokeStyle = '#fff'; path(); c.stroke();
    c.lineCap = 'butt'; c.strokeStyle = '#e8202a'; c.setLineDash([size * 0.2, size * 0.24]); path(); c.stroke();
  }
  function candyCane(c, x, y, rot, alpha) {
    c.save(); c.translate(x, y); c.rotate(rot); c.globalAlpha = alpha;
    c.drawImage(caneC, -36, -48);
    c.restore();
  }

  function background(s, v, dt) {
    const st = s.stage, t = T, p = v.pulse, c = bg;
    const fresh = bgStage !== st;
    bgStage = st;
    c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
    if (v.reduced) {
      c.fillStyle = ['#000', '#000', '#0a0018', '#080018', '#005858', '#000', '#100018', '#020a1e'][st];
      c.fillRect(0, 0, W, H);
      if (st === 4) dialog(c, { ...dialogs[0], x: 270, y: 380 });
      return;
    }
    if (st === 0) { c.fillStyle = '#000'; c.fillRect(0, 0, W, H); return; }
    if (st === 1) {
      // Attribute clash: stray 8x8 colour cells bleed into the classic screen.
      c.fillStyle = 'rgba(0,0,0,0.1)'; c.fillRect(0, 0, W, H);
      const heat = Math.min(1, s.stageT / 25);
      if (Math.random() < 0.25 + heat * 0.5) {
        const n = 1 + Math.floor(Math.random() * (1 + heat * 5));
        const x = Math.floor(Math.random() * 32) * CELL, y = TOP + Math.floor(Math.random() * 22) * CELL;
        c.globalAlpha = 0.28 + heat * 0.25;
        c.fillStyle = ZX[Math.floor(Math.random() * 6)];
        c.fillRect(x, y, CELL * n, CELL);
        c.globalAlpha = 1;
      }
      sineLines(c, t, 5, 10 + heat * 16, 0.05 + heat * 0.14, (i) => [180, 300, 60][i % 3]);
      return;
    }
    if (st === 2) {
      c.fillStyle = 'rgba(2,0,10,0.2)'; c.fillRect(0, 0, W, H);
      // Copper bars: stepped raster bands, no smooth gradients.
      for (let j = 0; j < 5; j++) {
        const y = 300 + Math.sin(t * 0.8 + j * 1.1) * 215, hue = j * 55 + t * 30;
        [14, 26, 40, 26, 14].forEach((l, k) => { c.fillStyle = hsl(hue, 100, l + p * 8, 0.42); c.fillRect(0, y + (k - 2.5) * 6, W, 6); });
      }
      c.globalCompositeOperation = 'lighter';
      sineLines(c, t, 14, 26, 0.2 + p * 0.12, (i) => i * 22 + t * 28, 2 + p);
      return;
    }
    if (st === 3) {
      c.fillStyle = 'rgba(3,0,10,0.2)'; c.fillRect(0, 0, W, H);
      c.globalCompositeOperation = 'lighter';
      tunnel(c, t, 16, p, 0.34, 200, false);
      sineLines(c, t, 6, 46, 0.1, (i) => i * 40 + t * 40);
      return;
    }
    if (st === 4) {
      // A crashed desktop: dialogs never repaint what is behind them.
      if (fresh) { c.fillStyle = '#008080'; c.fillRect(0, 0, W, H); }
      for (const d of dialogs) {
        d.x += d.vx * dt; d.y += d.vy * dt;
        if (d.x < 0 || d.x + d.w > W) { d.vx *= -1; d.x = Math.max(0, Math.min(W - d.w, d.x)); }
        if (d.y < TOP || d.y + d.h > H) { d.vy *= -1; d.y = Math.max(TOP, Math.min(H - d.h, d.y)); }
        dialog(c, d);
      }
      const q = s.popup;
      if (q && Math.abs(q.x - stamp.x) + Math.abs(q.y - stamp.y) > 17) { drawPopup(c, q.x, q.y); stamp = { x: q.x, y: q.y }; }
      else if (!q && Math.random() < 0.004) { c.fillStyle = '#008080'; c.fillRect(0, 0, W, H); }
      return;
    }
    if (st === 5) {
      c.fillStyle = 'rgba(0,0,6,0.45)'; c.fillRect(0, 0, W, H);
      for (const o of stars) {
        o.y += o.z * 22 * dt; if (o.y > H) { o.y = TOP; o.x = Math.random() * W; }
        c.fillStyle = o.z === 3 ? '#fff' : o.z === 2 ? '#8cf' : '#557';
        c.fillRect(snap(o.x), snap(o.y), PX, PX);
      }
      c.fillStyle = hsl(120, 100, 30 + p * 20); c.fillRect(0, PADDLE_Y + 30, W, PX);
      return;
    }
    if (st === 6) {
      c.fillStyle = 'rgba(4,0,8,0.18)'; c.fillRect(0, 0, W, H);
      if (!lite) for (let y = 0; y < 11; y++) for (let x = 0; x < 16; x++) {
        const val = Math.sin(x * 0.5 + t * 1.1) + Math.sin(y * 0.45 - t * 1.4) + Math.sin((x + y) * 0.33 + t * 0.7);
        c.fillStyle = hsl(val * 70 + t * 60, 100, 45, 0.06 + p * 0.04);
        c.fillRect(x * 48, TOP + y * 48, 48, 48);
      }
      c.globalCompositeOperation = 'lighter';
      tunnel(c, t * 1.5, lite ? 10 : 18, p, 0.26, 300, false);
      sineLines(c, t * 1.4, 10, 60, 0.12, (i) => i * 36 + t * 80, 2 + p * 2);
      return;
    }
    // Xmas: night sky, aurora, star tunnel, spinning candy canes, far snow.
    c.fillStyle = 'rgba(2,8,28,0.3)'; c.fillRect(0, 0, W, H);
    c.globalCompositeOperation = 'lighter';
    sineLines(c, t * 0.7, 8, 40, 0.16 + p * 0.1, (i) => (i % 2 ? 140 : 352), 2);
    if (!lite) tunnel(c, t * 0.6, 5, p, 0.22, 45, true);
    c.globalCompositeOperation = 'source-over';
    for (let i = 0; i < 4; i++) candyCane(c, 110 + i * 182, 430 + Math.sin(t * 0.8 + i * 1.7) * 26, t * (i % 2 ? -0.7 : 0.7) + i, 0.5);
    c.fillStyle = '#9db8e8';
    for (const f of snow) if (f.z === 1) c.fillRect(snap(f.x), snap(f.y), PX, PX);
  }

  // ---- gameplay layer --------------------------------------------------
  function drawBricks(s, v) {
    const st = s.stage, t = T, p = v.pulse;
    const style = st === 0 ? 'zx' : st === 4 ? 'bevel' : st === 7 ? 'xmas' : st === 5 ? 'flat' : 'glow';
    const cycle = st === 2 || st === 3 ? t * 40 : st === 6 ? t * 90 : 0;
    if (style === 'glow' && !v.reduced) {
      g.globalCompositeOperation = 'lighter';
      const grow = (st === 1 ? 2 : 5) + p * 4;
      for (const b of s.bricks) {
        if (!b.alive) continue;
        g.fillStyle = hsl(b.hue + cycle, 100, 55, st === 1 ? 0.12 + Math.min(0.2, s.stageT / 100) : 0.2 + p * 0.16);
        g.fillRect(b.x - grow, b.y - grow, b.w + grow * 2, b.h + grow * 2);
      }
      g.globalCompositeOperation = 'source-over';
    }
    for (const b of s.bricks) {
      if (!b.alive) continue;
      const k = Math.min(1, b.age / 0.3);
      let w = b.w * k, h = b.h * k, x = Math.round(b.x + (b.w - w) / 2), y = Math.round(b.y + (b.h - h) / 2);
      w = Math.round(w); h = Math.round(h);
      const hard = b.kind === 'hard';
      if (style === 'zx') {
        g.fillStyle = hard ? '#fff' : hsl(b.hue, 100, 50); g.fillRect(x, y, w, h);
        g.fillStyle = '#000';
        if (hard) { g.fillRect(x + PX, y + PX, w - PX * 2, h - PX * 2); g.fillStyle = b.hp > 1 ? '#fff' : '#d7d7d7'; g.fillRect(x + PX * 2, y + PX * 2, w - PX * 4, h - PX * 4); }
        else { g.globalAlpha = 0.35; g.fillRect(x, y + h - PX, w, PX); g.fillRect(x + w - PX, y, PX, h); g.globalAlpha = 1; }
      } else if (style === 'bevel') {
        g.fillStyle = hsl(b.hue, 92, b.lit); g.fillRect(x, y, w, h);
        g.fillStyle = 'rgba(255,255,255,0.65)'; g.fillRect(x, y, w, 2); g.fillRect(x, y, 2, h);
        g.fillStyle = 'rgba(0,0,0,0.5)'; g.fillRect(x, y + h - 2, w, 2); g.fillRect(x + w - 2, y, 2, h);
      } else if (style === 'xmas' && b.kind === 'orn') {
        g.fillStyle = hsl(135, 100, 18); g.fillRect(x, y, w, h);
        g.fillStyle = hsl(b.hue, 100, 52 + p * 14); g.beginPath(); g.arc(x + w / 2, y + h / 2 + 1, Math.max(0.5, h / 2 - 1), 0, TAU); g.fill();
        g.fillStyle = '#fff'; g.fillRect(x + w / 2 - 4, y + 4, 3, 3);
      } else if (style === 'xmas' && b.kind === 'star') {
        g.fillStyle = hsl(51, 100, 55 + p * 25);
        g.beginPath();
        for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * TAU / 10 + Math.sin(t * 2) * 0.2, r = i % 2 ? 7 : 17 + p * 3; g.lineTo(x + w / 2 + Math.cos(a) * r, y + h / 2 + Math.sin(a) * r); }
        g.fill();
      } else {
        const hue = b.hue + cycle + (st === 1 && Math.random() < 0.004 * s.stageT ? 120 : 0);
        g.fillStyle = hsl(hue, b.sat, b.lit); g.fillRect(x, y, w, h);
        g.fillStyle = 'rgba(255,255,255,0.45)'; g.fillRect(x, y, w, 2);
        g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(x, y + h - 2, w, 2);
        if (hard) { g.strokeStyle = b.hp > 1 ? '#fff' : 'rgba(255,255,255,0.4)'; g.lineWidth = 2; g.strokeRect(x + 1, y + 1, w - 2, h - 2); }
      }
      if (b.flash > 0) { g.fillStyle = `rgba(255,255,255,${b.flash * 0.8})`; g.fillRect(x, y, w, h); }
    }
  }

  function drawAlien(a, s, bob) {
    const st = s.stage, hue = ALIEN_HUES[a.type] + (st === 6 ? T * 120 : 0);
    const x = snap(a.x), y = snap(a.y + (bob ? Math.sin(T * 5 + a.bob) * 2 : 0));
    drawMask(g, ALIENS[a.type][a.frame], x, y, PX, { '#': hsl(hue, 100, st === 4 ? 35 : 58) });
    if (a.hat) drawMask(g, SANTA_HAT, x + PX, y - PX * 4, PX, HAT);
  }

  function drawPaddle(s, v) {
    const p = s.paddle, st = s.stage, w = Math.round(p.w), x = Math.round(p.x - w / 2), y = p.y, h = p.h;
    if (st <= 1) {
      const sx = snap(x);
      g.fillStyle = '#fff'; g.fillRect(sx, y, w, h);
      g.fillStyle = st ? ZXB[Math.floor(T * 6) % 6] : '#f00'; g.fillRect(sx, y, PX * 3, h); g.fillRect(sx + w - PX * 3, y, PX * 3, h);
      g.fillStyle = '#000'; g.fillRect(sx + PX * 4, y + PX * 3, w - PX * 8, PX);
    } else if (st === 4) {
      bevel(g, x, y - 2, w, h + 4);
      drawText(g, 'START', p.x, y + 2, 1, '#000', 'center', true);
    } else if (st === 5) {
      g.fillStyle = hsl(120, 100, 50); g.fillRect(x, y + 3, w, h - 3); g.fillRect(snap(p.x) - 9, y - 3, 18, 6); g.fillRect(snap(p.x) - 3, y - 9, 6, 6);
    } else if (st === 7) {
      g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
      g.fillStyle = '#fff'; g.fillRect(x, y, w, h);
      g.fillStyle = '#e8202a';
      for (let i = -2; i < w / 12 + 2; i++) { const sx = x + i * 24 + ((T * 30) % 24); g.beginPath(); g.moveTo(sx, y + h); g.lineTo(sx + 12, y + h); g.lineTo(sx + 24, y); g.lineTo(sx + 12, y); g.fill(); }
      g.restore();
      drawMask(g, SANTA_HAT, x - 4, y - 16, PX, HAT);
    } else {
      const hue = 180 + T * 50;
      if (!v.reduced) { g.globalCompositeOperation = 'lighter'; g.fillStyle = hsl(hue, 100, 55, 0.25 + v.pulse * 0.2); g.fillRect(x - 6, y - 6, w + 12, h + 12); g.globalCompositeOperation = 'source-over'; }
      g.fillStyle = '#fff'; g.fillRect(x, y, w, h);
      g.fillStyle = hsl(hue, 100, 55); g.fillRect(x, y + 4, w, h - 4);
      g.fillStyle = '#000'; g.fillRect(x + 12, y + 7, w - 24, 2);
    }
    if (s.fx.fire > 0) { g.strokeStyle = hsl(20 + Math.sin(T * 20) * 20, 100, 55); g.lineWidth = 2; g.strokeRect(x - 2, y - 2, w + 4, h + 4); }
  }

  function drawBalls(s, v) {
    const st = s.stage, fire = s.fx.fire > 0;
    for (const b of s.balls) {
      if (st >= 1 && !v.reduced) {
        const tr = (b._trail ||= []);
        if (!v.frozen) { tr.push(b.x, b.y); if (tr.length > (st >= 2 ? 36 : 12)) tr.splice(0, 2); }
        const n = tr.length / 2;
        g.globalCompositeOperation = st >= 2 ? 'lighter' : 'source-over';
        for (let i = 0; i < n; i++) {
          const sz = st === 1 ? 6 : 3 + (i / n) * 8;
          g.fillStyle = fire ? hsl(15 + i * 2, 100, 55, (i / n) * 0.5) : st === 7 ? `rgba(220,240,255,${(i / n) * 0.35})` : hsl(T * 90 + i * 9, 100, 62, (i / n) * (st === 1 ? 0.25 : 0.45));
          g.fillRect(tr[i * 2] - sz / 2, tr[i * 2 + 1] - sz / 2, sz, sz);
        }
        g.globalCompositeOperation = 'source-over';
      } else b._trail = null;
      if (st <= 1 || st === 5) { g.fillStyle = fire ? '#f80' : '#fff'; g.fillRect(snap(b.x - b.r), snap(b.y - b.r), PX * 4, PX * 4); continue; }
      if (!v.reduced) { g.globalCompositeOperation = 'lighter'; g.fillStyle = fire ? 'rgba(255,120,0,0.35)' : 'rgba(255,255,255,0.22)'; g.beginPath(); g.arc(b.x, b.y, b.r + 5 + v.pulse * 3, 0, TAU); g.fill(); g.globalCompositeOperation = 'source-over'; }
      g.fillStyle = fire ? '#ffb030' : '#fff'; g.beginPath(); g.arc(b.x, b.y, b.r, 0, TAU); g.fill();
      if (st === 7) { g.fillStyle = '#a8c8f0'; g.beginPath(); g.arc(b.x + 1.5, b.y + 1.5, b.r - 2.5, 0, TAU); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(b.x - 1, b.y - 1, b.r - 3, 0, TAU); g.fill(); }
    }
  }

  function drawActors(s, v) {
    const q = s.popup;
    if (q) {
      const j = q.flash > 0 && !v.reduced ? (Math.random() - 0.5) * 6 * q.flash : 0;
      drawPopup(g, q.x + j, q.y);
      if (q.flash > 0) { g.fillStyle = `rgba(255,255,255,${q.flash * 0.5})`; g.fillRect(Math.round(q.x), Math.round(q.y), q.w, q.h); }
    }
    for (const a of s.inv.list) if (a.alive) drawAlien(a, s, true);
    for (const f of s.flyers) drawAlien(f, s, false);
    for (const o of s.baubles) {
      if (!v.reduced) { g.globalCompositeOperation = 'lighter'; g.fillStyle = hsl(o.hue, 100, 55, 0.22 + v.pulse * 0.15); g.beginPath(); g.arc(o.x, o.y, o.r + 6, 0, TAU); g.fill(); g.globalCompositeOperation = 'source-over'; }
      g.fillStyle = hsl(o.hue, 95, 50); g.beginPath(); g.arc(o.x, o.y, o.r, 0, TAU); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.85)'; g.fillRect(o.x - 6, o.y - 7, 4, 4);
      g.fillStyle = '#ffd24a'; g.fillRect(o.x - 4, o.y - o.r - 5, 8, 6); g.fillRect(o.x - 1, o.y - o.r - 9, 2, 4);
    }
    for (const d of s.drops) {
      const x = Math.round(d.x - 15), y = Math.round(d.y - 9), hue = d.kind === 'D' ? d.t * 400 : POWER_HUES[d.kind]; // the rare one cycles
      g.fillStyle = '#000'; g.fillRect(x - 2, y - 2, 34, 22);
      g.fillStyle = hsl(hue, 100, Math.sin(d.t * 12) > 0 ? 55 : 42); g.fillRect(x, y, 30, 18);
      g.fillStyle = 'rgba(255,255,255,0.7)'; g.fillRect(x, y, 30, 3);
      if (s.stage === 7) { g.fillStyle = '#ffd24a'; g.fillRect(x + 13, y, 4, 18); }
      drawText(g, d.kind, x + 15, y + 2, 2, '#000', 'center', true);
    }
  }

  function drawShots(s, v) {
    if (!v.reduced && s.shots.length) {
      g.globalCompositeOperation = 'lighter';
      for (const q of s.shots) if (q.danmaku) { g.fillStyle = hsl(q.hue, 100, 50, 0.3); g.fillRect(q.x - 10, q.y - 10, 20, 20); }
      g.globalCompositeOperation = 'source-over';
    }
    for (const q of s.shots) {
      if (!q.danmaku) { g.fillStyle = '#fff'; g.fillRect(snap(q.x) - 1, snap(q.y) - 9, PX, PX * 6); continue; }
      g.fillStyle = hsl(q.hue, 100, 60); g.beginPath(); g.arc(q.x, q.y, q.solid ? 7 : 5, 0, TAU); g.fill();
      g.fillStyle = '#fff'; g.beginPath(); g.arc(q.x, q.y, q.solid ? 4 : 2, 0, TAU); g.fill();
    }
  }

  function drawParticles(s, v, dt) {
    if (!v.frozen) {
      for (const a of particles) { a.x += a.vx * dt; a.y += a.vy * dt; a.vy += 420 * dt; a.life -= dt; }
      particles = particles.filter((a) => a.life > 0);
      for (const f of floats) { f.y -= 46 * dt; f.life -= dt; }
      floats = floats.filter((f) => f.life > 0);
    }
    const zx = s.stage <= 1;
    g.globalCompositeOperation = s.stage >= 2 ? 'lighter' : 'source-over';
    for (const a of particles) {
      g.globalAlpha = zx ? 1 : Math.min(1, a.life / a.max * 1.4);
      g.fillStyle = hsl(a.hue, 100, a.lit);
      if (zx) g.fillRect(snap(a.x), snap(a.y), a.size, a.size); else g.fillRect(a.x - a.size / 2, a.y - a.size / 2, a.size, a.size);
    }
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    for (const f of floats) {
      drawText(g, f.text, f.x + 2, f.y + 2, 2, '#000', 'center', true);
      drawText(g, f.text, f.x, f.y, 2, hsl(f.hue, 100, 72), 'center', true);
    }
  }

  // ---- post-processing -------------------------------------------------
  function channelSplit(d) {
    fax.globalCompositeOperation = 'copy'; fax.drawImage(canvas, 0, 0);
    g.fillStyle = '#000'; g.fillRect(0, TOP, W, H - TOP);
    g.globalCompositeOperation = 'lighter';
    for (const [tint, off] of [['#ff0000', -d], ['#00ffff', d]]) {
      fbx.globalCompositeOperation = 'copy'; fbx.drawImage(fa, 0, 0);
      fbx.globalCompositeOperation = 'multiply'; fbx.fillStyle = tint; fbx.fillRect(0, 0, W, H);
      g.drawImage(fb, 0, TOP, W, H - TOP, off, TOP, W, H - TOP);
    }
    g.globalCompositeOperation = 'source-over';
  }
  function slices(n) {
    for (let i = 0; i < n; i++) {
      const y = TOP + Math.floor(Math.random() * (H - TOP - 50)), h = 6 + Math.floor(Math.random() * 36);
      g.drawImage(canvas, 0, y, W, h, Math.round((Math.random() - 0.5) * 70), y, W, h);
    }
  }

  function xmasFront(s, v, dt) {
    const t = T;
    if (!v.reduced) {
      g.fillStyle = '#fff';
      for (const f of snow) {
        if (!v.frozen) { f.y += (18 + f.z * 22) * dt; f.x += Math.sin(t * 0.9 + f.p) * 14 * dt; if (f.y > H) { f.y = TOP; f.x = Math.random() * W; } }
        if (f.z > 1) g.fillRect(snap(f.x), snap(f.y), PX * (f.z - 1), PX * (f.z - 1));
      }
    }
    // Fairy lights strung under the HUD, blinking in time with the music.
    const beat = Math.floor(t * 2.3);
    g.strokeStyle = '#1b5e20'; g.lineWidth = 2; g.beginPath();
    for (let x = 0; x <= W; x += 12) { const y = TOP + 6 + Math.abs(Math.sin(x * Math.PI / 96)) * 9; if (x) g.lineTo(x, y); else g.moveTo(x, y); }
    g.stroke();
    for (let i = 0; i < 16; i++) {
      const x = 24 + i * 48, y = TOP + 16, on = (i + beat) % 3 !== 0;
      g.fillStyle = hsl([0, 51, 120, 205, 300][i % 5], 100, on ? 58 + v.pulse * 20 : 22);
      g.fillRect(x - 3, y, 6, 9);
      if (on && !v.reduced) { g.globalCompositeOperation = 'lighter'; g.fillStyle = hsl([0, 51, 120, 205, 300][i % 5], 100, 50, 0.25); g.fillRect(x - 8, y - 4, 16, 18); g.globalCompositeOperation = 'source-over'; }
    }
  }

  // ---- HUD and overlays ------------------------------------------------
  function hud(s, v) {
    const st = s.stage, zx = st <= 1;
    const tint = (i) => (zx ? ['#fff', '#ff0', '#0ff', '#0f0'][i] : st === 4 ? '#fff' : hsl(T * 50 + i * 70, 100, 68));
    g.fillStyle = st === 4 ? '#000080' : '#000'; g.fillRect(0, 0, W, TOP);
    g.fillStyle = zx ? '#0ff' : st === 4 ? '#c0c0c0' : hsl(T * 50, 100, 45 + v.pulse * 20); g.fillRect(0, TOP - PX, W, PX);
    drawText(g, 'SCORE', 12, 3, 3, tint(0)); drawText(g, String(s.score).padStart(6, '0'), 144, 3, 3, tint(1));
    drawText(g, 'HI', 324, 3, 3, tint(0)); drawText(g, String(Math.max(s.hi, s.score)).padStart(6, '0'), 384, 3, 3, tint(2));
    const m = Math.floor(s.clock / 60), sec = Math.floor(s.clock % 60);
    drawText(g, `${m}:${String(sec).padStart(2, '0')}`, W - 12, 3, 3, s.finale ? tint(3) : tint(0), 'right');
    drawText(g, '^'.repeat(s.lives), 12, 24, 3, '#f33');
    if (s.mult > 1) drawText(g, 'X' + s.mult, 150, 24, 3, hsl(60 - s.mult * 8, 100, 60));
    if (s.combo >= 4) drawText(g, 'COMBO ' + s.combo, 216, 27, 2, '#fff', 'left', false);
    const name = st === LAST && s.wave ? 'XMAS WAVE ' + (s.wave + 1) : STAGES[st].name;
    drawText(g, name, W - 12, 27, 2, tint(3), 'right');
    let fx = '';
    if (s.fx.fire > 0) fx += ` FIRE ${Math.ceil(s.fx.fire)}`;
    if (s.fx.wide > 0) fx += ` WIDE ${Math.ceil(s.fx.wide)}`;
    if (s.fx.danmaku > 0) fx += ` DANMAKU ${Math.ceil(s.fx.danmaku)}`;
    if (s.fx.slow > 0) fx += ` SLOW ${Math.ceil(s.fx.slow)}`;
    if (fx) drawText(g, fx.trim(), 12, H - 18, 2, '#fff', 'left', false);
  }

  function box(x, y, w, h, color = '#000') { g.fillStyle = color; g.fillRect(x, y, w, h); }

  function notice(s) {
    const text = s.notice, bold = text.length <= 24, w = text.length * (bold ? 24 : 18) + 48, x = (W - w) / 2, y = 396;
    if (s.stage === 4) {
      bevel(g, x - 4, y - 30, w + 8, 76);
      box(x, y - 26, w, 22, '#000080'); drawText(g, 'BRICKMAS.EXE', x + 6, y - 22, 2, '#fff', 'left', false);
      drawText(g, text, W / 2, y + 10, 3, '#000', 'center', bold);
      return;
    }
    box(x, y - 9, w, 39, '#000');
    g.fillStyle = s.stage <= 1 ? '#ff0' : hsl(T * 120, 100, 60); g.fillRect(x, y - 9, w, PX); g.fillRect(x, y + 27, w, PX);
    drawText(g, text, W / 2, y, 3, '#fff', 'center', bold);
  }

  function title(v) {
    const name = 'BRICKMAS.EXE', shift = Math.floor(T * 7);
    for (let i = 0; i < name.length; i++) {
      drawText(g, name[i], 96 + i * 48 + 6, 96 + 6, 6, '#0000d7');
      drawText(g, name[i], 96 + i * 48, 96, 6, ZXB[1 + ((i + shift) % 6)]);
    }
    drawText(g, 'CHRISTMAS ACID EDITION', W / 2, 168, 3, '#fff', 'center');
    drawText(g, '1986 CALLED. REALITY IS NO LONGER SUPPORTED.', W / 2, 210, 2, '#0ff', 'center', false);
    for (let i = 0; i < 32; i++) box(i * CELL, 246, CELL, PX * 2, ZXB[1 + ((i + shift) % 6)]);
    drawText(g, 'MOUSE / TOUCH / ARROWS ... MOVE THE BAT', W / 2, 282, 2, '#fff', 'center', false);
    drawText(g, 'SPACE OR TAP ............ LAUNCH / FIRE', W / 2, 306, 2, '#fff', 'center', false);
    drawText(g, 'P PAUSE   M SOUND   F FULLSCREEN   R RESET', W / 2, 330, 2, '#fff', 'center', false);
    drawText(g, 'FIVE MINUTES. EIGHT STAGES. ONE BAT.', W / 2, 372, 2, '#ff0', 'center', false);
    if (Math.floor(T * 2.5) % 2) drawText(g, '~ PRESS SPACE OR TAP TO START', W / 2, 420, 3, '#0f0', 'center');
    drawText(g, 'HI-SCORE ' + String(v.hi).padStart(6, '0'), W / 2, 474, 3, '#f0f', 'center');
    drawText(g, 'FLASHING PATTERNS AHEAD - REDUCED EFFECTS OPTION BELOW', W / 2, 528, 2, '#d7d7d7', 'center', false);
  }

  /**
   * Draw one frame.
   * @param s game state
   * @param v view options: { mode, reduced, pulse, hi, frozen }
   */
  function draw(s, v, dt) {
    if (!v.frozen) T += dt;
    avgDt += (dt - avgDt) * 0.04;
    if (avgDt > 0.024) lite = true; else if (avgDt < 0.0175) lite = false;
    const st = s.stage, fx = !v.reduced;
    if (v.mode === 'title') { box(0, 0, W, H, '#000'); return title(v); }
    background(s, v, v.frozen ? 0 : dt);
    g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
    g.drawImage(bgC, 0, 0, W, H);
    if (st === 4) box(0, 0, W, H, 'rgba(0,20,40,0.42)');
    g.save();
    if (fx && shake > 0.3) g.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
    if (!v.frozen) shake *= Math.pow(0.002, dt);
    drawBricks(s, v);
    drawActors(s, v);
    drawShots(s, v);
    drawPaddle(s, v);
    drawBalls(s, v);
    drawParticles(s, v, dt);
    g.restore();
    if (st === 7) xmasFront(s, v, dt);
    if (!v.frozen && glitchT > 0) glitchT -= dt;
    if (fx && v.mode === 'play') {
      const d = st === 6 ? 1.2 + v.pulse * 5 : glitchT > 0 && st >= 2 ? 5 * glitchT : 0;
      if (d >= 2 && !lite) channelSplit(Math.round(d));
      if (glitchT > 0 && st >= 1) slices(3 + Math.floor(glitchT * 8));
      else if (st === 6 && Math.random() < 0.06) slices(2);
    }
    hud(s, v);
    if (s.noticeT > 0) notice(s);
    if (s.balls.some((b) => b.stuck) && Math.floor(T * 3) % 2) drawText(g, 'SPACE / TAP TO LAUNCH', W / 2, 456, 2, '#fff', 'center');
    if (v.frozen) {
      box(0, TOP, W, H - TOP, 'rgba(0,0,0,0.7)');
      drawText(g, 'PAUSED', W / 2, 240, 6, '#fff', 'center');
      drawText(g, 'P OR ESC TO RESUME', W / 2, 312, 2, '#0ff', 'center');
    }
  }

  /** CSS background for the screen border, like a home computer's border colour. */
  function border(s, v) {
    const st = s.stage;
    if (v.loading > 0) {
      const a = v.loading > 0.6 ? ['#d70000', '#00d7d7'] : ['#0000d7', '#d7d700'];
      let css = 'linear-gradient(', y = 0, k = 0;
      while (y < 100) { const h = 1 + Math.random() * (v.loading > 0.6 ? 7 : 2.5); css += `${a[k % 2]} ${y.toFixed(1)}% ${(y + h).toFixed(1)}%,`; y += h; k++; }
      return css.slice(0, -1) + ')';
    }
    if (v.reduced) return ['#0000d7', '#0000d7', '#200040', '#200040', '#008080', '#000', '#200040', '#7a0c1c'][st];
    if (v.mode === 'title' || st === 0) return '#0000d7';
    if (st === 1) return glitchT > 0 || Math.random() < 0.03 + s.stageT / 900 ? ZX[Math.floor(Math.random() * 6)] : '#0000d7';
    if (st === 4) return '#008080';
    if (st === 5) return '#000';
    if (st === 7) { const o = Math.floor(T * 14) % 28; return `repeating-linear-gradient(135deg,#d7141e ${o - 28}px ${o - 14}px,#fff ${o - 14}px ${o}px)`; }
    return hsl(Math.floor(T * (st === 6 ? 3 : 1.2)) * 47, 100, 14 + Math.round(v.pulse * 3) * 9);
  }

  return { draw, handle, border, reset() { particles = []; floats = []; shake = 0; glitchT = 0; bgStage = -1; } };
}
