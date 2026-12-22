// Pure collision helpers, unit-tested in tests/unit/physics.test.mjs.

/**
 * Circle vs axis-aligned rectangle.
 * @returns {null | {nx:number, ny:number, pen:number}} axis-aligned contact
 * normal pointing from the rectangle towards the circle, and the penetration
 * depth along it. Corner contacts are snapped to the dominant axis, which is
 * what makes a brick breaker feel predictable.
 */
export function circleRect(cx, cy, r, rx, ry, rw, rh) {
  const px = Math.max(rx, Math.min(cx, rx + rw));
  const py = Math.max(ry, Math.min(cy, ry + rh));
  const dx = cx - px, dy = cy - py;
  const d2 = dx * dx + dy * dy;
  if (d2 >= r * r) return null;
  if (d2 === 0) {
    // Centre is inside the rectangle: leave through the nearest face.
    const l = cx - rx, rr = rx + rw - cx, t = cy - ry, b = ry + rh - cy;
    const m = Math.min(l, rr, t, b);
    if (m === t) return { nx: 0, ny: -1, pen: t + r };
    if (m === b) return { nx: 0, ny: 1, pen: b + r };
    if (m === l) return { nx: -1, ny: 0, pen: l + r };
    return { nx: 1, ny: 0, pen: rr + r };
  }
  const d = Math.sqrt(d2);
  if (Math.abs(dx) > Math.abs(dy)) return { nx: Math.sign(dx), ny: 0, pen: r - d };
  return { nx: 0, ny: Math.sign(dy), pen: r - d };
}

const MAX_ANGLE = 1.08; // ~62 degrees from vertical

/**
 * New velocity for a ball leaving the paddle. `offset` is -1..1 across the
 * paddle; `paddleVx` adds a little "english" so flicks matter.
 */
export function paddleBounce(offset, paddleVx, speed) {
  let a = Math.max(-1, Math.min(1, offset)) * MAX_ANGLE + Math.max(-0.22, Math.min(0.22, paddleVx / 2600));
  a = Math.max(-1.2, Math.min(1.2, a));
  return { vx: Math.sin(a) * speed, vy: -Math.cos(a) * speed };
}

/**
 * Rescale a velocity to `speed`, keeping the ball from ever travelling
 * near-horizontally (which would stall the game).
 */
export function normalise(vx, vy, speed, minVertical = 0.26) {
  let m = Math.hypot(vx, vy);
  if (!m) return { vx: 0, vy: -speed };
  vx /= m; vy /= m;
  if (Math.abs(vy) < minVertical) {
    vy = (vy < 0 ? -1 : 1) * minVertical;
    vx = Math.sign(vx || 1) * Math.sqrt(1 - vy * vy);
  }
  return { vx: vx * speed, vy: vy * speed };
}

/** Largest number of sub-steps needed so a ball never moves more than `maxStep` px. */
export function substeps(speed, dt, maxStep = 3) {
  return Math.max(1, Math.ceil(speed * dt / maxStep));
}
