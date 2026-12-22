import test from 'node:test';
import assert from 'node:assert/strict';
import { circleRect, paddleBounce, normalise, substeps } from '../../js/physics.js';

test('circleRect misses when clear of the rectangle', () => {
  assert.equal(circleRect(0, 0, 5, 10, 10, 20, 10), null);
  assert.equal(circleRect(50, 4, 5, 10, 10, 20, 10), null);
});

test('circleRect reports the face that was hit', () => {
  assert.deepEqual(circleRect(20, 7, 5, 10, 10, 20, 10), { nx: 0, ny: -1, pen: 2 });
  assert.deepEqual(circleRect(20, 23, 5, 10, 10, 20, 10), { nx: 0, ny: 1, pen: 2 });
  assert.deepEqual(circleRect(7, 15, 5, 10, 10, 20, 10), { nx: -1, ny: 0, pen: 2 });
  assert.deepEqual(circleRect(33, 15, 5, 10, 10, 20, 10), { nx: 1, ny: 0, pen: 2 });
});

test('circleRect pushes a fully embedded ball out through the nearest face', () => {
  const c = circleRect(12, 15, 5, 10, 10, 20, 10);
  assert.equal(c.nx, -1); assert.equal(c.ny, 0); assert.equal(c.pen, 7);
});

test('corner contacts snap to one axis', () => {
  const c = circleRect(8, 7.5, 5, 10, 10, 20, 10);
  assert.ok(c && Math.abs(c.nx) + Math.abs(c.ny) === 1);
});

test('paddle bounce always sends the ball upward at the requested speed', () => {
  for (const off of [-3, -1, -0.5, 0, 0.5, 1, 3]) for (const pv of [-5000, 0, 5000]) {
    const v = paddleBounce(off, pv, 400);
    assert.ok(v.vy < -100, `vy ${v.vy} for off ${off}`);
    assert.ok(Math.abs(Math.hypot(v.vx, v.vy) - 400) < 1e-6);
  }
  assert.ok(paddleBounce(-1, 0, 400).vx < 0);
  assert.ok(paddleBounce(1, 0, 400).vx > 0);
  assert.ok(Math.abs(paddleBounce(0, 0, 400).vx) < 1e-9);
});

test('normalise forbids near-horizontal travel and fixes speed', () => {
  const v = normalise(100, 0.001, 300);
  assert.ok(Math.abs(v.vy) >= 0.25 * 300);
  assert.ok(Math.abs(Math.hypot(v.vx, v.vy) - 300) < 1e-6);
  assert.deepEqual(normalise(0, 0, 300), { vx: 0, vy: -300 });
});

test('substeps keep travel per step under the smallest obstacle', () => {
  for (const sp of [100, 300, 480, 700]) {
    const n = substeps(sp, 1 / 120);
    assert.ok(sp / 120 / n <= 3);
  }
});
