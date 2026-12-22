// Pure data and generators: no DOM, no audio. Everything here is original
// procedural content (pixel masks, formations, timeline).

export const W = 768;          // 256 x 3: every "classic" pixel is a 3x3 block
export const H = 576;          // 192 x 3
export const PX = 3;           // classic pixel size
export const CELL = 24;        // 8x8 attribute cell
export const TOP = 48;         // two character rows of HUD
export const PADDLE_Y = 528;
export const MAX_BALLS = 5;

/** Small deterministic RNG so runs can be reproduced in tests. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The nominal five-minute timeline. `at` is the timeline second at which a
// stage begins; clearing a stage early jumps the clock forward to the next.
export const STAGES = [
  { name: '1986 / CLASSIC',     at: 0,   speed: 300, motion: 'none' },
  { name: 'SIGNAL INFECTION',   at: 45,  speed: 318, motion: 'none', keep: true },
  { name: 'ACID OVERDRIVE',     at: 75,  speed: 340, motion: 'sway', keep: true },
  { name: 'GEOMETRY COLLAPSE',  at: 120, speed: 360, motion: 'slide' },
  { name: 'DESKTOP 95',         at: 160, speed: 368, motion: 'flag' },
  { name: 'INVADERS DETECTED',  at: 200, speed: 378, motion: 'none' },
  { name: 'REALITY CORRUPTION', at: 240, speed: 405, motion: 'ring' },
  { name: 'XMAS.EXE',           at: 275, speed: 390, motion: 'tree' },
];
export const LAST = STAGES.length - 1;
export const FINALE_AT = 300;

// Original alien critters, two animation frames each (11 x 8).
export const ALIENS = [
  [ // cyclops jelly
    ['...#####...', '..#######..', '.###...###.', '.###.#.###.', '.#########.', '..#.#.#.#..', '.#..#.#..#.', '#..#...#..#'],
    ['...#####...', '..#######..', '.###...###.', '.###.#.###.', '.#########.', '..#.#.#.#..', '..#.#.#.#..', '.#.#...#.#.'],
  ],
  [ // horned bug
    ['#.........#', '.#.#####.#.', '..#######..', '.##.###.##.', '.#########.', '.#########.', '..##...##..', '.##.....##.'],
    ['.#.......#.', '.#.#####.#.', '..#######..', '.##.###.##.', '.#########.', '.#########.', '...##.##...', '..##...##..'],
  ],
  [ // wide-eyed drifter
    ['....###....', '..#######..', '.#########.', '##.##.##.##', '###########', '..#.###.#..', '.#..#.#..#.', '..#.....#..'],
    ['....###....', '..#######..', '.#########.', '##.##.##.##', '###########', '..#.###.#..', '..#.#.#.#..', '.#.......#.'],
  ],
];
export const ALIEN_W = 11 * PX, ALIEN_H = 8 * PX;
export const ALIEN_HUES = [300, 120, 180];

// Santa hat: R = red felt, W = white trim / pom-pom.
export const SANTA_HAT = [
  '.......WW',
  '....RRRWW',
  '...RRRR..',
  '..RRRRRR.',
  'WWWWWWWWW',
  'WWWWWWWWW',
];

export const POWER_KINDS = ['M', 'W', 'S', 'F', 'L', 'D'];
export const POWER_WEIGHTS = { M: 4, W: 3, S: 2, F: 3, L: 0.7, D: 0.3 }; // D is a rarity
export const POWER_NAMES = { M: 'MULTIBALL', W: 'WIDE BAT', S: 'SLOW MOTION', F: 'FIREBALL', L: 'EXTRA LIFE', D: 'DANMAKU!!' };
export const POWER_HUES = { M: 180, W: 120, S: 240, F: 20, L: 330, D: 290 };

function brick(bx, by, w, h, hue, o = {}) {
  return {
    bx, by, x: bx, y: by, vx: 0, vy: 0, w, h, hue,
    sat: o.sat ?? 100, lit: o.lit ?? 50,
    hp: o.hp ?? 1, kind: o.kind ?? 'std',
    row: o.row ?? 0, col: o.col ?? 0,
    pr: o.pr ?? 0, pa: o.pa ?? 0, dir: o.dir ?? 1,
    alive: true, age: 0, flash: 0,
  };
}

const ZX_HUES = [0, 60, 120, 180, 300, 240]; // bright red, yellow, green, cyan, magenta, blue

function classic() {
  const a = [];
  for (let r = 0; r < 6; r++) for (let c = 0; c < 14; c++) {
    const hard = r === 0;
    a.push(brick(48 + c * 48, 96 + r * 24, 45, 21, ZX_HUES[r], hard ? { hp: 2, kind: 'hard', row: r, col: c } : { row: r, col: c }));
  }
  return a;
}

function infection() {
  const a = [];
  for (let r = 0; r < 7; r++) for (let c = 0; c < 14; c++) {
    if ((r + c) % 4 === 3) continue;
    const hard = r === 3 && c % 3 === 1;
    a.push(brick(48 + c * 48, 84 + r * 24, 45, 21, ZX_HUES[(r + c) % 6], { row: r, col: c, hp: hard ? 2 : 1, kind: hard ? 'hard' : 'std' }));
  }
  return a;
}

function acid() {
  const a = [];
  for (let r = 0; r < 8; r++) for (let c = 0; c < 12; c++) {
    if ((c + (r >> 1)) % 3 === 0) continue;
    a.push(brick(50 + c * 56, 84 + r * 24, 52, 20, (c * 30 + r * 14) % 360, { row: r, col: c }));
  }
  return a;
}

function geometry() {
  const a = [];
  for (let r = -5; r <= 5; r++) for (let c = -6; c <= 6; c++) {
    const d = Math.abs(r) + Math.abs(c);
    if (d > 6 || d <= 1) continue;
    a.push(brick(384 - 20 + c * 44, 190 - 9 + r * 22, 40, 18, d * 52 % 360, { row: r + 5, col: c + 6, hp: d === 2 ? 2 : 1, kind: d === 2 ? 'hard' : 'std' }));
  }
  return a;
}

// A four-pane waving flag with a pixel trail: a homage to mid-90s desktops.
function flag() {
  const a = [];
  for (let r = 0; r < 9; r++) for (let c = 0; c < 17; c++) {
    if (r === 4 || c === 10) continue;
    if (c < 4 && ((r + c) % 2 === 1 || (c < 2 && r % 4 > 1))) continue;
    const top = r < 4, left = c < 10;
    const hue = top ? (left ? 8 : 123) : (left ? 218 : 51);
    a.push(brick(163 + c * 26, 115 + r * 18, c < 4 ? 14 + c * 3 : 23, 15, hue, { row: r, col: c, lit: top && !left ? 45 : 54 }));
  }
  return a;
}

function bunkers() {
  const a = [];
  for (let i = 0; i < 4; i++) for (let r = 0; r < 3; r++) for (let c = 0; c < 5; c++) {
    if (r === 2 && c > 0 && c < 4) continue;
    a.push(brick(96 + i * 192 - 55 + c * 22, 330 + r * 16, 20, 14, 120, { row: r, col: c + i * 5, lit: 45 }));
  }
  return a;
}

function rings(hues) {
  const a = [];
  const spec = [[66, 8], [118, 14], [170, 20]];
  spec.forEach(([radius, n], ring) => {
    for (let i = 0; i < n; i++) {
      const hue = hues ? hues[(i + ring) % hues.length] : (i * 360 / n + ring * 40) % 360;
      a.push(brick(384, 215, 30, 18, hue, { pr: radius, pa: i / n * Math.PI * 2, dir: ring % 2 ? -1 : 1, row: ring, col: i }));
    }
  });
  for (let i = 0; i < 4; i++) a.push(brick(384, 215, 26, 18, 0, { pr: 18, pa: i * Math.PI / 2, dir: 2, hp: 2, kind: 'hard', row: 3, col: i }));
  return a;
}

function cane(x0, y0, mirror) {
  const mask = ['.##.', '#..#', '#..#', '...#', '...#', '...#', '...#', '...#', '...#'];
  const a = [];
  mask.forEach((row, r) => [...row].forEach((v, c) => {
    if (v !== '#') return;
    const cc = mirror ? 3 - c : c;
    const red = (r + c) % 2 === 0;
    a.push(brick(x0 + cc * 22, y0 + r * 20, 20, 17, 355, { kind: 'cane', lit: red ? 50 : 96, sat: red ? 100 : 20, row: 4, col: cc }));
  }));
  return a;
}

function tree() {
  const a = [brick(384 - 12, 112, 24, 20, 51, { kind: 'star', hp: 2, row: 0, col: 0 })];
  const orn = [0, 51, 205, 300];
  for (let r = 0; r < 9; r++) for (let c = -r; c <= r; c++) {
    const isOrn = r > 0 && ((r * 7 + (c + 9) * 3) % 5 === 0);
    a.push(brick(384 - 10 + c * 24, 136 + r * 20, 21, 17, isOrn ? orn[(r + c + 18) % 4] : 135,
      { kind: isOrn ? 'orn' : 'std', lit: isOrn ? 55 : 30 + (r % 2) * 6, row: r, col: c + 9 }));
  }
  for (let r = 0; r < 2; r++) for (let c = -1; c <= 1; c++) {
    a.push(brick(384 - 10 + c * 24, 316 + r * 20, 21, 17, 25, { lit: 28, sat: 70, row: 9 + r, col: c + 9 }));
  }
  return a.concat(cane(50, 150, false), cane(768 - 50 - 86, 150, true));
}

function gift() {
  const a = [];
  for (let r = 0; r < 7; r++) for (let c = 0; c < 12; c++) {
    const ribbon = c === 5 || c === 6 || r === 3;
    a.push(brick(120 + c * 44, 164 + r * 22, 41, 19, ribbon ? 51 : (r + c) % 2 ? 0 : 350,
      { row: r, col: c, hp: ribbon ? 2 : 1, kind: ribbon ? 'hard' : 'std', lit: ribbon ? 55 : 46 }));
  }
  [[-1, 4], [-1, 7], [-2, 5], [-2, 6], [-1, 5], [-1, 6]].forEach(([r, c]) =>
    a.push(brick(120 + c * 44, 164 + r * 22, 41, 19, 51, { row: 0, col: c, lit: 55 })));
  return a;
}

function snowflake() {
  const a = [];
  for (let dy = -6; dy <= 6; dy++) for (let dx = -6; dx <= 6; dx++) {
    if (!dx && !dy) continue;
    const diag = Math.abs(dx) === Math.abs(dy);
    if (!(dx === 0 || dy === 0 || diag)) continue;
    if (diag && Math.abs(dx) > 4) continue;
    const tip = Math.max(Math.abs(dx), Math.abs(dy)) >= 5;
    a.push(brick(384 - 10 + dx * 22, 238 - 8 + dy * 22, 20, 16, tip ? 51 : 190,
      { lit: tip ? 60 : 78, row: dy + 6, col: dx + 6 }));
  }
  return a;
}

export const XMAS_WAVES = ['tree', 'gift', 'snowflake', 'baubles'];

/**
 * Build the brick formation for a stage. `wave` only matters for the finale,
 * where it cycles through the Christmas variants forever.
 * @returns {{bricks: object[], motion: string}}
 */
export function buildFormation(stage, wave = 0) {
  switch (stage) {
    case 0: return { bricks: classic(), motion: 'none' };
    case 1: return { bricks: infection(), motion: 'none' };
    case 2: return { bricks: acid(), motion: 'sway' };
    case 3: return { bricks: geometry(), motion: 'slide' };
    case 4: return { bricks: flag(), motion: 'flag' };
    case 5: return { bricks: bunkers(), motion: 'none' };
    case 6: return { bricks: rings(), motion: 'ring' };
    default: {
      const kind = XMAS_WAVES[wave % XMAS_WAVES.length];
      if (kind === 'gift') return { bricks: gift(), motion: 'sway' };
      if (kind === 'snowflake') return { bricks: snowflake(), motion: 'spin' };
      if (kind === 'baubles') return { bricks: rings([0, 120, 51, 0, 135]), motion: 'ring' };
      return { bricks: tree(), motion: 'tree' };
    }
  }
}
